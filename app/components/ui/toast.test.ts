import { afterEach, describe, expect, it, vi } from "vitest";

import { showToast } from "./toast";

describe("showToast", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("forwards the message and options to App Bridge", () => {
    const show = vi.fn(() => "toast-1");
    vi.stubGlobal("window", { shopify: { toast: { show } } });

    expect(showToast("Review approved")).toBe(true);
    expect(showToast("Could not send the request", { isError: true })).toBe(true);

    expect(show).toHaveBeenNthCalledWith(1, "Review approved", {});
    expect(show).toHaveBeenNthCalledWith(2, "Could not send the request", { isError: true });
  });

  // The caller needs to know, because "the merchant was told" and "nothing was shown" call for
  // different handling of a failed save.
  it("reports false rather than throwing when App Bridge has not loaded", () => {
    vi.stubGlobal("window", {});

    expect(showToast("Saved")).toBe(false);
  });

  it("reports false during a server render, where there is no window at all", () => {
    expect(showToast("Saved")).toBe(false);
  });
});
