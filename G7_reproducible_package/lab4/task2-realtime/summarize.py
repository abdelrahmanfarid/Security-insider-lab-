"""Summarise one run of the real-time cycle (run inside rt-detector: needs pandas)."""
import argparse
from pathlib import Path

import pandas as pd

p = argparse.ArgumentParser()
p.add_argument("--shared", default="/shared")
shared = Path(p.parse_args().shared)

pred = pd.read_csv(shared / "predictions.csv")
live = pred[~pred["source"].str.startswith("replay:")]
replay = pred[pred["source"].str.startswith("replay:")]
pcaps = sorted((shared / "captures").glob("*.pcap"))

print(f"Capture files written: {len(pcaps)}; classified: {live['source'].nunique()}")
print(f"Live flows classified: {len(live)}  ->  "
      + ", ".join(f"{k} {v}" for k, v in live['prediction'].value_counts().items()))
print("Live flows per source IP and prediction:")
print(live.groupby(["src_ip", "prediction"]).size().unstack(fill_value=0).to_string())
per_pcap = live.groupby("source")["processing_s"].first()
print(f"Processing time per capture file (CICFlowMeter + classifier): "
      f"mean {per_pcap.mean():.1f}s, max {per_pcap.max():.1f}s")

if not replay.empty:
    print(f"\nReplayed flow records: {len(replay)} -> "
          + ", ".join(f"{k} {v}" for k, v in replay['prediction'].value_counts().items())
          + f" (source {replay['src_ip'].iloc[0]})")

bl = shared / "blocklist.csv"
print("\nBlocklist decisions:")
print(pd.read_csv(bl).to_string(index=False) if bl.exists() else "  none")

stats = pd.read_csv(shared / "filter_stats.csv")
last = stats.iloc[-1]
print(f"\nXDP counters at the end: passed {last['passed']:,}, dropped (blocklist) "
      f"{last['dropped_blocklist']:,}, dropped (rate limit) {last['dropped_rate_limit']:,}; "
      f"blocklist hits: {last['blocklist'] if isinstance(last['blocklist'], str) else '-'}")

print("\nNormal-traffic requests per client:")
for log in sorted(shared.glob("traffic_*.log")):
    lines = [l.split() for l in log.read_text().splitlines()[1:]]
    ok = sum(1 for l in lines if l[-1] == "ok")
    failed = [l for l in lines if l[-1] == "FAILED"]
    first = f", first failure at {failed[0][0]}" if failed else ""
    print(f"  {log.stem[8:]:<8} {ok} ok, {len(failed)} failed{first}")
