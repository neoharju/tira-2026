#!/bin/sh
# Downloads the New York road network of the 9th DIMACS Implementation
# Challenge (264,346 nodes, 733,846 arcs; derived from US Census TIGER/Line
# data, public domain) into data/. The week 18 and 19 benchmarks use it if it
# exists. The page of the challenge is gone, so the files come from the copy in
# the Internet Archive.
set -eu
cd "$(dirname "$0")/.."
mkdir -p data
files=http://www.dis.uniroma1.it/challenge9/data/USA-road-d

# get FILE TIME LINE: downloads the copy that the archive made at TIME, and
# checks that the file has the line LINE with its number of nodes.
get() {
  if [ ! -f "data/$1" ]; then
    curl -fL -o "data/$1.gz" "https://web.archive.org/web/${2}id_/$files/$1.gz"
    gunzip "data/$1.gz"
  fi
  if ! grep -q "^$3" "data/$1"; then
    echo "data/$1 is not the file that we expected: delete it and try again" >&2
    exit 1
  fi
}
get USA-road-d.NY.gr 20161221082109 "p sp 264346 733846"
get USA-road-d.NY.co 20161221090215 "p aux sp co 264346"
ls -l data
