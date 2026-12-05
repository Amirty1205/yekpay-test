const currencyFractionDigits: Record<string, number> = {
  EUR: 2,
  USD: 2,
  GBP: 2,
  AED: 2,
  TRY: 2,
  JPY: 0,
  KWD: 3,
};

const statusLabels: Record<string, string> = {
  succeeded: "موفق",
  pending: "در انتظار",
  failed: "ناموفق",
  under_review: "در حال بررسی",
  partially_refunded: "بازپرداخت جزئی",
  refunded: "بازپرداخت کامل",
};

export type TransactionStatusTone =
  | "success"
  | "pending"
  | "failed"
  | "review"
  | "partial"
  | "refunded"
  | "unknown";

const statusTones: Record<string, TransactionStatusTone> = {
  succeeded: "success",
  pending: "pending",
  failed: "failed",
  under_review: "review",
  partially_refunded: "partial",
  refunded: "refunded",
};

export const formatMoney = (amount: string, currency: string): string => {
  if (!/^-?\d+$/.test(amount)) {
    return `${amount} ${currency}`.trim();
  }

  const fractionDigits = currencyFractionDigits[currency] ?? 2;
  const minorUnits = BigInt(amount);
  const absoluteMinorUnits = minorUnits < 0n ? -minorUnits : minorUnits;
  const divisor = 10n ** BigInt(fractionDigits);
  const majorUnits = absoluteMinorUnits / divisor;
  const formattedMajorUnits = new Intl.NumberFormat("fa-IR", {
    maximumFractionDigits: 0,
  }).format(majorUnits);
  const sign = minorUnits < 0n ? "−" : "";

  if (fractionDigits === 0) {
    return `${sign}${formattedMajorUnits} ${currency}`.trim();
  }

  const minorFraction = absoluteMinorUnits % divisor;
  const formattedFraction = new Intl.NumberFormat("fa-IR", {
    minimumIntegerDigits: fractionDigits,
    maximumFractionDigits: 0,
    useGrouping: false,
  }).format(minorFraction);

  return `${sign}${formattedMajorUnits}٫${formattedFraction} ${currency}`.trim();
};

export const getTransactionStatusLabel = (status: string): string =>
  statusLabels[status] ?? (status.trim().replace(/_/g, " ") || "نامشخص");

export const getTransactionStatusTone = (
  status: string,
): TransactionStatusTone => statusTones[status] ?? "unknown";
