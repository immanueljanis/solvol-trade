/** The markets of the app, in the order of the market switch. */
export type Mk = "live" | "jup" | "jto" | "replay";

/** The ticker, the asset and the switch label of each market. The replay market plays past SOL hours again. */
export const MARKETS: Record<Mk, { ticker: string; asset: string; tab: string }> = {
  live: { ticker: "SOL-VOL", asset: "SOL", tab: "SOL" },
  jup: { ticker: "JUP-VOL", asset: "JUP", tab: "JUP" },
  jto: { ticker: "JTO-VOL", asset: "JTO", tab: "JTO" },
  replay: { ticker: "SOL-VOL", asset: "SOL", tab: "Replay" },
};

/** Whether a URL value names a market. */
export const isMk = (s: string | null): s is Mk => s !== null && Object.hasOwn(MARKETS, s);
