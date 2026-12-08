import { Keypair, Transaction } from "@solana/web3.js";

/**
 * End-to-end check of the desk API on devnet with a fresh test wallet, the same calls the web app makes: faucet,
 * deposit, open 1 unit short VOL on the live market (its entry must be known), close it, withdraw the free collateral. Each step waits until
 * /api/account shows its effect, and the script exits with an error when a step does not show in 90 s.
 * Run with the server up: pnpm exec tsx scripts/e2e.ts
 */
const BASE = process.env.API ?? "http://localhost:8787";
const wallet = Keypair.generate();
const owner = wallet.publicKey.toBase58();

type Account = { usdc: number; portfolio: null | { capital: number; equity: number; free: number; positions: { market: string; side: string; qty: number; entry: number | null }[] } };

/** Calls the API and returns its JSON, or throws with the server's error. */
async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + path, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new Error(`${path}: ${JSON.stringify(json)}`);
  return json as T;
}

/** Builds a desk transaction, signs it as the test wallet and relays it. */
async function signed(path: string, body: Record<string, unknown>): Promise<void> {
  const { tx } = await call<{ tx: string }>(path, { owner, ...body });
  const t = Transaction.from(Buffer.from(tx, "base64"));
  t.partialSign(wallet);
  const { signature } = await call<{ signature: string }>("/api/send", { tx: t.serialize().toString("base64") });
  console.log(`${path} ${JSON.stringify(body)} -> ${signature}`);
}

/**
 * Polls the account every 2 s until the check holds, for at most 90 s. A failed poll (the devnet RPC limit) counts as
 * "not yet", as in the web app, and the timeout error shows the last answer or error.
 */
async function until(label: string, ok: (a: Account) => boolean): Promise<Account> {
  const end = Date.now() + 90_000;
  let last: unknown;
  for (;;) {
    try {
      const a = await call<Account>(`/api/account?owner=${owner}`);
      if (ok(a)) {
        console.log(`ok: ${label}`, JSON.stringify({ usdc: a.usdc, capital: a.portfolio?.capital, equity: a.portfolio?.equity, free: a.portfolio?.free, positions: a.portfolio?.positions }));
        return a;
      }
      last = a;
    } catch (e) {
      last = (e as Error).message;
      console.log(`poll failed, trying again: ${String(last).slice(0, 80)}`);
    }
    if (Date.now() > end) throw new Error(`timeout: ${label} ${JSON.stringify(last)}`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

console.log("test wallet", owner);
await call("/api/faucet", { owner });
await until("faucet credited", (a) => a.usdc >= 1000);
await signed("/api/tx/onboard", { amount: 500 });
await until("deposit in the portfolio", (a) => (a.portfolio?.capital ?? 0) >= 500);
await signed("/api/tx/trade", { m: "live", side: "short", close: false, qty: 1 });
await until("1 unit short open at a known entry, equity near the deposit", (a) => (a.portfolio?.equity ?? 0) > 495 && !!a.portfolio?.positions.some((p) => p.market === "live" && p.side === "short" && Math.abs(Math.abs(p.qty) - 1) < 1e-6 && p.entry !== null));
await signed("/api/tx/trade", { m: "live", side: "short", close: true, qty: 1 });
const closed = await until("position closed", (a) => a.portfolio?.positions.length === 0);
const amount = Math.floor(closed.portfolio!.free);
const before = closed.usdc;
await signed("/api/tx/withdraw", { amount });
await until(`withdrew ${amount} USDC`, (a) => a.usdc >= before + amount - 1e-6);
console.log("e2e passed");
