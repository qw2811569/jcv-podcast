#!/usr/bin/env bash
# Linux fixture only: stub manager and verifier, no real services or network.
set -euo pipefail
root=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
export HOME=$(mktemp -d)
trap 'rm -rf -- "$HOME"' EXIT
mkdir -p "$HOME/.local/share/"
cp -a -- "$root/docs/reviews/jp99" "$HOME/.local/share/jcv-podcast-after-v9"
source "$root/prod-requests/jcv-podcast-whisper-turbo/switch.sh"
WORK=$HOME/work; W=$WORK/backup
mkdir -p "$R" "$(dirname "$E")" "$(dirname "$D")" "$W"
printf '%s\n' '{"mode":"production-vm","writerHost":"jcv-dev","recordingNotionWriter":"claude-app"}' > "$C"
mv -- "$C" "$W/pre-4.2.json"
/usr/bin/python3 -B "$P/config.py" formal "$W/pre-4.2.json" "$W/formal.json" >/dev/null
sed "s|/home/chenkuichen|$HOME|g" "$W/formal.json" > "$C"
OLD=$(hash "$C")
printf '%s\n' fixture-recording-timer > "$F"
AFTER=$(hash "$F")
BEFORE=$AFTER
printf 'PODCAST_VM_CONFIG_SHA256=%s\nPODCAST_VM_MANIFEST_SHA256=%s\n' "$OLD" "$M" > "$E"
printf 'Environment=PODCAST_VM_CONFIG_SHA256=%s\nEnvironment=PODCAST_VM_MANIFEST_SHA256=%s\n' "$OLD" "$M" > "$D"
cp -p -- "${files[@]}" "$W/"
NEW=$(/usr/bin/python3 -B "$Q/model.py" render "$C" "$W/config.new")
patch_pin "$E" "$W/pins.new" '' "$OLD" "$NEW"
patch_pin "$D" "$W/dropin.new" Environment= "$OLD" "$NEW"
identity() { :; }
postrecord_off() { :; }
postrecord_units() { :; }
idle() { :; }
gate() { active_is_expected; }
ctl() {
  case $1 in
    stop) echo inactive > "$HOME/timers" ;;
    start) echo active > "$HOME/timers" ;;
    daemon-reload) : ;;
    show)
      case ${*: -2:1} in
        NeedDaemonReload) printf 'no\n%.0s' {1..6} ;;
        NextElapseUSecMonotonic) echo 20s ;;
        *) echo 'Wed 2026-12-02 18:52:00 CST' ;;
      esac ;;
    list-timers) : ;;
    *) return 2 ;;
  esac
}
active() { if [[ $(cat "$HOME/timers") == active ]]; then expected; fi; }
verify_pins() {
  check_pins "$1" "$AFTER" || return 1
  [[ ${INJECT:-} != verify || $1 == "$OLD" ]]
}
calendar_next > "$W/calendar-next.old"
away_from_ticks "$DAY 07:26:00" "$W/calendar-next.old"
seal_backup
echo active > "$HOME/timers"

change_turbo
check_pins "$NEW" "$AFTER"
echo inactive > "$HOME/timers"
restore_jp99_config
check_pins "$OLD" "$AFTER"
active_is_expected
echo JP102_FIXTURE_SWITCH_AND_RESTORE_OK

set +e
(set -e; INJECT=verify; change_turbo)
rc=$?
set -e
test "$rc" = 1
check_pins "$NEW" "$AFTER"
test -z "$(active)"
restore_jp99_config
active_is_expected
echo JP102_FIXTURE_FAILED_VERIFY_CAN_RESTORE_OK

printf '\n' >> "$D"
if restore_jp99_config; then echo 'unexpected drift accepted' >&2; exit 1; fi
active_is_expected
echo JP102_FIXTURE_DRIFT_REJECTED
