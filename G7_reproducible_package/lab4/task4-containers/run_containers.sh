#!/usr/bin/env bash
# Lab 4, Task 4: containerization.
#   - deploy a Docker container for an Nginx server
#   - deploy a Docker container for an Apache (httpd) server
#   - deploy a container that pings Nginx and Apache
#   - check whether the communication is possible or not
#
#   lab4-nginx   172.30.0.10  nginx:alpine   host port 8080
#   lab4-apache  172.30.0.11  httpd:alpine   host port 8081
#   lab4-client  172.30.0.20  alpine:3       pings and fetches both servers
#   all on the user-defined bridge network lab4net (172.30.0.0/24)
#
# A second part shows when communication is NOT possible: a container on a
# different network (lab4-isolated, 172.30.1.0/24).
#
# The containers get the NET_RAW capability explicitly, since ping opens a raw
# ICMP socket.
# All output goes to results/containers_output.txt.
set -uo pipefail
cd "$(dirname "$0")"

D=${DOCKER:-docker}
NET=lab4net
NET2=lab4-isolated
NGINX=172.30.0.10
APACHE=172.30.0.11
CLIENT=172.30.0.20
OTHER=172.30.1.10
NGINX_IMG=docker.io/library/nginx:alpine
APACHE_IMG=docker.io/library/httpd:alpine
ALPINE_IMG=docker.io/library/alpine:3
OUT=results/containers_output.txt
mkdir -p results
: > "$OUT"

step() { printf '\n===== %s =====\n' "$*" | tee -a "$OUT"; }
note() { printf '(%s)\n' "$*" | tee -a "$OUT"; }
# show and run a command on the host
host() { printf '$ %s\n' "$*" | tee -a "$OUT"; eval "$*" 2>&1 | tee -a "$OUT"; }
# show and run a command inside a container
run()  { local c=$1; shift; printf '[%s]# %s\n' "${c#lab4-}" "$*" | tee -a "$OUT"
         $D exec "$c" sh -c "$*" 2>&1 | tee -a "$OUT"; }
cleanup() {
    $D rm -f lab4-nginx lab4-apache lab4-client lab4-other >/dev/null 2>&1
    $D network rm $NET $NET2 >/dev/null 2>&1
}

step "Setup: images and network"
cleanup
$D pull -q $NGINX_IMG $APACHE_IMG $ALPINE_IMG >/dev/null 2>&1 || { $D pull -q $NGINX_IMG; $D pull -q $APACHE_IMG; $D pull -q $ALPINE_IMG; } >/dev/null
host "$D network create --subnet 172.30.0.0/24 $NET"
host "$D network inspect $NET --format '{{.Name}} driver={{.Driver}}' 2>/dev/null"

step "1. Deploy the Nginx container"
host "$D run -d --name lab4-nginx --hostname nginx --network $NET --ip $NGINX -p 8080:80 --cap-add NET_RAW -v \"\$PWD/nginx/index.html:/usr/share/nginx/html/index.html:ro\" $NGINX_IMG >/dev/null && echo started lab4-nginx"
run lab4-nginx "nginx -v"
sleep 1
host "curl -s http://localhost:8080/ | grep -o '<title>.*</title>'"
host "curl -sI http://localhost:8080/ | grep -i '^server'"

step "2. Deploy the Apache container"
host "$D run -d --name lab4-apache --hostname apache --network $NET --ip $APACHE -p 8081:80 --cap-add NET_RAW -v \"\$PWD/apache/index.html:/usr/local/apache2/htdocs/index.html:ro\" $APACHE_IMG >/dev/null && echo started lab4-apache"
run lab4-apache "httpd -v | head -1"
sleep 1
host "curl -s http://localhost:8081/ | grep -o '<title>.*</title>'"
host "curl -sI http://localhost:8081/ | grep -i '^server'"

step "3. Deploy a client container"
host "$D run -d --name lab4-client --hostname client --network $NET --ip $CLIENT --cap-add NET_RAW $ALPINE_IMG sleep infinity >/dev/null && echo started lab4-client"
host "$D ps --filter name=lab4- --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'"
host "$D inspect lab4-nginx lab4-apache lab4-client --format '{{.Name}}  {{range \$k, \$v := .NetworkSettings.Networks}}{{\$k}} {{\$v.IPAddress}} {{\$v.MacAddress}}{{end}}'"

step "4. Ping Nginx and Apache from the client container"
run lab4-client "ip -4 addr show eth0 | grep inet"
run lab4-client "ping -c 3 $NGINX"
run lab4-client "ping -c 3 $APACHE"
note "by container name, resolved by the network's built-in DNS"
run lab4-client "ping -c 2 lab4-nginx | head -1; ping -c 2 lab4-apache | head -1"
run lab4-client "ping -c 3 lab4-nginx | tail -2; ping -c 3 lab4-apache | tail -2"

step "5. Ping between the two servers"
run lab4-nginx  "ping -c 3 lab4-apache"
run lab4-apache "ping -c 3 lab4-nginx"

step "6. HTTP between the containers (application-level communication)"
run lab4-client "wget -qO- http://lab4-nginx/  | grep -o '<h1>.*</h1>'"
run lab4-client "wget -qO- http://lab4-apache/ | grep -o '<h1>.*</h1>'"
run lab4-nginx  "wget -qO- http://lab4-apache/ | grep -o '<h1>.*</h1>'"
run lab4-apache "wget -qO- http://lab4-nginx/  | grep -o '<h1>.*</h1>'"
note "the official images log requests to stdout, so they show up in docker logs"
host "$D logs lab4-nginx 2>/dev/null | grep 'GET /' | tail -3"
host "$D logs lab4-apache 2>/dev/null | grep 'GET /' | tail -3"

step "7. When is communication NOT possible? A container on a different network"
host "$D network create --subnet 172.30.1.0/24 $NET2"
host "$D run -d --name lab4-other --hostname other --network $NET2 --ip $OTHER --cap-add NET_RAW $ALPINE_IMG sleep infinity >/dev/null && echo started lab4-other"
run lab4-other "ping -c 2 -W 1 lab4-nginx"
run lab4-other "ping -c 2 -W 1 $NGINX | tail -2"
run lab4-other "ping -c 2 -W 1 $APACHE | tail -2"
run lab4-other "wget -qO- -T 3 http://$NGINX/ >/dev/null 2>&1 && echo HTTP ok || echo 'HTTP: no answer'"
note "connect lab4-other to $NET as well: it gets a second interface and can reach both servers"
host "$D network connect $NET lab4-other"
run lab4-other "ip -4 addr | grep inet"
run lab4-other "ping -c 2 lab4-nginx | tail -2; ping -c 2 lab4-apache | tail -2"
host "$D network disconnect $NET lab4-other"
run lab4-other "ping -c 2 -W 1 $NGINX | tail -2"

[ "${KEEP:-0}" = 1 ] || { step "Cleanup"; cleanup; echo "containers and networks removed" | tee -a "$OUT"; }
echo; echo "Output saved to $OUT"
