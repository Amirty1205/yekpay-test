
import { describe, it, expect } from "vitest";
import { generateTransactions } from "./transactionGenerator";

describe("generateTransactions", () => {
  it("generates the requested number of transactions", () => {
    const transactions = generateTransactions(3000);

    expect(transactions).toHaveLength(3000);
  });

  it("generates timestamps within the requested Tehran day", () => {
    const referenceDate = new Date("2026-12-04T12:00:00Z");
    const transactions = generateTransactions(100, referenceDate);

    const expectedDay = "2026-12-04";

    for (const transaction of transactions) {
      const transactionDay = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Tehran",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(transaction.createdAt));

      expect(transactionDay).toBe(expectedDay);
    }
  });

  it("sorts transactions from newest to oldest", () => {
    const transactions = generateTransactions(100);

    for (let i = 1; i < transactions.length; i++) {
      const previous = new Date(transactions[i - 1].createdAt).getTime();
      const current = new Date(transactions[i].createdAt).getTime();

      expect(previous).toBeGreaterThanOrEqual(current);
    }
  });

  it("generates valid currencies and statuses", () => {
    const transactions = generateTransactions(1000);

    const validCurrencies = [
      "EUR", "USD", "GBP", "AED", "TRY", "JPY", "KWD",
    ];

    const validStatuses = [
      "succeeded",
      "pending",
      "failed",
      "refunded",
      "partially_refunded",
      "under_review",
    ];

    for (const transaction of transactions) {
      expect(validCurrencies).toContain(transaction.currency);
      expect(validStatuses).toContain(transaction.status);
    }
  });
});
