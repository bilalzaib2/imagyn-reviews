// The Review requests table.
//
// Both defects pinned here were found by rendering the screen, not by reading it.
//
// This used to read the route's source text and assert on the strings in it, which meant the
// column-priority half broke the moment the columns moved into a component and the order-number
// half tested a regex rather than a result. The formatter is now a real function in
// components/requests/requestsScreen.shared.ts, so it is called directly; the shedding rules
// belong to whichever screen draws the table and are checked in the browser suite, where the
// container query that drives them actually runs.
import { describe, expect, it } from "vitest";

import { formatOrderNumber } from "../components/requests/requestsScreen.shared";

describe("order numbers carry exactly one hash", () => {
  // The column did `#${orderNumber}` unconditionally. A merchant typing into the manual form
  // writes "1040", but the fulfillment webhook stores Shopify's `fulfillment.name`, which
  // already carries its own "#" — so every automatically-created request rendered "##1040",
  // and those are most requests once order automation is on.
  it("adds a hash to a bare number", () => {
    expect(formatOrderNumber("1040")).toBe("#1040");
  });

  it("does not add a second one", () => {
    expect(formatOrderNumber("#1040")).toBe("#1040");
  });

  it("collapses however many the source supplied", () => {
    expect(formatOrderNumber("##1040")).toBe("#1040");
    expect(formatOrderNumber("###1040")).toBe("#1040");
  });

  it("renders an em dash for no order rather than a bare hash", () => {
    expect(formatOrderNumber(null)).toBe("—");
  });

  // A whitespace-only value is no order either, and `#   ` is worse than nothing.
  it.each(["", "   ", "\t", "\n"])("treats %j as no order", (value) => {
    expect(formatOrderNumber(value)).toBe("—");
  });

  it("keeps a non-numeric order name intact", () => {
    expect(formatOrderNumber("EXCH-1040")).toBe("#EXCH-1040");
  });

  it("leaves internal hashes alone, stripping only the leading ones", () => {
    expect(formatOrderNumber("#10#40")).toBe("#10#40");
  });
});
