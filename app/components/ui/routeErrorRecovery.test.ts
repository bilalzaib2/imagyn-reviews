import { describe, expect, it } from "vitest";

import { RELOAD_LOOP_WINDOW_MS, routeErrorCopy, routeErrorRecovery } from "./routeErrorRecovery";

const url = "/app/reviews?embedded=1";

describe("routeErrorRecovery", () => {
  it("leaves the first document render to Shopify's boundary, so its scripts keep running", () => {
    expect(routeErrorRecovery({ status: 200, afterHydration: false, lastReload: null, url, now: 0 })).toBe("shopify");
    expect(routeErrorRecovery({ status: 500, afterHydration: false, lastReload: null, url, now: 0 })).toBe("shopify");
  });

  it("reloads the document when App Bridge's script page arrives during a client navigation", () => {
    expect(routeErrorRecovery({ status: 200, afterHydration: true, lastReload: null, url, now: 0 })).toBe("reload");
  });

  it("reloads the document for an expired session token", () => {
    expect(routeErrorRecovery({ status: 401, afterHydration: true, lastReload: null, url, now: 0 })).toBe("reload");
  });

  it("shows the error page instead of reloading the same URL twice in a row", () => {
    const lastReload = { url, at: 1_000 };
    expect(routeErrorRecovery({ status: 200, afterHydration: true, lastReload, url, now: 1_000 + RELOAD_LOOP_WINDOW_MS - 1 })).toBe("page");
    expect(routeErrorRecovery({ status: 200, afterHydration: true, lastReload, url, now: 1_000 + RELOAD_LOOP_WINDOW_MS })).toBe("reload");
    expect(routeErrorRecovery({ status: 200, afterHydration: true, lastReload, url: "/app/requests", now: 1_001 })).toBe("reload");
  });

  it("shows the error page for real failures", () => {
    expect(routeErrorRecovery({ status: 404, afterHydration: true, lastReload: null, url, now: 0 })).toBe("page");
    expect(routeErrorRecovery({ status: 500, afterHydration: true, lastReload: null, url, now: 0 })).toBe("page");
  });
});

describe("routeErrorCopy", () => {
  it("names a missing page plainly", () => {
    expect(routeErrorCopy(404).title).toBe("This page doesn't exist");
  });

  it("falls back to a temporary-failure message", () => {
    expect(routeErrorCopy(500).title).toBe("Something went wrong");
    expect(routeErrorCopy(null).title).toBe("Something went wrong");
  });
});
