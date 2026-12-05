import type { Transaction, TransactionDetails } from "../types/transactions";
import { getCurrencyFractionDigits } from "./transactionPresentation";

const positiveIntegerPattern = /^[1-9]\d*$/;
const integerPattern = /^\d+$/;

export interface RefundRequestBody {
  amount: string;
  reason: string;
}

export interface RefundAttempt {
  idempotencyKey: string;
  body: RefundRequestBody;
}

export const getRemainingRefundableAmount = (
  transaction: TransactionDetails,
): bigint => {
  if (
    transaction.type !== "payment" ||
    (transaction.status !== "succeeded" &&
      transaction.status !== "partially_refunded") ||
    !integerPattern.test(transaction.amount)
  ) {
    return 0n;
  }

  const reservedAmount = transaction.refunds
    .filter(
      (refund) =>
        refund.type === "refund" &&
        refund.parentId === transaction.id &&
        (refund.status === "succeeded" || refund.status === "pending") &&
        integerPattern.test(refund.amount),
    )
    .reduce((total, refund) => total + BigInt(refund.amount), 0n);
  const remaining = BigInt(transaction.amount) - reservedAmount;

  return remaining > 0n ? remaining : 0n;
};

const normalizeDigits = (value: string): string =>
  value
    .replace(/[۰-۹]/g, (digit) =>
      String(digit.charCodeAt(0) - "۰".charCodeAt(0)),
    )
    .replace(/[٠-٩]/g, (digit) =>
      String(digit.charCodeAt(0) - "٠".charCodeAt(0)),
    )
    .replace(/٫/g, ".");

export const parseAmountToMinorUnits = (
  value: string,
  currency: string,
): string | null => {
  const normalized = normalizeDigits(value).trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(normalized);
  if (!match) return null;

  const fractionDigits = getCurrencyFractionDigits(currency);
  const fraction = match[2] ?? "";
  if (fraction.length > fractionDigits) return null;

  const divisor = 10n ** BigInt(fractionDigits);
  const wholeAmount = BigInt(match[1]);
  const fractionalAmount = BigInt(
    fraction.padEnd(fractionDigits, "0") || "0",
  );
  const amount = wholeAmount * divisor + fractionalAmount;

  return amount > 0n ? amount.toString() : null;
};

export const createRefundAttempt = (
  body: RefundRequestBody,
): RefundAttempt => ({
  idempotencyKey: crypto.randomUUID(),
  body: { amount: body.amount, reason: body.reason.trim() },
});

export type PrepareRefundResult =
  | { kind: "ready"; attempt: RefundAttempt }
  | { kind: "missingReason" }
  | { kind: "invalidAmount" }
  | { kind: "amountExceedsBalance" }
  | { kind: "noBalance" };

export const prepareRefundAttempt = ({
  mode,
  amount,
  reason,
  currency,
  remainingAmount,
}: {
  mode: "full" | "partial";
  amount: string;
  reason: string;
  currency: string;
  remainingAmount: bigint;
}): PrepareRefundResult => {
  if (remainingAmount <= 0n) return { kind: "noBalance" };
  if (!reason.trim()) return { kind: "missingReason" };

  const amountInMinorUnits =
    mode === "full"
      ? remainingAmount.toString()
      : parseAmountToMinorUnits(amount, currency);
  if (!amountInMinorUnits || !positiveIntegerPattern.test(amountInMinorUnits)) {
    return { kind: "invalidAmount" };
  }
  if (BigInt(amountInMinorUnits) > remainingAmount) {
    return { kind: "amountExceedsBalance" };
  }

  return {
    kind: "ready",
    attempt: createRefundAttempt({
      amount: amountInMinorUnits,
      reason: reason.trim(),
    }),
  };
};

export const addRefundToTransactionDetails = (
  transaction: TransactionDetails,
  refund: Transaction,
): TransactionDetails => {
  if (
    refund.type !== "refund" ||
    refund.parentId !== transaction.id ||
    transaction.refunds.some((existing) => existing.id === refund.id)
  ) {
    return transaction;
  }

  return { ...transaction, refunds: [refund, ...transaction.refunds] };
};

export const runRefundSubmission = async <T>(
  lock: { current: boolean },
  operation: () => Promise<T>,
): Promise<{ started: true; value: T } | { started: false }> => {
  if (lock.current) return { started: false };

  lock.current = true;
  try {
    return { started: true, value: await operation() };
  } finally {
    lock.current = false;
  }
};
