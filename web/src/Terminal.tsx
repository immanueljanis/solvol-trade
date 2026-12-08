import { StrictMode } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { App } from "./App";
import "./app.css";

/** The trading app at /app with its wallet providers; loaded only on that path, so the landing stays light. */
export default function Terminal() {
  return (
    <StrictMode>
      <ConnectionProvider endpoint="https://api.devnet.solana.com">
        <WalletProvider wallets={[]} autoConnect>
          <App />
        </WalletProvider>
      </ConnectionProvider>
    </StrictMode>
  );
}
