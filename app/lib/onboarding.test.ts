import { describe, expect, it } from "vitest";
import { channelLabel, firstRequestHint, isPracticeCompany, parseAnswers, readinessGap, readinessReady } from "./onboarding";

describe("parseAnswers", () => {
  it("keeps known codes and drops anything else", () => {
    expect(parseAnswers({ channel: "phone", companies: "no", langs: "en,ar,xx,ar", skipped: "false" })).toEqual({ channel: "phone", companies: "no", langs: ["en", "ar"], skipped: false });
    expect(parseAnswers({ channel: "fax", companies: "maybe", langs: ["pt-BR"], skipped: true })).toEqual({ channel: null, companies: null, langs: ["pt-BR"], skipped: true });
    expect(parseAnswers(null)).toEqual({ channel: null, companies: null, langs: [], skipped: false });
  });
});

describe("tailored copy", () => {
  it("names the channel and the next move", () => {
    expect(channelLabel("email")).toBe("buyers who email you");
    expect(channelLabel(null)).toBeNull();
    expect(firstRequestHint("form")).toMatch(/form/);
    expect(firstRequestHint(null)).toMatch(/product link/);
  });
});

describe("readiness", () => {
  it("names the first thing Shopify needs", () => {
    expect(readinessGap({ hasCompany: false, hasLocation: false, hasContact: false })).toMatch(/don't have a company/);
    expect(readinessGap({ hasCompany: true, hasLocation: false, hasContact: false })).toMatch(/location/);
    expect(readinessGap({ hasCompany: true, hasLocation: true, hasContact: false })).toMatch(/contact/);
    expect(readinessGap({ hasCompany: true, hasLocation: true, hasContact: true })).toBeNull();
    expect(readinessReady({ hasCompany: true, hasLocation: true, hasContact: true })).toBe(true);
  });
});

describe("isPracticeCompany", () => {
  it("matches only the practice prefix", () => {
    expect(isPracticeCompany("practice:123")).toBe(true);
    expect(isPracticeCompany("gid://shopify/Company/1")).toBe(false);
    expect(isPracticeCompany(null)).toBe(false);
  });
});
