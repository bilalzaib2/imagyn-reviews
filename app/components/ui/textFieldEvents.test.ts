// Polaris text fields have to listen to `input`, not `change`.
//
// A Polaris web-component text field fires `change` when it loses focus — the native
// semantics — not on every keystroke. Found in the real admin on Verve Online: the review reply
// box was bound to onChange, so "Publish reply" stayed disabled while the merchant typed and
// only woke up after they clicked somewhere else. The harness missed it because Playwright's
// fill() fires input and change together; only real typing tells them apart.
//
// So every typed field in a rebuilt screen is checked here. A field that SHOULD wait for the
// value to be committed — because changing it navigates — goes on the allow-list with its
// reason.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const TYPED_FIELDS = ["s-text-field", "s-text-area", "s-search-field", "s-email-field", "s-number-field", "s-url-field"];

/** Fields that deliberately commit on change, each with why. Keyed "file:label". */
const COMMIT_ON_CHANGE: Record<string, string> = {
  "app/components/reviews/ReviewsScreen.tsx:Product":
    "The Filters popover's product filter rewrites the URL, which reloads the list. Doing that on " +
    "every keystroke would fire a navigation per letter; it is meant to apply once the merchant " +
    "has finished typing.",
};

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });
}

const FILES = [
  "app/components/analytics",
  "app/components/carousel",
  "app/components/dashboard",
  "app/components/email",
  "app/components/products",
  "app/components/questions",
  "app/components/requests",
  "app/components/reviews",
  "app/components/settings",
  "app/components/widgets",
].flatMap(tsxFiles);

/** Every typed-field element in a source file: its tag, its label and its own attribute text. */
function typedFields(source: string) {
  const found: Array<{ tag: string; label: string; attributes: string }> = [];
  for (const tag of TYPED_FIELDS) {
    for (const match of source.matchAll(new RegExp(`<${tag}\\b([\\s\\S]*?)\\/?>`, "g"))) {
      const attributes = match[1];
      const label = attributes.match(/label="([^"]+)"/)?.[1] ?? attributes.match(/label=\{([^}]+)\}/)?.[1] ?? "(dynamic)";
      found.push({ tag, label, attributes });
    }
  }
  return found;
}

describe("typed Polaris fields update on input", () => {
  it("found typed fields to check", () => {
    const total = FILES.reduce((sum, file) => sum + typedFields(readFileSync(file, "utf8")).length, 0);
    expect(total).toBeGreaterThan(30);
  });

  it.each(FILES)("%s", (file) => {
    const offenders = typedFields(readFileSync(file, "utf8"))
      .filter((field) => /\bonChange=/.test(field.attributes) && !/\bonInput=/.test(field.attributes))
      .filter((field) => !(`${file}:${field.label}` in COMMIT_ON_CHANGE))
      .map((field) => `${field.tag} "${field.label}"`);

    expect(offenders, `bound to onChange, which fires only on blur: ${offenders.join(", ")}`).toEqual([]);
  });

  it("explains every exception", () => {
    for (const reason of Object.values(COMMIT_ON_CHANGE)) expect(reason.length).toBeGreaterThan(60);
  });
});
