# Mannon — App Store submission kit

Every Partner Dashboard listing field, filled and ready to paste. Updated to the
current app: **Shopify App Pricing (managed pricing) with four plans**, the
**7-section tabbed nav**, the **dual-mode Claude suite** (draft-only), and the live URLs
on `manosh.fly.dev`.

Listing rules this copy follows (Shopify App Store requirements 4.x):

- Pricing appears **only** in the Pricing section. No prices in the introduction,
  details, features, card subtitle, web search copy, screenshots, or screencast.
- No outcome guarantees ("always correct", "higher accept rates") and no comparisons
  with other apps. Copy describes what Mannon does and who does what.
- The one recurring line, used verbatim across the listing, screenshots, and
  screencast: **Built on Shopify's native B2B — every price comes from Shopify.**

Character limits are the Partner Dashboard's; counts are given per field.

---

## App name

```
Mannon — B2B Quotes & Reorders
```

## App introduction  (≤ 100 characters · 100/100)

```
Quote, counter with Claude, and reorder in one tap. The B2B buying workflow your store is missing.
```

## App details  (≤ 500 characters · plain text, no formatting, no links)

```
Mannon gives your B2B buyers a real buying workflow, not just a cart.

Buyers request a quote, you counter, they approve, and it becomes a native Shopify draft order. Built on Shopify's native B2B, so every price, tax and total comes from Shopify.

Claude drafts counters, replies and order carts, and flags win rates and credit risk. You review and send; it never acts on its own.

Buyers get a passwordless portal where every past order is a one-tap reorder card. Try the live demo first.
```

## Features  (5 × ≤ 80 characters)

```
Quote requests & counters — accepting turns the quote into a Shopify draft order
Draft with Claude: it drafts counters, replies & carts, you send
Passwordless buyer portal — no account, no password to accept or reorder
Every past order becomes a one-tap reorder card in the buyer's portal
Native Shopify draft orders — Shopify handles prices, tax, totals & terms
```

## App card subtitle  (≤ 62 characters · 57/62)

```
B2B quotes and counters with Claude, plus one-tap reorder
```

## Web search content

**Title tag** (≤ 60 · 55/60)

```
Mannon — AI B2B Quotes, Net Terms & Reorder for Shopify
```

**Meta description** (≤ 160 · 159/160)

```
The B2B workflow your store is missing: quotes, Claude-drafted counters, net terms, one-tap reorder. Accepted quotes become Shopify draft orders. Try the demo.
```

## Categories, search terms, languages

- **Primary category:** Selling products → Wholesale and B2B
- **Secondary category:** Store management → Orders
- **Search terms** (no "Shopify" in this field):
  `b2b, wholesale, quotes, request a quote, reorder, net terms, price list, draft order, customer accounts`
- **Languages:** list only the languages the **admin UI** supports (English). The
  Arabic/RTL support is on the buyer portal and is described in the details, not
  declared as an admin language.
- **Install requirements:** "Merchant must have an online store" (the app ships a
  theme app extension). Note in the listing that Shopify's native B2B (companies +
  a B2B catalog) must be enabled.

---

## Listing update — 2026-12-01 (paste-ready)

What changed since the listing went live on 2026-11-23, and the fields to update. Same
rules as above: no prices outside Pricing, no outcome claims, no comparisons. Email and
Zapier are switched off, so nothing here mentions them.

New since launch: quote page laid out like a Shopify draft order (discount, shipping,
custom items, Recalculate, "Send quote"); storefront blocks in 6 languages; file
uploads on quote forms; Set up with Claude on Home; sales-rep discount limits with
owner approval; credit balances per currency; the demo store link.

**App introduction**: keep the live text (checked 2026-12-01; it is newer than the
earlier draft and still accurate):

```
Add a Request a Quote button, counter on one screen, and turn the accepted quote into a draft order.
```

**App details** (500/500):

```
Mannon gives your B2B buyers a buying workflow, not just a cart.

Buyers ask for a quote from your product pages, in their language. You price it on a page laid out like a Shopify draft order, they accept, and it becomes a native draft order on your terms. Every price, tax and total comes from Shopify.

Claude drafts counters and replies, and can set up the app from a plain request. You review and apply; it never acts on its own.

Buyers reorder past orders in one tap from a passwordless portal.
```

**Features** (5 × ≤ 80):

```
Add to Quote, Make an Offer and price gate blocks, in 6 storefront languages
Quote page laid out like a draft order: discount, shipping, custom items
Draft with Claude: counters, replies and setup, applied only when you say so
Passwordless buyer portal with one-tap reorder, net terms and invoices
Accepted quotes become native Shopify draft orders, priced by Shopify
```

**App card subtitle**: keep the live text. The earlier draft, for reference (57/62):

```
B2B quotes and counters with Claude, plus one-tap reorder
```

**Web search title tag** (52/60):

```
Mannon — B2B Quotes, Net Terms & Reorder for Shopify
```

**Web search meta description** (152/160):

```
Quotes from your product pages, Claude-drafted counters, net terms and one-tap reorder. Accepted quotes become Shopify draft orders. Try the demo store.
```

**Search terms** (Shopify allows 5; the earlier list had 9):

```
b2b, wholesale, request a quote, net terms, reorder
```

**Screenshots 1 and 2** show the old quote page ("Totals from Shopify", "Send
counter"). Reshoot them with the rules in "Screenshots" above:

| # | Screen and state | Headline (in the image) | Alt text |
|---|---|---|---|
| 1 | Quote page: product lines, a discount and shipping added, the **Payment** card after **Recalculate** ("Calculated by Shopify for what's on this page") | Price the quote. Shopify calculates the totals. | Quote page with discount, shipping and Shopify-calculated totals |
| 2 | Same quote after **✦ Draft all lines with Claude**: "Claude suggests …", the message, **Use this price** and the Drafted by Claude note | Claude suggests a counter. You decide what to send. | Claude's suggested counter price and buyer message on a quote |

Shots 3–6 still match the app.

Reshot on 2026-12-01 from the dev store's sample companies (Harbor Coffee Co.):
`docs/listing-shots/01-quote-shopify-totals.png` and `02-draft-with-claude.png`
(1600×900, plus `@2x`), cropped to Mannon's frame on `#F6F5FF`.
Shot 6 (mobile buyer portal) added the same day: `docs/listing-shots/06-mobile-reorder.png`
(`npm run listing:shots -- --only=6`), uploaded as the last desktop screenshot.

**Does saving trigger a review?** Changing the demo store URL on 2026-12-01 didn't.
Shopify may review listing text or screenshots it considers significant; the app stays
live while it does.

## Listing — live 2026-12-02

Read from the Partner Dashboard listing editor on 2026-12-02 (saved 2026-12-01; search terms swapped and GA4 Measurement ID G-Y7FH3FRN9H added 2026-12-02). This is what the App Store shows; the 2026-12-01 paste-ready block above is superseded by it.

**App name** (30/30)

> Mannon — B2B Quotes & Reorders

**App card subtitle** (60/62)

> Request a Quote, counter offers, net terms & one-tap reorder

**App introduction** (98/100)

> Add Request a Quote buttons, price B2B quotes on one screen, and turn each yes into a draft order.

**Feature 1** (79/80)

> Request a Quote, Add to Quote, Make an Offer and price-gate blocks, 6 languages

**Feature 2** (78/80)

> Price on one screen: discounts, shipping, custom items, Shopify-calculated tax

**Feature 3** (71/80)

> AI drafts counter offers and replies; nothing is sent until you approve

**Feature 4** (73/80) — changed 2026-12-02

> Quotes in Shopify customer accounts, one-tap reorder, net terms on Growth

**Feature 5** (69/80)

> Accepted quotes become native Shopify draft orders, priced by Shopify

**Title tag** (48/60)

> Mannon: B2B Request a Quote, Net Terms & Reorder

**Meta description** (143/160)

> Request a Quote buttons, counter offers on one screen, net terms and one-tap reorder for wholesale buyers. Accepted quotes become draft orders.

**App details** (491/500)

```text
Wholesale buyers want prices, not a contact form. Mannon turns their requests into orders without email threads.

- Request a Quote: buttons on product and cart pages, in your buyer's language.
- Counter offers: price on one screen; AI drafts the reply, you approve it.
- Draft orders: every accepted quote becomes a Shopify draft order with Shopify's own tax and totals.
- Reorder: buyers see quotes in their customer account and reorder in one tap.

Free plan included. Try the demo store.
```

**Search terms** (5/5): b2b · net terms · request a quote · b2b quote · hide price

**Pricing details › plan features** (40 characters each; read and edited 2026-12-02, Shopify showed "App listing saved" and no review notice):

- Free: Up to 10 quotes per month · Passwordless buyer portal · One-tap reorder of past orders · Priced on native Shopify draft orders · Quick order pad for buyers
- Starter: Everything in Free · Unlimited quotes & requests · Up to 5 company accounts · 3 custom price lists · Basic quote analytics · **Hide prices for guests or everyone** (added)
- Growth: Everything in Starter · **AI drafts your counters & carts** (reworded 2026-12-04) · Net terms & deposits · Make an Offer (manual rules) · 25 company accounts, unlimited lists · **Full analytics + AI insights** (reworded 2026-12-04) · **Hide prices by tag, product, collection** (added)
- Scale: Everything in Growth · Unlimited accounts & price lists · Automated offers & pay-what-you-want · Sales-rep portal · Accounting sync · White-label buyer portal · Deal-level analytics

Plan gates these lines follow: net terms and the AI counter on Growth and up (billing-v3.ts `netTerms`, `aiCounter`); price rules on Starter, targeting by tag, product or collection on Growth (plan-features.ts `priceRules`, `priceRuleTargeting`).

**Plan accuracy note (subtitle, title tag and meta description not edited):** net terms are a Growth and Scale feature (buyers choose payment terms at accept; PO numbers work on every plan). Feature 4 now says net terms are on Growth (edited 2026-12-02). These live lines still name net terms without a plan: the subtitle, the title tag and the meta description (left as they are on purpose). App details and Features 1–3 don't mention net terms. Feature 3 and the details' "Counter offers" line describe the AI draft, which is also Growth and up.

## Pricing details  (Shopify App Pricing — plans are configured in the Partner Dashboard)

Mannon uses **managed pricing**: the four plans below are created under App Pricing in
the Partner Dashboard with the **lowercase handles** `free`, `starter`, `growth`,
`scale`. The app never creates charges; the in-app **Pricing plans** page sends the
merchant to Shopify's hosted plan-selection page and they return to the embedded app
with the plan active. Set `SHOPIFY_APP_HANDLE` on the server if the app handle is
not `mannon`.

| Plan | Price / mo | Trial | Highlights |
|---|---|---|---|
| **Free** | **$0** | — | Up to 10 quotes/mo · 1 company account · passwordless portal · one-tap reorder · quick order pad |
| **Starter** | **$9** | 14 days | Everything in Free · unlimited quotes & requests · up to 5 company accounts · 3 custom price lists · basic quote analytics |
| **Growth** | **$29** | 14 days | Everything in Starter · ✦ Draft with Claude (counters & carts) · net terms & deposits · Make an Offer · 25 company accounts · unlimited price lists · full analytics + Claude insights |
| **Scale** | **$69** | 14 days | Everything in Growth · unlimited accounts & price lists · automated offers · sales-rep portal · accounting sync · white-label buyer portal · deal-level analytics |

Paste-ready plan descriptions:

**Free — $0/mo** (handle `free`)
- Up to 10 quotes per month
- Passwordless buyer portal
- One-tap reorder of past orders
- Priced on native Shopify draft orders
- Quick order pad for buyers

**Starter — $9/mo · 14-day trial** (handle `starter`)
- Everything in Free
- Unlimited quotes & requests
- Up to 5 company accounts
- 3 custom price lists
- Basic quote analytics

**Growth — $29/mo · 14-day trial** (handle `growth`)
- Everything in Starter
- AI drafts your counters & carts
- Net terms & deposits
- Make an Offer (manual rules)
- 25 company accounts, unlimited lists
- Full analytics + AI insights

**Scale — $69/mo · 14-day trial** (handle `scale`)
- Everything in Growth
- Unlimited accounts & price lists
- Automated offers & pay-what-you-want
- Sales-rep portal
- Accounting sync
- White-label buyer portal
- Deal-level analytics

Notes for the Pricing section only: flat monthly fee, no per-order fees. Annual
billing, if offered, is 2 months free ($90 / $290 / $690). All Claude features are
Growth and above; Free and Starter must not advertise AI.

---

## Resources / URLs

| Field | Value |
|---|---|
| App URL | `https://manosh.fly.dev` |
| Welcome / landing link | `https://manosh.fly.dev/app` |
| Privacy policy | `https://manosh.fly.dev/privacy` |
| Support / contact email | *(fill in — must be a monitored address)* |
| Demo store URL | *(fill in your dev/demo store)* |
| Screencast link (listing "App demo video" field) | *(paste the unlisted YouTube URL here after uploading `mannon-walkthrough.mp4` — see "Uploading the screencast" below)* |
| Public demo | The landing page `https://manosh.fly.dev` has a **Try before you install** strip with both entries; `/demo` is the hub. Live buyer demo at `/demo/buyer` (needs `MANNON_DEMO_SHOP` set on Fly); guided merchant tour at `/demo/tour` (sample screens, always on) |

---

## Screenshots  (6 × 1600×900, 16:9 · capture at 2× and export 1600×900)

Rules this list follows (fetched from shopify.dev on 2026-11-05: App Store
requirements 4.3.4, 4.4.3–4.4.5 and the listing best practices):

- **Only Mannon's own UI.** No browser window, no desktop, no Shopify admin chrome
  (its top bar and sidebar carry Shopify's trademarks): crop to the app's frame.
  Shopify's own pages (Orders → Drafts, the plan page) and Mannon's marketing site
  are left out.
- **3–6 desktop screenshots, each a different feature or state**, plus one of the
  mobile buyer portal (Mannon's portal is mobile-friendly).
- **No pricing, no stats, no outcome or speed claims, no reviews**, in the image or
  its headline. The words "Shopify" and "B2B" only describe compatibility.
- **No real personal data.** Use the dev store's sample company and contact
  (Snowdevil, `karine.ruby@example.com`) or the public demo buyer; never a real
  inbox, phone or address.
- **Alt text on every image**, paste-ready below.

Capture: Chrome at 1600×900 with device scale 2 (3200×1800), crop to the app frame,
place it on a solid `#F6F5FF` background with the headline above in Inter Semibold,
`#1C1D2B`. Export 1600×900 PNG. The headline is the only text added.

| # | Screen and state | How to get it | Headline (in the image) | Alt text (≤ 64 characters) |
|---|---|---|---|---|
| 1 | **Quote page** (`/app/quotes/:id`) with editable line prices and the **Totals from Shopify** card (subtotal, tax, total, "Calculated by Shopify") after **Recalculate with these prices** | Dev store: storefront request as `karine.ruby@example.com` → Requests → Convert to quote → lower one unit price → Recalculate | Counter each line. Shopify prices the quote. | Quote page with editable prices and Shopify-calculated totals |
| 2 | **✦ Draft with Claude** on the same quote: the suggested price, the reason and the message, with **Use this price** and **Send counter** visible | Same quote → ✦ Draft all lines with Claude (Growth) | AI suggests a counter. You decide what to send. (headline replaced 2026-12-04) | AI-suggested counter price and buyer message on a quote (alt text reworded 2026-12-04) |
| 3 | **Buyer portal accept**: Countered quote, Payment terms **Net 30**, and the "Accept this quote?" confirm panel with **Confirm & create order** | Buyers → Generate link → open in a private window → open the quote → Net 30 → Accept & create order | Buyers accept with a secure link. No password. | Buyer accepting a countered quote on Net 30 payment terms |
| 4 | **Storefront product page** with the Mannon blocks: Request a Quote, Add to Quote and Make an Offer, with the Request a Quote form open | Dev store product **Harbor Blend Espresso, 1 kg** (`/products/harbor-blend-espresso-1-kg`, our own photo). Not Shopify's sample snowboards: their artwork carries Shopify and Hydrogen marks (4.4.3). `npm run listing:shots -- --only=4` | Quotes and offers from your product pages. | Product page with Request a Quote and Make an Offer buttons |
| 5 | **Order pad**: a pasted PO under "Paste a PO or email", **Read my order** results with matched lines, and **Request quote for these items** | Buyer portal → Open the order pad → paste e.g. "Please send 20x [SKU], 5x [SKU]" → Read my order | Paste a PO. Claude matches it to your catalog. | Order pad matching a pasted purchase order to catalog items |
| 6 | **Mobile buyer portal** (390 px wide): Your quotes and the **Reorder a past order** card, shown on the solid background with no device frame | Public demo: `https://manosh.fly.dev/demo` → Open the buyer demo, at phone width | Reorder a past order in one tap. | Mobile buyer portal with quotes and a one-tap reorder card |

**Upload order:** 1, 2, 3, 4, 5, 6. The core loop comes first (merchant counters,
buyer accepts), then where requests come from (4), then the buyer-side tools (5, 6).

**Left out on purpose** (from the earlier 9-shot plan): the marketing hero and
"Try the demo" strip (not app UI), Shopify's Orders → Drafts page (Shopify admin
chrome and trademarks), the separate quote inbox and branded-quote frames (too close
to shot 1), and anything showing plan prices.

**Feature media:** use the screencast below. If a still image is used instead, make
it 1600×900 on a solid background with one focal point (the quote page from shot 1),
alt text, no Shopify logo, and not repeating the app card subtitle.

**App icon:** the Mannon logomark (indigo "M" with the lime dot) on `#4F46E5`, square
with padding, 1200×1200 PNG. No words, no screenshot, no Shopify trademark. Shopify
asks icons to avoid text; the single-letter mark is the logo, not a word, but if a
reviewer flags it, use the mark without the letter's counter detail.

### Review screencast (requirement 4.5.3)

The clip-by-clip recording plan is in [`docs/screencast-recording.md`](docs/screencast-recording.md):
12 silent clips that follow the testing instructions step for step, edited into one
1920×1080 MP4 with English captions and an `.srt`.

### Uploading the screencast

Shopify's listing takes the demo video as a **YouTube or Vimeo link**, not a file. Upload
`mannon-walkthrough.mp4` at studio.youtube.com with visibility **Unlisted**, then paste the
URL into the "App demo video" field and into the Resources table above. Paste-ready:

**YouTube title**
```
Mannon for Shopify — B2B quotes, Draft with Claude, one-tap reorder (4-minute walkthrough)
```

**YouTube description**
```
Mannon is a B2B wholesale quoting and reorder app for Shopify. Buyers request a quote, you counter (with ✦ Draft with Claude — you review and send), they accept from a passwordless portal, and it becomes a real Shopify draft order. Built on Shopify's native B2B — every price comes from Shopify.

Try the demo, no install, no sign-up: https://manosh.fly.dev/demo — accept a countered quote, or reorder a real past order in one tap.

0:00 Landing
0:16 Embedded in Shopify Admin
0:30 Dashboard
0:47 Quote inbox
1:00 New quote, priced by Shopify
1:19 ✦ Draft with Claude
1:40 Send with net terms
1:50 Buyer portal and accept
2:09 A real Shopify draft order
2:24 One-tap reorder
2:39 AI Order Pad
2:56 Claude insights
3:13 Beyond the core loop
3:31 Try the demo
3:44 A real draft order from the demo
3:52 Close
```

Settings: Unlisted · not made for kids · comments off · no end-screen promos. Keep the
video in the same Google account you use for the Partner Dashboard so the link stays yours.

**Screencast:** `mannon-walkthrough.mp4` (1920×1080, 4:00, cut to the script's timing
table; ends on the demo hub, the live buyer demo with its Countered quote and a reorder card
from a real order, and the resulting Shopify draft order). Same wording as the
screenshots: no pricing, reorder cards read "order number · date · total" exactly as the
portal renders them and reorder is "re-priced live by Shopify", and the feature tour
closes on the native-B2B line, the demo, and the resulting draft order. Script in
`mannon-screencast-script.md` (16 scenes, 4:00).

---

## Testing instructions for the reviewer  (≤ 2800 characters · 2794/2800)

Matches the flow verified live on 2026-11-05 by `npm run qa:all` (cases M2–M7,
B1–B4, D1–D5, M10); steps 1–2 (no plan until one is chosen) is case M14, added 2026-11-22. Nothing is seeded on install, so step 0 asks the reviewer to
create one B2B company contact; the public demo needs no setup.

```
Quick look with no setup: open https://manosh.fly.dev/demo and click "Open the buyer demo" (steps 10-11). The full flow on your test store takes about 10 minutes.

BEFORE YOU START (test store)
Customers > Companies: add a company with one location and one contact, using an email you can read. Mannon reads companies, locations and contacts from Shopify; it never asks for a store domain.

STEPS
1. Install and open Mannon. Every left-nav page loads. No plan is selected yet: Pricing plans marks none as Current, matching Shopify's Billing card.
2. Pricing plans: click "Choose Growth". Shopify's plan page opens; approve it. You return to Mannon and Growth is Current. Go back without approving and nothing changes.
3. Quotes > Requests > "Storefront button" (open on a new store, else click Edit): click "Add to theme" for Request a Quote. The theme editor opens with the block placed; click Save.
4. On the storefront, open a product, click "Request a Quote" and send it with the contact's email. It appears under Quotes > Requests.
5. Click "Convert to quote". The quote shows "Totals from Shopify" (subtotal, tax and total priced by Shopify). Change a unit price and click "Recalculate with these prices".
6. Optional: "✦ Draft all lines with Claude" shows a suggestion; "Use this price" only pre-fills. Click "Send counter".
7. Buyers: click "Generate link" for that buyer. Open the link in a private window and click Continue. There is no password.
8. Open the Countered quote, choose Payment terms "Net 30", click "Accept & create order", then "Confirm & create order". Nothing is written before the confirm. Orders > Drafts shows the draft for the company, with Net 30 and Shopify's totals.
9. In the portal, open the order pad, paste a PO under "Paste a PO or email" and click "Read my order". Claude's matches appear; nothing is ordered until you click "Request quote for these items".
10. Public demo: https://manosh.fly.dev/demo > "Open the buyer demo". You are a sample buyer with a Countered quote; accept it as in step 8.
11. On the demo portal home, click Reorder, then "Send reorder". It becomes a draft order, or waits for the merchant when it's over the auto-approve tolerance.

NOTES
- Until a plan is chosen the app works within the Free limits. ✦ Claude and Net terms are on Growth and Scale, so do step 2 first.
- Claude never acts on its own: every output lands on a confirm screen, and every product id it returns is checked against the live catalog.
- Pricing: Shopify App Pricing. Free $0, Starter $9, Growth $29, Scale $69 per month; 14-day trial on paid plans; no per-order fees.
- GDPR and app/uninstalled webhooks are HMAC-verified; bad signatures get 401.
- The public demo allows 5 starts per hour per network.
- Privacy policy: https://manosh.fly.dev/privacy
```

---

## Reviewer reply — 1.2.2, ref 126730 (2026-11-18: "Starter shown as current on a fresh install")

Paste into **Ask a question / Proof of resolution** notes, with a screencast link as the
proof (recording steps below).

> **1.2.2 (fresh install showed Starter as the current plan while Shopify showed "No
> plan selected"):** Fixed. Mannon used to treat "installed, no plan chosen" as
> Starter-level access and labelled it Current. It now reads the plan only from the
> shop's Shopify subscription:
> - Fresh install or reinstall, no plan chosen: Pricing plans shows "You haven't
>   chosen a plan yet", no plan is marked Current, and all four plans (Free included)
>   have a Choose button that opens Shopify's plan page. Settings shows "No plan
>   selected". Until a plan is chosen the app works within the Free plan's limits.
> - After approving a plan on Shopify's page you return to Mannon, and that plan is
>   marked Current on Home, Pricing plans and Settings, matching Shopify's Billing card.
> - Going back without approving changes nothing. Uninstalling clears the plan, so a
>   reinstall asks for a plan again.

**Proof screencast (about 1 minute, on a store where Mannon is freshly installed):**
1. Shopify Settings → Apps → Mannon: the Billing card says "No plan selected".
2. Open Mannon → Pricing plans: the "You haven't chosen a plan yet" banner, no Current badge.
3. Click Choose Growth → Shopify's plan page → approve.
4. Back in Mannon: Pricing plans marks Growth Current; Shopify's Billing card says Growth.

---

## Reviewer reply — 2.1.1, ref 126730 (2026-11-18: "Leave a review leads to a blank page")

> **2.1.1 ("Leave a review" led to a blank page):** Fixed. The banner's button linked to
> the App Store listing, and inside the embedded admin that link loaded in the app's own
> frame, which apps.shopify.com refuses, so the app went blank until a reload. The banner
> and the link are removed. Mannon now uses the App Bridge Reviews API: once a merchant
> has turned a quote into an order, it asks Shopify to show its native review modal over
> the app. There is no button and nothing navigates; if Shopify declines the request,
> nothing is shown. No other page in the app links to another site inside the app frame
> (links that leave the app open in a new tab or at the top level).

**Proof screencast (about 30 seconds, on the store that has an order created through Mannon):**
1. Open Mannon → Home. There is no "Enjoying Mannon?" banner and no "Leave a review" button.
   On a development store Shopify's own review modal may open over the app; close it.
2. Click Quotes, Quote forms, Pricing & catalog, Buyers, Settings: every page loads.
3. Back to Home: the page loads normally, with no blank frame.

---

## Reviewer resubmission note  (reply to the 5.1.2 + 1.2.2 suspension, ref 126730)

> **5.1.2 (theme app extension didn't show on the online store):** Fixed. Every
> Mannon app block (Request a Quote, Add to Quote, Convert Cart to Quote, Make an
> Offer, Price / ATC gate) now renders the moment it is added, in the theme editor
> and on the live store, on every plan. Previously the buttons started hidden and
> waited for a config call that was gated by plan and by a default-off toggle, so a
> fresh install showed nothing. The toggle now defaults to on, plan never hides a
> storefront block, and the editor shows a note explaining each block.
> Test: Online Store → Customize → product page → Add block → "Add to Quote" (or any
> Mannon block) → Save. The button is visible in the editor and on the product page;
> submitting creates an entry under Quotes > Requests (or Quotes > Offers).
> **1.2.2 (plan selection opened "There's no page at this address"):** Fixed. The
> link to Shopify's plan page used a guessed app handle; the app now reads its own
> handle from the Admin API (`currentAppInstallation.app.handle`) and builds the
> managed-pricing URL from it. Test: Pricing plans → Choose Growth opens Shopify's
> plan page for this app; approve or decline, and you return to the app with the
> plan reflected. Uninstall and reinstall: the plan page is offered again.
> Test store: [dev store]. Every step in the testing instructions was re-verified live
> on the deployed build on 2026-11-02 (admin, storefront, buyer portal and the public
> demo), with screenshots in docs/qa, alongside the end-to-end suite (tests/*.e2e.ts)
> against the served app.

---

## Network access request  (customer account UI extension `customer-account-quotes`)

Paste as the reason when requesting network access for checkout and customer
account UI extensions. Accurate to `extensions/customer-account-quotes/src/QuotesBlock.tsx`
and `app/routes/api.account.quotes.tsx`; update it if either changes.

```
Mannon's customer account block ("Your quotes", target customer-account.order-index.block.render) shows a signed-in B2B buyer the wholesale quotes they have with the merchant: status, item count, estimated total and date, with a link to accept or reorder in Mannon's buyer portal. Quotes live in Mannon's database, not in Shopify, so the block must fetch them from Mannon's server.

The block makes one read-only GET request to https://manosh.fly.dev/api/account/quotes. It sends nothing but Shopify's customer account session token in the Authorization header. The server verifies the token and takes the customer's identity only from its subject, so no email or id from the browser is trusted and a buyer can only see their own quotes. The response contains no payment data and nothing is written; any action happens on Mannon's portal after the buyer clicks through. No third-party services are called from the extension.
```

Short version, if the form asks for one:

```
Shows a signed-in B2B buyer their wholesale quotes, which are stored on Mannon's server, by making one read-only request to https://manosh.fly.dev/api/account/quotes authenticated with Shopify's customer account session token. The server identifies the buyer only from the verified token; nothing is written and no third parties are called.
```

---

## Pre-submission checklist (dashboard side)

- [ ] Protected customer data access: Level 1 + **Email** only (deselect Name; no
      query reads names, phone or address — see docs/compliance.md). Was saved
      2026-11-01 with email + name;
      Data protection details answered (see docs/data-protection.md) —
      required before resubmitting. Until Shopify records it, every draft order
      (buyer accept, reorder, merchant convert, offer convert) fails with
      `ACCESS_DENIED … CalculatedDraftOrder`, and the orders list reads as empty, so
      the demo shows no reorder card. Partner Dashboard → Apps → Mannon → API access →
      Protected customer data access:
      1. Select **Protected customer data** itself (the Level 1 box), with a reason
         such as "Creating B2B draft orders and reading past orders for reorder".
      2. Then select **Email** (Level 2) with a reason. Leave Name, Phone and Address unselected.
      3. Complete **Data protection details** (the questionnaire) and save — a
         dev-store app gets access only after this step, and only once a
         distribution method is chosen for the app.
      4. Re-open the app in the dev store admin once, then run demo steps 12–14
         again. The accept should reach Ordered and the reorder card should appear.
- [x] App Pricing plans created in the Partner Dashboard with handles `free` /
      `starter` / `growth` / `scale` and the prices above, and **Shopify App Pricing
      enabled** (2026-11-02). Shopify's plan page on the dev store lists the four
      plans at $0 / $9 / $29 / $69; the app reads the active plan as Growth. The app now reads its own handle from the Admin API,
      so `SHOPIFY_APP_HANDLE` is only a fallback; still, open
      `https://admin.shopify.com/store/<dev-store>/charges/<app handle>/pricing_plans`
      once by hand and confirm the four plans render (review 1.2.2).
- [x] Scope change released: `write_payment_terms` replaced `read_payment_terms`
      (needed to attach Net terms to a draft order). Released as app version
      mannon-12, approved on the dev store, and reviewer steps 5–6 re-verified with
      Net 30 on 2026-11-02 (draft #D21 carries the terms).
- [ ] Theme app extension re-verified after `npm run deploy`: in the theme editor add
      each Mannon block to a product page and the cart page, save, then open the live
      store — every button is visible before touching any Mannon setting (review 5.1.2).
- [x] Release the extension update: `npm run deploy` released the app version carrying
      the customer-account extension on API 2026-07 (Preact + Polaris web components)
      and the theme extension on 2026-07. Verified 2026-09-19: the "Your quotes" block
      renders on the dev store's new customer account.
- [ ] Network access approved for the `customer-account-quotes` extension (works on
      the dev store without it; production stores need the approval). Request it
      under Partner Dashboard → Mannon → API access, with the reason in
      "Network access request" below.
- [ ] Support email filled in and monitored; privacy URL returns a page after deploy.
- [ ] Cross-store discovery directory off for the review: `MANNON_FF_DISCOVERY` unset
      on Fly, `/discover` returns 404 (QA case C16; requirement 1.1.6).
- [ ] Six screenshots captured per the shot list above (1600×900, app UI only, alt
      text pasted, no pricing or PII); icon uploaded at 1200×1200.
- [ ] Languages = admin UI languages only; "Merchant must have online store" selected.
- [ ] Dev-store click-through of steps 1–14 on the deployed build.
