import { useEffect, useState } from "react";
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
import type { Transaction } from "../../types/transactions";
import {
  getNextDate,
  getTehranDate,
  getTehranMidnightIso,
} from "../../utils/tehranDate";
import {
  formatMoney,
  getTransactionStatusLabel,
  getTransactionStatusTone,
  type TransactionStatusTone,
} from "../../utils/transactionPresentation";

interface TransactionsResponse {
  items: Transaction[];
  page: number;
  size: number;
  total: number;
}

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

const formatTransactionDate = (createdAt: string): string => {
  const date = new Date(createdAt);
  if (!Number.isFinite(date.getTime())) return "نامشخص";

  return new Intl.DateTimeFormat("fa-IR", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
};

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

function TransactionTypeIndicator({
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
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const statusQuery = filters.statuses.join(",");
  const searchQuery = search.trim();

  useEffect(() => {
    const controller = new AbortController();
    let isCurrentRequest = true;

    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        page: "1",
        size: "50",
      });
      const from = getTehranMidnightIso(filters.from);
      const nextTo = getNextDate(filters.to);
      const to = nextTo ? getTehranMidnightIso(nextTo) : null;

      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (statusQuery) params.set("status", statusQuery);
      if (searchQuery) params.set("q", searchQuery);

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
            setTransactions(payload.items);
            setTotal(payload.total);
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
  }, [filters.from, filters.to, retryCount, searchQuery, statusQuery]);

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
              {total.toLocaleString("fa-IR")} تراکنش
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
                      aria-label={`نمایش جزئیات تراکنش ${transaction.orderId}`}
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
                        {transaction.orderId}
                      </td>
                      <td className={styles.cardInfo} dir="ltr">
                        {transaction.card.brand} ···· {transaction.card.last4}
                      </td>
                      <td className={styles.date}>
                        {formatTransactionDate(transaction.createdAt)}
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
                        <dd dir="ltr">{transaction.orderId}</dd>
                      </div>
                      <div>
                        <dt>کارت</dt>
                        <dd dir="ltr">
                          {transaction.card.brand} ···· {transaction.card.last4}
                        </dd>
                      </div>
                      <div>
                        <dt>تاریخ و ساعت</dt>
                        <dd>{formatTransactionDate(transaction.createdAt)}</dd>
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
