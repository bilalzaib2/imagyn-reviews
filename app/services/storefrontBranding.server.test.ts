import { describe, expect, it } from "vitest";

import { POWERED_BY_DEFAULT_FROM, resolvePoweredBy, storefrontShowsPoweredBy } from "./storefrontBranding.server";

const before = new Date(POWERED_BY_DEFAULT_FROM.getTime() - 1);
const after = POWERED_BY_DEFAULT_FROM;

describe("resolvePoweredBy", () => {
  it("shows it by default on stores installed from the release date", () => {
    expect(resolvePoweredBy({ preference: "default", canHide: false, storeCreatedAt: after })).toBe(true);
    expect(resolvePoweredBy({ preference: "default", canHide: true, storeCreatedAt: after })).toBe(true);
  });

  it("never adds it by itself to a store that was live before", () => {
    expect(resolvePoweredBy({ preference: "default", canHide: false, storeCreatedAt: before })).toBe(false);
  });

  it("lets a plan with branding removal hide it", () => {
    expect(resolvePoweredBy({ preference: "hide", canHide: true, storeCreatedAt: after })).toBe(false);
  });

  it("keeps it on a plan without branding removal, even with hide saved", () => {
    expect(resolvePoweredBy({ preference: "hide", canHide: false, storeCreatedAt: after })).toBe(true);
  });

  it("treats a missing install date as an older store", () => {
    expect(resolvePoweredBy({ preference: "default", canHide: false, storeCreatedAt: undefined })).toBe(false);
  });

  it("shows it whenever the merchant chose to", () => {
    expect(resolvePoweredBy({ preference: "show", canHide: true, storeCreatedAt: before })).toBe(true);
  });
});

describe("storefrontShowsPoweredBy", () => {
  it("reads the plan's entitlement: Free cannot hide, Pro can", () => {
    expect(storefrontShowsPoweredBy({ plan: "starter", createdAt: after }, { poweredBy: "hide" })).toBe(true);
    expect(storefrontShowsPoweredBy({ plan: "growth", createdAt: after }, { poweredBy: "hide" })).toBe(false);
  });
});
