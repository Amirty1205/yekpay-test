import { afterEach, describe, expect, it, vi } from "vitest";
import {
  calculateCurrencyTotals,
  fetchTodaysTransactions,
  filterTehranDayTransactions,
} from "./currencyTotals";
import {
  getNextDate,
  getTehranDate,
  getTehranMidnightIso,
} from "./tehranDate";
import { formatMoney } from "./transactionPresentation";

const payment = (
  id: string,
  currency: string,
  amount: string,
  status = "succeeded",
) => ({
  id,
  type: "payment" as const,
  parentId: null,
  status,
  amount,
  currency,
});

const refund = (
  id: string,
  parentId: string,
  currency: string,
  amount: string,
  status = "succeeded",
) => ({
  id,
  type: "refund" as const,
  parentId,
  status,
  amount,
  currency,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("calculateCurrencyTotals", () => {
  it("counts successful payments but excludes pending and failed payments", () => {
    expect(
      calculateCurrencyTotals([
        payment("succeeded", "USD", "10000", "succeeded"),
        payment("pending", "USD", "2000", "pending"),
        payment("failed", "EUR", "3000", "failed"),
      ]),
    ).toEqual([{ code: "USD", amount: "10000", count: 1 }]);
  });

  it("subtracts only successful refunds from settled payment totals", () => {
    expect(
      calculateCurrencyTotals([
        payment("partially-refunded", "USD", "10000", "partially_refunded"),
        refund("successful", "partially-refunded", "USD", "2500", "succeeded"),
        refund("pending", "partially-refunded", "USD", "2000", "pending"),
        refund("failed", "partially-refunded", "USD", "500", "failed"),
      ]),
    ).toEqual([{ code: "USD", amount: "7500", count: 1 }]);
  });

  it("groups net payment totals by currency and ranks by eligible payment count", () => {
    const totals = calculateCurrencyTotals([
      payment("usd-1", "USD", "12345"),
      payment("usd-2", "USD", "20000"),
      payment("eur-1", "EUR", "3000"),
      payment("jpy-1", "JPY", "250"),
      refund("usd-refund", "usd-1", "USD", "2345"),
      refund("usd-refund", "usd-1", "USD", "2345"),
      refund("unrelated", "missing-payment", "USD", "1000"),
    ]);

    expect(totals).toEqual([
      { code: "USD", amount: "30000", count: 2 },
      { code: "EUR", amount: "3000", count: 1 },
      { code: "JPY", amount: "250", count: 1 },
    ]);
  });

  it("excludes refund records, failed and pending payments, and unsettled refunds", () => {
    const totals = calculateCurrencyTotals([
      payment("paid", "USD", "10000"),
      payment("partial", "USD", "8000", "partially_refunded"),
      payment("fully-refunded", "EUR", "9000", "refunded"),
      payment("failed", "KWD", "800000", "failed"),
      payment("pending", "JPY", "5000", "pending"),
      refund("success", "partial", "USD", "3000"),
      refund("pending-refund", "paid", "USD", "1000", "pending"),
      refund("failed-refund", "paid", "USD", "2000", "failed"),
      refund("full-refund", "fully-refunded", "EUR", "9000"),
      refund("orphan-refund", "absent", "KWD", "100"),
    ]);

    expect(totals).toEqual([
      { code: "USD", amount: "15000", count: 2 },
      { code: "EUR", amount: "0", count: 1 },
    ]);
  });

  it("formats aggregated minor units with JPY and KWD precision", () => {
    const totals = calculateCurrencyTotals([
      payment("yen", "JPY", "18000"),
      payment("dinar", "KWD", "45250"),
    ]);
    const amountByCurrency = new Map(
      totals.map(({ code, amount }) => [code, amount]),
    );

    expect(formatMoney(amountByCurrency.get("JPY") ?? "", "JPY")).toBe(
      "۱۸٬۰۰۰ JPY",
    );
    expect(formatMoney(amountByCurrency.get("KWD") ?? "", "KWD")).toBe(
      "۴۵٫۲۵۰ KWD",
    );
  });

  it("returns no currency totals when there are no settled payments", () => {
    expect(
      calculateCurrencyTotals([
        payment("failed", "EUR", "1000", "failed"),
        refund("refund", "failed", "EUR", "1000"),
      ]),
    ).toEqual([]);
  });
});

describe("filterTehranDayTransactions", () => {
  it("includes the Tehran day start and excludes the next day's start", () => {
    const date = "2026-12-06";
    const nextDate = getNextDate(date);
    const start = getTehranMidnightIso(date);
    const nextStart = nextDate ? getTehranMidnightIso(nextDate) : null;

    expect(start).not.toBeNull();
    expect(nextStart).not.toBeNull();

    const transactions = filterTehranDayTransactions(
      [
        { ...payment("today", "USD", "1000"), createdAt: start! },
        { ...payment("tomorrow", "USD", "2000"), createdAt: nextStart! },
      ],
      date,
    );

    expect(transactions.map((transaction) => transaction.id)).toEqual([
      "today",
    ]);
  });
});

describe("fetchTodaysTransactions", () => {
  it("fetches every page using 100-item pages and Tehran day bounds", async () => {
    const pageOne = Array.from({ length: 100 }, (_, index) =>
      payment(`payment-${index}`, "USD", "100"),
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: pageOne,
            page: 1,
            size: 100,
            total: 101,
          }),
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [payment("payment-100", "USD", "100")],
            page: 2,
            size: 100,
            total: 101,
          }),
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const transactions = await fetchTodaysTransactions(new AbortController().signal);

    expect(transactions).toHaveLength(101);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstUrl = new URL(String(fetchMock.mock.calls[0][0]), "http://localhost");
    const secondUrl = new URL(String(fetchMock.mock.calls[1][0]), "http://localhost");
    expect(firstUrl.searchParams.get("size")).toBe("100");
    expect(firstUrl.searchParams.get("page")).toBe("1");
    expect(secondUrl.searchParams.get("page")).toBe("2");
    expect(firstUrl.searchParams.get("from")).toBeTruthy();
    expect(firstUrl.searchParams.get("to")).toBeTruthy();
    const today = getTehranDate();
    const tomorrow = getNextDate(today);
    expect(firstUrl.searchParams.get("from")).toBe(
      getTehranMidnightIso(today),
    );
    expect(firstUrl.searchParams.get("to")).toBe(
      tomorrow ? getTehranMidnightIso(tomorrow) : null,
    );
  });
});
