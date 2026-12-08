/** An error with the HTTP status and the extra fields the client gets. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

/**
 * The HTTP error for anything a route throws. An RPC rate limit (the public devnet RPC answers 429 under load, also
 * after the retries in chain.ts) becomes 503 with a plain message, so the web app shows that and not the RPC's JSON.
 */
export function asHttpError(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  const message = e instanceof Error ? e.message : String(e);
  if (message.startsWith("429")) return new HttpError(503, "The devnet RPC is busy. Try again in a few seconds.");
  return new HttpError(500, message.slice(0, 300));
}
