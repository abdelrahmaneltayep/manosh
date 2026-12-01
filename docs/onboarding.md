# Onboarding: setup guide v2

Goal: a merchant sends their **first real quote within 7 days of installing** (the activation metric).

The research (eight practices, with Mobbin references) and a clickable prototype are in the
"Mannon Onboarding" research page shared with the owner. This file is the build record.

## What changed on Home

1. **Welcome card** (once, optional): how buyers ask for prices today (email, form, phone, new),
   whether the store uses Customers › Companies, and buyer languages. Skip hides it for good.
   Answers are codes only, stored as `ONBOARDING_ANSWERED` events; they only change the guide's wording.
2. **Setup guide**, now "Send your first quote · about 10 minutes", five tasks with minutes:

   | # | Task | Done when |
   |---|---|---|
   | 1 | Check your B2B setup in Shopify | Shopify has a company with a location and a contact (`READINESS_CHECKED`, recorded once) |
   | 2 | Send a practice quote | The practice quote was sent (`PRACTICE_QUOTE_SENT`), or the store already sends real quotes |
   | 3 | Add Request a Quote to your product page | The button is on and a request has arrived from the store (the switch is on by default, so it alone proves nothing) |
   | 4 | Answer your first real request | A non-practice quote was sent (`QUOTE_COUNTERED` count minus practice sends) |
   | 5 | Choose a plan | A plan is selected (unchanged) |

   "Invite your first buyer" is now optional and only fills the fifth slot when the button feature is off.
3. **Done card** once all five are done ("Your first quote is out"), with Hide.

## Practice quote

- `startPracticeQuote` (services/onboarding.server.ts) creates a Mannon company with a `practice:` id,
  a buyer on the demo domain (`@demo.mannon.invalid`, so it never shows in Quotes or counts), and a quote
  for two of the store's own active products at 24 and 12 units. Opening it again reopens the same quote.
- Pricing and sending skip the Shopify company link: Shopify calculates the draft order without a
  purchasing company (`purchasingEntity` is omitted). Email is not sent; the page says what a real buyer would get.
- A practice quote can't be converted to an order or duplicated, and Home metrics and Analytics leave it out (`PRACTICE_QUOTE_STARTED` keeps its id after the sweep). Practice data older than 24 hours is deleted when
  the merchant next starts a practice quote (`sweepPractice`).

## Not in scope

- Email alerts stay off; the first-quote task tells the merchant to copy the buyer's sign-in link.
- A badge on the Mannon nav item (App Bridge nav labels don't take badges).
- A "book a setup call" button (no booking link yet).
