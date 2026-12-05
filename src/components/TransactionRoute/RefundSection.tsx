import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Transaction, TransactionDetails } from "../../types/transactions";
import {
  formatMoney,
  getCurrencyFractionDigits,
} from "../../utils/transactionPresentation";
import {
  getRemainingRefundableAmount,
  prepareRefundAttempt,
  runRefundSubmission,
  type RefundAttempt,
} from "../../utils/refunds";
import {
  submitRefundAttempt,
  type RefundApiResult,
} from "../../utils/refundApi";
import styles from "./RefundSection.module.css";

type FormMode = "full" | "partial";
type Step = "form" | "confirmation" | "retry" | "conflict";
type Message = { kind: "success" | "error" | "info"; text: string };

function getValidationMessage(
  result: Exclude<ReturnType<typeof prepareRefundAttempt>, { kind: "ready" }>,
): string {
  switch (result.kind) {
    case "missingReason":
      return "لطفاً دلیل بازپرداخت را وارد کنید.";
    case "invalidAmount":
      return "مبلغ واردشده معتبر نیست یا با دقت اعشار ارز سازگار نیست.";
    case "amountExceedsBalance":
      return "مبلغ بازپرداخت نمی‌تواند از مانده قابل بازپرداخت بیشتر باشد.";
    case "noBalance":
      return "مانده‌ای برای بازپرداخت وجود ندارد.";
  }
}

function getApiMessage(result: RefundApiResult): Message {
  switch (result.kind) {
    case "created":
      return {
        kind: "success",
        text:
          result.refund?.status === "succeeded"
            ? "بازپرداخت با موفقیت ثبت و پردازش شد."
            : result.refund?.status === "failed"
              ? "درخواست ثبت شد، اما پردازش بازپرداخت ناموفق بود."
              : "درخواست بازپرداخت با وضعیت «در انتظار» ثبت شد.",
      };
    case "conflict":
      return {
        kind: "error",
        text: "این کلید با اطلاعات متفاوتی استفاده شده است. برای جلوگیری از ثبت تکراری، وضعیت تراکنش را بررسی کنید.",
      };
    case "notRefundable":
      return {
        kind: "error",
        text: "این پرداخت دیگر واجد شرایط بازپرداخت نیست.",
      };
    case "amountExceedsBalance":
      return {
        kind: "error",
        text: "مبلغ درخواست‌شده از مانده قابل بازپرداخت بیشتر است.",
      };
    case "rateLimited":
      return {
        kind: "info",
        text:
          result.retryAfterSeconds === null
            ? "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید."
            : `تعداد درخواست‌ها زیاد است. ${result.retryAfterSeconds} ثانیه دیگر دوباره تلاش کنید.`,
      };
    case "serverError":
      return {
        kind: "error",
        text: "خطای سرور رخ داد. می‌توانید همین درخواست را با همان کلید دوباره ارسال کنید.",
      };
    case "uncertain":
      return {
        kind: "info",
        text:
          result.source === "timeout"
            ? "مهلت درخواست تمام شد و ممکن است بازپرداخت ثبت شده باشد. جزئیات در حال به‌روزرسانی است؛ برای تلاش دوباره از همان درخواست استفاده کنید."
            : "ارتباط قطع شد و نتیجه درخواست مشخص نیست. ممکن است بازپرداخت ثبت شده باشد؛ جزئیات در حال بررسی است و تلاش دوباره از همان درخواست انجام می‌شود.",
      };
    case "rejected":
      return {
        kind: "error",
        text: `درخواست بازپرداخت پذیرفته نشد (کد ${result.status}).`,
      };
  }
}

function RefundSection({
  transaction,
  onRefundRegistered,
  onRefresh,
}: {
  transaction: TransactionDetails;
  onRefundRegistered: (refund: Transaction) => void;
  onRefresh: () => void;
}) {
  const [mode, setMode] = useState<FormMode>("full");
  const [partialAmount, setPartialAmount] = useState("");
  const [reason, setReason] = useState("");
  const [step, setStep] = useState<Step>("form");
  const [attempt, setAttempt] = useState<RefundAttempt | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);
  const [canEditAttempt, setCanEditAttempt] = useState(false);
  const submissionLock = useRef(false);

  const remainingAmount = getRemainingRefundableAmount(transaction);
  const isEligible = remainingAmount > 0n;

  useEffect(() => {
    if (retryAfterSeconds <= 0) return undefined;
    const timer = setTimeout(
      () => setRetryAfterSeconds((seconds) => Math.max(0, seconds - 1)),
      1_000,
    );
    return () => clearTimeout(timer);
  }, [retryAfterSeconds]);

  const handlePrepare = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setMessage(null);

    const prepared = prepareRefundAttempt({
      mode,
      amount: partialAmount,
      reason,
      currency: transaction.currency,
      remainingAmount,
    });

    if (prepared.kind !== "ready") {
      setMessage({ kind: "error", text: getValidationMessage(prepared) });
      return;
    }

    setAttempt(prepared.attempt);
    setStep("confirmation");
  };

  const handleSubmitAttempt = async (): Promise<void> => {
    if (!attempt) return;

    const submission = await runRefundSubmission(submissionLock, async () => {
      setIsSubmitting(true);
      try {
        return await submitRefundAttempt(transaction.id, attempt);
      } finally {
        setIsSubmitting(false);
      }
    });

    if (!submission.started) return;
    const result = submission.value;
    setMessage(getApiMessage(result));

    if (result.kind === "created") {
      if (result.refund) onRefundRegistered(result.refund);
      setAttempt(null);
      setStep("form");
      setMode("full");
      setPartialAmount("");
      setReason("");
      setCanEditAttempt(false);
      onRefresh();
      return;
    }

    if (result.kind === "uncertain") {
      setStep("retry");
      setCanEditAttempt(false);
      onRefresh();
      return;
    }

    if (result.kind === "conflict") {
      setStep("conflict");
      setCanEditAttempt(false);
      onRefresh();
      return;
    }

    if (result.kind === "rateLimited") {
      setStep("retry");
      setCanEditAttempt(true);
      setRetryAfterSeconds(result.retryAfterSeconds ?? 1);
      return;
    }

    if (result.kind === "serverError") {
      setStep("retry");
      setCanEditAttempt(true);
      return;
    }

    setAttempt(null);
    setStep("form");
    setCanEditAttempt(false);
    onRefresh();
  };

  const returnToForm = (): void => {
    setAttempt(null);
    setStep("form");
    setCanEditAttempt(false);
    setMessage(null);
  };

  return (
    <section className={styles.section} aria-labelledby="refund-section-title">
      <h2 id="refund-section-title">درخواست بازپرداخت</h2>
      <p className={styles.remaining}>
        مانده قابل بازپرداخت:
        <strong>{formatMoney(remainingAmount.toString(), transaction.currency)}</strong>
      </p>

      {!isEligible ? (
        <p className={styles.ineligible} role="status">
          این تراکنش برای بازپرداخت واجد شرایط نیست یا مانده قابل بازپرداختی ندارد.
        </p>
      ) : (
        <>
          {step === "form" && (
            <form className={styles.form} onSubmit={handlePrepare}>
              <fieldset className={styles.modeFieldset}>
                <legend>نوع بازپرداخت</legend>
                <label className={styles.radioLabel}>
                  <input
                    checked={mode === "full"}
                    name="refund-mode"
                    onChange={() => setMode("full")}
                    type="radio"
                    value="full"
                  />
                  بازپرداخت کامل
                </label>
                <label className={styles.radioLabel}>
                  <input
                    checked={mode === "partial"}
                    name="refund-mode"
                    onChange={() => setMode("partial")}
                    type="radio"
                    value="partial"
                  />
                  بازپرداخت جزئی
                </label>
              </fieldset>

              {mode === "partial" && (
                <label className={styles.field}>
                  <span>مبلغ بازپرداخت ({transaction.currency})</span>
                  <input
                    dir="ltr"
                    inputMode="decimal"
                    onChange={(event) => setPartialAmount(event.target.value)}
                    placeholder={
                      getCurrencyFractionDigits(transaction.currency) === 0
                        ? "0"
                        : `0.${"0".repeat(
                            getCurrencyFractionDigits(transaction.currency),
                          )}`
                    }
                    type="text"
                    value={partialAmount}
                  />
                </label>
              )}

              <label className={styles.field}>
                <span>دلیل بازپرداخت</span>
                <textarea
                  onChange={(event) => setReason(event.target.value)}
                  required
                  rows={3}
                  value={reason}
                />
              </label>

              {message && (
                <p className={styles[message.kind]} role="alert">
                  {message.text}
                </p>
              )}
              <button className={styles.primaryButton} type="submit">
                ادامه و بررسی درخواست
              </button>
            </form>
          )}

          {step === "confirmation" && attempt && (
            <div className={styles.confirmation} role="group" aria-label="تأیید بازپرداخت">
              <p>مبلغ بازپرداخت: <strong>{formatMoney(attempt.body.amount, transaction.currency)}</strong></p>
              <p>دلیل: <strong>{attempt.body.reason}</strong></p>
              <p>آیا از ثبت این درخواست بازپرداخت مطمئن هستید؟</p>
              {message && (
                <p className={styles[message.kind]} role="alert">
                  {message.text}
                </p>
              )}
              <div className={styles.actions}>
                <button
                  className={styles.primaryButton}
                  disabled={isSubmitting}
                  onClick={() => void handleSubmitAttempt()}
                  type="button"
                >
                  {isSubmitting ? "در حال ارسال..." : "تأیید و ثبت بازپرداخت"}
                </button>
                <button
                  className={styles.secondaryButton}
                  disabled={isSubmitting}
                  onClick={returnToForm}
                  type="button"
                >
                  بازگشت و ویرایش
                </button>
              </div>
            </div>
          )}

          {(step === "retry" || step === "conflict") && attempt && (
            <div className={styles.retryPanel} aria-live="polite">
              {message && (
                <p className={styles[message.kind]} role="alert">
                  {message.text}
                </p>
              )}
              <div className={styles.actions}>
                {step === "retry" && (
                  <button
                    className={styles.primaryButton}
                    disabled={isSubmitting || retryAfterSeconds > 0}
                    onClick={() => void handleSubmitAttempt()}
                    type="button"
                  >
                    {isSubmitting
                      ? "در حال ارسال..."
                      : retryAfterSeconds > 0
                        ? `تلاش دوباره پس از ${retryAfterSeconds} ثانیه`
                        : "تلاش دوباره با همان درخواست"}
                  </button>
                )}
                <button
                  className={styles.secondaryButton}
                  onClick={onRefresh}
                  type="button"
                >
                  بررسی دوباره وضعیت تراکنش
                </button>
                {canEditAttempt && (
                  <button
                    className={styles.textButton}
                    onClick={returnToForm}
                    type="button"
                  >
                    ویرایش درخواست
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default RefundSection;
