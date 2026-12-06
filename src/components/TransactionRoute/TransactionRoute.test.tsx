import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Transaction, TransactionDetails } from "../../types/transactions";
import { TransactionRouteView } from "./TransactionRoute";
import {
  beginTransactionRefresh,
  fetchTransactionDetails,
} from "./transactionRefresh";

const payment: Transaction = {
  id: "payment_1",
  type: "payment",
  parentId: null,
  status: "succeeded",
  amount: "12345",
  fee: "200",
  currency: "USD",
  createdAt: "2026-12-05T08:00:00.000Z",
  orderId: "ORD-100001",
  customer: {
    name: "John Doe",
    email: "john@example.com",
    country: "US",
  },
  card: {
    brand: "Visa",
    last4: "4242",
    country: "US",
  },
  description: "Order payment",
};

const refund = (
  id: string,
  amount: string,
  fee = payment.fee,
): Transaction => ({
  ...payment,
  id,
  type: "refund",
  parentId: payment.id,
  status: "pending",
  amount,
  fee,
  createdAt: "2026-12-05T09:00:00.000Z",
});

const details = (
  overrides: Partial<TransactionDetails> = {},
): TransactionDetails => ({
  ...payment,
  refunds: [],
  ...overrides,
});

const renderView = (
  state:
    | { kind: "loading" }
    | { kind: "found"; transaction: TransactionDetails }
    | { kind: "notFound" }
    | { kind: "error" },
  options: {
    onRefresh?: () => void;
    isRefreshing?: boolean;
    refreshError?: string | null;
  } = {},
): string =>
  renderToStaticMarkup(
    <MemoryRouter>
      <TransactionRouteView
        state={state}
        onRetry={() => undefined}
        {...options}
      />
    </MemoryRouter>,
  );

describe("TransactionRouteView", () => {
  it("renders payment, customer, card, and Tehran date information", () => {
    const markup = renderView({ kind: "found", transaction: details() });

    expect(markup).toContain("جزئیات تراکنش");
    expect(markup).toContain("$ 123.45");
    expect(markup).toContain("کارمزد خدمات");
    expect(markup).toContain("$ 2.00");
    expect(markup).toContain("ORD-100001");
    expect(markup).toContain("payment_1");
    expect(markup).toContain("John Doe");
    expect(markup).toContain("john@example.com");
    expect(markup).toContain("Visa");
    expect(markup).toContain("4242");
    expect(markup).toContain("1405");
    expect(markup).not.toMatch(/[۰-۹٠-٩]/);
    expect(markup).toContain("Order payment");
  });

  it("renders the service fee for each refund in transaction details", () => {
    const markup = renderView({
      kind: "found",
      transaction: details({
        refunds: [
          refund("refund_1", "1234", "50"),
          refund("refund_2", "500", "0"),
        ],
      }),
    });

    expect(markup.match(/کارمزد خدمات/g)).toHaveLength(3);
    expect(markup).toContain("$ 2.00");
    expect(markup).toContain("$ 0.50");
    expect(markup).toContain("$ 0.00");
  });

  it("renders all refunds with amount, status, date, and transaction ID", () => {
    const markup = renderView({
      kind: "found",
      transaction: details({
        refunds: [refund("refund_1", "1234"), refund("refund_2", "500")],
      }),
    });

    expect(markup).toContain("تاریخچه بازپرداخت");
    expect(markup).toContain("refund_1");
    expect(markup).toContain("refund_2");
    expect(markup).toContain("$ 12.34");
    expect(markup).toContain("$ 5.00");
    expect(markup).toContain("در انتظار");
  });

  it("renders transaction, order, card, and refund identifiers with English digits", () => {
    const markup = renderView({
      kind: "found",
      transaction: details({
        id: "payment_۱۲۳",
        orderId: "ORD-۱۲۳",
        card: { ...payment.card, last4: "۴۲۴۲" },
        refunds: [refund("refund_۱۲۳", "100")],
      }),
    });

    expect(markup).toContain("payment_123");
    expect(markup).toContain("ORD-123");
    expect(markup).toContain("4242");
    expect(markup).toContain("refund_123");
    expect(markup).not.toMatch(/[۰-۹٠-٩]/);
  });

  it("shows an empty state when a payment has no refunds", () => {
    const markup = renderView({
      kind: "found",
      transaction: details({ refunds: [] }),
    });

    expect(markup).toContain("تاریخچه بازپرداخت");
    expect(markup).toContain('aria-label="به‌روزرسانی تاریخچه بازپرداخت"');
    expect(markup).toContain("برای این تراکنش بازپرداختی ثبت نشده است.");
  });

  it("renders a disabled refresh control and loading state while refreshing", () => {
    const markup = renderView(
      { kind: "found", transaction: details() },
      { isRefreshing: true },
    );

    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain("disabled=\"\"");
    expect(markup).toContain("در حال به‌روزرسانی اطلاعات تراکنش...");
  });

  it("does not show refund history for a refund transaction without refunds", () => {
    const markup = renderView({
      kind: "found",
      transaction: details({
        ...refund("refund_parent", "500"),
        refunds: [],
      }),
    });

    expect(markup).not.toContain("تاریخچه بازپرداخت");
    expect(markup).not.toContain("درخواست بازپرداخت");
  });

  it("provides navigation from a refund to its original payment", () => {
    const markup = renderView({
      kind: "found",
      transaction: details({
        ...refund("refund_child", "500"),
        refunds: [],
      }),
    });

    expect(markup).toContain('href="/transactions/payment_1"');
    expect(markup).toContain("مشاهده پرداخت اصلی");
  });

  it("renders a refund form only for eligible payments", () => {
    const eligibleMarkup = renderView({
      kind: "found",
      transaction: details(),
    });
    const pendingMarkup = renderView({
      kind: "found",
      transaction: details({ status: "pending" }),
    });

    expect(eligibleMarkup).toContain("درخواست بازپرداخت");
    expect(eligibleMarkup).toContain("بازپرداخت کامل");
    expect(eligibleMarkup).toContain("بازپرداخت جزئی");
    expect(eligibleMarkup).toContain("دلیل بازپرداخت");
    expect(eligibleMarkup).not.toContain("مشاهده پرداخت اصلی");
    expect(pendingMarkup).toContain(
      "این تراکنش برای بازپرداخت واجد شرایط نیست یا مانده قابل بازپرداختی ندارد.",
    );
    expect(pendingMarkup).not.toContain("ادامه و بررسی درخواست");
  });

  it("renders unknown statuses with a readable fallback", () => {
    const markup = renderView({
      kind: "found",
      transaction: details({ status: "chargeback_pending" }),
    });

    expect(markup).toContain("chargeback pending");
  });

  it("renders loading and unknown-transaction states", () => {
    expect(renderView({ kind: "loading" })).toContain(
      "در حال دریافت اطلاعات تراکنش...",
    );
    expect(renderView({ kind: "notFound" })).toContain(
      "تراکنشی با این شناسه وجود ندارد.",
    );
    expect(renderView({ kind: "error" })).toContain("تلاش دوباره");
  });
});

describe("transaction detail refresh", () => {
  it("loads and displays the latest transaction and refund history", async () => {
    const latestDetails = details({
      status: "partially_refunded",
      refunds: [
        {
          ...refund("refund_latest", "2500"),
          status: "succeeded",
        },
      ],
    });
    const fetchRequest = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify(latestDetails), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const controller = new AbortController();

    const result = await fetchTransactionDetails(
      payment.id,
      controller.signal,
      fetchRequest,
    );

    expect(fetchRequest).toHaveBeenCalledWith(
      "/api/v1/transactions/payment_1",
      { signal: controller.signal },
    );
    expect(result).toEqual({ kind: "found", transaction: latestDetails });
    if (result.kind !== "found") throw new Error("Expected refreshed details");

    const markup = renderView({ kind: "found", transaction: result.transaction });
    expect(markup).toContain("refund_latest");
    expect(markup).toContain("موفق");
    expect(markup).toContain("$ 98.45");
  });

  it("preserves displayed details and exposes an error when refresh fails", async () => {
    const displayedDetails = details({
      refunds: [refund("refund_existing", "1000")],
    });
    const fetchRequest = vi.fn<typeof fetch>(
      async () => new Response("server error", { status: 500 }),
    );
    const result = await fetchTransactionDetails(
      payment.id,
      new AbortController().signal,
      fetchRequest,
    );

    expect(result).toEqual({ kind: "httpError" });
    const markup = renderView(
      { kind: "found", transaction: displayedDetails },
      {
        refreshError: "به‌روزرسانی ناموفق بود؛ اطلاعات فعلی حفظ شد.",
      },
    );
    expect(markup).toContain("refund_existing");
    expect(markup).toContain("به‌روزرسانی ناموفق بود؛ اطلاعات فعلی حفظ شد.");
  });

  it("prevents duplicate refreshes while a request is in flight", () => {
    const inFlight = { current: false };
    const onStart = vi.fn();

    expect(beginTransactionRefresh(inFlight, onStart)).toBe(true);
    expect(beginTransactionRefresh(inFlight, onStart)).toBe(false);
    expect(onStart).toHaveBeenCalledTimes(1);

    inFlight.current = false;
    expect(beginTransactionRefresh(inFlight, onStart)).toBe(true);
    expect(onStart).toHaveBeenCalledTimes(2);
  });
});
