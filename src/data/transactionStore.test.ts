import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Transaction } from "../types/transactions";
import {
  calculateCurrencyTotals,
  filterTehranDayTransactions,
} from "../utils/currencyTotals";
import { getTehranMidnightIso } from "../utils/tehranDate";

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

  it("notifies dashboard and currency totals when generated payment status changes", () => {
    let dashboardRefreshes = 0;
    const changeTypes: string[] = [];
    let totals: ReturnType<typeof calculateCurrencyTotals> = [];
    const unsubscribeDashboard = store.subscribeToTransactionStore((change) => {
      changeTypes.push(change.type);
      dashboardRefreshes += 1;
    });
    const unsubscribeCurrencyTotals = store.subscribeToTransactionStore(
      (change) => {
        totals = calculateCurrencyTotals(
          filterTehranDayTransactions(change.snapshot, "2026-12-06"),
        );
      },
    );
    const generatedPayment: Transaction = {
      ...mockPayment,
      id: "generated_txn_1",
      amount: "12000",
      createdAt: getTehranMidnightIso("2026-12-06")!,
      status: "pending",
    };

    store.addTransaction(generatedPayment);

    expect(dashboardRefreshes).toBe(1);
    expect(totals).toEqual([]);

    store.updateTransaction(generatedPayment.id, { status: "succeeded" });

    expect(totals).toEqual([{ code: "USD", amount: "12000", count: 1 }]);
    expect(dashboardRefreshes).toBe(2);
    expect(changeTypes).toEqual(["added", "updated"]);

    unsubscribeDashboard();
    unsubscribeCurrencyTotals();
    store.addTransaction({ ...generatedPayment, id: "generated_txn_2" });
    expect(dashboardRefreshes).toBe(2);
  });

  it("regenerates and persists a clean dataset with reset IDs", async () => {
    const refund = store.createRefund("payment_1", "1000", "Existing refund");
    store.addTransaction({ ...mockPayment, id: "generated_txn_1" });
    store.resetTransactionStore();
    const resetTransactions = store.getTransactions();

    expect(generateTransactionsMock).toHaveBeenLastCalledWith(3000);
    expect(resetTransactions).toEqual([mockPayment]);
    expect(
      resetTransactions.some(
        (transaction) =>
          transaction.type === "refund" ||
          transaction.id.startsWith("generated_txn_"),
      ),
    ).toBe(false);
    expect(
      JSON.parse(storageData.get(storageKey) ?? "{}").transactions,
    ).toEqual(resetTransactions);

    await reloadStore();

    expect(store.getTransactions()).toEqual(resetTransactions);
    expect(generateTransactionsMock).toHaveBeenCalledTimes(2);
    expect(refund).not.toBeNull();
    expect(store.createRefund("payment_1", "1000", "New refund")?.id).toBe(
      "refund_1",
    );
    expect(store.addGeneratedTransaction()?.id).toBe("generated_txn_1");
  });

  it("persists refunds, their statuses, and the next refund ID", async () => {
    const refund = store.createRefund("payment_1", "4000", "Test refund");

    expect(refund).not.toBeNull();
    store.stopAutomaticTransactionGeneration();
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
    store.stopAutomaticTransactionGeneration();
    await reloadStore();

    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === failedRefund!.id)?.status,
    ).toBe("failed");
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "payment_1")?.status,
    ).toBe("partially_refunded");
    expect(store.getRefundableAmount("payment_1")).toBe(6000n);
    expect(store.createRefund("payment_1", "1000", "Another refund")?.id).toBe(
      "refund_3",
    );
  });

  it("publishes each registered refund to the transaction-list subscribers", () => {
    const addedTransactions: Transaction[] = [];
    const unsubscribe = store.subscribeToTransactionStore((change) => {
      if (change.type === "added") addedTransactions.push(change.transaction);
    });

    const refund = store.createRefund("payment_1", "1000", "Test refund");

    unsubscribe();
    expect(refund).not.toBeNull();
    expect(addedTransactions).toEqual([refund]);
    expect(addedTransactions[0]).toMatchObject({
      type: "refund",
      parentId: "payment_1",
      status: "pending",
    });
  });

  it("resumes a pending refund lifecycle after reinitialization without duplicate timers", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    const refund = store.createRefund("payment_1", "4000", "Test refund");
    expect(refund?.status).toBe("pending");
    expect(vi.getTimerCount()).toBe(1);

    store.stopAutomaticTransactionGeneration();
    await reloadStore();

    const random = vi
      .spyOn(Math, "random")
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.999999)
      .mockReturnValue(0.5);
    const timeout = vi.spyOn(globalThis, "setTimeout");
    store.startAutomaticTransactionGeneration();
    store.startAutomaticTransactionGeneration();

    expect(Number(timeout.mock.calls[0]?.[1])).toBe(10_000);
    expect(vi.getTimerCount()).toBe(2);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === refund?.id)?.status,
    ).toBe("succeeded");
    expect(store.getRefundableAmount("payment_1")).toBe(6000n);
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "payment_1")?.status,
    ).toBe("partially_refunded");
    expect(random).toHaveBeenCalled();
    expect(JSON.parse(storageData.get(storageKey) ?? "{}")).toMatchObject({
      transactions: expect.arrayContaining([
        expect.objectContaining({ id: refund?.id, status: "succeeded" }),
      ]),
    });

    store.stopAutomaticTransactionGeneration();
    await reloadStore();
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === refund?.id)?.status,
    ).toBe("succeeded");
  });

  it("fails a pending refund after the configured delay and releases its reservation", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random")
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.05);
    const timeout = vi.spyOn(globalThis, "setTimeout");

    const refund = store.createRefund("payment_1", "4000", "Failed refund");

    expect(Number(timeout.mock.calls[0]?.[1])).toBe(10_000);
    expect(store.getRefundableAmount("payment_1")).toBe(6000n);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === refund?.id)?.status,
    ).toBe("failed");
    expect(store.getRefundableAmount("payment_1")).toBe(10000n);
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "payment_1")?.status,
    ).toBe("succeeded");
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

  it("keeps generation delays in range and prevents duplicate timers", async () => {
    vi.useFakeTimers();
    const random = vi
      .spyOn(Math, "random")
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.999999)
      .mockReturnValue(0);
    const timeout = vi.spyOn(globalThis, "setTimeout");
    const initialCount = store.getTransactions().length;

    expect(vi.getTimerCount()).toBe(0);
    expect(store.isAutomaticTransactionGenerationRunning()).toBe(false);
    store.startAutomaticTransactionGeneration();
    store.startAutomaticTransactionGeneration();

    expect(store.isAutomaticTransactionGenerationRunning()).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    expect(Number(timeout.mock.calls[0]?.[1])).toBe(5_000);

    await vi.advanceTimersByTimeAsync(5_000);

    const transactions = store.getTransactions();

    expect(transactions).toHaveLength(initialCount + 1);
    expect(transactions[0]?.id).toBe("generated_txn_1");
    expect(transactions[0]?.status).toBe("pending");
    expect(vi.getTimerCount()).toBe(2);
    expect(Number(timeout.mock.calls[1]?.[1])).toBe(3_000);

    const nextDelay = Number(timeout.mock.calls[2]?.[1]);
    expect(nextDelay).toBeGreaterThanOrEqual(5_000);
    expect(nextDelay).toBeLessThanOrEqual(15_000);

    store.startAutomaticTransactionGeneration();
    expect(vi.getTimerCount()).toBe(2);

    await vi.advanceTimersByTimeAsync(Math.ceil(nextDelay));
    const generatedPayments = store
      .getTransactions()
      .filter((transaction) => transaction.id.startsWith("generated_txn_"));
    expect(store.getTransactions()).toHaveLength(initialCount + 2);
    expect(generatedPayments).toHaveLength(2);
    expect(
      new Set(generatedPayments.map((transaction) => transaction.id)).size,
    ).toBe(2);
    expect(
      new Set(generatedPayments.map((transaction) => transaction.orderId)).size,
    ).toBe(2);
    expect(random).toHaveBeenCalled();

    store.stopAutomaticTransactionGeneration();
    expect(store.isAutomaticTransactionGenerationRunning()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("pauses recurring generation without deleting data and can resume once", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    const initialCount = store.getTransactions().length;

    store.startAutomaticTransactionGeneration();
    store.startAutomaticTransactionGeneration();
    expect(vi.getTimerCount()).toBe(1);

    store.pauseAutomaticTransactionGeneration();
    expect(store.isAutomaticTransactionGenerationRunning()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(15_000);
    expect(store.getTransactions()).toHaveLength(initialCount);

    store.startAutomaticTransactionGeneration();
    store.startAutomaticTransactionGeneration();
    expect(store.isAutomaticTransactionGenerationRunning()).toBe(true);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(store.getTransactions()).toHaveLength(initialCount + 1);
    expect(store.getTransactions()[0]?.status).toBe("pending");
  });

  it("keeps payment and refund lifecycle transitions active while generation is paused", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const refund = store.createRefund("payment_1", "1000", "Existing refund");
    const generated = store.addGeneratedTransaction();

    store.startAutomaticTransactionGeneration();
    store.pauseAutomaticTransactionGeneration();

    expect(vi.getTimerCount()).toBe(2);
    await vi.advanceTimersByTimeAsync(5_500);

    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === generated?.id)?.status,
    ).toBe("succeeded");
    expect(store.getTransactions()).toHaveLength(3);

    await vi.advanceTimersByTimeAsync(14_500);

    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === refund?.id)?.status,
    ).toBe("succeeded");
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "payment_1")?.status,
    ).toBe("partially_refunded");
    expect(store.getTransactions()).toHaveLength(3);
  });

  it("manually adds a pending payment that transitions and persists", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const initialCount = store.getTransactions().length;

    const generated = store.addGeneratedTransaction();

    expect(generated).toMatchObject({
      id: "generated_txn_1",
      type: "payment",
      status: "pending",
    });
    expect(store.getTransactions()).toHaveLength(initialCount + 1);
    expect(store.isAutomaticTransactionGenerationRunning()).toBe(false);
    expect(JSON.parse(storageData.get(storageKey) ?? "{}")).toMatchObject({
      transactions: expect.arrayContaining([
        expect.objectContaining({ id: "generated_txn_1", status: "pending" }),
      ]),
    });

    await vi.advanceTimersByTimeAsync(5_500);

    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === generated?.id)?.status,
    ).toBe("succeeded");
    expect(JSON.parse(storageData.get(storageKey) ?? "{}")).toMatchObject({
      transactions: expect.arrayContaining([
        expect.objectContaining({ id: "generated_txn_1", status: "succeeded" }),
      ]),
    });
  });

  it("persists pending generated payments and resumes their terminal transition", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    store.startAutomaticTransactionGeneration();
    await vi.advanceTimersByTimeAsync(10_000);

    const pending = store
      .getTransactions()
      .find((transaction) => transaction.id === "generated_txn_1");
    expect(pending?.status).toBe("pending");
    expect(JSON.parse(storageData.get(storageKey) ?? "{}")).toMatchObject({
      transactions: expect.arrayContaining([
        expect.objectContaining({ id: "generated_txn_1", status: "pending" }),
      ]),
    });

    store.stopAutomaticTransactionGeneration();
    await reloadStore();
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "generated_txn_1")?.status,
    ).toBe("pending");

    const timeout = vi.spyOn(globalThis, "setTimeout");
    store.startAutomaticTransactionGeneration();
    expect(Number(timeout.mock.calls[0]?.[1])).toBe(5_500);
    await vi.advanceTimersByTimeAsync(5_500);

    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "generated_txn_1")?.status,
    ).toBe("succeeded");
    expect(JSON.parse(storageData.get(storageKey) ?? "{}")).toMatchObject({
      transactions: expect.arrayContaining([
        expect.objectContaining({ id: "generated_txn_1", status: "succeeded" }),
      ]),
    });

    store.stopAutomaticTransactionGeneration();
    await reloadStore();
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "generated_txn_1")?.status,
    ).toBe("succeeded");
  });

  it("persists an automatically generated payment that resolves as failed", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.95);

    store.startAutomaticTransactionGeneration();
    await vi.advanceTimersByTimeAsync(22_250);

    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "generated_txn_1")?.status,
    ).toBe("failed");
    expect(JSON.parse(storageData.get(storageKey) ?? "{}")).toMatchObject({
      transactions: expect.arrayContaining([
        expect.objectContaining({ id: "generated_txn_1", status: "failed" }),
      ]),
    });

    store.stopAutomaticTransactionGeneration();
    await reloadStore();
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "generated_txn_1")?.status,
    ).toBe("failed");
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
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "payment_1")?.status,
    ).toBe("succeeded");
  });

  it("rejects a refund exceeding the remaining refundable amount", () => {
    const refund = store.createRefund("payment_1", "10001", "Test refund");

    expect(refund).toBeNull();
    expect(store.getTransactions()).toHaveLength(1);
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

  it("accumulates successful partial refunds and preserves the final status", async () => {
    const firstRefund = store.createRefund(
      "payment_1",
      "4000",
      "First partial refund",
    );
    const secondRefund = store.createRefund(
      "payment_1",
      "6000",
      "Second partial refund",
    );

    expect(firstRefund).not.toBeNull();
    expect(secondRefund).not.toBeNull();

    store.updateRefundStatus(firstRefund!.id, "succeeded");
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "payment_1")?.status,
    ).toBe("partially_refunded");

    store.updateRefundStatus(secondRefund!.id, "succeeded");
    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "payment_1")?.status,
    ).toBe("refunded");
    expect(store.getRefundableAmount("payment_1")).toBe(0n);

    await reloadStore();

    expect(
      store
        .getTransactions()
        .find((transaction) => transaction.id === "payment_1")?.status,
    ).toBe("refunded");
    expect(
      store
        .getTransactions()
        .filter(
          (transaction) =>
            transaction.type === "refund" &&
            transaction.parentId === "payment_1",
        ),
    ).toHaveLength(2);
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
