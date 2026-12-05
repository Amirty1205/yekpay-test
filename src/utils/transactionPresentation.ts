const currencyFractionDigits: Record<string, number> = {
  EUR: 2,
  USD: 2,
  GBP: 2,
  AED: 2,
  TRY: 2,
  JPY: 0,
  KWD: 3,
};

const currencySymbols: Record<string, string> = {
  EUR: "€",
  USD: "$",
  GBP: "£",
  AED: "د.إ",
  TRY: "₺",
  JPY: "¥",
  KWD: "د.ك",
};

export const toEnglishDigits = (value: string): string =>
  value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });

export const getCurrencyFractionDigits = (currency: string): number =>
  currencyFractionDigits[currency] ?? 2;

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

export const formatMoney = (
  amount: string,
  currency: string,
  locale = "en-US",
): string => {
  const symbol = currencySymbols[currency] ?? currency;
  if (!/^-?\d+$/.test(amount)) {
    return `${toEnglishDigits(amount)} ${symbol}`.trim();
  }

  const fractionDigits = getCurrencyFractionDigits(currency);
  const minorUnits = BigInt(amount);
  const absoluteMinorUnits = minorUnits < 0n ? -minorUnits : minorUnits;
  const divisor = 10n ** BigInt(fractionDigits);
  const majorUnits = absoluteMinorUnits / divisor;
  const formattedMajorUnits = toEnglishDigits(
    new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
    }).format(majorUnits),
  );
  const sign = minorUnits < 0n ? "−" : "";

  if (fractionDigits === 0) {
    return `${sign}${symbol} ${formattedMajorUnits}`.trim();
  }

  const minorFraction = absoluteMinorUnits % divisor;
  const formattedFraction = toEnglishDigits(
    new Intl.NumberFormat(locale, {
      minimumIntegerDigits: fractionDigits,
      maximumFractionDigits: 0,
      useGrouping: false,
    }).format(minorFraction),
  );
  const decimalSeparator =
    new Intl.NumberFormat(locale)
      .formatToParts(1.1)
      .find((part) => part.type === "decimal")?.value ?? ".";

  return `${sign}${symbol} ${formattedMajorUnits}${decimalSeparator}${formattedFraction}`.trim();
};

export const formatTehranDateTime = (createdAt: string): string => {
  const date = new Date(createdAt);
  if (!Number.isFinite(date.getTime())) return "نامشخص";

  return toEnglishDigits(
    new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-latn", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date),
  );
};

export const getTransactionStatusLabel = (status: string): string =>
  statusLabels[status] ??
  (toEnglishDigits(status.trim().replace(/_/g, " ")) || "نامشخص");

export const getTransactionStatusTone = (
  status: string,
): TransactionStatusTone => statusTones[status] ?? "unknown";
