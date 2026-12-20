#!/bin/bash
# Called by the host wrapper after its maintenance check and pin setup.
set -eu
umask 077
[[ $# == 2 && $1 == /* ]] || exit 64
node=$1
lane=$2
tools=$(cd "$(dirname "$0")" && pwd -P)
watch="$tools/lane-health-watch.mjs"
export TZ=Asia/Taipei PODCAST_NOTIFY_ISOLATE_SECONDARY=1 PODCAST_DISABLE_DESKTOP_ALERT=1

case "$lane" in
  lane-health) exec "$node" "$watch" ;;
  postclose|release|mainline-deadline|biaotai-preview|recording-preflight) ;;
  *) exit 64 ;;
esac

# launchd supplies neither the systemd invocation ID nor the service result.
# Hook failures are logged but never replace the producer's exit status.
export INVOCATION_ID="mac-$$-$RANDOM-$RANDOM-$RANDOM-$RANDOM"
"$node" "$watch" --begin "$lane" || echo "lane-health begin failed: $lane" >&2
rc=0
"$node" "$tools/run-temporary-vm-lane.mjs" --mode production-vm "$lane" || rc=$?
result=success
if (( rc != 0 )); then result=exit-code; fi
SERVICE_RESULT=$result EXIT_CODE=exited EXIT_STATUS=$rc \
  "$node" "$watch" --lane "$lane" || echo "lane-health end failed: $lane" >&2
exit "$rc"
