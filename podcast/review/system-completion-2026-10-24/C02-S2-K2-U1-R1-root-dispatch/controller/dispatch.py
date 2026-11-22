"""Single Root-released U1-R1 native Cloud task; explicit readback/collect only."""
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
BRANCH = 'p3/calendar-normal-k2-20261024'
SEED = '74749ef36a3e4c31b74999f7401c950c12749668'
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
ENV = '6ad1968ccfd48191988f35f28ba7b8a8'
RELEASE_SHA = '3087eee23e445c12ce13ece9cea2ebf09e694ab6f5b30e3956994f8b66e8b61a'
PROMPT = WT / B / 'C02-S2-K2-U1-R1-work-order/author-prompt.md'


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def dump(name, value):
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def capture(name, argv, stdout_name=None, prompt_arg=False):
    started = now()
    try:
        done = subprocess.run(argv, cwd=WT, capture_output=True, timeout=60)
        stdout, stderr, code = done.stdout, done.stderr, done.returncode
    except subprocess.TimeoutExpired as error:
        stdout, stderr, code = error.stdout or b'', error.stderr or b'', 124
    stdout_path = OUT / (stdout_name or name + '.stdout')
    stderr_path = OUT / (name + '.stderr')
    stdout_path.write_bytes(stdout)
    stderr_path.write_bytes(stderr)
    recorded_argv = argv[:]
    if prompt_arg:
        recorded_argv[-1] = '<exact prompt bytes in ' + str(PROMPT) + '>'
    receipt = {
        'started_at': started, 'finished_at': now(), 'cwd': str(WT),
        'argv': recorded_argv, 'exit': code,
        'stdout_path': str(stdout_path), 'stderr_path': str(stderr_path),
        'stdout_sha256': sha(stdout), 'stderr_sha256': sha(stderr),
    }
    if prompt_arg:
        receipt['actual_prompt'] = {'path': str(PROMPT), 'bytes': PROMPT.stat().st_size, 'sha256': sha(PROMPT.read_bytes())}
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
    assert subprocess.check_output(['git', 'diff', '--name-only'], cwd=WT) == b''
    assert subprocess.check_output(['git', 'diff', '--cached', '--name-only'], cwd=WT) == b''
    assert subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT).decode().strip() == BASE
    shared = json.loads(results['shared-context-submit'])
    assert shared['status'] == 'PASS'
    assert shared['revision'] == release['shared_context']['revision']
    assert shared['stateSha256'] == release['shared_context']['stateSha256']
    prompt = PROMPT.read_text()
    begin, end = '<!-- JCV_SHARED_CONTEXT_BEGIN -->', '<!-- JCV_SHARED_CONTEXT_END -->'
    context = prompt[prompt.index(begin):prompt.index(end) + len(end)]
    lines = context.splitlines()
    runtime = [line for line in lines if line.startswith('本次 launcher：physical cwd=')]
    assert len(runtime) == 1
    context = '\n'.join(line for line in lines if line != runtime[0]) + '\n'
    assert context == Path('/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md').read_text()
    env_proof_path = ROOT / B / 'C02-S2-K2-U1-root-dispatch/controller/dispatch.json'
    env_proof = json.loads(env_proof_path.read_text())
    assert env_proof['environment_id'] == ENV
    receipt = {
        'schema': 'k2-u1-r1-native-cloud-preflight/v1', 'at': now(), 'status': 'PASS',
        'host': socket.getfqdn(), 'physical_root': str(WT.resolve()),
        'repo': 'qw2811569/jcv-podcast', 'branch': BRANCH, 'seed': SEED,
        'environment_id': ENV, 'environment_source': str(env_proof_path),
        'environment_source_sha256': sha(env_proof_path.read_bytes()),
        'shared_context': shared, 'exact_current_context_in_prompt': True,
        'codex_binary': shutil.which('codex'),
        'entrypoint': 'existing P3 dispatch.py native codex cloud exec pattern',
        'model_calls_before_submit': 0, 'controller_product_authorship': False,
    }
    dump('preflight.json', receipt)
    return receipt


def submit():
    assert not (OUT / 'dispatch.json').exists(), 'Existing dispatch: recover only; never resubmit'
    release_path = OUT / 'root-submit-release.json'
    raw = release_path.read_bytes()
    assert sha(raw) == RELEASE_SHA
    release = json.loads(raw)
    assert release['approved'] is True and release['decision'] == 'SUBMIT_RELEASE'
    assert release['seed'] == SEED and release['branch'] == BRANCH
    assert release['required_count'] == 170 and release['native_count'] == 2
    assert release['author_attempts'] == 1 and release['author_focused5_runs'] == 1
    assert len(PROMPT.read_bytes()) == 48618 and sha(PROMPT.read_bytes()) == release['prompt']['sha256']
    census = json.loads((OUT / 'prompt-referenced-seed-files.json').read_text())
    assert census['seed'] == SEED and census['required_count'] == 170 and census['missing'] == []
    for row in census['required_seed_files']:
        source = subprocess.check_output(['git', 'show', SEED + ':' + row['path']], cwd=WT)
        assert source == (WT / row['path']).read_bytes()
        assert len(source) == row['bytes'] and sha(source) == row['sha256']
    preflight(release)
    dispatch = {
        'schema': 'p3-system-completion-cloud-dispatch/v1', 'created_at': now(),
        'environment_id': ENV, 'branch': BRANCH, 'source_head': SEED,
        'Root_SUBMIT_RELEASE_sha256': RELEASE_SHA, 'max_targeted_correction_rounds': 1,
        'new_author_attempts': 1, 'automatic_retry': False,
        'tasks': [], 'root_integration': False, 'formal': False,
    }
    dump('dispatch.json', dispatch)
    argv = ['codex', 'cloud', 'exec', '--env', ENV, '--branch', BRANCH, '--attempts', '1', PROMPT.read_text()]
    record, stdout, stderr = capture('calendar-test-k2-u1-r1-submit', argv, prompt_arg=True)
    matches = re.findall(r'https://chatgpt\.com/codex/tasks/(task_[A-Za-z0-9_]+)', (stdout + stderr).decode(errors='replace'))
    task_id = matches[-1] if matches else None
    row = {
        'name': 'calendar-test-k2-u1-r1', 'environment_id': ENV, 'branch': BRANCH,
        'source_head': SEED, 'submitted_at': record['started_at'],
        'prompt_path': str(PROMPT), 'prompt_sha256': sha(PROMPT.read_bytes()),
        'submission_exit': record['exit'], 'task_id': task_id,
        'url': 'https://chatgpt.com/codex/tasks/' + task_id if task_id else None,
        'status': 'submitted' if record['exit'] == 0 and task_id else 'SUBMIT_UNCERTAIN_RECOVER_ONLY_NO_RESUBMIT',
        'accepted': False,
    }
    dispatch['tasks'].append(row)
    dump('dispatch.json', dispatch)
    print(json.dumps(row), flush=True)
    assert record['exit'] == 0 and task_id, 'Submit uncertain: keep raw, no retry or fallback'


def readback():
    dispatch = json.loads((OUT / 'dispatch.json').read_text())
    assert len(dispatch['tasks']) == 1
    row = dispatch['tasks'][0]
    assert row.get('task_id'), 'Recover native identity; never resubmit'
    stamp = dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    receipt, stdout, _ = capture('calendar-test-k2-u1-r1-status-' + stamp, ['codex', 'cloud', 'status', row['task_id']])
    row['last_status'] = {'at': now(), 'exit': receipt['exit'], 'native_stdout': stdout.decode(errors='replace')}
    dump('dispatch.json', dispatch)
    print(json.dumps(row['last_status']), flush=True)


def collect():
    dispatch = json.loads((OUT / 'dispatch.json').read_text())
    assert len(dispatch['tasks']) == 1
    row = dispatch['tasks'][0]
    assert row.get('task_id')
    assert re.match(r'^\[READY\]', row.get('last_status', {}).get('native_stdout', '').strip())
    assert not (OUT / 'native-full.diff').exists(), 'Existing full diff preserved; no duplicate read'
    receipt, raw, _ = capture('native-full', ['codex', 'cloud', 'diff', '--attempt', '1', row['task_id']], stdout_name='native-full.diff')
    row['native_full_diff'] = {'at': now(), 'exit': receipt['exit'], 'path': str(OUT / 'native-full.diff'), 'bytes': len(raw), 'sha256': sha(raw)}
    dump('dispatch.json', dispatch)
    print(json.dumps(row['native_full_diff']), flush=True)
    assert receipt['exit'] == 0, 'Full read failed: original raw preserved; no automatic second read'


if __name__ == '__main__':
    assert len(sys.argv) == 2 and sys.argv[1] in {'submit', 'readback', 'collect'}
    {'submit': submit, 'readback': readback, 'collect': collect}[sys.argv[1]]()
