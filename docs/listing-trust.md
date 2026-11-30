# Trust on the listing: demo store, reviews, Built for Shopify (Phase 5)

The owner's steps for the three listing items in the user flows (7.1 to 7.3). The app
side is built; everything here happens in the Partner Dashboard, the dev store's theme
editor, or the App Store listing. No theme code is edited.

## 7.3 Demo store from the listing

Shopify's listing form has a **Demo store URL** field. It must be a development store;
visitors from the listing skip its password page (Shopify's docs, "Dev stores for themes").
Use the dev store Mannon is installed on, and link straight to the page that shows the
most.

**Set up (theme editor only, about 15 minutes):**

1. In the dev store, open the theme editor on a product template and add the Mannon
   blocks: **Request a Quote**, **Add to Quote** and **Make an Offer** on the product page,
   **Convert Cart to Quote** on the cart page. (Mannon › Home › Storefront opens the
   editor with a block already placed.)
2. Make a **Wholesale** collection and, in Mannon › Pricing & catalog › Price rules,
   hide prices for logged-out visitors on it, so the **Hidden prices** page shows the
   price gate. (Or type it into Home › Set up with Claude.)
3. Add a menu **Try Mannon** to the header with five links:
   Request a quote (a product page), Quote list (any product, then the floating Quote
   tab), Hidden prices (a product in Wholesale), Make an offer (a product with the
   offer button), Buyer portal (`https://manosh.fly.dev/demo/buyer`).
4. Add one line of guidance at the top of each of those pages with the theme's
   announcement bar or a rich-text section, for example "Click Request a Quote, add an
   email, and send. This is a demo store: nothing is charged."
5. Add a **See the merchant side** link to `https://manosh.fly.dev/demo/tour` and an
   **Install Mannon** link to the App Store listing.
6. Languages: publish French and Arabic in the dev store (Settings › Languages). The
   Mannon blocks follow the shopper's language on their own (`extensions/quote-widget/locales`).
7. Paste the product page URL into the listing's **Demo store URL**, with this
   instruction text:

   > Try Mannon as a wholesale buyer: request a quote, build a quote list, see hidden
   > prices and make an offer. Use the Try Mannon menu. Nothing is charged.

**Housekeeping (automatic):** with `MANNON_DEMO_SHOP` set to the dev store, the hourly
quote-expiry job deletes visitor requests and offers older than 7 days on that store
only (`sweepDemoStorefront`, requests already turned into quotes are kept). Demo
buyers never count toward a plan limit or Home counts (`@demo.mannon.invalid`).

**Done when:** from the listing, a visitor reaches a submitted demo request in under two
minutes on a phone, without installing anything.

## 7.2 Reviews

How Mannon asks: once a quote has become an order, Home asks Shopify for its own review
modal (App Bridge Reviews API, at most once, Shopify decides whether it shows). No
review button, no email asking, nothing during install or onboarding, never anything
offered for a review, never a request for a positive one.

**Reply to every review within two working days**, on the listing (Partner Dashboard ›
Apps › Mannon › Reviews):

- Thank them by name if given; mention the part they used.
- A problem: say what was fixed or when it will be, plainly. Don't argue or ask them to
  change the rating.
- After a good support exchange it's fine to write once: "If you have a minute, we'd
  value your honest feedback on the App Store."

Check the Reviews page twice a week (Monday and Thursday) so no reply is late.

**Done when:** five or more genuine reviews, each with a reply.

## 7.1 Built for Shopify badge

Three gates, all read in the Partner Dashboard (Apps › Mannon › Distribution / Built
for Shopify):

| Gate | Target | Where to read it |
|---|---|---|
| Installs | 50 net installs on paid Shopify plans | Built for Shopify status card |
| Reviews | 5 reviews, with a good rating | Reviews page |
| Admin speed | Shopify's Web Vitals targets (LCP, CLS, INP), from real use | Built for Shopify status card; appears after 100+ admin page loads in 28 days |

App Bridge reports the speed numbers itself (Mannon loads `app-bridge.js` from
Shopify's CDN on every admin page); there is nothing to switch on.

Design rules the app already keeps, pinned by tests so a regression fails CI:

- Home loads, with a plain-language error and Retry if it can't (`app/routes/app._index.tsx`
  ErrorBoundary).
- The setup guide has at most 4 tasks (`SETUP_GUIDE_MAX`, `app/lib/home.test.ts`).
- Locked features show the plan they need, never a button that fails
  (`app/lib/plan-features.test.ts`, `app/lib/nav.test.ts`).
- Polaris and App Bridge throughout; save bars on long forms (`docs/bfs-design.md`).

When the card says **Eligible**, apply from the same page; Shopify reviews it and lists
reasons if it declines. Keep these checks in the release checklist: a later regression
can remove the badge.
