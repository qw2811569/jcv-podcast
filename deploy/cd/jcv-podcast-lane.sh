#!/bin/bash
set -uo pipefail

LANE="${1:-}"
if [ -z "$LANE" ]; then
  printf 'CD_LANE_REQUIRED\n' >&2
  exit 2
fi

# BEGIN QOP28 MAINTENANCE GUARD
if [ -e "$HOME/.config/jcv-podcast/.qop28-maintenance" ] ||
   [ -L "$HOME/.config/jcv-podcast/.qop28-maintenance" ]; then
  printf 'QOP28_MAINTENANCE_PAUSED lane=%s\n' "$LANE" >&2
  exit 75
fi
# END QOP28 MAINTENANCE GUARD
# mac-mini local runner for jcv-podcast lanes via releases/<sha> + current symlink (CD-4).

RUNTIME_ROOT="${PODCAST_RUNTIME_ROOT:-/Volumes/JCV-Projects/runtime/jcv-podcast}"
if [ -L "$RUNTIME_ROOT/current" ]; then
  REAL_CURRENT="$(cd -P "$RUNTIME_ROOT/current" 2>/dev/null && pwd)"
else
  REAL_CURRENT="$RUNTIME_ROOT"
fi

if [ -z "$REAL_CURRENT" ] || [ ! -d "$REAL_CURRENT/podcast" ]; then
  printf 'CD_RUNTIME_CURRENT_INVALID root=%s\n' "$RUNTIME_ROOT" >&2
  exit 2
fi

# Load optional host env vars first, then atomically override pins from the resolved release.
if [ -f "$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env"
  set +a
fi
if [ -f "$REAL_CURRENT/.cd-release-pin.env" ] && [ ! -L "$REAL_CURRENT/.cd-release-pin.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$REAL_CURRENT/.cd-release-pin.env"
  set +a
fi

export TZ=Asia/Taipei PODCAST_DISABLE_DESKTOP_ALERT=1 PYTHONDONTWRITEBYTECODE=1
export PATH="$HOME/.nvm/versions/node/v24.13.1/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
PYTHON_BIN="${PODCAST_PYTHON_BIN:-/opt/homebrew/bin/python3}"
if [ ! -x "$PYTHON_BIN" ]; then
  PYTHON_BIN="/usr/bin/python3"
fi

cd "$REAL_CURRENT/podcast" || exit 2
echo "=== $(date '+%F %T') start $LANE (release=$(basename "$REAL_CURRENT"))"
if [ "$LANE" = drive-receive ]; then
  "$PYTHON_BIN" tools/run-drive-receive-tick.py --runtime-contract "$REAL_CURRENT/deploy/drive-candidate-runtime.production.json"
else
  node tools/run-temporary-vm-lane.mjs --mode production-vm "$LANE"
fi
rc=$?

if [ -L "$RUNTIME_ROOT/current" ] && [ -f "$REAL_CURRENT/deploy/cd/release.py" ] && { [ "$LANE" = postclose ] || [ "$LANE" = release ]; }; then
  /usr/bin/python3 -I -B "$REAL_CURRENT/deploy/cd/release.py" sync-mutable --release-dir "$REAL_CURRENT" --shared-root "$RUNTIME_ROOT" >/dev/null || \
    printf 'CD_SYNC_MUTABLE_FAILED lane=%s release=%s\n' "$LANE" "$REAL_CURRENT" >&2
fi

echo "=== $(date '+%F %T') end $LANE rc=$rc"
exit $rc
