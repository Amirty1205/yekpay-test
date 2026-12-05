import { generateTransactions } from "./transactionGenerator";
import type { Transaction } from "../types/transactions";

const STORAGE_KEY = "yekpay:transaction-store";
const STORE_VERSION = 1;
const INITIAL_TRANSACTION_COUNT = 3000;

interface PersistedTransactionStore {
  version: typeof STORE_VERSION;
  transactions: Transaction[];
  nextRefundId: number;
  nextGeneratedId: number;
}

export type TransactionStoreChange =
  | {
      type: "added";
      transaction: Transaction;
      snapshot: readonly Transaction[];
    }
  | {
      type: "updated";
      previous: Transaction;
      transaction: Transaction;
      snapshot: readonly Transaction[];
    }
  | { type: "reset"; snapshot: readonly Transaction[] };

type TransactionStoreListener = (change: TransactionStoreChange) => void;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

const isTransaction = (value: unknown): value is Transaction => {
  if (!isRecord(value) || !isRecord(value.customer) || !isRecord(value.card)) {
    return false;
  }

  return (
    isNonEmptyString(value.id) &&
    (value.type === "payment" || value.type === "refund") &&
    (value.parentId === null || isNonEmptyString(value.parentId)) &&
    isNonEmptyString(value.status) &&
    typeof value.amount === "string" &&
    /^[1-9]\d*$/.test(value.amount) &&
    typeof value.fee === "string" &&
    /^\d+$/.test(value.fee) &&
    isNonEmptyString(value.currency) &&
    typeof value.createdAt === "string" &&
    Number.isFinite(Date.parse(value.createdAt)) &&
    isNonEmptyString(value.orderId) &&
    isNonEmptyString(value.customer.name) &&
    isNonEmptyString(value.customer.email) &&
    isNonEmptyString(value.customer.country) &&
    isNonEmptyString(value.card.brand) &&
    isNonEmptyString(value.card.last4) &&
    isNonEmptyString(value.card.country) &&
    (typeof value.description === "string" || value.description === null)
  );
};

const isTransactionList = (value: unknown): value is Transaction[] => {
  if (!Array.isArray(value) || value.length === 0) return false;

  const ids = new Set<string>();
  const validTransactions: Transaction[] = [];

  for (const item of value) {
    if (!isTransaction(item) || ids.has(item.id)) return false;
    ids.add(item.id);
    validTransactions.push(item);
  }

  const transactionsById = new Map(
    validTransactions.map((transaction) => [transaction.id, transaction]),
  );

  return validTransactions.every(
    (transaction) =>
      transaction.type === "payment"
        ? transaction.parentId === null
        : transaction.parentId !== null &&
          transactionsById.get(transaction.parentId)?.type === "payment",
  );
};

const getNextIdForPrefix = (
  transactions: Transaction[],
  prefix: string,
): number | null => {
  let nextId = 1;

  for (const transaction of transactions) {
    if (!transaction.id.startsWith(prefix)) continue;

    const suffix = transaction.id.slice(prefix.length);
    if (!/^\d+$/.test(suffix)) continue;

    const sequence = Number(suffix);
    if (!Number.isSafeInteger(sequence) || sequence >= Number.MAX_SAFE_INTEGER) {
      return null;
    }

    nextId = Math.max(nextId, sequence + 1);
  }

  return nextId;
};

const getNextCounterValue = (
  current: number,
  id: string,
  prefix: string,
): number => {
  if (!id.startsWith(prefix)) return current;

  const suffix = id.slice(prefix.length);
  if (!/^\d+$/.test(suffix)) return current;

  const sequence = Number(suffix);
  if (!Number.isSafeInteger(sequence) || sequence >= Number.MAX_SAFE_INTEGER) {
    return current;
  }

  return Math.max(current, sequence + 1);
};

const getStorage = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch (error) {
    console.warn("[transactionStore] Could not access localStorage.", error);
    return null;
  }
};

const readPersistedStore = (): PersistedTransactionStore | null => {
  const storage = getStorage();

  if (!storage) return null;

  let savedData: string | null;
  try {
    savedData = storage.getItem(STORAGE_KEY);
  } catch (error) {
    console.warn("[transactionStore] Could not read saved transactions.", error);
    return null;
  }

  if (savedData === null) return null;

  try {
    const parsed: unknown = JSON.parse(savedData);
    if (!isRecord(parsed)) {
      console.warn(
        "[transactionStore] Ignoring invalid saved transaction data.",
      );
      return null;
    }

    const savedNextRefundId = parsed.nextRefundId;
    const savedNextGeneratedId = parsed.nextGeneratedId;

    if (
      parsed.version !== STORE_VERSION ||
      !isTransactionList(parsed.transactions) ||
      !isPositiveSafeInteger(savedNextRefundId) ||
      !isPositiveSafeInteger(savedNextGeneratedId)
    ) {
      console.warn(
        "[transactionStore] Ignoring invalid saved transaction data.",
      );
      return null;
    }

    const nextRefundId = getNextIdForPrefix(parsed.transactions, "refund_");
    const nextGeneratedId = getNextIdForPrefix(
      parsed.transactions,
      "generated_txn_",
    );

    if (nextRefundId === null || nextGeneratedId === null) {
      console.warn(
        "[transactionStore] Ignoring saved data with invalid transaction IDs.",
      );
      return null;
    }

    return {
      version: STORE_VERSION,
      transactions: parsed.transactions,
      nextRefundId: Math.max(savedNextRefundId, nextRefundId),
      nextGeneratedId: Math.max(
        savedNextGeneratedId,
        nextGeneratedId,
      ),
    };
  } catch (error) {
    console.warn("[transactionStore] Could not parse saved transactions.", error);
    return null;
  }
};

let transactions: Transaction[];
let nextRefundId = 1;
let nextGeneratedId = 1;
let automaticGenerationTimer: ReturnType<typeof setTimeout> | null = null;
const transactionStoreListeners = new Set<TransactionStoreListener>();
const automaticStatusTimers = new Map<
  string,
  ReturnType<typeof setTimeout>
>();
const automaticRefundStatusTimers = new Map<
  string,
  ReturnType<typeof setTimeout>
>();

const persistStore = (): void => {
  const storage = getStorage();
  if (!storage) return;

  const state: PersistedTransactionStore = {
    version: STORE_VERSION,
    transactions,
    nextRefundId,
    nextGeneratedId,
  };

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("[transactionStore] Could not save transactions.", error);
  }
};

const notifyTransactionStoreListeners = (
  change: TransactionStoreChange,
): void => {
  for (const listener of [...transactionStoreListeners]) {
    listener(change);
  }
};

const persistAndNotify = (change: TransactionStoreChange): void => {
  persistStore();
  notifyTransactionStoreListeners(change);
};

export const subscribeToTransactionStore = (
  listener: TransactionStoreListener,
): (() => void) => {
  transactionStoreListeners.add(listener);
  return () => transactionStoreListeners.delete(listener);
};

const savedStore = readPersistedStore();

if (savedStore) {
  transactions = savedStore.transactions;
  nextRefundId = savedStore.nextRefundId;
  nextGeneratedId = savedStore.nextGeneratedId;
} else {
  transactions = generateTransactions(INITIAL_TRANSACTION_COUNT);
  persistStore();
}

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

const getAutomaticGenerationDelay = (): number =>
  5_000 + Math.random() * 10_000;

const getAutomaticStatusDelay = (): number =>
  3_000 + Math.random() * 5_000;

const scheduleAutomaticStatusTransition = (
  transaction: Transaction,
): void => {
  if (
    transaction.type !== "payment" ||
    transaction.status !== "pending" ||
    !transaction.id.startsWith("generated_txn_") ||
    automaticStatusTimers.has(transaction.id)
  ) {
    return;
  }

  const timer = setTimeout(() => {
    automaticStatusTimers.delete(transaction.id);

    const current = transactions.find((item) => item.id === transaction.id);
    if (!current || current.status !== "pending") return;

    updateTransaction(transaction.id, {
      status: Math.random() < 0.9 ? "succeeded" : "failed",
    });
  }, getAutomaticStatusDelay());

  automaticStatusTimers.set(transaction.id, timer);
};

const scheduleAutomaticRefundStatusTransition = (
  refund: Transaction,
): void => {
  if (
    refund.type !== "refund" ||
    refund.status !== "pending" ||
    automaticRefundStatusTimers.has(refund.id)
  ) {
    return;
  }

  const timer = setTimeout(() => {
    automaticRefundStatusTimers.delete(refund.id);

    const current = transactions.find((item) => item.id === refund.id);
    if (!current || current.status !== "pending") return;

    updateRefundStatus(
      refund.id,
      Math.random() < 0.1 ? "failed" : "succeeded",
    );
  }, 10_000 + Math.random() * 20_000);

  automaticRefundStatusTimers.set(refund.id, timer);
};

export const stopAutomaticTransactionGeneration = (): void => {
  pauseAutomaticTransactionGeneration();

  for (const timer of automaticStatusTimers.values()) {
    clearTimeout(timer);
  }
  automaticStatusTimers.clear();

  for (const timer of automaticRefundStatusTimers.values()) {
    clearTimeout(timer);
  }
  automaticRefundStatusTimers.clear();
};

export const pauseAutomaticTransactionGeneration = (): void => {
  if (automaticGenerationTimer !== null) {
    clearTimeout(automaticGenerationTimer);
    automaticGenerationTimer = null;
  }
};

export const isAutomaticTransactionGenerationRunning = (): boolean =>
  automaticGenerationTimer !== null;

const scheduleAutomaticTransactionGeneration = (): void => {
  automaticGenerationTimer = setTimeout(() => {
    addGeneratedTransaction();
    scheduleAutomaticTransactionGeneration();
  }, getAutomaticGenerationDelay());
};

export const startAutomaticTransactionGeneration = (): void => {
  if (automaticGenerationTimer !== null) return;
  for (const transaction of transactions) {
    scheduleAutomaticStatusTransition(transaction);
    scheduleAutomaticRefundStatusTransition(transaction);
  }
  scheduleAutomaticTransactionGeneration();
};

export const resetTransactionStore = (): void => {
  stopAutomaticTransactionGeneration();
  transactions = generateTransactions(INITIAL_TRANSACTION_COUNT);
  nextRefundId = 1;
  nextGeneratedId = 1;
  persistAndNotify({ type: "reset", snapshot: transactions });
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
  scheduleAutomaticRefundStatusTransition(refund);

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

const getPaymentStatusFromRefunds = (
  payment: Transaction,
): "succeeded" | "partially_refunded" | "refunded" => {
  const refundedAmount = getSuccessfulRefundedAmount(payment.id);
  if (refundedAmount === 0n) return "succeeded";
  return refundedAmount >= BigInt(payment.amount)
    ? "refunded"
    : "partially_refunded";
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

  updateTransaction(payment.id, {
    status: getPaymentStatusFromRefunds(payment),
  });
};

// Add a new transaction
export const addTransaction = (transaction: Transaction): void => {
  if (transactions.some((item) => item.id === transaction.id)) {
    throw new Error(`Transaction ID already exists: ${transaction.id}`);
  }

  transactions = [transaction, ...transactions];
  nextRefundId = getNextCounterValue(
    nextRefundId,
    transaction.id,
    "refund_",
  );
  nextGeneratedId = getNextCounterValue(
    nextGeneratedId,
    transaction.id,
    "generated_txn_",
  );
  persistAndNotify({ type: "added", transaction, snapshot: transactions });
};

export const addGeneratedTransaction = (): Transaction | null => {
  const [generated] = generateTransactions(1);
  if (!generated) return null;

  const generatedSequence = nextGeneratedId++;
  const generatedPayment: Transaction = {
    ...generated,
    id: `generated_txn_${generatedSequence}`,
    orderId: `ORD-${100_000 + INITIAL_TRANSACTION_COUNT + generatedSequence - 1}`,
    createdAt: new Date().toISOString(),
    status: "pending",
  };

  addTransaction(generatedPayment);
  scheduleAutomaticStatusTransition(generatedPayment);
  return generatedPayment;
};

// Update an existing transaction
export const updateTransaction = (
  id: string,
  updates: Partial<Transaction>,
): void => {
  const previous = transactions.find((transaction) => transaction.id === id);
  if (!previous) return;

  const updated = { ...previous, ...updates };
  transactions = transactions.map((transaction) =>
    transaction.id === id ? updated : transaction,
  );
  persistAndNotify({
    type: "updated",
    previous,
    transaction: updated,
    snapshot: transactions,
  });
};
