import { ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PORTFOLIO_SIZE, TRADE_MODE } from "../vendor/percolator/constants.js";
import { depositCollateral, initPortfolio, trade, withdrawCollateral, type VaultAccounts } from "../vendor/percolator/instructions.js";
import { withLegRefresh } from "../vendor/percolator/refresh.js";

/** The on-chain context every desk transaction needs. */
export type Desk = {
  conn: Connection;
  percolator: PublicKey;
  vault: VaultAccounts;
  maker: Keypair;
  makerPortfolio: PublicKey;
};

/** A transaction that the maker pays for and has signed, as base64, waiting for the user wallet's signature. */
export async function makerSigned(d: Desk, ixs: TransactionInstruction[], extra: Keypair[] = []): Promise<{ tx: string; makerSig: string; blockhash: string; lastValidBlockHeight: number }> {
  const { blockhash, lastValidBlockHeight } = await d.conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: d.maker.publicKey, blockhash, lastValidBlockHeight });
  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 800_000 }), ...ixs);
  tx.partialSign(d.maker, ...extra);
  return { tx: tx.serialize({ requireAllSignatures: false }).toString("base64"), makerSig: tx.signature!.toString("base64"), blockhash, lastValidBlockHeight };
}

/** The user's test USDC account. */
export const userAta = (d: Desk, owner: PublicKey) => getAssociatedTokenAddressSync(d.vault.mint, owner);

/** Mints test USDC to the owner's token account. The maker pays and signs alone. */
export function faucetIxs(d: Desk, owner: PublicKey, amount: bigint): TransactionInstruction[] {
  const ata = userAta(d, owner);
  return [
    createAssociatedTokenAccountIdempotentInstruction(d.maker.publicKey, ata, owner, d.vault.mint),
    createMintToInstruction(d.vault.mint, ata, d.maker.publicKey, amount),
  ];
}

/** Deposits into the owner's portfolio; when it has none, first creates one with a fresh account key (not kept). */
export async function onboardIxs(d: Desk, owner: PublicKey, amount: bigint, existing?: PublicKey): Promise<{ ixs: TransactionInstruction[]; signers: Keypair[]; portfolio: PublicKey }> {
  const deposit = (portfolio: PublicKey) => depositCollateral(d.percolator, d.vault, { portfolio, depositor: owner, sourceToken: userAta(d, owner), amount });
  if (existing) return { ixs: [deposit(existing)], signers: [], portfolio: existing };
  const pfl = Keypair.generate();
  const lamports = await d.conn.getMinimumBalanceForRentExemption(PORTFOLIO_SIZE);
  return {
    ixs: [
      SystemProgram.createAccount({ fromPubkey: d.maker.publicKey, newAccountPubkey: pfl.publicKey, lamports, space: PORTFOLIO_SIZE, programId: d.percolator }),
      initPortfolio(d.percolator, { dex: d.vault.dex, portfolio: pfl.publicKey, owner }),
      deposit(pfl.publicKey),
    ],
    signers: [pfl],
    portfolio: pfl.publicKey,
  };
}

/**
 * A bilateral trade between the user and the maker on one market, with every open leg refreshed in the same slot.
 * side is the user's side; open adds to it and close reduces it. The user buys when it opens a long or closes a short.
 * Mode NETTED lets each portfolio net the fill against what it already holds: modes OPEN and CLOSE need both sides to
 * add (or both to reduce), so they fail with invalidSide whenever the maker's inventory is on the other side.
 */
export async function tradeIxs(d: Desk, a: { market: PublicKey; owner: PublicKey; portfolio: PublicKey; side: "long" | "short"; close: boolean; qty: bigint }): Promise<TransactionInstruction[]> {
  const user = { pfl: a.portfolio, owner: a.owner };
  const maker = { pfl: d.makerPortfolio, owner: d.maker.publicKey };
  const userBuys = (a.side === "long") !== a.close;
  const [buyer, seller] = userBuys ? [user, maker] : [maker, user];
  const ix = trade(d.percolator, {
    dex: d.vault.dex, market: a.market, longPortfolio: buyer.pfl, longOwner: buyer.owner, shortPortfolio: seller.pfl, shortOwner: seller.owner,
    mode: TRADE_MODE.NETTED, qty: a.qty,
  });
  return (await withLegRefresh(d.conn, [ix], { percolator: d.percolator })).instructions;
}

/** Withdraws collateral to the owner's token account, with every open leg refreshed in the same slot. */
export async function withdrawIxs(d: Desk, owner: PublicKey, portfolio: PublicKey, amount: bigint): Promise<TransactionInstruction[]> {
  const ata = userAta(d, owner);
  const { instructions } = await withLegRefresh(d.conn, [withdrawCollateral(d.percolator, d.vault, { portfolio, owner, destToken: ata, amount })], { percolator: d.percolator });
  return [createAssociatedTokenAccountIdempotentInstruction(d.maker.publicKey, ata, owner, d.vault.mint), ...instructions];
}
