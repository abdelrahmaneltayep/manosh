import type { LoaderFunctionArgs } from "@remix-run/node";
import prisma from "../db.server";
import { verifyFileLink } from "../services/quote-files.server";

/**
 * A file a buyer attached to a quote request, downloaded through a signed,
 * expiring link (Phase 4). Without a valid signature nothing is read from the
 * database. Always a download, never rendered inline, never cached.
 */
export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const id = params.id ?? "";
  const url = new URL(request.url);
  if (!verifyFileLink(id, url.searchParams.get("expires"), url.searchParams.get("sig"))) {
    return new Response("This link has expired or isn’t valid. Open the quote in Mannon to get a new one.", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const file = await prisma.quoteFile.findUnique({ where: { id }, select: { filename: true, contentType: true, data: true } });
  if (!file) {
    return new Response("This file was deleted.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  const ascii = file.filename.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  return new Response(file.data, {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.data.length),
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Referrer-Policy": "no-referrer",
    },
  });
};
