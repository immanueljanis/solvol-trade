import { PublicKey } from "@solana/web3.js";
import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { devnet, key, send } from "../src/chain.js";
import { loadManifest } from "../src/manifest.js";
import { depositCollateral } from "../vendor/percolator/instructions.js";
import { parsePortfolio } from "../vendor/percolator/parsers.js";

const USDC = 1_000_000n;
/**
 * Whole test USDC to add to the maker portfolio: `pnpm exec tsx scripts/fund-maker.ts 900000`. The maker key is the
 * mint authority of the test USDC, so the script mints it first. Test USDC has no value.
 */
const amount = BigInt(process.argv[2] ?? "0") * USDC;
if (amount <= 0n) throw new Error("usage: pnpm exec tsx scripts/fund-maker.ts <whole USDC>");

const conn = await devnet();
const maker = key("maker");
const m = loadManifest();
const P = new PublicKey(m.percolator);
const mint = new PublicKey(m.mint!);
const portfolio = new PublicKey(m.maker!.portfolio!);

/** The maker portfolio's capital in USDC and the markets it holds a leg on. */
async function status(): Promise<string> {
  const p = parsePortfolio((await conn.getAccountInfo(portfolio, "confirmed"))!.data as Buffer);
  return `capital ${Number(p.capital) / 1e6} USDC, legs on ${p.legs.map((l) => l.market.toBase58()).join(", ") || "no market"}`;
}

console.log(`maker before: ${await status()}`);
const ata = await getOrCreateAssociatedTokenAccount(conn, maker, mint, maker.publicKey);
if (ata.amount < amount) await mintTo(conn, maker, mint, ata.address, maker, amount - ata.amount);
await send(conn, maker, [
  depositCollateral(P, { dex: new PublicKey(m.dex!), mint, vault: new PublicKey(m.vault!) }, { portfolio, depositor: maker.publicKey, sourceToken: ata.address, amount }),
]);
console.log(`maker after: ${await status()}`);
