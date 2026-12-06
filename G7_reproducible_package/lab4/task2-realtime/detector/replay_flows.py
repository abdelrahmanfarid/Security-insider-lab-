"""
Lab 4, Task 2 - test of the detection -> filter path WITHOUT an attack tool.

The slides say not to use attack tools for the real-time test. To still show
that a detection really ends in a kernel-level block, this script takes real
DDoS flow records from CICIDS2017 (attack_flows.csv, the same 200 rows used in
Lab 2 Task 4), sets their Source IP to a container of our lab network, and
drops them into <shared>/replay/. The detector classifies them like any other
flows; the filter agent then blocklists that IP in the XDP filter, and the
container's (normal) traffic is dropped from then on.

No packets are sent: only flow records are replayed.

Usage (inside the lab4-detector container):
  python3 replay_flows.py --src-ip 10.89.60.30 [--rows 20]
"""
import argparse
from datetime import datetime
from pathlib import Path

import pandas as pd


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src-ip", required=True, help="IP to put into the Source IP column")
    parser.add_argument("--dst-ip", default="10.89.60.10", help="IP to put into the Destination IP column")
    parser.add_argument("--rows", type=int, default=20, help="number of DDoS flow records to replay")
    parser.add_argument("--input", default="attack_flows.csv")
    parser.add_argument("--shared", default="/shared")
    args = parser.parse_args()

    flows = pd.read_csv(args.input)
    flows.columns = flows.columns.str.strip()
    flows = flows[flows["Label"].str.strip() == "DDoS"].head(args.rows).copy()
    original = flows["Source IP"].iloc[0]
    flows["Source IP"] = args.src_ip
    flows["Destination IP"] = args.dst_ip

    out_dir = Path(args.shared) / "replay"
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / f"replay_{datetime.now():%Y%m%d_%H%M%S}.csv"
    flows.to_csv(out, index=False)
    print(f"Wrote {len(flows)} CICIDS2017 DDoS flow records (original source {original}) "
          f"as {args.src_ip} -> {args.dst_ip} to {out}")


if __name__ == "__main__":
    main()
