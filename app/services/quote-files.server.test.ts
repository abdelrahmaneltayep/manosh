import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import prisma from "../db.server";
import { getCatalog, clearCatalogCache } from "./catalog.server";
import { createQuoteRequest } from "./quote-widget.server";
import { signedFileUrl, verifyFileLink, type IncomingFile } from "./quote-files.server";
import { collectCustomerData, redactCustomer } from "./gdpr.server";
import { loader as download } from "../routes/files.$id";

const hasDb = Boolean(process.env.DATABASE_URL);
const DOMAIN = "files.myshopify.com";
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const pdf = (fieldKey = "drawing", name = "drawing.pdf"): IncomingFile => ({ fieldKey, name, size: PDF.length, bytes: PDF });
let rate = 0;

describe("signed file links", () => {
  beforeEachEnv();
  it("work until they expire, and only for that file", () => {
    const now = 1_800_000_000_000;
    const url = new URL(signedFileUrl("https://app.example.com", "file1", 60_000, now));
    const exp = url.searchParams.get("expires");
    const sig = url.searchParams.get("sig");
    expect(url.pathname).toBe("/files/file1");
    expect(verifyFileLink("file1", exp, sig, now + 1000)).toBe(true);
    expect(verifyFileLink("file1", exp, sig, now + 61_000)).toBe(false); // expired
    expect(verifyFileLink("file2", exp, sig, now)).toBe(false); // another file
    expect(verifyFileLink("file1", String(Number(exp) + 1), sig, now)).toBe(false); // longer expiry, same signature
    expect(verifyFileLink("file1", exp, null, now)).toBe(false);
  });
});

function beforeEachEnv() {
  beforeEach(() => {
    vi.stubEnv("SHOPIFY_API_SECRET", "test-secret");
    vi.stubEnv("SHOPIFY_APP_URL", "https://app.example.com");
    vi.stubEnv("MANNON_FF_QUOTE_WIDGET", "true");
  });
}

describe.skipIf(!hasDb)("files on quote requests", () => {
  beforeEachEnv();
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
    clearCatalogCache();
    await getCatalog(DOMAIN, {
      loader: async () => [{ variantId: "gid://shopify/ProductVariant/1", productId: "gid://shopify/Product/1", productTitle: "Mug", variantTitle: null, displayTitle: "Mug", sku: "MUG", price: "9.50", currencyCode: "USD" }],
    });
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await prisma.$disconnect();
  });

  async function seed() {
    const shop = await prisma.shop.create({ data: { shopifyDomain: DOMAIN, plan: "GROWTH", quoteWidgetEnabled: true } });
    const form = await prisma.quoteForm.create({
      data: { shopId: shop.id, name: "With drawing", fields: [{ key: "drawing", type: "file", label: "Drawing", required: false }, { key: "notes", type: "text", label: "Notes", required: false }] },
    });
    return { shop, form };
  }
  const submit = (formId: string | null, email: string, files: IncomingFile[]) =>
    createQuoteRequest(DOMAIN, { email, lines: [{ variantId: "gid://shopify/ProductVariant/1", quantity: 2 }], elapsedMs: 5000, formId, files } as never, { rateKey: `f${rate++}`, baseUrl: "https://app.example.com" });

  it("stores a file privately with the request, and it follows the request onto the quote", async () => {
    const { shop, form } = await seed();
    const company = await prisma.company.create({ data: { shopId: shop.id, shopifyCompanyId: "gid://shopify/Company/5", name: "Known" } });
    await prisma.buyer.create({ data: { companyId: company.id, email: "known@buyer.example", status: "ACTIVE" } });
    const res = await submit(form.id, "Known@Buyer.example", [pdf()]);
    expect(res).toMatchObject({ ok: true });
    const file = await prisma.quoteFile.findFirstOrThrow({ where: { shopId: shop.id } });
    expect([file.filename, file.contentType, file.size, file.email, file.fieldKey]).toEqual(["drawing.pdf", "application/pdf", 8, "known@buyer.example", "drawing"]);
    expect(file.quoteId).toBe((res as { quoteId?: string }).quoteId);
  });

  it("refuses a bad file and saves nothing", async () => {
    const { shop, form } = await seed();
    const exe: IncomingFile = { fieldKey: "drawing", name: "drawing.pdf", size: 4, bytes: new Uint8Array([0x4d, 0x5a, 0, 0]) };
    expect(await submit(form.id, "a@b.co", [exe])).toEqual({ ok: false, error: "“drawing.pdf” doesn’t look like a real PDF file." });
    expect(await prisma.quoteRequest.count({ where: { shopId: shop.id } })).toBe(0);
    expect(await prisma.quoteFile.count()).toBe(0);
  });

  it("only takes files for the form's File upload fields, at most 3", async () => {
    const { form } = await seed();
    expect(await submit(form.id, "a@b.co", [pdf("notes")])).toMatchObject({ ok: false, error: "This form doesn’t take a file there." });
    expect(await submit(null, "a@b.co", [pdf()])).toMatchObject({ ok: false });
    expect(await submit(form.id, "a@b.co", [pdf(), pdf(), pdf(), pdf()])).toMatchObject({ ok: false, error: "You can attach up to 3 files." });
    expect(await prisma.quoteFile.count()).toBe(0);
  });

  it("downloads only through a valid signed link, as an attachment", async () => {
    const { form } = await seed();
    await submit(form.id, "a@b.co", [pdf()]);
    const file = await prisma.quoteFile.findFirstOrThrow();
    const good = await download({ request: new Request(signedFileUrl("https://app.example.com", file.id)), params: { id: file.id }, context: {} });
    expect(good.status).toBe(200);
    expect(good.headers.get("content-disposition")).toMatch(/^attachment; filename="drawing\.pdf"/);
    expect(good.headers.get("x-content-type-options")).toBe("nosniff");
    expect(good.headers.get("cache-control")).toMatch(/no-store/);
    expect(new Uint8Array(await good.arrayBuffer())).toEqual(PDF);
    const bad = await download({ request: new Request(`https://app.example.com/files/${file.id}?expires=9999999999999&sig=forged`), params: { id: file.id }, context: {} });
    expect(bad.status).toBe(403);
  });

  it("GDPR: the export lists the files with links (not the bytes); redact deletes them", async () => {
    const { shop, form } = await seed();
    await submit(form.id, "Gone@Buyer.example", [pdf()]);
    const exported = await collectCustomerData(DOMAIN, { email: "gone@buyer.example" });
    expect(exported.files).toHaveLength(1);
    expect(exported.files[0]).toMatchObject({ filename: "drawing.pdf", size: 8 });
    expect(exported.files[0]).not.toHaveProperty("data");
    expect(exported.files[0].downloadUrl).toMatch(/^https:\/\/app\.example\.com\/files\//);
    await redactCustomer(DOMAIN, { email: "GONE@buyer.example" });
    expect(await prisma.quoteFile.count({ where: { shopId: shop.id } })).toBe(0);
  });
});

describe("upload size cap at the storefront endpoint", () => {
  it("refuses an oversized multipart request before reading it", async () => {
    const { action } = await import("../routes/api.quote-request");
    const request = new Request("https://app.example.com/api/quote-request", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=x", "content-length": String(40 * 1024 * 1024) },
      body: "--x--",
    });
    const res = await action({ request, params: {}, context: {} });
    expect(res.status).toBe(413);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toEqual({ ok: false, error: "Files can be up to 5 MB each, 3 at most." });
  });
});
