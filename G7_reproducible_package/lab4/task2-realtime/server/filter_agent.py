"""
Lab 4, Task 2 - filter stage of the real-time cycle (user-space half).

Reads the detector's alerts (<shared>/alerts.csv, one row per flow classified
as DDoS) and, once a source IP has at least --threshold alerts with
p_ddos >= --min-prob, adds it to the `blocklist` map of our XDP filter
(xdp_filter.c, Lab 3). From then on the kernel drops every packet from that
source at the XDP hook, before the network stack and before tcpdump.

It also writes the XDP counters every --stats-every seconds to
<shared>/filter_stats.csv, every block/unblock to <shared>/blocklist.csv, and
its current state (settings, blocked IPs, counters) to <shared>/filter_state.json.

Operator commands (written by the Task 3 dashboard) are JSON files in
<shared>/commands/:  {"action": "block" | "unblock", "ip": "10.89.60.30"}.
A manual block skips the threshold; an unblock also resets the source's alert count.

Addresses in --allow (the gateway and the server itself) are never blocked,
so a false positive cannot cut the server off its own network.
"""
import argparse
import csv
import ipaddress
import json
import subprocess
import time
from collections import Counter
from datetime import datetime
from pathlib import Path

STATS = ["passed", "dropped_blocklist", "dropped_rate_limit"]


def now() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def log(msg: str) -> None:
    print(f"[{now()[11:]}] {msg}", flush=True)


def bpftool_json(*args: str):
    out = subprocess.run(["bpftool", "-j", *args], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def block(ip: str) -> None:
    key = ip.split(".")  # bpftool takes the 4 address bytes in network order
    subprocess.run(["bpftool", "map", "update", "name", "blocklist", "key", *key,
                    "value", *["0"] * 8], check=True)


def unblock(ip: str) -> None:
    subprocess.run(["bpftool", "map", "delete", "name", "blocklist", "key", *ip.split(".")],
                   check=False, capture_output=True)


def xdp_counters() -> dict:
    counters = {}
    for entry in bpftool_json("map", "dump", "name", "xdp_stats"):
        e = entry["formatted"]
        counters[STATS[e["key"]]] = sum(cpu["value"] for cpu in e["values"])
    return counters


def blocklist_hits() -> dict:
    hits = {}
    for entry in bpftool_json("map", "dump", "name", "blocklist"):
        e = entry["formatted"]
        hits[str(ipaddress.IPv4Address(e["key"].to_bytes(4, "little")))] = e["value"]
    return hits


def append_csv(path: Path, row: dict) -> None:
    new = not path.exists()
    with path.open("a", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(row))
        if new:
            w.writeheader()
        w.writerow(row)


def write_json_atomic(path: Path, data: dict) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2))
    tmp.replace(path)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--shared", default="/shared")
    p.add_argument("--threshold", type=int, default=3, help="DDoS flows from one source before it is blocked")
    p.add_argument("--min-prob", type=float, default=0.9, help="minimum p_ddos for an alert to count")
    p.add_argument("--allow", default="10.89.60.1,10.89.60.10", help="comma-separated IPs never blocked")
    p.add_argument("--stats-every", type=float, default=5.0)
    args = p.parse_args()

    shared = Path(args.shared)
    alerts_file = shared / "alerts.csv"
    commands_dir = shared / "commands"
    commands_dir.mkdir(parents=True, exist_ok=True)
    allow = set(args.allow.split(","))
    counts: Counter = Counter()
    first_alert: dict = {}
    blocked: dict = {}  # ip -> {"since": time, "by": "agent" | "operator"}
    offset, header = 0, None
    next_stats = 0.0

    def record(action: str, ip: str, by: str) -> None:
        append_csv(shared / "blocklist.csv", {
            "time": now(), "action": action, "src_ip": ip, "ddos_flows": counts[ip],
            "first_alert": first_alert.get(ip, ""), "by": by})

    def do_block(ip: str, by: str) -> None:
        block(ip)
        blocked[ip] = {"since": now(), "by": by}
        record("block", ip, by)

    def write_state() -> tuple:
        c = xdp_counters()
        hits = blocklist_hits()
        write_json_atomic(shared / "filter_state.json", {
            "updated": now(), "threshold": args.threshold, "min_prob": args.min_prob,
            "allow": sorted(allow), "counters": c,
            "blocked": [{"ip": ip, "hits": hits.get(ip, 0), "ddos_flows": counts[ip], **info}
                        for ip, info in blocked.items()],
            "alert_counts": dict(counts)})
        return c, hits

    log(f"filter agent started: block after {args.threshold} alerts with p_ddos >= {args.min_prob}; "
        f"never block {sorted(allow)}")

    while True:
        changed = False
        # read only the alert rows added since the last pass
        if alerts_file.exists():
            with alerts_file.open() as f:
                f.seek(offset)
                lines = f.readlines()
                offset = f.tell()
            if lines and not lines[-1].endswith("\n"):  # half-written row: read it next time
                offset -= len(lines.pop().encode())
            for line in csv.reader(lines):
                if header is None:
                    header = line
                    continue
                row = dict(zip(header, line))
                src = row["src_ip"]
                if float(row["p_ddos"]) < args.min_prob:
                    continue
                counts[src] += 1
                first_alert.setdefault(src, row["time"])
                if src in blocked:
                    continue
                if src in allow:
                    log(f"alert for allow-listed {src} ignored")
                    continue
                try:
                    ipaddress.IPv4Address(src)
                except ValueError:
                    continue
                if counts[src] >= args.threshold:
                    do_block(src, "agent")
                    changed = True
                    log(f"BLOCKED {src}: {counts[src]} DDoS flows (first alert {first_alert[src]}) "
                        f"-> added to XDP blocklist")

        # operator commands from the dashboard
        for cmd_file in sorted(commands_dir.glob("*.json")):
            try:
                cmd = json.loads(cmd_file.read_text())
                ip, action = str(ipaddress.IPv4Address(cmd["ip"])), cmd["action"]
            except (ValueError, KeyError, json.JSONDecodeError) as e:
                log(f"ignored invalid command {cmd_file.name}: {e}")
                cmd_file.unlink(missing_ok=True)
                continue
            cmd_file.unlink(missing_ok=True)
            if action == "block" and ip not in blocked:
                if ip in allow:
                    log(f"operator block of allow-listed {ip} refused")
                    continue
                do_block(ip, "operator")
                changed = True
                log(f"BLOCKED {ip} by operator -> added to XDP blocklist")
            elif action == "unblock" and ip in blocked:
                unblock(ip)
                del blocked[ip]
                counts[ip] = 0
                record("unblock", ip, "operator")
                changed = True
                log(f"UNBLOCKED {ip} by operator -> removed from XDP blocklist")

        if changed or time.time() >= next_stats:
            c, hits = write_state()
        if time.time() >= next_stats:
            next_stats = time.time() + args.stats_every
            append_csv(shared / "filter_stats.csv", {
                "time": now(), **c,
                "blocklist": " ".join(f"{ip}:{n}" for ip, n in hits.items())})
            log(f"XDP: passed {c['passed']:,}  dropped(blocklist) {c['dropped_blocklist']:,}  "
                f"dropped(rate) {c['dropped_rate_limit']:,}  blocklist {hits or '{}'}")
        time.sleep(1)


if __name__ == "__main__":
    main()
