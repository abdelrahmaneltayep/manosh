# Demo store setup, 2026-11-30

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

## Continued (same day, after Growth)

| Step | Status | What was done |
|---|---|---|
| 3 Wholesale and the hidden-price rule | Done | Collection **Wholesale** (manual) with The Collection Snowboard: Liquid, Oxygen and Hydrogen. Mannon › Price rules: new rule **Collection: Wholesale**, hides the price, button "Request a Quote", Active. Mannon has no "logged-out and collection" audience, so this rule hides the price from every visitor on Wholesale products. The Price / ATC gate block was already on the product template. (`3b-…`, `3c-…`) |
| 4 Storefront quote button | Done | Requests › Storefront button: **On**, and "Allow requests from the cart" ticked. Label left at its default. (`4-…`) |
| 5 Try Mannon menu | Done | Main menu: a new parent **Try Mannon** (links to the demo product) with Request a quote → demo product · Quote list → The Multi-managed Snowboard · Hidden prices → The Collection Snowboard: Liquid · Make an offer → demo product · Buyer portal → https://manosh.fly.dev/demo/buyer · See the merchant side → https://manosh.fly.dev/demo/tour. (`5-…`) |
| 6 Announcement | Done | The announcement bar (it was hidden) is now shown with the brief's text. Saved in the theme editor. (`6-…`) |
| 7 Languages | Not done (owner's call) | Only English is published. French and Arabic aren't. |
| 8 Visitor test | **Done (PASS)** | Run later the same day, after the owner entered the store password. Results are in "Visitor test" below. |
| 9 Decline test requests | Done | The visitor test's request and offer (qa+visitor20261130@example.com) were both declined in Mannon. |

### For the owner to decide

- **Done (owner approved):** the older price rule "Logged-out visitors" was deleted. Only "Collection: Wholesale" is left, and Preview as "a logged-out visitor" now says no rule applies outside Wholesale (`3d-old-rule-deleted.jpg`). Before:
- An older price rule, "Logged-out visitors", is Active now that the plan is Growth. It hides the price on every product for logged-out visitors, so the demo product hides its price too, and "Hidden prices" doesn't stand out from the other products. To keep only the Wholesale rule: Mannon › Pricing & catalog › Storefront rules › Price rules › row 2 "Logged-out visitors" › Delete. It was left alone because it existed before this run.

### Listing fields

- Demo store URL: `https://mannon-9iu9ewku.myshopify.com/products/harbor-blend-espresso-1-kg`. Visitors need the store password, because it's a development store.
- Instruction text: "Try Mannon as a wholesale buyer: request a quote, build a quote list, see hidden prices and make an offer. Use the Try Mannon menu. Nothing is charged."

### Everything changed in this setup

- Plan: Mannon Growth (Shopify test charge, $0).
- Theme: draft "Backup before demo setup" (copy of `test-data`); on the live theme, the announcement bar is shown with new text. No code edited.
- Navigation: the Main menu gets "Try Mannon" with 6 links.
- Collection: Wholesale (3 products).
- Mannon: price rule "Collection: Wholesale" (hides the price and Add to cart) is the only rule; the old "Logged-out visitors" rule and the first price-only Wholesale rule were deleted; storefront button on; cart requests allowed.
- Theme editor: the Price / ATC gate block's Add-to-Cart selector also hides `.shopify-payment-button` (Buy it now).

## Visitor test (step 8), 2026-11-30 evening

Run as a logged-out visitor in Chrome, after the owner entered the store password. Pass mark from `docs/listing-trust.md` §7.3: from the demo product, a submitted request in under two minutes, on a phone, without installing anything.

| Check | Result | Notes |
|---|---|---|
| Demo product page | PASS | The announcement, the Try Mannon menu (6 links), and Request a Quote, Make an offer and Add to Quote all show. |
| Request a quote, timed | PASS, **18 s** | Email, company, quantity 12, note, then Send request. It said "Thanks — we got your request and will reply with pricing." (`8a-request-sent.jpg`). It arrived in Mannon › Requests as New. |
| Hidden prices (Wholesale product) | PASS, with a note | The product's own price ($749.95) is hidden, and the gate shows its Request a Quote button (`8b-hidden-price.jpg`). Add to cart and Buy it now stay, because the rule hides the price only, so a visitor can still see the price in the cart. The page also shows two Request a Quote buttons (the quote block and the gate's). |
| Quote list | PASS | Add to Quote opens the "Your quote" drawer with the product, and the floating "Quote (1)" tab stays on other pages. Not sent: one request was enough. |
| Make an offer | PASS | 10 × $19.00 against a $21.50 list price. It said "Thanks — we got your offer and will reply by email." (`8c-offer-sent.jpg`). It arrived in Mannon › Offers ($190.00 against $215.00). |
| Buyer portal link | PASS | /demo/buyer opens as Demo buyer, with quotes and a reorder card. |
| See the merchant side link | PASS | /demo/tour opens at step 1 of 11. |
| Phone width (390 px) | PASS | The buttons sit above the product title, and the request dialog fits the screen (`8d-phone-width.jpg`). |

Cleaned up: the test request and offer were both declined in Mannon.

### For the owner to decide

- **Done (owner approved): hidden prices no longer allow checkout.** Mannon can't edit a price rule, so a new rule **Collection: Wholesale** (hides the price and Add to cart, priority 1, Active) replaced the old price-only one, which was deleted. In the theme editor, the Price / ATC gate block's "Add-to-Cart CSS selector(s) to hide" now also lists `.shopify-payment-button`, so Buy it now hides too. Checked as a visitor: The Collection Snowboard: Liquid shows no price, no Add to cart and no Buy it now. The demo product outside Wholesale is unchanged (`8e-wholesale-checkout-hidden.jpg`). For every store, the gate now hides Buy it now too, whenever it hides Add to cart, even if the block was saved with the older selector. That change is in the code (`price-gate.js` and the block's default) and was released as app version **mannon-16** (`shopify app deploy`, from 27e1899). The demo storefront serves `mannon-16/assets/price-gate.js`.
- **Two Request a Quote buttons on Wholesale products.** That's cosmetic: the gate's call to action plus the product page's quote block. Either change the gate's button text in the theme editor, or leave it.
- The offer confirmation says "will reply by email", while Mannon's email sending is off. The merchant still replies, by copying the message from Mannon.
