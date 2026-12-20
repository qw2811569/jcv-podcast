#!/bin/bash
# Called by the host wrapper after its maintenance check and pin setup.
set -eu
[[ $# == 2 && $1 == /* ]] || exit 64
node=$1
lane=$2
tools=$(cd "$(dirname "$0")" && pwd -P)

# Keep the producer's original desktop and secondary notification settings.
health_check() (
  umask 077
  export TZ=Asia/Taipei PODCAST_NOTIFY_ISOLATE_SECONDARY=1 PODCAST_DISABLE_DESKTOP_ALERT=1
  exec /usr/bin/perl -e 'alarm shift @ARGV; exec @ARGV or exit 127' \
    "$1" "$node" "$tools/lane-health-watch.mjs" "${@:2}"
)

case "$lane" in
  lane-health) health_check 60; exit $? ;;
  postclose|release|mainline-deadline|biaotai-preview|recording-preflight) ;;
  *) exit 64 ;;
esac

# launchd supplies neither the systemd invocation ID nor the service result.
# Hook failures are logged but never replace the producer's exit status.
invocation="mac-$$-$RANDOM-$RANDOM-$RANDOM-$RANDOM"
INVOCATION_ID=$invocation health_check 30 --begin "$lane" || echo "lane-health begin failed: $lane" >&2
rc=0
"$node" "$tools/run-temporary-vm-lane.mjs" --mode production-vm "$lane" || rc=$?
result=success
if (( rc != 0 )); then result=exit-code; fi
INVOCATION_ID=$invocation SERVICE_RESULT=$result EXIT_CODE=exited EXIT_STATUS=$rc \
  health_check 30 --lane "$lane" || echo "lane-health end failed: $lane" >&2
exit "$rc"
