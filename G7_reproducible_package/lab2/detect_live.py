"""
Task 4 - Use the trained classifier on live network traffic (near real time)

On the Mac, tcpdump writes a new capture file every few seconds into a folder.
This script watches that folder, turns each finished capture into flows with
CICFlowMeter (the Task 1 tool), and classifies every flow with a saved model.

Usage (inside the cicflowmeter-detect container):
  python3 detect_live.py --model dtree.joblib --captures live    # watch a folder
  python3 detect_live.py --model dtree.joblib --file lab2.pcap   # one pcap or flow CSV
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
PROTOCOLS = {6: "TCP", 17: "UDP"}


def pcap_to_flows(pcap: Path, out_dir: Path) -> Path | None:
    """Run CICFlowMeter on one pcap and return the path of the flow CSV."""
    out_dir.mkdir(exist_ok=True)
    flow_csv = out_dir / f"{pcap.name}_Flow.csv"
    try:
        # Under x86 emulation Java sometimes hangs on exit after writing the CSV,
        # so give up waiting after 2 minutes and use whatever was written.
        subprocess.run(["./cfm", str(pcap.resolve()), str(out_dir.resolve())],
                       cwd=CFM_BIN, capture_output=True, timeout=120)
    except subprocess.TimeoutExpired:
        pass
    return flow_csv if flow_csv.exists() else None


def classify(flow_csv: Path, model: dict, source: str, log_file: Path) -> None:
    flows = pd.read_csv(flow_csv)
    flows.columns = flows.columns.str.strip()
    if flows.empty:
        print(f"[{datetime.now():%H:%M:%S}] {source}: no flows")
        return

    named = flows.rename(columns=V4_TO_CICIDS)
    missing = [f for f in model["features"] if f not in named.columns]
    if missing:
        raise SystemExit(f"Flow CSV is missing features the model needs: {missing}")

    X = named[model["features"]].apply(pd.to_numeric, errors="coerce")
    X = X.replace([np.inf, -np.inf], np.nan)
    usable = X.notna().all(axis=1)
    X, named = X[usable], named[usable]

    pipeline = model["pipeline"]
    pred = pipeline.predict(X)
    prob = pipeline.predict_proba(X)[:, 1]

    results = pd.DataFrame({
        "time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "source": source,
        "src": named.get("Source IP", "?").astype(str) + ":" + named.get("Source Port", "?").astype(str),
        "dst": named.get("Destination IP", "?").astype(str) + ":" + named["Destination Port"].astype(str),
        "protocol": named["Protocol"].map(PROTOCOLS).fillna(named["Protocol"].astype(str)),
        "prediction": np.where(pred == 1, "DDoS", "BENIGN"),
        "p_ddos": prob.round(3),
    })
    results.to_csv(log_file, mode="a", header=not log_file.exists(), index=False)

    attacks = results[results["prediction"] == "DDoS"]
    skipped = f", {(~usable).sum()} skipped" if (~usable).any() else ""
    print(f"[{datetime.now():%H:%M:%S}] {source}: {len(results)} flows -> "
          f"{len(attacks)} DDoS, {len(results) - len(attacks)} BENIGN{skipped}")
    for _, row in attacks.head(15).iterrows():
        print(f"    DDoS  {row['src']:>22} -> {row['dst']:<22} {row['protocol']}  p={row['p_ddos']}")
    if len(attacks) > 15:
        print(f"    ... and {len(attacks) - 15} more (see {log_file})")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="dtree.joblib")
    parser.add_argument("--captures", default="live", help="folder tcpdump writes into")
    parser.add_argument("--file", help="classify one pcap or flow CSV, then exit")
    parser.add_argument("--log", default="predictions.csv")
    args = parser.parse_args()

    model = joblib.load(args.model)
    log_file = Path(args.log)
    out_dir = Path("flows_live")
    print(f"Model: {model['name']} ({len(model['features'])} features)")

    if args.file:
        path = Path(args.file)
        flow_csv = path if path.suffix == ".csv" else pcap_to_flows(path, out_dir)
        if flow_csv is None:
            raise SystemExit("CICFlowMeter produced no flows (is it a classic pcap, not pcapng?)")
        classify(flow_csv, model, path.name, log_file)
        return

    captures = Path(args.captures)
    print(f"Watching {captures}/ for finished captures (Ctrl-C to stop)")
    done = set()
    while True:
        # tcpdump is still writing the newest file; every older one is complete
        pcaps = sorted(captures.glob("*.pcap"))[:-1]
        for pcap in pcaps:
            if pcap in done:
                continue
            done.add(pcap)
            if pcap.stat().st_size <= 24:  # pcap header only, no packets
                continue
            flow_csv = pcap_to_flows(pcap, out_dir)
            if flow_csv is None:
                print(f"[{datetime.now():%H:%M:%S}] {pcap.name}: no flows")
                continue
            classify(flow_csv, model, pcap.name, log_file)
        time.sleep(2)


if __name__ == "__main__":
    main()
