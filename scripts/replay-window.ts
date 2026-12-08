import { loadManifest, saveManifest } from "../src/manifest.js";
import { binanceCloses } from "../src/prices.js";
import { largestDrop } from "../src/replay.js";
import { settledPath } from "../src/vol-index.js";

/** Picks the replay window (the largest 24-hour SOL drop of the last 12 months, with 24 h on each side) and saves it. */
const H = 3600;
const closes = await binanceCloses(Date.now() / 1000 - 365 * 86400);
const d = largestDrop(closes, 24);
const dropFrom = closes[d.i].t;
const from = dropFrom - 24 * H;
const to = dropFrom + 48 * H;
const path = settledPath(closes.filter((c) => c.t <= to && c.t > from - 30 * 86400));
const start = path.find((p) => p.t >= from)!.index;
const peak = Math.max(...path.filter((p) => p.t >= from).map((p) => p.index));
const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 16) + "Z";
console.log(`${closes.length} closes. Largest 24 h drop: ${(d.drop * 100).toFixed(1)}% from ${iso(dropFrom)} (${closes[d.i].c} to ${closes[d.i + 24].c})`);
console.log(`Window ${iso(from)} to ${iso(to)}. Index ${start.toFixed(1)} at the start, peak ${peak.toFixed(1)} (+${((peak / start - 1) * 100).toFixed(0)}%)`);
const m = loadManifest();
m.replay = { from, to, dropFrom, drop: d.drop };
saveManifest(m);
