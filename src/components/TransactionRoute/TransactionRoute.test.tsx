import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { Transaction, TransactionDetails } from "../../types/transactions";
import { TransactionRouteView } from "./TransactionRoute";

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

const refund = (id: string, amount: string): Transaction => ({
  ...payment,
  id,
  type: "refund",
  parentId: payment.id,
  status: "pending",
  amount,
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
): string =>
  renderToStaticMarkup(
    <MemoryRouter>
      <TransactionRouteView state={state} onRetry={() => undefined} />
    </MemoryRouter>,
  );

describe("TransactionRouteView", () => {
  it("renders payment, customer, card, and Tehran date information", () => {
    const markup = renderView({ kind: "found", transaction: details() });

    expect(markup).toContain("جزئیات تراکنش");
    expect(markup).toContain("۱۲۳٫۴۵ USD");
    expect(markup).toContain("ORD-100001");
    expect(markup).toContain("payment_1");
    expect(markup).toContain("John Doe");
    expect(markup).toContain("john@example.com");
    expect(markup).toContain("Visa");
    expect(markup).toContain("4242");
    expect(markup).toContain("۱۴۰۵");
    expect(markup).toContain("Order payment");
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
    expect(markup).toContain("۱۲٫۳۴ USD");
    expect(markup).toContain("۵٫۰۰ USD");
    expect(markup).toContain("در انتظار");
  });

  it("shows an empty state when a payment has no refunds", () => {
    const markup = renderView({
      kind: "found",
      transaction: details({ refunds: [] }),
    });

    expect(markup).toContain("تاریخچه بازپرداخت");
    expect(markup).toContain("برای این تراکنش بازپرداختی ثبت نشده است.");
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
