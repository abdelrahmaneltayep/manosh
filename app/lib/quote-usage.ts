// How the store's quote usage reads on Plan and Quotes. Over the limit, it
// never says "11 of 10": it names the limit and how far over the store is.
// (New storefront requests still arrive at the limit, so a store can pass it.)

export function quoteUsageLabel(used: number, cap: number | null): string {
  if (cap === null) return `${used} active quotes this month, no limit`;
  if (used > cap) return `${cap} of ${cap} quotes this month, ${used - cap} over the limit`;
  return `${used} of ${cap} quotes this month`;
}
