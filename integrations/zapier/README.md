# Mannon in Zapier

Mannon's app for Zapier: three read-only polling triggers, so a store can start a
Zap when a quote comes in, is sent, or is ordered. Built with the Zapier Platform
CLI (`zapier-platform-core` 19.3.0). Mannon's side is **off for now** (owner decision, 30 Nov 2026): it runs only with
`MANNON_FF_ZAPIER=true`. The Zapier app is **not published yet**: the owner pushes it
from a Zapier developer account (steps below). Nothing here runs inside the Shopify app.

| Trigger | Starts when | Mannon event |
|---|---|---|
| New Quote | a buyer asks for a quote (storefront, portal or rep) | `QUOTE_SUBMITTED` |
| Quote Sent | the merchant sends a priced quote | `QUOTE_COUNTERED` |
| Quote Ordered | the buyer accepts and Shopify creates the draft order | `DRAFT_ORDER_CREATED` |

How it works: every few minutes Zapier calls
`GET /api/zapier/triggers/<trigger>` with the store's key in `X-Api-Key`, and Mannon
returns the newest 50 items, each with a unique `id` (the event id). Zapier starts one
Zap per id it hasn't seen. Totals are Shopify's (`draftOrderCalculate` snapshot), or
empty when the quote isn't priced yet. The connection test is `GET /api/zapier/me`.

Keys: the merchant makes one in Mannon (Settings › Integrations › Zapier, Scale
plan). Mannon stores only its sha256 and shows it once. Revoking a key stops its Zaps
at their next poll; a store that drops below Scale gets 403 until it's back.

## Check it locally (no Zapier account)

```
cd integrations/zapier
npm install
npm run validate
MANNON_BASE_URL=http://127.0.0.1:3100 MANNON_API_KEY=mnn_... npm run try
```

`validate` compiles the app the way `zapier push` does and checks it against
Zapier's schema. `try` runs the connection test and each trigger through Zapier's own
test harness against a running Mannon.

## Publish (owner)

1. `npm install -g zapier-platform-cli`, then `zapier login` with the Mannon account.
2. In this folder: `zapier register "Mannon"` (once), then `zapier push`.
3. In Zapier's developer platform, invite testers (or start the public listing
   review) and copy the invite link.
4. Set `MANNON_FF_ZAPIER = "true"` in `fly.toml` and the link on Fly so Mannon's
   Zapier page shows an "Open Mannon in Zapier" button: `MANNON_ZAPIER_INVITE_URL`
   (not a secret). Deploy.

`MANNON_BASE_URL` defaults to `https://manosh.fly.dev`; set it as a Zapier
environment variable (`zapier env:set`) if the app moves.
