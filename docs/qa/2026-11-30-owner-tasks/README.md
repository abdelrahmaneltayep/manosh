# Owner tasks, 2026-11-30

Run in the owner's signed-in Chrome. Nothing was saved or deleted in any dashboard.

| # | Task | Status | Evidence |
|---|---|---|---|
| 1 | Delete `claude/mannon-qa-fixes` | Done (owner approved) | Not the default branch (default is `claude/mannon-feature-slices-w3epbf`). `git log origin/claude/mannon-slices-11-12..origin/claude/mannon-qa-fixes` shows only `1dbe71e`, whose F4–F8 fixes are covered by `084e0fd` (its test catalog was adopted). |
| 2 | Demo store URL on the listing | **Done** (owner approved, Dec 1) | English listing › Demo store URL changed from `https://manosh.fly.dev` (not a Shopify store) to `https://mannon-9iu9ewku.myshopify.com/products/harbor-blend-espresso-1-kg`, then saved. After a reload, the value is kept and the listing still shows **Live**; the page said nothing about review. The demo section has no instruction field: the guidance is in the store's announcement bar. "Instruction notes" (reviewers' testing steps) was left unchanged. |
| 3 | Built for Shopify card | Done (read only) | See below. |
| 4 | Free plan test on a clean store | **Done (PASS)**, Dec 1 | On a new dev store `mannon-free-test` (Basic, free for dev stores), created at the owner's request. Results are in "Free plan test" below. |
| 5 | Payouts and tax | Needs the owner | Payouts shows "Add business details" (not done), then "Add payout method", which is locked until business details are added. No business entity exists. There's no separate tax page; Settings has Organization, Users, Partner program, Payouts and Billing. |

## Built for Shopify (task 3)

Sources:
- Partner Dashboard › Apps › Mannon › Distribution › "Become a Built for Shopify app", checked daily around 17:00 UTC over the last 28 days.
- Dev Dashboard › Mannon › Overview › Admin performance, last 28 days. Shopify gives Core Web Vitals at p75; the Dev Dashboard doesn't label the figure.

| Measure | Value | Target | Result |
|---|---|---|---|
| LCP | 1107 ms | under 2.5 s | Pass (green tick on the card) |
| CLS | 0.01 | under 0.1 | Pass (green tick on the card) |
| INP | 40 ms | under 200 ms | Not counted yet: the card says "Not enough data" |
| Admin page loads, 28 days | 237 (LCP), 238 (CLS), 102 (INP) | 100+ | Over 100. Most are the owner's and QA's own visits to the dev store. |
| Net installs from active shops on paid plans | 0 (Partners overview: "0 cumulative net installs", last 30 days) | 50 | Not met |
| Reviews | 0 ("Latest merchant feedback: -") | 5 | Not met |
| Rating 4+ stars | none yet | 4+ | Not met |

Other items on the card:
- "Meets benchmarks for 2025 Core Web Vitals" stays open until INP has data.
- "Is embedded in the Shopify admin" shows "Enable app embedding" done; session token authentication and "latest App Bridge on every page" are not ticked yet.
- "Uses theme extensions" is ticked.
- "Well integrated", "design guidelines" and "Doesn't use Asset API" are manual review items.
- Shopify hasn't assigned a category.

Screenshots: `1-bfs-technical-criteria.jpg`, `2-bfs-merchant-utility.jpg`, `3-admin-performance-lcp-inp-28d.jpg`, `4-admin-performance-cls-28d.jpg`.

## Free plan test (task 4), 2026-12-01

The owner asked Claude to create the store and run the test.

| Step | Result | Screenshot |
|---|---|---|
| Create dev store "Mannon Free Test" (`mannon-free-test.myshopify.com`, Basic dev plan, no test data) | Done | n/a |
| Install Mannon from Dev Dashboard › Test app | Installed; Home opens with the setup guide ("Choose a plan" not done) | `5-free-1-install.jpg` |
| Settings › Plan before choosing | "Free plan · 0 of 10 quotes this month", the "You haven't chosen a plan yet" banner, no plan marked Current | `5-free-2-plan-before.jpg` |
| Choose Free › Shopify's plan page › Select › Approve ("This plan is free. You will not be billed.") | Shopify returned to Mannon Home (`?plan_handle=free`) | `5-free-3-…`, `5-free-4-…` |
| Home after | **PASS**: no choose-a-plan banner, and the setup guide ticks "Choose a plan" (2 of 4) | `5-free-5-home-after.jpg` |
| Settings › Plan after | **PASS**: Free marked **Current**, the banner is gone, and "Free plan · 0 of 10 quotes this month" shows the Free quote limit | `5-free-6-plan-current.jpg` |
| Shopify Settings › Apps › Mannon › Billing card | **PASS**: "$0/month · Free" matches the app | `5-free-7-shopify-billing-card.jpg` |
| Uninstall Mannon from the test store (reason: Testing multiple apps) | Done: "You've successfully uninstalled Mannon" | `5-free-8-uninstalled.jpg` |

The test store was then deleted at the owner's request (Dec 1). Shopify said "This dev store has been deleted", and the Dev Dashboard now lists only `mannon-9iu9ewku`. The account email in the settings sidebar is blacked out in screenshots 7 and 8.
