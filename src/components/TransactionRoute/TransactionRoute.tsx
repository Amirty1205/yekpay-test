import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  CreditCard,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  UserRound,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import type { Transaction, TransactionDetails } from "../../types/transactions";
import RefundSection from "./RefundSection";
import {
  formatMoney,
  formatTehranDateTime,
  getTransactionStatusLabel,
  getTransactionStatusTone,
  toEnglishDigits,
  type TransactionStatusTone,
} from "../../utils/transactionPresentation";
import { addRefundToTransactionDetails } from "../../utils/refunds";
import {
  beginTransactionRefresh,
  fetchTransactionDetails,
} from "./transactionRefresh";
import styles from "./TransactionRoute.module.css";

type RouteState =
  | { kind: "loading" }
  | { kind: "found"; transaction: TransactionDetails }
  | { kind: "notFound" }
  | { kind: "error" };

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

function DetailItem({
  label,
  children,
  dir,
}: {
  label: string;
  children: ReactNode;
  dir?: "ltr" | "rtl";
}) {
  return (
    <div className={styles.detailItem}>
      <dt>{label}</dt>
      <dd dir={dir}>{children}</dd>
    </div>
  );
}

export function TransactionRouteView({
  state,
  onRetry,
  onRefundRegistered = () => undefined,
  onRefresh = () => undefined,
  isRefreshing = false,
  refreshError = null,
}: {
  state: RouteState;
  onRetry: () => void;
  onRefundRegistered?: (refund: Transaction) => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  refreshError?: string | null;
}) {
  const transaction = state.kind === "found" ? state.transaction : null;

  return (
    <section className={styles.page} aria-live="polite">
      <header className={styles.pageHeader}>
        <div className={styles.heading}>
          <h1>جزئیات تراکنش</h1>
          {transaction && (
            <span className={getStatusClassName(transaction.status)}>
              {getTransactionStatusLabel(transaction.status)}
            </span>
          )}
        </div>
        <Link to="/transactions" className={styles.backLink}>
          <ArrowRight size={18} aria-hidden="true" />
          بازگشت به تراکنش‌ها
        </Link>
      </header>

      {isRefreshing && (
        <p className={styles.refreshMessage} role="status">
          در حال به‌روزرسانی اطلاعات تراکنش...
        </p>
      )}

      {state.kind === "loading" && (
        <p className={styles.statePanel} role="status">
          در حال دریافت اطلاعات تراکنش...
        </p>
      )}
      {state.kind === "notFound" && (
        <div className={styles.statePanel} role="status">
          <h2>تراکنش پیدا نشد</h2>
          <p>تراکنشی با این شناسه وجود ندارد.</p>
        </div>
      )}
      {state.kind === "error" && (
        <div className={styles.statePanel} role="alert">
          <h2>دریافت تراکنش ناموفق بود</h2>
          <p>لطفاً دوباره تلاش کنید.</p>
          <button className={styles.retryButton} type="button" onClick={onRetry}>
            تلاش دوباره
          </button>
        </div>
      )}

      {transaction && (
        <div className={styles.content}>
          <section className={`${styles.panel} ${styles.paymentPanel}`}>
            <h2>
              <ReceiptText size={19} aria-hidden="true" />
              {transaction.type === "payment"
                ? "اطلاعات پرداخت"
                : "اطلاعات بازپرداخت"}
            </h2>
            <dl className={styles.detailsGrid}>
              <DetailItem label="مبلغ">
                {formatMoney(transaction.amount, transaction.currency)}
              </DetailItem>
              <DetailItem label="کارمزد خدمات">
                {formatMoney(transaction.fee, transaction.currency)}
              </DetailItem>
              <DetailItem label="نوع تراکنش">
                {transaction.type === "payment" ? "پرداخت" : "بازپرداخت"}
              </DetailItem>
              <DetailItem label="شماره سفارش" dir="ltr">
                {toEnglishDigits(transaction.orderId)}
              </DetailItem>
              <DetailItem label="شناسه تراکنش" dir="ltr">
                {toEnglishDigits(transaction.id)}
              </DetailItem>
              <DetailItem label="تاریخ و ساعت">
                {formatTehranDateTime(transaction.createdAt)}
              </DetailItem>
              {transaction.description && (
                <DetailItem label="توضیحات">
                  {transaction.description}
                </DetailItem>
              )}
            </dl>
            {transaction.type === "refund" && transaction.parentId && (
              <Link
                to={`/transactions/${encodeURIComponent(transaction.parentId)}`}
                className={styles.backLink}
              >
                مشاهده پرداخت اصلی
              </Link>
            )}
          </section>

          <section className={styles.panel}>
            <h2>
              <UserRound size={19} aria-hidden="true" />
              اطلاعات مشتری
            </h2>
            <dl className={styles.detailsGrid}>
              <DetailItem label="نام">{transaction.customer.name || "—"}</DetailItem>
              <DetailItem label="ایمیل" dir="ltr">
                {transaction.customer.email || "—"}
              </DetailItem>
              <DetailItem label="کشور" dir="ltr">
                {transaction.customer.country || "—"}
              </DetailItem>
            </dl>
          </section>

          <section className={styles.panel}>
            <h2>
              <CreditCard size={19} aria-hidden="true" />
              اطلاعات کارت
            </h2>
            <dl className={styles.detailsGrid}>
              <DetailItem label="برند کارت">{transaction.card.brand || "—"}</DetailItem>
              <DetailItem label="چهار رقم آخر" dir="ltr">
                {toEnglishDigits(transaction.card.last4) || "—"}
              </DetailItem>
              <DetailItem label="کشور کارت" dir="ltr">
                {transaction.card.country || "—"}
              </DetailItem>
            </dl>
          </section>

          {(transaction.type === "payment" || transaction.refunds.length > 0) && (
            <section className={`${styles.panel} ${styles.refundsPanel}`}>
              <div className={styles.refundsHeader}>
                <h2>
                  <RotateCcw size={19} aria-hidden="true" />
                  تاریخچه بازپرداخت
                </h2>
                <button
                  type="button"
                  className={styles.refreshButton}
                  aria-label="به‌روزرسانی تاریخچه بازپرداخت"
                  aria-busy={isRefreshing}
                  disabled={isRefreshing}
                  onClick={onRefresh}
                >
                  <RefreshCw
                    className={isRefreshing ? styles.refreshingIcon : undefined}
                    size={18}
                    aria-hidden="true"
                  />
                </button>
              </div>
              {refreshError && (
                <p className={styles.refreshError} role="alert">
                  {refreshError}
                </p>
              )}
              {transaction.refunds.length === 0 ? (
                <p className={styles.emptyRefunds}>برای این تراکنش بازپرداختی ثبت نشده است.</p>
              ) : (
                <ul className={styles.refundList}>
                  {transaction.refunds.map((refund) => (
                    <li className={styles.refundItem} key={refund.id}>
                      <DetailItem label="مبلغ">
                        {formatMoney(refund.amount, refund.currency)}
                      </DetailItem>
                      <DetailItem label="کارمزد خدمات">
                        {formatMoney(refund.fee, refund.currency)}
                      </DetailItem>
                      <div className={styles.detailItem}>
                        <dt>وضعیت</dt>
                        <dd>
                          <span className={getStatusClassName(refund.status)}>
                            {getTransactionStatusLabel(refund.status)}
                          </span>
                        </dd>
                      </div>
                      <DetailItem label="تاریخ و ساعت">
                        {formatTehranDateTime(refund.createdAt)}
                      </DetailItem>
                      <DetailItem label="شناسه تراکنش" dir="ltr">
                        {toEnglishDigits(refund.id)}
                      </DetailItem>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {transaction.type === "payment" && (
            <RefundSection
              transaction={transaction}
              onRefundRegistered={onRefundRegistered}
              onRefresh={onRefresh}
            />
          )}
        </div>
      )}
    </section>
  );
}

function TransactionRoute() {
  const { id } = useParams();
  const [state, setState] = useState<RouteState>({ kind: "loading" });
  const [requestVersion, setRequestVersion] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const transactionRef = useRef<TransactionDetails | null>(null);
  const refreshInFlightRef = useRef(false);
  const routeIdRef = useRef(id);

  useEffect(() => {
    const controller = new AbortController();
    let isCurrentRequest = true;
    const hasCurrentTransaction = transactionRef.current?.id === id;

    if (routeIdRef.current !== id) {
      routeIdRef.current = id;
      refreshInFlightRef.current = false;
    }

    if (hasCurrentTransaction) {
      setIsRefreshing(true);
      setRefreshError(null);
    } else {
      transactionRef.current = null;
      setState({ kind: "loading" });
      setIsRefreshing(false);
    }

    const loadTransaction = async (): Promise<void> => {
      try {
        const result = await fetchTransactionDetails(
          id ?? "",
          controller.signal,
        );
        if (!isCurrentRequest) return;

        if (result.kind === "notFound") {
          if (hasCurrentTransaction) {
            setRefreshError(
              "تراکنش پیدا نشد؛ اطلاعات فعلی بازپرداخت حفظ شد.",
            );
          } else {
            transactionRef.current = null;
            setState({ kind: "notFound" });
          }
          return;
        }

        if (result.kind === "httpError" || result.kind === "invalid") {
          if (hasCurrentTransaction) {
            setRefreshError(
              result.kind === "invalid"
                ? "پاسخ دریافتی برای تراکنش معتبر نیست؛ اطلاعات فعلی حفظ شد."
                : "به‌روزرسانی ناموفق بود؛ اطلاعات فعلی حفظ شد.",
            );
          } else {
            setState({ kind: "error" });
          }
          return;
        }

        transactionRef.current = result.transaction;
        setState({ kind: "found", transaction: result.transaction });
        setRefreshError(null);
      } catch (requestError) {
        if (!isCurrentRequest) return;
        if (
          requestError instanceof DOMException &&
          requestError.name === "AbortError"
        ) {
          return;
        }
        if (hasCurrentTransaction) {
          setRefreshError("ارتباط برای به‌روزرسانی تراکنش برقرار نشد.");
        } else {
          setState({ kind: "error" });
        }
      } finally {
        if (isCurrentRequest) {
          setIsRefreshing(false);
          refreshInFlightRef.current = false;
        }
      }
    };

    void loadTransaction();

    return () => {
      isCurrentRequest = false;
      controller.abort();
    };
  }, [id, requestVersion]);

  const registerRefund = (refund: Transaction): void => {
    const currentTransaction = transactionRef.current;
    if (currentTransaction && currentTransaction.id === id) {
      const updatedTransaction = addRefundToTransactionDetails(
        currentTransaction,
        refund,
      );
      transactionRef.current = updatedTransaction;
      setState({ kind: "found", transaction: updatedTransaction });
    }
  };

  const refreshTransaction = (): void => {
    beginTransactionRefresh(refreshInFlightRef, () => {
      setRefreshError(null);
      setIsRefreshing(true);
      setRequestVersion((version) => version + 1);
    });
  };

  const visibleState =
    state.kind === "found" && state.transaction.id !== id
      ? { kind: "loading" as const }
      : state;

  return (
    <TransactionRouteView
      state={visibleState}
      onRetry={refreshTransaction}
      onRefundRegistered={registerRefund}
      onRefresh={refreshTransaction}
      isRefreshing={isRefreshing}
      refreshError={refreshError}
    />
  );
}

export default TransactionRoute;
