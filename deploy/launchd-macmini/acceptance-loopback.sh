#!/bin/bash
# JP-109 macOS acceptance (synthetic, no outbound). Loads the scheduler under a throwaway GUI-domain
# test label with fixture lanes, waits for one real release slot, reads launchd back, then boots it
# out. Never touches the formal label, formal data, secrets, Drive, Notion or notifications.
# Usage: deploy/launchd-macmini/acceptance-loopback.sh <evidence-dir>
set -euo pipefail
umask 077
[ "$(uname -s)" = Darwin ] || { echo 'ACCEPTANCE_REQUIRES_DARWIN' >&2; exit 2; }
evidence=${1:?evidence dir}
mkdir -p "$evidence"
evidence=$(cd "$evidence" && pwd -P)
repo=$(cd "$(dirname "$0")/../.." && pwd -P)
node=${NODE_BIN:-$(command -v node)}
label=com.jcv.podcast.jp109-acceptance
domain=gui/$(id -u)
base=$HOME/.cache/jp109-acc/$(date +%Y%m%d%H%M%S)
top="$base/Application Support/jcv-podcast"
mkdir -p "$top/runtime/podcast/tools" "$top/state/scheduler" "$top/logs" "$top/tmp"
# The formal label lives in the system domain; refuse to run next to it in either domain.
for d in system "$domain"; do
  launchctl print "$d/com.jcv.podcast.lane-scheduler" >/dev/null 2>&1 && { echo "FORMAL_LABEL_PRESENT_ABORT $d" >&2; exit 3; }
done
[ -e /Library/LaunchDaemons/com.jcv.podcast.lane-scheduler.plist ] && { echo 'FORMAL_PLIST_INSTALLED_ABORT' >&2; exit 3; }

cat > "$top/runtime/podcast/tools/fixture-lane.mjs" <<'JS'
import fs from 'node:fs'
const out = process.env.JP109_FIXTURE_OUT
const record = { lane: process.env.PODCAST_SCHEDULER_LANE, slot: process.env.PODCAST_SCHEDULER_SLOT, tz: process.env.TZ, cwd: process.cwd(), pid: process.pid, uid: process.getuid(), umask: process.umask().toString(8), started: new Date().toISOString() }
fs.appendFileSync(out, JSON.stringify(record) + '\n')
setTimeout(() => process.exit(0), 3000)
JS
"$node" -e '
const fs = require("fs"); const [src, dst] = process.argv.slice(1);
const doc = JSON.parse(fs.readFileSync(src, "utf8"));
for (const lane of Object.keys(doc.lanes)) doc.lanes[lane].command = ["{node}", "{root}/podcast/tools/fixture-lane.mjs"];
fs.writeFileSync(dst, JSON.stringify(doc, null, 2));' "$repo/deploy/launchd-macmini/lanes.json" "$top/runtime/lanes.acceptance.json"
cat > "$top/scheduler.json" <<JSON
{ "schema": "jcv-podcast-macmini-scheduler/v1", "profile": "acceptance",
  "lanesFile": "$top/runtime/lanes.acceptance.json", "executionRoot": "$top/runtime",
  "stateRoot": "$top/state/scheduler", "logRoot": "$top/logs", "enableFlag": "$top/state/scheduler/ENABLED",
  "tmpDir": "$top/tmp", "nodeBinary": "$node", "pythonBinary": "/usr/bin/python3",
  "enabledLanes": ["release", "postclose", "recording-preflight", "drive-receive", "biaotai-preview", "mainline-deadline"],
  "extraEnv": { "JP109_FIXTURE_OUT": "$top/fixture-runs.jsonl" } }
JSON
touch "$top/state/scheduler/ENABLED"
"$node" "$repo/podcast/tools/macmini-lane-scheduler.mjs" --config "$top/scheduler.json" --check | tee "$evidence/check.json"

plist="$base/$label.plist"
sed -e "s#<string>com.jcv.podcast.lane-scheduler</string>#<string>$label</string>#" \
    -e '/<key>Disabled<\/key>/{N;d;}' \
    -e '/<key>UserName<\/key>/{N;d;}' \
    -e "s#/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node#$node#" \
    -e "s#/Users/chenkuichen/Library/Application Support/jcv-podcast/runtime/podcast/tools/macmini-lane-scheduler.mjs#$repo/podcast/tools/macmini-lane-scheduler.mjs#" \
    -e "s#/Users/chenkuichen/Library/Application Support/jcv-podcast/config/scheduler.json#$top/scheduler.json#" \
    -e "s#/Users/chenkuichen/Library/Application Support/jcv-podcast/runtime/podcast#$top/runtime/podcast#" \
    -e "s#/Users/chenkuichen/Library/Application Support/jcv-podcast/logs#$top/logs#g" \
    "$repo/deploy/launchd-macmini/com.jcv.podcast.lane-scheduler.plist" > "$plist"
plutil -lint "$repo/deploy/launchd-macmini/com.jcv.podcast.lane-scheduler.plist" "$plist" | tee "$evidence/plutil.txt"
cleanup() { launchctl bootout "$domain/$label" >/dev/null 2>&1 || true; }
trap cleanup EXIT
launchctl bootstrap "$domain" "$plist"
sleep 2
launchctl print "$domain/$label" > "$evidence/launchctl-print.txt"
pid=$(awk '/^\tpid = /{print $3}' "$evidence/launchctl-print.txt")
echo "scheduler pid=$pid" | tee "$evidence/summary.txt"
# Wait for the next real Taipei five-minute release slot plus the 3 s fixture.
deadline=$(( $(date +%s) + 330 ))
completed() {
  "$node" -e 'const fs=require("fs");const p=process.argv[1];const ok=fs.existsSync(p)&&fs.readdirSync(p).some(d=>fs.readdirSync(p+"/"+d).filter(f=>f.endsWith(".result.json")).some(f=>{const r=JSON.parse(fs.readFileSync(p+"/"+d+"/"+f));return r.status==="COMPLETED"&&r.exit_code===0&&r.group_exited===true}));process.exit(ok?0:1)' "$top/state/scheduler/slots/release"
}
until completed || [ "$(date +%s)" -gt "$deadline" ]; do sleep 5; done
completed && echo 'release slot COMPLETED exit 0, group exited' | tee -a "$evidence/summary.txt" || { echo 'RELEASE_SLOT_NOT_COMPLETED' | tee -a "$evidence/summary.txt"; exit 5; }
net=$({ /usr/sbin/lsof -nP -a -p "$pid" -i 2>/dev/null || true; } | tail -n +2 | wc -l | tr -d ' ')
echo "scheduler network sockets=$net" | tee -a "$evidence/summary.txt"
launchctl bootout "$domain/$label"
sleep 2
if launchctl print "$domain/$label" >/dev/null 2>&1; then echo 'BOOTOUT_FAILED' | tee -a "$evidence/summary.txt"; exit 4; fi
echo "after bootout: label absent; scheduler alive=$(kill -0 "$pid" 2>/dev/null && echo yes || echo no)" | tee -a "$evidence/summary.txt"
cp "$top/fixture-runs.jsonl" "$evidence/" 2>/dev/null || echo 'no fixture runs' >> "$evidence/summary.txt"
cp "$top/logs/scheduler.log" "$evidence/"
find "$top/state/scheduler/slots" -type f | sed "s#$top#<root>#" | sort > "$evidence/slot-files.txt"
for f in "$top"/state/scheduler/slots/*/*/*.result.json; do echo "== ${f#$top/}"; cat "$f"; done > "$evidence/results.txt" 2>/dev/null || true
stat -f '%Sp %N' "$top/state/scheduler/slots/release/"*/* "$top/logs/"* | sed "s#$top#<root>#" > "$evidence/modes.txt"
echo "root=$top" >> "$evidence/summary.txt"
