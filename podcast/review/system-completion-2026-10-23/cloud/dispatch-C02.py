#!/usr/bin/env python3
"""Submit exactly one additional authorized C02 native Cloud task."""
import importlib.util
import hashlib
import json
import re

from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('p3_cloud_dispatch', HERE / 'dispatch.py')
dispatch_tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dispatch_tool)
name = 'C02-holiday-calendar'
dispatch_path = HERE / 'dispatch.json'
dispatch = json.loads(dispatch_path.read_text())
if any(row['name'] == name for row in dispatch['tasks']):
    raise SystemExit('EXISTING_C02_PRESERVED: no duplicate submission')
checks = []
for stem, argv, cwd in (
    ('C02-baseline-local', ['git', 'rev-parse', 'HEAD'], dispatch_tool.CANDIDATE),
    ('C02-baseline-remote', ['git', 'ls-remote', '--heads', 'origin', dispatch_tool.BRANCH], dispatch_tool.CANDIDATE),
    ('C02-shared-context', ['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check'], dispatch_tool.ROOT),
):
    record, stdout, stderr = dispatch_tool.capture(stem, argv, cwd)
    checks.append((record, stdout, stderr))
valid = (
    all(record['exit'] == 0 for record, _, _ in checks)
    and checks[0][1].decode().strip() == dispatch_tool.HEAD
    and checks[1][1].decode().split() == [dispatch_tool.HEAD, f'refs/heads/{dispatch_tool.BRANCH}']
    and json.loads(checks[2][1])['status'] == 'PASS'
    and dispatch['environment_id'] == dispatch_tool.ENV
)
preflight = {
    'at': dispatch_tool.now(), 'status': 'PASS' if valid else 'BLOCKED',
    'source_head': dispatch_tool.HEAD, 'branch': dispatch_tool.BRANCH,
    'environment_id': dispatch_tool.ENV,
    'environment_proof': 'preflight.json and two true native Cloud task IDs already submitted',
    'checks': [record for record, _, _ in checks],
}
dispatch_tool.write_json(HERE / 'C02-preflight.json', preflight)
if not valid:
    raise SystemExit('C02_PREFLIGHT_BLOCKED: raw error preserved; no fallback or retry')
prompt_path = HERE / f'{name}-prompt.md'
prompt = prompt_path.read_text()
record, stdout, stderr = dispatch_tool.capture(f'{name}-submit', [
    'codex', 'cloud', 'exec', '--env', dispatch_tool.ENV,
    '--branch', dispatch_tool.BRANCH, '--attempts', '1', prompt,
])
record['argv'][-1] = f'<exact prompt in {prompt_path.relative_to(dispatch_tool.ROOT)}>'
dispatch_tool.write_json(HERE / f'{name}-submit.json', record)
matches = re.findall(r'https://chatgpt\.com/codex/tasks/(task_[A-Za-z0-9_]+)', (stdout + stderr).decode(errors='replace'))
task_id = matches[-1] if matches else None
row = {
    'name': name, 'environment_id': dispatch_tool.ENV, 'branch': dispatch_tool.BRANCH,
    'source_head': dispatch_tool.HEAD, 'submitted_at': record['started_at'],
    'prompt_path': str(prompt_path.relative_to(dispatch_tool.ROOT)),
    'prompt_sha256': hashlib.sha256(prompt_path.read_bytes()).hexdigest(),
    'submission_exit': record['exit'], 'task_id': task_id,
    'url': f'https://chatgpt.com/codex/tasks/{task_id}' if task_id else None,
    'status': 'submitted' if record['exit'] == 0 and task_id else 'submission_failed',
    'accepted': False,
}
dispatch['tasks'].append(row)
dispatch_tool.write_json(dispatch_path, dispatch)
print(json.dumps(row, ensure_ascii=False), flush=True)
if record['exit'] != 0 or not task_id:
    raise SystemExit('C02_SUBMISSION_BLOCKED: raw error preserved; no retry or other environment')
