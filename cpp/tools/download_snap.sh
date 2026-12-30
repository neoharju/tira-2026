#!/bin/sh
# Downloads the web graph web-Google of the Stanford Large Network Dataset
# Collection (875,713 pages and 5,105,039 links, released by Google in 2002)
# into data/. The week 22 benchmarks use it if it exists. If you publish
# results with it, cite J. Leskovec, K. Lang, A. Dasgupta and M. Mahoney:
# Community Structure in Large Networks (Internet Mathematics, 2009).
#
# Environment overrides:
#   SNAP_URL     Override HTTPS URL for web-Google.txt.gz
#   SNAP_SHA256  Expected SHA-256 hex digest of web-Google.txt.gz (pin once
#                verified over a trusted network).
set -eu
cd "$(dirname "$0")/.."
mkdir -p data

SNAP_URL="${SNAP_URL:-https://snap.stanford.edu/data/web-Google.txt.gz}"
SNAP_SHA256="${SNAP_SHA256:-}"

if [ ! -f data/web-Google.txt ]; then
  tmp_dir=$(mktemp -d data/.snap.XXXXXX)
  cleanup() { rm -rf "$tmp_dir"; }
  trap cleanup EXIT
  trap 'cleanup; trap - INT; kill -INT $$' INT
  trap 'cleanup; trap - TERM; kill -TERM $$' TERM

  staged_gz="$tmp_dir/web-Google.txt.gz"
  staged_out="$tmp_dir/web-Google.txt"
  curl -fsSL --proto '=https' --tlsv1.2 -o "$staged_gz" "$SNAP_URL"
  if [ -n "$SNAP_SHA256" ]; then
    printf '%s  %s\n' "$SNAP_SHA256" "$staged_gz" | sha256sum -c - >&2
  else
    actual=$(sha256sum "$staged_gz" | awk '{print $1}')
    echo "warning: SNAP_SHA256 is not set; unverified SHA-256 is $actual (set SNAP_SHA256 to pin)" >&2
  fi
  gzip -dc "$staged_gz" > "$staged_out"
  if ! grep -q '^# Nodes: 875713 Edges: 5105039' "$staged_out"; then
    echo "error: web-Google.txt does not contain expected SNAP header" >&2
    exit 1
  fi
  mv "$staged_out" data/web-Google.txt
fi
ls -l data
