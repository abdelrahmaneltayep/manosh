import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Storefront languages (Phase 5): the theme widgets' shopper-facing text lives in
// extensions/quote-widget/locales. Every language must carry every string, keep
// its placeholders, and the scripts must read each one through the snippet.
const EXT = join(__dirname, "../../extensions/quote-widget");
const flat = (o: Record<string, unknown>, prefix = ""): Record<string, string> =>
  Object.entries(o).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    return typeof v === "string" ? { ...acc, [key]: v } : { ...acc, ...flat(v as Record<string, unknown>, key) };
  }, {});
const read = (f: string) => flat(JSON.parse(readFileSync(join(EXT, "locales", f), "utf8")));
const files = readdirSync(join(EXT, "locales")).filter((f) => f.endsWith(".json") && !f.includes(".schema."));
const en = read("en.default.json");
const placeholders = (s: string) => (s.match(/\{[a-z]+\}/g) ?? []).sort();

describe("storefront locale files", () => {
  it("ships English plus French, Spanish, German, Arabic and Brazilian Portuguese", () => {
    expect(files.sort()).toEqual(["ar.json", "de.json", "en.default.json", "es.json", "fr.json", "pt-BR.json"]);
  });

  it.each(files)("%s has every string, none empty, with the same placeholders", (f) => {
    const t = read(f);
    expect(Object.keys(t).sort()).toEqual(Object.keys(en).sort());
    for (const [k, v] of Object.entries(t)) {
      expect(v.trim(), `${f} ${k}`).not.toBe("");
      expect(placeholders(v), `${f} ${k}`).toEqual(placeholders(en[k]));
    }
  });

  it("the snippet hands every string to the scripts", () => {
    const snippet = readFileSync(join(EXT, "snippets/mannon-i18n.liquid"), "utf8");
    for (const k of Object.keys(en)) {
      expect(snippet).toContain(`"${k.replace(/^mannon\./, "")}": {{ '${k}' | t | json }}`);
    }
  });

  it("every key a script asks for exists, with the English text as its fallback", () => {
    for (const f of ["quote-widget.js", "quote-capture.js", "make-an-offer.js"]) {
      const js = readFileSync(join(EXT, "assets", f), "utf8");
      const calls = [...js.matchAll(/\bt\("([a-z_.]+)", "((?:[^"\\]|\\.)*)"/g)];
      expect(calls.length, f).toBeGreaterThan(3);
      for (const [, key, fallback] of calls) {
        expect(en[`mannon.${key}`], `${f} ${key}`).toBe(fallback);
      }
    }
  });
});
