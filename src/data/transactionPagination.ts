import type { Transaction } from "../types/transactions";

interface PaginationOptions {
  page?: number;
  size?: number;
}

interface PaginationResult {
  data: Transaction[];
  total: number;
  page: number;
  size: number;
}

export const paginateTransactions = (
  transactions: Transaction[],
  options: PaginationOptions,
): PaginationResult => {
  const requestedPage = options.page ?? 1;
  const requestedSize = options.size ?? 50;

  const page = Number.isFinite(requestedPage)
    ? Math.max(1, Math.floor(requestedPage))
    : 1;

  const size = Number.isFinite(requestedSize)
    ? Math.min(100, Math.max(1, Math.floor(requestedSize)))
    : 50;

  const startIndex = (page - 1) * size;
  const data = transactions.slice(startIndex, startIndex + size);

  return {
    data,
    total: transactions.length,
    page,
    size,
  };
};
