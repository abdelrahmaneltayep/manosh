# /docs/compliance.md — Mannon compliance & trust

This is a **pass/fail gate for App Store review**. Reviewers exercise the GDPR webhooks and HMAC on
every submission. Implemented in S15; scopes declared from S3.

---

## Mandatory webhooks

All four are registered in `shopify.app.toml` and **HMAC-verified before any handler logic**. A bad
or missing signature → **401**, no side effects.

| Topic | Purpose | Handler behavior |
|---|---|---|
| `customers/data_request` | GDPR: buyer requests their data | Log the request; assemble the data we hold on that customer (Buyer + their Quotes/QuoteLines). Respond 200. |
| `customers/redact` | GDPR: erase a buyer's PII | Delete the matching `Buyer` and their `Quote`/`QuoteLine` PII for the shop. Respond 200. |
| `shop/redact` | GDPR: erase all shop data (48h after uninstall) | **Cascade-delete everything under the `Shop`**: Companies, Buyers, Quotes, QuoteLines, ReorderSources, Events, Session. Respond 200. |
| `app/uninstalled` | App removed | Clean up: delete `Session` and mark/clean shop-scoped data per retention rules below. Respond 200. |

### HMAC verification

- Verify `X-Shopify-Hmac-Sha256` against the raw request body using the app secret, **before**
  parsing/acting.
- Unsigned or mismatched → 401. Signed → proceed.
- Integration tests POST **both signed and unsigned** payloads to each webhook and assert the correct
  response. These tests are non-optional — reviewers run this path every submission.

### Redaction cascade (see `/docs/data-model.md`)

- `shop/redact`: `Shop` delete cascades via Prisma `onDelete: Cascade` to Company → Buyer / Quote /
  QuoteLine / ReorderSource, plus Events and Session. Verify nothing shop-scoped remains.
- `customers/redact`: locate `Buyer` by the customer email/id in the payload; delete the Buyer
  (cascades to their Quotes/QuoteLines). Other companies' data untouched.

---

## OAuth scopes — minimum, each with a reason

**Guardrail: request only what a slice actually uses.** Adding a scope requires adding a row here.
**Confirm exact scope names + whether each is still required against the current API via the Shopify
Dev MCP before declaring them in `shopify.app.toml`.**

`write_*` scopes grant read as well, so we never request the paired `read_*` alongside a `write_*`.

### Declared now (in `shopify.app.toml`, as of S3)

The stable core-path set, declared up front so the merchant OAuth consent screen doesn't change
under existing installs as the core slices land:

| Scope | Why we need it | Used by |
|---|---|---|
| `read_products` | Read the merchant catalog to build baskets, resolve SKUs, price lines. | S7, S10, S12, catalog cache |
| `read_orders` | List a company's past orders for reorder cards. | S9 |
| `write_draft_orders` | Create draft orders on quote-accept and reorder (also grants read for `draftOrderCalculate`); read a quote's draft-order and payment status and send Shopify's invoice (Phase 3). | S8, S9, S11 |
| `read_companies` | Read native B2B companies, locations, contacts for the draft order `purchasingEntity`. When a buyer isn't linked yet, `ensureBuyerCompanyLink` finds the customer by exact email (search term only; the email field is never read back) and reads their company contact profile and location role; the ids are stored on the buyer. Read-only. | S8, S9 |
| `write_payment_terms` | Read the store's payment terms templates to offer them at accept, and attach the chosen one (with its schedule) to the draft order. Shopify requires the write scope to set `paymentTerms` on a draft order ("The user must have access to set payment terms", live QA 2026-11-02); write implies read, so it replaces `read_payment_terms`. We never create or edit templates. | S11 |
| `read_inventory` | Read `ProductVariant.inventoryItem.unitCost` so the AI Quote Assistant computes real margins and enforces the floor. Cost is reference-only; we never write inventory. | F1 (AI Quote Assistant) |
| `write_customers` | On wholesale approval, tag the matching customer `b2b-approved` so the storefront can gate trade pricing. Best-effort tags-add only; grants read to look the customer up by email. | F6 (Wholesale Registration) |

### Deferred (added when their slice lands, name confirmed via Dev MCP)

_All planned core-path scopes are now declared._

Notes:
- **No `write_products`, no `write_orders`, no tax/discount scopes** — we never mutate the catalog
  and never compute money. `write_customers` is the one write outside draft orders, and it is
  limited to adding a `b2b-approved` tag on wholesale approval (see the row above).
- **F10 Accounting Sync adds no Shopify scope.** QuickBooks Online / Xero use their own external OAuth
  (scopes in `docs/accounting-sync.md`). Their access + refresh tokens are AES-256-GCM encrypted at rest
  (`app/lib/crypto.server.ts`, key `MANNON_ENCRYPTION_KEY`) and never logged (guardrail #7).
- If a slice needs a scope not listed here, add the row and the reason in the same commit.
- Keep the "declared now" table in sync with `shopify.app.toml`. S19's self-review verifies they
  match and that every declared scope is actually exercised.

---

## Data retention

- Active install: retain Shop-scoped data to power the app.
- `app/uninstalled`: delete Session immediately; retain other data only as long as needed for a
  possible reinstall grace period, then rely on `shop/redact` (fires ~48h later) for full erasure.
- **Event payloads carry no PII** (ids + numbers only), so the Event stream is safe to retain for
  analytics within the shop's lifetime and is erased on `shop/redact`.

## Zapier (Phase 5, off for now: runs only with `MANNON_FF_ZAPIER=true`)

- A store connects Zapier with an API key it makes in Mannon (Scale plan). Only the
  key's sha256 is stored (`ApiKey.keyHash`); the key is shown once. Keys are revoked by
  the merchant and deleted with the shop on `shop/redact`.
- Through a key, Zapier can only **read** the store's quote feed
  (`/api/zapier/triggers/*`): company name, buyer name and email, status, PO number,
  line count and Shopify's calculated total. It can't change anything in Mannon or
  Shopify. No Shopify scope is added.
- That data leaves Mannon only to the Zapier account the merchant connected, at the
  merchant's choice; the Zapier page says what it shares.

---

## Trust checklist (S19 gauntlet)

- [ ] All 4 webhooks respond correctly; signed pass, unsigned rejected (tests green).
- [ ] `shop/redact` leaves nothing shop-scoped behind (verified from a fresh install).
- [ ] `customers/redact` erases only the target buyer's PII.
- [ ] Declared scopes == used scopes == this table.
- [ ] Secrets hashed (magic-link tokens, API keys), no raw tokens stored.
- [ ] No PII in Event payloads or analytics events.
- [ ] Billing works fresh install → no plan → plan approved in Shopify → shown in the app, on every tier.

## Plan state follows Shopify (App Store 1.2.2)

Shopify App Pricing holds the subscription; the app only mirrors it.

- `syncShopPlan` (`app/services/billing.server.ts`) runs in the Home, Pricing plans and
  Settings loaders: it reads the active subscription and stores the tier on `Shop.plan`.
- No subscription (fresh install, reinstall, cancelled) is stored as `TRIAL` or
  `CANCELLED`. The app then grants **Free** capabilities and shows **no** plan as
  Current (`selectedPlanHandle` returns null). It never grants a paid tier or a trial
  on its own.
- Shopify returns the merchant with `plan_handle=<handle>`. Only `free` is honoured from
  that parameter (recorded as `FREE` when no subscription is reported); paid tiers come
  from the subscription alone.
- `app/uninstalled` clears the stored plan (`clearPlanOnUninstall`), so a reinstall
  starts at "no plan selected", the same as Shopify.
- QA: case M14 (`npm run qa:local`).

## Agency store linking (App Store 2.3.1)

Mannon never asks anyone to type a store domain. An organization adds a client
store with a **single-use invite code** (`createStoreInvite`): only its SHA-256
hash is stored (`OrgInvite.codeHash`), it expires after `ORG_INVITE_TTL_DAYS`
(7 days), and it can grant Manager or Viewer, never Owner. The client store's own
merchant redeems it inside their Mannon (Agency → Join an organization), so the
store that joins is always the signed-in one and is only linked with its owner's
consent. Each linked store keeps its own data and its own Growth subscription.

## Protected customer data (Partner Dashboard declaration)

What Mannon reads from Shopify's Admin API, so the declaration matches the code:

| Declared | Why | Where |
|---|---|---|
| Protected customer data (Level 1) | App functionality: find a buyer's company contact, read past orders for one-tap reorder, create B2B draft orders for accepted quotes | `buyer-link.server.ts`, `reorder.server.ts`, `draft-order.server.ts` |
| Email | App functionality: read a customer's email to address a quote; search customers by exact email to link a buyer to their company and to tag approved wholesale customers | `account-quotes.server.ts` (`defaultEmailAddress`), `buyer-link.server.ts`, `wholesale-shopify.server.ts` |

Not requested, because no Admin API query reads them: **name, phone, address**.
Buyer names in Mannon come from what buyers enter in Mannon's own forms.
Customer data is deleted on `customers/redact` and exported on
`customers/data_request` (`gdpr.server.ts`). Add a field here before any query
starts reading it.
