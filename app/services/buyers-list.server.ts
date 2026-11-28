import prisma from "../db.server";
import { DEMO_EMAIL_DOMAIN } from "./demo.server";
import { sumRevenue } from "./dashboard.server";
import { readSnapshot } from "./quote-totals.server";

/**
 * The Buyers list, like Shopify's Companies list: who, which company, how many
 * quotes, the last one, and the total quoted. "Total quoted" is made only of
 * the totals Shopify calculated for each quote (Quote.totalsSnapshot), added
 * exactly as decimals per currency; a quote Shopify hasn't priced adds nothing.
 */
export interface BuyerRow {
  id: string;
  name: string | null;
  email: string;
  company: string;
  quotes: number;
  lastQuoteAt: string | null;
  /** Shopify's totals, added per currency (largest first). Empty when none priced. */
  totalQuoted: Array<{ amount: string; currencyCode: string }>;
  /** Quotes Shopify hasn't priced yet (not in the total). */
  unpriced: number;
}

export async function listBuyers(shopDomain: string): Promise<BuyerRow[]> {
  const buyers = await prisma.buyer.findMany({
    where: {
      company: { shop: { shopifyDomain: shopDomain } },
      NOT: { email: { endsWith: `@${DEMO_EMAIL_DOMAIN}` } },
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      company: { select: { name: true } },
      quotes: { select: { createdAt: true, totalsSnapshot: true }, orderBy: { createdAt: "desc" } },
    },
  });
  return buyers.map((b) => {
    const totals = b.quotes.map((q) => readSnapshot(q.totalsSnapshot)).filter((t): t is NonNullable<typeof t> => t !== null);
    return {
      id: b.id,
      name: b.name,
      email: b.email,
      company: b.company.name,
      quotes: b.quotes.length,
      lastQuoteAt: b.quotes[0]?.createdAt.toISOString() ?? null,
      totalQuoted: sumRevenue(totals.map((t) => ({ total: t.total, currencyCode: t.currencyCode }))),
      unpriced: b.quotes.length - totals.length,
    };
  });
}
