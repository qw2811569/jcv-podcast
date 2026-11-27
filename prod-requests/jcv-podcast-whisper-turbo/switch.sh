#!/usr/bin/env bash
# JP-102 only changes the config and its two pins, never units or job state.
set -euo pipefail
export TZ=Asia/Taipei
umask 077
Q=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
JP99=$HOME/.local/share/jcv-podcast-after-v9
# Safe to `source` repeatedly in one `set -euo pipefail` Bash: no readonly names.
# Every entry rechecks this package and the pinned JP-99 helpers before sourcing.
(cd "$Q" && sha256sum --status -c PACKAGE-SHA256SUMS)
(cd "$JP99" && sha256sum --status -c "$Q/JP99-SHA256SUMS")
# Do not run JP-99 apply/restore. after-v9.sh resets NEW to the JP-99 4.2 config.
source "$JP99/after-v9.sh"
# A later load in the same shell must see the same JP-99 baseline; else mixed.
test -z "${JP102_BASELINE:-}" || test "$JP102_BASELINE" = "$NEW"
JP102_BASELINE=$NEW
JP99_CONFIG=$NEW
TURBO_NEW=  # Set only by check_turbo after this load; never JP-99's NEW.
DAY=2026-11-28
WORK=$Q/work
W=$WORK/backup
OLD=$JP99_CONFIG
BEFORE=$AFTER
files=("$C" "$E" "$D")
CACHE=$HOME/.cache/huggingface/hub
MODEL_REPO=deepdml/faster-whisper-large-v3-turbo-ct2
REV=4df90f75321148c3a29a9e2351b7ddf8f5b115a8
MODEL=$CACHE/models--deepdml--faster-whisper-large-v3-turbo-ct2/snapshots/$REV
PY=$R/.venv/bin/python3
J=jcv-podcast-postrecord

morning() {
  local now
  test "$(date +%F)" = "$DAY" && now=$(date +%H%M%S) &&
    [[ $now > $1 || $now == "$1" ]] && [[ $now < $2 ]]
}
left_until() {
  local now end n
  now=$(date +%s) && end=$(date -d "$1" +%s) || return 1
  n=$((end - now - $2))
  (( n > 0 )) || return 1
  echo "$n"
}
disk_gate() {
  local kb
  kb=$(df -Pk -- "$CACHE" | awk 'NR==2 { print $4 }')
  (( kb >= 5 * 1024 * 1024 )) || return 1
  kb=$(df -Pk -- /tmp | awk 'NR==2 { print $4 }')
  (( kb >= 256 * 1024 ))
}
versions() {
  /usr/bin/timeout -k 1s 5s "$PY" -B -I -c 'from importlib.metadata import version
from packaging.version import Version
assert version("faster-whisper") == "1.2.1"
assert Version("4.4") <= Version(version("ctranslate2")) < Version("5")
from ctranslate2 import get_supported_compute_types
assert "int8" in get_supported_compute_types("cpu")'
}
postrecord_units() {
  local suffix unit f sha
  for suffix in timer service; do
    unit=$J.$suffix; f=$U/$unit
    if [[ $suffix == timer ]]; then
      sha=0ebe86606f2f04492ab49a556cb92aeac8d75c9b00d5b1b0f322b1eda2deb288
    else
      sha=9b19d1b8a2b2a05c782d0cf5e2f1b77ae62cedf808abd64f73f2d89e8189a25a
    fi
    test "$(hash "$f")" = "$sha" && cmp -s "$f" "$R/deploy/systemd-user-formal/$unit" &&
      test "$(ctl show "$unit" -p FragmentPath --value)" = "$f" &&
      test -z "$(ctl show "$unit" -p DropInPaths --value)" &&
      test "$(ctl show "$unit" -p NeedDaemonReload --value)" = no || return 1
  done
}
baseline() {
  local f
  gate && check_pins "$OLD" "$AFTER" && postrecord_units || return 1
  for f in "${files[@]}"; do safe_file "$f" || return 1; done
  echo "JP102_JP99_4_2_OK $OLD"
}
verify_pins() {
  timeout -k 2s 55s /usr/bin/python3 -B "$JP99/verify-effective.py" "$R" "$1" "$M" || return 1
  # Also require the disabled postrecord service's own loaded pin pair.
  timeout -k 1s 5s /usr/bin/python3 -B - "$JP99/verify-effective.py" "$J.service" "$E" "$1" "$M" <<'PY'
import runpy, sys
from pathlib import Path
helper, unit, envfile, *expected = sys.argv[1:]
try:
    runpy.run_path(helper)['effective'](unit, True, Path(envfile), expected)
except Exception:
    sys.exit('JP102_POSTRECORD_EFFECTIVE_PIN_FAILED')
print('JP102_POSTRECORD_EFFECTIVE_PIN_OK')
PY
}
check_restored_timers() {
  local next
  active_is_expected && timers_loaded && postrecord_off || return 1
  next=$(calendar_next) && test "$next" = "$(cat "$W/calendar-next.old")" || return 1
  next=$(ctl show jcv-podcast-release.timer -p NextElapseUSecMonotonic --value) || return 1
  [[ -n $next && $next != 0 && $next != 0us && $next != n/a && $next != infinity ]]
}
away_from_ticks() {
  # Calendar timers must have no tick in the operation + 30s settlement guard.
  local cutoff line observed
  cutoff=$(date -d "$1" +%s) || return 1
  cutoff=$((cutoff + 30))
  while IFS= read -r line; do
    observed=$(date -d "${line#*=}" +%s) && (( observed > cutoff )) || return 1
  done < "$2"
}
change_turbo() {
  # Called only by the bounded forward subprocess; parent owns rollback.
  local f observed
  (cd "$W" && sha256sum --status -c backup.sha256)
  NEW=$(hash "$W/config.new")
  baseline
  idle
  ctl stop "${timers[@]}"
  drain
  observed=$(active)
  test -z "$observed"
  for f in "${files[@]}"; do safe_file "$f"; cmp -s "$W/${f##*/}" "$f"; done
  publish "$W/config.new" "$C" "$W/${C##*/}"
  publish "$W/pins.new" "$E" "$W/${E##*/}"
  publish "$W/dropin.new" "$D" "$W/${D##*/}"
  check_pins "$NEW" "$AFTER"
  ctl daemon-reload
  verify_pins "$NEW"
  ctl start "${timers[@]}"
  check_restored_timers
  read_timers
}
restore_jp99_config() {
  # JP-99 restore() uses restore_gate(), accepting each file only if it equals
  # the sealed pre/post version; an incomplete timer set can still be recovered.
  restore && postrecord_units && verify_pins "$OLD"
}
recover() {
  local end=$1 backup=$2 budget rc=1
  if budget=$(left_until "$end" 3); then
    (( budget <= 100 )) || budget=100
    timeout -k 2s "${budget}s" /bin/bash -c \
      'source "$1"; W=$2; restore_jp99_config' _ "$Q/switch.sh" "$backup" && rc=0 || rc=$?
  fi
  if (( rc == 0 )) && left_until "$end" 0 >/dev/null; then
    echo "JP102_ROLLED_BACK $OLD"
  else
    echo "JP102_ROLLBACK_FAILED rc=$rc backup=$backup" >&2
    return 1
  fi
}
seal_backup() {
  (cd "$W" && sha256sum -- "${C##*/}" "${E##*/}" "${D##*/}" \
    calendar-next.old config.new pins.new dropin.new > backup.sha256)
}
check_turbo() {
  local f idx=0
  local staged=(config.new pins.new dropin.new)
  gate && postrecord_units && test -f "$WORK/applied.ok" &&
    (cd "$W" && sha256sum --status -c backup.sha256) || return 1
  NEW=$(hash "$W/config.new") && test "$(cat "$WORK/applied.ok")" = "$NEW" &&
    check_pins "$NEW" "$AFTER" || return 1
  for f in "${files[@]}"; do
    safe_file "$f" && cmp -s "$W/${staged[idx]}" "$f" || return 1
    idx=$((idx + 1))
  done
  test "$NEW" != "$JP99_CONFIG" && TURBO_NEW=$NEW
}
postrecord_held() {
  # Timer disabled and stopped, no NEXT; at most the first run's own start job.
  local next jobs
  test "$(ctl show "$J.timer" -p UnitFileState --value)" = disabled &&
    test "$(ctl show "$J.timer" -p ActiveState --value)" = inactive || return 1
  next=$(ctl show "$J.timer" -p NextElapseUSecRealtime --value) || return 1
  [[ -z $next || $next == n/a ]] || return 1
  jobs=$(ctl list-jobs --no-legend --plain) || return 1
  awk -v s="$J.service" -v t="$J.timer" \
    '$2 == t { bad = 1 } $2 == s { n++ } END { exit bad || n > 1 }' <<< "$jobs"
}
first_run_hold() {
  # Stop the timer as soon as the first run is seen (new InvocationID or any
  # active state), or at the deadline. The service itself is never stopped.
  local deadline=$1 base=$2 inv state seen=none i
  while :; do
    inv=$(ctl show "$J.service" -p InvocationID --value) || inv=
    state=$(ctl show "$J.service" -p ActiveState --value) || state=
    if [[ -n $inv && $inv != "$base" ]]; then seen=$inv; break; fi
    case $state in activating|active|deactivating|reloading) seen=${inv:-active}; break ;; esac
    (( $(date +%s) < deadline )) || break
    sleep 1
  done
  for i in 1 2 3; do
    ctl disable --now "$J.timer" || :
    if postrecord_held; then
      echo "JP102_FIRST_RUN_HELD invocation=$seen at=$(date +%T)"
      return 0
    fi
    sleep 1
  done
  echo "JP102_FIRST_RUN_HOLD_FAILED invocation=$seen" >&2
  return 1
}
first_run_watching() {
  local pid
  pid=$(cat "$WORK/first-run.pid") && [[ $pid =~ ^[0-9]+$ ]] && kill -0 "$pid" &&
    grep -Fxq "JP102_FIRST_RUN_WATCHING pid=$pid" "$WORK/first-run.log"
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  identity
  case ${1:-} in
    verify)
      echo 'READ_ONLY writes 0'
      check_turbo
      verify_pins "$TURBO_NEW"
      echo "JP102_TURBO_PINS_OK $TURBO_NEW"
      exit 0
      ;;
    first-run-arm)
      # 07:44-07:46, before `enable --now`: arm a detached guard that survives
      # terminal loss and disables the timer once the first run starts.
      morning 074400 074600
      check_turbo
      idle
      postrecord_off
      test ! -e "$WORK/first-run.log"
      base=$(ctl show "$J.service" -p InvocationID --value)
      deadline=$(date -d "$DAY 07:55:30" +%s)
      (set -o noclobber; : > "$WORK/first-run.log")
      setsid -f /bin/bash "$Q/switch.sh" first-run-watch "$base" "$deadline" \
        >> "$WORK/first-run.log" 2>&1 < /dev/null
      for _ in 1 2 3 4 5; do first_run_watching && break; sleep 1; done
      first_run_watching
      echo "JP102_FIRST_RUN_GUARD_ARMED base=${base:-none} log=$WORK/first-run.log"
      exit 0
      ;;
    first-run-watch)
      test "$#" = 3
      trap '' HUP
      exec 8>>"$WORK/first-run.lock"
      flock -n 8
      echo "$$" > "$WORK/first-run.pid"
      echo "JP102_FIRST_RUN_WATCHING pid=$$"
      first_run_hold "$3" "$2"
      exit
      ;;
    apply|restore|restore-later) ;;
    *) exit 2 ;;
  esac
  # Share JP-99's operation lock. Never remove it.
  exec 9>>"$P/operation.lock"
  flock -n 9
  case $1 in
    apply)
      morning 071400 072200
      baseline
      idle
      read -r rev sample elapsed < "$WORK/smoke.ok"
      test "$rev" = "$REV" && [[ $sample == /tmp/jcv-jp102-smoke.* && $elapsed =~ ^[0-9]+$ ]]
      timeout -k 1s 12s /usr/bin/python3 -B "$Q/model.py" verify "$MODEL"
      mkdir -m 700 -- "$W"
      cp -p -- "${files[@]}" "$W/"
      calendar_next > "$W/calendar-next.old"
      away_from_ticks "$DAY 07:26:00" "$W/calendar-next.old"
      NEW=$(/usr/bin/python3 -B "$Q/model.py" render "$C" "$W/config.new")
      test "$NEW" != "$OLD"
      patch_pin "$E" "$W/pins.new" '' "$OLD" "$NEW"
      patch_pin "$D" "$W/dropin.new" Environment= "$OLD" "$NEW"
      seal_backup
      morning 071400 072200
      idle
      trap 'rc=$?; trap - EXIT; trap "" HUP INT TERM; recover "$DAY 07:26:00" "$W" || :; exit "$rc"' EXIT
      trap 'exit 130' HUP INT TERM
      timeout -k 2s 95s /bin/bash -c 'set -e; source "$1"; change_turbo' _ "$Q/switch.sh"
      morning 071400 072345
      (set -o noclobber; printf '%s\n' "$NEW" > "$WORK/applied.ok")
      trap - EXIT HUP INT TERM
      echo "JP102_APPLIED OLD=$OLD NEW=$NEW BACKUP=$W"
      ;;
    restore)
      morning 071400 072415
      recover "$DAY 07:26:00" "$W"
      ;;
    restore-later)
      # Requires separate approved window after timer is disabled and service idle.
      # Fresh calendar baseline, sealed original backup untouched.
      test "$#" = 3
      start=$(date -d "$2" +%s); end=$(date -d "$3" +%s); now=$(date +%s)
      (( start <= now && end - now >= 120 && end - start <= 720 ))
      check_turbo
      idle
      original=$W
      W=$(mktemp -d -- "$WORK/later.XXXXXXXX")
      cp -p -- "$original/${C##*/}" "$original/${E##*/}" "$original/${D##*/}" \
        "$original/config.new" "$original/pins.new" "$original/dropin.new" "$W/"
      calendar_next > "$W/calendar-next.old"
      away_from_ticks "$3" "$W/calendar-next.old"
      seal_backup
      (( $(left_until "$3" 0) >= 105 ))
      recover "$3" "$W"
      ;;
  esac
fi
