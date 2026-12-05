import { describe, expect, it } from "vitest";
import {
  formatMoney,
  formatTehranDateTime,
  getTransactionStatusLabel,
  getTransactionStatusTone,
} from "./transactionPresentation";

describe("formatMoney", () => {
  it("formats currencies with two decimal places from integer minor units", () => {
    expect(formatMoney("12345", "EUR")).toBe("۱۲۳٫۴۵ EUR");
  });

  it("does not display fractional digits for JPY", () => {
    expect(formatMoney("18000", "JPY")).toBe("۱۸٬۰۰۰ JPY");
  });

  it("formats KWD with three decimal places", () => {
    expect(formatMoney("45250", "KWD")).toBe("۴۵٫۲۵۰ KWD");
  });

  it("supports English digits and separators when requested", () => {
    expect(formatMoney("123456789", "USD", "en-US")).toBe(
      "1,234,567.89 USD",
    );
    expect(formatMoney("18000", "JPY", "en-US")).toBe("18,000 JPY");
  });

  it("preserves precision for large amounts and handles invalid strings safely", () => {
    expect(formatMoney("900719925474099312345", "USD")).toBe(
      "۹٬۰۰۷٬۱۹۹٬۲۵۴٬۷۴۰٬۹۹۳٬۱۲۳٫۴۵ USD",
    );
    expect(formatMoney("invalid", "USD")).toBe("invalid USD");
  });
});

describe("formatTehranDateTime", () => {
  it("formats timestamps in Tehran time and handles invalid values", () => {
    expect(formatTehranDateTime("2026-12-05T08:00:00.000Z")).toContain("۱۴۰۵");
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
  });
});
