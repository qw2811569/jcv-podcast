"""One bounded C14 declaration update; accepted Git source excludes C08 WIP."""
from pathlib import Path
import datetime
import hashlib
import json
import stat
import subprocess

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023')
CLOUD = ROOT / 'podcast/review/system-completion-2026-10-23/cloud'
OUT = CLOUD / 'C14-accepted-source-closure-20261023'
HEAD = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
assert HEAD == 'f043fc2fe64d5a00d06634e227f02a0335fbf75f'
assert not (OUT / 'root-closure-decision.json').exists()
hash_bytes = lambda data: hashlib.sha256(data).hexdigest()
load = lambda path: json.loads(path.read_text())
OWNED = ['package.json', 'podcast/tools/lib/friday-runtime-resources.mjs',
         '.github/workflows/podcast-ci.yml', 'deploy/vm-runtime-manifest.json']
before = {}
for name in OWNED:
    data = (ROOT / name).read_bytes()
    assert data == (OUT / 'preexisting-wip' / name).read_bytes(), name
    before[name] = {'bytes': len(data), 'sha256': hash_bytes(data),
                    'mode': stat.S_IMODE((ROOT / name).stat().st_mode)}
source = load(CLOUD / 'C06-owner-extra-narrow-root-source-acceptance.json')
assert source['source_accepted'] and source['decision'] == 'ACCEPT_NARROW'
assert load(CLOUD / 'C08-owner-extra-historical-resume-root-decision.json')['decision'] == 'REJECT'
assert load(CLOUD / 'C04-C05-event-runtime-R1-root-decision.json')['decision'] == 'REJECT'

package = load(ROOT / 'package.json')
old_package = load(ROOT / 'package.json')
entries = package['scripts']['test:ci'].split()
assert entries[:2] == ['node', '--test']
assert len(entries[2:]) == len(set(entries[2:])) == 79
new_tests = ['podcast/tools/prepare-prior-debt.test.mjs',
             'podcast/tools/lib/prior-debt-context.test.mjs',
             'podcast/tools/lib/friday-fixed-units.test.mjs']
for name in new_tests:
    assert name not in entries and (ROOT / name).is_file()
    entries.append(name)
package['scripts']['test:ci'] = ' '.join(entries)
assert {k: v for k, v in package.items() if k != 'scripts'} == {
    k: v for k, v in old_package.items() if k != 'scripts'}
assert {k: v for k, v in package['scripts'].items() if k != 'test:ci'} == {
    k: v for k, v in old_package['scripts'].items() if k != 'test:ci'}
package_bytes = (json.dumps(package, ensure_ascii=False, indent=2) + '\n').encode()
friday = (ROOT / OWNED[1]).read_text()
anchor = "  'tools/prepare-industry-map.mjs',"
assert friday.count(anchor) == 1
assert "  'tools/prepare-prior-debt.mjs'," not in friday
friday_bytes = friday.replace(anchor, anchor + "\n  'tools/prepare-prior-debt.mjs',").encode()
workflow_bytes = (ROOT / OWNED[2]).read_bytes()

manifest = load(ROOT / OWNED[3])
original_manifest = load(ROOT / OWNED[3])
assert len(manifest['files']) == 507
assert hash_bytes((ROOT / OWNED[3]).read_bytes()) == '964d7661b321c8135606c6eb90076756461e59030bb6ad497c89437a703c4b69'
preflight = load(CLOUD / 'C14-closure-preflight-20261023/preflight.json')
accepted = {row['path']: row['accepted_sha256']
            for row in preflight['manifest']['drift_rows'] if row.get('accepted_sha256')}
for row in preflight['accepted_authorities']:
    if row.get('accepted_sha256'):
        accepted.setdefault(row['path'], row['accepted_sha256'])
for row in preflight['helpers']:
    if row['authority_state'] in ['C02_I1_ACCEPTED', 'C03_ACCEPTED', 'C07_ACCEPTED']:
        accepted[row['path']] = row['sha256']
accepted.update({row['path']: row['sha256'] for row in source['source_test_pins']})
author_name = 'podcast/tools/run-podcast-author-job.mjs'
accepted[author_name] = 'fba570ac03668ac4be7d42513790a909110981869893bb40108f95edb0ab697c'
new_helpers = ['podcast/tools/lib/closure-witness.mjs',
               'podcast/tools/lib/research-news-sources.mjs',
               'podcast/tools/lib/production-cost-evidence.mjs',
               'podcast/tools/prepare-prior-debt.mjs']
paths = [row['path'] for row in manifest['files']] + new_helpers
assert len(paths) == len(set(paths)) == 511
requests = ''.join(HEAD + ':' + name + '\n' for name in paths).encode()
batch = subprocess.run(['git', 'cat-file', '--batch'], cwd=ROOT, input=requests,
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
buffer, offset, blobs = batch.stdout, 0, {}
for name in paths:
    end = buffer.index(b'\n', offset)
    header = buffer[offset:end].split()
    assert len(header) == 3 and header[1] == b'blob', (name, header)
    size = int(header[2])
    data = buffer[end + 1:end + 1 + size]
    assert buffer[end + 1 + size:end + 2 + size] == b'\n'
    offset = end + 2 + size
    blobs[name] = data
assert offset == len(buffer)
assert hash_bytes(blobs[author_name]) == accepted[author_name]
overrides = {'package.json': package_bytes,
             'podcast/tools/lib/friday-runtime-resources.mjs': friday_bytes}
changes = []
for row in manifest['files']:
    name = row['path']
    target = overrides.get(name, blobs[name])
    digest = hash_bytes(target)
    if name not in overrides and name != author_name:
        assert (ROOT / name).read_bytes() == blobs[name], ('unaccepted working drift', name)
    if digest != row['sha256']:
        if name not in overrides:
            assert accepted.get(name) == digest, ('unaccepted pin drift', name)
        changes.append({'path': name, 'old_sha256': row['sha256'], 'new_sha256': digest,
                        'authority': 'C14 declarations' if name in overrides else 'accepted exact source'})
        row['sha256'] = digest
for name in new_helpers:
    digest = hash_bytes(blobs[name])
    assert accepted.get(name) == digest, name
    manifest['files'].append({'path': name, 'sha256': digest})
    changes.append({'path': name, 'old_sha256': None, 'new_sha256': digest,
                    'authority': 'accepted helper with actual runtime inbound'})
manifest['files'].sort(key=lambda row: row['path'])
assert {k: v for k, v in manifest.items() if k != 'files'} == {
    k: v for k, v in original_manifest.items() if k != 'files'}
assert not any(any(term in row['path'] for term in ['podcast-source-freeze',
               'podcast-web-session', 'event-runtime-scope']) for row in manifest['files'])
manifest_bytes = (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
targets = {OWNED[0]: package_bytes, OWNED[1]: friday_bytes,
           OWNED[2]: workflow_bytes, OWNED[3]: manifest_bytes}
c08 = load(CLOUD / 'C08-owner-extra-historical-resume/review-package.json')
wip = []
for row in c08['owned_pins'] + c08['readonly_pins']:
    name = row['path']
    data = (ROOT / name).read_bytes()
    wip.append({'path': name, 'bytes': len(data), 'sha256': hash_bytes(data), 'unaccepted': True})
# All validation precedes the only product writes; preserve each exact preimage.
for name, data in targets.items():
    assert hash_bytes((ROOT / name).read_bytes()) == before[name]['sha256'], name
for name, data in targets.items():
    if (ROOT / name).read_bytes() != data:
        (ROOT / name).write_bytes(data)
for row in wip:
    assert hash_bytes((ROOT / row['path']).read_bytes()) == row['sha256']
receipt = {
    'schema': 'accepted-subset-C14-source-closure/v1',
    'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'decision': 'ACCEPT_DECLARATIVE_CLOSURE_FOR_ACCEPTED_SOURCE_ONLY', 'baseline_head': HEAD,
    'excluded_source': ['all C04 event-runtime deltas', 'all unaccepted C08 six source/test files'],
    'preserved_C08_WIP': wip,
    'accepted_author_identity': {'source': 'accepted Git HEAD version; no C08 shared-freeze import',
                                 'bytes': len(blobs[author_name]), 'sha256': accepted[author_name]},
    'before_C14_files': before,
    'after_C14_files': {name: {'bytes': len(data), 'sha256': hash_bytes(data)}
                       for name, data in targets.items()},
    'manifest': {'old_rows': 507, 'rows': len(manifest['files']), 'changes': changes,
                 'configuration_sha256': manifest['configuration_sha256'], 'unrecognized_drift': []},
    'ci_tests': {'old': 79, 'new': 82, 'new_tests': new_tests,
                 'all_original_tests_preserved': True, 'C04_C08_tests_added': False},
    'Friday_CODE': 'add only tools/prepare-prior-debt.mjs after existing C02/C03 declarations',
    'ENTRYPOINTS_changed': False,
    'workflow_change': 'adopt existing C14 canonical/Skill filters and Python Skill step',
    'whole_B3_REJECT_preserved': True, 'SOURCE28_native36_Permit_unchanged': True,
    'job45_loaded50_unchanged': True, 'source_CI_pending': True,
    'whole_C14_complete': False, 'formal': False,
    'scope': 'Accepted-source-only CI/export; does not unlock C04/C08, M2/native, account, staging or formal.'}
(OUT / 'root-closure-decision.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'manifest_rows': len(manifest['files']), 'accepted_row_changes': len(changes),
                  'test_ci_files': 82, 'C08_WIP_preserved': len(wip), 'source_CI_only': True}))
