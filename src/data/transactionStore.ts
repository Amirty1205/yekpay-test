import { generateTransactions } from "./transactionGenerator";
import type { Transaction } from "../types/transactions";

// Generate 3,000 transactions when the app starts
let transactions: Transaction[] = generateTransactions(3000);

// Return all transactions
export const getTransactions = (): Transaction[] => {
  return transactions;
};

// Add a new transaction
export const addTransaction = (transaction: Transaction): void => {
  transactions = [transaction, ...transactions];
};

// Update an existing transaction
export const updateTransaction = (
  id: string,
  updates: Partial<Transaction>
): void => {
  transactions = transactions.map((transaction) =>
    transaction.id === id
      ? { ...transaction, ...updates }
      : transaction
  );
};