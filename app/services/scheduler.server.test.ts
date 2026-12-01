import { afterAll, beforeEach, describe, expect, it } from "vitest";
import prisma from "../db.server";
import { runDueJobs, SCHEDULER_ENABLED, startScheduler } from "./scheduler.server";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("scheduler switch", () => {
  it("is on only with MANNON_SCHEDULER=on and a CRON_SECRET", () => {
    expect(SCHEDULER_ENABLED({})).toBe(false);
    expect(SCHEDULER_ENABLED({ MANNON_SCHEDULER: "on" })).toBe(false);
    expect(SCHEDULER_ENABLED({ MANNON_SCHEDULER: "on", CRON_SECRET: "s" })).toBe(true);
    expect(startScheduler({})).toBe(false);
  });
});

describe.skipIf(!hasDb)("scheduler runs", () => {
  beforeEach(async () => {
    await prisma.scheduledRun.deleteMany({});
  });
  afterAll(async () => {
    await prisma.scheduledRun.deleteMany({});
    await prisma.$disconnect();
  });

  it("runs each due group once, even when two machines tick at the same time", async () => {
    const calls: string[] = [];
    const call = async (job: string) => {
      calls.push(job);
      return { status: 200, body: "{}" };
    };
    const now = new Date("2026-11-30T07:30:00Z"); // Monday: hourly, daily and weekly due
    const [a, b] = await Promise.all([runDueJobs({ now, call, machine: "m1" }), runDueJobs({ now, call, machine: "m2" })]);
    expect([...a, ...b].map((r) => r.group).sort()).toEqual(["daily", "hourly", "weekly"]);
    expect(calls.sort()).toEqual(["accounting", "analytics", "erp", "followups", "payment-reminders", "quote-expiry", "reminders", "reorder-push", "tax-reminders"]);
    // The next tick in the same hour finds nothing to do.
    expect(await runDueJobs({ now: new Date("2026-11-30T07:31:00Z"), call, machine: "m1" })).toEqual([]);
    const rows = await prisma.scheduledRun.findMany({ orderBy: { group: "asc" } });
    expect(rows.map((r) => [r.group, r.ok])).toEqual([["daily", true], ["hourly", true], ["weekly", true]]);
  });

  it("records a failing job and keeps going with the rest", async () => {
    const call = async (job: string) => {
      if (job === "followups") throw new Error("socket hang up");
      return { status: job === "erp" ? 503 : 200, body: "x" };
    };
    const [run] = await runDueJobs({ now: new Date("2026-12-02T12:10:00Z"), call });
    expect(run).toEqual({ group: "hourly", ok: false, results: { "quote-expiry": 200, followups: 0, accounting: 200, erp: 503 } });
    const row = await prisma.scheduledRun.findFirstOrThrow();
    expect(row.ok).toBe(false);
    expect((row.summary as Record<string, { body: string }>).followups.body).toBe("socket hang up");
  });
});
