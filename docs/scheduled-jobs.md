# Scheduled jobs

Mannon has nine background jobs. Each is an HTTP route that does its work when it is
called with the shared secret. Since 2026-12-01 they are called by a **timer inside
the app** (`app/services/scheduler.server.ts`), on the app machine Fly always keeps
running (`min_machines_running = 1`). Before that, GitHub's scheduled workflow called
them, and GitHub's scheduler could skip hours (one gap on 2026-11-30 was about 11).

## The jobs

All routes are `POST https://manosh.fly.dev/internal/cron/<job>` with the header
`x-cron-secret: <CRON_SECRET>` (GET works too, for schedulers that can't POST).

| Job | How often | What it does | If it never runs | Feature flag |
|---|---|---|---|---|
| `quote-expiry` | Hourly | Marks open quotes past their expiry date as Expired, one `QUOTE_EXPIRED` event each | Overdue quotes stay "New" / "Countered" in the database, in Home's counts and in the buyer portal | none (core) |
| `followups` | Hourly | Schedules and sends quote follow-ups and expiry warnings; expires quotes on a follow-up policy | No follow-up or expiry-warning emails | `MANNON_FF_FOLLOWUPS` |
| `accounting` | Hourly (every 15 min is better) | Pushes pending invoices to QuickBooks / Xero with backoff; one failure digest | Accounting sync queue never drains | `MANNON_FF_ACCOUNTING_SYNC` |
| `erp` | Hourly (every 15 min is better) | Exports pending orders to the connected ERP with backoff; one failure digest | ERP exports never leave | `MANNON_FF_ERP_SYNC` |
| `reminders` | Daily | Flags overdue invoices (all plans); emails T-3 / due / +7 reminders (Growth and Scale) | Invoices never show as overdue; no payment reminders | `MANNON_FF_CREDIT` |
| `payment-reminders` | Daily | Flags overdue instalments and emails due / overdue reminders | No deposit or instalment reminders | `MANNON_FF_FLEX_PAY` |
| `tax-reminders` | Daily | Emails buyers whose exemption certificate expires within 30 days | Certificates lapse without notice | `MANNON_FF_TAX_VAT` |
| `analytics` | Daily | Builds yesterday's quote metrics (Growth and Scale); on Mondays sends the opt-in weekly digest | Quote analytics has no new data | `MANNON_FF_QUOTE_ANALYTICS` |
| `reorder-push` | Weekly | Sends opt-in reorder nudges to buyers | No reorder nudges | `MANNON_FF_BUYER_PWA` |

Most jobs are safe to retry or to call more often, because they record what they sent
or changed and a second run finds nothing to do (`quote-expiry`, `reminders`,
`payment-reminders`, `tax-reminders`, the sync queues, the daily metrics). Two are
not guarded, so keep them at the listed frequency: `analytics` sends the weekly digest
on **every** call made on a Monday, and `reorder-push` sends its nudges on every call.

Responses: `200` with a JSON summary when it ran, `200 {"skipped":"feature-off"}` when
its flag is off, `401` for a missing or wrong secret, `503` when the app has no
`CRON_SECRET`.

## How the in-app scheduler works

- On when `MANNON_SCHEDULER = "on"` (fly.toml `[env]`) **and** the app has
  `CRON_SECRET`. Locally and in tests it stays off.
- Every minute it checks which groups are due (`app/lib/schedule.ts`):

  | Group | When (UTC) | Jobs |
  |---|---|---|
  | Hourly | minute 7 of every hour | `quote-expiry`, `followups`, `accounting`, `erp` |
  | Daily | 06:17 | `reminders`, `payment-reminders`, `tax-reminders`, `analytics` |
  | Weekly | Monday 07:23 | `reorder-push` |

- Before running a group it inserts a `ScheduledRun` row for that slot. The row is
  unique per (group, slot), so when two app machines are up only one runs it.
- It calls `POST http://127.0.0.1:$PORT/internal/cron/<job>` on its own machine with
  the secret, so each job behaves exactly as when GitHub called it (flags, plan gates,
  idempotency).
- A slot missed during a restart or deploy still runs if it's recent: within 50
  minutes for hourly, 6 hours for daily and weekly. Older slots are skipped, never
  replayed, because `reorder-push` and Monday's digest send on every call.
- Each run is recorded in `ScheduledRun` (when, which machine, every job's HTTP status
  and the start of its reply) and logged as one line, for example
  `[scheduler] hourly 2026-12-01T05:07:00.000Z ok: quote-expiry=200 followups=200 accounting=200 erp=200`.
  A failed job is logged with `FAILED` and sent to Sentry.

**Checking it:** `fly logs -a manosh | grep scheduler`, or in the database:

```
SELECT "group", slot, ok, summary FROM "ScheduledRun" ORDER BY "startedAt" DESC LIMIT 10;
```

**Running a group by hand:** GitHub → Actions → "Scheduled jobs" → Run workflow
(needs the repository secret `CRON_SECRET`). It no longer runs on its own schedule.

To check a single job from a terminal:

```
curl -X POST https://manosh.fly.dev/internal/cron/quote-expiry -H "x-cron-secret: <value>"
```

**Turning it off:** set `MANNON_SCHEDULER = "off"` in fly.toml and deploy; then nothing
calls the jobs until you run them by hand or use another scheduler.

## Using a different scheduler

Anything that can send a POST with a header works: a Fly scheduled machine, a hosted
cron service, or a server crontab. Keep three rules: send the secret as the
`x-cron-secret` header and never in the URL, use HTTPS, and treat any status other
than 200 as a failure worth an alert.

## Adding a job

Follow `app/routes/internal.cron.quote-expiry.tsx`: check `CRON_SECRET` first (503 when
unset, 401 on mismatch), do the work through a service, return a JSON summary, and make
a second run a no-op. Then add the job to its group in `app/lib/schedule.ts` and the workflow, to this table, to the
QA list in `scripts/qa/suites/platform.mjs` (case C13) and a route test.
