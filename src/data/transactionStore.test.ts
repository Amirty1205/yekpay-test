import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Transaction } from "../types/transactions";

const { generateTransactionsMock } = vi.hoisted(() => ({
  generateTransactionsMock: vi.fn(),
}));

vi.mock("./transactionGenerator", () => ({
  generateTransactions: generateTransactionsMock,
}));

const mockPayment: Transaction = {
  id: "payment_1",
  type: "payment",
  parentId: null,
  status: "succeeded",
  amount: "10000",
  fee: "200",
  currency: "USD",
  createdAt: "2026-12-05T08:00:00.000Z",
  orderId: "ORD-100001",
  customer: {
    name: "John Doe",
    email: "john@example.com",
    country: "US",
  },
  card: {
    brand: "Visa",
    last4: "4242",
    country: "US",
  },
  description: "Test payment",
};

const storageKey = "yekpay:transaction-store";
const storageData = new Map<string, string>();
const localStorageMock: Storage = {
  get length() {
    return storageData.size;
  },
  clear: () => storageData.clear(),
  getItem: (key) => storageData.get(key) ?? null,
  key: (index) => Array.from(storageData.keys())[index] ?? null,
  removeItem: (key) => storageData.delete(key),
  setItem: (key, value) => storageData.set(key, value),
};

describe("transactionStore", () => {
  let store: typeof import("./transactionStore");

  const reinitializeStore = async () => {
    vi.resetModules();
    store = await import("./transactionStore");
  };

  beforeEach(async () => {
    vi.useRealTimers();
    vi.resetModules();
    storageData.clear();
    vi.stubGlobal("localStorage", localStorageMock);
    generateTransactionsMock.mockReset();
    generateTransactionsMock.mockImplementation(() => [{ ...mockPayment }]);
    store = await import("./transactionStore");
  });

  afterEach(() => {
    store.stopAutomaticTransactionGeneration();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const reloadStore = async () => {
    vi.resetModules();
    store = await import("./transactionStore");
  };

  it("generates the initial dataset once and restores it after reinitialization", async () => {
    expect(generateTransactionsMock).toHaveBeenCalledTimes(1);
    expect(generateTransactionsMock).toHaveBeenCalledWith(3000);

    const initialTransactions = store.getTransactions();
    await reloadStore();

    expect(store.getTransactions()).toEqual(initialTransactions);
    expect(generateTransactionsMock).toHaveBeenCalledTimes(1);
  });

  it("persists newly added transactions across reinitialization", async () => {
    const generatedTransaction = {
      ...mockPayment,
      id: "generated_txn_1",
      orderId: "ORD-GENERATED",
    };
    store.addTransaction(generatedTransaction);

    await reloadStore();

    expect(store.getTransactions()).toContainEqual(generatedTransaction);
  });

  it("persists the replacement dataset after a store reset", async () => {
    store.addTransaction({ ...mockPayment, id: "generated_txn_1" });
    store.resetTransactionStore();
    const resetTransactions = store.getTransactions();

    await reloadStore();

    expect(store.getTransactions()).toEqual(resetTransactions);
    expect(generateTransactionsMock).toHaveBeenCalledTimes(2);
  });

  it("persists refunds, their statuses, and the next refund ID", async () => {
    const refund = store.createRefund("payment_1", "4000", "Test refund");

    expect(refund).not.toBeNull();
    await reloadStore();
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === refund!.id)?.status,
    ).toBe("pending");

    store.updateRefundStatus(refund!.id, "succeeded");
    await reloadStore();

    const savedRefund = store
      .getTransactions()
      .find((transaction) => transaction.id === refund!.id);
    const savedPayment = store
      .getTransactions()
      .find((transaction) => transaction.id === "payment_1");

    expect(savedRefund?.status).toBe("succeeded");
    expect(savedPayment?.status).toBe("partially_refunded");
    expect(store.getRefundableAmount("payment_1")).toBe(6000n);

    const failedRefund = store.createRefund(
      "payment_1",
      "1000",
      "Failed refund",
    );
    expect(failedRefund?.id).toBe("refund_2");
    store.updateRefundStatus(failedRefund!.id, "failed");
    await reloadStore();

    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === failedRefund!.id)?.status,
    ).toBe("failed");
    expect(store.getRefundableAmount("payment_1")).toBe(6000n);
    expect(store.createRefund("payment_1", "1000", "Another refund")?.id).toBe(
      "refund_3",
    );
  });

  it("falls back to a new dataset when saved data is corrupted", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    storageData.set(storageKey, "{invalid json");

    await reloadStore();

    expect(generateTransactionsMock).toHaveBeenCalledTimes(2);
    expect(store.getTransactions()).toEqual([mockPayment]);
    expect(warn).toHaveBeenCalled();
  });

  it("falls back when the saved store version is incompatible", async () => {
    storageData.set(
      storageKey,
      JSON.stringify({
        version: 99,
        transactions: [mockPayment],
        nextRefundId: 1,
        nextGeneratedId: 1,
      }),
    );

    await reloadStore();

    expect(generateTransactionsMock).toHaveBeenCalledTimes(2);
    expect(store.getTransactions()).toEqual([mockPayment]);
  });

  it("does not fail when localStorage is unavailable", async () => {
    vi.stubGlobal("localStorage", undefined);

    await reloadStore();

    expect(store.getTransactions()).toEqual([mockPayment]);
  });

  it("preserves generated ID sequences and schedules only one generator", async () => {
    store.addTransaction({ ...mockPayment, id: "generated_txn_1" });
    await reloadStore();

    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    store.startAutomaticTransactionGeneration();
    store.startAutomaticTransactionGeneration();

    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(5000);

    const transactions = store.getTransactions();
    const ids = transactions.map((transaction) => transaction.id);

    expect(ids).toContain("generated_txn_2");
    expect(new Set(ids).size).toBe(ids.length);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("rejects duplicate transaction IDs", () => {
    expect(() => store.addTransaction({ ...mockPayment })).toThrow(
      "Transaction ID already exists",
    );
    expect(store.getTransactions()).toHaveLength(1);
  });

  it("creates a pending partial refund", () => {
    const refund = store.createRefund("payment_1", "4000", "Test refund");

    expect(refund).not.toBeNull();
    expect(refund?.status).toBe("pending");
    expect(refund?.amount).toBe("4000");
    expect(refund?.parentId).toBe("payment_1");
    expect(store.getRefundableAmount("payment_1")).toBe(6000n);
  });

  it("rejects a refund exceeding the remaining refundable amount", () => {
    const refund = store.createRefund("payment_1", "10001", "Test refund");

    expect(refund).toBeNull();
    expect(store.getTransactions()).toHaveLength(3000);
  });

  it("marks a payment as partially_refunded when a refund succeeds", () => {
    const refund = store.createRefund("payment_1", "4000", "Partial refund");

    store.updateRefundStatus(refund!.id, "succeeded");

    const payment = store
      .getTransactions()
      .find((transaction) => transaction.id === "payment_1");

    expect(payment?.status).toBe("partially_refunded");
    expect(store.getRefundableAmount("payment_1")).toBe(6000n);
  });

  it("marks a payment as refunded when the full amount is refunded", () => {
    const refund = store.createRefund("payment_1", "10000", "Full refund");

    store.updateRefundStatus(refund!.id, "succeeded");

    const payment = store
      .getTransactions()
      .find((transaction) => transaction.id === "payment_1");

    expect(payment?.status).toBe("refunded");
    expect(store.getRefundableAmount("payment_1")).toBe(0n);
  });

  it("restores the refundable amount when a refund fails", () => {
    const refund = store.createRefund("payment_1", "4000", "Failed refund");

    store.updateRefundStatus(refund!.id, "failed");

    const payment = store
      .getTransactions()
      .find((transaction) => transaction.id === "payment_1");

    expect(payment?.status).toBe("succeeded");
    expect(store.getRefundableAmount("payment_1")).toBe(10000n);
  });

  it("does not change a refund after it reaches a terminal status", () => {
    const refund = store.createRefund("payment_1", "4000", "Test refund");

    expect(refund).not.toBeNull();

    store.updateRefundStatus(refund!.id, "succeeded");
    store.updateRefundStatus(refund!.id, "failed");

    const updatedRefund = store
      .getTransactions()
      .find((transaction) => transaction.id === refund!.id);

    expect(updatedRefund?.status).toBe("succeeded");
    expect(store.getRefundableAmount("payment_1")).toBe(6000n);
  });
});
