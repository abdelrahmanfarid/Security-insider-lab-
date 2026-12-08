# Lab 4 — DDoS defence (filtration) with eBPF/XDP (Group 7)

These instructions reproduce the four tasks of our Lab 4 report (G7.Report4, submitted separately):

| Task | What we did | Folder |
| --- | --- | --- |
| 1 | Download, build and configure **xdp-tools** v1.6.3; run every **xdp-filter** command and the **xdpdump** examples; load our own XDP filter next to xdp-filter | `task1-xdp-tools/` |
| 2 | A complete **real-time cycle**: capture packets → flowmeter (CICFlowMeter) → classifier (our Lab 2 Decision Tree) → filter (our Lab 3 XDP program in the kernel) | `task2-realtime/` |
| 3 | A **front-end**: a React + TypeScript dashboard that shows the Task 2 cycle live and lets an operator block/unblock sources | `task3-dashboard/` |
| 4 | **Containerization**: an Nginx container, an Apache container and a client container that pings both; is communication possible or not? | `task4-containers/` |

> **Every step is a Docker command.** You only need Docker (with `docker compose`) installed and running, plus Internet access. All tools (xdp-tools, CICFlowMeter, Python, Node.js, Nginx, Apache) run inside containers.

**Run every command from inside this `lab4/` folder** (in a macOS/Linux terminal, or WSL on Windows). Start the scripts with `bash` as shown: then they also work if unzipping removed the executable permission of the `.sh` files.

---

## Contents of this folder

| Path | Purpose |
| --- | --- |
| `task1-xdp-tools/run_xdp_tools.sh` | Task 1: builds the images, starts 3 containers, builds xdp-tools, runs all 16 test sections, cleans up |
| `task1-xdp-tools/Dockerfile`, `Dockerfile.xdptools` | Images `localhost/xdp-lab` (Debian 12 + clang, libbpf, bpftool, hping3) and `localhost/xdp-tools` (+ build tools for xdp-tools, tcpdump) |
| `task1-xdp-tools/xdp_filter.c`, `Makefile`, `stats.py` | Our own XDP filter from Lab 3 (blocklist + 1,000 packets/s rate limit per source), loaded with `xdp-loader` in section 14 |
| `task2-realtime/run_realtime.sh` | Task 2: builds the images, starts the cycle, runs the normal-traffic phase and the detection → filter test, writes a summary |
| `task2-realtime/docker-compose.yml` | The 4 containers of the cycle, their network `lab4rt` and the shared `results/` folder |
| `task2-realtime/server/` | The protected server: XDP filter (`xdp_filter.c`), `filter_agent.py` (alerts → XDP blocklist), tcpdump capture, web server |
| `task2-realtime/detector/` | CICFlowMeter + classifier (`detect_live.py`), the trained Decision Tree (`models/dtree.joblib`), `replay_flows.py` and 200 recorded CICIDS2017 DDoS flow records (`attack_flows.csv`) |
| `task2-realtime/client/traffic.sh` | Normal-traffic generator for the two client containers |
| `task2-realtime/train/` | Retrains the Decision Tree from the CICIDS2017 dataset (`data/…csv.gz`, the same file as `../data/`, gzip-compressed) |
| `task3-dashboard/` | The dashboard: React front-end (`web/`), Fastify API (`api/`), shared types, Dockerfile and Compose file |
| `task4-containers/run_containers.sh` | Task 4: deploys the three containers, runs every check, cleans up |
| `task4-containers/docker-compose.yml`, `nginx/`, `apache/` | The same deployment as a Compose file; the custom start pages of both servers |
| `taskN/expected_outputs/` | Our outputs from the report run, for comparison (listed at the end) |

Each script writes its output into a `results/` folder inside its task folder. Our original outputs are kept separately in `expected_outputs/`, so a rerun never overwrites them.

### The Docker images used in this lab

| Image | Built from / source | Used for |
| --- | --- | --- |
| `localhost/xdp-lab`, `localhost/xdp-tools` | `task1-xdp-tools/Dockerfile`, `Dockerfile.xdptools` | Task 1: victim, attacker and client containers |
| `localhost/lab4-server` | `task2-realtime/server/Dockerfile` | Task 2: server with XDP filter, capture and filter agent |
| `localhost/lab4-detector` | `task2-realtime/detector/Dockerfile` (`linux/amd64`) | Task 2: CICFlowMeter + classifier |
| `localhost/lab4-train` | `task2-realtime/train/Dockerfile` | Task 2 (optional): retraining the model |
| `localhost/lab4-dashboard` | `task3-dashboard/Dockerfile` | Task 3: dashboard and API |
| `alpine:3`, `nginx:alpine`, `httpd:alpine` | official images | Task 2 clients; Task 4 servers and client |

---

## Before you start

- **Docker is running** (Docker Desktop on macOS/Windows, or Docker Engine on Linux). On Linux, use a user who can start privileged containers, or root: Tasks 1 and 2 load XDP programs into the kernel, which needs privileged containers.
- **Ports 8080, 8081 and 8088 are free** on your computer. Task 4 publishes Nginx on 8080 and Apache on 8081; the Task 3 dashboard uses 8088.
- **Internet access**: the images download packages, and the builds clone xdp-tools and CICFlowMeter from GitHub.
- Give Docker at least **4 GB of memory** (Docker Desktop → Settings → Resources).

**How long each task takes.** We measured every step on a fresh copy of this folder, with every image built from scratch (Docker Desktop on an Apple Silicon MacBook, fast Internet connection):

| Step | Command | What takes the time | Measured | Allow up to |
| --- | --- | --- | --- | --- |
| Task 1 | `bash task1-xdp-tools/run_xdp_tools.sh` | Building 2 images, compiling xdp-tools, the 16 test sections (two SYN floods) | **3 min 18 s** | 10 min |
| Task 2, optional retraining | `bash task2-realtime/train/train.sh` | Building the training image, feature selection and training on 225,745 flows | **46 s** | 5 min |
| Task 2 | `KEEP=1 bash task2-realtime/run_realtime.sh` | Building the server and detector images (CICFlowMeter), then a fixed 120 s of normal traffic + 70 s for the detection → filter test | **5 min 14 s** | 20 min |
| Task 3 | `(cd task3-dashboard && docker compose up -d --build --force-recreate)` | Installing the npm packages and building the React front-end and the API | **14 s** | 5 min |
| Task 4 | `bash task4-containers/run_containers.sh` | Downloading 3 small images, the ping and HTTP checks | **1 min 9 s** | 5 min |
| **All tasks** | | | **about 11 min** | **about 45 min** |

The "allow up to" column is for a slower computer or Internet connection. Task 2 can take the longest there: its detector image runs as `linux/amd64` (CICFlowMeter only exists for x86-64), so on an ARM computer whose Docker emulates x86 without Rosetta, the CICFlowMeter build alone can take about 10 minutes. The 190 s of traffic in Task 2 are fixed and always take the same time. A second run of any task is faster, because Docker reuses the built images.



---

# Task 1: Configuration of eBPF/XDP (xdp-tools)

**Goal:** download and build xdp-tools from https://github.com/xdp-project/xdp-tools, then try **xdp-filter** (a packet filter in the kernel) and **xdpdump** (a packet capture tool at the XDP hook) with their example commands.

XDP (eXpress Data Path) runs small eBPF programs in the Linux kernel's network path, before the normal network stack sees a packet, and decides `PASS` or `DROP`. It needs a Linux kernel, so the test runs in three privileged containers on a private network:

| Container | IP | Role |
| --- | --- | --- |
| `xdp-victim` | 10.89.50.10 | xdp-tools installed here; web server on port 80; filters on `eth0` |
| `xdp-attacker` | 10.89.50.20 | pings and `hping3` SYN floods; the target of the block rules |
| `xdp-client` | 10.89.50.30 | normal user (ping, curl); must keep working |

The interfaces are virtual (veth), so XDP runs in **generic mode** (`-m skb`). The xdp-filter README examples use IPv6; we use **IPv4**, because the lab network is IPv4 only.

## Step 1.1: Run the Task 1 experiment

```bash
bash task1-xdp-tools/run_xdp_tools.sh
```

To keep the containers running afterwards for your own tests, use `KEEP=1 bash task1-xdp-tools/run_xdp_tools.sh`, then `docker exec -it xdp-victim bash` (and the same for `xdp-attacker`, `xdp-client`). **The containers then keep running until you remove them**; see "Stop everything you started" at the end.

- **What it does:** builds the two images, creates the network `xdpnet` (10.89.50.0/24), starts the three containers, then runs the 16 sections below inside them. Every command and its output is logged. At the end it removes the containers and the network.
- **Time:** about 3 minutes (3 min 18 s in our run, including the image builds).
- **If the containers from an earlier, interrupted run still exist:** the script removes them itself before it starts.
- **Output:** `task1-xdp-tools/results/xdp_tools_output.txt` (every step), `xdp_tools_build_log.txt` (the full xdp-tools build log) and `xdpdump_capture.pcap` (written by `xdpdump -w`; it can be opened in Wireshark). Check them as described in Step 1.2.

**What the 16 sections do and what you should see:**

| § | What happens | What you should see |
| --- | --- | --- |
| 1 | Clones **xdp-tools v1.6.3** in the victim and runs `./configure && make -j4 && make install` | `exit code: 0`; clang 14, bpftool 7.1.0, libbpf 1.1.2; `xdpdump version 1.6.3` |
| 2 | Tries `xdp-filter load` **before** the BPF file system is mounted, then mounts it | `bpffs not mounted?` and `exit code 1` are **expected**; then `bpf on /sys/fs/bpf` |
| 3 | `xdp-filter load -m skb eth0`; `xdp-filter ip 10.89.50.20 --mode src` | `xdp_dispatcher` + `xdpfilt_alw_all`; attacker ping **lost**; client `HTTP 200` |
| 4 | `xdp-filter port 80`, then `--remove`; `xdp-filter status` | Client `HTTP 000` (blocked), then `HTTP 200`; the status shows the rules and hit counters |
| 5 | `xdp-filter ether <attacker MAC> --mode src` | Attacker ping 0/2; client still 2/2; MAC hit counter 2 |
| 6 | `xdp-filter poll -i 1000` while the client pings every 10 ms | One line per second with the XDP_PASS rate (about 80 packets/s) |
| 7 | `xdpdump -D` | The interfaces and the dispatcher → `xdpfilt_alw_all` chain |
| 8 | `xdpdump --rx-capture entry,exit` | The attacker's packets with `exit[DROP]`, the client's TCP packets with `exit[PASS]` |
| 9 | `xdpdump -x` | A hex + ASCII dump of one packet |
| 10 | `xdpdump -w - \| tcpdump -r - -n`; `xdpdump -w file.pcap` | tcpdump decodes the client's HTTP exchange; `xdpdump_capture.pcap` is written |
| 11 | README example 1: `load -f tcp,udp` + `port 80`; then `-f tcp` | HTTP blocked, ping passes; `-f tcp` loads the smaller program `xdpfilt_alw_tcp` |
| 12 | README example 2: `load -f ipv4 -p deny` + `ip 10.89.50.30 -m src` (allow-list) | Only the client passes: client ping + HTTP OK; attacker ping 0/2 + `HTTP 000` |
| 13 | README example 3: deny policy + `port 80` + the client's IP | Client: ping and HTTP OK. Attacker: `HTTP 200` but ping 0/2 (only port 80 is allowed for it) |
| 14 | `xdp-loader` loads our `xdp_filter.o` next to xdp-filter; `xdpdump -p`; 5 s SYN flood | Our `xdp_ddos_filter` at priority 50; our rate limit drops ≈ 99.9% of the flood; client `HTTP 200` |
| 15 | Unloads everything; `xdpdump -i eth0` without an XDP program | `WARNING: ... capturing in legacy mode!` (libpcap fallback) |
| 16 | `xdp-bench drop -m skb eth0` during a SYN flood | `Average packets/s` (how fast generic XDP drops packets in this VM) |

**Our numbers** (report run, `expected_outputs/xdp_tools_output.txt`): in §14 the attacker sent 3,141,954 SYNs and our rate limit dropped 3,139,454 of them (99.92%); in §16 xdp-bench dropped about 654,000 packets/s. Your packet counts and rates **will differ**, because flood speed depends on the CPU. What must reproduce is the behaviour in the table.

## Step 1.2: Check the output

**Don't `diff` the file against `expected_outputs/`.** Most lines always differ: the kernel version, MAC addresses, program IDs, timestamps, packet counts, flood rates, and extra Docker Desktop interfaces (`tunl0`, `gre0`, …). Search `task1-xdp-tools/results/xdp_tools_output.txt` for the lines below instead (open it in an editor and use Find, or use `grep`). Each section starts with a header like `===== 3. xdp-filter …`, and every command is printed before its output, as `[victim]# …`, `[attacker]# …` or `[client]# …`. That shows which container each result belongs to.

To print every line that matters at once, in order (the second `grep` hides the echoed commands, which contain the same search words):

```bash
grep -nE '^=====|exit code|xdpdump version|bpf on|HTTP [0-9]|packet loss|exit\[DROP\]|xdpfilt_alw_tcp|xdpfilt_dny_ip|xdp_ddos_filter  |HTTP: GET|ICMP echo|legacy mode|^passed|dropped \(|Average packets' task1-xdp-tools/results/xdp_tools_output.txt | grep -vE '^[0-9]+:\['
```

In the table, **lost** means the ping line `2 packets transmitted, 0 received, 100% packet loss` and **OK** means `2 packets transmitted, 2 received, 0% packet loss`.

| § | Search for | Must find (in this order) | Shows |
| --- | --- | --- | --- |
| 1 | `exit code:` and `xdpdump version` | `exit code: 0` and `xdpdump version 1.6.3 using libbpf version 1.1.2` | xdp-tools built and installed |
| 2 | `exit code ` and `bpf on` | `exit code 1` (**must be 1**: the load fails without the BPF file system), then `bpf on /sys/fs/bpf type bpf` | Why the BPF file system must be mounted |
| 3 | `packet loss`, `HTTP` | attacker **lost**; client `HTTP 200` | The source-IP rule drops only the attacker |
| 4 | `HTTP` | `HTTP 000` (port 80 blocked), then `HTTP 200` (rule removed) | The port rule blocks everyone; `--remove` lifts it |
| 5 | `packet loss`, `src              2` | attacker **OK** (IP rule removed), attacker **lost** (MAC rule), client **OK**; the MAC rule has hit counter `2` | The MAC rule drops only the attacker |
| 6 | `XDP_PASS` | 3 lines `XDP_PASS … pkts (  NN pps)` with NN between about 70 and 100 | `xdp-filter poll` shows the live rate |
| 7 | `xdp_dispatcher` | `eth0  xdp_dispatcher  skb` followed by `=> 10  xdpfilt_alw_all` | The dispatcher chain |
| 8 | `exit[DROP]`, `exit[PASS]` | **exactly one** `xdpfilt_alw_all()@exit[DROP]: packet size 98 bytes` (the attacker's ping), several `@exit[PASS]` (the client's HTTP) and `HTTP 200` | xdpdump sees the filter's verdict |
| 9 | `0x0000:` | 7 lines of hex + ASCII (`0x0000:` to `0x0060:`) under `xdpdump -x` | Whole packet in hex |
| 10 | `HTTP: GET`, `ICMP echo request` | `HTTP: GET / HTTP/1.1` (from `-w - \| tcpdump`); then 2× `ICMP echo request` and another `HTTP: GET` (from the pcap file) | xdpdump's pcap output can be decoded |
| 11 | `HTTP`, `packet loss`, `xdpfilt_alw_tcp` | `HTTP 000`, ping **OK**, `xdpfilt_alw_tcp`, `HTTP 000` | The port rule only matches TCP/UDP; `-f tcp` loads a smaller program |
| 12 | `xdpfilt_dny_ip`, `packet loss`, `HTTP` | `xdpfilt_dny_ip`; client **OK** + `HTTP 200`; attacker **lost** + `HTTP 000` | Deny policy = allow-list: only the client passes |
| 13 | `packet loss`, `HTTP` | client **OK** + `HTTP 200`; attacker `HTTP 200` + **lost** | The attacker may only use TCP port 80 |
| 14 | `xdp_ddos_filter`, `HTTP`, `packets transmitted`, `dropped (` | `=> 50  xdp_ddos_filter`; client `HTTP 200`; `N packets transmitted, 0 packets received, 100% packet loss` (the flood); `dropped (blocklist) 0`; `dropped (rate limit)` above 99% of N | Our Lab 3 filter runs after xdp-filter and rate-limits the SYN flood, while the client still gets through |
| 15 | `legacy mode` | `capturing in legacy mode!` | Without an XDP program, xdpdump falls back to libpcap |
| 16 | `Average packets/s` | `Average packets/s : <number>` and `Rx dropped` equal to `Packets received` | xdp-bench drops everything |

**Numbers that will differ, and that's fine:** the §14 flood size (we got 3,141,954 SYNs, 99.92% dropped), the §16 rate (we got about 654,000 packets/s), and every other count. They depend on the CPU. Only the drop rate above 99% and `passed` ≈ 5,000 (the rate limit lets 1,000 packets/s through for 5 s) must hold.

**The pcap:** open `task1-xdp-tools/results/xdpdump_capture.pcap` in Wireshark. It should show the client's 2 pings and one HTTP GET (8 packets). The `tcpdump` that comes with macOS can't read this pcap-ng file (`invalid packet capture length 98, bigger than snaplen`), and the same happens with our reference file. The decoded packets are already in §10 of the output.

**The run fails** if §1 doesn't show `exit code: 0`, if any **lost** / **OK** / `HTTP` result in the table is the other way round, or if `xdp_ddos_filter` is missing in §14. The most common causes are:

- §1 shows an `exit code` other than 0, or `fatal: unable to access 'https://github.com/…'`: Docker has no Internet access. Look at the end of `task1-xdp-tools/results/xdp_tools_build_log.txt`.
- `Operation not permitted` when loading a program: the containers aren't privileged. Rootless Docker or Podman can't load XDP programs. Use Docker Desktop, or Docker Engine as root.
- `Pool overlaps with other one on this network`: another Docker network already uses 10.89.50.0/24. Run `docker network ls` and remove it.

---

# Task 2: Real-time cycle (capture → flowmeter → classifier → filter)

**Goal:** a complete real-time cycle. We implement the **acceptable case** from the slides: a **user-level classifier** with an **XDP filter in the kernel**. As the slides require, **no attack tool is used**: normal traffic runs live, and the detection → filter path is tested by replaying recorded CICIDS2017 DDoS flow records (no packets are sent).

```
 rt-client .20 ─┐  normal HTTP + ping   ┌───────────── rt-server 10.89.60.10 ─────────────┐
 rt-tester .30 ─┴─────────────────────▶ │ eth0 ─▶ [XDP filter] ─▶ web server :80          │
                                        │   (4) FILTER ▲           (1) CAPTURE: tcpdump    │
                                        │  filter_agent.py         every 15 s -> pcap      │
                                        └────────▲──────────────────────────┬─────────────┘
                                       results/alerts.csv        results/captures/*.pcap
                                                 │                          ▼
                                        ┌────────┴──────────── rt-detector 10.89.60.5 ────┐
                                        │ (3) CLASSIFIER: Decision Tree ◀─ (2) FLOWMETER: │
                                        │     (Lab 2, 20 features)          CICFlowMeter  │
                                        └──────────────────────────────────────────────────┘
```

| Stage | Container | What happens |
| --- | --- | --- |
| 1. Capture | `rt-server` | `tcpdump -G 15` writes a new pcap file every 15 s into `results/captures/` |
| 2. Flowmeter | `rt-detector` | CICFlowMeter turns each finished pcap into a flow CSV (`results/flows/`) |
| 3. Classifier | `rt-detector` | The Lab 2 Decision Tree classifies every flow → `predictions.csv`; DDoS flows also → `alerts.csv` |
| 4. Filter | `rt-server` | `filter_agent.py` blocks a source after **3 alerts with p ≥ 0.9**: it writes the IP into the XDP program's `blocklist` map, so the kernel drops all its packets. The gateway (.1) and the server (.10) are never blocked |

All containers share the folder `task2-realtime/results/` (mounted as `/shared`). It is the hand-over point between the stages and the record of the run.

### How a detection becomes a block

The classifier never touches the network. It only writes rows to a file. The filter agent decides, and the XDP program in the kernel enforces:

```
rt-detector (user space)         rt-server (user space)               rt-server (kernel)
Decision Tree: "DDoS"  ──▶  alerts.csv  ──▶  filter_agent.py  ──▶  BPF map `blocklist`  ◀── xdp_filter.c reads it
                          (shared file)     counts alerts,          (bpftool map update)       for every packet
                                            applies the policy
```

1. **Classifier → `alerts.csv`.** `detector/detect_live.py` appends every DDoS flow (source IP, `p_ddos`) to `results/alerts.csv`.
2. **Policy, in `server/filter_agent.py`.** Every second, the agent reads the new rows. An alert counts only if `p_ddos ≥ 0.9`, and a source is blocked only after **3** alerts, so a single misclassified flow can't cut off a user. The gateway (`.1`) and the server (`.10`) are on an allow-list and are never blocked.
3. **Hand-over to the kernel.** To block a source, the agent runs `bpftool map update name blocklist key 10 89 60 30 …`. A **BPF map** is a table in the kernel that both user-space programs and the XDP program can read and write. Writing the IP into it is the whole hand-over: nothing is reloaded or restarted.
4. **Enforcement, in `server/xdp_filter.c` (our Lab 3 program).** For every incoming packet, at the network driver and before the Linux network stack:
   1. Is the source in `blocklist`? Then add 1 to its hit counter and return `XDP_DROP`.
   2. Otherwise, did the source send more than 1,000 packets in this second? Then return `XDP_DROP` (the rate limit).
   3. Otherwise return `XDP_PASS`.

Unblocking is the reverse (`bpftool map delete`). The Task 3 dashboard triggers it by writing a command file into `results/commands/`, which the agent reads.

**Why it's split like this.** The classifier is slow: CICFlowMeter needs a finished 15 s capture. The filter has to decide on every packet at line rate. So the slow, smart part runs in user space and the fast, simple part runs in the kernel. That's the "user-level classifier + XDP filter" case from the slides. Only the agent's `block()` / `unblock()` functions know about XDP. To use a different filtration mechanism (nftables, tc, an upstream firewall), you would only replace those two functions; the classifier and the policy stay the same.

## Step 2.1 (optional): Retrain the model

The trained Decision Tree is included (`detector/models/dtree.joblib`). This step shows where it comes from: our Lab 2 feature selection and training, run on the CICIDS2017 DDoS dataset.

```bash
bash task2-realtime/train/train.sh
```

- **What it does:** builds the image `localhost/lab4-train` (Python 3.12, pandas, scikit-learn 1.9.1), then runs `preprocess.py` (feature selection: cleaning, min-max scaling, SelectKBest, top 20 → `train/feature_scores.csv`) and `train_models.py` (Logistic Regression + Decision Tree, 80/20 split, seed 42). It copies the new `dtree.joblib` to `detector/models/`.
- **Time:** under 1 minute (46 s in our run, including the image build).
- **Output:** `task2-realtime/train/training_output.txt`. Compare it with `task2-realtime/expected_outputs/training_output.txt`. It must show the same numbers as in Lab 2: Decision Tree accuracy **0.9995**, confusion matrix 19,539 / 5 / 17 / 25,588; Logistic Regression accuracy **0.9701**.

## Step 2.2: Run the real-time cycle

```bash
KEEP=1 bash task2-realtime/run_realtime.sh
```

`KEEP=1` leaves the cycle running afterwards, so you can watch it in the Task 3 dashboard. Without `KEEP=1`, the script stops and removes the containers at the end.

> **⚠️ With `KEEP=1`, the cycle keeps running until you stop it** (Step 3.2, or "Stop everything you started" at the end). The server keeps capturing traffic and writing new files into `task2-realtime/results/` the whole time.

- **What it does:**
  1. Builds the server and detector images and starts the 4 containers with `docker compose`. The server attaches the XDP filter to `eth0` and starts the web server, tcpdump and the filter agent.
  2. **Phase 1, normal traffic (120 s):** `rt-client` and `rt-tester` fetch web pages and files every 1–3 s and ping now and then. Every 15-second capture is turned into flows and classified.
  3. **Phase 2, detection → filter test (60 s):** `replay_flows.py` takes 20 recorded CICIDS2017 DDoS flow records, sets their source to the tester's IP (10.89.60.30) and gives them to the classifier. The filter agent then blocks the tester in XDP, while the client keeps working.
  4. Writes `results/summary.txt` and the container logs.
- **Time:** about 5 minutes (5 min 14 s in our run, including building both images); the traffic phases alone take a fixed 190 s. CICFlowMeter's native library only exists for x86-64, so the detector image is built and run as `linux/amd64`. On an ARM computer whose Docker emulates x86 slowly, its first build can take about 10 minutes more.
- **Output:** `task2-realtime/results/` (described in the table below). Compare `summary.txt` with `expected_outputs/summary.txt`, as described in Step 2.3.
- **If the build stops with a pip timeout:** the PyPI download servers were slow; run the command again. Docker reuses the finished build steps.

**Expected summary** (report run, `expected_outputs/summary.txt`):

```
Live flows classified: 242  ->  BENIGN 242
Replayed flow records: 20 -> DDoS 20 (source 10.89.60.30)
Blocklist decisions:
  2026-12-08 10:21:17  block 10.89.60.30  ddos_flows 3  by agent
XDP counters at the end: passed 2,172, dropped (blocklist) 43, dropped (rate limit) 0
Normal-traffic requests per client:
  client   111 ok, 0 failed
  tester   64 ok, 15 failed, first failure at 10:21:22
```

### What should happen, and why

The times are from our run (`expected_outputs/`). Yours differ, but the order and the gaps are the same.

| When | What should happen | Why |
| --- | --- | --- |
| Start | `xdpgeneric` and `prog/xdp id … name xdp_ddos_filter`; XDP counters start at 0; `blocklist {}` | `server/start.sh` attaches our XDP program to `eth0` in generic mode (containers use virtual veth interfaces), then starts the web server, `tcpdump` and the agent. Nobody is blocked yet. |
| Phase 1 (120 s) | One detector line per capture, every ~15 s: `N flows -> 0 DDoS, N BENIGN`. Both traffic logs show only `ok`. `dropped(rate) 0`. | The client and the tester send **normal** traffic (one request every 1–3 s, now and then a ping). The model was trained to tell this apart from DDoS, so **0 DDoS means no false positives**. Normal traffic is far below 1,000 packets/s, so the rate limit never triggers. |
| Phase 1 | The newest capture file isn't classified yet (`Capture files written: 14; classified: 13`) | `tcpdump` is still writing it. The detector only takes finished files. |
| Phase 2, t = 0 (10:21:16) | `Wrote 20 CICIDS2017 DDoS flow records … as 10.89.60.30` | The slides forbid attack tools. So instead of sending an attack, `detector/replay_flows.py` takes 20 **real DDoS flow records** from CICIDS2017, sets their source IP to the tester's, and drops them into `results/replay/`. **No packets are sent.** The detector classifies them with the same model, skipping only CICFlowMeter, because they're already flows. |
| t ≈ 1 s (10:21:17) | All 20 classified `DDoS` (in `alerts.csv`); `BLOCKED 10.89.60.30: 3 DDoS flows` | They are real attack flows, so the model flags them. The agent blocks the source as soon as the **3rd** alert arrives; the other 17 only raise the count. |
| t ≈ 2 s | `bpftool map dump name blocklist` shows `"key": 507271434` | 507271434 is 10.89.60.30 stored as a 32-bit number (bytes `0a 59 3c 1e`, read little-endian). `"value"` is the number of the tester's packets dropped so far. |
| t ≈ 6 s (10:21:22) | First `FAILED` line in `traffic_tester.log`; from then on, all of its requests and pings fail | Its **next** request after the block, 1–3 s later plus the 3 s `wget` timeout, is dropped by XDP. The block is by IP, so the tester's **normal** traffic is dropped too: that's the point of the test, because a filter can only act on addresses, not on "bad flows". |
| After the block | `client … ok, 0 failed`; `dropped(blocklist)` keeps rising, and `blocklist {'10.89.60.30': N}` shows that every dropped packet came from the tester | Only the tester's IP is in the map, so the client is untouched. |
| After the block | Later capture files contain **no flows from 10.89.60.30** (see `predictions.csv`) | XDP runs before the network stack, and before `tcpdump`. A dropped packet never reaches the capture, the web server or any socket. |
| End | `Summary` printed; with `KEEP=1` the containers keep running | The agent keeps the block until an operator removes it (Task 3 dashboard) or the server restarts. |

**In short, what must reproduce:** every live flow is BENIGN, 20 of 20 replayed records are DDoS, the tester is blocked by the agent within about a second of the 3rd alert, the tester fails only after the block, and the client never fails. The exact counts (flows, requests, packets) depend on timing and differ in every run. `8.6.0.1` flows are ARP frames that CICFlowMeter reads as IPv4; they are classified BENIGN.

**Watch the cycle live** (while it runs with `KEEP=1`):

```bash
(cd task2-realtime && docker compose logs -f detector)    # one line per capture file: flows, BENIGN/DDoS, processing time
(cd task2-realtime && docker compose logs -f server)      # XDP counters every 5 s, BLOCKED / UNBLOCKED lines
(cd task2-realtime && docker compose exec server bpftool map dump name blocklist)
```

**Output files in `task2-realtime/results/`:**

| File | Content |
| --- | --- |
| `run_output.txt` | Everything the run script showed |
| `summary.txt` | The summary above |
| `predictions.csv` | Every classified flow: time, capture file, source/destination, protocol, prediction, p_ddos |
| `alerts.csv` | Only the DDoS flows (the filter agent's input) |
| `blocklist.csv` | Every block and unblock, and who did it (agent or operator) |
| `filter_state.json`, `filter_stats.csv` | The filter agent's state and the XDP counters every 5 s |
| `traffic_client.log`, `traffic_tester.log` | Every normal request and its result |
| `compose_logs.txt` | The logs of all containers |
| `captures/`, `flows/`, `replay/` | The raw data of each stage (pcaps, flow CSVs, replayed records) |

## Step 2.3: Check the output

Task 2 can't be compared line by line: the traffic is random (which page, every 1–3 s), so every count is different. Check the **behaviour** instead, with the commands below (run them from the `lab4/` folder).

> **Which files to judge.** `summary.txt` and `run_output.txt` are a snapshot taken at the end of the script. With `KEEP=1`, the cycle keeps running, so `predictions.csv`, `traffic_*.log` and `filter_stats.csv` keep growing after that. Our files in `expected_outputs/` go on until we stopped the cycle at 21:24. The `FAILED` lines from 21:24:09 on in our `traffic_client.log` come from stopping the server; they are not a filter error. **Judge the run by `summary.txt`.**

**1. The summary:**

```bash
cat task2-realtime/results/summary.txt
```

| Line in `summary.txt` | Must be | May differ |
| --- | --- | --- |
| `Capture files written: N; classified: M` | N ≥ 10, and M = N or N−1 (the last file is still being written) | N, M |
| `Live flows classified: N  ->  BENIGN N` | **Only `BENIGN`**, with no `DDoS` part | N (we had 242) |
| `Live flows per source IP` | Only `10.89.60.20` (client) and `10.89.60.30` (tester) with many flows; `10.89.60.10` (the server itself, e.g. its replies counted as a new flow) and `8.6.0.1` (ARP frames) may appear with a few flows (we have seen up to 9). All of them must be BENIGN | The counts |
| `Processing time per capture file` | `max` below 15 s (one capture period), so the detector keeps up | The times. Slower under x86 emulation on ARM |
| `Replayed flow records: 20 -> DDoS 20 (source 10.89.60.30)` | **Exactly this** | — |
| `Blocklist decisions:` | **Exactly one row**: `block 10.89.60.30  ddos_flows 3 … agent`, where `time` = `first_alert` (same second or within 1–2 s) | The date and time |
| `XDP counters at the end` | `dropped (blocklist)` > 0, `dropped (rate limit) 0`, `blocklist hits: 10.89.60.30:<number>` | `passed`, the drop counts |
| `client  N ok, 0 failed` | **0 failed** | N |
| `tester  N ok, M failed, first failure at T` | M > 0, and **T is after** the block time (we blocked at 10:21:17, the first failure was at 10:21:22) | N, M, T |

**2. The XDP filter is attached to the server, and the agent blocked the tester:**

```bash
grep -E 'xdpgeneric|name xdp_ddos_filter|BLOCKED|no block yet|"key"' task2-realtime/results/run_output.txt | grep -v '^\$'
```

You should see `xdpgeneric`, `prog/xdp id <n> name xdp_ddos_filter`, one `BLOCKED 10.89.60.30: 3 DDoS flows …` line and `"key": 507271434`. That key is 10.89.60.30 as a little-endian 32-bit number (bytes `0a 59 3c 1e`), so the IP really is in the kernel's blocklist map.

**3. No false positives, all replayed records detected:**

```bash
grep -v ',replay:' task2-realtime/results/predictions.csv | grep -c ',DDoS,'   # live flows marked DDoS: must be 0
grep    ',replay:' task2-realtime/results/predictions.csv | grep -c ',DDoS,'   # replayed records marked DDoS: must be 20
cat task2-realtime/results/blocklist.csv                                        # one block row for 10.89.60.30, by agent
```

**4. Before the block nothing failed, after it only the tester fails:**

```bash
grep -m1 FAILED task2-realtime/results/traffic_tester.log    # first failure: must be after the BLOCKED time
grep -c  FAILED task2-realtime/results/traffic_client.log    # must be 0 (with KEEP=1: 0 up to the time the cycle is stopped)
```

**5. (If you did Step 2.1) the retrained model is identical to ours:**

```bash
diff <(sed 's/(trained in [0-9.]*s)//' task2-realtime/expected_outputs/training_output.txt) \
     <(sed 's/(trained in [0-9.]*s)//' task2-realtime/train/training_output.txt) && echo identical
```

This must print `identical`. Only the training time is removed before comparing. The key lines are Decision Tree `Accuracy : 0.9995` with the confusion matrix `19,539  5 / 17  25,588`, and Logistic Regression `Accuracy : 0.9701`.

**Differences you can ignore:** all counts and times; the number of capture files; the program `id` of `xdp_ddos_filter`; an `rt-dashboard` line in `docker ps` if the Task 3 dashboard was already running (also `(unhealthy)` while it waits for the server); `tcpdump.log` reporting a few `packets dropped by kernel`.

**The run fails** if any live flow is `DDoS`, fewer than 20 replayed records are `DDoS`, the blocklist is empty or contains an IP other than 10.89.60.30, the client has failed requests before the cycle is stopped, or the tester fails **before** the block. The most common causes are:

- `no block yet` in `run_output.txt`, but `blocklist.csv` has the block a few seconds later: the detector was slow (x86 emulation on ARM) and needed more than the 10 s wait. The summary is still correct, so this is fine.
- `blocklist.csv` is empty: check `docker compose logs detector` for errors. The detector image must run as `linux/amd64`. On Linux on ARM, install `qemu-user-static` / binfmt.
- `Capture files written: 0`: the server couldn't start `tcpdump` or attach XDP (the container must be privileged). See `results/compose_logs.txt`.

---

# Task 3: Front-end dashboard

**Goal:** a front-end interface for the cycle. The dashboard shows every stage of Task 2 as it runs, and lets an operator block and unblock sources in the XDP blocklist and start the detection → filter test. It is a React 19 + TypeScript front-end with a Fastify API, in one Docker image.

The dashboard does not touch the kernel itself: it reads the Task 2 `results/` folder and writes small command files there, which the Task 2 filter agent carries out next to XDP. So it needs no privileges.

## Step 3.1: Start the dashboard

Start Task 2 first with `KEEP=1` (Step 2.2), so the dashboard has a running cycle to show. Then:

```bash
(cd task3-dashboard && docker compose up -d --build --force-recreate)
```

Open **http://localhost:8088** in a browser.

- **What it does:** builds the image `localhost/lab4-dashboard` in three stages (front-end built with Vite, API compiled with TypeScript, Node.js runtime) and starts the container `rt-dashboard` on port 8088. It mounts `task2-realtime/results/` and the recorded attack flow records.
- **Time:** under 1 minute (14 s in our run for the first build, including the npm packages), then a few seconds.
- **Check from the terminal:**

  ```bash
  curl http://localhost:8088/api/health        # -> {"ok":true}
  ```

**What you should see:**
- **Pipeline:** the 4 stages (capture → flowmeter → classifier → filter) marked **Live**, with their counts.
- **Tiles:** live flows classified, BENIGN, DDoS, replayed records, and packets passed/dropped by XDP.
- **Two charts:** XDP packets passed vs dropped per 5 s, and BENIGN vs DDoS flows per capture file.
- **Classified flows** table, **DDoS alerts**, and the **normal-traffic** panel with ok/failed requests per client.
- **XDP blocklist:** `10.89.60.30` blocked by the agent (after Step 2.2).

**Try the operator actions:**
1. In the blocklist panel, **Unblock** `10.89.60.30`: within a few seconds the tester's requests succeed again.
2. In "Detection → filter test", replay 10 records with source `10.89.60.30`: they are classified DDoS and the agent blocks the tester again after 3 new alerts.
3. **Block** `10.89.60.1` (the gateway): refused, because it is on the allow-list.

Each action shows its result under the panel (for example "unblock 10.89.60.30 sent to the filter agent"), and the history in the blocklist panel lists it with `by operator`.

Our screenshots are in `task3-dashboard/expected_outputs/`: the dashboard with the cycle running (`dashboard-live-light.png`, `dashboard-live-dark.png`), the same page after the cycle was stopped, taken before the fix below (`dashboard-idle-before-fix.png`), and the disabled actions after the fix (`dashboard-idle-actions-off-blocklist.png`, `dashboard-idle-actions-off-replay.png`).

If Task 2 is not running, the dashboard shows the last recorded run ("Not running" in the header), and **all actions are refused**: the Unblock, Block and Run test buttons are disabled with the note "Actions are off: the Task 2 cycle is not running", and the API answers `409` without writing any file. The API counts the cycle as running while the filter agent has rewritten `results/filter_state.json` within the last 20 s. To check it, stop only Task 2, wait 20 s, then try an action:

```bash
(cd task2-realtime && docker compose down) && sleep 20
curl -s -X DELETE http://localhost:8088/api/blocklist/10.89.60.30
# -> {"ok":false,"notRunning":true,"message":"the Task 2 cycle is not running (...); start it first, nothing was sent"}
```

## Step 3.2: Stop Task 2 and the dashboard

```bash
(cd task3-dashboard && docker compose down)
(cd task2-realtime && docker compose down)
```

---

# Task 4: Containerization (Nginx, Apache, ping)

**Goal:** deploy an Nginx container, an Apache container and a third container that pings both, and check whether communication is possible.

```
      host  :8080 -> nginx:80   :8081 -> apache:80
 ┌──────── lab4net 172.30.0.0/24 (user-defined bridge, DNS) ────────┐
 lab4-nginx 172.30.0.10   lab4-apache 172.30.0.11   lab4-client 172.30.0.20

 ┌──── lab4-isolated 172.30.1.0/24 ────┐
 lab4-other 172.30.1.10   (shows when communication is NOT possible)
```

## Step 4.1: Run the Task 4 experiment

```bash
bash task4-containers/run_containers.sh
```

To keep the containers running afterwards, use `KEEP=1 bash task4-containers/run_containers.sh`; then open http://localhost:8080 and http://localhost:8081 in a browser. **The containers then keep running until you remove them**; see "Stop everything you started" at the end.

- **What it does:** creates the network `lab4net`, starts the three containers (each with `--cap-add NET_RAW`, which `ping` needs), runs the checks below and logs every command. At the end it removes the containers and networks.
- **Time:** about 1 minute (1 min 9 s in our run).
- **Output:** `task4-containers/results/containers_output.txt`. Check it as described in Step 4.2.

| Step | Check | What you should see |
| --- | --- | --- |
| 1–2 | `curl http://localhost:8080`, `curl http://localhost:8081` | Each server's own page; `Server: nginx/...` and `Server: Apache/... (Unix)` |
| 3 | Start the client container | `docker ps` lists all three containers with their IPs |
| 4 | Client pings Nginx and Apache, by IP and by name | 3/3 received each; the names `lab4-nginx` / `lab4-apache` resolve |
| 5 | Nginx ↔ Apache pings | 3/3 received in both directions |
| 6 | HTTP (`wget`) client → both, Nginx ↔ Apache | Each gets the other's page; `docker logs` shows the source IPs |
| 7 | A container on another network (`lab4-isolated`) | `ping: bad address 'lab4-nginx'`; by IP 100% packet loss; HTTP no answer. After `docker network connect lab4net lab4-other`: pings work. After `disconnect`: 100% loss again |

**Conclusion:** containers on the **same** network communicate in both directions, by IP and by name, with ICMP and HTTP. Containers on **different** networks are isolated until they are connected to a common network. Image versions (for example nginx 1.31.10, Apache 2.4.71 in our run) may be newer in your run.

## Step 4.2: Check the output

**Don't `diff` the file against `expected_outputs/`.** Even a correct run differs in many lines: network IDs, MAC addresses, ping times, dates, the host's IP in `docker logs`, and image versions. Search `task4-containers/results/containers_output.txt` for the lines below instead (open it in an editor and use Find, or use `grep`). Each section starts with a header like `===== 4. Ping …`. Every command is printed before its output, as `$ …` for the host or `[client]# …`, `[nginx]# …`, `[apache]# …`, `[other]# …` for a container, so you can tell who ran it.

To print every line that matters at once, in order (the second `grep` hides the echoed commands, which contain the same search words):

```bash
grep -nE '^=====|^Server|<title>|<h1>|lab4net 172|^PING lab4|packet loss|bad address|no answer|removed' task4-containers/results/containers_output.txt | grep -vE '^[0-9]+:(\$|\[)'
```

| § | Search for | Must find (in this order) | Shows |
| --- | --- | --- | --- |
| 1 | `<title>`, `Server:` | `<title>Lab 4 - Nginx container</title>` and `Server: nginx/<version>` | Nginx runs and is reachable from the host on port 8080 |
| 2 | `<title>`, `Server:` | `<title>Lab 4 - Apache container</title>` and `Server: Apache/<version> (Unix)` | Apache runs and is reachable from the host on port 8081 |
| 3 | `lab4net 172` | `lab4-nginx  lab4net 172.30.0.10`, `lab4-apache  lab4net 172.30.0.11`, `lab4-client  lab4net 172.30.0.20` (Docker writes the names with a leading `/`) | All 3 containers run on `lab4net` with their fixed IPs |
| 4 | `packet loss`, `PING lab4` | **4×** `3 packets transmitted, 3 packets received, 0% packet loss`; `PING lab4-nginx (172.30.0.10)` and `PING lab4-apache (172.30.0.11)` | The client reaches both servers **by IP and by name** (Docker's built-in DNS) |
| 5 | `packet loss` | **2×** `3 packets transmitted, 3 packets received, 0% packet loss` | Nginx ↔ Apache work in **both** directions |
| 6 | `<h1>`, `GET /` | **4×** `<h1>Hello from the …</h1>` (Nginx, Apache, Apache, Nginx). In the `docker logs` lines, requests from `172.30.0.20` and `172.30.0.11` (Nginx log) and from `172.30.0.20` and `172.30.0.10` (Apache log) | HTTP works between containers, not only ICMP |
| 7 | `bad address`, `packet loss`, `no answer` | `ping: bad address 'lab4-nginx'`; **2×** `2 packets transmitted, 0 packets received, 100% packet loss`; `HTTP: no answer` | A container on **another network** can't reach the servers: no name resolution, no ICMP, no HTTP |
| 7 | `packet loss` (after `network connect`) | **2×** `2 packets transmitted, 2 packets received, 0% packet loss` | Connecting it to `lab4net` makes communication possible |
| 7 | `packet loss` (after `network disconnect`) | `2 packets transmitted, 0 packets received, 100% packet loss` | Isolation is back |
| end | `removed` | `containers and networks removed` (**missing with `KEEP=1`**, which is normal) | Cleanup ran |

**Values that will differ, and that's fine:** the nginx and Apache versions (the images pull the newest release; we had nginx 1.31.10 and Apache 2.4.71), MAC addresses, `Up N seconds`, ping times, dates, the host's IP in the first `docker logs` line (`192.168.127.1` with Podman, `192.168.65.1` with Docker Desktop), and the second IP of `lab4-other` in §7 (`172.30.0.2` in our run).

**The run fails** if any of these appears in §1–6: `packet loss` other than `0%`, `bad address`, a missing `<h1>` line, or an empty `curl`/`Server:` line. In §7 it fails the other way round: a ping that **gets answers** before `network connect` or after `network disconnect`. The most common causes are:

- `ping: permission denied (are you root?)`: the container doesn't have `NET_RAW`. The script adds `--cap-add NET_RAW`, so check for a changed script or a Docker/Podman setting that removes it.
- `Bind for 0.0.0.0:8080 failed: port is already allocated`: another program or a container left from an earlier run is using port 8080 or 8081. See "Stop everything you started".
- `Pool overlaps with other one on this network`: another Docker network already uses 172.30.0.0/24 or 172.30.1.0/24. Remove it with `docker network ls` and `docker network rm <name>`.

The same deployment as a Compose file:

```bash
(cd task4-containers && docker compose up -d)
(cd task4-containers && docker compose exec client ping -c 3 nginx)
(cd task4-containers && docker compose exec client ping -c 3 apache)
(cd task4-containers && docker compose down)
```

---

## Stop everything you started

The Task 1 and Task 4 scripts remove their containers and networks at the end by themselves. Task 2 started with `KEEP=1` and the Task 3 dashboard **keep running until you stop them**. The dashboard is even set to `restart: unless-stopped`, so it starts again by itself whenever Docker restarts, until you run `docker compose down`.

Run these commands from the `lab4/` folder when you are done:

**1. Stop the dashboard (Task 3):**

```bash
(cd task3-dashboard && docker compose down)
```

**2. Stop the real-time cycle (Task 2):**

```bash
(cd task2-realtime && docker compose down)
```

This stops the capture, the detector, the filter agent and both clients, and removes their network `lab4rt`. Restarting the server also clears the XDP blocklist.

**3. Remove the containers kept with `KEEP=1` in Task 1 or Task 4** (or left behind by a script you interrupted with Ctrl-C):

```bash
docker rm -f xdp-victim xdp-attacker xdp-client 2>/dev/null; docker network rm xdpnet 2>/dev/null
docker rm -f lab4-nginx lab4-apache lab4-client lab4-other 2>/dev/null; docker network rm lab4net lab4-isolated 2>/dev/null
(cd task4-containers && docker compose down)        # only if you used the Compose variant of Task 4
```

**4. Check that nothing is left running:**

```bash
docker ps                  # must show no xdp-*, rt-* or lab4-* containers
```

Ports 8080, 8081 and 8088 are free again once these containers are gone.

**5. Delete the generated files (optional).** The steps write into these folders and files. To get back to the original state:

```bash
rm -rf task1-xdp-tools/results task1-xdp-tools/xdp_filter.o task2-realtime/results task4-containers/results
```

Step 2.1 (retraining) also overwrites `task2-realtime/train/training_output.txt`, `train/feature_scores.csv` and `detector/models/dtree.joblib`, and creates `train/logreg.joblib` and `train/dtree.joblib`. In our test the new files were identical to ours, except one training time in `training_output.txt`.

**6. Delete the Docker images (optional).** To free disk space (about 8 GB for this lab):

```bash
docker rmi localhost/xdp-lab localhost/xdp-tools localhost/lab4-server localhost/lab4-detector \
           localhost/lab4-train localhost/lab4-dashboard nginx:alpine httpd:alpine alpine:3
```

## Our outputs (`expected_outputs/`)

| File | Task | Content |
| --- | --- | --- |
| `task1-xdp-tools/expected_outputs/xdp_tools_output.txt` | 1 | Full output of all 16 sections |
| `task1-xdp-tools/expected_outputs/xdp_tools_build_log.txt` | 1 | The xdp-tools build log |
| `task1-xdp-tools/expected_outputs/xdpdump_capture.pcap` | 1 | The pcap written by `xdpdump -w` |
| `task2-realtime/expected_outputs/training_output.txt` | 2 | Feature selection and training output |
| `task2-realtime/expected_outputs/summary.txt`, `run_output.txt` | 2 | Summary and full output of the cycle |
| `task2-realtime/expected_outputs/*.csv`, `*.log`, `*.json`, `flows/`, `replay/` | 2 | Predictions, alerts, blocklist, XDP counters, traffic logs, flow CSVs, replayed records |
| `task3-dashboard/expected_outputs/*.png` | 3 | Screenshots of the dashboard: running, stopped, and with the actions turned off |
| `task4-containers/expected_outputs/containers_output.txt` | 4 | Full output of all checks |

The raw pcap captures of Task 2 (about 40 MB) are not included; every run records new ones.

## Changes compared with our original working folder

- The code of all four tasks (scripts, Dockerfiles, Compose files, Python, C and TypeScript sources) is unchanged.
- `task2-realtime/detector/Dockerfile`: the `pip3 install` line has `--default-timeout=300 --retries 10`, so the build survives slow or unstable connections to the Python package server. The installed packages are the same.
- Our original `results/` folders are in `expected_outputs/`, so a rerun does not overwrite them.
- Not included: the report material (LaTeX template, slides, work summary), the task READMEs (their content is in this file), `node_modules/` and `dist/` of the dashboard (the Docker build installs and builds them), and the raw pcap captures.
