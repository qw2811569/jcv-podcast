#!/usr/bin/env bash
# Only Home Assistant executes on prod. No controller subprocess.
set -euo pipefail
export TZ=Asia/Taipei
umask 077
P=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
R=$HOME/app/jcv-podcast
U=$HOME/.config/systemd/user
E=$HOME/.config/jcv-podcast/drive-receive-pins.env
D=$U/jcv-podcast@.service.d/runtime-pin.conf
C=$R/.podcast-local.json
T=jcv-podcast-recording-preflight.timer
F=$U/$T
S=$R/deploy/systemd-user-formal/$T
W=$P/backup
M=9914ccf31bfeb255fbc5e2d9f24411b2db1e68f0c0e15a255f2adfbd0adc3665
OLD=5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5
NEW=c0b3087bcab3c852c30a06f01f70e60f4affff74d27fa52929d7c51b2f2c26da
BEFORE=bf51ce2aa1d0ed17b5c24b8e2d9657346b0e73660f91cea846f7dab0436670a8
AFTER=f66a127e112bf58860a63e57b70afa7a9dc232aab453491bb3d818b9051eefd7
timers=(jcv-podcast-{biaotai-preview,drive-receive,mainline-deadline,postclose,recording-preflight,release}.timer)
files=("$C" "$E" "$D" "$F")
old_date=2026-11-28 # Saturday request window 06:44-06:56 Asia/Taipei
ctl() { timeout --foreground -k 1s 3s systemctl --user "$@"; }
hash() { sha256sum -- "$1" | cut -d' ' -f1; }
pin() { test "$(grep -Fxc -- "$1PODCAST_VM_CONFIG_SHA256=$3" "$2")" = 1; }
time_before() { test "$(date +%F)" = "$old_date" && test "$(date +%H%M%S)" -lt "$1"; }
safe_file() { test -f "$1" && test ! -L "$1" && test -O "$1" && test "$(stat -c %h -- "$1")" = 1; }
idle() {
  local x
  x=$(ctl list-units --type=service --state=active,activating,deactivating --no-legend --plain 'jcv-podcast*') && test -z "$x" || return 1
  x=$(ctl list-jobs --no-legend --plain) && ! grep -q 'jcv-podcast' <<< "$x" || return 1
  test ! -e "$R/podcast/data/.production-tick.lock" && test ! -L "$R/podcast/data/.production-tick.lock"
}
drain() {
  local i
  for i in {1..3}; do idle && return 0; sleep 1; done
  return 1
}
active() { ctl list-units --type=timer --state=active --plain --no-legend 'jcv-podcast*' | awk '{print $1}' | LC_ALL=C sort; }
expected() { printf '%s\n' "${timers[@]}"; }
active_is_expected() { local a; a=$(active) && test "$a" = "$(expected)"; }
identity() {
  test "$(id -un)" = chenkuichen && test "$HOME" = /home/chenkuichen && test "$(hostname -s)" = jcv-dev || return 1
  /usr/bin/python3 -B - "$HOME" "$M" <<'PY' || return 1
import json, sys
from pathlib import Path
h = Path(sys.argv[1]); m = sys.argv[2]
s = json.loads((h/'.local/state/jcv-podcast/deploy-backups/p3-120da3cd-v9/state.json').read_bytes())
r = json.loads((h/'.config/jcv-podcast/release.json').read_bytes())
t = '120da3cd7ae0771099fe41a37d108ab40c14403a'
assert (s['attempt'], s['target'], s['status']) == ('p3-120da3cd-v9', t, 'DEPLOYED_VERIFIED') and not s.get('error')
assert (r['release_sha'], r['manifest_sha256'], r['attempt']) == (t, m, s['attempt'])
PY
  test "$(hash "$R/deploy/vm-runtime-manifest.json")" = "$M" && test "$(hash "$S")" = "$AFTER"
}
postrecord_off() {
  test "$(ctl show jcv-podcast-postrecord.timer -p ActiveState --value)" = inactive &&
    test "$(ctl show jcv-podcast-postrecord.timer -p UnitFileState --value)" = disabled &&
    test "$(ctl show jcv-podcast-postrecord.service -p ActiveState --value)" = inactive
}
gate() {
  local dropins
  identity && postrecord_off && active_is_expected || return 1
  dropins=$(ctl show "$T" -p DropInPaths --value) || return 1
  test -z "$dropins" && test "$(ctl show "$T" -p FragmentPath --value)" = "$F" &&
    test "$(ctl show "$T" -p UnitFileState --value)" = enabled &&
    test "$(ctl show "$T" -p NeedDaemonReload --value)" = no || return 1
  echo V9_DEPLOYED_VERIFIED
}
patch_pin() {
  /usr/bin/python3 -B - "$@" <<'PY'
from pathlib import Path
import sys
source, dest, prefix, old, new = sys.argv[1:]
data = Path(source).read_bytes().splitlines(keepends=True)
key = (prefix+'PODCAST_VM_CONFIG_SHA256=').encode()
assert sum(line.startswith(key) for line in data) == 1
assert key+old.encode()+b'\n' in data
with Path(dest).open('xb') as f:
    f.writelines(key+new.encode()+b'\n' if line.startswith(key) else line for line in data)
PY
}
publish() {
  local src=$1 dest=$2 mode_ref=$3 tmp
  tmp=$(mktemp -- "$(dirname -- "$dest")/.jp99.XXXXXXXX") || return 1
  install -m "$(stat -c %a -- "$mode_ref")" -- "$src" "$tmp" && mv -T -- "$tmp" "$dest"
}
check_pins() {
  test "$(hash "$C")" = "$1" && pin '' "$E" "$1" && pin Environment= "$D" "$1" &&
    grep -Fxq "PODCAST_VM_MANIFEST_SHA256=$M" "$E" && grep -Fxq "Environment=PODCAST_VM_MANIFEST_SHA256=$M" "$D" &&
    test "$(hash "$F")" = "$2"
}
read_timers() {
  ctl list-timers --all --no-pager 'jcv-podcast*'
  ctl show "$T" -p NextElapseUSecRealtime -p TimersCalendar -p NeedDaemonReload
}
calendar_next() {
  local t next
  for t in "${timers[@]}"; do
    [[ $t != jcv-podcast-release.timer ]] || continue
    next=$(ctl show "$t" -p NextElapseUSecRealtime --value) || return 1
    [[ -n $next && $next != n/a ]] || return 1
    printf '%s=%s\n' "$t" "$next"
  done
}
timers_loaded() {
  local output
  output=$(ctl show "${timers[@]}" -p NeedDaemonReload --value | sed '/^$/d') &&
    test "$output" = $'no\nno\nno\nno\nno\nno'
}
restore_gate() {
  local i f new observed t
  local staged=("$W/config.new" "$W/pins.new" "$W/dropin.new" "$S")
  identity && postrecord_off && (cd "$W" && sha256sum --status -c backup.sha256) || return 1
  observed=$(active) || return 1
  while IFS= read -r t; do
    [[ -z $t ]] || grep -Fxq -- "$t" < <(expected) || return 1
  done <<< "$observed"
  for i in "${!files[@]}"; do
    f=${files[i]}; new=${staged[i]}
    safe_file "$f" && { cmp -s "$W/${f##*/}" "$f" || cmp -s "$new" "$f"; } || return 1
  done
}
untouched() {
  local f
  for f in "${files[@]}"; do cmp -s "$W/${f##*/}" "$f" || return 1; done
}
no_timer_jobs() {
  # A stop/start job still queued on any of the six timers must finish before we act on them.
  local i x
  for i in {1..3}; do
    x=$(ctl list-jobs --no-legend --plain) || return 1
    grep -Fq -f <(expected) <<< "$x" || return 0
    sleep 1
  done
  return 1
}
verify_restored() {
  local next
  active_is_expected && timers_loaded || return 1
  next=$(calendar_next) && test "$next" = "$(cat "$W/calendar-next.old")" || return 1
  next=$(ctl show jcv-podcast-release.timer -p NextElapseUSecMonotonic --value) || return 1
  [[ -n $next && $next != 0 && $next != 0us && $next != n/a && $next != infinity ]] || return 1
  read_timers
}
restore() {
  local f observed
  restore_gate || return 1
  if untouched; then
    # None of the four files was replaced: no second stop, no drain, no publish, no reload.
    # A release that started before the stop keeps running and exits on its own.
    check_pins "$OLD" "$BEFORE" && no_timer_jobs && ctl start "${timers[@]}" || return 1
    echo JP99_RESTORE_PATH=resume_untouched >&2
    # Explicit status: a bare return inside the EXIT trap would reuse the pre-trap failure code.
    verify_restored || return 1
    return 0
  fi
  echo JP99_RESTORE_PATH=revert_files >&2
  ctl stop "${timers[@]}" && drain || return 1
  observed=$(active) && test -z "$observed" || return 1
  for f in "${files[@]}"; do
    if ! cmp -s "$W/${f##*/}" "$f"; then
      publish "$W/${f##*/}" "$f" "$W/${f##*/}" || return 1
    fi
    cmp -s "$W/${f##*/}" "$f" || return 1
  done
  check_pins "$OLD" "$BEFORE" && ctl daemon-reload && ctl start "${timers[@]}" || return 1
  verify_restored
}
rollback_budget() {
  local now deadline remaining
  test "$(date +%F)" = "$old_date" || return 1
  now=$(date +%s) && deadline=$(date -d "$old_date 06:56:00" +%s) || return 1
  remaining=$(( deadline - now - 3 )) # reserve 2s for KILL and 1s for clock truncation
  (( remaining >= 1 )) || return 1
  if (( remaining > 100 )); then remaining=100; fi
  echo "$remaining"
}
bounded_restore() {
  timeout -k 2s "${1}s" /bin/bash -c 'source "$1"; restore' _ "$P/after-v9.sh"
}
rollback() {
  local budget rc=1
  if budget=$(rollback_budget); then bounded_restore "$budget" && rc=0 || rc=$?; fi
  if (( rc == 0 )) && time_before 065600; then
    echo "JP99_ROLLED_BACK W=$W"
  else
    echo "JP99_ROLLBACK_FAILED rc=$rc W=$W" >&2
    return 1
  fi
}
entry_expected() {
  local z; z=$(date +%Z)
  printf '%s\n' \
    "jcv-podcast-biaotai-preview.timer=Fri 2026-12-04 16:10:00 $z" \
    "jcv-podcast-drive-receive.timer=Wed 2026-12-02 13:35:00 $z" \
    "jcv-podcast-mainline-deadline.timer=Sat 2026-12-05 00:05:00 $z" \
    "jcv-podcast-postclose.timer=Tue 2026-12-01 18:30:00 $z" \
    "jcv-podcast-recording-preflight.timer=Tue 2026-12-01 20:00:00 $z"
}
entry_next() { local n; n=$(calendar_next) && test "$n" = "$(entry_expected)"; }
release_headroom() {
  # Seconds until release's next monotonic tick must exceed $1, so it cannot start between idle and stop.
  local v
  v=$(ctl show jcv-podcast-release.timer -p NextElapseUSecMonotonic --value) || return 1
  /usr/bin/python3 -B - "$v" "$1" <<'PY'
import re, sys, time
text, need = sys.argv[1].strip(), float(sys.argv[2])
unit = {'us': 1e-6, 'ms': 1e-3, 's': 1, 'min': 60, 'h': 3600, 'd': 86400, 'w': 604800}
parts = re.findall(r'(\d+(?:\.\d+)?)(us|ms|min|s|h|d|w)', text)
assert parts and ''.join(a + b for a, b in parts) == text.replace(' ', ''), 'BAD_TIMESPAN'
left = sum(float(a) * unit[b] for a, b in parts) - time.monotonic()
assert left > need, 'RELEASE_TICK_TOO_CLOSE'
PY
}
verify_effective() {
  timeout -k 2s 55s /usr/bin/python3 -B "$P/verify-effective.py" "$R" "$NEW" "$M"
}
change() {
  # EXIT also catches failed assertions; inherit failure via set -e. Never print pin file contents.
  trap 'rc=$?; trap - EXIT; trap "" HUP INT TERM; rollback || :; exit "$rc"' EXIT
  trap 'exit 130' HUP INT TERM
  ctl stop "${timers[@]}"
  drain
  local observed
  observed=$(active)
  test -z "$observed"
  time_before 065000
  cmp -s "$W/.podcast-local.json" "$C"
  cmp -s "$W/${E##*/}" "$E"
  cmp -s "$W/${D##*/}" "$D"
  cmp -s "$W/$T" "$F"
  publish "$W/config.new" "$C" "$W/${C##*/}"
  publish "$W/pins.new" "$E" "$W/${E##*/}"
  publish "$W/dropin.new" "$D" "$W/${D##*/}"
  publish "$S" "$F" "$W/$T"
  check_pins "$NEW" "$AFTER"
  ctl daemon-reload
  time_before 065025
  verify_effective
  time_before 065125
  ctl start "${timers[@]}"
  active_is_expected
  timers_loaded
  read_timers
  local next
  next=$(ctl show "$T" -p NextElapseUSecRealtime --value)
  test "$(date -d "$next" +%F/%H:%M)" = 2026-12-02/18:52
  time_before 065200
  trap - EXIT HUP INT TERM
  printf 'JP99_APPLIED OLD=%s NEW=%s W=%s\n' "$OLD" "$NEW" "$W"
}
if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  identity
  exec 9>>"$P/operation.lock"
  flock -n 9
  case ${1:-} in
    apply)
      gate
      idle
      test "$(date +%H%M%S)" -ge 064400
      time_before 064800
      entry_next
      release_headroom 60
      for f in "${files[@]}"; do safe_file "$f"; done
      check_pins "$OLD" "$BEFORE"
      mkdir -m 700 -- "$W"
      cp -p -- "${files[@]}" "$W/"
      calendar_next > "$W/calendar-next.old"
      test "$(cat "$W/calendar-next.old")" = "$(entry_expected)"
      test "$(/usr/bin/python3 -B "$P/config.py" formal "$C" "$W/config.new")" = "$NEW"
      patch_pin "$E" "$W/pins.new" '' "$OLD" "$NEW"
      patch_pin "$D" "$W/dropin.new" Environment= "$OLD" "$NEW"
      (cd "$W" && sha256sum -- .podcast-local.json "${E##*/}" "${D##*/}" "$T" \
        calendar-next.old config.new pins.new dropin.new > backup.sha256)
      time_before 064800
      idle
      change
      ;;
    restore)
      if ! { test "$(date +%H%M%S)" -ge 064400 && time_before 065400; }; then
        echo "JP99_ROLLBACK_FAILED OUTSIDE_MANUAL_WINDOW W=$W" >&2
        exit 1
      fi
      rollback
      ;;
    *) exit 2 ;;
  esac
fi
