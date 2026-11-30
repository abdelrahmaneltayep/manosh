import type { LoaderFunctionArgs } from "@remix-run/node";
import { ZAPIER_ENABLED, apiKeyFrom } from "../lib/zapier";
import { authenticateApiKey } from "../services/zapier.server";

/**
 * Zapier's connection test: which store does this key belong to? Read-only.
 * GET /api/zapier/me with `X-Api-Key: <key>` (or `Authorization: Bearer <key>`).
 */
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (!ZAPIER_ENABLED()) return json({ error: "Not found." }, 404);
  const auth = await authenticateApiKey(apiKeyFrom(request.headers));
  if (!auth.ok) return json({ error: auth.error }, auth.status);
  return json({ shop_domain: auth.shop.shopifyDomain, store_name: auth.shop.name ?? auth.shop.shopifyDomain });
};

export const action = () => (ZAPIER_ENABLED() ? json({ error: "Use GET." }, 405) : json({ error: "Not found." }, 404));
