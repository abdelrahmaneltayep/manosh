import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Runs the storefront price gate script (extensions/quote-widget/assets/price-gate.js)
 * against a tiny fake page, to check what it hides for a given decision.
 */
const SCRIPT = readFileSync(join(process.cwd(), "extensions/quote-widget/assets/price-gate.js"), "utf8");

type El = { style: { display?: string; setProperty: (k: string, v: string) => void }; hidden?: boolean; textContent?: string; addEventListener: () => void };
const el = (): El => {
  const e: El = { style: { setProperty: (k, v) => { if (k === "display") e.style.display = v; } }, addEventListener: () => {} };
  return e;
};

async function run(decision: { hidePrice: boolean; hideAtc: boolean }, atcSelector: string) {
  const page: Record<string, El> = { ".price": el(), ".product-form__submit": el(), ".shopify-payment-button": el() };
  const cta = el();
  cta.hidden = true;
  const attrs: Record<string, string> = {
    "data-shop": "demo.myshopify.com",
    "data-app-url": "https://app.example.com",
    "data-price-selector": ".price",
    "data-atc-selector": atcSelector,
  };
  const root = { getAttribute: (k: string) => attrs[k] ?? null, querySelector: () => cta };
  const document = {
    querySelector: (s: string) => (s === "[data-mannon-pg]" ? root : null),
    querySelectorAll: (s: string) => (page[s] ? [page[s]] : []),
  };
  let done!: () => void;
  const finished = new Promise<void>((r) => (done = r));
  const fetch = async () => ({ json: async () => { setTimeout(done, 0); return decision; } });
  new Function("document", "fetch", "window", SCRIPT)(document, fetch, {});
  await finished;
  return { page, cta };
}

describe("storefront price gate script", () => {
  it("hides Buy it now with Add to cart, even when the saved selector predates it", async () => {
    const { page, cta } = await run({ hidePrice: true, hideAtc: true }, ".product-form__submit");
    expect(page[".price"].style.display).toBe("none");
    expect(page[".product-form__submit"].style.display).toBe("none");
    expect(page[".shopify-payment-button"].style.display).toBe("none");
    expect(cta.hidden).toBe(false);
  });

  it("leaves Add to cart and Buy it now alone when the rule hides only the price", async () => {
    const { page } = await run({ hidePrice: true, hideAtc: false }, ".product-form__submit");
    expect(page[".price"].style.display).toBe("none");
    expect(page[".product-form__submit"].style.display).toBeUndefined();
    expect(page[".shopify-payment-button"].style.display).toBeUndefined();
  });

  it("the block's default Add-to-Cart selector includes Buy it now", () => {
    const block = readFileSync(join(process.cwd(), "extensions/quote-widget/blocks/price_gate.liquid"), "utf8");
    expect(block).toMatch(/"id": "atc_selector"[^}]*\.shopify-payment-button/);
    expect(block).toMatch(/data-atc-selector=.*\.shopify-payment-button.*\| escape/);
  });
});
