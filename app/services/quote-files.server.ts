import { createHmac, timingSafeEqual } from "node:crypto";
import prisma from "../db.server";
import { checkUpload, MAX_FILES_PER_REQUEST } from "../lib/quote-files";

/**
 * Files buyers attach to a storefront quote request (Phase 4). Stored privately
 * in the database; nobody can fetch one without a signed link Mannon issues to
 * the merchant (or puts in a GDPR export), and links expire.
 */

export interface IncomingFile {
  fieldKey: string;
  name: string;
  size: number;
  bytes: Uint8Array;
}

export type CheckedFile = IncomingFile & { filename: string; contentType: string };

/** Check every file before anything is saved. */
export function checkFiles(files: IncomingFile[], allowedKeys: Set<string>): { ok: true; files: CheckedFile[] } | { ok: false; error: string } {
  if (files.length > MAX_FILES_PER_REQUEST) return { ok: false, error: `You can attach up to ${MAX_FILES_PER_REQUEST} files.` };
  const out: CheckedFile[] = [];
  for (const f of files) {
    if (!allowedKeys.has(f.fieldKey)) return { ok: false, error: "This form doesn’t take a file there." };
    const check = checkUpload(f);
    if (!check.ok) return check;
    out.push({ ...f, filename: check.filename, contentType: check.contentType });
  }
  return { ok: true, files: out };
}

export async function storeRequestFiles(params: { shopId: string; requestId: string; email: string; files: CheckedFile[] }): Promise<number> {
  for (const f of params.files) {
    await prisma.quoteFile.create({
      data: {
        shopId: params.shopId,
        requestId: params.requestId,
        email: params.email.toLowerCase(),
        fieldKey: f.fieldKey,
        filename: f.filename,
        contentType: f.contentType,
        size: f.size,
        data: Buffer.from(f.bytes),
      },
    });
  }
  return params.files.length;
}

/** A request's files follow it onto the quote it becomes. */
export async function attachRequestFilesToQuote(requestId: string, quoteId: string): Promise<void> {
  await prisma.quoteFile.updateMany({ where: { requestId, quoteId: null }, data: { quoteId } });
}

// --- signed links --------------------------------------------------------------

export const FILE_LINK_TTL_MS = 15 * 60_000; // a click from the admin
export const EXPORT_LINK_TTL_MS = 7 * 24 * 60 * 60_000; // a GDPR export email

function signingKey(): string {
  const secret = process.env.SHOPIFY_API_SECRET || process.env.SESSION_SECRET;
  if (!secret) throw new Error("No secret to sign file links");
  // A key of its own, derived from the app secret, used only for file links.
  return createHmac("sha256", secret).update("mannon:quote-file-links:v1").digest("hex");
}

function signature(fileId: string, expires: number): string {
  return createHmac("sha256", signingKey()).update(`${fileId}.${expires}`).digest("base64url");
}

/** A link that downloads the file until it expires. */
export function signedFileUrl(baseUrl: string, fileId: string, ttlMs = FILE_LINK_TTL_MS, now = Date.now()): string {
  const expires = now + ttlMs;
  return `${baseUrl.replace(/\/$/, "")}/files/${encodeURIComponent(fileId)}?expires=${expires}&sig=${signature(fileId, expires)}`;
}

export function verifyFileLink(fileId: string, expires: string | null, sig: string | null, now = Date.now()): boolean {
  const exp = Number(expires);
  if (!sig || !Number.isFinite(exp) || exp < now) return false;
  const expected = Buffer.from(signature(fileId, exp));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// --- reads ---------------------------------------------------------------------

export interface FileView {
  id: string;
  fieldKey: string;
  filename: string;
  contentType: string;
  size: number;
  url: string;
}

async function views(where: object, baseUrl: string): Promise<FileView[]> {
  const rows = await prisma.quoteFile.findMany({
    where,
    orderBy: { createdAt: "asc" },
    select: { id: true, fieldKey: true, filename: true, contentType: true, size: true },
  });
  return rows.map((r) => ({ ...r, url: signedFileUrl(baseUrl, r.id) }));
}

export function filesForQuote(shopId: string, quoteId: string, baseUrl: string) {
  return views({ shopId, quoteId }, baseUrl);
}

/** Files per request, for the Requests list. */
export async function filesForRequests(shopId: string, requestIds: string[], baseUrl: string): Promise<Record<string, FileView[]>> {
  if (requestIds.length === 0) return {};
  const rows = await prisma.quoteFile.findMany({
    where: { shopId, requestId: { in: requestIds } },
    orderBy: { createdAt: "asc" },
    select: { id: true, requestId: true, fieldKey: true, filename: true, contentType: true, size: true },
  });
  const out: Record<string, FileView[]> = {};
  for (const r of rows) {
    const { requestId, ...rest } = r;
    (out[requestId!] ??= []).push({ ...rest, url: signedFileUrl(baseUrl, r.id) });
  }
  return out;
}
