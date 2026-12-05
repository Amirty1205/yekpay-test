import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  DollarSign,
  Euro,
  JapaneseYen,
  PoundSterling,
  TurkishLira,
  UserRound,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import styles from "./OverviewHeader.module.css";
import { subscribeToTransactionStore } from "../../data/transactionStore";
import type { Transaction } from "../../types/transactions";
import {
  calculateCurrencyTotals,
  fetchTodaysTransactions,
  filterTehranDayTransactions,
  type CurrencyTotal,
} from "../../utils/currencyTotals";
import { formatMoney } from "../../utils/transactionPresentation";

type CurrencyTotalsState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; totals: CurrencyTotal[] };

function formatCount(count: number) {
  return `${count.toLocaleString("en-US")} تراکنش`;
}

const currencyIcons: Record<string, LucideIcon | undefined> = {
  USD: DollarSign,
  EUR: Euro,
  GBP: PoundSterling,
  JPY: JapaneseYen,
  TRY: TurkishLira,
};

function CurrencyIcon({ code }: { code: string }) {
  const Icon = currencyIcons[code];
  if (!Icon) return null;

  return (
    <Icon
      className={styles.currencyIcon}
      size={14}
      strokeWidth={2}
      aria-hidden="true"
    />
  );
}

export function CurrencyTotalsStateMessage({
  state,
  onRetry,
}: {
  state: CurrencyTotalsState;
  onRetry: () => void;
}) {
  if (state.kind === "loading") {
    return (
      <p className={styles.stateMessage} role="status">
        در حال دریافت مجموع تراکنش‌ها...
      </p>
    );
  }

  if (state.kind === "error") {
    return (
      <div className={styles.errorState} role="alert">
        <p>دریافت مجموع تراکنش‌ها ناموفق بود: {state.message}</p>
        <button type="button" onClick={onRetry}>
          تلاش دوباره
        </button>
      </div>
    );
  }

  if (state.totals.length === 0) {
    return (
      <p className={styles.stateMessage}>
        امروز تراکنش موفقی برای نمایش وجود ندارد.
      </p>
    );
  }

  return null;
}

function OverviewHeader() {
  const [isCurrencySheetOpen, setIsCurrencySheetOpen] = useState(false)
  const [currencyState, setCurrencyState] = useState<CurrencyTotalsState>({
    kind: "loading",
  });
  const [retryCount, setRetryCount] = useState(0);
  const storeRevision = useRef(0);
  const latestStoreSnapshot = useRef<readonly Transaction[] | null>(null);

  const retry = () => {
    setCurrencyState({ kind: "loading" });
    setRetryCount((count) => count + 1);
  };

  useEffect(
    () =>
      subscribeToTransactionStore((change) => {
        latestStoreSnapshot.current = change.snapshot;
        storeRevision.current += 1;
        const todaysTransactions = filterTehranDayTransactions(
          change.snapshot,
        );
        setCurrencyState({
          kind: "loaded",
          totals: calculateCurrencyTotals(todaysTransactions),
        });
      }),
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    let isCurrentRequest = true;
    const requestStoreRevision = storeRevision.current;

    const loadTotals = async () => {
      try {
        const apiTransactions = await fetchTodaysTransactions(
          controller.signal,
        );
        if (isCurrentRequest) {
          const currentTransactions =
            storeRevision.current !== requestStoreRevision &&
            latestStoreSnapshot.current
              ? filterTehranDayTransactions(latestStoreSnapshot.current)
              : apiTransactions;
          setCurrencyState({
            kind: "loaded",
            totals: calculateCurrencyTotals(currentTransactions),
          });
        }
      } catch (requestError) {
        if (!isCurrentRequest) return;
        if (
          storeRevision.current !== requestStoreRevision &&
          latestStoreSnapshot.current
        ) {
          return;
        }
        if (
          requestError instanceof DOMException &&
          requestError.name === "AbortError"
        ) {
          return;
        }

        setCurrencyState({
          kind: "error",
          message:
            requestError instanceof Error
              ? requestError.message
              : "خطای نامشخص",
        });
      }
    };

    void loadTotals();

    return () => {
      isCurrentRequest = false;
      controller.abort();
    };
  }, [retryCount]);

  const totals =
    currencyState.kind === "loaded" ? currencyState.totals : [];
  const [dominantCurrency, ...otherCurrencies] = totals.slice(0, 3);

  useEffect(() => {
    if (!isCurrencySheetOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsCurrencySheetOpen(false)
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isCurrencySheetOpen])

  return (
    <>
      <header className={styles.header} aria-label="خلاصه تراکنش‌های امروز">
        <div className={styles.content}>
          <div className={styles.topBar}>
            <div className={styles.avatar} role="img" aria-label="تصویر پروفایل پذیرنده">
              <UserRound size={22} strokeWidth={1.8} aria-hidden="true" />
            </div>
          </div>

          <div className={styles.summary}>
            <p className={styles.eyebrow}>تراکنش‌های امروز</p>

            {dominantCurrency ? (
              <>
                <div className={styles.primaryTotal}>
                  <div className={styles.primaryCodeRow}>
                    <span className={styles.currencyLabel}>
                      <span className={styles.primaryCode} dir="ltr">
                        {dominantCurrency.code}
                      </span>
                      <CurrencyIcon code={dominantCurrency.code} />
                    </span>
                    <span className={styles.primaryMeta}>
                      {formatCount(dominantCurrency.count)}
                    </span>
                  </div>
                  <strong className={styles.primaryAmount}>
                    {formatMoney(
                      dominantCurrency.amount,
                      dominantCurrency.code,
                      "en-US",
                    )}
                  </strong>
                </div>

                <div className={styles.secondaryTotals}>
                  {otherCurrencies.map((currency) => (
                    <div key={currency.code} className={styles.secondaryTotal}>
                      <div className={styles.secondaryHead}>
                        <span className={styles.currencyLabel}>
                          <span className={styles.secondaryCode} dir="ltr">
                            {currency.code}
                          </span>
                          <CurrencyIcon code={currency.code} />
                        </span>
                        <span className={styles.secondaryMeta}>
                          {formatCount(currency.count)}
                        </span>
                      </div>
                      <strong className={styles.secondaryAmount}>
                        {formatMoney(currency.amount, currency.code, "en-US")}
                      </strong>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <CurrencyTotalsStateMessage
                state={currencyState}
                onRetry={retry}
              />
            )}
          </div>

          <button
            type="button"
            className={styles.moreButton}
            onClick={() => setIsCurrencySheetOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={isCurrencySheetOpen}
          >
            <span>همه ارزها</span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      {isCurrencySheetOpen && (
        <div
          className={styles.overlay}
          role="presentation"
          onClick={() => setIsCurrencySheetOpen(false)}
        >
          <section
            className={styles.sheet}
            role="dialog"
            aria-modal="true"
            aria-labelledby="currency-sheet-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className={styles.sheetHandle} aria-hidden="true" />

            <div className={styles.sheetHead}>
              <div>
                <h2 id="currency-sheet-title" className={styles.sheetTitle}>
                  همه ارزها
                </h2>
                <p className={styles.sheetSubtitle}>مجموع تراکنش‌های امروز به تفکیک ارز</p>
              </div>

              <button
                type="button"
                className={styles.closeButton}
                onClick={() => setIsCurrencySheetOpen(false)}
                aria-label="بستن"
                autoFocus
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {currencyState.kind === "loaded" && totals.length > 0 ? (
              <ul className={styles.currencyList}>
                {totals.map((currency) => (
                  <li key={currency.code} className={styles.currencyRow}>
                    <div>
                      <div className={styles.currencyLabel}>
                        <span className={styles.currencyCode} dir="ltr">
                          {currency.code}
                        </span>
                        <CurrencyIcon code={currency.code} />
                      </div>
                      <span className={styles.currencyCount}>
                        {formatCount(currency.count)}
                      </span>
                    </div>
                    <strong className={styles.currencyAmount}>
                      {formatMoney(currency.amount, currency.code, "en-US")}
                    </strong>
                  </li>
                ))}
              </ul>
            ) : (
              <CurrencyTotalsStateMessage
                state={currencyState}
                onRetry={retry}
              />
            )}
          </section>
        </div>
      )}
    </>
  )
}

export default OverviewHeader
