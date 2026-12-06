# Lab 2 — Network flows and a DDoS classifier (Group 7)

These instructions reproduce the four tasks of our Lab 2 report (G7.Report2, submitted separately). The pipeline goes from raw packets to a DDoS detector:

```
Task 1  lab2.pcapng ──CICFlowMeter──► flows (one row per connection, ~80 features)
Task 2  CIC-IDS2017 DDoS CSV (labelled flows: BENIGN / DDoS)
Task 3  preprocess.py   ──► clean, scale to [0,1], select 20 best features
Task 4  train_models.py ──► Logistic Regression + Decision Tree (.joblib)
        detect_live.py  ──► classify new flows (attack test file, pcap or live capture)
```

> **Every step is a Docker command.** You only need Docker installed and running. Python, Java, CICFlowMeter and tcpdump all run inside containers, with the same versions we used.

**Run every command from inside this `lab2/` folder** (in a macOS/Linux terminal, or WSL on Windows).

---

## Contents of this folder

| File | Used in | Purpose |
| --- | --- | --- |
| `lab2.pcapng` | Task 1 | Our own traffic, captured with Wireshark on our laptop (167 MB) |
| `cicflowmeter/Dockerfile` | Task 1 | Builds CICFlowMeter (Java tool from CIC) in a Linux container |
| `preprocess.py` | Task 3 | Cleans the dataset, scales the features and selects the 20 best |
| `train_models.py` | Task 4 | Trains Logistic Regression and a Decision Tree and prints test metrics |
| `detect_live.py` | Task 4 | Classifies flows from a CSV, a pcap or a folder of rolling live captures |
| `Dockerfile.detect` | Task 4 | Extends the CICFlowMeter image with Python and scikit-learn |
| `../Dockerfile` | Tasks 2–4 | The `g7-python` image: Python 3.12 with the exact library versions we used |
| `expected_outputs/` | all | Our outputs, for comparison (see the table at the end) |

The dataset is in `../data/` (see `../data/README.md`).

### The Docker images used in this lab

| Image | Built from | Used for |
| --- | --- | --- |
| `g7-python` | `../Dockerfile` | Tasks 2–4: all Python scripts and checks |
| `cicflowmeter` | `cicflowmeter/Dockerfile` | Task 1: pcap → flows |
| `cicflowmeter-detect` | `Dockerfile.detect` | Task 4: the detector on pcap files and live captures |
| `debian:bookworm-slim` | official image | Task 1: tcpdump, to convert pcapng → pcap |

### How the Python commands work

All Python steps use the same pattern:

```
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab2 g7-python <command>
```

- `-v "$PWD/..":/pkg` mounts the whole package folder into the container as `/pkg`, so the container sees `../data/` too.
- `-w /pkg/lab2` makes the container start in this lab folder.
- `--rm` deletes the container when the command finishes.

All output files appear in this folder, as if the command had run locally.

---

## Step 0: Build the Python image (once)

```bash
docker build -t g7-python ..
```

- **What it does:** builds the image `g7-python` from `../Dockerfile`. It starts from the official `python:3.12-slim` image and installs the exact versions we used: numpy 2.5.5, pandas 3.1.1, scikit-learn 1.9.1, scipy 1.18.1, joblib 1.6.0, plus PyTorch 2.15.0 (CPU build) and Jupyter for Lab 3.
- **Time:** about 1–2 minutes. The image is about 2 GB.
- **Check:** `docker images g7-python` lists the image. Lab 3 uses the same image, so you only build it once.

---

## Task 1: Convert our capture into flows with CICFlowMeter

**Goal:** turn raw packets (`lab2.pcapng`) into network flows. A flow is one connection, described by about 80 statistics such as duration, packet counts, packet sizes, inter-arrival times and flags. These are the same kind of features the CIC-IDS2017 dataset contains, which is what later lets the trained model classify our own traffic.

### Step 1.1: Build the CICFlowMeter image

```bash
docker build --platform linux/amd64 -t cicflowmeter cicflowmeter/
```

- **What it does:**
  1. Starts from a Maven/Java 8 image.
  2. Installs `libpcap-dev`.
  3. Clones https://github.com/ahlashkari/CICFlowMeter.
  4. Registers the bundled `jnetpcap` library with Maven.
  5. Builds the tool with Gradle.

  The result is the image `cicflowmeter`, whose entry point is the `cfm` command-line tool.
- **Why `--platform linux/amd64`:** CICFlowMeter's native packet library (jnetpcap) only exists for x86-64. On Apple Silicon Macs, Docker runs the image under emulation.
- **Time:** a few minutes. It took 1.5 minutes on our Apple Silicon Mac; on a slower machine it can take up to 15 minutes, mostly the Gradle build.

### Step 1.2: Convert the capture from pcapng to pcap

```bash
docker run --rm -v "$PWD":/data -w /data debian:bookworm-slim sh -c \
  "apt-get update -qq && apt-get install -y -qq --no-install-recommends tcpdump >/dev/null && tcpdump -r lab2.pcapng -w lab2.pcap"
```

- **Why:** Wireshark saves captures as `.pcapng`, but CICFlowMeter expects the classic `.pcap` format.
- **What it does:** starts a small Debian container, installs `tcpdump` inside it and rewrites `lab2.pcapng` as `lab2.pcap` in this folder.
- **Expected output:** `reading from file lab2.pcapng, link-type EN10MB (Ethernet), snapshot length 524288`. The new `lab2.pcap` is about 164 MB.

### Step 1.3: Run CICFlowMeter

```bash
docker run --rm --platform linux/amd64 -v "$PWD":/data cicflowmeter /data/lab2.pcap /data/flows
```

- **What it does:** mounts this folder into the container as `/data`, reads `lab2.pcap`, groups the packets into flows and writes them to `flows/lab2.pcap_Flow.csv`.
- **Time:** under a minute.
- **Expected end of output:**

  ```
  lab2.pcap is done. total 2241 flows
  Packet stats: Total=132940,Valid=122373,Discarded=10567
  ```

  Our full console output is in `expected_outputs/task1_cicflowmeter_output.txt`.
- **If the container doesn't exit:** under x86 emulation, Java sometimes hangs after it has finished writing. If `flows/lab2.pcap_Flow.csv` exists and its size stops changing, press Ctrl-C. The file is complete.

### Step 1.4: Check the result

```bash
docker run --rm -v "$PWD":/lab2 -w /lab2 g7-python sh -c \
  "wc -l flows/lab2.pcap_Flow.csv && cmp flows/lab2.pcap_Flow.csv expected_outputs/task1_lab2.pcap_Flow.csv && echo 'identical to our output'"
```

**Expected output:**

```
2241 flows/lab2.pcap_Flow.csv
identical to our output
```

The file has **2,240 flows** (plus a header line) and 84 columns: 5 identifiers, Protocol, Timestamp, 76 features and `Label`. It is **byte-identical** to the output we got for the report. Every label is `NeedManualLabel`, because our capture is unlabelled. By protocol (report Table 2.1), there are 179 TCP flows, 884 UDP flows and 1,177 "protocol 0" flows.

---

## Task 2: Inspect the CIC-IDS2017 DDoS file

**Goal:** look at the labelled training data before pre-processing it. The file is included in `../data/`; see `../data/README.md` for its origin and checksum check.

```bash
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab2 g7-python python -c "
import pandas as pd
df = pd.read_csv('../data/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv', low_memory=False)
df.columns = df.columns.str.strip()
print(df.shape)
print(df['Label'].value_counts())"
```

**Expected output** (report Table 3.2):

```
(225745, 85)
Label
DDoS      128027
BENIGN     97718
Name: count, dtype: int64
```

---

## Task 3: Pre-processing and feature selection

**Goal:** make the dataset ready for machine learning and keep only the 20 most informative features.

### Step 3.1: Run the pre-processing

```bash
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab2 g7-python \
  python preprocess.py ../data/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv
```

The script runs these steps in order and prints the result of each:

| # | Step | Result on this file |
| --- | --- | --- |
| 1 | Load the CSV and strip the leading spaces from the column names | 225,745 rows × 85 columns |
| 2 | Print the label distribution and encode it: `BENIGN` → 0, `DDoS` → 1 | 56.7% DDoS, 43.3% BENIGN |
| 3 | Drop identifier columns (Flow ID, Source IP, Source Port, Destination IP, Timestamp), because they describe the test network, not the traffic | |
| 4 | Turn `Infinity` into NaN and drop rows with NaN. These come from flows with zero duration in `Flow Bytes/s` and `Flow Packets/s`. | 34 rows dropped (0.015%) |
| 5 | Drop constant columns and columns that duplicate another column | 10 constant + 9 duplicate columns dropped → 60 features |
| 6 | Min-max scale every feature to [0, 1] | |
| 7 | Rank the features with `SelectKBest(f_classif)` (ANOVA F-test) and keep the top 20 | Top 5: Bwd Packet Length Mean, Bwd Packet Length Max, Bwd Packet Length Std, Destination Port, Protocol |
| 8 | Save the outputs | 225,711 rows × 21 columns |

- **Time:** about 30–60 seconds.
- **Output files:**
  - `ddos_top20_scaled.csv`: 225,711 rows with the 20 selected, scaled features and `Label`
  - `feature_scores.csv`: the ranking of all 60 features with their F-scores
- Our full console output is in `expected_outputs/task3_preprocess_output.txt`.

### Step 3.2: Check that the output is identical to ours

```bash
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab2 g7-python sh -c \
  "sha256sum -c ../data/SHA256SUMS_lab3_inputs.txt && cmp feature_scores.csv expected_outputs/feature_scores.csv && echo 'feature_scores.csv identical to our output'"
```

**Expected output:**

```
ddos_top20_scaled.csv: OK
feature_scores.csv: OK
feature_scores.csv identical to our output
```

---

## Task 4: Train the classifiers and use them for detection

### Step 4.1: Train Logistic Regression and a Decision Tree

> **Run Task 3 first.** The training script reads the list of the 20 features from `feature_scores.csv`.

```bash
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab2 g7-python \
  python train_models.py ../data/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv
```

- **What it does:**
  1. Loads the raw CSV, keeps the 20 features from `feature_scores.csv` and drops rows with Infinity/NaN. That leaves 225,745 flows.
  2. Splits the data 80/20, stratified by label, with `random_state=42`: 180,596 training flows and 45,149 test flows.
  3. For each model, builds a pipeline `MinMaxScaler → classifier`, so the scaler learns from the training data only.
  4. Trains each model, prints its metrics and confusion matrix, and saves it.
- **Time:** a few seconds.
- **Output files:** `logreg.joblib` and `dtree.joblib`. Each holds the model, its scaler and the feature list.

**Expected results** (report Table 5.1). Our full console output is in `expected_outputs/task4_train_models_output.txt`.

| Model | Accuracy | Precision | Recall | F1 | False alarms (FP) | Missed attacks (FN) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Logistic Regression | 0.9701 | 0.9503 | 0.9996 | 0.9743 | 1,339 | 9 |
| Decision Tree | 0.9995 | 0.9998 | 0.9993 | 0.9996 | 5 | 17 |

### Step 4.2: Test the detector with known attack flows

**Goal:** show that the detection pipeline raises alarms for DDoS traffic. Launching a real DDoS is not acceptable on a normal network, so we feed it the first 200 DDoS flows from the dataset (report Section 5.2.3).

**4.2.a Create `attack.csv`** (the header line plus the first 200 DDoS rows):

```bash
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab2 g7-python sh -c \
  "head -1 ../data/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv > attack.csv && grep ',DDoS' ../data/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv | head -200 >> attack.csv && wc -l attack.csv"
```

Expected: `201 attack.csv`.

**4.2.b Classify it** with the decision tree (the default model):

```bash
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab2 g7-python python detect_live.py --file attack.csv
```

**Expected output** (also in `expected_outputs/task4_attack_test_output.txt`):

```
Model: Decision Tree (20 features)
[hh:mm:ss] attack.csv: 200 flows -> 200 DDoS, 0 BENIGN
    DDoS        172.16.0.1:49650 -> 192.168.10.50:80       TCP  p=1.0
    ...
```

All 200 flows are classified as DDoS with probability 1.0. The per-flow predictions are appended to `predictions.csv`; ours are in `expected_outputs/task4_attack_test_predictions.csv`. To use the logistic regression instead, add `--model logreg.joblib`.

### Step 4.3: The detector container (CICFlowMeter + model)

**Goal:** the deployable detector. It converts captures to flows with CICFlowMeter and classifies them, all in one container.

**4.3.a Build the detector image** (needs the `cicflowmeter` image from Step 1.1):

```bash
docker build --platform linux/amd64 -f Dockerfile.detect -t cicflowmeter-detect .
```

This adds Python, pandas and scikit-learn 1.9.1 to the CICFlowMeter image (about 1 minute).

**4.3.b Run it on the attack flows and on our own capture:**

```bash
docker run --rm --platform linux/amd64 -v "$PWD":/work cicflowmeter-detect --file attack.csv
docker run --rm --platform linux/amd64 -v "$PWD":/work cicflowmeter-detect --file lab2.pcap
```

**Expected output:**

```
[hh:mm:ss] attack.csv: 200 flows -> 200 DDoS, 0 BENIGN
...
[hh:mm:ss] lab2.pcap: 2240 flows -> 0 DDoS, 2240 BENIGN
```

For `lab2.pcap`, the container runs CICFlowMeter first (writing `flows_live/lab2.pcap_Flow.csv`) and then classifies all 2,240 flows of our normal traffic as BENIGN. There are no false alarms.

### Step 4.4 (optional): Live detection

This step classifies live traffic every 20 seconds: tcpdump writes rolling capture files to `live/`, and the detector container converts and classifies each finished file.

**Terminal 1: capture traffic.**

- **On Linux**, run the capture in a container too. Replace `eth0` with your interface (`ip route | grep default` shows it):

  ```bash
  mkdir -p live
  docker run --rm --net=host --cap-add NET_RAW --cap-add NET_ADMIN -v "$PWD/live":/live debian:bookworm-slim sh -c \
    "apt-get update -qq && apt-get install -y -qq --no-install-recommends tcpdump >/dev/null && tcpdump -i eth0 -G 20 -w '/live/cap_%Y%m%d_%H%M%S.pcap'"
  ```

- **On macOS** (what we did for the report), Docker containers can't see the Mac's network interfaces, because they run inside a Linux VM. The capture is the only step that must run on the host:

  ```bash
  mkdir -p live
  sudo tcpdump -i en0 -G 20 -w 'live/cap_%Y%m%d_%H%M%S.pcap'
  ```

  `en0` is usually Wi-Fi; `route get default | grep interface` shows the right name.

**Terminal 2: run the detector** (in this folder too):

```bash
docker run -it --rm --platform linux/amd64 -v "$PWD":/work cicflowmeter-detect --captures live
```

Every 20 seconds a line appears, such as `[14:52:48] cap_20261107_145228.pcap: 57 flows -> 0 DDoS, 57 BENIGN`.

> **⚠️ Stop the capture when you are done.** tcpdump does **not** stop by itself: it keeps writing a new capture file every 20 seconds, even after you close the detector, until you stop it. Left running, it fills the disk (in our own test, a forgotten capture grew to 15 GB overnight). Follow "Stop everything you started" below.

On normal traffic, every flow should be BENIGN. In our 5-minute run (report Table 5.2), all 1,923 flows were benign. Live traffic is different every time, so only this qualitative result can be reproduced, not the flow counts.

---

## Stop everything you started

Do this when you have finished with Lab 2, especially after Step 4.4.

**1. Stop the live capture (Step 4.4).** In Terminal 1 (tcpdump), press **Ctrl-C**. Then check that no capture is still running:

```bash
pgrep -fl tcpdump          # must print nothing
```

If it still prints a `tcpdump` line (for example because the terminal was closed instead of stopped), stop it with:

```bash
sudo pkill tcpdump
```

On Linux, if you started the capture in a container, Ctrl-C stops it and `--rm` removes the container.

**2. Stop the detector (Step 4.4).** In Terminal 2, press **Ctrl-C**. The container is removed automatically (`--rm`).

**3. Check that no container is left running:**

```bash
docker ps                  # must show no lab2 containers
```

If CICFlowMeter hung in Step 1.3 and you closed the terminal, remove the leftover container with `docker rm -f <CONTAINER ID>` (the ID is shown by `docker ps`).

**4. Delete the generated files (optional).** The steps write their results into this folder. To get back to the original state:

```bash
rm -rf live flows flows_live lab2.pcap ddos_top20_scaled.csv feature_scores.csv \
       logreg.joblib dtree.joblib attack.csv predictions.csv
```

`expected_outputs/` and the scripts are not touched by this.

**5. Delete the Docker images (optional).** To free disk space (about 5 GB for this lab):

```bash
docker rmi g7-python cicflowmeter cicflowmeter-detect debian:bookworm-slim
```

## Our outputs (`expected_outputs/`)

| File | Step | Content |
| --- | --- | --- |
| `task1_cicflowmeter_output.txt` | 1.3 | Console output of CICFlowMeter |
| `task1_lab2.pcap_Flow.csv` | 1.3 | The 2,240 flows extracted from `lab2.pcapng` |
| `task3_preprocess_output.txt` | 3.1 | Console output of `preprocess.py` |
| `feature_scores.csv` | 3.1 | Ranking of all 60 features |
| `task4_train_models_output.txt` | 4.1 | Console output of `train_models.py` |
| `task4_attack_test_output.txt` | 4.2 | Detector output on the 200 attack flows |
| `task4_attack_test_predictions.csv` | 4.2 | Per-flow predictions for the 200 attack flows |

`ddos_top20_scaled.csv` (70 MB) is not included. Step 3.1 regenerates it, and Step 3.2 proves that it is identical to ours with its SHA-256 checksum.

---

## Changes compared with our original working folders

- The scripts (`preprocess.py`, `train_models.py`, `detect_live.py`) and the CICFlowMeter Dockerfile are unchanged.
- `Dockerfile.detect` now starts with `FROM cicflowmeter` instead of `FROM localhost/cicflowmeter`, so it builds with Docker as well as Podman. Its `pip3 install` line also has `--default-timeout=300 --retries 10`, so the build survives slow or unstable connections to the Python package server. The installed packages are the same.
- The new `../Dockerfile` (image `g7-python`) runs every Python step in a container. For the report, we used the `python:3.12-slim` image directly with `pip install` in each command.
- The dataset is stored once in `../data/` instead of being copied into each task folder.
