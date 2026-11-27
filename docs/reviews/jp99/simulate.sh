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
(cd "$W" && sha256sum -- .podcast-local.json "${E##*/}" "${D##*/}" "$T" > backup.sha256)
NEW=$(/usr/bin/python3 -B "$P/config.py" formal "$C" "$W/config.new")
test "$OLD" != "$NEW"
patch_pin "$E" "$W/pins.new" '' "$OLD" "$NEW"
patch_pin "$D" "$W/dropin.new" Environment= "$OLD" "$NEW"
ctl() {
  case $1 in
    stop) echo inactive > "$HOME/active" ;;
    start) echo active > "$HOME/active" ;;
    daemon-reload) test "${INJECT:-no}" != yes || test "$(hash "$C")" = "$OLD" ;;
    show) echo 'Wed 2026-12-02 18:52:00 CST' ;;
    list-timers) : ;;
    *) return 2 ;;
  esac
}
drain() { test "$(cat "$HOME/active")" = inactive; }
active_is_expected() { test "$(cat "$HOME/active")" = active; }
time_before() { :; }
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
restore
check_pins "$OLD" "$BEFORE"
echo JP99_FIXTURE_FORWARD_AND_MANUAL_RESTORE_OK
