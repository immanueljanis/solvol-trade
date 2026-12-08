/** An error with the HTTP status and the extra fields the client gets. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

/** An RPC rate limit, also inside the text web3.js wraps around it ("failed to get recent blockhash: Error: 429 ..."). */
const RATE_LIMIT = /\b429\b|too many requests/i;

/**
 * The HTTP error the client gets for anything a route throws. An HttpError goes out as it is. An RPC rate limit (the
 * public devnet RPC answers 429 under load, also after the retries in chain.ts) becomes 503. Any other error becomes 500
 * with a fixed message: its text can hold the RPC URL with an API key or program internals, so only the server log
 * gets it.
 */
export function asHttpError(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  const message = e instanceof Error ? e.message : String(e);
  if (RATE_LIMIT.test(message)) return new HttpError(503, "The devnet RPC is busy. Try again in a few seconds.");
  return new HttpError(500, "The server could not do this. Try again.");
}
