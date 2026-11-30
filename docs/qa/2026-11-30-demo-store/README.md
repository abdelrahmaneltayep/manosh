# Demo store setup, 2026-11-30 (stopped at step 3)

Brief: set up the dev store `mannon-9iu9ewku` as Mannon's App Store demo store, following `docs/listing-trust.md` §7.3.

## Where it stands

| Step | Status | Notes |
|---|---|---|
| Pre-check | Done | `MANNON_DEMO_SHOP` = `mannon-9iu9ewku.myshopify.com`, set on Fly by the owner on Nov 30 (v81). `/demo/buyer` works (`qa:all` D 4/4). |
| 0 Backup | Done | Live theme `test-data` duplicated and named **"Backup before demo setup"** (`0-backup-theme.jpg`). |
| 1 Demo product | Done | Harbor Blend Espresso, 1 kg: `/products/harbor-blend-espresso-1-kg` |
| 2 Theme blocks | Done, nothing to change | The product template already has Request a Quote, Make an Offer, Add to Quote and Price / ATC gate. The cart Subtotal section already has Convert Cart to Quote. Labels are left at their defaults. Nothing was saved in the theme editor. |
| 3 Wholesale collection and hidden-price rule | **Stopped** | Needs the Growth plan; the store has no plan (Free limits). |
| 4–9 | Not started | |

## Update (same day)

- **Plan:** the owner asked Claude to choose the plan. Growth was approved on Shopify's own page, which said "Free to test: You will not be billed for this test charge" ($0 every 30 days). Mannon's Home now ticks "Choose a plan".
- **Storefront password:** it can't be turned off. This is a development store, and Shopify greys out Private mode with "Your online store is in development. To let visitors access your store, give them the password." So the demo store stays behind the store password, which the owner gives to reviewers and visitors.

## What the owner needed to do (original list)

1. **Plan:** Mannon › Settings › Plan › Choose Growth (or Scale), then approve the test charge on Shopify's page. That unlocks price rules (step 3) and Make an Offer, whose block says "on the Growth plan and up".
2. **Storefront password:** Online Store › Preferences › Password protection: turn it off. Visitors and the App Store reviewer can't open a password-protected store, and step 8's visitor test needs it off.
3. **Languages:** only English is published. French and Arabic aren't, so step 7 is your call.

Then say "continue the demo store setup", and the run picks up at step 3.

## Changed so far

- Theme: one new draft theme, "Backup before demo setup". The live theme is unchanged.
- No menus, pages, collections, rules or settings were changed.
