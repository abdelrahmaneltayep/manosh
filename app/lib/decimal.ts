// Exact decimal money addition. Money is never a float: the fractional digits
// are aligned and the amounts added as integers. Pure and client-safe.

/** Exact addition of two non-negative decimal money strings (e.g. "1234.56"). */
export function addDecimal(a: string, b: string): string {
  const [ai, afRaw = ""] = String(a).split(".");
  const [bi, bfRaw = ""] = String(b).split(".");
  const scale = Math.max(afRaw.length, bfRaw.length);
  const an = BigInt((ai || "0") + afRaw.padEnd(scale, "0"));
  const bn = BigInt((bi || "0") + bfRaw.padEnd(scale, "0"));
  const sum = (an + bn).toString();
  if (scale === 0) return sum;
  const padded = sum.padStart(scale + 1, "0");
  const cut = padded.length - scale;
  return `${padded.slice(0, cut)}.${padded.slice(cut)}`;
}

/** Compare two non-negative decimal strings exactly: -1, 0 or 1. */
export function compareDecimal(a: string, b: string): -1 | 0 | 1 {
  const [ai, afRaw = ""] = String(a).split(".");
  const [bi, bfRaw = ""] = String(b).split(".");
  const scale = Math.max(afRaw.length, bfRaw.length);
  const an = BigInt((ai || "0") + afRaw.padEnd(scale, "0"));
  const bn = BigInt((bi || "0") + bfRaw.padEnd(scale, "0"));
  return an < bn ? -1 : an > bn ? 1 : 0;
}
