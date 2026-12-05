import { useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import FilterControls, { type TransactionFilters } from "./FilterControls";
import styles from "./TransactionsSection.module.css";

const INITIAL_FILTERS: TransactionFilters = {
  from: "",
  to: "",
  statuses: [],
};

function TransactionsSection() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(INITIAL_FILTERS);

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

        <FilterControls filters={filters} onChange={setFilters} />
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

            <FilterControls filters={filters} onChange={setFilters} />
          </div>
        </div>
      )}
    </section>
  );
}

export default TransactionsSection;
