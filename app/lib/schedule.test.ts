import { describe, expect, it } from "vitest";
import { dueSlots, latestSlot } from "./schedule";

const at = (iso: string) => new Date(iso);

describe("job schedule (UTC)", () => {
  it("hourly at minute 7", () => {
    expect(latestSlot("hourly", at("2026-12-01T10:07:00Z")).toISOString()).toBe("2026-12-01T10:07:00.000Z");
    expect(latestSlot("hourly", at("2026-12-01T10:06:59Z")).toISOString()).toBe("2026-12-01T09:07:00.000Z");
    expect(latestSlot("hourly", at("2026-12-01T00:03:00Z")).toISOString()).toBe("2026-11-30T23:07:00.000Z");
  });
  it("daily at 06:17", () => {
    expect(latestSlot("daily", at("2026-12-01T06:17:00Z")).toISOString()).toBe("2026-12-01T06:17:00.000Z");
    expect(latestSlot("daily", at("2026-12-01T06:00:00Z")).toISOString()).toBe("2026-11-30T06:17:00.000Z");
  });
  it("weekly on Monday 07:23", () => {
    // 2026-11-30 is a Monday.
    expect(latestSlot("weekly", at("2026-11-30T07:23:00Z")).toISOString()).toBe("2026-11-30T07:23:00.000Z");
    expect(latestSlot("weekly", at("2026-12-03T12:00:00Z")).toISOString()).toBe("2026-11-30T07:23:00.000Z");
    expect(latestSlot("weekly", at("2026-11-30T07:00:00Z")).toISOString()).toBe("2026-11-23T07:23:00.000Z");
  });
  it("runs a slot only inside its catch-up window", () => {
    const groups = (iso: string) => dueSlots(at(iso)).map((s) => s.group).sort();
    expect(groups("2026-11-30T07:30:00Z")).toEqual(["daily", "hourly", "weekly"]); // Monday morning
    expect(groups("2026-12-02T12:30:00Z")).toEqual(["hourly"]); // midweek afternoon
    expect(groups("2026-12-02T13:00:00Z")).toEqual([]); // 53 min after 12:07, 6h43 after 06:17: neither replayed
    expect(groups("2026-11-30T14:10:00Z")).toEqual(["hourly"]); // weekly and daily too old to replay
  });
});
