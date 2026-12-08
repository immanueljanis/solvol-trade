import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import type { AccountView } from "./api";
import { fmtSigned, fmtUsd } from "./format";

type Props = {
  account: AccountView | null;
  busy: string | null;
  onFaucet: () => void;
  onDeposit: (amount: number) => void;
  onWithdraw: (amount: number) => void;
};

/** Wallet connection, test USDC and the collateral account: faucet, deposit, equity, PnL and withdraw. */
export function AccountPanel({ account, busy, onFaucet, onDeposit, onWithdraw }: Props) {
  const { wallets, select, publicKey, disconnect, connecting } = useWallet();
  const [deposit, setDeposit] = useState("500");
  const [withdraw, setWithdraw] = useState("");
  const installed = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);

  if (!publicKey) {
    return (
      <section className="panel" aria-labelledby="acct-h">
        <h2 id="acct-h">Connect a devnet wallet</h2>
        {installed.length === 0 ? (
          <p className="empty">No Solana wallet found in this browser. Install Phantom or Solflare, switch it to devnet, then reload. You need no devnet SOL: the desk pays the fees.</p>
        ) : (
          <div className="wallets">
            {installed.map((w) => (
              <button key={w.adapter.name} className="btn ghost" onClick={() => select(w.adapter.name)} disabled={connecting}>
                <img src={w.adapter.icon} alt="" /> {connecting ? "Connecting…" : `Connect ${w.adapter.name}`}
              </button>
            ))}
            <p className="empty">No devnet SOL needed. The desk pays every fee.</p>
          </div>
        )}
      </section>
    );
  }

  const p = account?.portfolio;
  const short = `${publicKey.toBase58().slice(0, 4)}…${publicKey.toBase58().slice(-4)}`;
  return (
    <section className="panel" aria-labelledby="acct-h">
      <div className="row" style={{ paddingTop: 0 }}>
        <h2 id="acct-h" style={{ margin: 0 }}>Account</h2>
        <button className="chip" style={{ cursor: "pointer", background: "none" }} onClick={() => void disconnect()}>{short} · Disconnect</button>
      </div>
      <div className="row"><span>Test USDC in wallet</span><span className="num">{account ? fmtUsd(account.usdc) : "…"}</span></div>
      <button className="btn ghost" onClick={onFaucet} aria-busy={busy === "faucet"} disabled={busy !== null} style={{ margin: "6px 0 14px" }}>
        {busy === "faucet" ? "Minting…" : "Get 1,000 test USDC"}
      </button>
      {account && account.usdc > 0 && (
        <div className="field">
          <label htmlFor="dep">Deposit as collateral</label>
          <div style={{ display: "flex", gap: 8 }}>
            <div className="input" style={{ flex: 1 }}>
              <input id="dep" inputMode="decimal" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
              <span>USDC</span>
            </div>
            <button className="btn" style={{ width: "auto" }} onClick={() => onDeposit(Number(deposit))} disabled={busy !== null || !(Number(deposit) > 0 && Number(deposit) <= account.usdc)} aria-busy={busy === "deposit"}>
              {busy === "deposit" ? "Signing…" : "Deposit"}
            </button>
          </div>
        </div>
      )}
      {p ? (
        <>
          <div className="row"><span>Collateral</span><span className="num">{fmtUsd(p.capital)}</span></div>
          <div className="row"><span>Account value</span><span className="num">{fmtUsd(p.equity)}</span></div>
          <div className="row">
            <span>PnL since first deposit</span>
            <span className={`num ${p.pnl >= 0 ? "calm" : "red"}`}>{fmtSigned(p.pnl)} {p.pnl >= 0 ? "gain" : "loss"}</span>
          </div>
          <div className="row"><span>Free to withdraw</span><span className="num">{fmtUsd(p.free)}</span></div>
          <div className="field" style={{ marginTop: 10, marginBottom: 0 }}>
            <label htmlFor="wd">Withdraw</label>
            <div style={{ display: "flex", gap: 8 }}>
              <div className="input" style={{ flex: 1 }}>
                <input id="wd" inputMode="decimal" placeholder={fmtUsd(p.free)} value={withdraw} onChange={(e) => setWithdraw(e.target.value)} />
                <span>USDC</span>
              </div>
              <button className="btn ghost" style={{ width: "auto" }} onClick={() => onWithdraw(Number(withdraw || p.free))} disabled={busy !== null || p.free <= 0} aria-busy={busy === "withdraw"}>
                {busy === "withdraw" ? "Signing…" : "Withdraw"}
              </button>
            </div>
          </div>
        </>
      ) : (
        <p className="empty">Deposit test USDC to open your account. One signature creates it.</p>
      )}
    </section>
  );
}
