// Readers for the files the Task 2 real-time cycle writes into its results folder
// (mounted as SHARED). Every request reads the files again: they are small, and
// this keeps the API stateless.
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse/sync";
import type {
  Blocklist,
  BlocklistEvent,
  BlockedIp,
  CaptureSummary,
  ClientRequest,
  ClientTraffic,
  Flow,
  Overview,
  StageStatus,
  XdpCounters,
  XdpPoint,
} from "../../shared/types.js";

export const SHARED = process.env.SHARED ?? "/shared";

/** A stage counts as live if its newest file changed within this many seconds. */
const LIVE_WINDOW_S = { capture: 40, flowmeter: 60, classifier: 60, filter: 20 } as const;

type Row = Record<string, string>;

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(path.join(SHARED, file), "utf8");
  } catch {
    return null;
  }
}

/** Parse a CSV the cycle appends to; a half-written last line is ignored. */
async function readCsv(file: string): Promise<Row[]> {
  const text = await readText(file);
  if (!text) return [];
  const complete = text.slice(0, text.lastIndexOf("\n") + 1);
  return parse(complete, { columns: true, skip_empty_lines: true, relax_column_count: true }) as Row[];
}

async function mtime(file: string): Promise<Date | null> {
  try {
    return (await stat(path.join(SHARED, file))).mtime;
  } catch {
    return null;
  }
}

/** Newest modification time among the files of a folder that match ext. */
async function newestIn(dir: string, ext: string): Promise<{ count: number; newest: Date | null }> {
  let names: string[];
  try {
    names = (await readdir(path.join(SHARED, dir))).filter((n) => n.endsWith(ext));
  } catch {
    return { count: 0, newest: null };
  }
  let newest: Date | null = null;
  for (const n of names) {
    const t = await mtime(path.join(dir, n));
    if (t && (!newest || t > newest)) newest = t;
  }
  return { count: names.length, newest };
}

function stage(last: Date | null, windowS: number): StageStatus {
  if (!last) return { lastActivity: null, ageS: null, live: false };
  const ageS = Math.max(0, Math.round((Date.now() - last.getTime()) / 1000));
  return { lastActivity: last.toISOString(), ageS, live: ageS <= windowS };
}

/**
 * Status of the filter stage: live if the filter agent rewrote filter_state.json
 * within the last LIVE_WINDOW_S.filter seconds (it does so every 5 s).
 * Operator actions are only accepted while it is live.
 */
export async function filterStage(): Promise<StageStatus> {
  return stage(await mtime("filter_state.json"), LIVE_WINDOW_S.filter);
}

const num = (v: string | undefined): number => (v === undefined || v === "" ? 0 : Number(v));

function toFlow(r: Row): Flow {
  return {
    time: r.time ?? "",
    source: r.source ?? "",
    srcIp: r.src_ip ?? "",
    srcPort: num(r.src_port),
    dstIp: r.dst_ip ?? "",
    dstPort: num(r.dst_port),
    protocol: r.protocol ?? "",
    prediction: r.prediction === "DDoS" ? "DDoS" : "BENIGN",
    pDdos: num(r.p_ddos),
    processingS: num(r.processing_s),
  };
}

export async function flows(): Promise<Flow[]> {
  return (await readCsv("predictions.csv")).map(toFlow);
}

export async function alerts(): Promise<Flow[]> {
  return (await readCsv("alerts.csv")).map(toFlow);
}

interface FilterState {
  updated: string;
  threshold: number;
  min_prob: number;
  allow: string[];
  counters: { passed: number; dropped_blocklist: number; dropped_rate_limit: number };
  blocked: { ip: string; hits: number; ddos_flows: number; since: string; by: "agent" | "operator" }[];
}

export async function filterState(): Promise<FilterState | null> {
  const text = await readText("filter_state.json");
  if (!text) return null;
  try {
    return JSON.parse(text) as FilterState;
  } catch {
    return null; // being replaced right now; the next poll gets it
  }
}

export async function overview(): Promise<Overview> {
  const [all, state, pcaps, flowFiles, predMtime, filter] = await Promise.all([
    flows(),
    filterState(),
    newestIn("captures", ".pcap"),
    newestIn("flows", ".csv"),
    mtime("predictions.csv"),
    filterStage(),
  ]);
  const live = all.filter((f) => !f.source.startsWith("replay:"));
  const perFile = new Map<string, number>();
  for (const f of live) perFile.set(f.source, f.processingS);
  const times = [...perFile.values()];

  return {
    generatedAt: new Date().toISOString(),
    live: filter.live,
    stages: {
      capture: { ...stage(pcaps.newest, LIVE_WINDOW_S.capture), files: pcaps.count },
      flowmeter: { ...stage(flowFiles.newest, LIVE_WINDOW_S.flowmeter), flowFiles: flowFiles.count },
      classifier: {
        ...stage(predMtime, LIVE_WINDOW_S.classifier),
        flows: live.length,
        benign: live.filter((f) => f.prediction === "BENIGN").length,
        ddos: live.filter((f) => f.prediction === "DDoS").length,
        replayed: all.length - live.length,
        meanProcessingS: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
      },
      filter: {
        ...filter,
        blocked: state?.blocked.length ?? 0,
        threshold: state?.threshold ?? null,
        minProb: state?.min_prob ?? null,
        allow: state?.allow ?? [],
      },
    },
    xdp: state
      ? {
          passed: state.counters.passed,
          droppedBlocklist: state.counters.dropped_blocklist,
          droppedRateLimit: state.counters.dropped_rate_limit,
        }
      : null,
  };
}

const counters = (r: Row): XdpCounters => ({
  passed: num(r.passed),
  droppedBlocklist: num(r.dropped_blocklist),
  droppedRateLimit: num(r.dropped_rate_limit),
});

/** Packets per stats interval: the difference between consecutive counter rows. */
export async function xdpSeries(): Promise<XdpPoint[]> {
  const rows = await readCsv("filter_stats.csv");
  const points: XdpPoint[] = [];
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1]!;
    const cur = rows[i]!;
    const a = counters(prev);
    const b = counters(cur);
    // a restarted server resets the counters: start again from this row
    if (b.passed < a.passed) continue;
    points.push({
      time: cur.time ?? "",
      intervalS: (Date.parse(cur.time ?? "") - Date.parse(prev.time ?? "")) / 1000,
      passed: b.passed - a.passed,
      droppedBlocklist: b.droppedBlocklist - a.droppedBlocklist,
      droppedRateLimit: b.droppedRateLimit - a.droppedRateLimit,
    });
  }
  return points;
}

export async function captures(): Promise<CaptureSummary[]> {
  const byFile = new Map<string, CaptureSummary>();
  for (const f of await flows()) {
    if (f.source.startsWith("replay:")) continue;
    let c = byFile.get(f.source);
    if (!c) {
      c = { file: f.source, time: f.time, benign: 0, ddos: 0, processingS: f.processingS };
      byFile.set(f.source, c);
    }
    if (f.prediction === "DDoS") c.ddos++;
    else c.benign++;
  }
  return [...byFile.values()];
}

export async function blocklist(): Promise<Blocklist> {
  const [state, rows] = await Promise.all([filterState(), readCsv("blocklist.csv")]);
  const blocked: BlockedIp[] = (state?.blocked ?? []).map((b) => ({
    ip: b.ip,
    hits: b.hits,
    ddosFlows: b.ddos_flows,
    since: b.since,
    by: b.by,
  }));
  const events: BlocklistEvent[] = rows
    .map((r) => ({
      time: r.time ?? "",
      action: (r.action ?? "block") as BlocklistEvent["action"],
      srcIp: r.src_ip ?? "",
      ddosFlows: num(r.ddos_flows),
      firstAlert: r.first_alert ?? "",
      by: (r.by ?? "agent") as BlocklistEvent["by"],
    }))
    .reverse();
  return { blocked, events };
}

export async function clients(): Promise<ClientTraffic[]> {
  let names: string[];
  try {
    names = (await readdir(SHARED)).filter((n) => /^traffic_.+\.log$/.test(n)).sort();
  } catch {
    return [];
  }
  const result: ClientTraffic[] = [];
  for (const file of names) {
    const lines = ((await readText(file)) ?? "").split("\n");
    const requests: ClientRequest[] = [];
    for (const line of lines) {
      // "20:13:11 GET /file_1m.bin ok" or "20:13:16 PING FAILED"
      const m = /^(\S+) (GET \S+|PING) (ok|FAILED)$/.exec(line.trim());
      if (m) requests.push({ time: m[1]!, kind: m[2]!, ok: m[3] === "ok" });
    }
    result.push({
      name: file.slice("traffic_".length, -".log".length),
      ok: requests.filter((r) => r.ok).length,
      failed: requests.filter((r) => !r.ok).length,
      last: requests.at(-1) ?? null,
      recent: requests.slice(-15).reverse(),
    });
  }
  return result;
}
