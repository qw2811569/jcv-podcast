#!/usr/bin/env python3
"""Collect one exact native diff into an isolated Git index; never apply product to main."""
import argparse
import datetime
import hashlib
import json
import os
import subprocess
from pathlib import Path

ROOT = Path('/home/chenkuichen/app/jcv-podcast')
HERE = Path(__file__).resolve().parent
CLI = '/home/chenkuichen/.local/bin/codex'

def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def put(path, value):
    with path.open('x') as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write('\n')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['status', 'diff'])
    parser.add_argument('--unit', required=True)
    parser.add_argument('--reference-recovery', action='store_true')
    args = parser.parse_args()
    out = HERE / 'cloud' / args.unit
    submit = json.loads((out / 'submit-receipt.json').read_bytes())
    if args.reference_recovery:
        assert submit['task_id'] is None
        assert '413 Payload Too Large' in (out / 'submit.stderr').read_text()
        submit = json.loads((out / 'reference-recovery-01/submit-receipt.json').read_bytes())
        assert submit['state'] == 'TASK_CREATED_SOURCE_NOT_ACCEPTED'
        assert submit['source_cap_reset'] is False
    task = submit['task_id']
    assert task
    if args.action == 'status':
        result = subprocess.run([CLI, 'cloud', 'status', task], cwd=ROOT, capture_output=True)
        receipt = {'at_utc': now(), 'task_id': task, 'exit': result.returncode,
                   'stdout': result.stdout.decode(errors='replace'), 'stderr': result.stderr.decode(errors='replace')}
        put(out / ('status-' + datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ') + '.json'), receipt)
        print(json.dumps(receipt, ensure_ascii=False))
        return
    patch = out / 'native.diff'
    assert not patch.exists(), 'Native full diff already collected; reuse the saved original.'
    started = now()
    result = subprocess.run([CLI, 'cloud', 'diff', task], cwd=ROOT, capture_output=True)
    with patch.open('xb') as stream:
        stream.write(result.stdout)
    (out / 'diff.stderr').write_bytes(result.stderr)
    receipt = {'started_at_utc': started, 'completed_at_utc': now(), 'task_id': task,
               'exit': result.returncode, 'bytes': len(result.stdout), 'sha256': sha(result.stdout),
               'full_diff_count': 1, 'source_accepted': False}
    put(out / 'native-diff-receipt.json', receipt)
    assert result.returncode == 0 and result.stdout.startswith(b'diff --git ')
    seed = submit['seed'] if args.reference_recovery else json.loads((out / 'seed.json').read_bytes())['seed']
    index = out / 'candidate.index'
    assert not index.exists()
    env = dict(os.environ, GIT_INDEX_FILE=str(index), GIT_OPTIONAL_LOCKS='0')
    def git(*argv):
        return subprocess.check_output(['git', *argv], cwd=ROOT, env=env)
    git('read-tree', seed)
    git('apply', '--cached', '--check', str(patch))
    git('apply', '--cached', str(patch))
    tree = git('write-tree').decode().strip()
    names = git('diff', '--cached', '--name-only', '-z', seed).decode().strip('\0').split('\0')
    extracted = []
    for name in names:
        assert name and not Path(name).is_absolute() and '..' not in Path(name).parts
        try:
            raw = git('show', tree + ':' + name)
        except subprocess.CalledProcessError:
            extracted.append({'path': name, 'deleted': True})
            continue
        mode_line = git('ls-tree', tree, '--', name).decode().split()[0]
        assert mode_line in ['100644', '100755'], 'Nonregular candidate file: ' + name
        target = out / 'native' / name
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open('xb') as stream:
            stream.write(raw)
        extracted.append({'path': name, 'bytes': len(raw), 'sha256': sha(raw), 'mode': mode_line})
    put(out / 'candidate.json', {'at_utc': now(), 'task_id': task, 'seed': seed, 'tree': tree,
                                 'files': extracted, 'source_accepted': False,
                                 'main_or_existing_worktree_applied': False})
    index.unlink()
    print(json.dumps({'task_id': task, 'tree': tree, 'diff_bytes': len(result.stdout),
                      'files': extracted, 'source_accepted': False}, ensure_ascii=False))

if __name__ == '__main__':
    main()
