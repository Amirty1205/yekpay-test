import { filterTransactions } from "./transactionFilters";
import { paginateTransactions } from "./transactionPagination";
import type { Transaction } from "../types/transactions";
import type { TransactionStoreChange } from "./transactionStore";

export interface TransactionListQuery {
  from: string | null;
  to: string | null;
  status: string | null;
  q: string | null;
  page: number;
  size: number;
}

export interface TransactionListData {
  items: Transaction[];
  total: number;
}

const matchesQuery = (
  transaction: Transaction,
  query: TransactionListQuery,
): boolean =>
  filterTransactions([transaction], {
    from: query.from,
    to: query.to,
    status: query.status,
    q: query.q,
  }).length > 0;

const insertInStoreOrder = (
  items: Transaction[],
  transaction: Transaction,
  snapshot: readonly Transaction[],
  size: number,
): Transaction[] => {
  const storeOrder = new Map(
    snapshot.map((item, index) => [item.id, index] as const),
  );
  const transactionOrder = storeOrder.get(transaction.id) ?? 0;
  const index = items.findIndex(
    (item) => (storeOrder.get(item.id) ?? Number.MAX_SAFE_INTEGER) > transactionOrder,
  );
  const updated = [...items];
  updated.splice(index === -1 ? updated.length : index, 0, transaction);
  return updated.slice(0, size);
};

const getListFilters = (query: TransactionListQuery) => ({
  from: query.from,
  to: query.to,
  status: query.status,
  q: query.q,
});

export const applyTransactionStoreChange = (
  current: TransactionListData,
  change: TransactionStoreChange,
  query: TransactionListQuery,
): TransactionListData => {
  if (change.type === "reset") {
    const filtered = filterTransactions(
      [...change.snapshot],
      getListFilters(query),
    );
    const page = paginateTransactions(filtered, query);
    return { items: page.data, total: page.total };
  }

  if (change.type === "added") {
    if (!matchesQuery(change.transaction, query)) return current;
    if (current.items.some((item) => item.id === change.transaction.id)) {
      return current;
    }

    return {
      items:
        query.page === 1
          ? [change.transaction, ...current.items].slice(0, query.size)
          : current.items,
      total: current.total + 1,
    };
  }

  const wasMatching = matchesQuery(change.previous, query);
  const isMatching = matchesQuery(change.transaction, query);
  const wasVisible = current.items.some(
    (item) => item.id === change.previous.id,
  );
  let items = current.items;

  if (wasVisible) {
    items = isMatching
      ? current.items.map((item) =>
          item.id === change.previous.id ? change.transaction : item,
        )
      : current.items.filter((item) => item.id !== change.previous.id);
  } else if (!wasMatching && isMatching && query.page === 1) {
    items = insertInStoreOrder(
      current.items,
      change.transaction,
      change.snapshot,
      query.size,
    );
  }

  return {
    items,
    total: Math.max(
      0,
      current.total + Number(isMatching) - Number(wasMatching),
    ),
  };
};
