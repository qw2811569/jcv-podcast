#!/usr/bin/env bash
# Linux fixture only; no live systemd, provider, model or production paths.
set -euo pipefail
export HOME=$(mktemp -d)
source "$(dirname -- "$0")/after-v9.sh"
mkdir -p "$R" "$(dirname "$E")" "$(dirname "$D")" "$(dirname "$S")"
W=$HOME/backup
mkdir "$W"
printf '%s\n' '{"mode":"production-vm","writerHost":"jcv-dev","recordingNotionWriter":"claude-app","fixture":true}' > "$C"
printf '%s\n' old-timer > "$F"
printf '%s\n' new-timer > "$S"
OLD=$(hash "$C"); BEFORE=$(hash "$F"); AFTER=$(hash "$S")
printf 'PODCAST_VM_CONFIG_SHA256=%s\nPODCAST_VM_MANIFEST_SHA256=%s\n' "$OLD" "$M" > "$E"
printf 'Environment=PODCAST_VM_CONFIG_SHA256=%s\nEnvironment=PODCAST_VM_MANIFEST_SHA256=%s\n' "$OLD" "$M" > "$D"
cp -p -- "${files[@]}" "$W/"
NEW=$(/usr/bin/python3 -B "$P/config.py" formal "$C" "$W/config.new")
test "$OLD" != "$NEW"
patch_pin "$E" "$W/pins.new" '' "$OLD" "$NEW"
patch_pin "$D" "$W/dropin.new" Environment= "$OLD" "$NEW"
if [[ ${1:-} == time ]]; then
  # Fake clock against the real time_before/rollback_budget (GNU date).
  date() { if [[ ${1:-} == -d ]]; then command date "$@"; else command date -d "$FAKE_NOW" "$@"; fi; }
  at() { FAKE_NOW="2026-11-28 $1"; }
  ok() { at "$1"; time_before "$2" || { echo "time_before $2 rejected at $1" >&2; exit 1; }; }
  no() { FAKE_NOW="$1"; if time_before "$2"; then echo "time_before $2 accepted at $1" >&2; exit 1; fi; }
  for gate in 064800 065000 065025 065125 065200 065400 065600; do
    t="${gate:0:2}:${gate:2:2}:${gate:4:2}"
    ok "$(command date -d "2026-11-28 $t 1 second ago" +%T)" "$gate"
    no "2026-11-28 $t" "$gate"
    no "2026-11-27 $(command date -d "2026-11-28 $t 1 second ago" +%T)" "$gate" # Friday rejected
  done
  at 06:50:00; test "$(rollback_budget)" = 100
  at 06:54:00; test "$(rollback_budget)" = 100
  at 06:55:00; test "$(rollback_budget)" = 57
  at 06:55:56; test "$(rollback_budget)" = 1
  at 06:55:57; if rollback_budget; then exit 1; fi
  FAKE_NOW="2026-11-27 22:20:00"; if rollback_budget; then exit 1; fi
  echo JP99_FIXTURE_SATURDAY_CLOCK_OK
  exit 0
fi
ctl() {
  case $1 in
    stop) echo "$*" >> "$HOME/stop.log"; echo inactive > "$HOME/active" ;;
    start) echo "$*" >> "$HOME/start.log"; [[ ${MISSING:-no} == yes ]] || echo active > "$HOME/active" ;;
    list-jobs) if [[ ${PENDING_JOB:-no} == yes ]]; then echo '91 jcv-podcast-release.timer stop running'; fi ;;
    daemon-reload) test "${INJECT:-no}" != yes || test "$(hash "$C")" = "$OLD" ;;
    show)
      case ${*: -2:1} in
        NeedDaemonReload) echo "${RELOAD:-no}"; printf 'no\n%.0s' {1..5} ;;
        NextElapseUSecMonotonic) echo "${MONO:-20s}" ;;
        *) if [[ ${ENTRY:-no} == yes ]]; then
             case $2 in
               *biaotai*) echo 'Fri 2026-12-04 16:10:00 CST' ;;
               *drive-receive*) echo 'Wed 2026-12-02 13:35:00 CST' ;;
               *mainline*) echo 'Sat 2026-12-05 00:05:00 CST' ;;
               *postclose*) echo 'Tue 2026-12-01 18:30:00 CST' ;;
               *) echo 'Tue 2026-12-01 20:00:00 CST' ;;
             esac
           elif [[ ${WRONG_NEXT:-no} == yes ]] || [[ $(hash "$F") == "$AFTER" ]]; then
             echo 'Wed 2026-12-02 18:52:00 CST'
           else
             echo 'Tue 2026-12-01 20:00:00 CST'
           fi ;;
      esac ;;
    list-timers) : ;;
    *) return 2 ;;
  esac
}
drain() { [[ ${RACE:-no} != yes ]] && test "$(cat "$HOME/active")" = inactive; }
eval "real_$(declare -f publish)"
publish() { echo "$2" >> "$HOME/publish.log"; real_publish "$@"; }
reset_case() {
  local f
  for f in "${files[@]}"; do cp -p -- "$W/${f##*/}" "$f"; done
  echo active > "$HOME/active"
  : > "$HOME/stop.log"; : > "$HOME/start.log"; : > "$HOME/publish.log"
}
count() { wc -l < "$HOME/$1.log" | tr -d ' '; }
active_is_expected() { test "$(cat "$HOME/active")" = active; }
active() { if active_is_expected; then expected; fi; }
time_before() { :; }
identity() { :; }
postrecord_off() { :; }
verify_effective() { :; }
rollback_budget() { echo 1; }
bounded_restore() { if [[ ${HANG:-no} == yes ]]; then timeout -k 1s "${1}s" sleep 30; else restore; fi; }
calendar_next > "$W/calendar-next.old"
(cd "$W" && sha256sum -- .podcast-local.json "${E##*/}" "${D##*/}" "$T" \
  calendar-next.old config.new pins.new dropin.new > backup.sha256)
export TZ=Asia/Taipei
if [[ ${1:-} == fail ]]; then
  set +e
  (set -e; INJECT=yes; change)
  rc=$?
  set -e
  test "$rc" = 1
  check_pins "$OLD" "$BEFORE"
  active_is_expected
  for f in "${files[@]}"; do cmp -s "$W/${f##*/}" "$f"; done
  echo JP99_FIXTURE_EXIT_TRAP_OK
  exit 0
fi
change
check_pins "$NEW" "$AFTER"
echo inactive > "$HOME/active" # Missing active timer must not block recovery.
rollback
check_pins "$OLD" "$BEFORE"
echo JP99_FIXTURE_FORWARD_AND_MANUAL_RESTORE_OK
for broken in WRONG_NEXT RELOAD HANG; do
  if result=$(export "$broken=yes"; rollback 2>&1); then
    echo "Unexpected rollback success for $broken" >&2; exit 1
  fi
  [[ $result == *JP99_ROLLBACK_FAILED* && $result != *JP99_ROLLED_BACK* ]]
  printf 'JP99_FIXTURE_REJECTED %s\n' "$broken"
done

# R2 major: release starts between the last idle and the stop, so both drains time out.
reset_case
set +e
out=$( (set -e; RACE=yes; change) 2>&1 ); rc=$?
set -e
test "$rc" = 1
[[ $out == *JP99_RESTORE_PATH=resume_untouched* ]]
[[ $out == *JP99_ROLLED_BACK* ]]
[[ $out != *JP99_ROLLBACK_FAILED* ]]
test "$(count stop)" = 1
test "$(count publish)" = 0
test "$(count start)" = 1
check_pins "$OLD" "$BEFORE"
active_is_expected
for f in "${files[@]}"; do cmp -s "$W/${f##*/}" "$f"; done
echo JP99_FIXTURE_RACE_RESUMED_UNTOUCHED stop=1 publish=0 start=1
# Stopped timers, files untouched, manual restore: resumes without a second stop.
reset_case; echo inactive > "$HOME/active"
out=$(RACE=yes rollback 2>&1)
[[ $out == *resume_untouched* ]]
[[ $out == *JP99_ROLLED_BACK* ]]
test "$(count stop)" = 0
test "$(count start)" = 1
echo JP99_FIXTURE_MANUAL_RESUME_OK
# Untouched path must still refuse to claim success when anything is off.
for broken in PENDING_JOB MISSING WRONG_NEXT RELOAD; do
  reset_case; echo inactive > "$HOME/active"
  if out=$(export "$broken=yes"; rollback 2>&1); then echo "Unexpected success $broken" >&2; exit 1; fi
  [[ $out == *JP99_ROLLBACK_FAILED* ]]
  [[ $out != *JP99_ROLLED_BACK* ]]
  test "$(count publish)" = 0
  test "$(count stop)" = 0
  if [[ $broken == PENDING_JOB ]]; then test "$(count start)" = 0; fi
  printf 'JP99_FIXTURE_UNTOUCHED_REJECTED %s\n' "$broken"
done
# Partial swap keeps the stop/drain/revert path.
reset_case; echo inactive > "$HOME/active"; cp -p -- "$W/pins.new" "$E"
out=$(rollback 2>&1)
[[ $out == *revert_files* ]]
[[ $out == *JP99_ROLLED_BACK* ]]
test "$(count stop)" = 1
test "$(count publish)" = 1
check_pins "$OLD" "$BEFORE"
echo JP99_FIXTURE_PARTIAL_REVERTED
# Partial swap whose drain never finishes stays failed and publishes nothing.
reset_case; cp -p -- "$W/pins.new" "$E"
if out=$(RACE=yes rollback 2>&1); then exit 1; fi
[[ $out == *JP99_ROLLBACK_FAILED* ]]
test "$(count publish)" = 0
cmp -s "$W/pins.new" "$E"
echo JP99_FIXTURE_PARTIAL_DRAIN_TIMEOUT_REJECTED
# Unknown bytes or a broken backup: stop before touching timers.
reset_case; printf 'unknown\n' >> "$D"
if out=$(rollback 2>&1); then exit 1; fi
test "$(count stop)" = 0
test "$(count start)" = 0
test "$(count publish)" = 0
reset_case; cp -p "$W/calendar-next.old" "$HOME/cal.keep"; echo x >> "$W/calendar-next.old"
if out=$(rollback 2>&1); then exit 1; fi
test "$(count start)" = 0
cp -p "$HOME/cal.keep" "$W/calendar-next.old"
echo JP99_FIXTURE_UNKNOWN_OR_BAD_BACKUP_REJECTED
# Entry NEXT and release headroom gates.
if entry_next; then echo 'entry NEXT should mismatch in default fixture' >&2; exit 1; fi
ENTRY=yes entry_next
far=$(/usr/bin/python3 -c 'import time; print(f"{int(time.monotonic()) + 240}s")')
near=$(/usr/bin/python3 -c 'import time; print(f"{int(time.monotonic()) + 30}s")')
MONO=$far release_headroom 60
if MONO=$near release_headroom 60 2>/dev/null; then exit 1; fi
if MONO='soon' release_headroom 60 2>/dev/null; then exit 1; fi
echo JP99_FIXTURE_ENTRY_GATES_OK
