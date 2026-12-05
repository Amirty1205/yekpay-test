import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Transaction } from "../types/transactions";

const { mockGenerateTransactions } = vi.hoisted(() => ({
  mockGenerateTransactions: vi.fn(),
}));

vi.mock("./transactionGenerator", () => ({
  generateTransactions: mockGenerateTransactions,
}));

const storageKey = "yekpay-mock-transaction-store:v1";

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

const storageValues = new Map<string, string>();

const createStorage = (): Storage => ({
  get length() {
    return storageValues.size;
  },
  clear: () => storageValues.clear(),
  getItem: (key) => storageValues.get(key) ?? null,
  key: (index) => [...storageValues.keys()][index] ?? null,
  removeItem: (key) => storageValues.delete(key),
  setItem: (key, value) => storageValues.set(key, String(value)),
});

const generatedPayments = (count: number): Transaction[] =>
  Array.from({ length: count }, (_, index) => ({
    ...mockPayment,
    id: `payment_${index + 1}`,
    orderId: `ORD-${100001 + index}`,
  }));

describe("transactionStore", () => {
  let store: typeof import("./transactionStore");

  const reinitializeStore = async () => {
    vi.resetModules();
    store = await import("./transactionStore");
  };

  beforeEach(async () => {
    vi.useRealTimers();
    vi.resetModules();
    vi.restoreAllMocks();
    vi.stubGlobal("window", { localStorage: createStorage() });
    storageValues.clear();
    mockGenerateTransactions.mockReset();
    mockGenerateTransactions.mockImplementation(
      (count: number = 3000) => generatedPayments(count),
    );
    store = await import("./transactionStore");
  });

  afterEach(() => {
    store.stopAutomaticTransactionGeneration();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    storageValues.clear();
  });

  it("generates and saves the initial 3,000 transactions when storage is empty", () => {
    expect(mockGenerateTransactions).toHaveBeenCalledWith(3000);
    expect(store.getTransactions()).toHaveLength(3000);
    expect(storageValues.has(storageKey)).toBe(true);
  });

  it("restores the saved dataset on reinitialization without generating another batch", async () => {
    const additionalTransaction: Transaction = {
      ...mockPayment,
      id: "persisted_payment",
    };
    store.addTransaction(additionalTransaction);
    const generationCalls = mockGenerateTransactions.mock.calls.length;

    await reinitializeStore();

    expect(store.getTransactions()).toHaveLength(3001);
    expect(store.getTransactions()[0].id).toBe("persisted_payment");
    expect(mockGenerateTransactions).toHaveBeenCalledTimes(generationCalls);
  });

  it("persists refunds, their statuses, parent status, and the next refund ID", async () => {
    const succeededRefund = store.createRefund(
      "payment_1",
      "4000",
      "Partial refund",
    );
    const failedRefund = store.createRefund(
      "payment_2",
      "2000",
      "Failed refund",
    );

    expect(succeededRefund?.id).toBe("refund_1");
    expect(failedRefund?.id).toBe("refund_2");
    store.updateRefundStatus(succeededRefund!.id, "succeeded");
    store.updateRefundStatus(failedRefund!.id, "failed");

    await reinitializeStore();

    const transactions = store.getTransactions();
    expect(
      transactions.find((transaction) => transaction.id === "refund_1")
        ?.status,
    ).toBe("succeeded");
    expect(
      transactions.find((transaction) => transaction.id === "refund_2")
        ?.status,
    ).toBe("failed");
    expect(
      transactions.find((transaction) => transaction.id === "payment_1")
        ?.status,
    ).toBe("partially_refunded");
    expect(store.createRefund("payment_1", "6000", "Final refund")?.id).toBe(
      "refund_3",
    );
  });

  it("persists new transactions", async () => {
    const generated: Transaction = {
      ...mockPayment,
      id: "generated_txn_42",
    };
    store.addTransaction(generated);

    await reinitializeStore();

    expect(store.getTransactions()[0]).toEqual(generated);
  });

  it("falls back to a newly generated dataset when saved JSON is corrupted", async () => {
    storageValues.set(storageKey, "{invalid json");

    await reinitializeStore();

    expect(mockGenerateTransactions).toHaveBeenCalledTimes(2);
    expect(store.getTransactions()).toHaveLength(3000);
    expect(() => JSON.parse(storageValues.get(storageKey) ?? "")).not.toThrow();
  });

  it("falls back when the saved store version is incompatible", async () => {
    storageValues.set(
      storageKey,
      JSON.stringify({
        version: 2,
        transactions: generatedPayments(3000),
        nextRefundId: 1,
        nextGeneratedId: 1,
      }),
    );

    await reinitializeStore();

    expect(mockGenerateTransactions).toHaveBeenCalledTimes(2);
    expect(store.getTransactions()).toHaveLength(3000);
  });

  it("continues working when localStorage is unavailable", async () => {
    vi.stubGlobal("window", undefined);

    await reinitializeStore();

    expect(store.getTransactions()).toHaveLength(3000);
    expect(() =>
      store.addTransaction({ ...mockPayment, id: "memory_only" }),
    ).not.toThrow();
  });

  it("does not start duplicate automatic generation timers", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    store.startAutomaticTransactionGeneration();
    store.startAutomaticTransactionGeneration();

    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(10_000);

    expect(mockGenerateTransactions).toHaveBeenCalledTimes(2);
    expect(
      store.getTransactions().some(
        (transaction) => transaction.id === "generated_txn_1",
      ),
    ).toBe(true);
    expect(vi.getTimerCount()).toBe(1);

    store.stopAutomaticTransactionGeneration();
    await reinitializeStore();
    store.startAutomaticTransactionGeneration();
    store.startAutomaticTransactionGeneration();
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(mockGenerateTransactions).toHaveBeenCalledTimes(3);
    expect(
      store.getTransactions().some(
        (transaction) => transaction.id === "generated_txn_2",
      ),
    ).toBe(true);
  });

  it("creates a pending partial refund and reserves its amount", () => {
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
