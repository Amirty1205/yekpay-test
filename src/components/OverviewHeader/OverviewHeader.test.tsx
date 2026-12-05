import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CurrencyTotalsStateMessage } from "./OverviewHeader";

describe("CurrencyTotalsStateMessage", () => {
  it("announces loading totals", () => {
    const markup = renderToStaticMarkup(
      <CurrencyTotalsStateMessage
        state={{ kind: "loading" }}
        onRetry={() => undefined}
      />,
    );

    expect(markup).toContain("در حال دریافت مجموع تراکنش‌ها...");
    expect(markup).toContain('role="status"');
  });

  it("shows a clear empty state when no settled totals exist", () => {
    const markup = renderToStaticMarkup(
      <CurrencyTotalsStateMessage
        state={{ kind: "loaded", totals: [] }}
        onRetry={() => undefined}
      />,
    );

    expect(markup).toContain("امروز تراکنش موفقی برای نمایش وجود ندارد.");
  });

  it("provides an accessible retry action after an API error", () => {
    const markup = renderToStaticMarkup(
      <CurrencyTotalsStateMessage
        state={{ kind: "error", message: "HTTP 500" }}
        onRetry={() => undefined}
      />,
    );

    expect(markup).toContain('role="alert"');
    expect(markup).toContain("HTTP 500");
    expect(markup).toContain("تلاش دوباره");
  });
});
