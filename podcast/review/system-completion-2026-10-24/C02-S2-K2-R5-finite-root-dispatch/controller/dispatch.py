#!/usr/bin/env python3
"""Bounded native Codex Cloud dispatch and raw readback receipts for O1/O2."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
CANDIDATE = ROOT
OUT = Path(__file__).resolve().parent
BRANCH = 'p3/calendar-normal-k2-20261024'
HEAD = subprocess.check_output(['git','rev-parse','HEAD'],cwd=CANDIDATE,text=True).strip()
ENV = '6ad1968ccfd48191988f35f28ba7b8a8'
ENV_SOURCE = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R4/reference/environment-source-dispatch.json')
NAMES = ('calendar-finite-k2-r5',)


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def capture(stem, argv, cwd=ROOT, timeout=60):
    started = now()
    try:
        proc = subprocess.run(argv, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
        stdout, stderr, code = proc.stdout, proc.stderr, proc.returncode
    except subprocess.TimeoutExpired as error:
        stdout, stderr, code = error.stdout or b'', error.stderr or b'', 124
    (OUT / f'{stem}.stdout').write_bytes(stdout)
    (OUT / f'{stem}.stderr').write_bytes(stderr)
    record = {
        'started_at': started, 'finished_at': now(), 'exit': code,
        'argv': argv[:], 'cwd': str(cwd),
        'stdout_path': str(OUT / f'{stem}.stdout'),
        'stderr_path': str(OUT / f'{stem}.stderr'),
        'stdout_sha256': hashlib.sha256(stdout).hexdigest(),
        'stderr_sha256': hashlib.sha256(stderr).hexdigest(),
    }
    write_json(OUT / f'{stem}.json', record)
    return record, stdout, stderr


def preflight():
    checks = {}
    for label, argv, cwd in (
        ('baseline-local', ['git', 'rev-parse', 'HEAD'], CANDIDATE),
        ('baseline-remote', ['git', 'ls-remote', '--heads', 'origin', BRANCH], CANDIDATE),
        ('baseline-dirty', ['git', 'status', '--short', '--branch'], CANDIDATE),
        ('shared-context', ['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check'], ROOT),
        ('codex-version', ['codex', '--version'], ROOT),
        ('cloud-list-preflight', ['codex', 'cloud', 'list', '--json'], ROOT),
    ):
        record, stdout, _ = capture(label, argv, cwd)
        checks[label] = {'exit': record['exit'], 'stdout': stdout.decode(errors='replace')}
    proof = json.loads(ENV_SOURCE.read_text())
    source_envs = {task.get('environment_id') for task in proof['tasks'] if task.get('environment_id')}
    local_head = checks['baseline-local']['stdout'].strip()
    remote_head = checks['baseline-remote']['stdout'].split()
    shared = json.loads(checks['shared-context']['stdout'])
    valid = (
        all(value['exit'] == 0 for value in checks.values())
        and local_head == HEAD
        and remote_head == [HEAD, f'refs/heads/{BRANCH}']
        and ENV in source_envs
        and shared.get('status') == 'PASS'
    )
    receipt = {
        'schema': 'p3-system-completion-cloud-preflight/v1', 'at': now(),
        'status': 'PASS' if valid else 'BLOCKED', 'physical_root': str(ROOT.resolve()),
        'host': socket.getfqdn(), 'repo': 'qw2811569/jcv-podcast',
        'candidate': str(CANDIDATE.resolve()), 'branch': BRANCH, 'baseline_head': local_head,
        'remote_head_tokens': remote_head, 'environment_label': 'jcv-p3-review',
        'environment_id': ENV, 'environment_source': str(ENV_SOURCE),
        'environment_source_sha256': hashlib.sha256(ENV_SOURCE.read_bytes()).hexdigest(),
        'shared_context': shared, 'codex_binary': shutil.which('codex'),
        'cloud_list_exit': checks['cloud-list-preflight']['exit'],
        'entrypoint': 'native codex cloud exec (existing P3 dispatch.py pattern)',
        'graph_boundary': 'jcv-podcast-temp-review generation 2026-10-07 excludes podcast/tools; exact baseline source read used',
        'writes': str(OUT),
        'secrets_copied': False, 'production_operated': False,
    }
    write_json(OUT / 'preflight.json', receipt)
    print(json.dumps(receipt, ensure_ascii=False), flush=True)
    return valid


def submit():
    gate_path = OUT / 'root-submit-release.json'
    assert hashlib.sha256(gate_path.read_bytes()).hexdigest() == '806e9c62fcadd9b48cefbd86abc760008a9fc6f88a18659d54bd47637766812b'
    gate = json.loads(gate_path.read_text())
    assert gate['decision'] == 'SUBMIT_RELEASE' and gate['seed'] == HEAD == 'f562c00759fd76673335ef9f719e2a489a7f0d3e'
    assert gate['author_attempts'] == 1 and len(NAMES) == 1 and gate['required_inputs_independently_gitshow_verified'] == 115 and gate['approved'] is True
    prompt = ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-K2-R5-finite-work-order/author-prompt.md'
    assert len(prompt.read_bytes()) == 5698 and hashlib.sha256(prompt.read_bytes()).hexdigest() == gate['prompt']['sha256']
    census = json.loads((OUT / 'prompt-referenced-seed-files.json').read_text())
    assert census['seed'] == HEAD and census['missing'] == [] and census['required_count'] == 115
    for entry in census['required_seed_files']:
        relative = entry['path']
        content = subprocess.check_output(['git','show',HEAD+':'+relative],cwd=CANDIDATE)
        assert content == (CANDIDATE / relative).read_bytes()
        assert len(content) == entry['bytes'] and hashlib.sha256(content).hexdigest() == entry['sha256']
    dispatch_path = OUT / 'dispatch.json'
    if dispatch_path.exists():
        raise SystemExit('EXISTING_DISPATCH_PRESERVED: use readback; no duplicate submissions')
    if not preflight():
        raise SystemExit('PREFLIGHT_BLOCKED: raw receipts preserved; no submit or fallback')
    dispatch = {
        'schema': 'p3-system-completion-cloud-dispatch/v1', 'created_at': now(),
        'environment': 'jcv-p3-review', 'environment_id': ENV,
        'branch': BRANCH, 'source_head': HEAD,
        'max_implementation_rounds': 1, 'max_targeted_correction_rounds': 0,
        'tasks': [], 'root_integration': False, 'formal': False,
    }
    write_json(dispatch_path, dispatch)
    for name in NAMES:
        prompt_path = ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-K2-R5-finite-work-order/author-prompt.md'
        prompt = prompt_path.read_text()
        argv = ['codex', 'cloud', 'exec', '--env', ENV, '--branch', BRANCH, '--attempts', '1', prompt]
        record, stdout, stderr = capture(f'{name}-submit', argv)
        # Keep native receipt argv compact; exact prompt is separately preserved and hashed.
        record['argv'][-1] = f'<exact prompt in {prompt_path}>'
        write_json(OUT / f'{name}-submit.json', record)
        matches = re.findall(r'https://chatgpt\.com/codex/tasks/(task_[A-Za-z0-9_]+)', (stdout + stderr).decode(errors='replace'))
        task_id = matches[-1] if matches else None
        row = {
            'name': name, 'environment_id': ENV, 'branch': BRANCH, 'source_head': HEAD,
            'submitted_at': record['started_at'], 'prompt_path': str(prompt_path),
            'prompt_sha256': hashlib.sha256(prompt_path.read_bytes()).hexdigest(),
            'submission_exit': record['exit'], 'task_id': task_id,
            'url': f'https://chatgpt.com/codex/tasks/{task_id}' if task_id else None,
            'status': 'submitted' if record['exit'] == 0 and task_id else 'SUBMIT_IDENTITY_UNCERTAIN_RECOVER_ONLY_NO_RESUBMIT',
            'accepted': False,
        }
        dispatch['tasks'].append(row)
        write_json(dispatch_path, dispatch)
        print(json.dumps(row, ensure_ascii=False), flush=True)
        if record['exit'] != 0 or not task_id:
            raise SystemExit('SUBMISSION_BLOCKED: raw error preserved; no retry or alternative environment')


def readback():
    dispatch_path = OUT / 'dispatch.json'
    dispatch = json.loads(dispatch_path.read_text())
    stamp = dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    for row in dispatch['tasks']:
        task_id = row.get('task_id')
        if not task_id: raise SystemExit('RECOVER_IDENTITY_FROM_NATIVE_LIST_NO_RESUBMIT')
        status, stdout, _ = capture(f'{row["name"]}-status-{stamp}', ['codex', 'cloud', 'status', task_id])
        row['last_status'] = {'at': now(), 'exit': status['exit'], 'native_stdout': stdout.decode(errors='replace')}
        write_json(dispatch_path, dispatch)
        print(json.dumps(row['last_status']), flush=True)


def collect_diff():
    dispatch_path = OUT / 'dispatch.json'
    dispatch = json.loads(dispatch_path.read_text())
    for row in dispatch['tasks']:
        task_id = row.get('task_id')
        if not task_id: raise SystemExit('MISSING_TASK_ID_NO_RESUBMIT')
        if 'READY' not in row.get('last_status', {}).get('native_stdout', '').upper(): raise SystemExit('NOT_NATIVE_READY_NO_DIFF_READ')
        target = OUT / 'native-full.diff'
        if target.exists(): raise SystemExit('EXISTING_NATIVE_DIFF_PRESERVED_NO_DUPLICATE_READ')
        receipt, diff, _ = capture('native-full', ['codex', 'cloud', 'diff', '--attempt', '1', task_id])
        (OUT / 'native-full.stdout').rename(target)
        row['native_full_diff'] = {'at': now(), 'exit': receipt['exit'], 'path': str(target), 'bytes': len(diff), 'sha256': hashlib.sha256(diff).hexdigest()}
        write_json(dispatch_path, dispatch)
        print(json.dumps(row['native_full_diff']), flush=True)


if __name__ == '__main__':
    if len(sys.argv) != 2 or sys.argv[1] not in ('submit', 'readback', 'collect'):
        raise SystemExit('usage: dispatch.py submit|readback|collect')
    {'submit':submit,'readback':readback,'collect':collect_diff}[sys.argv[1]]()
