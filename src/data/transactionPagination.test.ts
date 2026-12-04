import { describe, it, expect } from "vitest";
import { paginateTransactions } from "./transactionPagination";
import type { Transaction } from "../types/transactions";

const transactions = Array.from({ length: 250 }, (_, index) => ({
  id: String(index + 1),
})) as Transaction[];

describe("paginateTransactions", () => {
  it("returns the first page by default", () => {
    const result = paginateTransactions(transactions, {});

    expect(result.data).toHaveLength(50);
    expect(result.data[0].id).toBe("1");
    expect(result.page).toBe(1);
    expect(result.size).toBe(50);
    expect(result.total).toBe(250);
  });

  it("returns the requested page", () => {
    const result = paginateTransactions(transactions, {
      page: 2,
      size: 50,
    });

    expect(result.data).toHaveLength(50);
    expect(result.data[0].id).toBe("51");
    expect(result.data[49].id).toBe("100");
  });

  it("limits page size to 100", () => {
    const result = paginateTransactions(transactions, {
      size: 200,
    });

    expect(result.data).toHaveLength(100);
    expect(result.size).toBe(100);
  });

  it("does not allow page numbers below 1", () => {
    const result = paginateTransactions(transactions, {
      page: 0,
    });

    expect(result.page).toBe(1);
  });

  it("returns an empty array when the page is beyond available data", () => {
    const result = paginateTransactions(transactions, {
      page: 10,
      size: 50,
    });

    expect(result.data).toHaveLength(0);
    expect(result.total).toBe(250);
  });
});