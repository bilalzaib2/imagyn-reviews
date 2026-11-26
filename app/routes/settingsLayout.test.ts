// The Settings layout and its children have to agree about the redesign.
//
// app.settings.tsx renders only its Outlet when the redesign is on, because every rebuilt
// settings page brings its own heading and back link — the old shell around them is what made
// the real admin show two navigations on one page. That decision is only safe while EVERY child
// of the layout is itself rebuilt: a legacy settings page added later would lose the shell it
// depends on for its heading and its way back, and look broken only for flagged stores.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const layout = readFileSync("app/routes/app.settings.tsx", "utf8");

const children = readdirSync("app/routes").filter(
  (file) => /^app\.settings\.[^_][\w$.]*\.tsx$/.test(file) || file === "app.settings._index.tsx",
);

describe("the Settings layout", () => {
  it("drops its shell for a flagged store", () => {
    expect(layout).toContain("useRedesignEnabled()");
    expect(layout).toMatch(/redesign\s*\?\s*<Outlet\s*\/>\s*:\s*<LegacySettingsWorkspace\s*\/>/);
  });

  it("keeps the shell that shipped for everyone else", () => {
    expect(layout).toContain("function LegacySettingsWorkspace(");
  });
});

describe("every child it wraps is rebuilt", () => {
  it("found the children", () => {
    expect(children.length).toBeGreaterThanOrEqual(10);
  });

  it.each(children)("%s chooses its own rendering from the flag", (file) => {
    const source = readFileSync(`app/routes/${file}`, "utf8");
    expect(source, `${file} has no rebuilt screen, so it would render without any shell`).toContain(
      "useRedesignEnabled()",
    );
  });
});
