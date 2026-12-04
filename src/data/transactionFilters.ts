import type { Transaction } from "../types/transactions";

interface TransactionFilters {
  from?: string | null;
  to?: string | null;
  status?: string | null;
}

export const filterTransactions = (
  transactions: Transaction[],
  filters: TransactionFilters,
): Transaction[] => {
  let result = transactions;

  if (filters.from) {
    result = result.filter(
      (transaction) =>
        new Date(transaction.createdAt) >= new Date(filters.from!),
    );
  }

  if (filters.to) {
    result = result.filter(
      (transaction) =>
        new Date(transaction.createdAt) < new Date(filters.to!),
    );
  }

  if (filters.status) {
    const statuses = filters.status.split(",");

    result = result.filter((transaction) =>
      statuses.includes(transaction.status),
    );
  }

  return result;
};