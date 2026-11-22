"""Root-released U2/F native Cloud dispatch: exactly two independent attempts."""
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
import datetime as dt
import hashlib
import json
import re
import shutil
import socket
import subprocess
import sys

OUT = Path(__file__).resolve().parent
ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
B = Path('podcast/review/system-completion-2026-10-24')
SEED = 'e18c6d7a6d9860aaa44c66adee1364d325fa56fe'
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
BRANCH = 'p3/calendar-normal-k2-20261024'
ENV = '6ad1968ccfd48191988f35f28ba7b8a8'
RELEASE_SHA = '87bf218c9a475a7d63537c7151019fa4ebfda4899b6aaee4f1aa8ca9708185e1'
OWNERS = ('U2', 'F')


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def dump(name, value):
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def prompt_path(owner):
    return WT / B / 'C02-S2-K2-U2-F-readiness' / (owner + '-author-prompt.md')


def capture(name, argv, prompt_owner=None, stdout_name=None):
    started = now()
    try:
        done = subprocess.run(argv, cwd=WT, capture_output=True, timeout=60)
        stdout, stderr, code = done.stdout, done.stderr, done.returncode
    except subprocess.TimeoutExpired as error:
        stdout, stderr, code = error.stdout or b'', error.stderr or b'', 124
    except OSError as error:
        stdout, stderr, code = b'', str(error).encode(), 125
    stdout_path = OUT / (stdout_name or name + '.stdout')
    stderr_path = OUT / (name + '.stderr')
    stdout_path.write_bytes(stdout)
    stderr_path.write_bytes(stderr)
    recorded = argv[:]
    if prompt_owner:
        recorded[-1] = '<exact prompt in ' + str(prompt_path(prompt_owner)) + '>'
    receipt = {'started_at': started, 'finished_at': now(), 'cwd': str(WT), 'argv': recorded, 'exit': code, 'stdout_path': str(stdout_path), 'stderr_path': str(stderr_path), 'stdout_sha256': sha(stdout), 'stderr_sha256': sha(stderr)}
    if prompt_owner:
        p = prompt_path(prompt_owner)
        receipt['actual_prompt'] = {'path': str(p), 'bytes': p.stat().st_size, 'sha256': sha(p.read_bytes())}
    dump(name + '.json', receipt)
    return receipt, stdout, stderr


def preflight(release):
    results = {}
    for name, argv in [
        ('cloud-baseline-head', ['git', 'rev-parse', 'HEAD']),
        ('cloud-baseline-remote', ['git', 'ls-remote', '--heads', 'origin', BRANCH]),
        ('cloud-baseline-dirty', ['git', 'status', '--porcelain=v2', '--untracked-files=all', '--branch']),
        ('shared-context-submit', ['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check']),
        ('codex-version', ['codex', '--version']),
        ('cloud-list-preflight', ['codex', 'cloud', 'list', '--json']),
    ]:
        record, stdout, _ = capture(name, argv)
        assert record['exit'] == 0, (name, record['exit'])
        results[name] = stdout
    assert results['cloud-baseline-head'].decode().strip() == SEED
    assert results['cloud-baseline-remote'].decode().split() == [SEED, 'refs/heads/' + BRANCH]
    for args in [('diff', '--name-only'), ('diff', '--cached', '--name-only')]:
        assert subprocess.check_output(['git', *args], cwd=WT) == b''
    assert subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT).decode().strip() == BASE
    shared = json.loads(results['shared-context-submit'])
    census = json.loads((OUT / 'prompt-referenced-seed-files.json').read_text())
    assert shared['status'] == 'PASS' and shared['revision'] == release['fresh_shared_context_revision']
    assert shared['stateSha256'] == census['shared_context']['stateSha256']
    current_context = Path('/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md').read_text()
    begin, end = '<!-- JCV_SHARED_CONTEXT_BEGIN -->', '<!-- JCV_SHARED_CONTEXT_END -->'
    exact_runtime = f'本次 launcher：physical cwd={WT.resolve()}；shell hostname={socket.gethostname()}。worker 執行目錄與 write scope 以明確 execution root／manifest 為準；先核對 repo 與 VM metadata，不把共用 facts 當成所在主機身分。'
    for owner in OWNERS:
        text = prompt_path(owner).read_text()
        context = text[text.index(begin):text.index(end) + len(end)]
        lines = context.splitlines()
        assert lines.count(exact_runtime) == 1
        assert '\n'.join(line for line in lines if line != exact_runtime) + '\n' == current_context
    env_path = ROOT / B / 'C02-S2-K2-U1-R1-root-dispatch/controller/dispatch.json'
    assert json.loads(env_path.read_text())['environment_id'] == ENV
    dump('preflight.json', {'schema': 'k2-u2-f-native-cloud-preflight/v1', 'at': now(), 'status': 'PASS', 'host': socket.getfqdn(), 'physical_root': str(WT.resolve()), 'repo': 'qw2811569/jcv-podcast', 'branch': BRANCH, 'seed': SEED, 'environment_id': ENV, 'environment_source': str(env_path), 'environment_source_sha256': sha(env_path.read_bytes()), 'shared_context': shared, 'two_exact_current_contexts': True, 'codex_binary': shutil.which('codex'), 'entrypoint': 'existing P3 dispatch.py native codex cloud exec pattern', 'controller_product_authorship': False, 'controller_tests': 0})


def submit_one(owner):
    p = prompt_path(owner)
    argv = ['codex', 'cloud', 'exec', '--env', ENV, '--branch', BRANCH, '--attempts', '1', p.read_text()]
    record, stdout, stderr = capture('calendar-test-k2-' + owner.lower() + '-submit', argv, prompt_owner=owner)
    ids = re.findall(r'https://chatgpt\.com/codex/tasks/(task_[A-Za-z0-9_]+)', (stdout + stderr).decode(errors='replace'))
    task_id = ids[-1] if ids else None
    return {'owner': owner, 'name': 'calendar-test-k2-' + owner.lower(), 'environment_id': ENV, 'branch': BRANCH, 'source_head': SEED, 'submitted_at': record['started_at'], 'submission_exit': record['exit'], 'prompt_path': str(p), 'prompt_bytes': p.stat().st_size, 'prompt_sha256': sha(p.read_bytes()), 'task_id': task_id, 'url': 'https://chatgpt.com/codex/tasks/' + task_id if task_id else None, 'status': 'submitted' if record['exit'] == 0 and task_id else 'SUBMIT_UNCERTAIN_RECOVER_ONLY_NO_RESUBMIT', 'accepted': False}


def submit():
    assert not (OUT / 'dispatch.json').exists(), 'Existing dispatch: recover only; never resubmit'
    release_raw = (OUT / 'root-submit-release.json').read_bytes()
    assert len(release_raw) == 2476 and sha(release_raw) == RELEASE_SHA
    release = json.loads(release_raw)
    assert release['decision'] == 'SUBMIT_RELEASE' and release['approved'] is True
    assert release['seed'] == SEED and release['required_count'] == 233 and release['native_count'] == 49
    for owner in OWNERS:
        row = release['prompts'][owner]
        raw = prompt_path(owner).read_bytes()
        assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
        assert release['author_tickets'][owner]['attempts'] == 1
    census = json.loads((OUT / 'prompt-referenced-seed-files.json').read_text())
    assert census['seed'] == SEED and census['required_count'] == 233 and census['missing'] == []
    for row in census['required_seed_files']:
        raw = subprocess.check_output(['git', 'show', SEED + ':' + row['path']], cwd=WT)
        assert raw == (WT / row['path']).read_bytes()
        assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
    preflight(release)
    dispatch = {'schema': 'p3-system-completion-cloud-dispatch/v1', 'created_at': now(), 'environment_id': ENV, 'branch': BRANCH, 'source_head': SEED, 'Root_SUBMIT_RELEASE_sha256': RELEASE_SHA, 'planned_owners': list(OWNERS), 'attempts_per_owner': 1, 'automatic_retry': False, 'tasks': [], 'source_accepted': False, 'root_integration': False, 'formal': False}
    dump('dispatch.json', dispatch)
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = {pool.submit(submit_one, owner): owner for owner in OWNERS}
        for future in as_completed(futures):
            row = future.result()
            dispatch['tasks'].append(row)
            dispatch['tasks'].sort(key=lambda item: OWNERS.index(item['owner']))
            dump('dispatch.json', dispatch)
            print(json.dumps(row), flush=True)
    assert len(dispatch['tasks']) == 2 and all(row['submission_exit'] == 0 and row['task_id'] for row in dispatch['tasks']), 'Submission uncertain; preserve raw and recover, no retry'


def readback():
    dispatch = json.loads((OUT / 'dispatch.json').read_text())
    assert len(dispatch['tasks']) == 2 and all(row.get('task_id') for row in dispatch['tasks'])
    stamp = dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = {pool.submit(capture, row['name'] + '-status-' + stamp, ['codex', 'cloud', 'status', row['task_id']]): row for row in dispatch['tasks']}
        for future in as_completed(jobs):
            row = jobs[future]
            receipt, stdout, _ = future.result()
            row['last_status'] = {'at': now(), 'exit': receipt['exit'], 'native_stdout': stdout.decode(errors='replace')}
            dump('dispatch.json', dispatch)
            print(json.dumps({'owner': row['owner'], **row['last_status']}), flush=True)


def collect(owner):
    dispatch = json.loads((OUT / 'dispatch.json').read_text())
    row = next(item for item in dispatch['tasks'] if item['owner'] == owner)
    assert re.match(r'^\[READY\]', row.get('last_status', {}).get('native_stdout', '').strip())
    filename = owner.lower() + '-native-full.diff'
    assert not (OUT / filename).exists(), 'Existing full diff: preserve, no second read'
    receipt, raw, _ = capture(owner.lower() + '-native-full', ['codex', 'cloud', 'diff', '--attempt', '1', row['task_id']], stdout_name=filename)
    row['native_full_diff'] = {'at': now(), 'exit': receipt['exit'], 'path': str(OUT / filename), 'bytes': len(raw), 'sha256': sha(raw)}
    dump('dispatch.json', dispatch)
    print(json.dumps({'owner': owner, **row['native_full_diff']}), flush=True)
    assert receipt['exit'] == 0, 'Native full failed: raw preserved, no retry'


if __name__ == '__main__':
    assert len(sys.argv) in (2, 3)
    mode = sys.argv[1]
    if mode == 'collect':
        assert len(sys.argv) == 3 and sys.argv[2] in OWNERS
        collect(sys.argv[2])
    else:
        assert len(sys.argv) == 2 and mode in ('submit', 'readback')
        {'submit': submit, 'readback': readback}[mode]()
