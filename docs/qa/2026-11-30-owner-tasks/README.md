# Owner tasks, 2026-11-30

Run in the owner's signed-in Chrome. Nothing was saved or deleted in any dashboard.

| # | Task | Status | Evidence |
|---|---|---|---|
| 1 | Delete `claude/mannon-qa-fixes` | Done (owner approved) | Not the default branch (default is `claude/mannon-feature-slices-w3epbf`). `git log origin/claude/mannon-slices-11-12..origin/claude/mannon-qa-fixes` shows only `1dbe71e`, whose F4–F8 fixes are covered by `084e0fd` (its test catalog was adopted). |
| 2 | Demo store URL on the listing | Blocked (sign-in) | The listing is Published and Fully visible. Its Edit button opens a Shopify "Choose an account … to continue to Shopify App Store" page, so it stopped there. |
| 3 | Built for Shopify card | Done (read only) | See below. |
| 4 | Free plan test on a clean store | Needs the owner | The organization has only one store, `mannon-9iu9ewku`, in both the Dev Dashboard and Organization settings. |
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

## Free plan test (task 4)

Not run: there's no second development store. No screenshots.
