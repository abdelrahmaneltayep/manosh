import { useEffect, useState } from "react";
import { useFetcher } from "@remix-run/react";
import { Banner, BlockStack, Button, Card, DataTable, InlineStack, Text, TextField } from "@shopify/polaris";
import { DraftedByClaude } from "./DraftedByClaude";
import { proposalChanges, SETUP_REQUEST_MAX, type CurrentSetup, type SetupProposal, type SetupUndo } from "../lib/setup-assistant";

type ProposeData =
  | { intent: "propose"; ok: true; proposal: SetupProposal; current: CurrentSetup; blocked: string | null; editorUrl: string | null; remaining: number }
  | { intent: "propose"; ok: false; error: string; upgrade?: boolean };
type ApplyData = { intent: "apply"; ok: true; message: string; undo: SetupUndo } | { intent: "apply" | "undo"; ok: false; error: string } | { intent: "undo"; ok: true; message: string };

/**
 * Home › Set up with Claude (Phase 5, 3.3). The merchant types a request;
 * Claude proposes one change and shows the exact settings. Nothing is saved
 * until Apply, and Apply offers Undo. Every setting also has its own screen.
 */
export function SetupAssistantCard() {
  const ask = useFetcher<ProposeData>();
  const act = useFetcher<ApplyData>();
  const [request, setRequest] = useState("");
  const [applied, setApplied] = useState<{ message: string; undo: SetupUndo | null } | null>(null);
  const asking = ask.state !== "idle";
  const acting = act.state !== "idle";
  const result = ask.data;

  // A new proposal clears the last applied note; an apply or undo result shows its own.
  useEffect(() => setApplied(null), [result]);
  useEffect(() => {
    const d = act.data;
    if (!d || !d.ok) return;
    setApplied(d.intent === "apply" ? { message: d.message, undo: d.undo } : { message: d.message, undo: null });
  }, [act.data]);

  const propose = () => ask.submit({ intent: "propose", request }, { method: "post", action: "/app/setup-assistant" });
  const proposal = result && result.ok ? result.proposal : null;
  const changes = result && result.ok ? proposalChanges(result.proposal, result.current) : [];
  const actError = act.data && !act.data.ok ? act.data.error : null;

  return (
    <Card>
      <BlockStack gap="300">
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">Set up with Claude</Text>
          <Text as="p" tone="subdued">
            Say what you want, like “hide prices for logged-out visitors” or “quotes should stay open 30 days”. Claude proposes the change and nothing is saved until you apply it.
          </Text>
        </BlockStack>
        <TextField
          label="What would you like to set up?"
          labelHidden
          value={request}
          onChange={setRequest}
          autoComplete="off"
          maxLength={SETUP_REQUEST_MAX}
          placeholder="Hide prices for guests on the Wholesale collection"
          connectedRight={
            <Button onClick={propose} loading={asking} disabled={!request.trim() || asking}>
              ✦ Propose
            </Button>
          }
        />
        {result && !result.ok && (
          <Banner tone={result.upgrade ? "info" : "warning"} action={result.upgrade ? { content: "Compare plans", url: "/app/plans" } : undefined}>
            <p>{result.error}</p>
          </Banner>
        )}
        {proposal && (
          <DraftedByClaude>
            <BlockStack gap="300">
              <Text as="p">{proposal.summary}</Text>
              {changes.length > 0 && (
                <DataTable
                  columnContentTypes={["text", "text", "text"]}
                  headings={["Setting", "Now", "After you apply"]}
                  rows={changes.map((c) => [c.setting, c.from ?? "—", c.to])}
                />
              )}
              {result && result.ok && result.blocked && <Banner tone="info" action={{ content: "Compare plans", url: "/app/plans" }}><p>{result.blocked}</p></Banner>}
              {actError && <Banner tone="critical"><p>{actError}</p></Banner>}
              {applied ? (
                <Banner tone="success" title={applied.message} action={applied.undo ? { content: "Undo", loading: acting, onAction: () => act.submit({ intent: "undo", undo: JSON.stringify(applied.undo) }, { method: "post", action: "/app/setup-assistant" }) } : undefined} />
              ) : (
                <InlineStack gap="200">
                  {changes.length > 0 && !(result && result.ok && result.blocked) && (
                    <Button variant="primary" loading={acting} onClick={() => act.submit({ intent: "apply", proposal: JSON.stringify(proposal) }, { method: "post", action: "/app/setup-assistant" })}>
                      Apply
                    </Button>
                  )}
                  {proposal.kind === "add_block" && result && result.ok && result.editorUrl && (
                    <Button variant="primary" url={result.editorUrl} target="_blank" accessibilityLabel="Open the theme editor in a new tab with the block ready to place">
                      Open theme editor
                    </Button>
                  )}
                </InlineStack>
              )}
              {result && result.ok && <Text as="p" tone="subdued" variant="bodySm">{`${result.remaining} requests left this month.`}</Text>}
            </BlockStack>
          </DraftedByClaude>
        )}
      </BlockStack>
    </Card>
  );
}
