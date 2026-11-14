// A Polaris overlay is a custom element, and a custom element is an ordinary <s-modal> tag
// until its script defines it. A click in that window must do nothing, not throw.
import { afterEach, describe, expect, it, vi } from "vitest";

import { overlayElement } from "./useOverlay";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Stands in for document.getElementById without pulling in a DOM environment. */
function stubDocument(nodes: Record<string, unknown>) {
  vi.stubGlobal("document", { getElementById: (id: string) => nodes[id] ?? null });
}

describe("overlayElement", () => {
  it("returns the element once Polaris has upgraded it", () => {
    const modal = { showOverlay: vi.fn(), hideOverlay: vi.fn() };
    stubDocument({ "answer-modal": modal });

    expect(overlayElement("answer-modal")).toBe(modal);
  });

  it("returns null for an id that is not on the page", () => {
    stubDocument({});

    expect(overlayElement("answer-modal")).toBeNull();
  });

  // The real failure mode: the tag is in the DOM from the first render, but the element has no
  // methods until Polaris's CDN script runs. Checking for the node alone would throw here.
  it("returns null for an element that exists but has not been upgraded yet", () => {
    stubDocument({ "answer-modal": { tagName: "S-MODAL" } });

    expect(overlayElement("answer-modal")).toBeNull();
  });

  it("returns null during a server render, where there is no document", () => {
    expect(overlayElement("answer-modal")).toBeNull();
  });
});
