#!/usr/bin/env python3
"""Map authorized preserved native objects without changing any worktree index."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
MAIN = Path('/home/chenkuichen/app/jcv-podcast')
K2 = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
P = ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-K2-core-proof-final-proposal'
CONTROLLER = Path(__file__).resolve().parent
OUT = CONTROLLER / 'attempt-002'
OUT.mkdir(exist_ok=False)
PLAN = P / 'controller-user-approved'
PARENT = '8f2a63807e4db6923177219adc2076829678c5a0'
BRANCH = 'p3/calendar-core-proof-final-20261025'
REF = 'refs/heads/' + BRANCH
counter = 0

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def stamp():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')

def run(args, *, cwd=ROOT, data=None, env=None, allowed=(0,)):
    global counter
    counter += 1
    stem = OUT / f'{counter:03d}'
    started, ns = stamp(), time.time_ns()
    proc = subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.PIPE if data is not None else subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    stdout, stderr = proc.communicate(data)
    Path(str(stem) + '.stdout').write_bytes(stdout)
    Path(str(stem) + '.stderr').write_bytes(stderr)
    dump(Path(str(stem) + '.json'), {'argv': args, 'cwd': str(cwd), 'pid': proc.pid,
        'start_utc': started, 'start_ns': ns, 'end_utc': stamp(), 'end_ns': time.time_ns(),
        'exit': proc.returncode, 'stdin_bytes': len(data) if data is not None else 0,
        'stdin_sha256': sha(data) if data is not None else None,
        'stdout_bytes': len(stdout), 'stdout_sha256': sha(stdout),
        'stderr_bytes': len(stderr), 'stderr_sha256': sha(stderr),
        'temporary_index_only': bool(env and env.get('GIT_INDEX_FILE'))})
    assert proc.returncode in allowed, (args, proc.returncode, stderr.decode(errors='replace'))
    return stdout

def git(*args, **kw):
    return run(['git', *args], **kw)

def protected():
    result = {}
    for name, path in [('Root', ROOT), ('K2', K2), ('main', MAIN)]:
        result[name + '_HEAD'] = git('rev-parse', 'HEAD', cwd=path).decode().strip()
        if name != 'main':
            ip = Path(git('rev-parse', '--git-path', 'index', cwd=path).decode().strip())
            if not ip.is_absolute():
                ip = path / ip
            result[name + '_index_sha256'] = sha(ip.read_bytes())
    return result

def pin(raw, row, prefix=''):
    assert len(raw) == row[prefix + 'bytes'], row
    assert sha(raw) == row[prefix + 'sha256'], row

assert not (CONTROLLER / 'release.json').exists(), 'single seed build only'
mapping = json.loads((PLAN / 'input-mapping.json').read_text())
closure = json.loads((PLAN / 'proof-view-closure.json').read_text())
delivery = json.loads((PLAN / 'reference-delivery-map.json').read_text())
original = json.loads((P / 'input-pins.json').read_text())
assert mapping['approved_parent']['commit'] == PARENT == closure['parent_commit']
assert sha((P / 'work-order.md').read_bytes()) == '16ef7752c4d4d70350fa9e7427d94eb3bbab9b8fee087b3a3c72960c519359b6'
assert sha((P / 'input-pins.json').read_bytes()) == 'b067c183cddcf8a0d975e85f4eb32ca8dbccb524e5f991e99d12ef4da15743fc'
assert sha((PLAN / 'user-approval.json').read_bytes()) == '9b66493b40478870c22634bd32f4eae0f2ed632cca36e6f8b39985042993ee59'
before = protected()
assert before == {'Root_HEAD':'84ee22d780edcc1f1f0a15dc93d5d7c6d4645458',
 'Root_index_sha256':'03a7ed158ebaf40b00a35ee843d9cc5fa2f9d94114db189bcf5cb8c8d5c4dccb',
 'K2_HEAD':PARENT,'K2_index_sha256':'610f50df9a024988de2b31c3a2923dae8787c64d38395e8f478fe48b20a11a66',
 'main_HEAD':'61be6aef29358dc57aba4f2d418f32c22cb59350'}, before
assert git('rev-parse', PARENT + '^{tree}').decode().strip() == mapping['approved_parent']['tree']
assert not git('for-each-ref', '--format=%(refname)', REF).strip(), 'existing local ref'
assert not git('ls-remote', '--heads', 'origin', REF).strip(), 'existing remote ref'
for row in closure['original_catalog20_exact']:
    raw = git('show', PARENT + ':' + row['path'])
    pin(raw, row)
    assert git('rev-parse', PARENT + ':' + row['path']).decode().strip() == row['git_blob']
refs = {r['path']: r for r in delivery['references']}
doc_rows = []
for path in delivery['recommended_seed_readonly_docs']:
    raw = (ROOT / path).read_bytes()
    row = refs.get(path)
    if row:
        pin(raw, row)
    else:
        assert path in [str((P / 'work-order.md').relative_to(ROOT)), str((P / 'input-pins.json').relative_to(ROOT))]
    doc_rows.append({'path':path, 'bytes':len(raw), 'sha256':sha(raw), 'raw':raw})
assert len(doc_rows) == 14 and sum(r['bytes'] for r in doc_rows) == 72240
source_rows = mapping['native_three_inputs']
assert len(source_rows) == 3
for row in source_rows:
    raw = (ROOT / row['source_artifact']).read_bytes()
    pin(raw, row, 'source_')
    assert hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest() == row['native_blob_id']
    if row['new_product_path'].endswith('/calendar-source-binding.test.mjs'):
        assert len(raw[18411:]) == 15221 and sha(raw[18411:]) == 'a178e2ce214bc0ec9466760aadf1e6dd5be25f59070e9d6ac6a821f700014d2a'
    oid = git('hash-object', '-w', '--stdin', data=raw).decode().strip()
    assert oid == row['native_blob_id']
for row in doc_rows:
    row['git_blob'] = git('hash-object', '-w', '--stdin', data=row['raw']).decode().strip()
fd, idx = tempfile.mkstemp(prefix='jcv-core-proof-seed-')
os.close(fd)
os.unlink(idx)
env = dict(os.environ, GIT_INDEX_FILE=idx)
try:
    git('read-tree', PARENT, env=env)
    for row in source_rows:
        git('update-index', '--add', '--cacheinfo', '100644', row['native_blob_id'], row['new_product_path'], env=env)
    for row in doc_rows:
        git('update-index', '--add', '--cacheinfo', '100644', row['git_blob'], row['path'], env=env)
    tree = git('write-tree', env=env).decode().strip()
    expected = {r['new_product_path'] for r in source_rows} | {r['path'] for r in doc_rows}
    changed = set(git('diff', '--name-only', PARENT, tree, '--').decode().splitlines())
    assert changed == expected and len(changed) == 17, changed ^ expected
    for row in closure['planned_candidate_effective20']:
        raw = git('show', tree + ':' + row['path'])
        pin(raw, row)
        assert git('rev-parse', tree + ':' + row['path']).decode().strip() == row['git_blob']
    for row in delivery['references']:
        if row['author_required_full_text']:
            pin(git('show', tree + ':' + row['path']), row)
    seed = git('commit-tree', tree, '-p', PARENT, '-m',
        'Seed user-approved calendar three-file review inputs and exact readonly authorities').decode().strip()
    git('update-ref', REF, seed, '0' * 40)
    git('push', 'origin', seed + ':' + REF)
    remote = git('ls-remote', '--heads', 'origin', REF).decode()
    assert remote == seed + '\t' + REF + '\n'
    after = protected()
    assert after == before
    public_docs = [{k:v for k,v in r.items() if k != 'raw'} for r in doc_rows]
    result = {'schema':'K2-core-user-approved-native-candidate-seed/v1','at_utc':stamp(),
      'decision':'CANDIDATE_INPUT_ONLY_NOT_SOURCE_ACCEPTANCE','seed':seed,'tree':tree,'branch':BRANCH,'parent':PARENT,
      'mapped_native_three':source_rows,'exact_readonly_authority_docs':public_docs,
      'readonly_original_other17_closure_exact':True,'twenty_required_authorities_available_full_exact_in_seed':True,
      'protected_U2_suffix_exact':True,'changed_paths':sorted(changed),'native_remote_readback':remote,
      'before':before,'after':after,'all3HEAD2index_preserved':True,'new_worktrees':0,'product_hand_edits':0,
      'product_tests':0,'physical_adoption':False,'source_accepted':False,'all_final_gates_held':True}
    dump(CONTROLLER / 'release.json', result)
    dump(PLAN / 'actual-core-seed-receipt.json', {k:v for k,v in result.items() if k not in ['mapped_native_three','before','after','changed_paths']})
    print(json.dumps({'seed':seed,'tree':tree,'branch':BRANCH,'changed_paths':len(changed),'three_native_exact':True,
       'fourteen_metadata_bytes':72240,'all3HEAD2index_preserved':True,'source_accepted':False},ensure_ascii=False))
finally:
    if os.path.exists(idx):
        os.unlink(idx)
