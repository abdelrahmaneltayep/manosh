import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import prisma from "../db.server";
import { setMailTransport, type EmailMessage } from "./mailer.server";
import { cleanDraftLines, clearDraft, loadDraft, remindAbandonedDrafts, saveDraft } from "./quote-drafts.server";
import { collectCustomerData, redactCustomer } from "./gdpr.server";

const hasDb = Boolean(process.env.DATABASE_URL);
const DOMAIN = "drafts.myshopify.com";
const HOUR = 3_600_000;
let outbox: EmailMessage[] = [];

describe("cleanDraftLines", () => {
  it("keeps whole positive quantities only", () => {
    expect(cleanDraftLines([{ variantId: "v1", quantity: 3 }, { variantId: "v2", quantity: 0 }, { variantId: "", quantity: 2 }, { variantId: "v3", quantity: 1.5 }, "junk"])).toEqual([{ variantId: "v1", quantity: 3 }]);
    expect(cleanDraftLines("nope")).toEqual([]);
  });
});

describe.skipIf(!hasDb)("abandoned quote recovery", () => {
  beforeEach(async () => {
    outbox = [];
    vi.stubEnv("MANNON_MAIL_FROM", "quotes@support-mannon.com");
    setMailTransport(async (m) => {
      outbox.push(m);
      return { messageId: `m${outbox.length}` };
    });
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Event","Shop" RESTART IDENTITY CASCADE');
  });
  afterEach(() => {
    setMailTransport(null);
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function seed(plan: "FREE" | "STARTER" | "GROWTH" = "STARTER") {
    const shop = await prisma.shop.create({ data: { shopifyDomain: DOMAIN, name: "Draft Supply", plan, alertEmails: ["owner@draft.example"] } });
    const company = await prisma.company.create({ data: { shopId: shop.id, shopifyCompanyId: "gid://shopify/Company/81", name: "Draft Co." } });
    const buyer = await prisma.buyer.create({ data: { companyId: company.id, email: "dana@draft.example", name: "Dana", status: "ACTIVE" } });
    return { shop, company, buyer };
  }
  // Set through Prisma, not raw SQL: Prisma stores UTC in a zone-less column,
  // and raw SQL (NOW() or a Date parameter) is shifted by the database's own
  // time zone, so off-UTC servers saw the draft as hours younger (F4).
  const age = (buyerId: string, hours: number) =>
    prisma.quoteDraft.updateMany({ where: { buyerId }, data: { updatedAt: new Date(Date.now() - hours * HOUR) } });

  it("saves, resumes and clears a draft", async () => {
    const { shop, buyer } = await seed();
    await saveDraft({ id: buyer.id, shopId: shop.id }, [{ variantId: "v1", quantity: 12 }]);
    expect(await loadDraft(buyer.id)).toEqual([{ variantId: "v1", quantity: 12 }]);
    await saveDraft({ id: buyer.id, shopId: shop.id }, []); // emptied: nothing to remind about
    expect(await loadDraft(buyer.id)).toEqual([]);
    await saveDraft({ id: buyer.id, shopId: shop.id }, [{ variantId: "v1", quantity: 1 }]);
    await clearDraft(buyer.id);
    expect(await prisma.quoteDraft.count()).toBe(0);
  });

  it("reminds once after the quiet period, with a sign-in link back to the draft and the store as reply-to", async () => {
    const { shop, buyer } = await seed("STARTER");
    await saveDraft({ id: buyer.id, shopId: shop.id }, [{ variantId: "v1", quantity: 12 }, { variantId: "v2", quantity: 3 }]);
    expect(await remindAbandonedDrafts(DOMAIN, "https://app.example.com")).toBe(0); // too soon
    await age(buyer.id, 25);
    expect(await remindAbandonedDrafts(DOMAIN, "https://app.example.com")).toBe(1);
    const mail = outbox[0];
    expect([mail.to, mail.replyTo, mail.subject]).toEqual(["dana@draft.example", "owner@draft.example", "Your quote request to Draft Supply isn’t sent yet"]);
    expect(mail.text).toContain("(2 items)");
    expect(new URL(mail.text!.match(/https:\/\/app\.example\.com\/portal\/auth\?\S+/)![0]).searchParams.get("next")).toBe("/portal/quotes/new");
    // Starter: one reminder at most, however long it waits.
    await prisma.quoteDraft.updateMany({ data: { lastRemindedAt: new Date(Date.now() - 200 * HOUR) } });
    await age(buyer.id, 200);
    expect(await remindAbandonedDrafts(DOMAIN, "https://app.example.com")).toBe(0);
  });

  it("Growth allows a second reminder, after another quiet period", async () => {
    const { shop, buyer } = await seed("GROWTH");
    await saveDraft({ id: buyer.id, shopId: shop.id }, [{ variantId: "v1", quantity: 1 }]);
    await age(buyer.id, 25);
    expect(await remindAbandonedDrafts(DOMAIN, "https://app.example.com")).toBe(1);
    expect(await remindAbandonedDrafts(DOMAIN, "https://app.example.com")).toBe(0); // not again straight away
    await prisma.quoteDraft.updateMany({ data: { lastRemindedAt: new Date(Date.now() - 25 * HOUR) } });
    await age(buyer.id, 25);
    expect(await remindAbandonedDrafts(DOMAIN, "https://app.example.com")).toBe(1);
    await prisma.quoteDraft.updateMany({ data: { lastRemindedAt: new Date(Date.now() - 25 * HOUR) } });
    await age(buyer.id, 25);
    expect(await remindAbandonedDrafts(DOMAIN, "https://app.example.com")).toBe(0); // two at most
  });

  it("respects the store's switch and the plan's quote limit, and counts only delivered reminders", async () => {
    const { shop, buyer, company } = await seed("FREE");
    await saveDraft({ id: buyer.id, shopId: shop.id }, [{ variantId: "v1", quantity: 1 }]);
    await age(buyer.id, 30);
    // Free plan at its 10-quote limit: no reminder (the buyer couldn't get an answer).
    for (let i = 0; i < 10; i++) await prisma.quote.create({ data: { companyId: company.id, buyerId: buyer.id, expiresAt: new Date(Date.now() + 9e8) } });
    expect(await remindAbandonedDrafts(DOMAIN, "https://app.example.com")).toBe(0);
    await prisma.quote.deleteMany({});
    // Switched off by the store.
    await prisma.followupPolicy.create({ data: { shopId: shop.id, cadenceDays: [3], draftReminders: false } });
    expect(await remindAbandonedDrafts(DOMAIN, "https://app.example.com")).toBe(0);
    await prisma.followupPolicy.update({ where: { shopId: shop.id }, data: { draftReminders: true } });
    // A failed send isn't counted, so it's tried again.
    setMailTransport(async () => {
      throw new Error("Inactive recipient");
    });
    expect(await remindAbandonedDrafts(DOMAIN, "https://app.example.com")).toBe(0);
    expect((await prisma.quoteDraft.findFirstOrThrow()).remindersSent).toBe(0);
  });

  it("GDPR: the export includes the draft; redact removes it", async () => {
    const { shop, buyer } = await seed();
    await saveDraft({ id: buyer.id, shopId: shop.id }, [{ variantId: "v1", quantity: 4 }]);
    const exported = await collectCustomerData(DOMAIN, { email: "dana@draft.example" });
    expect(exported.buyers[0].quoteDraft?.lines).toEqual([{ variantId: "v1", quantity: 4 }]);
    await redactCustomer(DOMAIN, { email: "dana@draft.example" });
    expect(await prisma.quoteDraft.count()).toBe(0);
  });
});
