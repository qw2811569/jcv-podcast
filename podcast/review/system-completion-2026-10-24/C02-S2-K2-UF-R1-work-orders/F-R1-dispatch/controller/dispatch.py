"""Original F unique R1 native ticket: one submit, one full, no apply/test."""
from pathlib import Path
import datetime as dt
import hashlib
import json
import re
import socket
import subprocess
import sys

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
OUT = Path(__file__).resolve().parent
PKG = OUT.parent
B = Path('podcast/review/system-completion-2026-10-24')
VS = ROOT / B / 'C02-S2-VS-candidate-dispatch/controller'
SEED = '8f2a63807e4db6923177219adc2076829678c5a0'
INDEX = 'd586fca55c054db61c0e23c8b819dc100d4788e4'
ENV = '6ad1968ccfd48191988f35f28ba7b8a8'
BRANCH = 'p3/calendar-normal-k2-20261024'
RELEASE_SHA = 'aef62b1c0a939a9af63e07348b1546ef9b65fac069085fd392eb4bf2b975e2cd'


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def read(path):
    return json.loads(path.read_text())


def dump(name, value, exclusive=False):
    p = OUT / name
    if exclusive:
        assert not p.exists(), 'Original receipt/marker exists; do not retry'
    p.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def git(*args, cwd=WT):
    return subprocess.check_output(['git', *args], cwd=cwd)


def capture(name, argv, prompt=False, stdout_name=None):
    assert not (OUT / (name + '.json')).exists(), 'Preserve original native receipt'
    actual_argv = list(argv)
    if prompt:
        raw = (PKG / 'author-prompt.md').read_bytes()
        assert argv[-1].encode() == raw
        dump(name + '.argv.json', {'argv': actual_argv, 'cwd': str(WT), 'prompt_argument_utf8_bytes': len(raw), 'prompt_argument_utf8_sha256': sha(raw)}, exclusive=True)
    start = now()
    try:
        done = subprocess.run(actual_argv, cwd=WT, capture_output=True, timeout=60)
        stdout, stderr, code = done.stdout, done.stderr, done.returncode
    except subprocess.TimeoutExpired as e:
        stdout, stderr, code = e.stdout or b'', e.stderr or b'', 124
    except OSError as e:
        stdout, stderr, code = b'', str(e).encode(), 125
    stdout_path = OUT / (stdout_name or name + '.stdout')
    stderr_path = OUT / (name + '.stderr')
    assert not stdout_path.exists() and not stderr_path.exists()
    stdout_path.write_bytes(stdout); stderr_path.write_bytes(stderr)
    recorded = actual_argv[:-1] + ['<exact full UTF8 prompt in companion argv.json>'] if prompt else actual_argv
    result = {'started_at': start, 'finished_at': now(), 'cwd': str(WT), 'argv': recorded, 'exit': code, 'stdout_path': str(stdout_path), 'stdout_bytes': len(stdout), 'stdout_sha256': sha(stdout), 'stderr_path': str(stderr_path), 'stderr_bytes': len(stderr), 'stderr_sha256': sha(stderr)}
    if prompt:
        p = OUT / (name + '.argv.json')
        result['exact_complete_argv'] = {'path': str(p), 'bytes': p.stat().st_size, 'sha256': sha(p.read_bytes())}
    dump(name + '.json', result, exclusive=True)
    return result, stdout, stderr


def preflight(release):
    results = {}
    for name, argv in [
        ('baseline-head', ['git', 'rev-parse', 'HEAD']),
        ('baseline-tree', ['git', 'rev-parse', 'HEAD^{tree}']),
        ('baseline-remote', ['git', 'ls-remote', '--heads', 'origin', BRANCH]),
        ('baseline-dirty', ['git', 'status', '--porcelain=v2', '--untracked-files=all', '--branch']),
        ('shared-context', ['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check']),
        ('codex-version', ['codex', '--version']),
        ('native-cloud-list', ['codex', 'cloud', 'list', '--json']),
    ]:
        rec, out, _ = capture(name, argv)
        assert rec['exit'] == 0, name
        results[name] = out
    assert results['baseline-head'].decode().strip() == SEED
    assert results['baseline-tree'].decode().strip() == release['seed_tree']
    assert results['baseline-remote'].decode().split() == [SEED, 'refs/heads/' + BRANCH]
    assert subprocess.run(['git', 'diff', '--cached', '--quiet', INDEX], cwd=WT).returncode == 0
    assert git('diff', '--name-only') == b''
    assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == release['Root_HEAD']
    assert git('rev-parse', 'HEAD', cwd=Path('/home/chenkuichen/app/jcv-podcast')).decode().strip() == release['main_HEAD']
    shared = json.loads(results['shared-context'])
    assert shared['status'] == 'PASS' and shared['revision'] == release['shared_context']['revision']
    assert shared['stateSha256'] == release['shared_context']['stateSha256']
    current = Path('/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md').read_text()
    prompt = (PKG / 'author-prompt.md').read_text()
    begin, end = '<!-- JCV_SHARED_CONTEXT_BEGIN -->', '<!-- JCV_SHARED_CONTEXT_END -->'
    context = prompt[prompt.index(begin):prompt.index(end) + len(end)].splitlines()
    runtime = f'本次 launcher：physical cwd={WT.resolve()}；shell hostname={socket.gethostname()}。worker 執行目錄與 write scope 以明確 execution root／manifest 為準；先核對 repo 與 VM metadata，不把共用 facts 當成所在主機身分。'
    assert context.count(runtime) == 1 and '\n'.join(l for l in context if l != runtime) + '\n' == current
    census = read(VS / 'prompt-referenced-seed-files.json')
    rows = census['required_seed_files']
    assert len(rows) == 539 and census['seed'] == SEED
    overlay = {r['path']: r for r in read(VS / 'candidate-recovery-ledger.json')['combined_native_files']}
    assert len(overlay) == 87
    batch_start = now()
    command = ['git', 'cat-file', '--batch']
    batch = subprocess.run(command, cwd=WT, input=''.join(SEED + ':' + r['path'] + '\n' for r in rows).encode(), capture_output=True, check=True)
    pos = 0
    for row in rows:
        n = batch.stdout.index(b'\n', pos)
        oid, kind, size = batch.stdout[pos:n].decode().split()
        size = int(size); raw = batch.stdout[n + 1:n + 1 + size]
        assert kind == 'blob' and oid == row['git_blob'] and (len(raw), sha(raw)) == (row['bytes'], row['sha256'])
        assert batch.stdout[n + 1 + size:n + 2 + size] == b'\n'
        pos = n + 2 + size
        physical = (WT / row['path']).read_bytes(); expected = overlay.get(row['path'], row)
        assert (len(physical), sha(physical)) == (expected['bytes'], expected['sha256'])
    assert pos == len(batch.stdout)
    for row in overlay.values():
        d = (WT / row['path']).read_bytes()
        assert (len(d), sha(d)) == (row['bytes'], row['sha256']) and git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
    fence_path = 'podcast/tools/calendar-source-binding-fence.integration.test.mjs'
    fence = (WT / fence_path).read_bytes()
    assert len(fence) == 19979 and sha(fence) == 'b94aaded40e2ce1c8fc1691e34ff5ce245e73e3e13c82b7d8bc542202001f7bb'
    assert fence == git('show', SEED + ':' + fence_path)
    draft_pins = read(PKG.parent / 'input-pins.json')
    line_checks = 0
    for anchor in draft_pins['eleven_delivery_anchors']:
        lines = git('show', SEED + ':' + anchor['source_path']).splitlines(keepends=True)
        for line, expected in anchor['line_sha256'].items():
            assert sha(lines[int(line) - 1]) == expected
            line_checks += 1
    assert line_checks == release['eleven_anchors_line_checks'] == 24
    assert read(PKG / 'source-input-preflight.json')['command'] == release['focused_argv']
    assert release['original_targeted_fix_number'] == 1 and release['focused_runs_max'] == 1
    assert sha((WT / 'podcast/tools/lib/calendar-source-binding.mjs').read_bytes()) == '4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f'
    dump('preflight.json', {'schema': 'f-r1-native-submit-preflight/v1', 'at': now(), 'status': 'PASS', 'seed': SEED, 'index_tree': INDEX, 'host': socket.getfqdn(), 'physical_execution_root': str(WT.resolve()), 'shared_context': shared, 'current_full_context_exact_except_runtime_line': True, 'required539_frozen_blobs_sha_and_current_physical_with_VS87_overlay_exact': True, 'VS87_native_pins_exact': True, 'F_source19979_seed_exact': True, 'all11anchors24lines_exact': True, 'unit_not_runtime_input': True, 'old_helper34204_4d64_exact': True, 'git_batch_readback': {'started_at': batch_start, 'argv': command, 'exit': batch.returncode, 'stdout_bytes': len(batch.stdout), 'stdout_sha256': sha(batch.stdout), 'stderr_sha256': sha(batch.stderr)}, 'Cloud_environment': ENV, 'parent_entrypoint': str(VS / 'dispatch.py'), 'parent_entrypoint_sha256': sha((VS / 'dispatch.py').read_bytes()), 'controller_tests': 0, 'source_or_index_mutation': False}, exclusive=True)


def submit():
    assert not (OUT / 'no-resubmit-marker.json').exists(), 'No resubmit: recover existing native receipt only'
    raw = (PKG / 'root-submit-release.json').read_bytes()
    assert len(raw) == 3165 and sha(raw) == RELEASE_SHA
    release = json.loads(raw)
    assert release['decision'] == 'SUBMIT_RELEASE' and release['approved'] and release['source_seed'] == SEED
    assert release['attempts'] == 1 and release['environment_id'] == ENV and release['branch'] == BRANCH
    for key in ['actual_prompt', 'actual_task', 'preflight', 'provenance', 'amendment']:
        row = release[key]; data = (ROOT / row['path']).read_bytes()
        assert (len(data), sha(data)) == (row['bytes'], row['sha256'])
    preflight(release)
    dump('no-resubmit-marker.json', {'at': now(), 'decision': 'ONE_NATIVE_EXEC_ONLY_NO_AUTOMATIC_RETRY', 'seed': SEED, 'environment': ENV, 'release_sha256': RELEASE_SHA, 'prompt_sha256': release['actual_prompt']['sha256'], 'uncertain_outcome': 'Recover only; never execute again'}, exclusive=True)
    argv = ['codex', 'cloud', 'exec', '--env', ENV, '--branch', BRANCH, '--attempts', '1', (PKG / 'author-prompt.md').read_text()]
    rec, stdout, stderr = capture('f-r1-submit', argv, prompt=True)
    ids = re.findall(r'https://chatgpt\.com/codex/tasks/(task_[A-Za-z0-9_]+)', (stdout + stderr).decode(errors='replace'))
    task = ids[-1] if ids else None
    result = {'schema': 'f-r1-real-native-dispatch/v1', 'at': now(), 'source_seed': SEED, 'index_tree_at_submit': INDEX, 'environment_id': ENV, 'branch': BRANCH, 'attempts': 1, 'actual_prompt': release['actual_prompt'], 'native_submission': rec, 'task_id': task, 'url': 'https://chatgpt.com/codex/tasks/' + task if task else None, 'status': 'SUBMITTED' if rec['exit'] == 0 and task else 'SUBMIT_UNCERTAIN_RECOVER_ONLY_NO_RESUBMIT', 'source_accepted': False, 'product_apply_authorized': False, 'controller_tests': 0}
    dump('dispatch.json', result, exclusive=True)
    print(json.dumps(result), flush=True)
    assert rec['exit'] == 0 and task, 'Uncertain submission: preserve all raw, no retry'


def status():
    d = read(OUT / 'dispatch.json'); task = d['task_id']; assert task
    stamp = dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    rec, stdout, _ = capture('f-r1-status-' + stamp, ['codex', 'cloud', 'status', task])
    d['last_status'] = {'at': now(), 'exit': rec['exit'], 'native_stdout': stdout.decode(errors='replace')}
    dump('dispatch.json', d); print(json.dumps(d['last_status']), flush=True)


def collect():
    d = read(OUT / 'dispatch.json'); assert re.match(r'^\[READY\]', d.get('last_status', {}).get('native_stdout', '').strip())
    dump('one-full-collection-marker.json', {'at': now(), 'task': d['task_id'], 'one_read_only': True, 'uncertain_outcome': 'Preserve partial/negative; no automatic second full'}, exclusive=True)
    rec, raw, _ = capture('f-r1-native-full', ['codex', 'cloud', 'diff', '--attempt', '1', d['task_id']], stdout_name='native-full.diff')
    d['native_full_diff'] = {'at': now(), 'path': str(OUT / 'native-full.diff'), 'bytes': len(raw), 'sha256': sha(raw), 'exit': rec['exit']}
    dump('dispatch.json', d); print(json.dumps(d['native_full_diff']), flush=True)
    assert rec['exit'] == 0, 'Preserve original/partial full; no second read or product apply'


assert len(sys.argv) == 2 and sys.argv[1] in ['submit', 'status', 'collect']
{'submit': submit, 'status': status, 'collect': collect}[sys.argv[1]]()
