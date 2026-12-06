#!/usr/bin/env bash
# Lab 4 Task 2: reproduce the detector's model from the raw data, in Docker.
#
#   1. preprocess.py    - feature selection (SelectKBest, ANOVA F-test) on the
#                         CICIDS2017 Friday afternoon DDoS CSV -> feature_scores.csv
#                         (copied from Lab 2 Task 3)
#   2. train_models.py  - trains Logistic Regression and the Decision Tree on the
#                         top 20 features -> logreg.joblib, dtree.joblib
#                         (copied from Lab 2 Task 4)
#
#   ./train.sh [path/to/dataset.csv[.gz]]     default: data/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv.gz
#
# Runs in the image built from ./Dockerfile. Copies dtree.joblib to
# ../detector/models/. Output: training_output.txt.
set -euo pipefail
cd "$(dirname "$0")"
DATA=${1:-data/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv.gz}
[ -f "$DATA" ] || { echo "dataset not found: $DATA"; exit 1; }
DATA_DIR=$(cd "$(dirname "$DATA")" && pwd)
NAME=$(basename "$DATA")

docker build -q -t localhost/lab4-train . >/dev/null
docker run --rm -v "$PWD:/work" -v "$DATA_DIR:/data:ro" localhost/lab4-train \
  sh -c "echo '########## 1. preprocess.py (feature selection)' \
         && python preprocess.py '/data/$NAME' \
         && echo && echo '########## 2. train_models.py' \
         && python train_models.py '/data/$NAME'" | tee training_output.txt

# preprocess.py also writes the scaled top-20 dataset; training does not use it
rm -f ddos_top20_scaled.csv
cp dtree.joblib ../detector/models/dtree.joblib
echo "Copied dtree.joblib to ../detector/models/"
