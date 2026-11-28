import prisma from "../db.server";
import { EXPORT_LINK_TTL_MS, signedFileUrl } from "./quote-files.server";
import { sendEmail } from "./mailer.server";
import { captureException } from "../lib/sentry.server";
import { clearPlanOnUninstall } from "./billing.server";
import { alertMerchant } from "./merchant-alerts.server";

/**
 * GDPR mandatory-webhook handlers (F6). See /docs/compliance.md for the exact
 * cascade. Redaction relies on the Prisma onDelete: Cascade wiring in the
 * schema, so deleting a Shop or Buyer removes everything beneath it.
 */

/** shop/redact: erase everything under the shop, plus its sessions. */
export async function redactShop(shopDomain: string): Promise<void> {
  // Deleting the Shop cascades to Company → Buyer / Quote / QuoteLine /
  // ReorderSource, and to Event.
  await prisma.shop.deleteMany({ where: { shopifyDomain: shopDomain } });
  // Sessions are keyed by shop domain (not FK-linked), so clear them too.
  await prisma.session.deleteMany({ where: { shop: shopDomain } });
}

/**
 * customers/redact: erase EVERY piece of customer PII we hold for this shop,
 * matched by email (case-insensitive). That is the buyer record (cascades to
 * quotes/lines) plus the standalone lead/PII tables that store an email outside
 * the Buyer graph: storefront offers, quote requests, public-catalog leads, and
 * wholesale applications. Returns the total number of rows removed across tables.
 */
export async function redactCustomer(
  shopDomain: string,
  customer: { email?: string | null },
): Promise<number> {
  if (!customer.email) return 0;
  const email = { equals: customer.email, mode: "insensitive" as const };
  const shop = await prisma.shop.findUnique({ where: { shopifyDomain: shopDomain }, select: { id: true } });
  if (!shop) return 0;

  const [files, buyers, offers, requests, leads, applications, deliveries] = await prisma.$transaction([
    // Files the customer attached (also removed with their requests and quotes).
    prisma.quoteFile.deleteMany({ where: { email, shopId: shop.id } }),
    // Buyer cascades to Quote/QuoteLine via onDelete: Cascade.
    prisma.buyer.deleteMany({ where: { email, company: { shopId: shop.id } } }),
    prisma.offer.deleteMany({ where: { buyerEmail: email, shopId: shop.id } }),
    prisma.quoteRequest.deleteMany({ where: { email, shopId: shop.id } }),
    prisma.catalogLead.deleteMany({ where: { email, publicCatalog: { shopId: shop.id } } }),
    prisma.wholesaleApplication.deleteMany({ where: { contactEmail: email, shopId: shop.id } }),
    // The log of emails sent to this address.
    prisma.emailDelivery.deleteMany({ where: { to: email, shopId: shop.id } }),
  ]);
  return files.count + buyers.count + offers.count + requests.count + leads.count + applications.count + deliveries.count;
}

/**
 * customers/data_request: assemble EVERYTHING we hold on a customer for this
 * shop (same tables redact covers) so the merchant can fulfil the request. The
 * webhook handler is responsible for delivering this to the merchant.
 */
export async function collectCustomerData(
  shopDomain: string,
  customer: { email?: string | null },
) {
  const empty = { buyers: [], offers: [], quoteRequests: [], catalogLeads: [], wholesaleApplications: [], emailDeliveries: [], files: [] };
  if (!customer.email) return empty;
  const shop = await prisma.shop.findUnique({ where: { shopifyDomain: shopDomain }, select: { id: true } });
  if (!shop) return empty;
  const email = { equals: customer.email, mode: "insensitive" as const };

  const [buyers, offers, quoteRequests, catalogLeads, wholesaleApplications, emailDeliveries, fileRows] = await Promise.all([
    prisma.buyer.findMany({ where: { email, company: { shopId: shop.id } }, include: { quotes: { include: { lines: true } }, quoteDraft: true } }),
    prisma.offer.findMany({ where: { buyerEmail: email, shopId: shop.id } }),
    prisma.quoteRequest.findMany({ where: { email, shopId: shop.id } }),
    prisma.catalogLead.findMany({ where: { email, publicCatalog: { shopId: shop.id } } }),
    prisma.wholesaleApplication.findMany({ where: { contactEmail: email, shopId: shop.id } }),
    prisma.emailDelivery.findMany({ where: { to: email, shopId: shop.id } }),
    // File details, not the bytes: each comes with a download link valid for a week.
    prisma.quoteFile.findMany({
      where: { email, shopId: shop.id },
      select: { id: true, filename: true, contentType: true, size: true, fieldKey: true, requestId: true, quoteId: true, createdAt: true },
    }),
  ]);
  const baseUrl = process.env.SHOPIFY_APP_URL ?? "";
  const files = fileRows.map((f) => ({ ...f, downloadUrl: signedFileUrl(baseUrl, f.id, EXPORT_LINK_TTL_MS) }));
  return { buyers, offers, quoteRequests, catalogLeads, wholesaleApplications, emailDeliveries, files };
}

/**
 * Fulfil a customers/data_request: assemble the data and DELIVER it to the
 * merchant (who owns the obligation to the shopper) — never silently discard it.
 * Delivery is a best-effort email to the merchant alert address; an audit line
 * (counts only, no PII) is always logged so the request is provably handled.
 */
export async function deliverCustomerData(
  shopDomain: string,
  customer: { email?: string | null },
): Promise<void> {
  const data = await collectCustomerData(shopDomain, customer);
  const counts = {
    buyers: data.buyers.length,
    offers: data.offers.length,
    quoteRequests: data.quoteRequests.length,
    catalogLeads: data.catalogLeads.length,
    wholesaleApplications: data.wholesaleApplications.length,
    files: data.files.length,
  };
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  // Audit log: shop + counts only — never the customer's email or any PII.
  console.log(`[gdpr] customers/data_request handled for ${shopDomain}: ${total} record(s)`, counts);

  if (total > 0) {
    const dump = JSON.stringify(data, null, 2);
    const text =
      `A customer data request was received on ${shopDomain}.\n\n` +
      `Below is the data Mannon holds for this customer, so you can fulfil the request:\n\n${dump}`;
    try {
      // Not logged per entity: the log would hold the customer's data again.
      await alertMerchant(shopDomain, { subject: `Customer data request — ${shopDomain}`, text, html: `<pre>${dump.replace(/[<>]/g, "")}</pre>` });
    } catch (error) {
      captureException(error);
    }
  }
}

/**
 * app/uninstalled (BFS §3.1). Two things, immediately (full data erasure follows
 * ~48h later via shop/redact):
 *  1. Revoke tokens — delete the shop's sessions (they hold the access tokens).
 *  2. Deactivate the theme-app-extension config — so a reinstall starts clean and
 *     nothing renders on the storefront until the merchant re-enables it. Today
 *     that's the F17 Request-a-Quote widget toggle; new extension toggles are
 *     added here as they ship.
 *  3. Clear the stored plan — Shopify ends the subscription on uninstall, so a
 *     reinstall must show "no plan selected" until the merchant chooses again
 *     on Shopify's plan page (App Store review 1.2.2).
 */
export async function cleanupUninstall(shopDomain: string): Promise<void> {
  await prisma.session.deleteMany({ where: { shop: shopDomain } });
  await prisma.shop.updateMany({
    where: { shopifyDomain: shopDomain },
    data: { quoteWidgetEnabled: false },
  });
  await clearPlanOnUninstall(shopDomain);
}
