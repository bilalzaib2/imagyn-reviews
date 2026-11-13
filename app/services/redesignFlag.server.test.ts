import { describe, expect, it } from "vitest";

import { isRedesignEnabledForShop } from "./redesignFlag.server";

const SHOP = "verveonline.myshopify.com";

describe("isRedesignEnabledForShop", () => {
  it.each([undefined, "", "   ", ","])("is off for everyone when the allow-list is %j", (allowList) => {
    expect(isRedesignEnabledForShop(SHOP, allowList)).toBe(false);
  });

  it("is on only for a listed shop", () => {
    expect(isRedesignEnabledForShop(SHOP, SHOP)).toBe(true);
    expect(isRedesignEnabledForShop("another-store.myshopify.com", SHOP)).toBe(false);
  });

  it("accepts several shops, ignoring spacing and letter case", () => {
    const allowList = " A-Store.myshopify.com ,  VerveOnline.MyShopify.com ";

    expect(isRedesignEnabledForShop(SHOP, allowList)).toBe(true);
    expect(isRedesignEnabledForShop("a-store.myshopify.com", allowList)).toBe(true);
  });

  // A prefix or suffix match here would switch a stranger's store on.
  it("matches whole domains only", () => {
    expect(isRedesignEnabledForShop("verveonline.myshopify.com.evil.example", SHOP)).toBe(false);
    expect(isRedesignEnabledForShop("online.myshopify.com", SHOP)).toBe(false);
  });

  it("is on for everyone with a wildcard", () => {
    expect(isRedesignEnabledForShop(SHOP, "*")).toBe(true);
    expect(isRedesignEnabledForShop(null, "*")).toBe(true);
  });

  it("is off when there is no shop to check", () => {
    expect(isRedesignEnabledForShop(null, SHOP)).toBe(false);
    expect(isRedesignEnabledForShop("", SHOP)).toBe(false);
  });
});
