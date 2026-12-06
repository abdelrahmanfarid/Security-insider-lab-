import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ActionResult,
  Blocklist,
  CaptureSummary,
  ClientTraffic,
  Flow,
  Overview,
  XdpPoint,
} from "../../shared/types";

const POLL_MS = 3000;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function send(url: string, method: string, body?: unknown): Promise<ActionResult> {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = (await res.json()) as ActionResult;
  if (!res.ok) throw new Error(result.message);
  return result;
}

// Every view polls; while a refetch runs the previous data stays on screen.
const usePoll = <T,>(key: unknown[], url: string) =>
  useQuery<T>({
    queryKey: key,
    queryFn: () => getJson<T>(url),
    refetchInterval: POLL_MS,
    placeholderData: keepPreviousData,
  });

export const useOverview = () => usePoll<Overview>(["overview"], "/api/overview");
export const useXdp = () => usePoll<XdpPoint[]>(["xdp"], "/api/xdp");
export const useCaptures = () => usePoll<CaptureSummary[]>(["captures"], "/api/captures");
export const useBlocklist = () => usePoll<Blocklist>(["blocklist"], "/api/blocklist");
export const useClients = () => usePoll<ClientTraffic[]>(["clients"], "/api/clients");
export const useAlerts = () => usePoll<Flow[]>(["alerts"], "/api/alerts?limit=30");

export interface FlowQuery {
  prediction: "" | "BENIGN" | "DDoS";
  scope: "all" | "live" | "replay";
  q: string;
}
export const useFlows = (f: FlowQuery) =>
  usePoll<{ total: number; flows: Flow[] }>(
    ["flows", f],
    `/api/flows?limit=500&scope=${f.scope}&prediction=${f.prediction}&q=${encodeURIComponent(f.q)}`,
  );

/** Mutations refresh every view, so the result of an action shows up at once. */
function useAction<V>(fn: (v: V) => Promise<ActionResult>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries() });
}
export const useBlock = () => useAction((ip: string) => send("/api/blocklist", "POST", { ip }));
export const useUnblock = () =>
  useAction((ip: string) => send(`/api/blocklist/${encodeURIComponent(ip)}`, "DELETE"));
export const useReplay = () =>
  useAction((v: { ip: string; rows: number }) => send("/api/replay", "POST", v));
