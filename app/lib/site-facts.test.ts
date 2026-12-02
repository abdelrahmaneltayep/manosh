import { describe, expect, it } from "vitest";
import { appJsonLd, llmsTxt } from "./site-facts";
import { loader } from "../routes/llms[.]txt";

describe("site facts", () => {
  it("llms.txt names the listing and the live plan prices", () => {
    const txt = llmsTxt();
    expect(txt.startsWith("# Mannon — B2B Quotes & Reorders\n")).toBe(true);
    expect(txt).toContain("https://apps.shopify.com/mannon");
    expect(txt).toContain("Free plan; Starter: $9/month; Growth: $29/month; Scale: $69/month");
    expect(txt).not.toMatch(/Claude/);
  });

  it("structured data is a SoftwareApplication priced from the plan table", () => {
    const ld = appJsonLd() as { "@type": string; offers: Record<string, unknown> };
    expect(ld["@type"]).toBe("SoftwareApplication");
    expect(ld.offers).toMatchObject({ lowPrice: "0", highPrice: "69", offerCount: 4, priceCurrency: "USD" });
  });

  it("serves /llms.txt as plain text", async () => {
    const res = loader();
    expect(res.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(await res.text()).toBe(llmsTxt());
  });
});
