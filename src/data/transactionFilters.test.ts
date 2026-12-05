import { describe, it, expect } from "vitest";
import { filterTransactions } from "./transactionFilters";
import type { Transaction } from "../types/transactions";

const transactions: Transaction[] = [
  {
    id: "1",
    type: "payment",
    parentId: null,
    status: "succeeded",
    amount: "10000",
    fee: "200",
    currency: "EUR",
    createdAt: "2026-12-04T08:00:00.000Z",
    orderId: "ORD-001",
    customer: {
      name: "John Smith",
      email: "john@example.com",
      country: "GB",
    },
    card: {
      brand: "Visa",
      last4: "1234",
      country: "GB",
    },
    description: null,
  },
  {
    id: "2",
    type: "payment",
    parentId: null,
    status: "pending",
    amount: "20000",
    fee: "400",
    currency: "USD",
    createdAt: "2026-12-04T12:00:00.000Z",
    orderId: "ORD-002",
    customer: {
      name: "Emma Wilson",
      email: "emma@example.com",
      country: "US",
    },
    card: {
      brand: "Mastercard",
      last4: "5678",
      country: "US",
    },
    description: null,
  },
  {
    id: "3",
    type: "payment",
    parentId: null,
    status: "failed",
    amount: "30000",
    fee: "600",
    currency: "GBP",
    createdAt: "2026-12-05T08:00:00.000Z",
    orderId: "ORD-003",
    customer: {
      name: "Oliver Brown",
      email: "oliver@example.com",
      country: "DE",
    },
    card: {
      brand: "Visa",
      last4: "9012",
      country: "DE",
    },
    description: null,
  },
];

describe("filterTransactions", () => {
  it("filters transactions from a given date", () => {
    const result = filterTransactions(transactions, {
      from: "2026-12-04T12:00:00.000Z",
    });

    expect(result.map((transaction) => transaction.id)).toEqual(["2", "3"]);
  });

  it("filters transactions before a given date", () => {
    const result = filterTransactions(transactions, {
      to: "2026-12-05T00:00:00.000Z",
    });

    expect(result.map((transaction) => transaction.id)).toEqual(["1", "2"]);
  });

  it("filters by status", () => {
    const result = filterTransactions(transactions, {
      status: "succeeded,failed",
    });

    expect(result.map((transaction) => transaction.id)).toEqual(["1", "3"]);
  });

  it("combines date and status filters", () => {
    const result = filterTransactions(transactions, {
      from: "2026-12-04T00:00:00.000Z",
      to: "2026-12-05T00:00:00.000Z",
      status: "pending",
    });

    expect(result.map((transaction) => transaction.id)).toEqual(["2"]);
  });

  it("searches by order ID", () => {
    const result = filterTransactions(transactions, { q: "ORD-001" });
    expect(result.map((t) => t.id)).toEqual(["1"]);
  });

  it("searches by customer email case-insensitively", () => {
    const result = filterTransactions(transactions, {
      q: "JOHN@EXAMPLE.COM",
    });
    expect(result.map((t) => t.id)).toEqual(["1"]);
  });

  it("searches by card's last four digits", () => {
    const result = filterTransactions(transactions, { q: "5678" });
    expect(result.map((t) => t.id)).toEqual(["2"]);
  });

  it("does not modify the original array", () => {
    const original = [...transactions];

    filterTransactions(transactions, {
      status: "failed",
    });

    expect(transactions).toEqual(original);
  });

  it("includes a transaction exactly at the from boundary", () => {
    const result = filterTransactions(transactions, {
      from: "2026-12-04T12:00:00.000Z",
    });

    expect(result.map((transaction) => transaction.id)).toContain("2");
  });

  it("excludes a transaction exactly at the to boundary", () => {
    const result = filterTransactions(transactions, {
      to: "2026-12-04T12:00:00.000Z",
    });

    expect(result.map((transaction) => transaction.id)).toEqual(["1"]);
  });
});
