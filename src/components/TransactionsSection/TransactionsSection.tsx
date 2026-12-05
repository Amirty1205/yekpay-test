import { useEffect, useMemo, useRef, useState } from "react";
import {
  CreditCard,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import FilterControls, { type TransactionFilters } from "./FilterControls";
import styles from "./TransactionsSection.module.css";
import {
  applyTransactionStoreChange,
  type TransactionListQuery,
} from "../../data/transactionListUpdates";
import { subscribeToTransactionStore } from "../../data/transactionStore";
import type { Transaction } from "../../types/transactions";
import {
  getNextDate,
  getTehranDate,
  getTehranMidnightIso,
} from "../../utils/tehranDate";
import {
  formatMoney,
  formatTehranDateTime,
  getTransactionStatusLabel,
  getTransactionStatusTone,
  toEnglishDigits,
  type TransactionStatusTone,
} from "../../utils/transactionPresentation";

interface TransactionsResponse {
  items: Transaction[];
  page: number;
  size: number;
  total: number;
}

const TRANSACTION_PAGE_SIZE = 50;

const createInitialFilters = (): TransactionFilters => {
  const today = getTehranDate();
  return { from: today, to: today, statuses: [] };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isTransaction = (value: unknown): value is Transaction => {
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

const isTransactionsResponse = (
  value: unknown,
): value is TransactionsResponse =>
  isRecord(value) &&
  Array.isArray(value.items) &&
  value.items.every(isTransaction) &&
  typeof value.page === "number" &&
  typeof value.size === "number" &&
  typeof value.total === "number";

const statusClassNames: Record<TransactionStatusTone, string> = {
  success: styles.statusSuccess,
  pending: styles.statusPending,
  failed: styles.statusFailed,
  review: styles.statusReview,
  partial: styles.statusPartial,
  refunded: styles.statusRefunded,
  unknown: styles.statusUnknown,
};

const getStatusClassName = (status: string): string =>
  `${styles.statusBadge} ${statusClassNames[getTransactionStatusTone(status)]}`;

export function TransactionTypeIndicator({
  type,
}: {
  type: Transaction["type"];
}) {
  const isRefund = type === "refund";

  return (
    <span className={isRefund ? styles.refundType : styles.paymentType}>
      {isRefund ? (
        <RotateCcw size={14} aria-hidden="true" />
      ) : (
        <CreditCard size={14} aria-hidden="true" />
      )}
      {isRefund ? "بازپرداخت" : "پرداخت"}
    </span>
  );
}

function TransactionsSection() {
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(createInitialFilters);
  const [listData, setListData] = useState({
    items: [] as Transaction[],
    total: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const storeRevisionRef = useRef(0);
  const latestStoreSnapshotRef = useRef<readonly Transaction[] | null>(null);

  const statusQuery = filters.statuses.join(",");
  const searchQuery = search.trim();
  const activeQuery = useMemo<TransactionListQuery>(() => {
    const nextTo = getNextDate(filters.to);
    return {
      from: getTehranMidnightIso(filters.from),
      to: nextTo ? getTehranMidnightIso(nextTo) : null,
      status: statusQuery || null,
      q: searchQuery || null,
      page: 1,
      size: TRANSACTION_PAGE_SIZE,
    };
  }, [filters.from, filters.to, searchQuery, statusQuery]);
  const activeQueryRef = useRef(activeQuery);
  const { items: transactions, total } = listData;

  useEffect(() => {
    activeQueryRef.current = activeQuery;
  }, [activeQuery]);

  useEffect(
    () =>
      subscribeToTransactionStore((change) => {
        storeRevisionRef.current += 1;
        latestStoreSnapshotRef.current = change.snapshot;
        setListData((current) =>
          applyTransactionStoreChange(current, change, activeQueryRef.current),
        );
      }),
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    let isCurrentRequest = true;
    const query = activeQuery;

    const timer = window.setTimeout(() => {
      const requestStoreRevision = storeRevisionRef.current;
      const params = new URLSearchParams({
        page: String(query.page),
        size: String(query.size),
      });

      if (query.from) params.set("from", query.from);
      if (query.to) params.set("to", query.to);
      if (query.status) params.set("status", query.status);
      if (query.q) params.set("q", query.q);

      const fetchTransactions = async (): Promise<void> => {
        setIsLoading(true);
        setError(null);

        try {
          const response = await fetch(
            `/api/v1/transactions?${params.toString()}`,
            { signal: controller.signal },
          );
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }

          const payload: unknown = await response.json();
          if (!isTransactionsResponse(payload)) {
            throw new Error("Invalid transactions response");
          }

          if (isCurrentRequest) {
            let nextListData = {
              items: payload.items,
              total: payload.total,
            };
            const latestSnapshot = latestStoreSnapshotRef.current;
            if (
              storeRevisionRef.current !== requestStoreRevision &&
              latestSnapshot
            ) {
              nextListData = applyTransactionStoreChange(
                nextListData,
                { type: "reset", snapshot: latestSnapshot },
                query,
              );
            }
            setListData(nextListData);
          }
        } catch (requestError) {
          if (!isCurrentRequest) return;
          if (
            requestError instanceof DOMException &&
            requestError.name === "AbortError"
          ) {
            return;
          }

          setError(
            requestError instanceof Error
              ? `دریافت تراکنش‌ها ناموفق بود: ${requestError.message}`
              : "دریافت تراکنش‌ها ناموفق بود.",
          );
        } finally {
          if (isCurrentRequest) setIsLoading(false);
        }
      };

      void fetchTransactions();
    }, 350);

    return () => {
      isCurrentRequest = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeQuery, retryCount]);

  const clearFilters = () => {
    setFilters(createInitialFilters());
  };

  return (
    <section className={styles.section}>
      <aside className={styles.filterPanel}>
        <div className={styles.desktopSearch}>
          <Search size={18} />
          <input
            type="search"
            placeholder="جستجوی تراکنش..."
            aria-label="جستجوی تراکنش"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <FilterControls
          filters={filters}
          onChange={setFilters}
          onClear={clearFilters}
        />
      </aside>

      <div className={styles.transactionList}>
        <div className={styles.mobileToolbar}>
          {searchOpen ? (
            <div className={styles.mobileSearch}>
              <input
                autoFocus
                type="search"
                placeholder="جستجوی تراکنش..."
                aria-label="جستجوی تراکنش"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="بستن جستجو"
              >
                <X size={20} />
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="جستجو"
              >
                <Search size={20} />
              </button>

              <button type="button" onClick={() => setFilterSheetOpen(true)}>
                <SlidersHorizontal size={18} />
                فیلترها
              </button>
            </>
          )}
        </div>

        <div className={styles.listHeader}>
          <h2>تراکنش‌ها</h2>
          {!isLoading && !error && (
            <span className={styles.transactionCount}>
              {total.toLocaleString("en-US")} تراکنش
            </span>
          )}
        </div>

        {isLoading ? (
          <p className={styles.stateMessage} role="status">
            در حال دریافت تراکنش‌ها...
          </p>
        ) : error ? (
          <div className={styles.errorState} role="alert">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              تلاش دوباره
            </button>
          </div>
        ) : transactions.length === 0 ? (
          <p className={styles.stateMessage}>تراکنشی برای این فیلترها پیدا نشد.</p>
        ) : (
          <>
            <div className={styles.tableContainer}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">نوع</th>
                    <th scope="col">مشتری</th>
                    <th scope="col">مبلغ</th>
                    <th scope="col">وضعیت</th>
                    <th scope="col">شماره سفارش</th>
                    <th scope="col">کارت</th>
                    <th scope="col">تاریخ و ساعت</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((transaction) => (
                    <tr
                      key={transaction.id}
                      className={styles.clickableRow}
                      role="link"
                      tabIndex={0}
                      aria-label={`نمایش جزئیات تراکنش ${toEnglishDigits(transaction.orderId)}`}
                      onClick={() =>
                        navigate(
                          `/transactions/${encodeURIComponent(transaction.id)}`,
                        )
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          navigate(
                            `/transactions/${encodeURIComponent(transaction.id)}`,
                          );
                        }
                      }}
                    >
                      <td>
                        <TransactionTypeIndicator type={transaction.type} />
                      </td>
                      <td>
                        <div className={styles.customerInfo}>
                          <span className={styles.customerName}>
                            {transaction.customer.name || "نامشخص"}
                          </span>
                          <span className={styles.customerEmail} dir="ltr">
                            {transaction.customer.email}
                          </span>
                        </div>
                      </td>
                      <td className={styles.amount} dir="ltr">
                        {formatMoney(transaction.amount, transaction.currency)}
                      </td>
                      <td>
                        <span className={getStatusClassName(transaction.status)}>
                          {getTransactionStatusLabel(transaction.status)}
                        </span>
                      </td>
                      <td className={styles.orderId} dir="ltr">
                        {toEnglishDigits(transaction.orderId)}
                      </td>
                      <td className={styles.cardInfo} dir="ltr">
                        {transaction.card.brand} ···· {toEnglishDigits(transaction.card.last4)}
                      </td>
                      <td className={styles.date}>
                        {formatTehranDateTime(transaction.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className={styles.mobileCards}>
              {transactions.map((transaction) => (
                <li key={transaction.id}>
                  <Link
                    className={styles.transactionCard}
                    to={`/transactions/${encodeURIComponent(transaction.id)}`}
                  >
                    <div className={styles.cardHeader}>
                      <TransactionTypeIndicator type={transaction.type} />
                      <span className={getStatusClassName(transaction.status)}>
                        {getTransactionStatusLabel(transaction.status)}
                      </span>
                    </div>
                    <div className={styles.cardCustomer}>
                      <strong>{transaction.customer.name || "نامشخص"}</strong>
                      <span dir="ltr">{transaction.customer.email}</span>
                    </div>
                    <div className={styles.cardAmount} dir="ltr">
                      {formatMoney(transaction.amount, transaction.currency)}
                    </div>
                    <dl className={styles.cardDetails}>
                      <div>
                        <dt>شماره سفارش</dt>
                        <dd dir="ltr">{toEnglishDigits(transaction.orderId)}</dd>
                      </div>
                      <div>
                        <dt>کارت</dt>
                        <dd dir="ltr">
                          {transaction.card.brand} ···· {toEnglishDigits(transaction.card.last4)}
                        </dd>
                      </div>
                      <div>
                        <dt>تاریخ و ساعت</dt>
                        <dd>{formatTehranDateTime(transaction.createdAt)}</dd>
                      </div>
                    </dl>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {filterSheetOpen && (
        <div
          className={styles.overlay}
          onClick={() => setFilterSheetOpen(false)}
        >
          <div
            className={styles.filterSheet}
            onClick={(event) => event.stopPropagation()}
          >
            <div className={styles.sheetHeader}>
              <h2>فیلتر تراکنش‌ها</h2>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                aria-label="بستن فیلترها"
              >
                <X size={20} />
              </button>
            </div>

            <FilterControls
              filters={filters}
              onChange={setFilters}
              onClear={clearFilters}
            />
          </div>
        </div>
      )}

    </section>
  );
}

export default TransactionsSection;
