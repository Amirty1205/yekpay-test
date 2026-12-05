import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TransactionTypeIndicator } from "./TransactionsSection";

describe("TransactionTypeIndicator", () => {
  it("distinguishes refund records from payment records", () => {
    const refundMarkup = renderToStaticMarkup(
      <TransactionTypeIndicator type="refund" />,
    );
    const paymentMarkup = renderToStaticMarkup(
      <TransactionTypeIndicator type="payment" />,
    );

    expect(refundMarkup).toContain("بازپرداخت");
    expect(paymentMarkup).toMatch(/>پرداخت<\/span>/);
    expect(refundMarkup).not.toMatch(/>پرداخت<\/span>/);
  });
});
