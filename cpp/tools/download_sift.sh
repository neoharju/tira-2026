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
  cleanup() { rm -rf "$tmp_dir"; }
  trap cleanup EXIT
  trap 'cleanup; trap - INT; kill -INT $$' INT
  trap 'cleanup; trap - TERM; kill -TERM $$' TERM

  archive="$tmp_dir/sift.tar.gz"
  if [ -n "$SIFT_URL" ]; then
    curl -fsSL --proto '=https' --tlsv1.2 -o "$archive" "$SIFT_URL"
  elif curl -fsSL --proto '=https' --tlsv1.2 -o "$archive" "$SIFT_HTTPS_DEFAULT" 2>/dev/null; then
    :
  elif [ -n "$SIFT_SHA256" ] || [ "${SIFT_ALLOW_INSECURE_FTP:-0}" = 1 ]; then
    echo "warning: HTTPS unavailable; falling back to cleartext FTP ($SIFT_FTP_FALLBACK)." >&2
    curl -fsSL --proto '=ftp' -o "$archive" "$SIFT_FTP_FALLBACK"
  else
    echo "error: HTTPS download failed; refusing unauthenticated cleartext FTP fallback. Set SIFT_SHA256, SIFT_URL, or SIFT_ALLOW_INSECURE_FTP=1." >&2
    exit 1
  fi

  verify_sha256 "$archive" "$SIFT_SHA256"

  # Inspect archive metadata before extracting: allow only regular files and directories under sift/ without traversal.
  listing="$tmp_dir/tar_listing.txt"
  tar -tvzf "$archive" > "$listing"
  bad_entries=$(awk '
    {
      mode = $1
      path = $NF
      if (substr(mode, 1, 1) != "-" && substr(mode, 1, 1) != "d") { print; exit 1 }
      if (path ~ /^\// || path ~ /(^|\/)\.\.(\/|$)/ || path !~ /^sift(\/|$)/) { print; exit 1 }
    }
  ' "$listing") || {
    echo "error: refusing to extract unsafe archive entry: $bad_entries" >&2
    exit 1
  }

  mkdir -p "$tmp_dir/extract"
  tar --no-same-owner --no-same-permissions -xzf "$archive" -C "$tmp_dir/extract"

  if [ -n "$(find "$tmp_dir/extract/sift" ! -type f ! -type d -print 2>/dev/null)" ]; then
    echo "error: archive contains unexpected non-regular entries" >&2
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
