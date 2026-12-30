#!/bin/sh
# Downloads the New York road network of the 9th DIMACS Implementation
# Challenge (264,346 nodes, 733,846 arcs; derived from US Census TIGER/Line
# data, public domain) into data/. The week 18 and 19 benchmarks use it if it
# exists. The page of the challenge is gone, so the files come from the copy in
# the Internet Archive.
#
# Environment overrides (pin once verified over a trusted network):
#   DIMACS_GR_SHA256  Expected SHA-256 hex digest of USA-road-d.NY.gr.gz
#   DIMACS_CO_SHA256  Expected SHA-256 hex digest of USA-road-d.NY.co.gz
set -eu
cd "$(dirname "$0")/.."
mkdir -p data
files=http://www.dis.uniroma1.it/challenge9/data/USA-road-d

DIMACS_GR_SHA256="${DIMACS_GR_SHA256:-}"
DIMACS_CO_SHA256="${DIMACS_CO_SHA256:-}"

tmp_dir=$(mktemp -d data/.dimacs.XXXXXX)
cleanup() { rm -rf "$tmp_dir"; }
trap cleanup EXIT
trap 'cleanup; trap - INT; kill -INT $$' INT
trap 'cleanup; trap - TERM; kill -TERM $$' TERM

verify_sha256() {
  file=$1
  expected=$2
  label=$3
  if [ -n "$expected" ]; then
    printf '%s  %s\n' "$expected" "$file" | sha256sum -c - >&2
  else
    actual=$(sha256sum "$file" | awk '{print $1}')
    echo "warning: $label is not set; unverified SHA-256 is $actual (set $label to pin)" >&2
  fi
}

# get FILE TIME LINE EXPECTED_SHA ENV_NAME: downloads the copy that the archive
# made at TIME, verifies its digest (if pinned) and header line, and atomically
# moves the decompressed file into data/FILE.
get() {
  name=$1
  stamp=$2
  header=$3
  expected_sha=$4
  env_name=$5

  if [ ! -f "data/$name" ]; then
    staged_gz="$tmp_dir/$name.gz"
    staged_out="$tmp_dir/$name"
    curl -fsSL --proto '=https' --tlsv1.2 -o "$staged_gz" "https://web.archive.org/web/${stamp}id_/$files/$name.gz"
    verify_sha256 "$staged_gz" "$expected_sha" "$env_name"
    gzip -dc "$staged_gz" > "$staged_out"
    if ! grep -q "^$header" "$staged_out"; then
      echo "error: $name does not contain expected header '$header'" >&2
      exit 1
    fi
    mv "$staged_out" "data/$name"
    rm -f "$staged_gz"
  elif ! grep -q "^$header" "data/$name"; then
    echo "data/$name is not the file that we expected: delete it and try again" >&2
    exit 1
  fi
}

get USA-road-d.NY.gr 20161221082109 "p sp 264346 733846" "$DIMACS_GR_SHA256" DIMACS_GR_SHA256
get USA-road-d.NY.co 20161221090215 "p aux sp co 264346" "$DIMACS_CO_SHA256" DIMACS_CO_SHA256
ls -l data
