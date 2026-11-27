#!/usr/bin/env bash
# Linux fixture only: stub manager and verifier, no real services or network.
set -euo pipefail
root=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
pkg=$root/prod-requests/jcv-podcast-whisper-turbo
export HOME=$(mktemp -d)
trap 'rm -rf -- "$HOME"' EXIT
mkdir -p "$HOME/.local/share/"
cp -a -- "$root/docs/reviews/jp99" "$HOME/.local/share/jcv-podcast-after-v9"

# Re-applied after every `source switch.sh`, which redefines its functions.
cat > "$HOME/fixture.bash" <<'FIXTURE'
WORK=$HOME/work; W=$WORK/backup
OLD=$(cat "$HOME/old"); AFTER=$(cat "$HOME/after"); BEFORE=$AFTER; JP99_CONFIG=$OLD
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
    list-jobs) : ;;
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
FIXTURE
fixture() { source "$HOME/fixture.bash"; }

source "$pkg/switch.sh"
mkdir -p "$R" "$(dirname "$E")" "$(dirname "$D")" "$HOME/work/backup"
printf '%s\n' '{"mode":"production-vm","writerHost":"jcv-dev","recordingNotionWriter":"claude-app"}' > "$C"
W=$HOME/work/backup
mv -- "$C" "$W/pre-4.2.json"
/usr/bin/python3 -B "$P/config.py" formal "$W/pre-4.2.json" "$W/formal.json" >/dev/null
sed "s|/home/chenkuichen|$HOME|g" "$W/formal.json" > "$C"
hash "$C" > "$HOME/old"
printf '%s\n' fixture-recording-timer > "$F"
hash "$F" > "$HOME/after"
fixture
printf 'PODCAST_VM_CONFIG_SHA256=%s\nPODCAST_VM_MANIFEST_SHA256=%s\n' "$OLD" "$M" > "$E"
printf 'Environment=PODCAST_VM_CONFIG_SHA256=%s\nEnvironment=PODCAST_VM_MANIFEST_SHA256=%s\n' "$OLD" "$M" > "$D"
cp -p -- "${files[@]}" "$W/"
NEW=$(/usr/bin/python3 -B "$Q/model.py" render "$C" "$W/config.new")
patch_pin "$E" "$W/pins.new" '' "$OLD" "$NEW"
patch_pin "$D" "$W/dropin.new" Environment= "$OLD" "$NEW"
calendar_next > "$W/calendar-next.old"
away_from_ticks "$DAY 07:26:00" "$W/calendar-next.old"
seal_backup
echo active > "$HOME/timers"

change_turbo
check_pins "$NEW" "$AFTER"
TURBO=$NEW
printf '%s\n' "$NEW" > "$WORK/applied.ok"

# The same set -euo pipefail shell loads the package three times: entry,
# 07:26 readback and the 07:44 pre-enable check. JP-99 baseline stays apart.
baseline_sha=$JP102_BASELINE
for load in 2 3; do
  source "$pkg/switch.sh"
  test "$JP102_BASELINE" = "$baseline_sha" && test -z "$TURBO_NEW"
  test "$NEW" = "$baseline_sha"  # after-v9.sh reset NEW to JP-99's 4.2 config.
  fixture
  check_turbo
  test "$TURBO_NEW" = "$TURBO" && test "$JP99_CONFIG" = "$OLD" && test "$TURBO_NEW" != "$JP99_CONFIG"
done
echo JP102_FIXTURE_SAME_SHELL_THREE_LOADS_OK

# A load whose JP-99 baseline differs from an earlier load in the same shell is mixed.
if (JP102_BASELINE=0000; source "$pkg/switch.sh") 2>/dev/null; then
  echo 'mixed JP-99 baseline accepted' >&2; exit 1
fi
# Old or mixed JP-99 helpers, and an edited package, fail before anything is sourced.
for victim in after-v9.sh verify-effective.py dry-postrecord.py; do
  cp -p -- "$JP99/$victim" "$HOME/keep"
  printf '\n' >> "$JP99/$victim"
  if (source "$pkg/switch.sh") 2>/dev/null; then echo "changed $victim accepted" >&2; exit 1; fi
  mv -- "$HOME/keep" "$JP99/$victim"
done
git -C "$root" show 768c0064:docs/reviews/jp99/after-v9.sh > "$HOME/old-after-v9.sh"
cp -p -- "$JP99/after-v9.sh" "$HOME/keep"
cp -- "$HOME/old-after-v9.sh" "$JP99/after-v9.sh"
if (source "$pkg/switch.sh") 2>/dev/null; then echo 'old JP-99 after-v9.sh accepted' >&2; exit 1; fi
mv -- "$HOME/keep" "$JP99/after-v9.sh"
cp -a -- "$pkg" "$HOME/pkg-copy"
printf '\n' >> "$HOME/pkg-copy/RUNBOOK.md"
if (source "$HOME/pkg-copy/switch.sh") 2>/dev/null; then echo 'edited package accepted' >&2; exit 1; fi
source "$pkg/switch.sh"; fixture
echo JP102_FIXTURE_OLD_OR_MIXED_JP99_REJECTED

NEW=$TURBO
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

# Failure after the stop but before any publish: all three files still equal
# the backup, so JP-99 restore resumes the six timers without a second stop.
cp -p -- "$C" "$HOME/c.before"
set +e
(set -e; drain() { return 1; }; change_turbo) 2>/dev/null
rc=$?
set -e
test "$rc" = 1 && test -z "$(active)"
cmp -s "$C" "$HOME/c.before" && check_pins "$OLD" "$AFTER"
restore_jp99_config 2> "$HOME/restore.err"
grep -Fxq JP99_RESTORE_PATH=resume_untouched "$HOME/restore.err"
check_pins "$OLD" "$AFTER" && active_is_expected
echo JP102_FIXTURE_UNTOUCHED_RESUMES_WITHOUT_SECOND_STOP

printf '\n' >> "$D"
if restore_jp99_config; then echo 'unexpected drift accepted' >&2; exit 1; fi
active_is_expected
echo JP102_FIXTURE_DRIFT_REJECTED

# CER runs from the 4.3 working directory with absolute package and sample paths.
mkdir -p "$R/podcast" "$WORK/cer" "$HOME/py/opencc"
printf 'class OpenCC:\n    def __init__(self, _): pass\n    def convert(self, text): return text\n' \
  > "$HOME/py/opencc/__init__.py"
ref=$(printf '台積電%.0s' {1..80})
for n in 1 2 3; do
  printf '%s\n' "$ref" > "$WORK/cer/ref-$n.txt"
  printf '%s\n' "${ref/台積電/台積店}" > "$WORK/cer/turbo-$n.txt"
done
out=$(cd "$R/podcast" && PYTHONPATH=$HOME/py /usr/bin/python3 -B "$Q/cer.py" \
  "$WORK/cer/ref-1.txt" "$WORK/cer/turbo-1.txt" "$WORK/cer/ref-2.txt" \
  "$WORK/cer/turbo-2.txt" "$WORK/cer/ref-3.txt" "$WORK/cer/turbo-3.txt")
grep -q '"reference_chars": 720' <<< "$out" && grep -q '"cer_pass": true' <<< "$out"
echo JP102_FIXTURE_CER_ABSOLUTE_PATHS_OK

# 4.3 first-run guard: the timer is stopped once the first run is seen; the
# service is never stopped; no later timer run can start before the CER gate.
S_=$HOME/pr
cat >> "$HOME/fixture.bash" <<'FIXTURE'
ctl() {
  local s=$HOME/pr
  echo "$*" >> "$s/calls"
  case $1 in
    disable) echo disabled > "$s/unitfile"; echo inactive > "$s/tactive"; echo n/a > "$s/next" ;;
    list-jobs) cat "$s/jobs" ;;
    show)
      case "$2:${*: -2:1}" in
        *.service:InvocationID) cat "$s/inv" ;;
        *.service:ActiveState) cat "$s/state" ;;
        *.timer:UnitFileState) cat "$s/unitfile" ;;
        *.timer:ActiveState) cat "$s/tactive" ;;
        *.timer:NextElapseUSecRealtime) cat "$s/next" ;;
        *) return 2 ;;
      esac ;;
    *) return 2 ;;
  esac
}
FIXTURE
fixture
guard_reset() {
  rm -rf -- "$S_"; mkdir -p "$S_"
  echo old-invocation > "$S_/inv"; echo inactive > "$S_/state"
  echo enabled > "$S_/unitfile"; echo active > "$S_/tactive"
  echo 'Sat 2026-11-28 07:50:00 CST' > "$S_/next"; : > "$S_/jobs"; : > "$S_/calls"
}
later() { (sleep "$1"; shift; "$@") & }
no_service_stop() { ! grep -Eq "^(stop|kill|restart).*$J\\.service" "$S_/calls"; }

guard_reset  # Fast run: started and exited between polls.
later 1 sh -c 'echo fast-invocation > "$0/inv"' "$S_"
out=$(first_run_hold $(( $(date +%s) + 20 )) old-invocation)
grep -q 'JP102_FIRST_RUN_HELD invocation=fast-invocation' <<< "$out" && postrecord_held && no_service_stop
echo JP102_FIXTURE_FIRST_RUN_FAST_EXIT_HELD

guard_reset  # Long run: still active after the timer is held.
later 1 sh -c 'echo long-invocation > "$0/inv"; echo active > "$0/state";
  echo "7 jcv-podcast-postrecord.service start running" > "$0/jobs"' "$S_"
out=$(first_run_hold $(( $(date +%s) + 20 )) old-invocation)
grep -q 'invocation=long-invocation' <<< "$out" && postrecord_held && no_service_stop
test "$(cat "$S_/state")" = active
echo JP102_FIXTURE_FIRST_RUN_LONG_RUN_HELD

guard_reset  # Empty run: no start by the deadline still holds the timer.
out=$(first_run_hold $(( $(date +%s) + 2 )) old-invocation)
grep -q 'JP102_FIRST_RUN_HELD invocation=none' <<< "$out" && postrecord_held
echo JP102_FIXTURE_FIRST_RUN_NOT_STARTED_HELD

guard_reset  # A second start job or a queued timer job is not a held state.
printf '%s\n' '7 jcv-podcast-postrecord.service start running' \
  '8 jcv-podcast-postrecord.service start waiting' > "$S_/jobs"
if first_run_hold $(( $(date +%s) + 1 )) old-invocation 2>/dev/null; then
  echo 'second start job accepted' >&2; exit 1
fi
printf '%s\n' '9 jcv-podcast-postrecord.timer start waiting' > "$S_/jobs"
if postrecord_held; then echo 'queued timer job accepted' >&2; exit 1; fi
echo JP102_FIXTURE_SECOND_START_REJECTED

guard_reset  # Terminal loss: the detached guard survives SIGHUP to its launcher.
log=$HOME/first-run.log
(
  setsid -f /bin/bash -c 'source "$1"; source "$HOME/fixture.bash"; trap "" HUP;
    echo "JP102_FIRST_RUN_WATCHING pid=$$"; first_run_hold "$2" old-invocation' \
    _ "$pkg/switch.sh" $(( $(date +%s) + 20 )) >> "$log" 2>&1 < /dev/null
  sleep 30
) &
launcher=$!
sleep 1
kill -HUP "$launcher"; kill "$launcher" 2>/dev/null || :
wait "$launcher" 2>/dev/null || :
later 1 sh -c 'echo after-disconnect > "$0/inv"' "$S_"
for _ in $(seq 1 15); do grep -q JP102_FIRST_RUN_HELD "$log" && break; sleep 1; done
grep -q 'JP102_FIRST_RUN_HELD invocation=after-disconnect' "$log" && postrecord_held && no_service_stop
echo JP102_FIXTURE_FIRST_RUN_SURVIVES_TERMINAL_LOSS
wait
