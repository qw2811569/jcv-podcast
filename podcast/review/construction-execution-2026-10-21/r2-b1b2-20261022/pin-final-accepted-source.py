"""Root-only review receipt tool: repin the exact accepted isolated source."""
from pathlib import Path
import datetime
import hashlib
import importlib.util
import json
import subprocess

MAIN = Path('/home/chenkuichen/app/jcv-podcast')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
ROOT = WT / 'scripts/friday-operator'
OUT = Path(__file__).resolve().parent
EXPECTED = {
    'native_entry.py': '001ab9274bd9900d328248c604b2411f8762edae93888b2f7d5790aad593369a',
    'native_adapter.py': 'ce844b95c67a3dd2840115038edfd137d35847930c52b43393dee63c370374e6',
    'native_capture.py': 'f6916b61ea18279d1247f5624cc1c0325f46f49eb92439cc9ac703994535f47d',
    'native_trust.py': 'a8ab76059ee7192b85d708d0e00b6ba70c31a2587eecdc8f9187474964e74b4d',
    'native_transaction.py': '9c4e919e15cbd090ac022a073c6702f6e9a9bcc9bf72e95372d57059869c935e',
    'native_systemd.py': '20e345f351c9377eb5d4cfdbbfcf18de4963292d6fe09c96d9f988431fc21c89',
}
sha = lambda raw: hashlib.sha256(raw).hexdigest()
encode = lambda value: (json.dumps(value, indent=2) + '\n').encode()
current = {name: (ROOT/name).read_bytes() for name in EXPECTED}
assert {name: sha(raw) for name, raw in current.items()} == EXPECTED
pi = (OUT/'pi-F5-C1-capacity/review.md').read_bytes()
assert sha(pi) == 'b1cde9e0d8c9b41e1daa0ea8d86af40b60332b02fe2f2df8cd40e22ee054d6b0'
review_path = 'podcast/review/construction-cloud-2026-10-22/independent-F5-C1-capacity-final-review.md'
review_commit = '7205e6f001a3d5654af12b66cd2d87be3cee2d17'
claude = subprocess.check_output(['git', 'show', review_commit+':'+review_path], cwd=WT)
assert sha(claude) == '61166bce536fce10801e57d7544c14cefdc6a0aea869ab6c98247352fc585d86'
assert (WT/review_path).read_bytes() == claude
assert b'ACCEPT_NARROW_C1_SOURCE' in pi and b'ACCEPT_NARROW_C1_SOURCE' in claude
model = json.loads((OUT/'independent-C1-capacity-post-report-model.json').read_bytes())
assert model['reviewCommit'] == review_commit and model['environmentKind'] == 'anthropic_cloud'
assert model['lastServedModel'] == 'claude-opus-5-5' and model['noLocalInference'] is True
original = (ROOT/'SOURCE.json').read_bytes()
assert sha(original) == '6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae'
source = json.loads(original)
assert source['nativeAllowed'] is False and source['formal'] is False and source['sourceFiles'] == 28
native_path = ROOT/'NATIVE-SOURCE.json'
runtime_path = WT/'deploy/vm-runtime-manifest.json'
before = {str(p.relative_to(WT)): sha(p.read_bytes()) for p in (native_path, runtime_path)}
native = json.loads(native_path.read_bytes())
assert {row['path'] for row in native['files']} == set(EXPECTED)
for row in native['files']:
    raw = current[row['path']]
    row.update(bytes=len(raw), sha256=sha(raw))
native_raw = encode(native)
raws = {'SOURCE.json': original, 'NATIVE-SOURCE.json': native_raw, **current}
for row in source['files']:
    raw = (ROOT/'source'/row['path']).read_bytes()
    assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
    raws['source/'+row['path']] = raw
spec = importlib.util.spec_from_file_location('root_final_pin_entry', ROOT/'native_entry.py')
entry = importlib.util.module_from_spec(spec)
spec.loader.exec_module(entry)
entry.validate_bundle(raws)
runtime = json.loads(runtime_path.read_bytes())
assert len(runtime['files']) == len({row['path'] for row in runtime['files']}) == 507
allowed = {'scripts/friday-operator/'+name for name in
           ('NATIVE-SOURCE.json', 'native_capture.py', 'native_trust.py', 'native_systemd.py')}
changes = []
for row in runtime['files']:
    raw = native_raw if row['path'] == 'scripts/friday-operator/NATIVE-SOURCE.json' else (WT/row['path']).read_bytes()
    digest = sha(raw)
    if digest != row['sha256']:
        assert row['path'] in allowed, row['path']
        changes.append({'path': row['path'], 'old': row['sha256'], 'new': digest})
        row['sha256'] = digest
assert {row['path'] for row in changes} == allowed
assert len(raws) == 36
runtime_raw = encode(runtime)
assert not (OUT/'final-accepted-pins-receipt.json').exists()
native_path.write_bytes(native_raw)
runtime_path.write_bytes(runtime_raw)
entry.validate_bundle({**raws, 'NATIVE-SOURCE.json': native_path.read_bytes()})
for row in runtime['files']:
    assert sha((WT/row['path']).read_bytes()) == row['sha256'], row['path']
assert {name: sha((ROOT/name).read_bytes()) for name in EXPECTED} == EXPECTED
assert (ROOT/'SOURCE.json').read_bytes() == original
receipt = {
    'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'status': 'PASS_LOCAL_ACCEPTED_FINAL_PIN_CLOSURE',
    'reviewCommit': review_commit,
    'piReviewSha256': sha(pi), 'claudeReviewSha256': sha(claude),
    'source': EXPECTED, 'before': before,
    'after': {str(p.relative_to(WT)): sha(p.read_bytes()) for p in (native_path, runtime_path)},
    'changedRows': changes, 'bundleFiles': len(raws), 'runtimeRows': len(runtime['files']),
    'nativeAllowed': source['nativeAllowed'], 'formal': source['formal'],
    'boundary': 'accepted source and local pin closure; not complete matrix, CI, installed bootstrap or native acceptance',
}
with (OUT/'final-accepted-pins-receipt.json').open('xb') as stream:
    stream.write(encode(receipt))
print(json.dumps(receipt))
