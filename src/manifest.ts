import fs from "node:fs";
import path from "node:path";
import type { Asset } from "./prices.js";

export const MANIFEST_PATH = path.resolve(process.env.MANIFEST ?? "deployments/devnet.json");
export const PERCOLATOR_V2_DEVNET = "DHzXoAtjPckyz8t5HvdkESdPerGR7TUPeD1MHCKnj2Cw";

export type MarketName = "live" | "replay" | "btc" | "jup";

/** The asset and the oracle key name of each market. The replay market plays past SOL hours again. */
export const MARKET_SETUP: Record<MarketName, { asset: Asset; oracleKey: string }> = {
  live: { asset: "SOL", oracleKey: "keeper" },
  replay: { asset: "SOL", oracleKey: "replay-keeper" },
  btc: { asset: "BTC", oracleKey: "btc-keeper" },
  jup: { asset: "JUP", oracleKey: "jup-keeper" },
};
export type MarketInfo = { market: string; oracleAuth: string; createdAt: string };

/** Every public address of the deployment. It holds no secret. */
export type Manifest = {
  cluster: "devnet";
  percolator: string;
  mint?: string;
  dex?: string;
  vault?: string;
  maker?: { owner: string; portfolio?: string };
  markets: Partial<Record<MarketName, MarketInfo>>;
  replay?: ReplayWindow;
};

/** The fixed past window of the replay market: hour-end times in unix seconds and the 24-hour SOL drop inside it. */
export type ReplayWindow = { from: number; to: number; dropFrom: number; drop: number };

/** Reads the manifest, or returns an empty devnet manifest when the file does not exist. */
export function loadManifest(): Manifest {
  if (!fs.existsSync(MANIFEST_PATH)) return { cluster: "devnet", percolator: PERCOLATOR_V2_DEVNET, markets: {} };
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as Manifest;
}

/** Writes the manifest as formatted JSON. */
export function saveManifest(m: Manifest): void {
  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(m, null, 2) + "\n");
}
