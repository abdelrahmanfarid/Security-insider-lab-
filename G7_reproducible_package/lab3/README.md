# Lab 3 — ML/DL models for DDoS detection and an eBPF/XDP defence (Group 7)

These instructions reproduce the five tasks of our Lab 3 report (G7.Report3, submitted separately):

| Task | What we did | Where |
| --- | --- | --- |
| 1 | Five classical classifiers: Gaussian Naive Bayes, Gradient Boosting, AdaBoost, KNN (k = 7), linear SVM | notebook |
| 2 | Three neural networks in PyTorch: MLP, LSTM, 1D-CNN | notebook |
| 3 | Compare all eight models on the same held-out test set (metrics, ROC curves, learning curves) | notebook → `artifacts/` |
| 4 | Our own XDP filter in C: per-source-IP blocklist plus a 1,000 packets/s rate limit, tested with victim, attacker and client containers | `xdp/` |
| 5 | Build xdp-tools v1.6.3 and use xdp-filter, xdpdump, xdp-bench and xdp-loader (which loads our filter next to xdp-filter) | `xdp/` |

> **Every step is a Docker command.** You only need Docker installed and running. Tasks 1–3 run in the `g7-python` container. Tasks 4–5 run in the `xdp-lab` and `xdp-tools` containers, started by two scripts that consist only of `docker` commands.

**Run every command from inside this `lab3/` folder** (in a macOS/Linux terminal, or WSL on Windows).

> The notebook `lab3_tasks_1_2_3.ipynb` is stored **already executed**. You can open it in Jupyter, VS Code or on GitHub and read every output and figure without running anything.

---

## Contents of this folder

| File / folder | Purpose |
| --- | --- |
| `lab3_tasks_1_2_3.ipynb` | Tasks 1–3: data loading, the 8 models, comparison and figures |
| `requirements.txt` | The exact Python package versions, installed into the `g7-python` image by `../Dockerfile` |
| `prepare_inputs.sh` | Creates the notebook's input files by running Lab 2's pre-processing, then verifies their checksums |
| `compare_results.py` | Compares your results with ours, model by model |
| `xdp/xdp_filter.c` | Task 4: the XDP program |
| `xdp/Makefile` | Compiles `xdp_filter.c` to eBPF bytecode with clang (inside the container) |
| `xdp/stats.py` | Prints the filter's counters and blocklist in readable form (inside the container) |
| `xdp/Dockerfile` | Task 4 image `xdp-lab`: Debian 12 + clang, libbpf, bpftool, iproute2, hping3, curl |
| `xdp/Dockerfile.xdptools` | Task 5 image `xdp-tools`: `xdp-lab` plus the build dependencies of xdp-tools |
| `xdp/run_demo.sh` | Task 4: runs the whole filter experiment with Docker |
| `xdp/run_xdp_tools.sh` | Task 5: builds xdp-tools and runs every experiment with Docker |
| `expected_outputs/artifacts/` | Our results for Tasks 1–3: `comparison.csv`, figures, predictions |
| `expected_outputs/*.txt` | Our Task 4 and Task 5 logs |

### How the Python commands work

All Part A commands use the same pattern:

```
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab3 g7-python <command>
```

- `-v "$PWD/..":/pkg` mounts the whole package folder into the container as `/pkg`, so the container also sees `../data/` and `../lab2/`.
- `-w /pkg/lab3` makes the container start in this lab folder.
- `--rm` deletes the container when the command finishes.

All output files appear in this folder.

---

# Part A: Tasks 1–3 (machine learning models)

These tasks take about 5 minutes in total, plus the one-time image build. No GPU is needed. Give Docker at least 4 GB of memory (Docker Desktop → Settings → Resources).

## Step A1: Build the Python image (once)

```bash
docker build -t g7-python ..
```

- **What it does:** builds the image `g7-python` from `../Dockerfile`. It starts from the official `python:3.12-slim` image and installs the exact versions in `requirements.txt`:
  - numpy 2.5.5, pandas 3.1.1, scikit-learn 1.9.1, scipy 1.18.1
  - matplotlib 3.11.2
  - PyTorch 2.15.0 (CPU build)
  - Jupyter's `nbconvert` and `ipykernel`, which execute the notebook from the command line
- **Time:** about 1–2 minutes. The image is about 2 GB. If you already built it for Lab 2, the build finishes immediately.
- **Check:**

  ```bash
  docker run --rm g7-python python -c "import torch, sklearn; print(torch.__version__, sklearn.__version__)"
  ```

  This prints `2.15.0+cpu 1.9.1`.

## Step A2: Prepare the input data

The notebook uses **the same data and the same 20 features as our Lab 2 models**, namely the output of Lab 2's `preprocess.py`. This command creates it:

```bash
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab3 g7-python bash prepare_inputs.sh
```

- **What it does:** runs `prepare_inputs.sh` inside the container, which:
  1. Copies `../data/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv` into this folder. The notebook also reads it once, to recover the original port numbers for the LSTM analysis.
  2. Runs `../lab2/preprocess.py` on it, which writes `ddos_top20_scaled.csv` and `feature_scores.csv` into this folder.
  3. Checks the SHA-256 hashes of both files against `../data/SHA256SUMS_lab3_inputs.txt`.
- **Time:** about 1 minute.
- **Expected end of output:**

  ```
  Checking the generated files against the ones used in our report:
  ddos_top20_scaled.csv: OK
  feature_scores.csv: OK
  ```

  Both `OK`s mean the inputs are byte-identical to ours.

## Step A3: Run the notebook and note this will take time

```bash
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab3 g7-python \
  jupyter nbconvert --to notebook --execute --inplace \
  --ExecutePreprocessor.kernel_name=python3 --ExecutePreprocessor.timeout=3600 \
  lab3_tasks_1_2_3.ipynb
```

- **What it does:** executes all 16 cells of `lab3_tasks_1_2_3.ipynb` in order inside the container and saves the notebook with the new outputs (`--inplace`).
  - `kernel_name=python3` runs the notebook with the container's Python, where all packages are installed.
  - `timeout=3600` gives each cell up to an hour. The default of 30 seconds is too short for training.
- **Time:** about 2–5 minutes. It took 1 minute 48 seconds on our MacBook. The CNN and the extra 40-epoch LSTM diagnostic take the longest.
- **Expected output:**

  ```
  [NbConvertApp] Converting notebook lab3_tasks_1_2_3.ipynb to notebook
  [NbConvertApp] Writing 265367 bytes to lab3_tasks_1_2_3.ipynb
  ```

  A warning about the kernel running over TCP without encryption is harmless and can be ignored.
- **If a cell fails:** nbconvert stops and prints the Python error of that cell. Usually an input file is missing, which means Step A2 was skipped.


**What the notebook does, cell by cell:**

| Part | What happens |
| --- | --- |
| Setup | Imports the libraries and fixes all random seeds (Python, NumPy and PyTorch, seed 42). PyTorch uses 4 CPU threads. |
| Data | Loads `ddos_top20_scaled.csv` (225,711 rows; DDoS = 1 is the positive class) and checks that the 20 columns match the ranking in `feature_scores.csv`. |
| Cleaning | Removes 1,408 rows whose feature values also occur with the opposite label, then all exact duplicates. This leaves **148,879 distinct flows**, so no flow can appear in both training and test data. |
| Split | Stratified 70/10/20 split with seed 42: **104,215** training, **14,888** validation (used only for early stopping of the neural networks) and **29,776** test flows. |
| Task 1 | Trains Gaussian NB, Gradient Boosting (100 trees), AdaBoost (100 stumps), KNN (k = 7) and a linear SVM. |
| Task 2 | Trains the MLP (20→64→32→1, dropout 0.1), the LSTM (hidden size 20) and the 1D-CNN (16/32 filters, kernel 3). Each uses Adam (lr 0.001), batch size 512, at most 15 epochs and early stopping with patience 3. The weights with the best validation loss are restored. |
| Task 3 | Evaluates all 8 models on the test set and writes the comparison table and three figures. |
| Diagnostic | Explains why the LSTM is weaker: which flows it gets wrong, and what happens when it trains for up to 40 epochs. |

**Output files in `artifacts/`:**

| File | Content | In the report |
| --- | --- | --- |
| `comparison.csv` | Accuracy, F1, precision, recall, ROC AUC, TN/FP/FN/TP and training time for each model | Table 4.1 |
| `metric_comparison.png` | False positives and negatives per model, plus F1 on a zoomed axis | Figure 4.1 |
| `roc_curves.png` | ROC curves with a log-scale false-positive axis (Task 1 and Task 2 models in separate panels) | Figure 4.2 |
| `learning_curves.png` | Training and validation loss per epoch for the MLP, LSTM and CNN | Figure 3.1 |
| `data_summary.json` | Row counts of the cleaning and the split | Section 1.2 |
| `network_history.json` | Loss values per epoch | – |
| `predictions.npz` | Test labels plus every model's predictions and scores | – |

## Step A4: Compare your results with ours

```bash
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab3 g7-python python compare_results.py
```

- **What it does:** reads your `artifacts/comparison.csv` and our `expected_outputs/artifacts/comparison.csv`. For each model it checks that TN, FP, FN and TP are **exactly** equal, and that accuracy, F1, precision, recall and ROC AUC differ by less than 0.000001. Training times are not compared, because they depend on the computer.
- **Expected output:**

  ```
  OK       AdaBoost           FP=0   FN=3   F1=0.99991
  OK       CNN                FP=7   FN=8   F1=0.99954
  OK       Gaussian NB        FP=0   FN=3   F1=0.99991
  OK       Gradient Boosting  FP=0   FN=1   F1=0.99997
  OK       KNN                FP=3   FN=6   F1=0.99972
  OK       LSTM               FP=84  FN=41  F1=0.99616
  OK       MLP                FP=3   FN=8   F1=0.99966
  OK       SVM (linear)       FP=7   FN=7   F1=0.99957

  All results match the report.
  ```

**Reference values (report Table 4.1, 29,776 test flows):**

| Model | Accuracy | F1 | Precision | Recall | ROC AUC | FP | FN |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Gradient Boosting | 0.99997 | 0.99997 | 1.00000 | 0.99994 | 1.000000 | 0 | 1 |
| Gaussian NB | 0.99990 | 0.99991 | 1.00000 | 0.99982 | 0.999908 | 0 | 3 |
| AdaBoost | 0.99990 | 0.99991 | 1.00000 | 0.99982 | 1.000000 | 0 | 3 |
| KNN | 0.99970 | 0.99972 | 0.99982 | 0.99963 | 0.999926 | 3 | 6 |
| MLP | 0.99963 | 0.99966 | 0.99982 | 0.99951 | 0.999996 | 3 | 8 |
| SVM (linear) | 0.99953 | 0.99957 | 0.99957 | 0.99957 | 0.999872 | 7 | 7 |
| CNN | 0.99950 | 0.99954 | 0.99957 | 0.99951 | 0.999997 | 7 | 8 |
| LSTM | 0.99580 | 0.99616 | 0.99484 | 0.99748 | 0.999860 | 84 | 41 |

**LSTM diagnostic cell** (report Section 4.3, Discussion). It should print `LSTM errors: 125 (FP 84, FN 41)` and `classified correctly by all 7 other models: 109`.

The last line of that cell retrains the LSTM for up to 40 epochs, to test whether more training helps. This is the only number that depends on the platform:

| Where it ran | 40-epoch LSTM result |
| --- | --- |
| macOS, Apple Silicon (local Python), used for the report | `FP 27, FN 14 (41 errors)` |
| Docker (Linux), as in this README | `FP 8, FN 55 (63 errors)` |

Over 40 epochs, tiny floating-point differences between the macOS and Linux builds of PyTorch add up. The conclusion in the report is the same on both platforms: longer training cuts the LSTM's errors from 125 to 41–63. The retrained LSTM is only a diagnostic and is not part of Table 4.1.

**About determinism:** all seeds are fixed, and repeated runs give identical predictions. Table 4.1 (all 8 models, including the three neural networks) matched exactly in Docker and in our original macOS run. On a different CPU type (for example an Intel PC), the neural networks could still differ by a few test errors because of floating-point differences, while the classical models should match exactly. If `compare_results.py` reports small differences only for the MLP, LSTM or CNN, this is the reason.

---

# Part B: Tasks 4 and 5 (eBPF/XDP)

XDP (eXpress Data Path) runs eBPF programs in the Linux kernel's network path, so these tasks need a **Linux kernel** and **privileged containers**. Docker provides both: Docker Desktop (macOS, Windows) runs a Linux VM, and Docker on Linux uses the host kernel.

The two scripts are fully automatic and consist **only of `docker` commands** (`docker build`, `docker network create`, `docker run --privileged`, `docker exec`, `docker rm`). They build the images, create a private network with three containers, run every experiment inside the containers, write a log and clean up afterwards.

**How long it takes** (measured with Docker Desktop on our Apple Silicon MacBook):

| Command | Task | What takes the time | Time |
| --- | --- | --- | --- |
| `bash xdp/run_demo.sh` | 4 | Building the `xdp-lab` image (first run only), compiling the filter, the 5-second SYN flood, and the pings and waits between steps | **about 1.5 minutes** (1 min 22 s in our run, including the image build) |
| `bash xdp/run_xdp_tools.sh` | 5 | Building the `xdp-tools` image, cloning and compiling xdp-tools v1.6.3, the 5-second and 9-second floods | **about 2 minutes** (2 min 2 s in our run) |
| **Both together** | 4 + 5 | | **about 3.5 minutes** |

On a slower machine or Internet connection, allow up to 10–15 minutes in total; the image builds and the xdp-tools download and compilation depend on both. When the images are already built, a second run of Task 4 is faster, because only the test steps run.

```
Docker network 10.89.50.0/24
┌────────────────────┐   ┌────────────────────┐   ┌────────────────────┐
│ xdp-victim  .10    │◄──│ xdp-attacker  .20  │   │ xdp-client  .30    │
│ XDP filter on eth0 │   │ ping, hping3 SYN   │   │ curl (normal user) │
│ web server :80     │◄──┼────────────────────┼───│                    │
└────────────────────┘   └────────────────────┘   └────────────────────┘
```

**Before you start:**
- Docker is running. On Linux, use a user who can start privileged containers, or root.
- The network `10.89.50.0/24` and the container names `xdp-victim`, `xdp-attacker` and `xdp-client` must be free. If an earlier run was interrupted, the scripts remove its leftovers themselves.
- Start the scripts with `bash` as shown. If unzipping removed the executable permission of the `.sh` files, they still work this way.

> **Podman instead of Docker (optional):** the report run used a rootful Podman machine. To use Podman, put `DOCKER=podman` in front of the commands, for example `DOCKER=podman bash xdp/run_demo.sh`.

## Task 4: our XDP filter

### What the filter does (`xdp/xdp_filter.c`)

For every incoming IPv4 packet:
1. If the source IP is in the `blocklist` map, the packet is dropped. User space fills this map at run time: with `bpftool` in this test, or with the ML detector in a full system.
2. If this source has sent more than **1,000 packets in the current second**, the packet is dropped. Per-source counters are kept in the LRU map `src_rate`.
3. Otherwise the packet passes. Non-IPv4 and truncated packets always pass.

Every verdict is counted in the per-CPU array `xdp_stats`, which `xdp/stats.py` prints.

### Step B1: Run the Task 4 experiment

```bash
bash xdp/run_demo.sh
```

To keep the containers running afterwards for your own tests, use `KEEP=1 bash xdp/run_demo.sh`. **The containers then keep running until you remove them**; see "Stop everything you started" at the end.

The script runs these steps and logs every command with its output:

| Step | What happens | What you should see |
| --- | --- | --- |
| Setup | `docker build -t xdp-lab`, `docker network create`, and 3 privileged containers. Mounts bpffs and starts a web server in the victim. | `bpffs ok`, `web server started` |
| 1. Attach | Compiles `xdp_filter.c` with clang **inside the victim** and attaches it to `eth0` in generic mode (`xdpgeneric`) | `prog/xdp ... name xdp_ddos_filter`, plus the 3 maps |
| 2. Normal traffic | The attacker pings, the client fetches the web page | ping 3/3 received, `HTTP 200`, a small `passed` count (11 in the report run, 20 in our Docker run, depending on background ARP/IPv6 packets) |
| 3. SYN flood | The attacker floods port 80 with `hping3 --flood` for 5 seconds. The client fetches the page during the flood. | Client still gets `HTTP 200`; `dropped (rate limit)` ≈ 99.9% of the packets sent; about 1,000 attacker packets per second pass |
| 4. Blocklist | `bpftool map update name blocklist key 10 89 50 20 ...` adds the attacker | Attacker: ping 0/3 and `curl: no answer`; client: `HTTP 200`; `dropped (blocklist)` = 6 |
| 5. Unblock | Removes the attacker from the blocklist and detaches the program | Attacker ping works again (2/2); `no XDP program attached` |

- **Time:** about 1.5 minutes (1 min 22 s in our run), including the image build.
- **Output:** `xdp/results/demo_output.txt`. Compare it with ours in `expected_outputs/demo_output.txt`.

| | Report run (Podman) | Our Docker run |
| --- | --- | --- |
| SYNs sent in 5 s | 2,351,538 | 2,169,864 |
| Dropped by the rate limit | 2,348,542 (99.87%) | 2,166,868 (99.86%) |
| Passed in total | 6,020 | 6,026 |
| Client during the flood | `HTTP 200` in 3.4 ms | `HTTP 200` in 3.0 ms |
| Dropped by the blocklist | 6 | 6 |

The absolute packet counts **will differ** on your machine, because flood speed depends on the CPU. What must reproduce is the behaviour:
- the flood is cut to about 1,000 packets/s
- the client is unaffected
- the blocklisted attacker gets no answer
- unblocking restores access

## Task 5: xdp-tools

### Step B2: Run the Task 5 experiment

This needs **Internet access**, because the script clones xdp-tools from GitHub inside the victim container.

```bash
bash xdp/run_xdp_tools.sh
```

| Step | What happens | What you should see |
| --- | --- | --- |
| Setup | `docker build` of `xdp-lab` and `xdp-tools`; the victim uses the `xdp-tools` image | Kernel version, OS, CPU count |
| 1. Build | Clones **xdp-tools v1.6.3** in the victim and runs `./configure && make -j4 && make install`. The full log goes to `xdp/results/xdp_tools_build_log.txt`. | `exit code: 0`, `Found clang ... version 14`; `ls /usr/local/sbin` lists `xdp-filter`, `xdp-loader`, `xdpdump`, `xdp-bench` and others |
| 2. bpffs | First tries `xdp-filter load` **without** the BPF file system mounted, to show the error, then mounts it | `exit code 1` here is **expected**, followed by the mounted `/sys/fs/bpf` |
| 3. Block IP | `xdp-filter load -m skb eth0`, then `xdp-filter ip 10.89.50.20 --mode src` | Attacker ping 0/3; client `HTTP 200` |
| 4. Block port | `xdp-filter port 80`, then `--remove` | Client `HTTP 000` (blocked), then `HTTP 200` again |
| 5. xdpdump | Captures packets at the XDP hook with their verdict | The attacker's 42-byte ARP packets marked `DROP`, the client's TCP packets `PASS` |
| 6. Our filter | Loads our `xdp_filter.o` with `xdp-loader` next to xdp-filter and floods for 5 s | `xdp-loader status` shows both programs (priorities 10 and 50); client `HTTP 200`; our rate limit drops ≈ 99.9% |
| 7. Unload | Unloads everything | `xdp-loader status` shows no programs |
| 8. xdp-bench | `xdp-bench drop` during a 9 s flood | Packets dropped per second |

- **Time:** about 2 minutes (2 min 2 s in our run), mostly the xdp-tools build. A slower machine or Internet connection can take up to 10 minutes.
- **Output:** `xdp/results/xdp_tools_output.txt` and `xdp/results/xdp_tools_build_log.txt`. Compare them with the files in `expected_outputs/`.

| Step | Report run (Podman) | Our Docker run |
| --- | --- | --- |
| xdp-tools build | `exit code: 0`, clang 14 | `exit code: 0`, clang 14 |
| Block attacker IP | ping 0/3, client `HTTP 200` | ping 0/3, client `HTTP 200` |
| Block port 80, then remove | `HTTP 000`, then `HTTP 200` | `HTTP 000`, then `HTTP 200` |
| xdpdump | ARP `DROP`, TCP `PASS` | ARP `DROP`, TCP `PASS` |
| Our filter next to xdp-filter, 5 s flood | 2,306,253 sent, 2,303,754 dropped (99.89%), client `HTTP 200` | 2,923,168 sent, 2,920,668 dropped (99.91%), client `HTTP 200` |
| xdp-bench drop | ≈ 303,000 packets/s | ≈ 599,000 packets/s |

**Why the blocked attacker's pings show up as ARP drops:** xdp-filter also applies IP rules to the sender address of ARP packets. The blocked attacker can't resolve the victim's MAC address, so it never sends the ICMP pings (report Section 5.4).

---

## Stop everything you started

The scripts in Part B remove their containers and network at the end by themselves. You only need to clean up if you used `KEEP=1` or interrupted a script with Ctrl-C.

**1. Remove the XDP containers and their network (after `KEEP=1` or an interrupted run):**

```bash
docker rm -f xdp-victim xdp-attacker xdp-client
docker network rm xdpnet
```

**2. Check that nothing is left running:**

```bash
docker ps                  # must show no xdp-* containers
```

**3. Delete the generated files (optional).** The steps write their results into this folder. To get back to the original state:

```bash
rm -rf artifacts xdp/results xdp/xdp_filter.o ddos_top20_scaled.csv feature_scores.csv \
       Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv
```

Step A3 also writes its new outputs **into** `lab3_tasks_1_2_3.ipynb`. To keep our original executed notebook, run Part A on a copy of the package.

**4. Delete the Docker images (optional).** To free disk space (about 3 GB for this lab):

```bash
docker rmi g7-python xdp-lab xdp-tools
```

---

## Changes compared with our original working folder

- The notebook code, the model settings and the XDP program (`xdp_filter.c`, `stats.py`, `Makefile`) are unchanged.
- The two XDP scripts now use Docker by default; we used Podman for the report (`DOCKER=podman` still works). The test steps are unchanged.
- `xdp/Dockerfile.xdptools` now starts with `FROM xdp-lab` instead of `FROM localhost/xdp-lab`, so it builds with Docker as well as Podman.
- The new `../Dockerfile` (image `g7-python`) replaces our local virtual environment, which was tied to one group member's computer.
- `prepare_inputs.sh` and `compare_results.py` are new helper scripts for reproduction.
- The notebook is run with Jupyter's standard `nbconvert` command inside the container.
