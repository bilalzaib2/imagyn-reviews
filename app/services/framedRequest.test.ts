import { beforeEach, describe, expect, it, vi } from "vitest";

const { login } = vi.hoisted(() => ({ login: vi.fn() }));
vi.mock("../shopify.server", () => ({ login }));

import { hasShopifyContext, isFramedWithoutShopifyContext } from "./framedRequest.server";
import { loader as indexLoader } from "../routes/_index/route";
import { loader as authLoginLoader } from "../routes/auth.login/route";

// Production regression (2026-12-11): a broken in-admin navigation loaded a bare "/" inside the
// Shopify Admin iframe, and the public sign-in form rendered inside the authenticated admin.
const framed = (url: string) => new Request(url, { headers: { "Sec-Fetch-Dest": "iframe" } });
const topLevel = (url: string) => new Request(url, { headers: { "Sec-Fetch-Dest": "document" } });
const args = (request: Request) => ({ request, params: {}, context: {} }) as never;

async function thrownRedirect(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (response) {
    return response as Response;
  }
  throw new Error("expected a redirect");
}

beforeEach(() => {
  login.mockReset();
  login.mockResolvedValue({});
});

describe("isFramedWithoutShopifyContext", () => {
  it("flags a framed request with none of Shopify's context parameters", () => {
    expect(isFramedWithoutShopifyContext(framed("https://app.imagyn.co/"))).toBe(true);
  });

  it.each(["shop=a.myshopify.com", "host=abc", "embedded=1", "id_token=t"])("trusts %s", (query) => {
    expect(isFramedWithoutShopifyContext(framed(`https://app.imagyn.co/?${query}`))).toBe(false);
    expect(hasShopifyContext(new URL(`https://app.imagyn.co/?${query}`))).toBe(true);
  });

  it("leaves top-level visits and browsers without Sec-Fetch-Dest alone", () => {
    expect(isFramedWithoutShopifyContext(topLevel("https://app.imagyn.co/"))).toBe(false);
    expect(isFramedWithoutShopifyContext(new Request("https://app.imagyn.co/"))).toBe(false);
  });
});

describe("public index loader", () => {
  it("never offers the sign-in form inside the admin iframe", async () => {
    expect(await indexLoader(args(framed("https://app.imagyn.co/")))).toEqual({ showForm: false, framed: true });
  });

  it("still offers it to a standalone visit", async () => {
    expect(await indexLoader(args(topLevel("https://app.imagyn.co/")))).toEqual({ showForm: true, framed: false });
  });

  it("still hands embedded requests to /app, framed or not", async () => {
    const response = await thrownRedirect(() =>
      indexLoader(args(framed("https://app.imagyn.co/?shop=a.myshopify.com&host=abc"))),
    );
    expect(response.headers.get("Location")).toBe("/app?shop=a.myshopify.com&host=abc");
  });
});

describe("auth.login loader", () => {
  it("does not call login() or show the form inside the admin iframe without context", async () => {
    expect(await authLoginLoader(args(framed("https://app.imagyn.co/auth/login")))).toEqual({ errors: {}, framed: true });
    expect(login).not.toHaveBeenCalled();
  });

  it("runs login() unchanged when the shop is known or outside a frame", async () => {
    await authLoginLoader(args(framed("https://app.imagyn.co/auth/login?shop=a.myshopify.com")));
    await authLoginLoader(args(topLevel("https://app.imagyn.co/auth/login")));
    expect(login).toHaveBeenCalledTimes(2);
  });
});
