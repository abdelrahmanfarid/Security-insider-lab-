# Build our own XDP filter from Lab 3 (run inside the container, see run_xdp_tools.sh)
ARCH_INC := /usr/include/$(shell uname -m)-linux-gnu

xdp_filter.o: xdp_filter.c
	clang -O2 -g -Wall -target bpf -I$(ARCH_INC) -c $< -o $@

clean:
	rm -f xdp_filter.o

.PHONY: clean
