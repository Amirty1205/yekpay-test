import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Transaction } from "../types/transactions";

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

vi.mock("./transactionGenerator", () => ({
  generateTransactions: () => [{ ...mockPayment }],
}));

describe("transactionStore", () => {
  let store: typeof import("./transactionStore");

  beforeEach(async () => {
    vi.resetModules();
    store = await import("./transactionStore");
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
