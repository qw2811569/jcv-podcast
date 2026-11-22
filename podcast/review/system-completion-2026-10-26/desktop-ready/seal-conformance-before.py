#!/usr/bin/env python3
"""Root mechanically pins two rejected products per before tree; never adopts them."""
import hashlib, importlib.util, json, os
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('root_dispatch', HERE / 'dispatch-cloud.py')
d = importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
units = {
 'desktop-k-contract-tests': [
  ('podcast/tools/lib/podcast-native-writer.mjs', '79ed7d88766a5bbde0e3288a1ef7a911c004b5d9092dff3e97fb8f40927a67b5'),
  ('podcast/tools/lib/podcast-native-json.mjs', '33f2029c4af69fe37d834053308f73a301cd401409ef391dd19f1218b6fef044')],
 'desktop-raw-contract-tests': [
  ('podcast/tools/podcast-apps-transport.py', 'd722e6edc592cbc4f0f4d1ad8c641bfbb60a527f5910e851bb18cc91e8badb4d'),
  ('podcast/tools/podcast-apps-transport.README.md', '318ae49feacf5174a34357d89e09877e16aa631af4a245121faea5c0ddf9d78c')]
}
before = d.protected()
for unit, files in units.items():
 out = HERE / 'cloud' / unit
 out.mkdir(exist_ok=True)
 assert not (out / 'before-selection.json').exists(), 'Before tree already sealed.'
 index = out / 'before.index'
 assert not index.exists()
 env = dict(d.ENV, GIT_INDEX_FILE=str(index))
 d.git('read-tree', BASE, env=env)
 rows = []
 for path, expected in files:
  if unit == 'desktop-k-contract-tests':
   source = HERE / 'cloud/desktop-writer-kernel/native-event-recovery/offline-recovered/source' / path
   raw = source.read_bytes()
  else:
   raw = d.git('show', '46917dca55889733fea82f640b00318207417844:' + path)
  assert d.sha(raw) == expected
  oid = d.git('hash-object', '-w', '--stdin', stdin=raw).decode().strip()
  d.git('update-index', '--add', '--cacheinfo', '100644', oid, path, env=env)
  rows.append({'path':path, 'bytes':len(raw), 'sha256':expected, 'blob':oid, 'source_accepted':False})
 tree = d.git('write-tree', env=env).decode().strip()
 changed = d.git('diff-tree', '-r', '--no-commit-id', '--name-only', BASE, tree).decode().splitlines()
 assert sorted(changed) == sorted(p for p, _ in files)
 commit = d.git('commit-tree', tree, '-p', BASE, stdin=('chore(podcast): pin rejected before products for ' + unit + '\n').encode()).decode().strip()
 ref = 'refs/archive/p3-' + unit + '-before-20261027'
 d.git('update-ref', ref, commit, '0' * 40)
 assert d.protected() == before
 d.put(out / 'before-selection.json', {'at_utc':d.now(), 'unit':unit, 'base':BASE, 'commit':commit, 'tree':tree, 'ref':ref, 'products':rows, 'old_selftests_in_execution_tree':False, 'source_accepted':False, 'whole_worktree_copies':0, 'protected_same':True})
 index.unlink()
 print(json.dumps({'unit':unit, 'before_commit':commit, 'tree':tree}))
