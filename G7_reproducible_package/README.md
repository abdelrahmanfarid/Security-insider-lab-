# Security Insider Lab — Group 7: reproducible package for Labs 2, 3 and 4

**Group 7:** Abdelrahman Salama (118496) and Mohamed Helaly (118043)

This package contains all the code, data and instructions needed to rerun the work in our Lab 2, Lab 3 and Lab 4 reports and check that the results match. Each lab has its own README with detailed step-by-step instructions. This file gives the overview and the order to run things in.

---

## Everything is dockerized

**Every step of all three labs is a Docker command, so Docker is the only thing you need to reproduce all of our results.** No Python, Java, compilers or network tools have to be installed on the host. Every run uses exactly the same software versions we used for the reports, regardless of the operating system.

| Container image | Defined in | What runs in it |
| --- | --- | --- |
| `g7-python` | `Dockerfile` (this folder) | Python 3.12 with pinned numpy, pandas, scikit-learn, PyTorch and Jupyter. It runs Lab 2 Tasks 2–4 (pre-processing, training, attack test), Lab 3 Tasks 1–3 (all 8 models, the notebook and the comparison), and all checksum and comparison checks. |
| `cicflowmeter` | `lab2/cicflowmeter/Dockerfile` | CICFlowMeter (Java 8), built from source. It runs Lab 2 Task 1 (pcap → flows). |
| `cicflowmeter-detect` | `lab2/Dockerfile.detect` | CICFlowMeter plus Python and scikit-learn. It runs the Lab 2 Task 4 detector on pcap files and live captures. |
| `debian:bookworm-slim` | official image | `tcpdump`, to convert the Wireshark capture (Lab 2 Task 1) |
| `xdp-lab` | `lab3/xdp/Dockerfile` | Debian 12 with clang, libbpf, bpftool and hping3. It runs the victim, attacker and client containers of Lab 3 Task 4 (our XDP filter). |
| `xdp-tools` | `lab3/xdp/Dockerfile.xdptools` | The `xdp-lab` image plus the build tools for xdp-tools. It runs Lab 3 Task 5. |
| `localhost/xdp-lab`, `localhost/xdp-tools` | `lab4/task1-xdp-tools/` | The same kind of images for Lab 4 Task 1 (xdp-filter and xdpdump), plus tcpdump |
| `localhost/lab4-server`, `localhost/lab4-detector` | `lab4/task2-realtime/server/`, `detector/` | The Lab 4 real-time cycle: XDP filter, capture and filter agent; CICFlowMeter and the Decision Tree |
| `localhost/lab4-train` | `lab4/task2-realtime/train/` | Retraining the Lab 4 model (optional) |
| `localhost/lab4-dashboard` | `lab4/task3-dashboard/` | The Lab 4 dashboard (React front-end + Fastify API) |
| `nginx:alpine`, `httpd:alpine`, `alpine:3` | official images | Lab 4 Task 4 servers and clients, and the Task 2 clients |

How this gives reproducibility:
- **Pinned software:** Python 3.12, exact library versions, Java 8 for CICFlowMeter, the xdp-tools release v1.6.3, and the dashboard's npm packages from `package-lock.json`.
- **No dependency on the host system:** the same commands work on macOS, Linux and Windows (WSL), as long as Docker is running.
- **Verified:** we rebuilt every image from these Dockerfiles and ran every command in the READMEs. All results tables of both reports were reproduced exactly (see Section 6).

The only exception is the optional live-traffic capture on macOS (Lab 2, Step 4.4): Docker containers on a Mac can't see the Mac's network interfaces, so that one command uses the host's `tcpdump`. On Linux it runs in a container too.

---

## 1. What is in the package

```
G7_reproducible_package/
│
├── README.md                  ← this file (overview)
├── Dockerfile                 ← the g7-python image (Python 3.12 + pinned libraries)
│
├── data/                      ← input dataset shared by both labs
│   ├── README.md              where the data comes from, how to verify it
│   ├── Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv   (CIC-IDS2017, 96 MB)
│   ├── SHA256SUMS.txt         checksum of the dataset
│   └── SHA256SUMS_lab3_inputs.txt   checksums of the files Lab 2 generates and Lab 3 uses
│
├── lab2/                      ← Lab 2: flows, pre-processing, LogReg / Decision Tree, detector
│   ├── README.md              step-by-step instructions for Tasks 1–4
│   ├── lab2.pcapng            our own Wireshark capture (input of Task 1)
│   ├── cicflowmeter/Dockerfile
│   ├── preprocess.py  train_models.py  detect_live.py  Dockerfile.detect
│   └── expected_outputs/      our outputs (flows, console logs, rankings, predictions)
│
├── lab3/                      ← Lab 3: 8 ML/DL models, comparison, XDP filter, xdp-tools
│   ├── README.md              step-by-step instructions for Tasks 1–5
│   ├── lab3_tasks_1_2_3.ipynb the notebook for Tasks 1–3 (stored already executed)
│   ├── prepare_inputs.sh  compare_results.py  requirements.txt
│   ├── xdp/                   Tasks 4–5: XDP filter source, Dockerfiles and test scripts
│   └── expected_outputs/      our results (comparison table, figures) and XDP logs
│
└── lab4/                      ← Lab 4: DDoS defence with eBPF/XDP
    ├── README.md              step-by-step instructions for Tasks 1–4
    ├── task1-xdp-tools/       xdp-filter and xdpdump (script, Dockerfiles, our XDP filter)
    ├── task2-realtime/        real-time cycle: capture → CICFlowMeter → classifier → XDP filter
    ├── task3-dashboard/       React + TypeScript dashboard of the cycle
    ├── task4-containers/      Nginx, Apache and a client container
    └── taskN/expected_outputs/ our outputs of each task
```

## 2. How the labs depend on each other

```
data/Friday-...DDos.pcap_ISCX.csv
        │
        ▼
lab2/preprocess.py  (Lab 2, Task 3)  ──►  ddos_top20_scaled.csv + feature_scores.csv
        │                                          │
        ▼                                          ▼
lab2/train_models.py  (Lab 2, Task 4)      lab3 notebook  (Lab 3, Tasks 1–3)
```

Lab 3 trains its models on the **output of Lab 2's pre-processing**: the same 20 features and the same scaled data. You don't need to run Lab 2 by hand before Lab 3, because Lab 3 Step A2 runs the Lab 2 pre-processing for you and checks that the generated files are identical to the ones we used.

Lab 4 is **self-contained**: it includes its own copies of the Lab 2 model and scripts (in `lab4/task2-realtime/`) and of the Lab 3 XDP filter, so it can be run without the other labs.

## 3. What you need

- **Docker:** Docker Desktop (macOS, Windows) or Docker Engine (Linux), running. Check with `docker info`.
- **Resources:** about 15 GB of free disk space for the images, and at least 4 GB of memory for Docker (Docker Desktop → Settings → Resources).
- **Internet access:** for downloading the base images and packages, and for cloning CICFlowMeter (Lab 2 Task 1, Lab 4 Task 2) and xdp-tools (Lab 3 Task 5, Lab 4 Task 1).
- **Free ports 8080, 8081 and 8088** for Lab 4 (Nginx, Apache, dashboard).
- **A terminal:** macOS/Linux (zsh or bash), or WSL on Windows.

## 4. Recommended order

| Step | Where | What | Time |
| --- | --- | --- | --- |
| 1 | package root | Build the `g7-python` image | ~1–2 min |
| 2 | `data/` | Verify the dataset checksum | seconds |
| 3 | `lab2/` | Tasks 2–4: dataset check, pre-processing, training, attack test | ~3 min |
| 4 | `lab3/` | Tasks 1–3: prepare inputs, run the notebook, compare results | ~5 min |
| 5 | `lab2/` | Task 1: build CICFlowMeter and convert `lab2.pcapng`; build and run the detector image | ~5 min |
| 6 | `lab3/` | Tasks 4–5: XDP filter (~1.5 min) and xdp-tools (~2 min) | ~3.5 min |
| 7 | `lab4/` | Task 1 xdp-tools (~3.5 min), Task 2 real-time cycle (~5 min, + ~1 min optional retraining), Task 3 dashboard (~15 s), Task 4 containers (~1 min); see `lab4/README.md` | ~11 min |

Steps 1–4 reproduce every number in the results tables of the Lab 2 and Lab 3 reports. Lab 4 has its own step-by-step guide in `lab4/README.md`.

## 5. Quick start (steps 1–4)

Run this from the package folder (`G7_reproducible_package/`):

```bash
# Step 1 - build the Python image (once)
docker build -t g7-python .

# Step 2 - verify the dataset
docker run --rm -v "$PWD/data":/data -w /data g7-python sha256sum -c SHA256SUMS.txt

# Step 3 - Lab 2: pre-processing + training + attack test
cd lab2
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab2 g7-python \
  python preprocess.py ../data/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab2 g7-python \
  python train_models.py ../data/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv
cd ..

# Step 4 - Lab 3: 8 models + comparison this can take a while  leave it to take its time
cd lab3
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab3 g7-python bash prepare_inputs.sh
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab3 g7-python \
  jupyter nbconvert --to notebook --execute --inplace \
  --ExecutePreprocessor.kernel_name=python3 --ExecutePreprocessor.timeout=3600 \
  lab3_tasks_1_2_3.ipynb
docker run --rm -v "$PWD/..":/pkg -w /pkg/lab3 g7-python python compare_results.py
cd ..
```

The last command should end with `All results match the report.` The lab READMEs explain what each command does and show the output to expect at every step.

## When you are done: stop everything you started

Some steps keep running until you stop them. **Please check these before you finish**, because a forgotten live capture or container keeps using disk space, ports and CPU:

| Started in | What keeps running | How to stop it |
| --- | --- | --- |
| Lab 2, Step 4.4 | `sudo tcpdump` live capture: writes a new file every 20 s **forever** | **Ctrl-C** in its terminal; check with `pgrep -fl tcpdump` (must print nothing), else `sudo pkill tcpdump` |
| Lab 2, Step 4.4 | the live detector container | **Ctrl-C** in its terminal |
| Lab 3 Part B with `KEEP=1` | `xdp-victim`, `xdp-attacker`, `xdp-client` | `docker rm -f xdp-victim xdp-attacker xdp-client; docker network rm xdpnet` |
| Lab 4 Task 2 with `KEEP=1` | the real-time cycle (`rt-*` containers) | `(cd lab4/task2-realtime && docker compose down)` |
| Lab 4 Task 3 | the dashboard (restarts with Docker by itself) | `(cd lab4/task3-dashboard && docker compose down)` |
| Lab 4 Tasks 1/4 with `KEEP=1` | `xdp-*` / `lab4-*` containers | see "Stop everything you started" in `lab4/README.md` |

Final check:

```bash
docker ps                  # must show no containers from these labs
pgrep -fl tcpdump          # must print nothing
```

Each lab README has a section **"Stop everything you started"** with the full steps, including how to delete the generated files and the Docker images.

## 6. What we verified before submitting

We ran every Docker command in these READMEs from a clean copy of the package (Lab 4 on 6 December 2026), with all images built from scratch on Docker Desktop 28 (Apple Silicon Mac):

| Part | Result |
| --- | --- |
| Dataset | SHA-256 checksum OK |
| Lab 2 Task 1 | `lab2.pcapng` → `lab2.pcap` → CICFlowMeter: 2,240 flows, **byte-identical** to our original output |
| Lab 2 Task 2 | 225,745 rows, 128,027 DDoS / 97,718 BENIGN, as in report Table 3.2 |
| Lab 2 Task 3 | `ddos_top20_scaled.csv` and `feature_scores.csv` **byte-identical** (SHA-256); all feature scores as in Table 4.2 |
| Lab 2 Task 4 | LogReg and Decision Tree metrics and confusion matrices exactly as in Table 5.1. The detector classified the 200 attack flows as 200/200 DDoS and all 2,240 flows of our own capture as BENIGN. |
| Lab 3 Tasks 1–3 | All values of Table 4.1 (8 models) identical; data split and LSTM error analysis (125 errors, 109 unique) identical |
| Lab 3 Task 4 | XDP filter: the flood was rate-limited (99.86% dropped), the client was unaffected, the blocklisted attacker was cut off, and unblocking restored access |
| Lab 3 Task 5 | xdp-tools v1.6.3 built and all tools behaved as in the report. Our filter dropped 99.91% of the flood next to xdp-filter. |
| Lab 4 Task 1 | xdp-tools v1.6.3 built; all 16 sections behaved as in the report (IP, port and MAC rules, deny policy, xdpdump options, libpcap fallback). Our filter dropped 99.92% of the flood next to xdp-filter |
| Lab 4 Task 2 | Retraining: `feature_scores.csv` and the Decision Tree `dtree.joblib` **byte-identical**. Real-time cycle: 251 live flows, all BENIGN; 20/20 replayed DDoS records detected; the tester blocked by XDP in the same second; the client 0 failed requests |
| Lab 4 Task 3 | The dashboard built from scratch and served the page and all API data (`/api/health` → `{"ok":true}`) |
| Lab 4 Task 4 | Nginx and Apache served their pages; all pings 3/3 on the shared network; no communication from another network until it was connected |

**Expected differences:**
- **Training times:** they depend on the computer.
- **XDP packet counts and rates, and the Lab 4 traffic counts:** they depend on the machine and on timing, but the behaviour is the same.
- **The 40-epoch LSTM diagnostic:** it shows 63 errors in Docker instead of the report's 41, caused by floating-point differences between macOS and Linux. See `lab3/README.md`, Step A4.
- **Not tested end to end:** the optional live-capture step (Lab 2, Step 4.4), because it depends on live traffic.
