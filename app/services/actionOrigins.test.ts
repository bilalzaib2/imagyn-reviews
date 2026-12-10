import { describe, expect, it, vi } from "vitest";

/**
 * Production regression (2026-12-11): React Router 7.18.7 compares an action's Origin with the
 * request URL's full origin, scheme included. Behind Railway's TLS proxy the server sees
 * http://app.imagyn.co and browsers send Origin: https://app.imagyn.co, so every admin save
 * returned 400. react-router.config.ts allows the app's own host — and only that.
 * Verified against the production build: Origin https://app.imagyn.co passes the check;
 * https://evil.example.com and http://app.imagyn.co.evil.com are rejected with 400.
 */
describe("allowedActionOrigins", () => {
  it("allows exactly the app's own host, never a wildcard", async () => {
    vi.stubEnv("SHOPIFY_APP_URL", "");
    vi.resetModules();
    const { default: config } = await import("../../react-router.config");
    expect(config.allowedActionOrigins).toEqual(["app.imagyn.co"]);
    expect(config.allowedActionOrigins?.some((origin) => origin.includes("*"))).toBe(false);
    vi.unstubAllEnvs();
  });

  it("adds the configured app URL's host (the dev tunnel) and nothing else", async () => {
    vi.stubEnv("SHOPIFY_APP_URL", "https://some-tunnel.trycloudflare.com");
    vi.resetModules();
    const { default: config } = await import("../../react-router.config");
    expect(config.allowedActionOrigins).toEqual(["app.imagyn.co", "some-tunnel.trycloudflare.com"]);
    vi.unstubAllEnvs();
  });
});
