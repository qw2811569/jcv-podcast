#!/usr/bin/env python3
"""Root-provided Cloud seed bootstrap: only the exact raw ignore rule is written."""
import argparse, hashlib, importlib.util, json, os, stat
from pathlib import Path

p = argparse.ArgumentParser(allow_abbrev=False)
p.add_argument('--manifest', required=True)
p.add_argument('--manifest-sha256', required=True)
a = p.parse_args()
here = Path(__file__).resolve().parent
controller = here / 'node-source-capture-v2.1.py'
assert hashlib.sha256(controller.read_bytes()).hexdigest() == '949b2ded0a9678cd9cf6b5de0b4cb57b02ff41d1f8f4bc88a9cefd9fed1d669f'
spec = importlib.util.spec_from_file_location('capture_v2', controller)
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)
conf, _ = c.manifest(a)
root = Path(c.git('rev-parse', '--show-toplevel').decode().strip()).resolve()
assert Path.cwd().resolve() == root
assert not c.git('ls-files', '--cached', '-z', '--', conf['unit'] + '/raw/')
assert not c.git('ls-tree', '-r', '--name-only', '-z', conf['dependency_ref'], '--', conf['unit'] + '/raw/')
c.staged(conf)
target = Path(c.git('rev-parse', '--git-path', 'info/exclude').decode().strip())
if not target.is_absolute():
 target = root / target
assert target.parent.is_dir() and not target.is_symlink()
fd = os.open(target, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
with os.fdopen(fd, 'r+b') as f:
 assert stat.S_ISREG(os.fstat(f.fileno()).st_mode)
 before = f.read()
 rule = ('/' + conf['unit'] + '/raw/').encode()
 if rule not in before.splitlines():
  f.write((b'' if not before or before.endswith(b'\n') else b'\n') + rule + b'\n')
  f.flush()
  os.fsync(f.fileno())
 f.seek(0)
 after = f.read()
gate = c.raw_gate(conf)
print(json.dumps({'status':'ROOT_SEED_RAW_EXCLUDE_READY', 'unit':conf['unit'], 'rule':rule.decode(), 'exclude_before_sha256':c.sha(before), 'exclude_after_sha256':c.sha(after), 'gate':gate, 'product_executions':0, 'models':0, 'refs_or_index_written':False}))
