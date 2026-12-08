// Operator actions. The API never touches the BPF map itself: it writes a
// command file that the Task 2 filter agent (in the server container, next to
// the XDP program) carries out. Replay tests are written as flow CSVs into the
// detector's replay folder, exactly like task2-realtime/detector/replay_flows.py.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { isIPv4 } from "node:net";
import path from "node:path";
import { parse } from "csv-parse/sync";
import type { ActionResult } from "../../shared/types.js";
import { SHARED, filterStage, filterState } from "./data.js";

const ATTACK_FLOWS = process.env.ATTACK_FLOWS ?? "/app/attack_flows.csv";
const SERVER_IP = process.env.SERVER_IP ?? "10.89.60.10";

const stamp = () => new Date().toISOString().replace(/[-:.TZ]/g, "");

/**
 * Actions are carried out by the Task 2 filter agent and detector. If they are
 * not running, a command or replay file would lie unread in the results folder
 * and be carried out much later, when the cycle is started again. So refuse it.
 */
async function refuseIfNotRunning(): Promise<ActionResult | null> {
  const filter = await filterStage();
  if (filter.live) return null;
  const since = filter.ageS === null ? "no filter state found" : `filter agent last active ${filter.ageS} s ago`;
  return {
    ok: false,
    notRunning: true,
    message: `the Task 2 cycle is not running (${since}); start it first, nothing was sent`,
  };
}

/** Write via a temporary name, so a reader never sees half a file. */
async function writeAtomic(dir: string, name: string, content: string): Promise<void> {
  const full = path.join(SHARED, dir);
  await mkdir(full, { recursive: true });
  const tmp = path.join(full, `.${name}.tmp`);
  await writeFile(tmp, content);
  await rename(tmp, path.join(full, name));
}

export async function requestBlock(ip: string, action: "block" | "unblock"): Promise<ActionResult> {
  const notRunning = await refuseIfNotRunning();
  if (notRunning) return notRunning;
  if (!isIPv4(ip)) return { ok: false, message: `${ip} is not an IPv4 address` };
  const state = await filterState();
  if (!state) return { ok: false, message: "the filter agent is not running (no filter_state.json)" };
  if (action === "block" && state.allow.includes(ip)) {
    return { ok: false, message: `${ip} is on the allow-list and is never blocked` };
  }
  const isBlocked = state.blocked.some((b) => b.ip === ip);
  if (action === "block" && isBlocked) return { ok: false, message: `${ip} is already blocked` };
  if (action === "unblock" && !isBlocked) return { ok: false, message: `${ip} is not blocked` };

  await writeAtomic("commands", `${stamp()}-${action}-${ip}.json`, JSON.stringify({ action, ip }));
  return { ok: true, message: `${action} ${ip} sent to the filter agent` };
}

/**
 * Detection -> filter test without an attack tool: take real CICIDS2017 DDoS
 * flow records, give them `ip` as source, and drop them into replay/ for the
 * detector. No packet is sent.
 */
export async function replay(ip: string, rows: number): Promise<ActionResult> {
  const notRunning = await refuseIfNotRunning();
  if (notRunning) return notRunning;
  if (!isIPv4(ip)) return { ok: false, message: `${ip} is not an IPv4 address` };
  if (!Number.isInteger(rows) || rows < 1 || rows > 200) {
    return { ok: false, message: "rows must be between 1 and 200" };
  }
  const text = await readFile(ATTACK_FLOWS, "utf8");
  const records = parse(text, { skip_empty_lines: true, relax_column_count: true }) as string[][];
  const header = (records[0] ?? []).map((h) => h.trim());
  const col = (name: string) => header.indexOf(name);
  const [src, dst, label] = [col("Source IP"), col("Destination IP"), col("Label")];
  if (src < 0 || dst < 0 || label < 0) return { ok: false, message: "attack flow file has an unexpected format" };

  const picked = records
    .slice(1)
    .filter((r) => r[label]?.trim() === "DDoS")
    .slice(0, rows)
    .map((r) => {
      const copy = [...r];
      copy[src] = ip;
      copy[dst] = SERVER_IP;
      return copy.join(",");
    });
  if (picked.length === 0) return { ok: false, message: "no DDoS records found" };

  await writeAtomic("replay", `replay_${stamp()}.csv`, [header.join(","), ...picked].join("\n") + "\n");
  return {
    ok: true,
    message: `${picked.length} CICIDS2017 DDoS flow records replayed as ${ip} -> ${SERVER_IP}`,
  };
}
