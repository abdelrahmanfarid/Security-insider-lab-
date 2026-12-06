"""
Lab 4, Task 2 - detection stage of the real-time cycle.

    capture (tcpdump, server) -> flowmeter (CICFlowMeter) -> classifier (this) -> filter (XDP, server)

Adapted from Lab 2 Task 4 (detect_live.py). The server container writes a new
pcap every few seconds into <shared>/captures. This script:
  1. picks up every finished pcap (all but the newest, which tcpdump is still writing),
  2. turns it into flows with CICFlowMeter (Lab 2 Task 1),
  3. classifies every flow with the saved Lab 2 Decision Tree,
  4. appends every prediction to <shared>/predictions.csv and every DDoS flow to
     <shared>/alerts.csv, which the filter agent in the server container reads.

Flow CSVs dropped into <shared>/replay (see replay_flows.py) are classified the
same way; this is used to test the detection -> filter path without an attack tool.

Usage (inside the lab4-detector container):
  python3 detect_live.py --shared /shared
"""
import argparse
import subprocess
import time
from datetime import datetime
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

CFM_BIN = "/opt/cfm/build/install/CICFlowMeter/bin"

# CICFlowMeter v4 names some columns differently from the CICIDS2017 CSVs used
# for training; rename them so the model finds the features it was trained on.
V4_TO_CICIDS = {
    "Src IP": "Source IP",
    "Src Port": "Source Port",
    "Dst IP": "Destination IP",
    "Dst Port": "Destination Port",
    "Total Fwd Packet": "Total Fwd Packets",
    "Total Bwd packets": "Total Backward Packets",
    "Total Length of Fwd Packet": "Total Length of Fwd Packets",
    "Total Length of Bwd Packet": "Total Length of Bwd Packets",
    "Packet Length Min": "Min Packet Length",
    "Packet Length Max": "Max Packet Length",
    "Fwd Segment Size Avg": "Avg Fwd Segment Size",
    "Bwd Segment Size Avg": "Avg Bwd Segment Size",
    "Fwd Bytes/Bulk Avg": "Fwd Avg Bytes/Bulk",
    "Fwd Packet/Bulk Avg": "Fwd Avg Packets/Bulk",
    "Fwd Bulk Rate Avg": "Fwd Avg Bulk Rate",
    "Bwd Bytes/Bulk Avg": "Bwd Avg Bytes/Bulk",
    "Bwd Packet/Bulk Avg": "Bwd Avg Packets/Bulk",
    "Bwd Bulk Rate Avg": "Bwd Avg Bulk Rate",
    "FWD Init Win Bytes": "Init_Win_bytes_forward",
    "Bwd Init Win Bytes": "Init_Win_bytes_backward",
    "Fwd Seg Size Min": "min_seg_size_forward",
}
# CICFlowMeter writes protocol 0 for every packet that is not TCP or UDP (ICMP, ...)
PROTOCOLS = {0: "non-TCP/UDP", 6: "TCP", 17: "UDP"}


def now() -> str:
    return datetime.now().strftime("%H:%M:%S")


def pcap_to_flows(pcap: Path, out_dir: Path) -> Path | None:
    """Run CICFlowMeter on one pcap and return the path of its flow CSV."""
    out_dir.mkdir(parents=True, exist_ok=True)
    flow_csv = out_dir / f"{pcap.name}_Flow.csv"
    try:
        # Under x86 emulation Java sometimes hangs on exit after writing the CSV,
        # so stop waiting after 2 minutes and use whatever was written.
        subprocess.run(["./cfm", str(pcap.resolve()), str(out_dir.resolve())],
                       cwd=CFM_BIN, capture_output=True, timeout=120)
    except subprocess.TimeoutExpired:
        pass
    return flow_csv if flow_csv.exists() else None


def classify(flow_csv: Path, model: dict, source: str, shared: Path, started: float) -> None:
    flows = pd.read_csv(flow_csv)
    flows.columns = flows.columns.str.strip()
    if flows.empty:
        print(f"[{now()}] {source}: no flows")
        return

    named = flows.rename(columns=V4_TO_CICIDS)
    missing = [f for f in model["features"] if f not in named.columns]
    if missing:
        raise SystemExit(f"Flow CSV is missing features the model needs: {missing}")

    X = named[model["features"]].apply(pd.to_numeric, errors="coerce")
    X = X.replace([np.inf, -np.inf], np.nan)
    usable = X.notna().all(axis=1)
    X, named = X[usable], named[usable]
    if X.empty:
        print(f"[{now()}] {source}: no usable flows")
        return

    pipeline = model["pipeline"]
    pred = pipeline.predict(X)
    prob = pipeline.predict_proba(X)[:, 1]
    latency = time.time() - started

    results = pd.DataFrame({
        "time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "source": source,
        "src_ip": named["Source IP"].astype(str).str.strip(),
        "src_port": named["Source Port"],
        "dst_ip": named["Destination IP"].astype(str).str.strip(),
        "dst_port": named["Destination Port"],
        "protocol": named["Protocol"].map(PROTOCOLS).fillna(named["Protocol"].astype(str)),
        "prediction": np.where(pred == 1, "DDoS", "BENIGN"),
        "p_ddos": prob.round(3),
        "processing_s": round(latency, 1),
    })
    log = shared / "predictions.csv"
    results.to_csv(log, mode="a", header=not log.exists(), index=False)

    attacks = results[results["prediction"] == "DDoS"]
    if not attacks.empty:
        alerts = shared / "alerts.csv"
        attacks.to_csv(alerts, mode="a", header=not alerts.exists(), index=False)

    skipped = f", {(~usable).sum()} skipped" if (~usable).any() else ""
    print(f"[{now()}] {source}: {len(results)} flows -> {len(attacks)} DDoS, "
          f"{len(results) - len(attacks)} BENIGN{skipped}  ({latency:.1f}s)")
    for (src, dst), n in attacks.groupby(["src_ip", "dst_ip"]).size().items():
        print(f"    ALERT  {n} DDoS flow(s)  {src} -> {dst}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="models/dtree.joblib")
    parser.add_argument("--shared", default="/shared", help="folder shared with the server container")
    parser.add_argument("--interval", type=float, default=2.0, help="seconds between folder scans")
    args = parser.parse_args()

    shared = Path(args.shared)
    captures, replay, flows_dir = shared / "captures", shared / "replay", shared / "flows"
    for d in (captures, replay, flows_dir):
        d.mkdir(parents=True, exist_ok=True)

    model = joblib.load(args.model)
    print(f"[{now()}] Model: {model['name']} ({len(model['features'])} features)")
    print(f"[{now()}] Watching {captures}/ (pcaps) and {replay}/ (flow CSVs)")

    done = set()
    while True:
        # tcpdump is still writing the newest pcap; every older one is complete
        for pcap in sorted(captures.glob("*.pcap"))[:-1]:
            if pcap in done:
                continue
            done.add(pcap)
            if pcap.stat().st_size <= 24:  # pcap header only, no packets
                continue
            started = time.time()
            flow_csv = pcap_to_flows(pcap, flows_dir)
            if flow_csv is None:
                print(f"[{now()}] {pcap.name}: no flows")
                continue
            classify(flow_csv, model, pcap.name, shared, started)

        for csv in sorted(replay.glob("*.csv")):
            if csv in done:
                continue
            done.add(csv)
            classify(csv, model, f"replay:{csv.name}", shared, time.time())

        time.sleep(args.interval)


if __name__ == "__main__":
    main()
