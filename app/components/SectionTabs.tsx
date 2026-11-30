import { useNavigate, useRouteLoaderData } from "@remix-run/react";
import { Box, Button, ButtonGroup, Tabs } from "@shopify/polaris";
import { SECTION_GROUPS, GROUP_OF_TAB, TAB_OF_PAGE, openPages, tabPages, tabUrl, type NavFlags } from "../lib/nav";
import type { PlanHandle } from "../lib/billing-v3";

/**
 * In-page tab bar for the merged information architecture (NAV-MIGRATION.md,
 * slice 11): seven nav parents, each with its tabs, and a tab may hold several
 * pages. Rendered INSIDE each page's own <Page> (right under <TitleBar>), so
 * every page keeps its own loader, action, primary action and ErrorBoundary.
 *
 * Tabs, pages and flags come from lib/nav.ts, the same source as the left nav,
 * so a tab never links to a route that 404s. A page outside the store's plan
 * leaves the bar (the section's locked-feature card lists it), unless it's the
 * page that's open. Selection is URL-driven; Polaris handles aria and keyboard.
 *
 * This is the app's one tab component. A tab with `subnav` adds a segmented
 * switch between its pages (Price lists · Catalogs · Catalog sharing).
 */
export function SectionTabs({ active }: { active: string }) {
  const navigate = useNavigate();
  const shell = useRouteLoaderData("routes/app") as { nav?: NavFlags; plan?: PlanHandle } | undefined;
  const flags = shell?.nav;
  const plan = shell?.plan;

  const group = GROUP_OF_TAB[active];
  const activeTab = TAB_OF_PAGE[active];
  const tabs = (group ? SECTION_GROUPS[group] : [])
    .map((t) => ({ tab: t, url: t.id === activeTab ? t.url : openPages(t, flags, plan)[0]?.url ?? null }))
    .filter((t) => t.tab.id === activeTab || t.url);

  const current = tabs.find((t) => t.tab.id === activeTab)?.tab;
  const subPages = current?.subnav
    ? tabPages(current).filter((p) => p.id === active || openPages(current, flags, plan).some((o) => o.id === p.id))
    : [];

  if (tabs.length <= 1 && subPages.length <= 1) return null; // nothing to switch between

  return (
    <div style={{ marginBottom: "var(--p-space-400)" }}>
      {tabs.length > 1 && (
        <Tabs
          tabs={tabs.map(({ tab }) => ({ id: tab.id, content: tab.label, accessibilityLabel: tab.label, panelID: `${tab.id}-panel` }))}
          selected={Math.max(0, tabs.findIndex((t) => t.tab.id === activeTab))}
          onSelect={(i) => {
            const t = tabs[i];
            navigate((t.tab.id === activeTab ? tabUrl(t.tab, flags, plan) : t.url) ?? t.tab.url);
          }}
          fitted={tabs.length <= 4}
        />
      )}
      {subPages.length > 1 && (
        <Box paddingBlockStart="300">
          <ButtonGroup variant="segmented">
            {subPages.map((p) => (
              <Button key={p.id} pressed={p.id === active} onClick={() => navigate(p.url)} accessibilityLabel={p.label}>
                {p.label}
              </Button>
            ))}
          </ButtonGroup>
        </Box>
      )}
    </div>
  );
}
