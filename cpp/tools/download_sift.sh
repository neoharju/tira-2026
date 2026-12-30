#!/bin/sh
# Downloads SIFT1M of the TEXMEX corpus (1,000,000 SIFT descriptors of 128
# values and 10,000 queries) into data/sift/. The benchmarks of weeks 23, 24
# and 46 use its first vectors if it exists. The corpus is from INRIA; it was
# published with H. Jegou, M. Douze and C. Schmid: Product Quantization for
# Nearest Neighbor Search (IEEE TPAMI, 2011). Check its terms of use on
# http://corpus-texmex.irisa.fr/ before you publish results with it.
#
# Environment overrides:
#   SIFT_URL     HTTPS mirror URL for sift.tar.gz (preferred over cleartext FTP).
#   SIFT_SHA256  Expected SHA-256 hex digest of sift.tar.gz (pin once verified
#                over a trusted network so downloads are cryptographically checked).
set -eu
cd "$(dirname "$0")/.."
mkdir -p data

# Pin the verified SHA-256 of sift.tar.gz here (or pass SIFT_SHA256=... in the environment).
SIFT_SHA256="${SIFT_SHA256:-}"
SIFT_URL="${SIFT_URL:-}"
SIFT_HTTPS_DEFAULT="https://ftp.irisa.fr/local/texmex/corpus/sift.tar.gz"
SIFT_FTP_FALLBACK="ftp://ftp.irisa.fr/local/texmex/corpus/sift.tar.gz"

verify_sha256() {
  file=$1
  expected=$2
  if [ -n "$expected" ]; then
    printf '%s  %s\n' "$expected" "$file" | sha256sum -c - >&2
  else
    actual=$(sha256sum "$file" | awk '{print $1}')
    echo "warning: SIFT_SHA256 is not set; unverified SHA-256 is $actual (set SIFT_SHA256 to pin)" >&2
  fi
}

if [ ! -f data/sift/sift_base.fvecs ] || [ ! -f data/sift/sift_query.fvecs ] || [ ! -f data/sift/sift_groundtruth.ivecs ]; then
  tmp_dir=$(mktemp -d data/.sift.XXXXXX)
  trap 'rm -rf "$tmp_dir"' EXIT INT TERM

  archive="$tmp_dir/sift.tar.gz"
  if [ -n "$SIFT_URL" ]; then
    curl -fsSL --proto '=https' --tlsv1.2 -o "$archive" "$SIFT_URL"
  elif curl -fsSL --proto '=https' --tlsv1.2 -o "$archive" "$SIFT_HTTPS_DEFAULT" 2>/dev/null; then
    :
  else
    echo "warning: HTTPS unavailable; falling back to cleartext FTP ($SIFT_FTP_FALLBACK). Set SIFT_SHA256 or SIFT_URL to authenticate." >&2
    curl -fsSL --proto '=ftp' -o "$archive" "$SIFT_FTP_FALLBACK"
  fi

  verify_sha256 "$archive" "$SIFT_SHA256"

  # Reject tar-slip / path traversal or entries outside sift/ before extracting.
  bad_entries=$(tar -tzf "$archive" | awk '
    /^\// || /(^|\/)\.\.(\/|$)/ || !(/^sift(\/|$)/) { print; exit 1 }
  ') || {
    echo "error: refusing to extract unsafe archive entry: $bad_entries" >&2
    exit 1
  }

  mkdir -p "$tmp_dir/extract"
  tar --no-same-owner --no-same-permissions -xzf "$archive" -C "$tmp_dir/extract"

  if [ -n "$(find "$tmp_dir/extract/sift" -type l -print 2>/dev/null)" ]; then
    echo "error: archive contains unexpected symlinks" >&2
    exit 1
  fi
  for req in sift_base.fvecs sift_query.fvecs sift_groundtruth.ivecs; do
    if [ ! -f "$tmp_dir/extract/sift/$req" ] || [ ! -s "$tmp_dir/extract/sift/$req" ]; then
      echo "error: extracted archive is missing $req" >&2
      exit 1
    fi
  done

  rm -rf data/sift
  mv "$tmp_dir/extract/sift" data/sift
fi
ls -l data/sift
