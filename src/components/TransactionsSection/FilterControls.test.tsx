import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FilterControls from "./FilterControls";

describe("FilterControls Jalali dates", () => {
  it("shows Gregorian filter values as Jalali dates with English digits", () => {
    const markup = renderToStaticMarkup(
      <FilterControls
        filters={{
          from: "2026-12-06",
          to: "2026-12-07",
          statuses: [],
        }}
        onChange={() => undefined}
        onClear={() => undefined}
      />,
    );

    expect(markup).toContain("1405/09/15");
    expect(markup).toContain("1405/09/16");
    expect(markup).not.toContain('type="date"');
    expect(markup).not.toMatch(/[۰-۹٠-٩]/);
  });
});
