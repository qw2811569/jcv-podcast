#!/usr/bin/env bash
# Home Assistant only. Do not source.
set -euo pipefail
export TZ=Asia/Taipei
umask 077
Q=$(cd -- "$(dirname -- "$0")" && pwd -P)
source "$Q/switch.sh"
baseline
idle
if [[ ${1:-} == check ]]; then
  echo 'READ_ONLY writes 0'
  command -v ffmpeg
  df -h -- "$CACHE" /tmp
  "$PY" -B -I -c 'from importlib.metadata import version
for p in ("faster-whisper", "ctranslate2", "av", "opencc-python-reimplemented"):
    print(p, version(p))'
  versions
  disk_gate
  exit 0
fi
[[ $# == 0 ]]
morning 071400 071445
versions
disk_gate
exec 9>>"$P/operation.lock"
flock -n 9
baseline
idle
morning 071400 071445
mkdir -m 700 -- "$WORK"
mkdir -p -- "$(dirname -- "$MODEL")"
if [[ ! -e $MODEL && ! -L $MODEL ]]; then
  staging=$(mktemp -d -- "$(dirname -- "$MODEL")/.jp102.XXXXXXXX")
  echo "JP102_DOWNLOAD_STAGE $staging"
  while IFS=$'\t' read -r name size _; do
    seconds=$(left_until "$DAY 07:18:35" 1)
    # -q disables curlrc; no auth headers, cookies, or credentials.
    curl -qfLsS --proto '=https' --proto-redir '=https' --connect-timeout 10 \
      --max-time "$seconds" --max-filesize "$size" --output "$staging/$name" \
      "https://huggingface.co/$MODEL_REPO/resolve/$REV/$name"
  done < "$Q/model.tsv"
  timeout -k 1s 12s /usr/bin/python3 -B "$Q/model.py" verify "$staging"
  morning 071400 071850
  mv -nT -- "$staging" "$MODEL"
  test ! -e "$staging"
else
  timeout -k 1s 12s /usr/bin/python3 -B "$Q/model.py" verify "$MODEL"
fi
morning 071400 071850
echo "JP102_MODEL_READY $REV"
