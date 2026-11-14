// What Shopify Admin is told to put in its sidebar.
//
// This is the one component a merchant cannot route around: get the hrefs wrong and every
// screen is one click further away, or lands without its embedded context. The two renderings
// are asserted separately because a store on the flag and a store off it must each get a
// complete, correct menu — not one correct menu and one that happens to still compile.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { AppNav, LEGACY_NAV_ITEMS, NEXT_NAV_ITEMS } from "./AppNav";

const CONTEXT = "?embedded=1&host=abc&shop=example.myshopify.com";

function render(next: boolean, search = CONTEXT) {
  return renderToStaticMarkup(<AppNav search={search} next={next} onLegacyNavClick={vi.fn()} />);
}

describe("the legacy navigation is untouched", () => {
  it("is what production ships today: Dashboard, Reviews, Analytics, Settings", () => {
    expect(LEGACY_NAV_ITEMS.map((item) => item.label)).toEqual(["Dashboard", "Reviews", "Analytics", "Settings"]);
    expect(LEGACY_NAV_ITEMS.map((item) => item.path)).toEqual(["/app", "/app/reviews", "/app/analytics", "/app/settings"]);
  });

  it("renders an anchor per item, each carrying the embedded context", () => {
    const html = render(false);

    for (const item of LEGACY_NAV_ITEMS) {
      expect(html).toContain(`href="${item.path}${CONTEXT}"`.replaceAll("&", "&amp;"));
      expect(html).toContain(`>${item.label}</a>`);
    }
  });

  it("has no home link, so Dashboard stays a visible item", () => {
    expect(LEGACY_NAV_ITEMS.some((item) => item.home)).toBe(false);
    expect(render(false)).not.toContain('rel="home"');
  });
});

describe("the rebuilt navigation promotes the daily workflows", () => {
  it("adds Requests and Widgets, which are reached through Settings today", () => {
    const labels = NEXT_NAV_ITEMS.map((item) => item.label);

    expect(labels).toEqual(["Home", "Reviews", "Requests", "Widgets", "Analytics", "Settings"]);
    expect(labels).toContain("Requests");
    expect(labels).toContain("Widgets");
  });

  it("marks exactly one item as home, and it is the app root", () => {
    const home = NEXT_NAV_ITEMS.filter((item) => item.home);

    expect(home).toHaveLength(1);
    expect(home[0].path).toBe("/app");
  });

  it("renders s-app-nav with one s-link per item", () => {
    const html = render(true);

    expect(html).toContain("<s-app-nav>");
    for (const item of NEXT_NAV_ITEMS) {
      expect(html).toContain(`>${item.label}</s-link>`);
    }
  });

  it("puts rel=home on the home link only", () => {
    const html = render(true);

    expect(html.match(/rel="home"/g)).toHaveLength(1);
    expect(html).toMatch(/<s-link href="\/app\?[^"]*" rel="home">Home<\/s-link>/);
  });

  // The failure this prevents is silent: the next page loads without host/id_token and the
  // embedded session is gone, which looks like a logged-out app rather than a bad link.
  it("carries the embedded context on every destination", () => {
    const html = render(true);
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1].replaceAll("&amp;", "&"));

    expect(hrefs).toHaveLength(NEXT_NAV_ITEMS.length);
    for (const href of hrefs) {
      expect(href).toContain(CONTEXT);
    }
  });

  it("renders bare paths when there is no context to carry", () => {
    expect(render(true, "")).toContain('href="/app/reviews"');
  });
});
