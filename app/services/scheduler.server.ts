import prisma from "../db.server";
import { captureException } from "../lib/sentry.server";
import { dueSlots, JOB_GROUPS, type JobGroup } from "../lib/schedule";

/**
 * In-app scheduler for the background jobs (replaces GitHub's scheduled
 * workflow, which can skip hours). Fly keeps one app machine running
 * (min_machines_running = 1), so a timer inside the app is always there.
 *
 * Every minute it looks for due slots (app/lib/schedule.ts). A slot runs only
 * after inserting its ScheduledRun row; the unique (group, slot) means that
 * with two machines up, only one runs it. Each job is the same
 * /internal/cron/<job> route GitHub called, on this machine, with CRON_SECRET,
 * so the jobs themselves (flags, idempotency, plan gates) don't change.
 *
 * On only with MANNON_SCHEDULER=on (fly.toml) and a CRON_SECRET.
 */

export const SCHEDULER_ENABLED = (env: Record<string, string | undefined> = process.env) =>
  env.MANNON_SCHEDULER === "on" && Boolean(env.CRON_SECRET);

export type JobCaller = (job: string) => Promise<{ status: number; body: string }>;

/** Calls a job route on this machine. */
export function localJobCaller(env: Record<string, string | undefined> = process.env): JobCaller {
  const base = `http://127.0.0.1:${env.PORT || 3000}`;
  return async (job) => {
    const res = await fetch(`${base}/internal/cron/${job}`, {
      method: "POST",
      headers: { "x-cron-secret": env.CRON_SECRET ?? "" },
      signal: AbortSignal.timeout(180_000),
    });
    return { status: res.status, body: (await res.text()).slice(0, 300) };
  };
}

/** Claim a slot; false when another machine (or an earlier tick) already has it. */
async function claim(group: JobGroup, slot: Date, machine: string | null): Promise<string | null> {
  try {
    const row = await prisma.scheduledRun.create({ data: { group, slot, machine }, select: { id: true } });
    return row.id;
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return null; // already claimed
    throw error;
  }
}

/** Run every due, unclaimed slot. Returns what ran (for tests and logs). */
export async function runDueJobs(params: { now?: Date; call: JobCaller; machine?: string | null }): Promise<Array<{ group: JobGroup; ok: boolean; results: Record<string, number> }>> {
  const now = params.now ?? new Date();
  const ran: Array<{ group: JobGroup; ok: boolean; results: Record<string, number> }> = [];
  for (const { group, slot } of dueSlots(now)) {
    const id = await claim(group, slot, params.machine ?? null);
    if (!id) continue;
    const summary: Record<string, { status: number; body: string }> = {};
    for (const job of JOB_GROUPS[group]) {
      try {
        summary[job] = await params.call(job);
      } catch (error) {
        summary[job] = { status: 0, body: String((error as Error)?.message ?? error).slice(0, 300) };
      }
    }
    const ok = Object.values(summary).every((r) => r.status === 200);
    await prisma.scheduledRun.update({ where: { id }, data: { finishedAt: new Date(), ok, summary: summary as object } });
    const line = Object.entries(summary).map(([job, r]) => `${job}=${r.status}`).join(" ");
    console[ok ? "log" : "error"](`[scheduler] ${group} ${slot.toISOString()} ${ok ? "ok" : "FAILED"}: ${line}`);
    if (!ok) captureException(new Error(`Scheduled ${group} jobs failed: ${line}`));
    ran.push({ group, ok, results: Object.fromEntries(Object.entries(summary).map(([j, r]) => [j, r.status])) });
  }
  return ran;
}

const STARTED = Symbol.for("mannon.scheduler.started");

/** Start the minute timer once per process (no-op unless enabled). */
export function startScheduler(env: Record<string, string | undefined> = process.env): boolean {
  const g = globalThis as unknown as Record<symbol, boolean>;
  if (g[STARTED] || !SCHEDULER_ENABLED(env)) return false;
  g[STARTED] = true;
  const call = localJobCaller(env);
  const machine = env.FLY_MACHINE_ID ?? null;
  let busy = false;
  const tick = async () => {
    if (busy) return; // a slow run never overlaps the next tick
    busy = true;
    try {
      await runDueJobs({ call, machine });
    } catch (error) {
      captureException(error);
      console.error("[scheduler] tick failed", error);
    } finally {
      busy = false;
    }
  };
  // First tick after the server has had time to start listening.
  setTimeout(() => void tick(), 30_000).unref();
  setInterval(() => void tick(), 60_000).unref();
  console.log(`[scheduler] started on ${machine ?? "this machine"}`);
  return true;
}
