#!/usr/bin/env bash
# Prepare the Lab 3 inputs in this folder (runs inside the g7-python container):
#   - copy the raw CIC-IDS2017 DDoS CSV from ../data
#   - run the Lab 2 pre-processing (../lab2/preprocess.py) on it, which writes
#     ddos_top20_scaled.csv and feature_scores.csv here
#   - check both files against the SHA-256 checksums of the files we used
# Usage:  docker run --rm -v "$PWD/..":/pkg -w /pkg/lab3 g7-python bash prepare_inputs.sh
set -euo pipefail
cd "$(dirname "$0")"

PY=${1:-python}
CSV=Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv

cp ../data/$CSV .
"$PY" ../lab2/preprocess.py "$CSV"

echo
echo "Checking the generated files against the ones used in our report:"
sha256sum -c ../data/SHA256SUMS_lab3_inputs.txt
