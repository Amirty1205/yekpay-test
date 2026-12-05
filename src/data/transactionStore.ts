import { generateTransactions } from "./transactionGenerator";
import type { Transaction } from "../types/transactions";

const storageKey = "yekpay-mock-transaction-store:v1";
const storageVersion = 1;

interface PersistedStore {
  version: number;
  transactions: Transaction[];
  nextRefundId: number;
  nextGeneratedId: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isTransaction = (value: unknown): value is Transaction => {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    (value.type !== "payment" && value.type !== "refund") ||
    (value.parentId !== null && typeof value.parentId !== "string") ||
    typeof value.status !== "string" ||
    typeof value.amount !== "string" ||
    !/^\d+$/.test(value.amount) ||
    typeof value.fee !== "string" ||
    !/^\d+$/.test(value.fee) ||
    typeof value.currency !== "string" ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    typeof value.orderId !== "string" ||
    !isRecord(value.customer) ||
    typeof value.customer.name !== "string" ||
    typeof value.customer.email !== "string" ||
    typeof value.customer.country !== "string" ||
    !isRecord(value.card) ||
    typeof value.card.brand !== "string" ||
    typeof value.card.last4 !== "string" ||
    typeof value.card.country !== "string" ||
    (typeof value.description !== "string" && value.description !== null)
  ) {
    return false;
  }

  return true;
};

const isPersistedStore = (value: unknown): value is PersistedStore => {
  if (
    !isRecord(value) ||
    value.version !== storageVersion ||
    !Array.isArray(value.transactions) ||
    value.transactions.length === 0 ||
    !value.transactions.every(isTransaction) ||
    !Number.isSafeInteger(value.nextRefundId) ||
    Number(value.nextRefundId) < 1 ||
    !Number.isSafeInteger(value.nextGeneratedId) ||
    Number(value.nextGeneratedId) < 1
  ) {
    return false;
  }

  const ids = new Set(value.transactions.map((transaction) => transaction.id));
  return ids.size === value.transactions.length;
};

const getStorage = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

const getNextId = (items: Transaction[], prefix: string): number => {
  const pattern = new RegExp(`^${prefix}(\\d+)$`);
  let maximum = 0;

  for (const transaction of items) {
    const match = pattern.exec(transaction.id);
    if (!match) continue;

    const value = Number(match[1]);
    if (Number.isSafeInteger(value)) maximum = Math.max(maximum, value);
  }

  return maximum + 1;
};

const readPersistedStore = (): PersistedStore | null => {
  try {
    const serialized = getStorage()?.getItem(storageKey);
    if (!serialized) return null;

    const value: unknown = JSON.parse(serialized);
    return isPersistedStore(value) ? value : null;
  } catch {
    return null;
  }
};

const persistStore = (state: PersistedStore): void => {
  try {
    getStorage()?.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Keep the in-memory store usable when storage is blocked or full.
  }
};

const initializeStore = (): PersistedStore => {
  const saved = readPersistedStore();

  if (saved) {
    return {
      ...saved,
      nextRefundId: Math.max(
        saved.nextRefundId,
        getNextId(saved.transactions, "refund_"),
      ),
      nextGeneratedId: Math.max(
        saved.nextGeneratedId,
        getNextId(saved.transactions, "generated_txn_"),
      ),
    };
  }

  const transactions = generateTransactions(3000);
  const state: PersistedStore = {
    version: storageVersion,
    transactions,
    nextRefundId: getNextId(transactions, "refund_"),
    nextGeneratedId: getNextId(transactions, "generated_txn_"),
  };
  persistStore(state);
  return state;
};

const initialState = initializeStore();
let transactions: Transaction[] = initialState.transactions;
let nextRefundId = initialState.nextRefundId;
let nextGeneratedId = initialState.nextGeneratedId;

const persistCurrentStore = (): void => {
  persistStore({
    version: storageVersion,
    transactions,
    nextRefundId,
    nextGeneratedId,
  });
};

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

let automaticGenerationTimer: ReturnType<typeof setTimeout> | null = null;

const getAutomaticGenerationDelay = (): number =>
  5_000 + Math.random() * 10_000;

export const stopAutomaticTransactionGeneration = (): void => {
  if (automaticGenerationTimer !== null) {
    clearTimeout(automaticGenerationTimer);
    automaticGenerationTimer = null;
  }
};

const scheduleAutomaticTransactionGeneration = (): void => {
  automaticGenerationTimer = setTimeout(() => {
    const [generated] = generateTransactions(1);

    if (generated) {
      addTransaction({
        ...generated,
        id: `generated_txn_${nextGeneratedId++}`,
        createdAt: new Date().toISOString(),
      });
    }

    scheduleAutomaticTransactionGeneration();
  }, getAutomaticGenerationDelay());
};

export const startAutomaticTransactionGeneration = (): void => {
  if (automaticGenerationTimer !== null) return;
  scheduleAutomaticTransactionGeneration();
};

export const resetTransactionStore = (): void => {
  stopAutomaticTransactionGeneration();
  transactions = generateTransactions(3000);
  nextRefundId = getNextId(transactions, "refund_");
  nextGeneratedId = getNextId(transactions, "generated_txn_");
  persistCurrentStore();
};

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

  if (!refund || !refund.parentId || refund.status !== "pending") {
    return;
  }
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
  persistCurrentStore();
};

// Update an existing transaction
export const updateTransaction = (
  id: string,
  updates: Partial<Transaction>,
): void => {
  transactions = transactions.map((transaction) =>
    transaction.id === id ? { ...transaction, ...updates } : transaction,
  );
  persistCurrentStore();
};
