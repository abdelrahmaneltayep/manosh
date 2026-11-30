import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { readPostedProposal, readPostedUndo } from "../lib/setup-assistant";
import { applySetupChange, proposeSetupChange, undoSetupChange } from "../services/setup-assistant.server";

/**
 * The setup assistant's actions (Home card). propose: Claude suggests one change,
 * nothing is saved. apply: the merchant clicked Apply. undo: put it back.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  if (intent === "propose") {
    return { intent, ...(await proposeSetupChange({ shopDomain: session.shop, admin, request: String(form.get("request") ?? "") })) };
  }
  const json = (name: string) => {
    try {
      return JSON.parse(String(form.get(name) ?? "null"));
    } catch {
      return null;
    }
  };
  if (intent === "apply") {
    const proposal = readPostedProposal(json("proposal"));
    if (!proposal) return { intent, ok: false as const, error: "This change can’t be applied. Ask again." };
    return { intent, ...(await applySetupChange(session.shop, proposal)) };
  }
  if (intent === "undo") {
    const undo = readPostedUndo(json("undo"));
    if (!undo) return { intent, ok: false as const, error: "There’s nothing to undo." };
    const done = await undoSetupChange(session.shop, undo);
    return done.ok ? { intent, ok: true as const, message: done.message } : { intent, ok: false as const, error: done.message };
  }
  return { intent, ok: false as const, error: "Unknown action." };
};

export const loader = () => new Response("Not found", { status: 404 });
