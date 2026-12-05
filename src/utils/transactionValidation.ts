import type { Transaction, TransactionDetails } from "../types/transactions";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export const isTransaction = (value: unknown): value is Transaction => {
  if (!isRecord(value) || !isRecord(value.customer) || !isRecord(value.card)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    (value.type === "payment" || value.type === "refund") &&
    (value.parentId === null || typeof value.parentId === "string") &&
    typeof value.status === "string" &&
    typeof value.amount === "string" &&
    typeof value.fee === "string" &&
    typeof value.currency === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.orderId === "string" &&
    typeof value.customer.name === "string" &&
    typeof value.customer.email === "string" &&
    typeof value.customer.country === "string" &&
    typeof value.card.brand === "string" &&
    typeof value.card.last4 === "string" &&
    typeof value.card.country === "string" &&
    (typeof value.description === "string" || value.description === null)
  );
};

export const isTransactionDetails = (
  value: unknown,
): value is TransactionDetails =>
  isRecord(value) &&
  isTransaction(value) &&
  Array.isArray(value.refunds) &&
  value.refunds.every(isTransaction);
