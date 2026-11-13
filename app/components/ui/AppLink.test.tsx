import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import { AppLink, withAppContext } from "./AppLink";

const CONTEXT = "?host=abc&shop=example.myshopify.com&embedded=1";

// The bug this guards against is already in the codebase several times over: a link to a bare
// "/app/..." path drops the query string Shopify Admin put on the iframe URL, and the next
// page loads without its embedded context.
describe("withAppContext", () => {
  it("appends the embedded-context query string to a bare path", () => {
    expect(withAppContext("/app/reviews", CONTEXT)).toBe(
      "/app/reviews?host=abc&shop=example.myshopify.com&embedded=1",
    );
  });

  it("returns the bare path when there is no context to carry", () => {
    expect(withAppContext("/app/reviews", "")).toBe("/app/reviews");
  });

  it("keeps a deep link's own parameters alongside the context", () => {
    const href = withAppContext("/app/reviews?status=PENDING", CONTEXT);
    const params = new URL(href, "https://app.example").searchParams;

    expect(params.get("status")).toBe("PENDING");
    expect(params.get("host")).toBe("abc");
    expect(params.get("shop")).toBe("example.myshopify.com");
  });

  it("lets the destination win when both name the same parameter", () => {
    const href = withAppContext("/app/reviews?status=PENDING", "?status=APPROVED&host=abc");

    expect(new URL(href, "https://app.example").searchParams.getAll("status")).toEqual(["PENDING"]);
  });

  it("keeps the hash last, after the merged query", () => {
    expect(withAppContext("/app/settings/seo#feed", "?host=abc")).toBe("/app/settings/seo?host=abc#feed");
  });
});

describe("AppLink", () => {
  function render(element: ReactElement, entry: string) {
    return renderToStaticMarkup(<MemoryRouter initialEntries={[entry]}>{element}</MemoryRouter>);
  }

  it("renders a real anchor carrying the current page's embedded context", () => {
    const html = render(<AppLink to="/app/requests">Requests</AppLink>, `/app/reviews${CONTEXT}`);

    expect(html).toContain('href="/app/requests?host=abc&amp;shop=example.myshopify.com&amp;embedded=1"');
    expect(html).toMatch(/^<a /);
  });

  it("passes anchor attributes through", () => {
    const html = render(
      <AppLink to="/app/widgets" aria-current="page" className="tab">
        Widgets
      </AppLink>,
      "/app/widgets",
    );

    expect(html).toContain('aria-current="page"');
    expect(html).toContain('class="tab"');
  });
});
