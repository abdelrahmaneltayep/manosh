// When Mannon's background jobs are due (UTC), for the in-app scheduler
// (app/services/scheduler.server.ts). Same times and job lists as the GitHub
// workflow it replaces (.github/workflows/scheduled-jobs.yml). Pure.

export type JobGroup = "hourly" | "daily" | "weekly";

export const JOB_GROUPS: Record<JobGroup, string[]> = {
  hourly: ["quote-expiry", "followups", "accounting", "erp"],
  daily: ["reminders", "payment-reminders", "tax-reminders", "analytics"],
  weekly: ["reorder-push"],
};

/**
 * How late a missed slot may still run (after a restart or a deploy). Kept short:
 * `reorder-push` and Monday's digest send on every call, so an old slot that
 * another scheduler may already have run is skipped, not repeated.
 */
export const CATCH_UP_MS: Record<JobGroup, number> = {
  hourly: 50 * 60_000,
  daily: 6 * 3_600_000,
  weekly: 6 * 3_600_000,
};

/** The most recent time each group was due, at or before `now`. */
export function latestSlot(group: JobGroup, now: Date): Date {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  if (group === "hourly") {
    // Minute 7 of every hour.
    const slot = new Date(Date.UTC(y, m, d, now.getUTCHours(), 7));
    return slot <= now ? slot : new Date(slot.getTime() - 3_600_000);
  }
  if (group === "daily") {
    // 06:17 every day.
    const slot = new Date(Date.UTC(y, m, d, 6, 17));
    return slot <= now ? slot : new Date(slot.getTime() - 86_400_000);
  }
  // Monday 07:23.
  const sinceMonday = (now.getUTCDay() + 6) % 7;
  const slot = new Date(Date.UTC(y, m, d - sinceMonday, 7, 23));
  return slot <= now ? slot : new Date(slot.getTime() - 7 * 86_400_000);
}

/** The slots to run now: due, and not older than the catch-up window. */
export function dueSlots(now: Date): Array<{ group: JobGroup; slot: Date }> {
  return (Object.keys(JOB_GROUPS) as JobGroup[])
    .map((group) => ({ group, slot: latestSlot(group, now) }))
    .filter(({ group, slot }) => now.getTime() - slot.getTime() <= CATCH_UP_MS[group]);
}
