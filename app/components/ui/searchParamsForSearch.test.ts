import { describe, expect, it } from "vitest";

import { searchParamsForSearch } from "./searchParamsForSearch";

describe("searchParamsForSearch", () => {
  it("does not navigate when the box already says what the URL says (the mount case)", () => {
    expect(searchParamsForSearch(new URLSearchParams(""), "")).toBeNull();
    expect(searchParamsForSearch(new URLSearchParams("search=mug&cursor=abc"), "mug")).toBeNull();
    expect(searchParamsForSearch(new URLSearchParams("search=mug"), "  mug ")).toBeNull();
  });

  it("keeps a deep link's cursor and filters when nothing was typed", () => {
    expect(searchParamsForSearch(new URLSearchParams("status=PENDING&cursor=abc&history=x"), "")).toBeNull();
  });

  it("sets a new term and starts again from page 1", () => {
    const next = searchParamsForSearch(new URLSearchParams("status=PENDING&cursor=abc&history=x"), "bowl");
    expect(next?.toString()).toBe("status=PENDING&search=bowl");
  });

  it("removes the term when the box is cleared", () => {
    const next = searchParamsForSearch(new URLSearchParams("status=PENDING&search=bowl"), " ");
    expect(next?.toString()).toBe("status=PENDING");
  });
});
