import { describe, expect, it } from "vitest";
import type { Transaction, TransactionDetails } from "../types/transactions";
import {
  addRefundToTransactionDetails,
  getRemainingRefundableAmount,
  parseAmountToMinorUnits,
  prepareRefundAttempt,
  runRefundSubmission,
} from "./refunds";

const payment: TransactionDetails = {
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
  refunds: [],
};

const refund = (
  id: string,
  amount: string,
  status: Transaction["status"],
  parentId = payment.id,
): Transaction => ({
  ...payment,
  id,
  type: "refund",
  parentId,
  status,
  amount,
});

describe("refund amount calculations", () => {
  it("parses decimal input as integer minor units with currency precision", () => {
    expect(parseAmountToMinorUnits("12.34", "USD")).toBe("1234");
    expect(parseAmountToMinorUnits("۱۲٫۳۴", "EUR")).toBe("1234");
    expect(parseAmountToMinorUnits("١٢.٣٤٥", "KWD")).toBe("12345");
    expect(parseAmountToMinorUnits("۱۲۳", "JPY")).toBe("123");
  });

  it("rejects zero, negative, malformed, and over-precision values", () => {
    expect(parseAmountToMinorUnits("0.00", "USD")).toBeNull();
    expect(parseAmountToMinorUnits("-1.00", "USD")).toBeNull();
    expect(parseAmountToMinorUnits("1e2", "USD")).toBeNull();
    expect(parseAmountToMinorUnits("12.345", "USD")).toBeNull();
    expect(parseAmountToMinorUnits("1.0", "JPY")).toBeNull();
  });

  it("reserves successful and pending refunds but releases failed refunds", () => {
    const transaction: TransactionDetails = {
      ...payment,
      status: "partially_refunded",
      refunds: [
        refund("pending_1", "2000", "pending"),
        refund("succeeded_1", "3000", "succeeded"),
        refund("failed_1", "1000", "failed"),
        refund("other_payment", "1000", "pending", "payment_2"),
      ],
    };

    expect(getRemainingRefundableAmount(transaction)).toBe(5000n);
    expect(
      getRemainingRefundableAmount({ ...transaction, status: "pending" }),
    ).toBe(0n);
  });

  it("prepares full and partial attempts with exact trimmed request bodies", () => {
    const full = prepareRefundAttempt({
      mode: "full",
      amount: "ignored",
      reason: "  Customer request  ",
      currency: "USD",
      remainingAmount: 10000n,
    });
    const partial = prepareRefundAttempt({
      mode: "partial",
      amount: "12.34",
      reason: "Customer request",
      currency: "USD",
      remainingAmount: 10000n,
    });

    expect(full.kind).toBe("ready");
    if (full.kind === "ready") {
      expect(full.attempt.body).toEqual({
        amount: "10000",
        reason: "Customer request",
      });
    }
    expect(partial.kind).toBe("ready");
    if (partial.kind === "ready") {
      expect(partial.attempt.body.amount).toBe("1234");
    }
  });

  it("rejects missing reasons, invalid amounts, and amounts above the balance", () => {
    const prepare = (amount: string, reason: string) =>
      prepareRefundAttempt({
        mode: "partial",
        amount,
        reason,
        currency: "USD",
        remainingAmount: 1000n,
      });

    expect(prepare("1.00", "  ").kind).toBe("missingReason");
    expect(prepare("invalid", "Customer request").kind).toBe("invalidAmount");
    expect(prepare("10.01", "Customer request").kind).toBe(
      "amountExceedsBalance",
    );
    expect(
      prepareRefundAttempt({
        mode: "full",
        amount: "",
        reason: "Customer request",
        currency: "USD",
        remainingAmount: 0n,
      }).kind,
    ).toBe("noBalance");
  });

  it("adds a newly registered refund once to the transaction details", () => {
    const registeredRefund = refund("refund_1", "2500", "pending");
    const updated = addRefundToTransactionDetails(payment, registeredRefund);

    expect(updated.refunds).toEqual([registeredRefund]);
    expect(getRemainingRefundableAmount(updated)).toBe(7500n);
    expect(addRefundToTransactionDetails(updated, registeredRefund)).toBe(
      updated,
    );
  });
});

describe("refund duplicate submission guard", () => {
  it("does not run a second submission while the first is in progress", async () => {
    const lock = { current: false };
    let resolveOperation: (value: string) => void = () => undefined;
    let operationCalls = 0;
    const operation = () => {
      operationCalls += 1;
      return new Promise<string>((resolve) => {
        resolveOperation = resolve;
      });
    };

    const first = runRefundSubmission(lock, operation);
    const duplicate = await runRefundSubmission(lock, operation);

    expect(duplicate).toEqual({ started: false });
    expect(operationCalls).toBe(1);

    resolveOperation("submitted");
    await expect(first).resolves.toEqual({
      started: true,
      value: "submitted",
    });
    expect(lock.current).toBe(false);
  });
});
