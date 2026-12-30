#!/bin/sh
# Downloads a table of the global IPv4 BGP routes into data/bgp-table.txt, one
# route per line: "a.b.c.d/length AS", where AS is the network that announced
# the route. The week 29 benchmark of task 6 uses it if it exists. The table
# is APNIC's daily list of the routes that its BGP router (AS131072) sees, a
# view of the same global table as the Route Views collectors
# (archive.routeviews.org, which publish their tables in the binary MRT format).
#
# Note: APNIC updates this file daily, so its SHA-256 changes every day. Pass
# BGP_SHA256=<digest> (and optionally BGP_URL=<url>) to pin a specific snapshot.
set -eu
cd "$(dirname "$0")/.."
mkdir -p data

BGP_URL="${BGP_URL:-https://thyme.apnic.net/current/data-raw-table}"
BGP_SHA256="${BGP_SHA256:-}"

if [ ! -f data/bgp-table.txt ]; then
  tmp_dir=$(mktemp -d data/.bgp.XXXXXX)
  cleanup() { rm -rf "$tmp_dir"; }
  trap cleanup EXIT
  trap 'cleanup; trap - INT; kill -INT $$' INT
  trap 'cleanup; trap - TERM; kill -TERM $$' TERM

  staged="$tmp_dir/bgp-table.txt"
  curl -fsSL --proto '=https' --tlsv1.2 -o "$staged" "$BGP_URL"
  if [ -n "$BGP_SHA256" ]; then
    printf '%s  %s\n' "$BGP_SHA256" "$staged" | sha256sum -c - >&2
  fi
  if [ ! -s "$staged" ] || ! grep -qE '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9]+[[:space:]]+[0-9]+' "$staged"; then
    echo "error: downloaded BGP table does not look valid" >&2
    exit 1
  fi
  mv "$staged" data/bgp-table.txt
fi
wc -l data/bgp-table.txt
