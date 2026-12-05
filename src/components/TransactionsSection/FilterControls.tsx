import styles from "./FilterControls.module.css";
import JalaliDatePicker from "./JalaliDatePicker";

export type TransactionFilters = {
  from: string;
  to: string;
  statuses: string[];
};

type Props = {
  filters: TransactionFilters;
  onChange: (filters: TransactionFilters) => void;
  onClear: () => void;
};

const STATUS_OPTIONS = [
  { value: "succeeded", label: "موفق" },
  { value: "pending", label: "در انتظار" },
  { value: "failed", label: "ناموفق" },
  { value: "under_review", label: "در حال بررسی" },
  { value: "partially_refunded", label: "بازپرداخت جزئی" },
  { value: "refunded", label: "بازپرداخت کامل" },
];

function FilterControls({ filters, onChange, onClear }: Props) {
  const updateDate = (field: "from" | "to", value: string) => {
    onChange({ ...filters, [field]: value });
  };

  const toggleStatus = (status: string) => {
    const statuses = filters.statuses.includes(status)
      ? filters.statuses.filter((item) => item !== status)
      : [...filters.statuses, status];

    onChange({ ...filters, statuses });
  };

  return (
    <div className={styles.filters}>
      <div className={styles.filterGroup}>
        <h3>بازه زمانی</h3>

        <div className={styles.dateFilter}>
          از تاریخ
          <JalaliDatePicker
            label="از تاریخ"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(value) => updateDate("from", value)}
          />
        </div>

        <div className={styles.dateFilter}>
          تا تاریخ
          <JalaliDatePicker
            label="تا تاریخ"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(value) => updateDate("to", value)}
          />
        </div>
      </div>

      <div className={styles.filterGroup}>
        <h3>وضعیت تراکنش</h3>

        <div className={styles.statusList}>
          {STATUS_OPTIONS.map((status) => (
            <label key={status.value} className={styles.statusOption}>
              <input
                type="checkbox"
                checked={filters.statuses.includes(status.value)}
                onChange={() => toggleStatus(status.value)}
              />
              {status.label}
            </label>
          ))}
        </div>
      </div>

      <button
        type="button"
        className={styles.clearButton}
        onClick={onClear}
      >
        پاک کردن فیلترها
      </button>
    </div>
  );
}

export default FilterControls;
