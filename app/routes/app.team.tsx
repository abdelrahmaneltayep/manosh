import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { Badge, Banner, BlockStack, Box, Button, Card, Divider, InlineStack, Page, Text, TextField } from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { getShopSettings } from "../services/settings.server";
import { listSeats, canAddSeat, addStaffSeat, removeSeat } from "../services/staff-seats.server";
import { PLAN_LIMITS } from "../lib/billing";
import { upgradeUrl } from "../lib/upgrade";
import { SectionTabs } from "../components/SectionTabs";
import { ConfirmAction } from "../components/ConfirmAction";
import { LockedFeatures } from "../components/LockedFeatures";

/**
 * Settings › Team (slice 11): staff seats and invites. Sales reps open under
 * the same tab (/app/reps). Moved here from Settings › General.
 */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const settings = await getShopSettings(session.shop);
  if (!settings) return { seatUsage: null, seats: [], growthSeats: PLAN_LIMITS.growth.seatCap };
  const [allowance, seats] = await Promise.all([canAddSeat(settings.id), listSeats(settings.id)]);
  return {
    seatUsage: { used: allowance.used, cap: allowance.cap, allowed: allowance.allowed },
    seats: seats.map((s) => ({ id: s.id, email: s.email })),
    growthSeats: PLAN_LIMITS.growth.seatCap,
  };
};

type ActionResult = { ok: true; message: string } | { ok: false; error: string };

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionResult> => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const settings = await getShopSettings(session.shop);
  if (!settings) return { ok: false, error: "Your store isn’t set up yet." };
  if (intent === "seat-remove") {
    await removeSeat(settings.id, String(form.get("seatId") ?? ""));
    return { ok: true, message: "Seat removed." };
  }
  if (intent === "seat-invite") {
    const result = await addStaffSeat(settings.id, String(form.get("email") ?? ""));
    return result.ok ? { ok: true, message: `Added ${result.seat.email} to your team.` } : { ok: false, error: result.error };
  }
  return { ok: false, error: "Unknown action." };
};

export default function Team() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const submitting = navigation.state === "submitting";
  const [seatEmail, setSeatEmail] = useState("");

  return (
    <Page>
      <TitleBar title="Team" />
      <SectionTabs active="team" />
      <BlockStack gap="400">
        {data.seatUsage && (
          <Card>
            <BlockStack gap="300">
              <InlineStack align="space-between" blockAlign="center">
                <BlockStack gap="100">
                  <Text as="h2" variant="headingMd">Teammates</Text>
                  <Text as="p" tone="subdued" variant="bodySm">Staff who can manage quotes in Mannon.</Text>
                </BlockStack>
                <Badge tone={data.seatUsage.allowed ? undefined : "attention"}>
                  {`${data.seatUsage.used} of ${data.seatUsage.cap} seats used`}
                </Badge>
              </InlineStack>

              {actionData?.ok === false && <Banner tone="warning"><p>{actionData.error}</p></Banner>}
              {actionData?.ok === true && <Banner tone="success"><p>{actionData.message}</p></Banner>}

              {data.seats.length === 0 ? (
                <Text as="p" tone="subdued" variant="bodyMd">
                  No teammates yet. Add someone who helps manage quotes.
                </Text>
              ) : (
                <BlockStack gap="0">
                  {data.seats.map((seat, i) => (
                    <div key={seat.id}>
                      {i > 0 && <Divider />}
                      <Box paddingBlock="200">
                        <InlineStack align="space-between" blockAlign="center">
                          <Text as="span" variant="bodyMd">{seat.email}</Text>
                          <ConfirmAction
                            label="Remove"
                            variant="plain"
                            title={`Remove ${seat.email}?`}
                            message="They lose access to Mannon right away. You can add them again later."
                            confirmLabel="Remove teammate"
                            fields={{ intent: "seat-remove", seatId: seat.id }}
                          />
                        </InlineStack>
                      </Box>
                    </div>
                  ))}
                </BlockStack>
              )}

              {data.seatUsage.allowed ? (
                <Form method="post">
                  <input type="hidden" name="intent" value="seat-invite" />
                  <InlineStack gap="200" blockAlign="end" wrap>
                    <Box minWidth="18rem">
                      <TextField
                        label="Teammate’s email address"
                        type="email"
                        name="email"
                        value={seatEmail}
                        onChange={setSeatEmail}
                        autoComplete="email"
                        placeholder="teammate@yourstore.com"
                      />
                    </Box>
                    <Button submit loading={submitting && navigation.formData?.get("intent") === "seat-invite"}>Add teammate</Button>
                  </InlineStack>
                </Form>
              ) : (
                <Banner tone="info" title="All seats are in use" action={{ content: "See plans", url: upgradeUrl("growth") }}>
                  <p>
                    Your plan includes {data.seatUsage.cap} seat{data.seatUsage.cap === 1 ? "" : "s"}. Growth includes up to{" "}
                    {data.growthSeats}.
                  </p>
                </Banner>
              )}
            </BlockStack>
          </Card>
        )}
        <LockedFeatures group="settings" />
      </BlockStack>
    </Page>
  );
}

export function ErrorBoundary() {
  return (
    <Page>
      <TitleBar title="Team" />
      <Banner tone="critical" title="We couldn’t load your team" action={{ content: "Try again", url: "/app/team" }}>
        <p>Your teammates still have access. Reload the page, and if this keeps happening contact Mannon support.</p>
      </Banner>
    </Page>
  );
}
