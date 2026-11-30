import { describe, expect, it } from "vitest";
import { quoteUsageLabel } from "./quote-usage";

describe("quoteUsageLabel", () => {
  it("reads used of cap within the limit", () => {
    expect(quoteUsageLabel(2, 10)).toBe("2 of 10 quotes this month");
    expect(quoteUsageLabel(10, 10)).toBe("10 of 10 quotes this month");
  });
  it("never reads more than the limit", () => {
    expect(quoteUsageLabel(11, 10)).toBe("10 of 10 quotes this month, 1 over the limit");
  });
  it("no limit", () => {
    expect(quoteUsageLabel(42, null)).toBe("42 active quotes this month, no limit");
  });
});
