import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, CreditCard, ReceiptText, RotateCcw, UserRound } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import type { Transaction, TransactionDetails } from "../../types/transactions";
import {
  formatMoney,
  formatTehranDateTime,
  getTransactionStatusLabel,
  getTransactionStatusTone,
  type TransactionStatusTone,
} from "../../utils/transactionPresentation";
import styles from "./TransactionRoute.module.css";

type RouteState =
  | { kind: "loading" }
  | { kind: "found"; transaction: TransactionDetails }
  | { kind: "notFound" }
  | { kind: "error" };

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

const isTransactionDetails = (
  value: unknown,
): value is TransactionDetails =>
  isRecord(value) &&
  isTransaction(value) &&
  Array.isArray(value.refunds) &&
  value.refunds.every(isTransaction);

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
}: {
  state: RouteState;
  onRetry: () => void;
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
              <DetailItem label="نوع تراکنش">
                {transaction.type === "payment" ? "پرداخت" : "بازپرداخت"}
              </DetailItem>
              <DetailItem label="شماره سفارش" dir="ltr">
                {transaction.orderId}
              </DetailItem>
              <DetailItem label="شناسه تراکنش" dir="ltr">
                {transaction.id}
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
                {transaction.card.last4 || "—"}
              </DetailItem>
              <DetailItem label="کشور کارت" dir="ltr">
                {transaction.card.country || "—"}
              </DetailItem>
            </dl>
          </section>

          {(transaction.type === "payment" || transaction.refunds.length > 0) && (
            <section className={`${styles.panel} ${styles.refundsPanel}`}>
              <h2>
                <RotateCcw size={19} aria-hidden="true" />
                تاریخچه بازپرداخت
              </h2>
              {transaction.refunds.length === 0 ? (
                <p className={styles.emptyRefunds}>برای این تراکنش بازپرداختی ثبت نشده است.</p>
              ) : (
                <ul className={styles.refundList}>
                  {transaction.refunds.map((refund) => (
                    <li className={styles.refundItem} key={refund.id}>
                      <DetailItem label="مبلغ">
                        {formatMoney(refund.amount, refund.currency)}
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
                        {refund.id}
                      </DetailItem>
                    </li>
                  ))}
                </ul>
              )}
            </section>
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

  useEffect(() => {
    const controller = new AbortController();
    let isCurrentRequest = true;

    const loadTransaction = async (): Promise<void> => {
      setState({ kind: "loading" });

      try {
        const response = await fetch(
          `/api/v1/transactions/${encodeURIComponent(id ?? "")}`,
          { signal: controller.signal },
        );

        if (!isCurrentRequest) return;
        if (response.status === 404) {
          setState({ kind: "notFound" });
          return;
        }
        if (!response.ok) {
          setState({ kind: "error" });
          return;
        }

        const payload: unknown = await response.json();
        if (!isCurrentRequest) return;
        if (!isTransactionDetails(payload)) {
          setState({ kind: "error" });
          return;
        }

        setState({ kind: "found", transaction: payload });
      } catch (requestError) {
        if (!isCurrentRequest) return;
        if (
          requestError instanceof DOMException &&
          requestError.name === "AbortError"
        ) {
          return;
        }
        setState({ kind: "error" });
      }
    };

    void loadTransaction();

    return () => {
      isCurrentRequest = false;
      controller.abort();
    };
  }, [id, requestVersion]);

  return (
    <TransactionRouteView
      state={state}
      onRetry={() => setRequestVersion((version) => version + 1)}
    />
  );
}

export default TransactionRoute;
