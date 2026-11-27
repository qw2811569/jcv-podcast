#!/usr/bin/env bash
set -euo pipefail
export TZ=Asia/Taipei
umask 077
Q=$(cd -- "$(dirname -- "$0")" && pwd -P)
source "$Q/switch.sh"
morning 071400 071900
baseline
idle
versions
exec 9>>"$P/operation.lock"
flock -n 9
idle
test -d "$WORK"
sample=$(mktemp -d /tmp/jcv-jp102-smoke.XXXXXXXX)
echo "JP102_SMOKE_DIR $sample"
# Direct public enclosure behind EP75's Firstory RSS tracking URL.
curl -qfLsS --proto '=https' --proto-redir '=https' --connect-timeout 8 --max-time 20 \
  --max-filesize 26892739 --output "$sample/source.mp3" \
  https://file.cdn.firstory.me/Record/cmmlxzdca1gpj01y9fau407u4/cmww9e6ws000101uy3tpl5ab1.mp3
test "$(stat -c %s "$sample/source.mp3")" = 26892739
sha256sum -- "$sample/source.mp3"
timeout -k 1s 8s ffmpeg -nostdin -hide_banner -loglevel error -n -i "$sample/source.mp3" \
  -map 0:a:0 -t 120 -ac 1 -ar 16000 "$sample/clip.wav"
test "$(stat -c %s "$sample/clip.wav")" -ge 3840000
sha256sum -- "$sample/clip.wav"
timeout -k 1s 12s /usr/bin/python3 -B "$Q/model.py" verify "$MODEL"
seconds=$(left_until "$DAY 07:21:40" 4)
start=$(date +%s)
# Same CPU/RAM limits and offline/thread settings as postrecord; isolated cwd/HOME.
timeout -k 1s "$((seconds + 3))s" systemd-run --user --wait --pipe --collect --quiet \
  --unit=jcv-podcast-jp102-smoke \
  --property=CPUQuota=400% --property=MemoryMax=8G --property=TasksMax=256 \
  --property=Nice=10 --property=TimeoutStopSec=2s --property="RuntimeMaxSec=${seconds}s" \
  /usr/bin/env -i HOME="$sample" PATH=/usr/bin:/bin LANG=C.UTF-8 TZ=Asia/Taipei \
    HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 OMP_NUM_THREADS=4 MKL_NUM_THREADS=4 \
    "$PY" -B "$R/podcast/tools/transcribe.py" "$sample/clip.wav" "$MODEL" --out-dir "$sample" \
    >"$sample/asr.log" 2>&1
elapsed=$(( $(date +%s) - start ))
grep -Eq '^lang=zh .*duration=120s' "$sample/asr.log"
grep -Eq '^00:[01][0-9]:[0-5][0-9],[0-9]{3} --> ' "$sample/clip.srt"
"$PY" -B -I - "$sample/clip.逐字稿.txt" <<'PY'
import sys
from pathlib import Path
from opencc import OpenCC
t = Path(sys.argv[1]).read_text()
t2s = OpenCC('t2s')
assert sum('\u4e00' <= c <= '\u9fff' for c in t) >= 30
assert t2s.convert(t) != t  # at least one traditional form present
assert OpenCC('s2twp').convert(t) == t  # no remaining convertible forms
PY
morning 071400 072145
(set -o noclobber; printf '%s %s %s\n' "$REV" "$sample" "$elapsed" > "$WORK/smoke.ok")
printf 'JP102_SMOKE_OK %s seconds=%s notion_writes=0\n' "$REV" "$elapsed"
