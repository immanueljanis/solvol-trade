import { useState } from "react";
import type { AccountView } from "./api";
import { fmtSigned, fmtUsd } from "./format";

type Props = {
  connected: boolean;
  account: AccountView | null;
  busy: string | null;
  onFaucet: () => void;
  onDeposit: (amount: number) => void;
  onWithdraw: (amount: number) => void;
};

/** The account block of the order column: test USDC, collateral, account value, PnL, deposit and withdraw. */
export function AccountPanel({ connected, account, busy, onFaucet, onDeposit, onWithdraw }: Props) {
  const [amount, setAmount] = useState("500");
  if (!connected) {
    return (
      <section aria-labelledby="acct-h" style={{ display: "grid", gap: 6 }}>
        <h2 id="acct-h" className="section-h">Account</h2>
        <p className="hint">Connect a wallet to get test USDC and open an account. You need no devnet SOL: the desk pays every fee.</p>
      </section>
    );
  }
  const p = account?.portfolio;
  const a = Number(amount) || 0;
  const firstRun = !p && account !== null && account.usdc === 0;
  return (
    <section aria-labelledby="acct-h" style={{ display: "grid", gap: 10 }}>
      <h2 id="acct-h" className="section-h">Account</h2>
      <div className="kvs">
        <div className="kv"><span>Test USDC in wallet</span><span>{account ? fmtUsd(account.usdc) : "…"}</span></div>
        <div className="kv"><span>Collateral</span><span>{p ? fmtUsd(p.capital) : "–"}</span></div>
        <div className="kv"><span>Account value</span><span>{p ? fmtUsd(p.equity) : "–"}</span></div>
        <div className="kv">
          <span>PnL since first deposit</span>
          <span className={p ? (p.pnl >= 0 ? "up" : "down") : ""}>{p ? `${fmtSigned(p.pnl)} ${p.pnl >= 0 ? "gain" : "loss"}` : "–"}</span>
        </div>
      </div>
      <button className={`btn sm wide ${firstRun ? "primary" : "ghost"}`} onClick={onFaucet} disabled={busy !== null} aria-busy={busy === "faucet"}>
        {busy === "faucet" ? "Minting…" : "Get 1,000 test USDC"}
      </button>
      <label className="input">
        <span>Amount</span>
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <span>USDC</span>
      </label>
      <div className="btns">
        <button className="btn sm" onClick={() => onDeposit(a)} disabled={busy !== null || !account || !(a > 0 && a <= account.usdc)} aria-busy={busy === "deposit"}>
          {busy === "deposit" ? "Signing…" : "Deposit"}
        </button>
        <button className="btn sm" onClick={() => onWithdraw(a)} disabled={busy !== null || !p || !(a > 0 && a <= p.free)} aria-busy={busy === "withdraw"}>
          {busy === "withdraw" ? "Signing…" : "Withdraw"}
        </button>
      </div>
      {!p && <p className="hint">The first deposit creates your account with one signature.</p>}
    </section>
  );
}
