// Every carousel setting must still have a control.
//
// This is the one failure the rebuild could cause that nothing else would catch: a setting
// loses its control, the merchant can no longer reach it, and their storefront goes on obeying
// whatever value is stored. The screen looks complete, the storefront looks wrong, and nothing
// connects the two.
//
// So the catalogue is checked against the CarouselSettings interface, read from source rather
// than from a hand-written list that could drift the same way.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  CAROUSEL_CONTROL_GROUPS,
  CAROUSEL_CONTROL_KEYS,
  controlBounds,
} from "./carouselControls.shared";
import { CAROUSEL_LIMITS, DEFAULT_CAROUSEL_SETTINGS } from "../../services/carouselSettings.shared";

/** Top-level property names of CarouselSettings, read from its own source file. */
function settingKeys(): string[] {
  const source = readFileSync("app/services/carouselSettings.shared.ts", "utf8");
  const body = source.match(/export interface CarouselSettings \{([\s\S]*?)\n\}/)?.[1];
  if (!body) throw new Error("CarouselSettings interface not found");

  // Two leading spaces only, so a nested member cannot be mistaken for a top-level one.
  return [...body.matchAll(/^ {2}([A-Za-z_]\w*)\??:/gm)].map((match) => match[1]);
}

const keys = settingKeys();

describe("the control catalogue covers the settings", () => {
  it("found the interface's own keys", () => {
    // A guard on the guard: a regex that matched nothing would make everything below vacuous.
    expect(keys.length).toBeGreaterThan(40);
    expect(keys).toContain("cardsDesktop");
    expect(keys).toContain("showProductImage");
  });

  it("agrees with the defaults object, so neither has drifted", () => {
    expect([...keys].sort()).toEqual(Object.keys(DEFAULT_CAROUSEL_SETTINGS).sort());
  });

  it("offers a control for every setting", () => {
    const missing = keys.filter((key) => !CAROUSEL_CONTROL_KEYS.includes(key as never));
    expect(missing, `settings with no control: ${missing.join(", ")}`).toEqual([]);
  });

  it("offers no control for anything that is not a setting", () => {
    const unknown = CAROUSEL_CONTROL_KEYS.filter((key) => !keys.includes(key));
    expect(unknown, `controls for nothing: ${unknown.join(", ")}`).toEqual([]);
  });

  it("offers each setting exactly one control", () => {
    const seen = new Map<string, number>();
    for (const key of CAROUSEL_CONTROL_KEYS) seen.set(key, (seen.get(key) ?? 0) + 1);

    const duplicated = [...seen.entries()].filter(([, count]) => count > 1).map(([key]) => key);
    expect(duplicated, `settings with more than one control: ${duplicated.join(", ")}`).toEqual([]);
  });
});

describe("the groups", () => {
  it("has no duplicate keys", () => {
    const groupKeys = CAROUSEL_CONTROL_GROUPS.map((group) => group.key);
    expect(new Set(groupKeys).size).toBe(groupKeys.length);
  });

  it("leaves no group empty", () => {
    for (const group of CAROUSEL_CONTROL_GROUPS) {
      expect(group.controls.length, `group "${group.key}" has no controls`).toBeGreaterThan(0);
    }
  });

  it("opens exactly one group on arrival", () => {
    expect(CAROUSEL_CONTROL_GROUPS.filter((group) => group.defaultOpen)).toHaveLength(1);
  });

  it("gives every control a label", () => {
    for (const group of CAROUSEL_CONTROL_GROUPS) {
      for (const control of group.controls) {
        expect(control.label.trim().length, `${control.key} has no label`).toBeGreaterThan(0);
      }
    }
  });
});

describe("control shapes match the setting they edit", () => {
  const byKey = new Map(
    CAROUSEL_CONTROL_GROUPS.flatMap((group) => group.controls).map((control) => [control.key, control]),
  );

  it.each(Object.entries(DEFAULT_CAROUSEL_SETTINGS))("%s", (key, value) => {
    const control = byKey.get(key as never);
    expect(control, `${key} has no control`).toBeTruthy();

    if (typeof value === "boolean") {
      expect(control!.kind, `${key} is a boolean`).toBe("switch");
    } else if (typeof value === "number") {
      expect(control!.kind, `${key} is a number`).toBe("range");
    } else if (typeof value === "string" && value.startsWith("#")) {
      expect(control!.kind, `${key} is a colour`).toBe("color");
    } else {
      expect(control!.kind, `${key} is an enum`).toBe("select");
    }
  });
});

describe("a select offers exactly the values the setting accepts", () => {
  const selects = CAROUSEL_CONTROL_GROUPS.flatMap((group) => group.controls).filter(
    (control) => control.kind === "select",
  ) as Array<Extract<(typeof CAROUSEL_CONTROL_GROUPS)[number]["controls"][number], { kind: "select" }>>;

  it("found the selects", () => {
    expect(selects.length).toBeGreaterThan(8);
  });

  it.each(selects.map((control) => [control.key, control] as const))("%s offers its stored value", (key, control) => {
    const stored = DEFAULT_CAROUSEL_SETTINGS[key] as string;
    expect(control.options.map(([value]) => value)).toContain(stored);
  });

  it.each(selects.map((control) => [control.key, control] as const))("%s has no duplicate option", (_key, control) => {
    const values = control.options.map(([value]) => value);
    expect(new Set(values).size).toBe(values.length);
  });
});

describe("a range never offers a value the server would clamp", () => {
  const ranges = CAROUSEL_CONTROL_GROUPS.flatMap((group) => group.controls).filter(
    (control) => control.kind === "range",
  ) as Array<Extract<(typeof CAROUSEL_CONTROL_GROUPS)[number]["controls"][number], { kind: "range" }>>;

  it("found the ranges", () => {
    expect(ranges.length).toBeGreaterThan(15);
  });

  // The bounds come from CAROUSEL_LIMITS, which is what normalizeCarouselSettings clamps
  // against. A slider offering more than that would let a merchant set a value the server
  // silently changed, which looks like the save not working.
  it.each(ranges.map((control) => [control.key, control] as const))("%s stays inside its limit", (key, control) => {
    const limit = CAROUSEL_LIMITS[control.limit];
    const bounds = controlBounds(control);

    expect(bounds.max).toBe(limit.max);
    expect(bounds.min).toBeGreaterThanOrEqual(limit.min);

    const stored = DEFAULT_CAROUSEL_SETTINGS[key] as number;
    expect(stored).toBeGreaterThanOrEqual(bounds.min);
    expect(stored).toBeLessThanOrEqual(bounds.max);
  });

  it("names a limit that exists for every range", () => {
    for (const control of ranges) {
      expect(CAROUSEL_LIMITS[control.limit], `${control.key} names limit "${control.limit}"`).toBeTruthy();
    }
  });
});

describe("conditional controls", () => {
  // A control hidden behind a condition is still reachable — the merchant turns the thing it
  // depends on back on. A control whose condition can never hold is not.
  it("every visibleWhen holds for some reachable state", () => {
    const conditional = CAROUSEL_CONTROL_GROUPS.flatMap((group) => group.controls).filter(
      (control) => control.visibleWhen,
    );

    expect(conditional.length).toBeGreaterThan(5);

    for (const control of conditional) {
      // The defaults, then the defaults with every boolean flipped and every enum set to each
      // of its own options — enough to prove the condition is satisfiable.
      const candidates = [DEFAULT_CAROUSEL_SETTINGS];
      for (const [key, value] of Object.entries(DEFAULT_CAROUSEL_SETTINGS)) {
        if (typeof value === "boolean") candidates.push({ ...DEFAULT_CAROUSEL_SETTINGS, [key]: !value });
      }
      for (const group of CAROUSEL_CONTROL_GROUPS) {
        for (const other of group.controls) {
          if (other.kind !== "select") continue;
          for (const [value] of other.options) {
            candidates.push({ ...DEFAULT_CAROUSEL_SETTINGS, [other.key]: value });
          }
        }
      }
      // Border width gates a colour; the defaults have it at zero.
      candidates.push({ ...DEFAULT_CAROUSEL_SETTINGS, imageBorderWidth: 2, cardBorderWidth: 2 });

      const reachable = candidates.some((candidate) => control.visibleWhen!(candidate));
      expect(reachable, `${control.key} can never be shown`).toBe(true);
    }
  });
});
