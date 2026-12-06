#!/usr/bin/env bash
# Lab 4, Task 1: download, build and configure xdp-tools, then run the example
# commands of xdp-filter and xdpdump (from their README files on GitHub).
#
# Based on Lab 3 Task 5 (sections 1-5, 14, 16 are the Lab 3 steps). New for
# Lab 4: the MAC filter, `xdp-filter poll`, `xdpdump -D / -x / -w / -p`, the
# libpcap fallback of xdpdump, and the three examples of the xdp-filter README
# (including the "deny" policy, i.e. allow-list mode).
#
#   xdp-victim   10.89.50.10  xdp-tools installed here; web server on port 80
#   xdp-attacker 10.89.50.20  ping / SYN flood
#   xdp-client   10.89.50.30  normal user
#
# Needs Docker (the containers run privileged, to load XDP programs) and
# Internet access to clone xdp-tools from GitHub.
# Output: results/xdp_tools_output.txt   (all steps)
#         results/xdp_tools_build_log.txt (full configure/make/install log)
#         results/xdpdump_capture.pcap    (pcap written by xdpdump -w)
set -uo pipefail
cd "$(dirname "$0")"

D=${DOCKER:-docker}
NET=xdpnet
VICTIM=10.89.50.10
ATTACKER=10.89.50.20
CLIENT=10.89.50.30
XDP_TOOLS_VERSION=v1.6.3
OUT=results/xdp_tools_output.txt
BUILD_LOG=results/xdp_tools_build_log.txt
mkdir -p results
: > "$OUT"

step() { printf '\n===== %s =====\n' "$*" | tee -a "$OUT"; }
note() { printf '(%s)\n' "$*" | tee -a "$OUT"; }
run()  { local c=$1; shift; printf '[%s]# %s\n' "${c#xdp-}" "$*" | tee -a "$OUT"
         $D exec "$c" sh -c "$*" 2>&1 | tee -a "$OUT"; }
# run a command in the background inside a container (output in a file there)
bg()   { local c=$1; shift; printf '[%s]# %s   (in background)\n' "${c#xdp-}" "$*" | tee -a "$OUT"
         $D exec -d "$c" sh -c "$*"; }
curl_from() { run "$1" "curl -s -m 3 -o /dev/null -w 'HTTP %{http_code}\n' http://$VICTIM/ || echo 'curl: no answer'"; }
ping_from() { run "$1" "ping -c 2 -W 1 $VICTIM | tail -2 | head -1"; }
cleanup() {
    $D rm -f xdp-victim xdp-attacker xdp-client >/dev/null 2>&1
    $D network rm $NET >/dev/null 2>&1
}

step "Setup: images, network and containers"
# Dockerfile.xdptools builds on top of this image (FROM localhost/xdp-lab)
$D build -q -t localhost/xdp-lab . >/dev/null
$D build -q -t localhost/xdp-tools -f Dockerfile.xdptools . >/dev/null
cleanup
$D network create --subnet 10.89.50.0/24 $NET >/dev/null
$D run -dit --name xdp-victim   --hostname victim   --privileged --network $NET --ip $VICTIM   -v "$PWD:/xdp" localhost/xdp-tools bash >/dev/null
$D run -dit --name xdp-attacker --hostname attacker --privileged --network $NET --ip $ATTACKER localhost/xdp-lab bash >/dev/null
$D run -dit --name xdp-client   --hostname client   --privileged --network $NET --ip $CLIENT   localhost/xdp-lab bash >/dev/null
run xdp-victim "uname -r; . /etc/os-release; echo \$PRETTY_NAME; uname -m; nproc"
run xdp-victim "nohup python3 -m http.server 80 >/dev/null 2>&1 & sleep 1; echo web server started"

step "1. Download and build xdp-tools $XDP_TOOLS_VERSION"
run xdp-victim "git -c advice.detachedHead=false clone -q --depth 1 --branch $XDP_TOOLS_VERSION --recurse-submodules https://github.com/xdp-project/xdp-tools.git /opt/xdp-tools && cd /opt/xdp-tools && git log -1 --format='%h %cd'"
printf '[victim]# cd /opt/xdp-tools && ./configure && make -j4 && make install   (full log: %s)\n' "$BUILD_LOG" | tee -a "$OUT"
$D exec xdp-victim sh -c "cd /opt/xdp-tools && ./configure && make -j4 && make install && ldconfig" > "$BUILD_LOG" 2>&1
echo "exit code: $?" | tee -a "$OUT"
grep -E '^Found clang|^using .*bpftool|^libbpf support|^libpcap support' "$BUILD_LOG" | tee -a "$OUT"
run xdp-victim "ls /usr/local/sbin; xdp-filter help 2>&1 | head -4; xdpdump --version"

step "2. BPF file system and xdp-loader status"
run xdp-victim "xdp-loader status 2>&1 | tail -2"
run xdp-victim "xdp-filter load -m skb eth0 2>&1; echo exit code \$?"
run xdp-victim "xdp-loader unload eth0 --all 2>/dev/null; mount -t bpf bpf /sys/fs/bpf && mount | grep ' /sys/fs/bpf '"

step "3. xdp-filter (allow policy): block the attacker's source IP"
run xdp-victim "xdp-filter load -m skb eth0 && xdp-loader status"
run xdp-victim "xdp-filter ip $ATTACKER --mode src"
ping_from xdp-attacker
curl_from xdp-client

step "4. xdp-filter: block destination port 80 (affects everyone)"
run xdp-victim "xdp-filter port 80"
curl_from xdp-client
run xdp-victim "xdp-filter port 80 --remove"
curl_from xdp-client
run xdp-victim "xdp-filter status"

step "5. xdp-filter: block the attacker's MAC address"
run xdp-victim "xdp-filter ip $ATTACKER --mode src --remove"
ping_from xdp-attacker
ATTACKER_MAC=$($D exec xdp-attacker cat /sys/class/net/eth0/address)
printf '[attacker]# cat /sys/class/net/eth0/address\n%s\n' "$ATTACKER_MAC" | tee -a "$OUT"
run xdp-victim "xdp-filter ether $ATTACKER_MAC --mode src"
ping_from xdp-attacker
ping_from xdp-client
run xdp-victim "xdp-filter status | sed -n '/Filtered MAC/,\$p'"
run xdp-victim "xdp-filter ether $ATTACKER_MAC --mode src --remove"

step "6. xdp-filter poll: live packet rate of xdp-filter"
bg xdp-attacker "timeout -s INT 4 ping -i 0.01 -q $VICTIM > /dev/null"
note "stdbuf -oL: line-buffer the output, otherwise it is lost when timeout stops poll"
run xdp-victim "timeout -s INT 3 stdbuf -oL xdp-filter poll -i 1000"
sleep 2

step "7. xdpdump -D: list interfaces and loaded XDP programs"
run xdp-victim "xdpdump -D"

step "8. xdpdump --rx-capture entry,exit: capture with the XDP verdict"
run xdp-victim "xdp-filter ip $ATTACKER --mode src"
bg xdp-victim "timeout -s INT 5 xdpdump -i eth0 --rx-capture entry,exit > /tmp/xdpdump.txt 2>&1"
sleep 1
run xdp-attacker "ping -c 1 -W 1 $VICTIM > /dev/null; echo ping sent"
curl_from xdp-client
sleep 5
run xdp-victim "cat /tmp/xdpdump.txt"
run xdp-victim "xdp-filter ip $ATTACKER --mode src --remove"

step "9. xdpdump -x: print the whole packet in hex"
bg xdp-victim "timeout -s INT 3 xdpdump -i eth0 -x > /tmp/xdpdump_hex.txt 2>&1"
sleep 1
run xdp-client "ping -c 1 -W 1 $VICTIM > /dev/null; echo ping sent"
sleep 3
run xdp-victim "cat /tmp/xdpdump_hex.txt"

step "10. xdpdump -w: write pcap and decode it with tcpdump"
bg xdp-victim "timeout -s INT 4 xdpdump -i eth0 -w - 2>/dev/null | tcpdump -r - -n > /tmp/xdpdump_tcpdump.txt 2>&1"
sleep 1
curl_from xdp-client
sleep 4
run xdp-victim "cat /tmp/xdpdump_tcpdump.txt"
bg xdp-victim "timeout -s INT 4 xdpdump -i eth0 -w /xdp/results/xdpdump_capture.pcap > /tmp/xdpdump_w.txt 2>&1"
sleep 1
run xdp-client "ping -c 2 -W 1 $VICTIM > /dev/null; echo 2 pings sent"
curl_from xdp-client
sleep 4
run xdp-victim "cat /tmp/xdpdump_w.txt; ls -l /xdp/results/xdpdump_capture.pcap; tcpdump -r /xdp/results/xdpdump_capture.pcap -n 2>&1 | head -12"

step "11. README example 1: filter all packets arriving on port 80"
run xdp-victim "xdp-filter unload eth0"
run xdp-victim "xdp-filter load -m skb eth0 -f tcp,udp"
run xdp-victim "xdp-filter port 80"
curl_from xdp-client
note "the port rule only matches TCP/UDP, so ICMP still passes"
ping_from xdp-client
note "no program variant has exactly tcp+udp, so xdp-filter picks the smallest one that has both: xdpfilt_alw_all"
run xdp-victim "xdp-filter status | sed -n '/Loaded on/,/Filtered IP/p'"
note "with -f tcp only, the smaller xdpfilt_alw_tcp variant is loaded"
run xdp-victim "xdp-filter unload eth0 && xdp-filter load -m skb eth0 -f tcp && xdp-loader status | tail -3"
run xdp-victim "xdp-filter port 80"
curl_from xdp-client

step "12. README example 2: deny policy - drop everything except one source IP (IPv4 instead of IPv6)"
run xdp-victim "xdp-filter unload eth0"
run xdp-victim "xdp-filter load -m skb eth0 -f ipv4 -p deny"
run xdp-victim "xdp-filter ip $CLIENT -m src"
run xdp-victim "xdp-loader status | tail -3"
ping_from xdp-client
curl_from xdp-client
ping_from xdp-attacker
curl_from xdp-attacker

step "13. README example 3: deny policy - allow a source IP OR destination port 80"
run xdp-victim "xdp-filter unload eth0"
note "xdp-filter also checks ARP sender IPs, so the attacker's ARP would be dropped; pin neighbour entries first"
VICTIM_MAC=$($D exec xdp-victim cat /sys/class/net/eth0/address)
run xdp-attacker "ip neigh replace $VICTIM lladdr $VICTIM_MAC dev eth0 nud permanent"
run xdp-victim "ip neigh replace $ATTACKER lladdr $ATTACKER_MAC dev eth0 nud permanent"
run xdp-victim "xdp-filter load -m skb eth0 -f ipv4,tcp -p deny"
run xdp-victim "xdp-filter port 80"
run xdp-victim "xdp-filter ip $CLIENT -m src"
note "client: allowed by its IP (ping and HTTP)"
ping_from xdp-client
curl_from xdp-client
note "attacker: only TCP to port 80 is allowed"
curl_from xdp-attacker
ping_from xdp-attacker
run xdp-victim "xdp-filter status | sed -n '/Aggregate/,/XDP_PASS/p;/Filtered ports/,\$p'"
run xdp-victim "xdp-filter unload eth0"
run xdp-attacker "ip neigh del $VICTIM dev eth0"
run xdp-victim "ip neigh del $ATTACKER dev eth0"

step "14. Our Lab 3 filter with xdp-loader next to xdp-filter, and xdpdump -p"
run xdp-victim "xdp-filter load -m skb eth0"
run xdp-victim "make -s -C /xdp && xdp-loader load -m skb eth0 /xdp/xdp_filter.o && xdp-loader status"
bg xdp-victim "timeout -s INT 3 xdpdump -i eth0 --rx-capture entry,exit -p xdpfilt_alw_all,xdp_ddos_filter > /tmp/xdpdump_p.txt 2>&1"
sleep 1
run xdp-client "ping -c 1 -W 1 $VICTIM > /dev/null; echo ping sent"
sleep 3
run xdp-victim "cat /tmp/xdpdump_p.txt"
bg xdp-attacker "timeout -s INT 5 hping3 -S -p 80 --flood $VICTIM > /tmp/hping.txt 2>&1"
sleep 2
curl_from xdp-client
sleep 5
run xdp-attacker "grep transmitted /tmp/hping.txt"
run xdp-victim "python3 /xdp/stats.py"
run xdp-victim "xdp-filter status | sed -n '1,6p'"

step "15. Unload everything; xdpdump without an XDP program (libpcap fallback)"
run xdp-victim "xdp-filter unload eth0 && xdp-loader unload eth0 --all && xdp-loader status"
bg xdp-victim "timeout -s INT 3 xdpdump -i eth0 > /tmp/xdpdump_pcap.txt 2>&1"
sleep 1
run xdp-client "ping -c 1 -W 1 $VICTIM > /dev/null; echo ping sent"
sleep 3
run xdp-victim "cat /tmp/xdpdump_pcap.txt"

step "16. xdp-bench drop during a SYN flood (generic mode)"
bg xdp-attacker "timeout -s INT 9 hping3 -S -p 80 --flood $VICTIM > /tmp/hping.txt 2>&1"
sleep 1
run xdp-victim "timeout -s INT 7 xdp-bench drop -m skb eth0"
sleep 2
run xdp-victim "xdp-loader status | tail -3"

[ "${KEEP:-0}" = 1 ] || cleanup
rm -f xdp_filter.o
echo; echo "Output saved to $OUT"
