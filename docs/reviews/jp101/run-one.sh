#!/usr/bin/env bash
# Home Assistant only, on the verified v9 production host. No timer or runtime changes.
set -euo pipefail
umask 077
export TZ=Asia/Taipei LC_ALL=C.UTF-8
unset NODE_OPTIONS NODE_PATH PYTHONPATH PYTHONHOME
die() { echo "JP101_STOP $*" >&2; exit 2; }
hash() { sha256sum -- "$1" | cut -d' ' -f1; }
json() { /usr/bin/python3 -I -B "$@"; }
ctl() { timeout -k 1s 3s systemctl --user "$@"; }

mode=${1:-}; ep=${2:-}; manifest_sha=${3:-}; approved_plan=${4:-}
case "$ep" in
  ep34) page=39241c31-5276-80ff-958e-f1732da23fbb ;;
  ep35) page=39741c31-5276-81d5-88a8-df589ba869ac ;;
  ep37) page=39e41c31-5276-81fd-9f5d-d54b0b0f4530 ;;
  ep40) page=3a741c31-5276-81fd-9265-d20456b3ad6b ;;
  ep46) page=3bc41c31-5276-811d-a2fb-c1c36edbc8b7 ;;
  ep47) page=3c141c31-5276-8178-9ba7-d1f2fddcff15 ;;
  ep48) page=3c341c31-5276-81a7-99a8-f90f004c51e3 ;;
  ep53) page=3d641c31-5276-81cb-bf9d-cc3d1daef7ed ;;
  *) die EPISODE_NOT_ALLOWED ;;
esac
case "$mode:$#" in
  tail:2|check:3|apply:4|verify:3) ;;
  *) die 'usage: run-one.sh tail epNN | check/verify epNN MANIFEST_SHA | apply epNN MANIFEST_SHA CHECK_SUMMARY_SHA' ;;
esac
title="EP.${ep#ep}｜"
[[ $(id -un) == chenkuichen && $HOME == /home/chenkuichen && $(hostname -s) == jcv-dev ]] || die WRONG_HOST
R=$HOME/app/jcv-podcast
P=$HOME/.local/share/jcv-podcast-transcript-backfill
S=$P/staged/$ep
W=$P/receipts/$ep
cd -- "$R"
node="$HOME/.local/share/node-v24.13.1-linux-x64/bin/node"
writer="$R/podcast/tools/sync-transcript-to-notion.mjs"
# Only the pinned, unchanged Notion client opens its existing auth configuration.
config="$HOME/.codex/config.toml"

v9_gate() {
  json - "$HOME" <<'PY'
import json, sys
from pathlib import Path
h = Path(sys.argv[1])
attempt, target = 'p3-120da3cd-v9', '120da3cd7ae0771099fe41a37d108ab40c14403a'
manifest = '9914ccf31bfeb255fbc5e2d9f24411b2db1e68f0c0e15a255f2adfbd0adc3665'
s = json.loads((h / '.local/state/jcv-podcast/deploy-backups' / attempt / 'state.json').read_bytes())
r = json.loads((h / '.config/jcv-podcast/release.json').read_bytes())
if (s.get('attempt'), s.get('target'), s.get('status')) != (attempt, target, 'DEPLOYED_VERIFIED') or s.get('error'):
    sys.exit('JP101_STOP V9_NOT_VERIFIED')
if (r.get('attempt'), r.get('release_sha'), r.get('manifest_sha256')) != (attempt, target, manifest):
    sys.exit('JP101_STOP V9_RELEASE_RECEIPT_MISMATCH')
PY
  sha256sum --status -c <<'SHA'
9914ccf31bfeb255fbc5e2d9f24411b2db1e68f0c0e15a255f2adfbd0adc3665  deploy/vm-runtime-manifest.json
4e025177b632874e4430e434bc0bebf08fa30471c4fbbc9febc481841918fb24  podcast/tools/sync-transcript-to-notion.mjs
78c9d9b6b37aa9f4d0b5b4721806f0eb2a29bc380ac1970e6bd3bf1dc7d33be9  podcast/tools/lib/transcript-reading-heading.mjs
SHA
  echo V9_DEPLOYED_VERIFIED
}

idle() {
  local activity jobs
  activity=$(ctl list-units --type=service --state=active,activating,deactivating --no-legend --plain 'jcv-podcast*')
  jobs=$(ctl list-jobs --no-legend --plain)
  [[ -z $activity && $jobs != *jcv-podcast* ]] || die PODCAST_BUSY
  [[ ! -e podcast/data/.production-tick.lock && ! -L podcast/data/.production-tick.lock ]] || die TICK_LOCK_PRESENT
  [[ $(ctl show jcv-podcast-postrecord.timer -p ActiveState --value) == inactive ]] || die POSTRECORD_TIMER_ACTIVE
}

live_tail() {
  # No mutation methods: the database's POST /query is a read-only lookup.
  timeout -k 2s 40s "$node" --input-type=module - "$writer" "$ep" "$page" "$title" "$config" <<'JS'
import { pathToFileURL } from 'node:url'
const [writer, episode, pageId, titlePrefix, config] = process.argv.slice(2)
const { resolvePostrecordPage, inspectTranscriptTail } = await import(pathToFileURL(writer))
try {
  const match = await resolvePostrecordPage({ episode, config })
  if (match.page_id !== pageId || match.title_prefix !== titlePrefix) throw Error('PAGE_BINDING_MISMATCH')
  const tail = await inspectTranscriptTail({ pageId, titlePrefix, config })
  if (tail.page_title !== match.page_title) throw Error('PAGE_TITLE_CHANGED')
  console.log(JSON.stringify({ page_id: pageId, state: tail.state, total_blocks: tail.total_blocks,
    error_lines: tail.error_lines, notion_writes: 0 }))
  if (tail.state === 'unknown') process.exitCode = 2
} catch (error) {
  console.error(/^(?:POSTRECORD_\w+|PAGE_BINDING_MISMATCH|PAGE_TITLE_CHANGED)$/u.test(error.message) ?
    error.message : 'JP101_STOP NOTION_TAIL_LOOKUP')
  process.exitCode = 2
}
JS
}

verify_staged() {
  [[ $manifest_sha =~ ^[0-9a-f]{64}$ ]] || die INVALID_MANIFEST_SHA
  json - "$S" "$manifest_sha" "$ep" <<'PY'
import hashlib, json, re, sys
from pathlib import Path
d, expected, ep = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
def read(name):
    p = d / name
    if not p.is_file() or p.is_symlink():
        sys.exit('JP101_STOP EXPECTED_REGULAR_STAGED_FILE')
    return p.read_bytes()
def sha(data):
    return hashlib.sha256(data).hexdigest()
raw = read('SHA256SUMS')
names = ('transcript.notion.md', 'source-narration.txt', 'timeline.json', 'provenance.json')
lines = raw.decode('ascii').splitlines()
if sha(raw) != expected or len(lines) != len(names):
    sys.exit('JP101_STOP MANIFEST_SHA_OR_COUNT_MISMATCH')
for line, name in zip(lines, names):
    match = re.fullmatch(r'([0-9a-f]{64})  ' + re.escape(name), line)
    if not match or sha(read(name)) != match[1]:
        sys.exit('JP101_STOP STAGED_SHA_MISMATCH')
p = json.loads(read('provenance.json'))
if (p.get('schema'), p.get('episode'), p.get('engine'), p.get('review_status')) != (
        'jp101-external-transcript/v1', ep, 'mlx-whisper', 'asr_draft'):
    sys.exit('JP101_STOP PROVENANCE_MISMATCH')
print('JP101_STAGED_SHA_OK', ep)
PY
}

v9_gate
idle
if [[ $mode == tail ]]; then
  echo 'READ_ONLY writes 0'
  live_tail
  exit
fi
verify_staged
# One same-account operator; do not bypass this lock from another session/package.
exec 9>>"$P/operator.lock"
flock -n 9 || die ANOTHER_JP101_COMMAND_RUNNING
mkdir -p -- "$W"
prefix="$W/notion-append-prefix.json"
plan="$W/check/notion-append-only-check-summary.json"
attempt="$W/APPLY_ATTEMPT"
base=(--append-only --page-id "$page" --expect-title-prefix "$title"
  --transcript "$S/transcript.notion.md" --source-transcript "$S/source-narration.txt"
  --prefix-snapshot "$prefix" --config "$config")
run_writer() {
  local seconds=$1 out=$2; shift 2
  # Provider stderr goes to a private receipt, never into general logs.
  timeout -k 2s "$seconds" "$node" "$writer" "${base[@]}" --out-dir "$out" "$@" >"$out/writer.log" 2>&1
}
require_empty_tail() {
  local tail tail_state
  tail=$(live_tail) || die TAIL_UNCONFIRMED
  printf '%s\n' "$tail"
  tail_state=$(json -c 'import json,sys; print(json.load(sys.stdin)["state"])' <<< "$tail")
  case "$tail_state" in
    none) ;;
    existing|unproofread) echo "JP101_SKIP_EXISTING $ep"; exit 0 ;;
    *) die TAIL_UNCONFIRMED ;;
  esac
}
write_window() {
  case "$(date '+%F %H%M')" in
    '2026-11-27 22'[45][0-9]|'2026-11-27 23'[0-3][0-9]|'2026-11-28 07'[0-3][0-9]) ;;
    *) die NOT_IN_WRITE_WINDOW ;;
  esac
}
print_summary() {
  local summary=$1 expected_state=$2
  json - "$summary" "$expected_state" "$page" "$(hash "$S/transcript.notion.md")" "$(hash "$prefix")" <<'PY'
import json, sys
from pathlib import Path
file, expected, page, canonical, snapshot = sys.argv[1:]
p = json.loads(Path(file).read_bytes())
t = p.get('timecode_validation') or {}
if not (p.get('mode') == 'append-only' and p.get('page_id') == page
        and p.get('canonical_sha256') == canonical and p.get('prefix_snapshot_sha256') == snapshot
        and p.get('archive_blocks') == 0 and p.get('mutation_performed') is False
        and t.get('allSourceLinesMatched') is True and t.get('sampleCount') == 10
        and p.get('live_state') in ('append', 'existing', 'synced')
        and (expected == 'any' or p['live_state'] == expected)
        and ((p['live_state'] == 'append' and 1 <= p.get('append_blocks', 0) <= 100)
             or (p['live_state'] != 'append' and p.get('append_blocks') == 0))):
    sys.exit('JP101_STOP UNEXPECTED_WRITER_SUMMARY')
print(json.dumps({k: p[k] for k in ('page_id', 'live_state', 'canonical_sha256',
    'prefix_snapshot_sha256', 'prefix_sha256', 'archive_blocks', 'append_blocks', 'preserved_blocks')}))
PY
}

case "$mode" in
  check)
    [[ ! -e $attempt && ! -L $attempt ]] || die APPLY_ALREADY_ATTEMPTED
    echo 'READ_ONLY writes 0'
    require_empty_tail
    mkdir -- "$W/check"
    run_writer 40s "$W/check" || die DRY_RUN_FAILED
    print_summary "$plan" any
    echo "JP101_CHECK_SUMMARY_SHA $(hash "$plan")"
    ;;
  apply)
    [[ $approved_plan =~ ^[0-9a-f]{64}$ && $(hash "$plan") == "$approved_plan" ]] || die CHECK_SUMMARY_SHA_MISMATCH
    print_summary "$plan" append
    [[ ! -e $attempt && ! -L $attempt ]] || die APPLY_ALREADY_ATTEMPTED
    write_window
    require_empty_tail
    write_window
    idle
    # Exclusive and persistent. A lost response/timeout may mean Notion already received the write.
    (set -C; printf '%s %s %s\n' "$(date -Is)" "$approved_plan" "$manifest_sha" >"$attempt") || die APPLY_ALREADY_ATTEMPTED
    mkdir -- "$W/apply"
    run_writer 60s "$W/apply" --apply --expect-prefix-snapshot-sha256 "$(hash "$prefix")" || die APPLY_UNCONFIRMED_DO_NOT_RETRY
    echo 'JP101_APPLY_RETURNED; run verify before the next episode'
    ;;
  verify)
    [[ -f $attempt ]] || die NO_APPLY_ATTEMPT
    echo 'READ_ONLY writes 0'
    read -r _ wanted_plan wanted_manifest <"$attempt"
    [[ $manifest_sha == "$wanted_manifest" && $(hash "$plan") == "$wanted_plan" ]] || die ATTEMPT_BINDING_MISMATCH
    print_summary "$plan" append >/dev/null
    # Read-only. A new receipt dir every time, also safe after a disconnected apply.
    out=$(mktemp -d "$W/verify.XXXXXXXX")
    run_writer 40s "$out" --expect-prefix-snapshot-sha256 "$(hash "$prefix")" || die READBACK_UNCONFIRMED
    print_summary "$out/notion-append-only-check-summary.json" synced
    echo "JP101_NOTION_READBACK_VERIFIED $ep $out"
    ;;
esac
