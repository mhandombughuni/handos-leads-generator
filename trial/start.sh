#!/bin/zsh
set -eu
cd "${0:A:h:h}"
umask 077
mkdir -p data/trial
if [[ ! -s data/trial/invite ]]; then openssl rand -hex 10 > data/trial/invite; fi
/usr/local/bin/node trial/server.mjs &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
sleep 1
kill -0 "$server"
caffeinate -i -t 14400 /usr/bin/ssh -F /dev/null -o IdentityAgent=none -o PubkeyAuthentication=no -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$PWD/data/trial/known_hosts" -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes -p 443 -R 0:127.0.0.1:4178 free.pinggy.io
