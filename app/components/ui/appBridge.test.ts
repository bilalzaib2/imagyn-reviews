// Everything here exists because App Bridge is sometimes absent, and the app has already been
// taken down once by code that assumed otherwise.
import { afterEach, describe, expect, it, vi } from "vitest";

import { getShopify, setGlobalLoading } from "./appBridge";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getShopify", () => {
  it("returns the global when App Bridge has loaded", () => {
    const shopify = { toast: { show: vi.fn() } };
    vi.stubGlobal("window", { shopify });

    expect(getShopify()).toBe(shopify);
  });

  it("returns null rather than throwing when it has not", () => {
    vi.stubGlobal("window", {});

    expect(getShopify()).toBeNull();
  });

  it("returns null during a server render, where there is no window at all", () => {
    expect(getShopify()).toBeNull();
  });
});

describe("setGlobalLoading", () => {
  it("forwards to App Bridge and reports that it was shown", () => {
    const loading = vi.fn();
    vi.stubGlobal("window", { shopify: { loading } });

    expect(setGlobalLoading(true)).toBe(true);
    expect(setGlobalLoading(false)).toBe(true);
    expect(loading).toHaveBeenNthCalledWith(1, true);
    expect(loading).toHaveBeenNthCalledWith(2, false);
  });

  // A caller that cannot tell these apart would leave a merchant with no indication that
  // anything is happening and no way to know it.
  it("reports false instead of throwing when App Bridge is missing", () => {
    vi.stubGlobal("window", {});
    expect(setGlobalLoading(true)).toBe(false);

    vi.stubGlobal("window", { shopify: {} });
    expect(setGlobalLoading(true)).toBe(false);
  });
});
