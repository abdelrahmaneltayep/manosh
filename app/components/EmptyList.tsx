import type { ReactNode } from "react";
import { BlockStack, Box, Button, Text } from "@shopify/polaris";

interface EmptyAction {
  content: string;
  url?: string;
  onAction?: () => void;
  disabled?: boolean;
  loading?: boolean;
}

/**
 * The app's one empty state (slice 12): a heading, one line on what to do, and
 * one action. No illustration: the generic grey placeholder image said nothing,
 * and Polaris's EmptyState always draws one.
 */
export function EmptyList({ heading, action, children }: { heading: string; action?: EmptyAction; children?: ReactNode }) {
  return (
    <Box paddingBlock="1000" paddingInline="400">
      <BlockStack gap="300" inlineAlign="center">
        <Text as="h2" variant="headingMd" alignment="center">
          {heading}
        </Text>
        {children && (
          <Box maxWidth="32rem">
            {/* A div, since callers pass <p> children (not valid inside Text's span). */}
            <div style={{ textAlign: "center", color: "var(--p-color-text-secondary)" }}>{children}</div>
          </Box>
        )}
        {action && (
          <Button variant="primary" url={action.url} onClick={action.onAction} disabled={action.disabled} loading={action.loading}>
            {action.content}
          </Button>
        )}
      </BlockStack>
    </Box>
  );
}
