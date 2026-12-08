/** The markets of the app, in the order of the market picker. */
export type Mk = "live" | "jup" | "jto";

/** The ticker and the asset of each market. */
export const MARKETS: Record<Mk, { ticker: string; asset: string }> = {
  live: { ticker: "SOL-VOL", asset: "SOL" },
  jup: { ticker: "JUP-VOL", asset: "JUP" },
  jto: { ticker: "JTO-VOL", asset: "JTO" },
};

/** Whether a URL value names a market. */
export const isMk = (s: string | null): s is Mk => s !== null && Object.hasOwn(MARKETS, s);
