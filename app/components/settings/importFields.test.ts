// The grouped mapping must stay the importer's whole mappable surface.
//
// The rebuilt Import screen presents twenty columns in four groups instead of one flat table.
// The risk that introduces is a field quietly dropping out of the grouping — the screen still
// looks complete, and a merchant whose export carries that column can no longer map it, with
// nothing to say so. That failure is invisible to a browser test, which only sees the groups
// the screen chose to render.
//
// So the list is checked against the importer's own row type, read from source. HeaderOverrides
// is `Partial<Record<keyof Omit<ParsedReviewRow, "row">, string>>` — so every key of
// ParsedReviewRow except `row` is mappable, and that interface is the authority here.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  IMPORT_FIELD_GROUPS,
  IMPORT_FIELD_KEYS,
  IMPORT_REQUIRED_FIELDS,
  importFieldLabel,
} from "./importFields.shared";

/** Top-level property names of an interface in a TypeScript source file. */
function interfaceKeys(source: string, name: string): string[] {
  const body = source.match(new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1];
  if (!body) throw new Error(`interface ${name} not found`);

  // Two leading spaces only, so nested object members cannot be mistaken for top-level ones.
  return [...body.matchAll(/^ {2}([A-Za-z_]\w*)\??:/gm)].map((match) => match[1]);
}

const mappableKeys = interfaceKeys(
  readFileSync("app/services/importers/types.ts", "utf8"),
  "ParsedReviewRow",
).filter((key) => key !== "row");

describe("every column the importer accepts is mappable in the UI", () => {
  it("found the importer's own key list", () => {
    // A guard on the guard: a regex that silently matched nothing would make every assertion
    // below vacuously true.
    expect(mappableKeys.length).toBeGreaterThan(10);
    expect(mappableKeys).toContain("rating");
    expect(mappableKeys).not.toContain("row");
  });

  it("offers exactly those keys, no more and no fewer", () => {
    expect([...IMPORT_FIELD_KEYS].sort()).toEqual([...mappableKeys].sort());
  });

  it("lists each key once", () => {
    expect(new Set(IMPORT_FIELD_KEYS).size).toBe(IMPORT_FIELD_KEYS.length);
  });
});

describe("the grouping", () => {
  it("leaves no group empty", () => {
    for (const group of IMPORT_FIELD_GROUPS) {
      expect(group.fields.length, `group "${group.key}" has no fields`).toBeGreaterThan(0);
    }
  });

  it("has no duplicate group keys", () => {
    const keys = IMPORT_FIELD_GROUPS.map((group) => group.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  // The only group that is open on arrival is the one an import fails without. If anything else
  // became alwaysOpen the screen would be the flat table again.
  it("opens exactly one group, and it is the required pair", () => {
    const open = IMPORT_FIELD_GROUPS.filter((group) => group.alwaysOpen);
    expect(open).toHaveLength(1);
    expect(open[0].fields.map((field) => field.key)).toEqual([...IMPORT_REQUIRED_FIELDS]);
  });

  it("gives every field a label that is not just its key", () => {
    for (const key of IMPORT_FIELD_KEYS) {
      const label = importFieldLabel(key);
      expect(label, `${key} has no label`).not.toBe(key);
      expect(label.trim().length).toBeGreaterThan(0);
    }
  });

  it("falls back to the key for something it does not know", () => {
    expect(importFieldLabel("notAField")).toBe("notAField");
  });
});

describe("the required pair matches the importer", () => {
  // The two fields delimitedParser.server.ts rejects a file for missing. If this list and the
  // parser's disagree, the screen either blocks a valid import or lets an invalid one through
  // to a server error.
  it("is rating and content", () => {
    const parser = readFileSync("app/services/importers/delimitedParser.server.ts", "utf8");
    for (const field of IMPORT_REQUIRED_FIELDS) {
      expect(parser, `the parser does not mention "${field}"`).toContain(field);
    }
    expect([...IMPORT_REQUIRED_FIELDS]).toEqual(["rating", "content"]);
  });
});
