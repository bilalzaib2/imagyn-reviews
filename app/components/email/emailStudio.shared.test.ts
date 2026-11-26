// The draft's form shape must be the one the action reads.
//
// contentToFormData is now the only place either Email Studio screen serialises a draft, and
// the action's readContentFromForm is the only place it is read. A field posted under the wrong
// name is not an error anywhere: the action reads an empty string, normalises it to a default,
// and saves — so the merchant's change silently disappears. These compare the two directly.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { contentToFormData, validateContent, TEMPLATE_TABS } from "./emailStudio.shared";
import { getDefaultEmailTemplateContent, EMAIL_TEMPLATE_TYPES } from "../../services/email.shared";

const route = readFileSync("app/routes/app.email-studio.tsx", "utf8");

/** Every field name readContentFromForm and readSections pull from the posted form. */
function fieldsTheActionReads(): Set<string> {
  const body = route.slice(route.indexOf("const readSections"), route.indexOf("const readTypeFromForm"));
  const names = new Set<string>();
  for (const [, name] of body.matchAll(/formData\.get\("([^"]+)"\)/g)) names.add(name);
  for (const [, name] of body.matchAll(/read(?:Bool|Int)\(formData,\s*"([^"]+)"/g)) names.add(name);
  return names;
}

describe("contentToFormData posts what the action reads", () => {
  const posted = new Set(
    [...contentToFormData("review_request", getDefaultEmailTemplateContent("review_request")).keys()].filter(
      (key) => key !== "type",
    ),
  );
  const read = fieldsTheActionReads();

  it("found the action's field list", () => {
    expect(read.size).toBeGreaterThan(25);
    expect(read).toContain("subject");
    expect(read).toContain("sections");
  });

  it("posts every field the action reads", () => {
    const missing = [...read].filter((name) => !posted.has(name));
    expect(missing, `read but never posted: ${missing.join(", ")}`).toEqual([]);
  });

  it("posts nothing the action ignores", () => {
    const ignored = [...posted].filter((name) => !read.has(name));
    expect(ignored, `posted but never read: ${ignored.join(", ")}`).toEqual([]);
  });

  it("carries the template type and any extra fields", () => {
    const formData = contentToFormData("reward", getDefaultEmailTemplateContent("reward"), { _intent: "save" });
    expect(formData.get("type")).toBe("reward");
    expect(formData.get("_intent")).toBe("save");
  });

  it("serialises sections as JSON the action can parse back", () => {
    const content = getDefaultEmailTemplateContent("review_request");
    const formData = contentToFormData("review_request", content);
    expect(JSON.parse(String(formData.get("sections")))).toEqual(content.sections);
  });
});

describe("both screens use the shared builder and validator", () => {
  const screen = readFileSync("app/components/email/EmailStudioScreen.tsx", "utf8");

  it("the route no longer defines its own copies", () => {
    expect(route).not.toMatch(/const validateContent\s*=/);
    expect(route).not.toMatch(/async function rasterizeSvgToPng/);
    expect(route).toContain("contentToFormData(activeType, draft, extra)");
  });

  it("the rebuilt screen imports them rather than restating them", () => {
    expect(screen).toContain("contentToFormData");
    expect(screen).toContain("validateContent");
    expect(screen).not.toMatch(/formData\.set\("subject"/);
  });

  it("the action still validates with the same function", () => {
    expect(route).toMatch(/const errors = validateContent\(content, type\)/);
  });
});

describe("validateContent", () => {
  it("accepts every shipped default", () => {
    for (const type of EMAIL_TEMPLATE_TYPES) {
      expect(validateContent(getDefaultEmailTemplateContent(type), type), type).toEqual([]);
    }
  });

  it("returns every problem at once", () => {
    const content = { ...getDefaultEmailTemplateContent("review_request"), subject: "", heading: "", buttonText: "" };
    expect(validateContent(content, "review_request").length).toBeGreaterThanOrEqual(3);
  });

  it("refuses an unknown variable", () => {
    const content = { ...getDefaultEmailTemplateContent("review_request"), subject: "Hi {{frist_name}}" };
    expect(validateContent(content, "review_request").join(" ")).toContain("{{frist_name}}");
  });

  it("offers a tab for every template type", () => {
    expect(TEMPLATE_TABS.map((tab) => tab.type).sort()).toEqual([...EMAIL_TEMPLATE_TYPES].sort());
  });
});
