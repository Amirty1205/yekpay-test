import { useEffect, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import FilterControls, { type TransactionFilters } from "./FilterControls";
import styles from "./TransactionsSection.module.css";
import type { Transaction } from "../../types/transactions";
import {
  getNextDate,
  getTehranDate,
  getTehranMidnightIso,
} from "../../utils/tehranDate";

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

function TransactionsSection() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(createInitialFilters);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
  }, [filters.from, filters.to, searchQuery, statusQuery]);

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

        {/* Transaction list will go here */}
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

      {isLoading && <p role="status">در حال دریافت تراکنش‌ها...</p>}
      {error && <p role="alert">{error}</p>}
      {!isLoading && !error && (
        <p role="status">
          {transactions.length} مورد از {total} تراکنش دریافت شد.
        </p>
      )}
    </section>
  );
}

export default TransactionsSection;
