// Types shared by the API (api/) and the web app (web/). They describe the JSON
// the API serves; the data comes from the Task 2 results folder.

export type Prediction = "BENIGN" | "DDoS";

/** One classified flow (a row of predictions.csv). */
export interface Flow {
  time: string;
  source: string; // capture file, or "replay:<file>" for replayed flow records
  srcIp: string;
  srcPort: number;
  dstIp: string;
  dstPort: number;
  protocol: string;
  prediction: Prediction;
  pDdos: number;
  processingS: number;
}

export interface StageStatus {
  /** ISO-like local time of the newest activity of this stage, or null if none yet. */
  lastActivity: string | null;
  /** Seconds since lastActivity, computed by the API. */
  ageS: number | null;
  live: boolean;
}

export interface XdpCounters {
  passed: number;
  droppedBlocklist: number;
  droppedRateLimit: number;
}

export interface Overview {
  generatedAt: string;
  live: boolean;
  stages: {
    capture: StageStatus & { files: number };
    flowmeter: StageStatus & { flowFiles: number };
    classifier: StageStatus & {
      flows: number;
      benign: number;
      ddos: number;
      replayed: number;
      meanProcessingS: number | null;
    };
    filter: StageStatus & {
      blocked: number;
      threshold: number | null;
      minProb: number | null;
      allow: string[];
    };
  };
  xdp: XdpCounters | null;
}

/** XDP packets in one stats interval (difference of two filter_stats.csv rows). */
export interface XdpPoint extends XdpCounters {
  time: string;
  intervalS: number;
}

/** Flows of one capture file, by prediction. */
export interface CaptureSummary {
  file: string;
  time: string;
  benign: number;
  ddos: number;
  processingS: number;
}

export interface BlockedIp {
  ip: string;
  hits: number;
  ddosFlows: number;
  since: string;
  by: "agent" | "operator";
}

export interface BlocklistEvent {
  time: string;
  action: "block" | "unblock";
  srcIp: string;
  ddosFlows: number;
  firstAlert: string;
  by: "agent" | "operator";
}

export interface Blocklist {
  blocked: BlockedIp[];
  events: BlocklistEvent[];
}

export interface ClientRequest {
  time: string;
  kind: string; // "GET /path" or "PING"
  ok: boolean;
}

export interface ClientTraffic {
  name: string;
  ok: number;
  failed: number;
  last: ClientRequest | null;
  recent: ClientRequest[];
}

export interface ActionResult {
  ok: boolean;
  message: string;
  /** Set when the action was refused because the Task 2 cycle is not running (HTTP 409). */
  notRunning?: boolean;
}
