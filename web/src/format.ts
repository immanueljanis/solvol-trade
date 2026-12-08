const usd = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n1 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1,234.50 */
export const fmtUsd = (x: number) => usd.format(x);
/** 61.2 */
export const fmtVol = (x: number) => n1.format(x);
/** 12.34 */
export const fmt2 = (x: number) => n2.format(x);
/** +12.34 or −12.34 with a real minus sign. */
export const fmtSigned = (x: number) => `${x >= 0 ? "+" : "−"}${usd.format(Math.abs(x))}`;
/** The plain-word band of an index value. */
export function band(index: number): "Calm" | "Normal" | "Shaky" | "Quake" {
  if (index < 50) return "Calm";
  if (index < 80) return "Normal";
  if (index < 120) return "Shaky";
  return "Quake";
}
/** A devnet explorer link for a transaction signature. */
export const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

/** True when funding rounds to 0.00% per 8 hours (under 0.5 bps), or nobody pays: the views then show no payer. */
export const noFunding = (f: { payer: string; bpsPer8h: number }) => f.payer === "none" || f.bpsPer8h < 0.5;
