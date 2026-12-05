import type { Transaction } from "../types/transactions";
import { getNextDate, getTehranDate, getTehranMidnightIso } from "./tehranDate";

export interface CurrencyTotal {
  code: string;
  amount: string;
  count: number;
}

export type CurrencyTransaction = Pick<
  Transaction,
  "id" | "type" | "parentId" | "status" | "amount" | "currency"
>;

type DatedCurrencyTransaction = CurrencyTransaction &
  Pick<Transaction, "createdAt">;

interface TransactionsPage {
  items: CurrencyTransaction[];
  page: number;
  size: number;
  total: number;
}

export const filterTehranDayTransactions = (
  transactions: readonly DatedCurrencyTransaction[],
  date = getTehranDate(),
): CurrencyTransaction[] => {
  const nextDate = getNextDate(date);
  const from = getTehranMidnightIso(date);
  const to = nextDate ? getTehranMidnightIso(nextDate) : null;

  if (!from || !to) return [];

  const startTime = Date.parse(from);
  const endTime = Date.parse(to);

  return transactions
    .filter((transaction) => {
      const createdAt = Date.parse(transaction.createdAt);
      return createdAt >= startTime && createdAt < endTime;
    })
    .map(({ id, type, parentId, status, amount, currency }) => ({
      id,
      type,
      parentId,
      status,
      amount,
      currency,
    }));
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const parseCurrencyTransaction = (value: unknown): CurrencyTransaction => {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    (value.type !== "payment" && value.type !== "refund") ||
    (value.parentId !== null && typeof value.parentId !== "string") ||
    typeof value.status !== "string" ||
    typeof value.amount !== "string" ||
    !/^\d+$/.test(value.amount) ||
    typeof value.currency !== "string"
  ) {
    throw new Error("Invalid transaction in API response");
  }

  return {
    id: value.id,
    type: value.type,
    parentId: value.parentId,
    status: value.status,
    amount: value.amount,
    currency: value.currency,
  };
};

const parseTransactionsPage = (
  value: unknown,
  requestedPage: number,
): TransactionsPage => {
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    typeof value.page !== "number" ||
    value.page !== requestedPage ||
    typeof value.size !== "number" ||
    value.size !== 100 ||
    typeof value.total !== "number" ||
    !Number.isInteger(value.total) ||
    value.total < 0
  ) {
    throw new Error("Invalid transactions response");
  }

  return {
    items: value.items.map(parseCurrencyTransaction),
    page: value.page,
    size: value.size,
    total: value.total,
  };
};

const wait = (milliseconds: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Request aborted", "AbortError"));
      return;
    }

    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, milliseconds);
    const onAbort = () => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(new DOMException("Request aborted", "AbortError"));
    };

    signal.addEventListener("abort", onAbort, { once: true });
  });

const fetchTransactionsPage = async (
  page: number,
  from: string,
  to: string,
  signal: AbortSignal,
): Promise<TransactionsPage> => {
  const params = new URLSearchParams({
    from,
    to,
    page: String(page),
    size: "100",
  });

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`/api/v1/transactions?${params}`, { signal });

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("Retry-After"));
      await wait(
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : 1000,
        signal,
      );
      continue;
    }

    if (response.status === 500 && attempt < 3) {
      await wait(250 * (attempt + 1), signal);
      continue;
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    return parseTransactionsPage(await response.json(), page);
  }

  throw new Error("The transaction API could not be reached after retries");
};

export const fetchTodaysTransactions = async (
  signal: AbortSignal,
): Promise<CurrencyTransaction[]> => {
  const today = getTehranDate();
  const nextDay = getNextDate(today);
  const from = getTehranMidnightIso(today);
  const to = nextDay ? getTehranMidnightIso(nextDay) : null;

  if (!from || !to) {
    throw new Error("Could not determine today's Tehran date range");
  }

  const firstPage = await fetchTransactionsPage(1, from, to, signal);
  const transactions = new Map(
    firstPage.items.map((transaction) => [transaction.id, transaction]),
  );
  const pageCount = Math.ceil(firstPage.total / firstPage.size);

  for (let startPage = 2; startPage <= pageCount; startPage += 4) {
    const pageNumbers = Array.from(
      { length: Math.min(4, pageCount - startPage + 1) },
      (_, index) => startPage + index,
    );
    const pages = await Promise.all(
      pageNumbers.map((page) =>
        fetchTransactionsPage(page, from, to, signal),
      ),
    );

    for (const page of pages) {
      for (const transaction of page.items) {
        transactions.set(transaction.id, transaction);
      }
    }
  }

  return [...transactions.values()];
};

const eligiblePaymentStatuses = new Set([
  "succeeded",
  "partially_refunded",
  "refunded",
]);

export const calculateCurrencyTotals = (
  transactions: readonly CurrencyTransaction[],
): CurrencyTotal[] => {
  const payments = new Map<string, CurrencyTransaction>();
  const succeededRefunds = new Map<string, Map<string, bigint>>();
  const seenIds = new Set<string>();

  for (const transaction of transactions) {
    if (seenIds.has(transaction.id)) continue;
    seenIds.add(transaction.id);

    if (
      transaction.type === "payment" &&
      eligiblePaymentStatuses.has(transaction.status)
    ) {
      payments.set(transaction.id, transaction);
      continue;
    }

    if (
      transaction.type === "refund" &&
      transaction.status === "succeeded" &&
      transaction.parentId
    ) {
      const amount = BigInt(transaction.amount);
      const refundsByCurrency =
        succeededRefunds.get(transaction.parentId) ?? new Map<string, bigint>();
      refundsByCurrency.set(
        transaction.currency,
        (refundsByCurrency.get(transaction.currency) ?? 0n) + amount,
      );
      succeededRefunds.set(transaction.parentId, refundsByCurrency);
    }
  }

  const totals = new Map<string, { amount: bigint; count: number }>();

  for (const payment of payments.values()) {
    const amount = BigInt(payment.amount);
    const refundedAmount =
      succeededRefunds.get(payment.id)?.get(payment.currency) ?? 0n;
    const netAmount = amount > refundedAmount ? amount - refundedAmount : 0n;
    const total = totals.get(payment.currency) ?? { amount: 0n, count: 0 };

    total.amount += netAmount;
    total.count += 1;
    totals.set(payment.currency, total);
  }

  return [...totals.entries()]
    .map(([code, total]) => ({
      code,
      amount: total.amount.toString(),
      count: total.count,
    }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
};
