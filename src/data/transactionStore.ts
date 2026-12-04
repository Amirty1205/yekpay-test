import { generateTransactions } from "./transactionGenerator";
import type { Transaction } from "../types/transactions";

// Generate 3,000 transactions when the app starts
let transactions: Transaction[] = generateTransactions(3000);

// Return all transactions
export const getTransactions = (): Transaction[] => {
  return transactions;
};

// Calculate the remaining refundable amount for a payment
export const getRefundableAmount = (paymentId: string): bigint => {
  const payment = transactions.find(
    (transaction) =>
      transaction.id === paymentId && transaction.type === "payment",
  );

  if (
    !payment ||
    (payment.status !== "succeeded" && payment.status !== "partially_refunded")
  ) {
    return 0n;
  }

  const refundedAmount = transactions
    .filter(
      (transaction) =>
        transaction.type === "refund" &&
        transaction.parentId === paymentId &&
        (transaction.status === "succeeded" ||
          transaction.status === "pending"),
    )
    .reduce((total, refund) => total + BigInt(refund.amount), 0n);

  const remaining = BigInt(payment.amount) - refundedAmount;

  return remaining > 0n ? remaining : 0n;
};

let nextRefundId = 1;

export const createRefund = (
  paymentId: string,
  amount: string,
  reason: string,
): Transaction | null => {
  const payment = transactions.find(
    (transaction) =>
      transaction.id === paymentId && transaction.type === "payment",
  );

  if (!payment || !/^[1-9]\d*$/.test(amount)) {
    return null;
  }

  if (BigInt(amount) > getRefundableAmount(paymentId)) {
    return null;
  }

  const refund: Transaction = {
    id: `refund_${nextRefundId++}`,
    type: "refund",
    parentId: payment.id,
    status: "pending",
    amount,
    fee: "0",
    currency: payment.currency,
    createdAt: new Date().toISOString(),
    orderId: payment.orderId,
    customer: payment.customer,
    card: payment.card,
    description: reason,
  };

  addTransaction(refund);

  return refund;
};

export const getSuccessfulRefundedAmount = (paymentId: string): bigint => {
  return transactions
    .filter(
      (transaction) =>
        transaction.type === "refund" &&
        transaction.parentId === paymentId &&
        transaction.status === "succeeded",
    )
    .reduce((total, refund) => total + BigInt(refund.amount), 0n);
};

export const updateRefundStatus = (
  refundId: string,
  status: "succeeded" | "failed",
): void => {
  const refund = transactions.find(
    (transaction) =>
      transaction.id === refundId && transaction.type === "refund",
  );

  if (!refund || !refund.parentId) return;

  updateTransaction(refundId, { status });

  if (status === "failed") return;

  const payment = transactions.find(
    (transaction) => transaction.id === refund.parentId,
  );

  if (!payment) return;

  const totalRefunded = getSuccessfulRefundedAmount(payment.id);

  updateTransaction(payment.id, {
    status:
      totalRefunded >= BigInt(payment.amount)
        ? "refunded"
        : "partially_refunded",
  });
};

// Add a new transaction
export const addTransaction = (transaction: Transaction): void => {
  transactions = [transaction, ...transactions];
};

// Update an existing transaction
export const updateTransaction = (
  id: string,
  updates: Partial<Transaction>,
): void => {
  transactions = transactions.map((transaction) =>
    transaction.id === id ? { ...transaction, ...updates } : transaction,
  );
};
