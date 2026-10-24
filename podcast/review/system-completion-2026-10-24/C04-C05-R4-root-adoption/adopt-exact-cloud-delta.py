#!/usr/bin/env python3
"""Apply only the independently accepted, byte-pinned Cloud delta."""
import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
OUT = Path(__file__).resolve().parent
REVIEW = OUT.parent / 'C04-C05-R4-pi-review'
BASE = 'f709ca7c283e6e49c60012bdeb39e01574895d62'
SEAL = 'f690c0978cf92c3b2551b7a54842fc52f9210163'
CANDIDATE = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r4-review-20261024')


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def checked(path, expected):
    data = path.read_bytes()
    actual = {'path': str(path), 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
    assert actual['bytes'] == expected['bytes'] and actual['sha256'] == expected['sha256'], actual
    return actual


decision = OUT / 'root-decision.json'
assert not decision.exists(), 'one-use adoption; do not overwrite evidence'
assert git('rev-parse', 'HEAD').decode().strip() == BASE
assert subprocess.run(['git', 'diff', '--cached', '--quiet'], cwd=ROOT).returncode == 0
summary = json.loads((REVIEW / 'summary.json').read_text())
closeout = json.loads((REVIEW / 'controller-native-review-closeout.json').read_text())
manifest = json.loads((REVIEW / 'evidence-manifest.json').read_text())
pins = json.loads((REVIEW / 'final-source-pins.json').read_text())
assert summary['verdict'] == 'ACCEPT_NARROW' and not summary['source_blockers']
assert summary['source_seal'] == SEAL and summary['accepted_base'] == BASE
assert closeout['mcp_isError'] is False and closeout['mcp_transport_completed'] is True
review_checks = [checked(REVIEW / item['path'], item) for item in manifest['files']]
assert len(review_checks) == 86
for rel, item in pins['source10'].items():
    checked(CANDIDATE / rel, item)
    assert (CANDIDATE / rel).read_bytes() == git('show', f'{SEAL}:{rel}')
    if git('ls-tree', '-z', BASE, '--', rel):
        assert (ROOT / rel).read_bytes() == git('show', f'{BASE}:{rel}')
    else:
        assert not (ROOT / rel).exists() and not (ROOT / rel).is_symlink()
protected_before = {rel: checked(ROOT / rel, item) for rel, item in pins['protected'].items()}
changed = git('diff', '--name-only', BASE, SEAL, '--', 'podcast/tools').decode().splitlines()
assert len(changed) == 9 and set(changed) < set(pins['source10'])
delta = git('diff', '--binary', '--full-index', BASE, SEAL, '--', *pins['source10'])
assert len(delta) == 81411
assert hashlib.sha256(delta).hexdigest() == 'b558a51b8b6e198cdb1903311681cd227e5aa2a8755e5ad76922f8d62b690c2d'
patch = OUT / 'accepted-source-only.diff'
patch.write_bytes(delta)
subprocess.run(['git', 'apply', '--check', str(patch)], cwd=ROOT, check=True)
subprocess.run(['git', 'apply', str(patch)], cwd=ROOT, check=True)
post = [checked(ROOT / rel, item) for rel, item in pins['source10'].items()]
for rel, item in pins['protected'].items():
    assert checked(ROOT / rel, item) == protected_before[rel]
subprocess.run(['git', 'diff', '--check', '--', *pins['source10']], cwd=ROOT, check=True)
result = {
    'at': datetime.now(timezone.utc).isoformat(),
    'decision': 'ADOPT_COMPLETE_ACCEPTED_EVENT_SOURCE_DELTA_NARROW',
    'acceptedBase': BASE, 'reviewedSeal': SEAL,
    'nativeTask': summary['native_task'],
    'piThread': closeout['thread'], 'piNativeFinalAt': closeout['native_final_timestamp'],
    'piVerdict': 'ACCEPT_NARROW', 'mcpIsError': False,
    'reviewFilesExact': len(review_checks),
    'sourceScope': 10, 'sourceChanged': changed, 'rootPostPins': post,
    'protectedSourcePinsUnchanged': len(protected_before),
    'sourceDiffBytes': len(delta), 'sourceDiffSha256': hashlib.sha256(delta).hexdigest(),
    'controller': {'tests': 444, 'pass': 444, 'skip': 0, 'exit': 0, 'rerunAtAdoption': False},
    'piFixedOriginalCases': {'distinct': 59, 'pass': 59},
    'piBoundedTable': {'rows': 38, 'pass': 38, 'separateCoverage': True},
    'rootAuthoredProductionHunks': 0,
    'qualityLimitations': summary['quality_limitations'],
    'fullC04Accepted': False, 'nativeAccepted': False, 'formalAccepted': False,
    'C02S2Accepted': False,
}
decision.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'decision': result['decision'], 'changed': changed, 'postPinsExact': len(post), 'protected': len(protected_before), 'diffBytes': len(delta)}, ensure_ascii=False))
