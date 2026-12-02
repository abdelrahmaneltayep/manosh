import { describe, expect, it } from "vitest";
import { CHOOSE_MANNON, COMPARE_ROWS, INSTALL_URL } from "./compare-qs";

describe("Mannon vs QS comparison", () => {
  const row = (label: string) => COMPARE_ROWS.find((r) => r.label === label)!;

  it("takes Mannon's prices and trial from the live plan table", () => {
    expect(row("Unlimited quotes from").mannon).toBe("$9/month (Starter)");
    expect(row("Free trial on paid plans").mannon).toBe("14 days");
    expect(row("Counter offers").mannon).toContain("$29/month");
    expect(row("Hide prices / call for price").mannon).toContain("Starter ($9/month)");
    expect(row("Net terms").mannon).toContain("Growth ($29/month)");
    expect(CHOOSE_MANNON[0]).toBe("You want unlimited quotes for $9 a month.");
  });

  it("keeps the rows where the rival is ahead", () => {
    expect(row("Rating").rival).toBe("4.8 from 720 reviews");
    expect(row("Built for Shopify badge").rival).toBe("Yes");
  });

  it("tags the install link so the page's installs can be counted", () => {
    expect(INSTALL_URL).toBe("https://apps.shopify.com/mannon?utm_source=mannon_site&utm_medium=compare&utm_campaign=vs_qs");
  });
});
