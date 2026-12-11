// The scheduled Imagyn Certified recheck (runTrustCertificationSweep). Its own file and fake: it
// needs trustCertification.findMany with a date and notIn filter, and an Admin API that fails.
import { beforeEach, describe, expect, it, vi } from "vitest";

interface Row {
  storeId: string;
  lastCheckedAt: Date;
  store: { domain: string | null };
}

let rows: Row[];
const adminCalls: string[] = [];

vi.mock("../db.server", () => ({
  default: {
    trustCertification: {
      findMany: vi.fn(
        async ({ where, take }: { where: { lastCheckedAt: { lte: Date }; storeId?: { notIn: string[] } }; take: number }) =>
          rows
            .filter((row) => row.lastCheckedAt <= where.lastCheckedAt.lte)
            .filter((row) => !where.storeId || !where.storeId.notIn.includes(row.storeId))
            .slice(0, take),
      ),
      update: vi.fn(async ({ where, data }: { where: { storeId: string }; data: { recheckFailedAt: Date } }) => {
        recheckFailures.push({ storeId: where.storeId, at: data.recheckFailedAt });
        return {};
      }),
    },
  },
}));

const recheckFailures: Array<{ storeId: string; at: Date }> = [];

// Every store's Admin API is unreachable here (uninstalled, or Shopify withholding data).
vi.mock("../shopify.server", () => ({
  unauthenticated: {
    admin: vi.fn(async (shop: string) => {
      adminCalls.push(shop);
      throw new Error("Access denied for orders field. Shop is under review.");
    }),
  },
}));

const { runTrustCertificationSweep, isTrustSnapshotDisplayable } = await import("./trustCertification.server");

const HOUR = 60 * 60 * 1000;
const start = new Date("2026-12-12T00:00:00Z");

beforeEach(() => {
  adminCalls.length = 0;
  rows = [
    { storeId: "store_a", lastCheckedAt: new Date(start.getTime() - 30 * HOUR), store: { domain: "a.myshopify.com" } },
    { storeId: "store_b", lastCheckedAt: new Date(start.getTime() - 30 * HOUR), store: { domain: "b.myshopify.com" } },
  ];
});

describe("runTrustCertificationSweep", () => {
  it("rechecks every store not checked for a day, and backs off one that fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await runTrustCertificationSweep(start)).toEqual({ due: 2, rechecked: 0, failed: 2 });
    // An hour later the same failures are not retried.
    expect(await runTrustCertificationSweep(new Date(start.getTime() + HOUR))).toEqual({ due: 0, rechecked: 0, failed: 0 });
    // After the back-off they are tried again.
    expect((await runTrustCertificationSweep(new Date(start.getTime() + 7 * HOUR))).due).toBe(2);
    expect(adminCalls).toEqual(["a.myshopify.com", "b.myshopify.com", "a.myshopify.com", "b.myshopify.com"]);
    // Each failure is recorded for the merchant's Trust page.
    expect(recheckFailures.map((failure) => failure.storeId)).toEqual(["store_a", "store_b", "store_a", "store_b"]);
  });

  it("does not touch a store checked within the last day", async () => {
    rows = [{ storeId: "fresh", lastCheckedAt: new Date(start.getTime() - 2 * HOUR), store: { domain: "f.myshopify.com" } }];
    expect((await runTrustCertificationSweep(start)).due).toBe(0);
  });
});

// What makes a seal that can no longer be checked come off the storefront.
describe("isTrustSnapshotDisplayable", () => {
  it("shows a snapshot checked within three days, and nothing older", () => {
    expect(isTrustSnapshotDisplayable(new Date(start.getTime() - 71 * HOUR), start)).toBe(true);
    expect(isTrustSnapshotDisplayable(new Date(start.getTime() - 73 * HOUR), start)).toBe(false);
  });
});
