"""Root-owned isolated-WIP pinning of the exact independently reviewed 9c source."""
from pathlib import Path
import datetime
import hashlib
import importlib.util
import json
import subprocess

MAIN = Path('/home/chenkuichen/app/jcv-podcast')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
OUT = Path(__file__).resolve().parent
ROOT = WT / 'scripts/friday-operator'
EXPECTED = {
    'native_entry.py': '001ab9274bd9900d328248c604b2411f8762edae93888b2f7d5790aad593369a',
    'native_adapter.py': 'ce844b95c67a3dd2840115038edfd137d35847930c52b43393dee63c370374e6',
    'native_capture.py': '5a18ef90254811e11cd73c63c9bbb657e2f2314af52b136b4ec0a816b0ddf6fa',
    'native_trust.py': '262ca60cd7c28ebd8dafa8e86575d84fa7a870d02e12987c4e11b7ea39a557ef',
    'native_transaction.py': '9c4e919e15cbd090ac022a073c6702f6e9a9bcc9bf72e95372d57059869c935e',
    'native_systemd.py': 'b05ef68c8f9cfe48dbba8aa57443e3faa562d5ecefed0654c55c29e11ef3d9a5',
}
sha = lambda raw: hashlib.sha256(raw).hexdigest()
encode = lambda value: (json.dumps(value, indent=2) + '\n').encode()
current = {name: (ROOT/name).read_bytes() for name in EXPECTED}
assert {name: sha(raw) for name, raw in current.items()} == EXPECTED
pi = (OUT/'pi-F1-corrections/review.md').read_bytes()
assert sha(pi) == 'c651ad5e5f02a96e67f5c0e267b40c4469c249027e17dac5ef697b7cb7fff383'
review_path = 'podcast/review/construction-cloud-2026-10-22/independent-F1-correction-review.md'
review_commit = 'd1d0de2741d087a4ab1be6866deb7b93f9e0f551'
claude = subprocess.check_output(['git', 'show', review_commit+':'+review_path], cwd=WT)
assert (WT/review_path).read_bytes() == claude
assert b'ACCEPT_NARROW_F1_F4_SOURCE' in pi and b'ACCEPT_NARROW_F1_F4_SOURCE' in claude
original = (ROOT/'SOURCE.json').read_bytes()
assert sha(original) == '6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae'
source = json.loads(original)
assert source['nativeAllowed'] is False and source['formal'] is False and source['sourceFiles'] == 28
native_path = ROOT/'NATIVE-SOURCE.json'; runtime_path = WT/'deploy/vm-runtime-manifest.json'
before = {str(p.relative_to(WT)): sha(p.read_bytes()) for p in (native_path, runtime_path)}
native = json.loads(native_path.read_bytes())
assert {row['path'] for row in native['files']} == set(EXPECTED)
for row in native['files']:
    raw = current[row['path']]; row.update(bytes=len(raw), sha256=sha(raw))
native_raw = encode(native)
raws = {'SOURCE.json': original, 'NATIVE-SOURCE.json': native_raw, **current}
for row in source['files']:
    raw = (ROOT/'source'/row['path']).read_bytes()
    assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
    raws['source/'+row['path']] = raw
spec = importlib.util.spec_from_file_location('root_reviewed_pin_entry', ROOT/'native_entry.py')
entry = importlib.util.module_from_spec(spec); spec.loader.exec_module(entry)
entry.validate_bundle(raws)
runtime = json.loads(runtime_path.read_bytes()); changes = []
allowed = {'scripts/friday-operator/NATIVE-SOURCE.json',
           *('scripts/friday-operator/'+name for name in ('native_entry.py', 'native_adapter.py', 'native_capture.py', 'native_trust.py'))}
assert len({row['path'] for row in runtime['files']}) == len(runtime['files'])
for row in runtime['files']:
    raw = native_raw if row['path'] == 'scripts/friday-operator/NATIVE-SOURCE.json' else (WT/row['path']).read_bytes()
    digest = sha(raw)
    if digest != row['sha256']:
        assert row['path'] in allowed, row['path']
        changes.append({'path': row['path'], 'old': row['sha256'], 'new': digest})
        row['sha256'] = digest
assert {row['path'] for row in changes} == allowed
runtime_raw = encode(runtime)
native_path.write_bytes(native_raw); runtime_path.write_bytes(runtime_raw)
entry.validate_bundle({**raws, 'NATIVE-SOURCE.json': native_path.read_bytes()})
for row in runtime['files']:
    assert sha((WT/row['path']).read_bytes()) == row['sha256'], row['path']
assert {name: sha((ROOT/name).read_bytes()) for name in EXPECTED} == EXPECTED
receipt = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
           'status': 'PASS_LOCAL_F1_F4_REVIEWED_PIN_CLOSURE',
           'sourceCommit': '9c7621d96a6ffa2263df0410c59fa2b55c937bd2',
           'reviewCommit': review_commit, 'piReviewSha256': sha(pi), 'claudeReviewSha256': sha(claude),
           'source': EXPECTED, 'before': before,
           'after': {str(p.relative_to(WT)): sha(p.read_bytes()) for p in (native_path, runtime_path)},
           'changedRows': changes, 'bundleFiles': len(raws), 'runtimeRows': len(runtime['files']),
           'nativeAllowed': source['nativeAllowed'], 'formal': source['formal'],
           'boundary': 'isolated source-only WIP; F5 pending; no installed bootstrap, full matrix/CI/native/staging/formal/deploy acceptance'}
(OUT/'F1-F4-pins-receipt.json').write_bytes(encode(receipt))
print(json.dumps(receipt))
