import { describe, expect, it } from "vitest";
import {
  formatMoney,
  formatTehranDateTime,
  getTransactionStatusLabel,
  getTransactionStatusTone,
  toEnglishDigits,
} from "./transactionPresentation";

describe("formatMoney", () => {
  it("formats currencies with two decimal places from integer minor units", () => {
    expect(formatMoney("12345", "EUR")).toBe("€ 123.45");
  });

  it("does not display fractional digits for JPY", () => {
    expect(formatMoney("18000", "JPY")).toBe("¥ 18,000");
  });

  it("formats KWD with three decimal places", () => {
    expect(formatMoney("45250", "KWD")).toBe("د.ك 45.250");
  });

  it("uses symbols and English digits for the other mock currencies", () => {
    expect(formatMoney("8000", "GBP")).toBe("£ 80.00");
    expect(formatMoney("125000", "USD")).toBe("$ 1,250.00");
    expect(formatMoney("125000", "AED")).toBe("د.إ 1,250.00");
    expect(formatMoney("8000", "TRY")).toBe("₺ 80.00");
  });

  it("supports large amounts without floating-point precision loss", () => {
    expect(formatMoney("123456789", "USD", "en-US")).toBe(
      "$ 1,234,567.89",
    );
    expect(formatMoney("900719925474099312345", "USD")).toBe(
      "$ 9,007,199,254,740,993,123.45",
    );
    expect(formatMoney("invalid", "USD")).toBe("invalid $");
  });

  it("converts Persian and Arabic-Indic digits to English digits", () => {
    expect(toEnglishDigits("۱۴۰۵-۱۲-۳۱ / ١٢٣")).toBe("1405-12-31 / 123");
  });
});

describe("formatTehranDateTime", () => {
  it("formats Jalali timestamps in Tehran time with English digits", () => {
    const formatted = formatTehranDateTime("2026-12-05T08:00:00.000Z");
    expect(formatted).toContain("1405");
    expect(formatted).toContain("آذر");
    expect(formatted).not.toMatch(/[۰-۹٠-٩]/);
  });

  it("handles invalid values", () => {
    expect(formatTehranDateTime("not-a-date")).toBe("نامشخص");
  });
});

describe("transaction status presentation", () => {
  it.each([
    ["succeeded", "موفق", "success"],
    ["pending", "در انتظار", "pending"],
    ["failed", "ناموفق", "failed"],
    ["under_review", "در حال بررسی", "review"],
    ["partially_refunded", "بازپرداخت جزئی", "partial"],
    ["refunded", "بازپرداخت کامل", "refunded"],
  ] as const)("maps %s to a Persian label and tone", (status, label, tone) => {
    expect(getTransactionStatusLabel(status)).toBe(label);
    expect(getTransactionStatusTone(status)).toBe(tone);
  });

  it("uses a readable neutral fallback for unknown statuses", () => {
    expect(getTransactionStatusLabel("chargeback_pending")).toBe(
      "chargeback pending",
    );
    expect(getTransactionStatusTone("chargeback_pending")).toBe("unknown");
    expect(getTransactionStatusLabel("")).toBe("نامشخص");
    expect(getTransactionStatusLabel("unknown_١٢")).toBe("unknown 12");
  });
});
