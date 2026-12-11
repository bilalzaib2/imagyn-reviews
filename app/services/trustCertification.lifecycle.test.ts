import { describe, expect, it } from "vitest";

import {
  applyCertificationLifecycle,
  buildCertificationNotice,
  certificationNoticeFor,
  failingRequirementNames,
  showsCertifiedMark,
  type TrustCertificationSnapshot,
  type TrustPillars,
} from "./trustCertification.server";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-12T00:00:00Z");

function pillars(overrides: Partial<Record<keyof TrustPillars, "met" | "not_met" | "pending" | "needs_permission">> = {}): TrustPillars {
  const status = (key: keyof TrustPillars) => overrides[key] ?? "met";
  return {
    reviewPractices: { status: status("reviewPractices"), percent: 100, reason: null, verifiedReviewCount: 10, verifiedAverageRating: 4.8 },
    paymentMethods: { status: status("paymentMethods"), detail: null },
    policy: { status: status("policy"), detail: null },
    storeHistory: { status: status("storeHistory"), detail: null },
  };
}

const previous = (status: string, extra: { failingSince?: Date | null; graceEndsAt?: Date | null; paused?: boolean } = {}) => ({
  status,
  everCertified: true,
  failingSince: extra.failingSince ?? null,
  graceEndsAt: extra.graceEndsAt ?? null,
  paused: extra.paused ?? false,
});

describe("applyCertificationLifecycle", () => {
  it("is certified when every requirement is met, and clears any grace", () => {
    expect(applyCertificationLifecycle(pillars(), previous("at_risk", { failingSince: now, graceEndsAt: now }), now)).toEqual({
      status: "certified",
      failingSince: null,
      graceEndsAt: null,
    });
  });

  it("gives a certified store that starts failing a seven-day grace period", () => {
    const state = applyCertificationLifecycle(pillars({ reviewPractices: "not_met" }), previous("certified"), now);
    expect(state.status).toBe("at_risk");
    expect(state.failingSince).toEqual(now);
    expect(state.graceEndsAt).toEqual(new Date(now.getTime() + 7 * DAY));
  });

  it("keeps the grace period's original deadline on later checks", () => {
    const failingSince = new Date(now.getTime() - 3 * DAY);
    const graceEndsAt = new Date(now.getTime() + 4 * DAY);
    const state = applyCertificationLifecycle(pillars({ policy: "not_met" }), previous("at_risk", { failingSince, graceEndsAt }), now);
    expect(state).toEqual({ status: "at_risk", failingSince, graceEndsAt });
  });

  it("removes the mark when the grace period ends with the requirement still failing", () => {
    const failingSince = new Date(now.getTime() - 8 * DAY);
    const graceEndsAt = new Date(now.getTime() - DAY);
    expect(applyCertificationLifecycle(pillars({ policy: "not_met" }), previous("at_risk", { failingSince, graceEndsAt }), now).status).toBe(
      "not_certified",
    );
  });

  it("treats a certified store dipping under the review minimum as at risk, not as pending", () => {
    expect(applyCertificationLifecycle(pillars({ reviewPractices: "pending" }), previous("certified"), now).status).toBe("at_risk");
  });

  it("takes the mark off at once when a Shopify permission is missing", () => {
    expect(applyCertificationLifecycle(pillars({ policy: "needs_permission" }), previous("certified"), now).status).toBe("needs_permission");
  });

  it("gives no grace to a store that was never certified", () => {
    expect(applyCertificationLifecycle(pillars({ reviewPractices: "not_met" }), previous("not_certified"), now).status).toBe("not_certified");
    expect(applyCertificationLifecycle(pillars({ reviewPractices: "pending" }), null, now).status).toBe("pending");
  });

  // Before the lifecycle existed, "at_risk" meant the store had already lost the mark.
  it("does not reopen a grace period for an at-risk row written before the lifecycle", () => {
    expect(applyCertificationLifecycle(pillars({ policy: "not_met" }), previous("at_risk"), now).status).toBe("not_certified");
  });

  it("reports paused while hidden, whatever the requirements say", () => {
    expect(applyCertificationLifecycle(pillars({ policy: "not_met" }), previous("paused", { paused: true }), now).status).toBe("paused");
  });
});

describe("showsCertifiedMark", () => {
  const snapshot = (status: string, graceEndsAt: Date | null = null, paused = false) =>
    ({ status, graceEndsAt, paused }) as Pick<TrustCertificationSnapshot, "status" | "paused" | "graceEndsAt">;

  it("shows the mark for a certified store, and an at-risk store inside its grace", () => {
    expect(showsCertifiedMark(snapshot("certified"), now)).toBe(true);
    expect(showsCertifiedMark(snapshot("at_risk", new Date(now.getTime() + DAY)), now)).toBe(true);
  });

  it("never shows it after the grace, for any other status, or while paused", () => {
    expect(showsCertifiedMark(snapshot("at_risk", new Date(now.getTime() - 1)), now)).toBe(false);
    expect(showsCertifiedMark(snapshot("at_risk", null), now)).toBe(false);
    for (const status of ["not_certified", "pending", "needs_permission", "paused"]) {
      expect(showsCertifiedMark(snapshot(status), now)).toBe(false);
    }
    expect(showsCertifiedMark(snapshot("certified", null, true), now)).toBe(false);
  });
});

describe("certificationNoticeFor", () => {
  it("announces each change once", () => {
    expect(certificationNoticeFor("certified", "at_risk", null)).toBe("at_risk");
    expect(certificationNoticeFor("at_risk", "at_risk", "at_risk")).toBeNull();
    expect(certificationNoticeFor("at_risk", "not_certified", "at_risk")).toBe("lost");
    expect(certificationNoticeFor("not_certified", "certified", "lost")).toBe("certified");
    expect(certificationNoticeFor("certified", "certified", "certified")).toBeNull();
  });

  it("does not announce a store that was never certified failing", () => {
    expect(certificationNoticeFor("pending", "not_certified", null)).toBeNull();
  });
});

describe("the notice says what is failing and by when", () => {
  const snapshot = {
    status: "at_risk",
    pillars: pillars({ reviewPractices: "not_met" }),
    graceEndsAt: new Date("2026-12-19T00:00:00Z"),
  } as unknown as TrustCertificationSnapshot;

  it("names the failing requirement and the deadline", () => {
    expect(failingRequirementNames(snapshot.pillars)).toEqual(["Transparent review practices"]);
    const notice = buildCertificationNotice("at_risk", snapshot, "Verve");
    expect(notice.subject).toContain("December 19, 2026");
    expect(notice.paragraphs.join(" ")).toContain("Transparent review practices is no longer met");
  });
});
