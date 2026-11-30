import { createHash, randomBytes } from "node:crypto";
import prisma from "../db.server";
import { featureAvailable, lockedMessage, shopPlanHandle } from "../lib/plan-features";
import { MAX_API_KEYS, ZAPIER_PAGE_SIZE, type ZapierTrigger } from "../lib/zapier";
import { readSnapshot } from "./quote-totals.server";
import { NOT_DEMO_QUOTE } from "./quote-inbox.server";

/**
 * Zapier connection (Phase 5). A store makes an API key in Mannon and pastes
 * it into Zapier. The key is shown once; only its sha256 is stored. Zapier
 * polls the trigger feeds below with it. Read-only: Zapier can't change
 * anything in Mannon or Shopify through these keys.
 */

const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");

export interface ApiKeyView {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export async function listApiKeys(shopDomain: string): Promise<ApiKeyView[]> {
  const keys = await prisma.apiKey.findMany({
    where: { shop: { shopifyDomain: shopDomain }, revokedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true },
  });
  return keys.map((k) => ({ ...k, createdAt: k.createdAt.toISOString(), lastUsedAt: k.lastUsedAt?.toISOString() ?? null }));
}

export type CreateKeyResult = { ok: true; key: string; view: ApiKeyView } | { ok: false; error: string };

/** Make a key. The raw key is returned here once and never stored. */
export async function createApiKey(shopDomain: string, name = "Zapier"): Promise<CreateKeyResult> {
  const shop = await prisma.shop.findUnique({ where: { shopifyDomain: shopDomain }, select: { id: true, plan: true, legacyPlan: true } });
  if (!shop) return { ok: false, error: "Your store couldn’t be found." };
  if (!featureAvailable("zapier", shopPlanHandle(shop))) return { ok: false, error: lockedMessage("zapier") };
  const active = await prisma.apiKey.count({ where: { shopId: shop.id, revokedAt: null } });
  if (active >= MAX_API_KEYS) return { ok: false, error: `You can have up to ${MAX_API_KEYS} keys. Revoke one you no longer use first.` };
  const raw = `mnn_${randomBytes(24).toString("base64url")}`;
  const row = await prisma.apiKey.create({
    data: { shopId: shop.id, name: name.trim().slice(0, 60) || "Zapier", keyHash: hash(raw), prefix: raw.slice(0, 8) },
  });
  return {
    ok: true,
    key: raw,
    view: { id: row.id, name: row.name, prefix: row.prefix, createdAt: row.createdAt.toISOString(), lastUsedAt: null },
  };
}

/** Revoke a key: Zaps using it stop at their next poll. */
export async function revokeApiKey(shopDomain: string, id: string, now = new Date()): Promise<boolean> {
  const res = await prisma.apiKey.updateMany({
    where: { id, shop: { shopifyDomain: shopDomain }, revokedAt: null },
    data: { revokedAt: now },
  });
  return res.count === 1;
}

export type ApiAuth =
  | { ok: true; shop: { id: string; shopifyDomain: string; name: string | null } }
  | { ok: false; status: 401 | 403; error: string };

/** Who a request's key belongs to. Unknown or revoked → 401; below the plan → 403. */
export async function authenticateApiKey(raw: string | null, now = new Date()): Promise<ApiAuth> {
  if (!raw || raw.length > 200) return { ok: false, status: 401, error: "Add your Mannon API key." };
  const key = await prisma.apiKey.findUnique({
    where: { keyHash: hash(raw) },
    select: { id: true, revokedAt: true, lastUsedAt: true, shop: { select: { id: true, shopifyDomain: true, name: true, plan: true, legacyPlan: true } } },
  });
  if (!key || key.revokedAt) return { ok: false, status: 401, error: "This API key isn’t valid. Make a new one in Mannon under Integrations › Zapier." };
  if (!featureAvailable("zapier", shopPlanHandle(key.shop))) return { ok: false, status: 403, error: lockedMessage("zapier") };
  // Note use at most once a minute (Zapier polls often).
  if (!key.lastUsedAt || now.getTime() - key.lastUsedAt.getTime() > 60_000) {
    await prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: now } });
  }
  return { ok: true, shop: { id: key.shop.id, shopifyDomain: key.shop.shopifyDomain, name: key.shop.name } };
}

export interface ZapierQuoteItem {
  /** Unique per occurrence: Zapier starts one Zap per id it hasn't seen. */
  id: string;
  happened_at: string;
  quote_id: string;
  quote_number: string;
  status: string;
  source: string;
  company_name: string;
  buyer_email: string;
  buyer_name: string | null;
  po_reference: string | null;
  line_count: number;
  /** Shopify's calculated total, when the quote has been priced. Never computed by Mannon. */
  total: string | null;
  currency: string | null;
  expires_at: string;
  draft_order_id: string | null;
  admin_url: string | null;
}

/** The newest items for a trigger, newest first. */
export async function triggerFeed(shop: { id: string; shopifyDomain: string }, trigger: ZapierTrigger): Promise<ZapierQuoteItem[]> {
  const events = await prisma.event.findMany({
    where: { shopId: shop.id, entityType: "Quote", type: { in: trigger.eventTypes as never[] }, entityId: { not: null } },
    orderBy: { createdAt: "desc" },
    take: ZAPIER_PAGE_SIZE,
    select: { id: true, entityId: true, createdAt: true },
  });
  const quotes = await prisma.quote.findMany({
    where: { id: { in: events.map((e) => e.entityId!) }, company: { shopId: shop.id }, ...NOT_DEMO_QUOTE },
    select: {
      id: true,
      status: true,
      source: true,
      poReference: true,
      expiresAt: true,
      draftOrderId: true,
      totalsSnapshot: true,
      company: { select: { name: true } },
      buyer: { select: { email: true, name: true } },
      _count: { select: { lines: true } },
    },
  });
  const byId = new Map(quotes.map((q) => [q.id, q]));
  const appKey = process.env.SHOPIFY_API_KEY;
  const out: ZapierQuoteItem[] = [];
  for (const e of events) {
    const q = byId.get(e.entityId!);
    if (!q) continue; // deleted, demo, or not this store's
    const totals = readSnapshot(q.totalsSnapshot);
    out.push({
      id: e.id,
      happened_at: e.createdAt.toISOString(),
      quote_id: q.id,
      quote_number: q.id.slice(-6).toUpperCase(),
      status: q.status,
      source: q.source,
      company_name: q.company.name,
      buyer_email: q.buyer.email,
      buyer_name: q.buyer.name,
      po_reference: q.poReference,
      line_count: q._count.lines,
      total: totals?.total ?? null,
      currency: totals?.currencyCode ?? null,
      expires_at: q.expiresAt.toISOString(),
      draft_order_id: q.draftOrderId,
      admin_url: appKey ? `https://${shop.shopifyDomain}/admin/apps/${appKey}/app/quotes/${q.id}` : null,
    });
  }
  return out;
}
