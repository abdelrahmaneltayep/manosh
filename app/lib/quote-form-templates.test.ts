import { describe, expect, it } from "vitest";
import { QUOTE_FORM_TEMPLATES, templateById } from "./quote-form-templates";
import { normalizeFields } from "./quote-form";

describe("quote form starting templates", () => {
  it("offers Simple quote request and Wholesale application (plus blank)", () => {
    expect(QUOTE_FORM_TEMPLATES.map((t) => t.name)).toEqual(["Simple quote request", "Wholesale application", "Blank form"]);
    expect(templateById("nope").id).toBe("simple");
  });
  it("templates are valid forms the builder keeps as they are", () => {
    for (const t of QUOTE_FORM_TEMPLATES) expect(normalizeFields(t.fields)).toEqual(t.fields);
  });
  it("the wholesale template asks for the business, tax number and a resale certificate file", () => {
    const w = templateById("wholesale").fields;
    expect(w.filter((f) => f.required).map((f) => f.label)).toEqual(["Business name", "Tax or resale number"]);
    expect(w.find((f) => f.type === "file")?.label).toBe("Resale certificate");
  });
});
