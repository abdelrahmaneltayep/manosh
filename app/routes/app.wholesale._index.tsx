import { EmptyList } from "../components/EmptyList";
import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { redirect } from "@remix-run/node";
import { Form, Link, useActionData, useFetcher, useLoaderData, useNavigation, useSubmit } from "@remix-run/react";
import {
  Page,
  Card,
  BlockStack,
  InlineStack,
  Text,
  Badge,
  Banner,
  Button,
  Box,
  TextField,
  Select,
  Divider,
  IndexTable,
  Modal,
} from "@shopify/polaris";
import { TitleBar, useAppBridge } from "@shopify/app-bridge-react";
import { ConfirmAction } from "../components/ConfirmAction";
import { authenticate } from "../shopify.server";
import { requireBilling } from "../services/billing.server";
import { getPlanLimits, GROWTH_PLAN } from "../lib/billing";
import { evaluateFormAllowance, formCapMessage, STATUS_LABELS } from "../lib/wholesale";
import {
  listForms,
  createForm,
  listApplications,
  decideApplication,
  issueApplicantSignInLink,
  WholesaleFormCapError,
} from "../services/wholesale.server";
import { formatDate } from "../lib/format";
import prisma from "../db.server";
import {
  claudeAccess,
  CLAUDE_TRIAL_ENDED_COPY,
  CLAUDE_UPGRADE_COPY,
  DRAFTED_BY_CLAUDE_TRUST,
  type ClaudeAccess,
} from "../config/plans";
import { requireClaudeAccess } from "../services/claude-access.server";
import { draftDecisionNote, isWholesaleDecision } from "../services/wholesale-ai.server";
import { UpgradeToClaude } from "../components/UpgradeToClaude";
import { upgradeUrl } from "../lib/upgrade";
import { emailDeliveryEnabled } from "../services/mailer.server";
import { emailCopy } from "../lib/email-delivery";
import { useEmailDelivery } from "../lib/use-email-delivery";
import { CopyPanel } from "../components/CopyPanel";
import { CompanyCapError } from "../services/plan-limits.server";

const IS_TEST = process.env.NODE_ENV !== "production";
const ENABLED = () => process.env.MANNON_FF_WHOLESALE_REG === "true";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, billing } = await authenticate.admin(request);
  if (!ENABLED()) throw new Response("Not found", { status: 404 });
  const status = await requireBilling(billing, { isTest: IS_TEST });
  const cap = getPlanLimits(status.plan).wholesaleFormCap;

  const [forms, applications] = await Promise.all([
    listForms(session.shop),
    listApplications(session.shop),
  ]);
  const allowance = evaluateFormAllowance(forms.length, cap);
  const appUrl = process.env.SHOPIFY_APP_URL || new URL(request.url).origin;
  const shopRow = await prisma.shop.findUnique({
    where: { shopifyDomain: session.shop },
    select: { plan: true, legacyPlan: true, claudeTrialStartedAt: true, claudeEnabled: true },
  });
  const access = claudeAccess(shopRow ?? { plan: "FREE" }, new Date());

  return {
    isGrowth: status.plan === GROWTH_PLAN,
    access,
    forms,
    applications: applications.map((a) => ({
      id: a.id,
      companyName: a.companyName,
      contactEmail: a.contactEmail,
      status: a.status,
      createdAt: a.createdAt,
    })),
    allowance: { allowed: allowance.allowed, used: allowance.used, cap: Number.isFinite(cap) ? cap : null },
    capMessage: formCapMessage(Number.isFinite(cap) ? cap : 1),
    publicUrl: `${appUrl}/apply/${session.shop}`,
  };
};

type ActionResult =
  | { ok: true; message?: string; draft?: { applicationId: string; decision: string; note: string }; copy?: { to: string; text: string }; link?: { to: string; url: string; expiresAt: string } }
  | { ok: false; error: string; upgrade?: boolean };

export const action = async ({ request }: ActionFunctionArgs): Promise<Response | ActionResult> => {
  const { session, billing } = await authenticate.admin(request);
  if (!ENABLED()) return { ok: false, error: "This feature isn’t available." };
  const status = await requireBilling(billing, { isTest: IS_TEST });
  const cap = getPlanLimits(status.plan).wholesaleFormCap;
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const baseUrl = process.env.SHOPIFY_APP_URL || new URL(request.url).origin;

  // --- F6 dual-mode: Claude drafts a decision note; merchant edits + sends -----
  if (intent === "ai-wholesale-note") {
    const { access } = await requireClaudeAccess(session.shop, { startTrialOnUse: true });
    if (!access.allowed) {
      return { ok: false, upgrade: true, error: access.reason === "trial-ended" ? CLAUDE_TRIAL_ENDED_COPY : CLAUDE_UPGRADE_COPY };
    }
    const id = String(form.get("applicationId") ?? "");
    const decision = String(form.get("decision") ?? "");
    if (!isWholesaleDecision(decision)) return { ok: false, error: "Pick a decision first." };
    const drafted = await draftDecisionNote(session.shop, id, decision);
    if (!drafted) return { ok: false, error: "That application is no longer available." };
    return { ok: true, draft: drafted };
  }

  try {
    if (intent === "create-form") {
      const created = await createForm(session.shop, String(form.get("name") ?? ""), cap);
      return redirect(`/app/wholesale/forms/${created.id}`);
    }
    if (intent === "applicant-link") {
      // Approved applicants (including auto-approved ones) get their sign-in
      // link from here while Mannon has no email sender connected.
      const link = await issueApplicantSignInLink(session.shop, String(form.get("applicationId") ?? ""), baseUrl);
      if (!link) return { ok: false, error: "That applicant isn’t approved yet, or their account couldn’t be found." };
      return { ok: true, link: { to: link.to, url: link.url, expiresAt: link.expiresAt.toISOString() } };
    }
    if (intent === "decide") {
      const id = String(form.get("applicationId") ?? "");
      const decision = String(form.get("decision") ?? "") as "APPROVED" | "REJECTED" | "MORE_INFO";
      const customNote = String(form.get("note") ?? "").trim() || undefined;
      const sentMessage = await decideApplication(session.shop, id, decision, session.shop, baseUrl, { customNote });
      const verb = decision === "APPROVED" ? "approved" : decision === "REJECTED" ? "rejected" : "marked for more info";
      // Not delivered (no sender connected): give the merchant the message to send.
      return sentMessage.sent
        ? { ok: true, message: `Application ${verb}.` }
        : { ok: true, message: `Application ${verb}.`, copy: { to: sentMessage.to, text: sentMessage.body } };
    }
    return { ok: false, error: "Unknown action." };
  } catch (error) {
    if (error instanceof WholesaleFormCapError) return { ok: false, error: formCapMessage(error.cap) };
    if (error instanceof CompanyCapError) return { ok: false, error: error.message };
    throw error;
  }
};

function statusTone(s: string) {
  return s === "APPROVED" ? "success" : s === "REJECTED" ? "critical" : s === "MORE_INFO" ? "attention" : "info";
}

const DECISION_OPTIONS = [
  { label: "Approve", value: "APPROVED" },
  { label: "Request more info", value: "MORE_INFO" },
  { label: "Decline", value: "REJECTED" },
];

/** Read-only, selectable link with a Copy button (keyboard + screen-reader friendly). */
function CopyLinkField({ label, value, helpText }: { label: string; value: string; helpText?: string }) {
  const shopify = useAppBridge();
  const [copied, setCopied] = useState(false);
  return (
    <TextField
      label={label}
      value={value}
      readOnly
      autoComplete="off"
      helpText={helpText}
      selectTextOnFocus
      connectedRight={
        <Button
          accessibilityLabel={`Copy ${label.toLowerCase()}`}
          onClick={async () => {
            try {
              await navigator.clipboard?.writeText(value);
              setCopied(true);
              shopify.toast.show("Link copied");
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </Button>
      }
    />
  );
}

function WholesaleReplyRow({
  app,
  access,
  divider,
}: {
  app: { id: string; companyName: string; contactEmail: string };
  access: ClaudeAccess;
  divider: boolean;
}) {
  const copy = emailCopy(useEmailDelivery());
  const draftFetcher = useFetcher<typeof action>();
  const drafting = draftFetcher.state !== "idle";
  const [decision, setDecision] = useState("APPROVED");
  const [note, setNote] = useState("");
  const d = draftFetcher.data;
  const draft = d && d.ok && d.draft && d.draft.applicationId === app.id ? d.draft : null;
  const draftErr = d && !d.ok ? d.error : null;

  return (
    <div>
      {divider && <Divider />}
      <Box paddingBlock="300">
        <BlockStack gap="200">
          <InlineStack gap="200" blockAlign="center" align="space-between" wrap>
            <InlineStack gap="200" blockAlign="center">
              <Text as="h3" variant="headingSm">{app.companyName}</Text>
              <Text as="span" tone="subdued" variant="bodySm">{app.contactEmail}</Text>
            </InlineStack>
            <InlineStack gap="200" blockAlign="end">
              <Select
                label={`Decision for ${app.companyName}`}
                labelHidden
                options={DECISION_OPTIONS}
                value={decision}
                onChange={setDecision}
              />
              {access.allowed && (
                <Button
                  size="slim"
                  disabled={drafting}
                  loading={drafting}
                  onClick={() => draftFetcher.submit({ intent: "ai-wholesale-note", applicationId: app.id, decision }, { method: "post" })}
                >
                  ✦ Draft with Claude
                </Button>
              )}
            </InlineStack>
          </InlineStack>

          {draftErr && <Banner tone="warning">{draftErr}</Banner>}
          {draft && (
            <Box background="bg-surface-secondary" borderRadius="200" padding="300">
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">{draft.note}</Text>
                <InlineStack gap="200">
                  <Button size="slim" variant="primary" onClick={() => setNote(draft.note)}>Use this</Button>
                </InlineStack>
                <InlineStack gap="200" blockAlign="center" wrap>
                  <Badge tone="info">✦ Drafted by Claude</Badge>
                  <Text as="span" variant="bodySm">{DRAFTED_BY_CLAUDE_TRUST}</Text>
                </InlineStack>
              </BlockStack>
            </Box>
          )}

          <Form method="post">
            <input type="hidden" name="intent" value="decide" />
            <input type="hidden" name="applicationId" value={app.id} />
            <input type="hidden" name="decision" value={decision} />
            <BlockStack gap="200">
              <TextField
                label="Note to applicant (optional)"
                name="note"
                value={note}
                onChange={setNote}
                multiline={2}
                autoComplete="off"
                helpText={copy.decisionHelp(access.allowed)}
              />
              <InlineStack>
                <Button size="slim" submit accessibilityLabel={`${copy.decisionAction} for ${app.companyName}`}>{copy.decisionAction}</Button>
              </InlineStack>
            </BlockStack>
          </Form>
        </BlockStack>
      </Box>
    </div>
  );
}

export default function WholesaleQueue() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const submit = useSubmit();
  const submitting = navigation.state === "submitting";
  const [name, setName] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const error = actionData && !actionData.ok ? actionData.error : null;
  const message = actionData && actionData.ok ? actionData.message : null;
  const copied = (actionData && actionData.ok ? actionData.copy : null) ?? null;
  const signInLink = (actionData && actionData.ok ? actionData.link : null) ?? null;
  const emailDelivery = useEmailDelivery();
  const copy = emailCopy(emailDelivery);
  const pending = data.applications.filter((a) => a.status === "PENDING");
  const respondable = data.applications.filter((a) => a.status === "PENDING" || a.status === "MORE_INFO");
  const hasPublished = data.forms.some((f) => f.published);
  const firstForm = data.forms[0];

  const createFirstForm = () => {
    const fd = new FormData();
    fd.set("intent", "create-form");
    fd.set("name", "Wholesale application");
    submit(fd, { method: "post" });
  };

  // Empty state: say why it's empty + the one action that fills it.
  const emptyState =
    data.forms.length === 0
      ? {
          heading: "Create your wholesale application form",
          body: "Buyers apply through a branded form, and you approve them here before they see your wholesale prices.",
          action: { content: "Create application form", onAction: createFirstForm, loading: submitting },
        }
      : !hasPublished
        ? {
            heading: "Publish your form to start receiving applications",
            body: "Your form is still a draft, so buyers can't apply yet.",
            action: firstForm ? { content: "Edit form", url: `/app/wholesale/forms/${firstForm.id}` } : undefined,
          }
        : {
            heading: "No applications yet",
            body: "Share your public form link below. New applications will land here for review.",
            action: undefined,
          };

  return (
    <Page
      backAction={{ content: "Buyers", url: "/app/buyers?view=pending" }}
      title="Applications and forms"
      primaryAction={
        data.allowance.allowed ? { content: "Add form", onAction: () => setCreateOpen(true) } : undefined
      }
    >
      <TitleBar title="Applications and forms" />
      <BlockStack gap="500">
        {error && <Banner tone="critical" title="Couldn’t complete that"><p>{error}</p></Banner>}
        {message && <Banner tone="success" title={message} />}
        {signInLink && (
          <CopyPanel
            title="Sign-in link ready"
            description={`Send this to ${signInLink.to}. It signs them in to your wholesale portal, works once and expires ${formatDate(signInLink.expiresAt)}.`}
            text={signInLink.url}
            toast="Sign-in link copied"
            copyLabel="Copy link"
          />
        )}
        {copied && (
          <CopyPanel
            title="Message for the applicant"
            description={`Mannon doesn’t notify applicants yet. Paste this into a message to ${copied.to}. If you approved them, it includes their sign-in link, which works once.`}
            text={copied.text}
            toast="Message copied"
            copyLabel="Copy message"
          />
        )}

        {/* 1. The job: review applications */}
        <Card padding="0">
          <Box padding="400">
            <BlockStack gap="100">
              <InlineStack align="space-between" blockAlign="center">
                <Text as="h2" variant="headingMd">Approval queue</Text>
                {pending.length > 0 && <Badge tone="attention">{`${pending.length} pending`}</Badge>}
              </InlineStack>
              <Text as="p" tone="subdued" variant="bodySm">
                {copy.applicationsIntro}
              </Text>
            </BlockStack>
          </Box>
          {data.applications.length === 0 ? (
            <EmptyList
              heading={emptyState.heading}
              action={emptyState.action}
            >
              <p>{emptyState.body}</p>
            </EmptyList>
          ) : (
            <IndexTable
              resourceName={{ singular: "application", plural: "applications" }}
              itemCount={data.applications.length}
              selectable={false}
              headings={[{ title: "Company" }, { title: "Contact" }, { title: "Received" }, { title: "Status" }, { title: "Decision" }]}
            >
              {data.applications.map((a, index) => (
                <IndexTable.Row id={a.id} key={a.id} position={index}>
                  <IndexTable.Cell>
                    <Text as="span" fontWeight="semibold">{a.companyName}</Text>
                  </IndexTable.Cell>
                  <IndexTable.Cell>{a.contactEmail}</IndexTable.Cell>
                  <IndexTable.Cell>{formatDate(a.createdAt)}</IndexTable.Cell>
                  <IndexTable.Cell>
                    <Badge tone={statusTone(a.status) as never}>{STATUS_LABELS[a.status as keyof typeof STATUS_LABELS] ?? a.status}</Badge>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    {a.status === "PENDING" || a.status === "MORE_INFO" ? (
                      <InlineStack gap="150" blockAlign="center">
                        <Form method="post">
                          <input type="hidden" name="intent" value="decide" />
                          <input type="hidden" name="applicationId" value={a.id} />
                          <input type="hidden" name="decision" value="APPROVED" />
                          <Button size="slim" submit accessibilityLabel={`Approve ${a.companyName}`}>Approve</Button>
                        </Form>
                        <Form method="post">
                          <input type="hidden" name="intent" value="decide" />
                          <input type="hidden" name="applicationId" value={a.id} />
                          <input type="hidden" name="decision" value="MORE_INFO" />
                          <Button size="slim" variant="plain" submit accessibilityLabel={`Request more info from ${a.companyName}`}>More info</Button>
                        </Form>
                        <ConfirmAction
                          label="Reject"
                          size="micro"
                          variant="plain"
                          title={`Reject ${a.companyName}?`}
                          message={copy.rejectConfirm}
                          confirmLabel="Reject application"
                          fields={{ intent: "decide", applicationId: a.id, decision: "REJECTED" }}
                        />
                      </InlineStack>
                    ) : a.status === "APPROVED" ? (
                      <Form method="post">
                        <input type="hidden" name="intent" value="applicant-link" />
                        <input type="hidden" name="applicationId" value={a.id} />
                        <Button size="slim" variant="plain" submit accessibilityLabel={`Copy a sign-in link for ${a.companyName}`}>Copy sign-in link</Button>
                      </Form>
                    ) : (
                      <Text as="span" tone="subdued" variant="bodySm">—</Text>
                    )}
                  </IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          )}
        </Card>

        {/* 1b. Same job, with a personal note (manual always works; Claude only pre-fills) */}
        {respondable.length > 0 && (
          <Card>
            <BlockStack gap="300">
              <BlockStack gap="100">
                <InlineStack gap="200" blockAlign="center">
                  <Text as="h2" variant="headingMd">Respond with a note</Text>
                  {data.access.state === "trial" && data.access.daysLeft != null && (
                    <Badge tone="attention">{`Claude trial · ${data.access.daysLeft} ${data.access.daysLeft === 1 ? "day" : "days"} left`}</Badge>
                  )}
                </InlineStack>
                <Text as="p" tone="subdued" variant="bodySm">
                  {emailDelivery
                    ? "Pick a decision and add a personal note. You review every note before it's sent."
                    : "Pick a decision and add a personal note. You get the finished message to copy."}
                </Text>
              </BlockStack>
              <BlockStack gap="0">
                {respondable.map((a, i) => (
                  <WholesaleReplyRow key={a.id} app={a} access={data.access as ClaudeAccess} divider={i > 0} />
                ))}
              </BlockStack>
              {!data.access.allowed && <UpgradeToClaude access={data.access as ClaudeAccess} upgradeUrl={upgradeUrl("growth")} />}
            </BlockStack>
          </Card>
        )}

        {/* 2. Create / manage the forms that feed the queue */}
        <Card>
          <BlockStack gap="300">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h2" variant="headingMd">Application forms</Text>
              <Badge tone={data.allowance.allowed ? undefined : "attention"}>
                {data.allowance.cap === null ? `${data.allowance.used} · unlimited` : `${data.allowance.used} / ${data.allowance.cap}`}
              </Badge>
            </InlineStack>

            {data.forms.length === 0 ? (
              <Text as="p" tone="subdued">
                You don't have a form yet. Create one, then publish it to get a public link.
              </Text>
            ) : (
              <BlockStack gap="0">
                {data.forms.map((f, i) => (
                  <div key={f.id}>
                    {i > 0 && <Box borderBlockStartWidth="025" borderColor="border" />}
                    <Box paddingBlock="200">
                      <InlineStack align="space-between" blockAlign="center">
                        <InlineStack gap="200" blockAlign="center">
                          <Link to={`/app/wholesale/forms/${f.id}`}>{f.name}</Link>
                          {f.isDefault && <Badge>Default</Badge>}
                          <Badge tone={f.published ? "success" : undefined}>{f.published ? "Published" : "Draft"}</Badge>
                        </InlineStack>
                        <Text as="span" tone="subdued" variant="bodySm">
                          {f.fieldCount} fields · {f.applicationCount} applications
                        </Text>
                      </InlineStack>
                    </Box>
                  </div>
                ))}
              </BlockStack>
            )}

            {hasPublished && (
              <CopyLinkField
                label="Public application link"
                value={data.publicUrl}
                helpText="Share this link on your site or in emails. Buyers apply here."
              />
            )}

            {!data.allowance.allowed && (
              <Banner tone="warning">
                <p>{data.capMessage}</p>
                <Box paddingBlockStart="200"><Button url={upgradeUrl("growth")} variant="primary">Upgrade to Growth</Button></Box>
              </Banner>
            )}
          </BlockStack>
        </Card>

        {/* Add a form in a dialog, so the page stays the queue and the list (slice 9, F6) */}
        <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add an application form">
          <Modal.Section>
            <Form method="post">
              <input type="hidden" name="intent" value="create-form" />
              <BlockStack gap="300">
                {error && <Banner tone="critical" title={error} />}
                <TextField
                  label="Form name"
                  name="name"
                  value={name}
                  onChange={setName}
                  autoComplete="off"
                  placeholder="e.g. Retailer application"
                  helpText="You add fields and publish it on the next screen."
                />
                <InlineStack>
                  <Button variant="primary" submit loading={submitting}>
                    Add form
                  </Button>
                </InlineStack>
              </BlockStack>
            </Form>
          </Modal.Section>
        </Modal>
      </BlockStack>
    </Page>
  );
}
