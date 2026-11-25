// Every settings destination has to be a route that exists.
//
// The index is a list of links and nothing else, so its one failure mode is pointing at a
// route that was renamed or never existed. That is invisible in a browser test against the
// harness, because the harness swallows in-app navigation — the link looks fine and goes
// nowhere. This checks the filesystem instead.
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { SETTINGS_ENTRIES, SETTINGS_GROUPS, matchesSettingsQuery } from "./settingsCatalog.shared";

/** "/app/settings/requests" -> "app/routes/app.settings.requests.tsx" */
function routeFileFor(href: string): string {
  const path = href.replace(/^\/app\/?/, "");
  const flat = path.length === 0 ? "app._index" : `app.${path.split("/").join(".")}`;
  return `app/routes/${flat}.tsx`;
}

describe("every settings destination is a real route", () => {
  it.each(SETTINGS_ENTRIES)("$title points at a route file that exists", (entry) => {
    const file = routeFileFor(entry.href);
    expect(existsSync(file), `${entry.href} resolves to ${file}, which does not exist`).toBe(true);
  });

  it("has no duplicate keys", () => {
    const keys = SETTINGS_ENTRIES.map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("has no duplicate destinations", () => {
    const hrefs = SETTINGS_ENTRIES.map((entry) => entry.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("files every entry under a group that exists", () => {
    const groups = new Set(SETTINGS_GROUPS.map((group) => group.key));
    for (const entry of SETTINGS_ENTRIES) {
      expect(groups, `${entry.title} is in group "${entry.group}"`).toContain(entry.group);
    }
  });

  // A group with nothing in it renders as a heading over empty space.
  it("leaves no group empty", () => {
    for (const group of SETTINGS_GROUPS) {
      const count = SETTINGS_ENTRIES.filter((entry) => entry.group === group.key).length;
      expect(count, `group "${group.key}" has no entries`).toBeGreaterThan(0);
    }
  });
});

describe("search", () => {
  it("matches on the title", () => {
    const hits = SETTINGS_ENTRIES.filter((entry) => matchesSettingsQuery(entry, "coupons"));
    expect(hits.map((entry) => entry.key)).toContain("coupons");
  });

  // The point of keywords: a merchant looking for structured data does not know the screen is
  // called "Google, SEO & AI".
  it.each([
    ["schema", "seo"],
    ["json-ld", "seo"],
    ["migrate", "import"],
    ["judge.me", "import"],
    ["follow up", "requests"],
    ["subscription", "billing"],
    ["colors", "appearance"],
  ])("finds the right screen for %j", (query, expectedKey) => {
    const hits = SETTINGS_ENTRIES.filter((entry) => matchesSettingsQuery(entry, query));
    expect(hits.map((entry) => entry.key)).toContain(expectedKey);
  });

  it("ignores case and surrounding whitespace", () => {
    const hits = SETTINGS_ENTRIES.filter((entry) => matchesSettingsQuery(entry, "  REMINDER  "));
    expect(hits.length).toBeGreaterThan(0);
  });

  it("returns everything for an empty query", () => {
    const hits = SETTINGS_ENTRIES.filter((entry) => matchesSettingsQuery(entry, ""));
    expect(hits).toHaveLength(SETTINGS_ENTRIES.length);
  });

  it("returns nothing for a word that appears nowhere", () => {
    const hits = SETTINGS_ENTRIES.filter((entry) => matchesSettingsQuery(entry, "zzzznotathing"));
    expect(hits).toHaveLength(0);
  });
});
