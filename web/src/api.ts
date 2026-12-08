import type { Mk } from "./markets";

export type Close = { t: number; c: number };
export type HistoryPoint = { t: number; slot: number; index: number; mark: number; fundingE6: number; fundingSign: 0 | 1 };
export type MarketView = {
  name: Mk;
  index: number;
  settled: number;
  mark: number;
  price?: number;
  priceTime?: number;
  lastClose: Close;
  error?: string;
  oracleAgeSlots: number;
  funding: { payer: "longs" | "shorts" | "none"; bpsPer8h: number };
  openInterest: number;
  makerNet: number;
  makerLimit: number;
  params: { imBps: number; mmBps: number; maxMoveBps: number; tradeFeeBps: number; maxFund8hBps: number };
  history: HistoryPoint[];
};
/**
 * An open position. `entry` is the average entry index of the owner's fills, and `unrealized` is the PnL from it,
 * before fees and funding. When the fills do not match the size on chain, `entry` is null and `unrealized` is the
 * chain's PnL that the engine has not settled into collateral yet.
 */
export type Position = { market: Mk; side: "long" | "short"; qty: number; mark: number; unrealized: number; entry: number | null };
export type AccountView = {
  owner: string;
  usdc: number;
  portfolio: null | { address: string; capital: number; equity: number; free: number; initialMargin: number; maintenanceMargin: number; pnl: number; positions: Position[] };
};

/** One trade the desk relayed, at the mark read right after it confirmed. */
export type Fill = { t: number; owner: string; market: Mk; side: "long" | "short"; close: boolean; qty: number; price: number; signature: string };
/** One wallet on the leaderboard: PnL is equity plus withdrawals minus deposits. */
export type LeaderRow = { owner: string; pnl: number; roi: number; equity: number; positions: { market: Mk; side: "long" | "short"; qty: number }[] };

/** An API refusal with the server's reason and extra fields (for example the largest size the maker accepts). */
export class ApiError extends Error {
  constructor(message: string, public extra: Record<string, unknown>) {
    super(message);
  }
}

/**
 * Calls the SolVol server and returns its JSON, or throws ApiError with the server's reason. A call that does not answer
 * within `ms` aborts with a TimeoutError, so one lost request cannot keep a button busy: 20 s for a read, 120 s for a
 * POST, which is longer than a desk transaction lives.
 */
export async function api<T>(path: string, body?: unknown, ms = body === undefined ? 20_000 : 120_000): Promise<T> {
  const signal = AbortSignal.timeout(ms);
  const res = await fetch(path, body === undefined ? { signal } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  const json = await res.json().catch((e: unknown) => {
    if (signal.aborted) throw e;
    return { error: `HTTP ${res.status}` };
  });
  if (!res.ok) {
    const { error, ...extra } = json as { error?: string };
    throw new ApiError(error ?? `HTTP ${res.status}`, extra);
  }
  return json as T;
}
