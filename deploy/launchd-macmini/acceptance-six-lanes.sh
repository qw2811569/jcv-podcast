#!/bin/bash
# JP-109 macOS six-lane normal-entry acceptance (synthetic data, no outbound).
# Materializes the sealed macOS runtime into a throwaway root whose path contains a space, writes a
# synthetic config/registry, and runs each lane's real entrypoint through the scheduler's own
# claim -> recheck -> launch path (--run-now, acceptance profile only) inside sandbox-exec:
# network-outbound denied except loopback; file writes denied under /Users, /Volumes, /tmp and the
# per-user temp area except the throwaway root. Drive uses the loopback app-server stand-in, so the
# flow is real tick -> discovery -> 07 -> local receipts. No formal data, secrets, Drive, Notion,
# notifications, launchd system domain or GCP.
# Usage: deploy/launchd-macmini/acceptance-six-lanes.sh <evidence-dir>
set -euo pipefail
umask 077
[ "$(uname -s)" = Darwin ] || { echo 'ACCEPTANCE_REQUIRES_DARWIN' >&2; exit 2; }
evidence=${1:?evidence dir}; mkdir -p "$evidence"; evidence=$(cd "$evidence" && pwd -P)
repo=$(cd "$(dirname "$0")/../.." && pwd -P)
node=${NODE_BIN:-/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node}
python=/usr/bin/python3
base=$HOME/.cache/jp109-r2/$(date +%Y%m%d%H%M%S)
top="$base/Application Support/jcv-podcast"
mkdir -p "$top" "$base/home" "$base/workspace" "$top/state/scheduler" "$top/logs" "$top/tmp"
: > "$base/empty.env"
fake="$repo/podcast/tests/fixtures/macmini-loopback/fake-codex-app-server.py"
"$python" "$repo/deploy/build-macmini-runtime.py" --check | tee "$evidence/manifest-check.json"
"$python" "$repo/deploy/build-macmini-runtime.py" --materialize "$top" --acceptance --acceptance-codex "$fake" --acceptance-node "$node" --npm-ci-offline | tee "$evidence/materialize.json"
rt="$top/runtime"
cat > "$rt/.podcast-local.json" <<JSON
{"mode":"production-macmini","writerHost":"$(hostname -s)","recordingNotionWriter":"claude-app","workspaceRoot":"$base/workspace","envFile":"$base/empty.env","enabledLanes":["release","postclose","recording-preflight","biaotai-preview","mainline-deadline"]}
JSON
cat > "$rt/podcast/episode-registry.json" <<'JSON'
{"schema_version":1,"active_episode":"ep67","episodes":{"ep67":{"episode":67,"air_date":"2026-10-28","weekday":"wed","slot_type":"wed","previous_published_episode":"ep66","status":"in_production","exception":null}}}
JSON
config_sha=$(shasum -a 256 "$rt/.podcast-local.json" | cut -d' ' -f1)
manifest_sha=$(shasum -a 256 "$rt/deploy/macmini-runtime-manifest.json" | cut -d' ' -f1)
cat > "$top/scheduler.json" <<JSON
{ "schema": "jcv-podcast-macmini-scheduler/v1", "profile": "acceptance",
  "lanesFile": "$rt/deploy/launchd-macmini/lanes.json", "executionRoot": "$rt",
  "stateRoot": "$top/state/scheduler", "logRoot": "$top/logs", "enableFlag": "$top/state/scheduler/ENABLED",
  "tmpDir": "$top/tmp", "home": "$base/home", "nodeBinary": "$node", "pythonBinary": "$python", "minFreeBytes": 1073741824,
  "enabledLanes": ["release", "postclose", "recording-preflight", "drive-receive", "biaotai-preview", "mainline-deadline"],
  "extraEnv": { "PODCAST_VM_CONFIG_SHA256": "$config_sha", "PODCAST_VM_MANIFEST_SHA256": "$manifest_sha",
                "PODCAST_WORKSPACE_ROOT": "$base/workspace", "PODCAST_ENV_FILE": "$base/empty.env",
                "JP109_FAKE_CODEX_LOG": "$top/fake-codex.jsonl" } }
JSON
touch "$top/state/scheduler/ENABLED"
profile="(version 1)(allow default)(deny network-outbound)(allow network-outbound (remote ip \"localhost:*\"))
(deny file-write* (subpath \"/Users\") (subpath \"/Volumes\") (subpath \"/private/tmp\") (subpath \"/private/var/folders\"))
(allow file-write* (subpath \"$base\"))"
# Hash every materialized file before the run (originals must not change).
( cd "$rt" && find . -type f ! -path './podcast/data/*' ! -path './node_modules/*' ! -name '.podcast-local.json' ! -path './podcast/episode-registry.json' -print0 | sort -z | xargs -0 shasum -a 256 ) > "$evidence/runtime-before.sha256"
started=$(date '+%Y-%m-%d %H:%M:%S')
: > "$evidence/run-now.jsonl"
for lane in release postclose recording-preflight drive-receive biaotai-preview mainline-deadline drive-receive; do
  set +e
  out=$(sandbox-exec -p "$profile" "$node" "$rt/podcast/tools/macmini-lane-scheduler.mjs" --config "$top/scheduler.json" --run-now "$lane" 2>>"$evidence/run-now.stderr")
  code=$?
  set -e
  echo "{\"lane\":\"$lane\",\"scheduler_exit\":$code,\"summary\":${out:-null}}" >> "$evidence/run-now.jsonl"
  sleep 61 # next minute = new slot; the same slot is never relaunched
done
sleep 2
log show --start "$started" --style compact --predicate 'eventMessage CONTAINS "deny(1) network-outbound"' 2>/dev/null | grep -v '^Timestamp' > "$evidence/sandbox-network-denials.log" || true
log show --start "$started" --style compact --predicate 'eventMessage CONTAINS "deny(1) file-write"' 2>/dev/null | grep -v '^Timestamp' > "$evidence/sandbox-write-denials.log" || true
( cd "$rt" && find . -type f ! -path './podcast/data/*' ! -path './node_modules/*' ! -name '.podcast-local.json' ! -path './podcast/episode-registry.json' -print0 | sort -z | xargs -0 shasum -a 256 ) > "$evidence/runtime-after.sha256"
cmp -s "$evidence/runtime-before.sha256" "$evidence/runtime-after.sha256" && echo 'runtime sources unchanged' > "$evidence/runtime-sources.txt" || echo 'RUNTIME SOURCES CHANGED' > "$evidence/runtime-sources.txt"
for f in "$top"/state/scheduler/slots/*/*/*.result.json; do echo "== ${f#$top/}"; cat "$f"; done > "$evidence/scheduler-results.txt"
for f in "$rt"/podcast/data/vm-runtime/*/latest.json; do echo "== ${f#$rt/}"; cat "$f"; done > "$evidence/lane-receipts.txt" 2>/dev/null || true
cp "$top/logs/scheduler.log" "$evidence/"
for lane in release postclose recording-preflight drive-receive biaotai-preview mainline-deadline; do
  for s in out err; do [ -f "$top/logs/$lane.$s.log" ] && tail -c 4000 "$top/logs/$lane.$s.log" | sed "s#$base#<base>#g" > "$evidence/$lane.$s.tail.log"; done
done
cp "$top/fake-codex.jsonl" "$evidence/" 2>/dev/null || true
( cd "$rt/podcast/data" && find drive-received drive-candidates drive-discovery -type f -print0 2>/dev/null | sort -z | xargs -0 shasum -a 256 ) > "$evidence/drive-files.sha256" || true
( cd "$rt/podcast/data" && find . -newer "$rt/deploy/macmini-runtime-manifest.json" -type f | sort ) > "$evidence/data-written.txt"
find "$base" -newer "$rt/deploy/macmini-runtime-manifest.json" -type f ! -path "$rt/*" | sed "s#$base#<base>#" | sort > "$evidence/other-written.txt"
echo "base=$base" > "$evidence/summary.txt"
