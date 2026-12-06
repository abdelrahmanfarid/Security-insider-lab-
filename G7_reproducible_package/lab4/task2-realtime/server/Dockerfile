# Server image for Lab 4 Task 2: the protected host.
#   - our XDP filter from Lab 3 (blocklist + per-source rate limit) on eth0
#   - a web server on port 80 (the service the clients use)
#   - tcpdump writing a new capture file every ROTATE seconds (capture stage)
#   - filter_agent.py: turns the detector's alerts into blocklist entries (filter stage)
FROM docker.io/library/debian:bookworm

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      clang llvm libbpf-dev libelf-dev linux-libc-dev bpftool \
      iproute2 tcpdump python3 procps \
 && rm -rf /var/lib/apt/lists/*

# Web content: a small page and two files, so normal flows differ in size
COPY www/ /opt/www/
RUN head -c 102400 /dev/urandom > /opt/www/file_100k.bin \
 && head -c 1048576 /dev/urandom > /opt/www/file_1m.bin

WORKDIR /opt/filter
COPY xdp_filter.c filter_agent.py start.sh ./
RUN chmod +x start.sh \
 && clang -O2 -g -Wall -target bpf -I/usr/include/$(uname -m)-linux-gnu -c xdp_filter.c -o xdp_filter.o

ENV PYTHONUNBUFFERED=1
CMD ["./start.sh"]
