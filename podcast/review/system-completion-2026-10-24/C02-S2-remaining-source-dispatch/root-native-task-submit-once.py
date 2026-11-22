#!/usr/bin/env python3
"""Record one explicitly released native Codex Cloud submission, never retry."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

root = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
p = (root / sys.argv[1]).resolve()
assert p.is_relative_to(root / 'podcast/review/system-completion-2026-10-24')
release_path = p / 'root-submit-release.json'
release_raw = release_path.read_bytes()
release = json.loads(release_raw)
plan_raw = (p / 'controller/submit-plan.NOT-EXECUTED.json').read_bytes()
plan = json.loads(plan_raw)
assert hashlib.sha256(plan_raw).hexdigest() == release['submit_plan_sha256']
actual = (root / release['actual']['path']).read_bytes()
assert len(actual) == release['actual']['bytes']
assert hashlib.sha256(actual).hexdigest() == release['actual']['sha256']
text = actual.decode()
assert len(actual) <= 125000 and len(text) <= 99000 and len(text.encode('utf-16-le')) // 2 <= 99000
prefix = plan['planned_argv_prefix']
assert prefix == ['/home/chenkuichen/.local/bin/codex', 'cloud', 'exec', '--env',
                  '6ad1968ccfd48191988f35f28ba7b8a8', '--branch', release['source']['branch'], '--attempts', '1']
out = p / 'controller/execution'
out.mkdir(parents=True, exist_ok=True)
def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()
def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
marker = out / 'submit-once.json'
with marker.open('x') as f:
    json.dump({'at_utc':now(), 'release_sha256':hashlib.sha256(release_raw).hexdigest(),
               'actual_sha256':release['actual']['sha256'], 'automatic_retry':False}, f)
argv = [*prefix, text]
dump(out / 'native-submit-argv.json', argv)
start, ns = now(), time.time_ns()
proc = subprocess.Popen(argv, cwd=root, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
stdout, stderr = proc.communicate()
(out / 'native-submit.stdout').write_bytes(stdout)
(out / 'native-submit.stderr').write_bytes(stderr)
ids = sorted(set(re.findall(r'task_e_[a-f0-9]+', stdout.decode(errors='replace'))))
task = ids[0] if proc.returncode == 0 and len(ids) == 1 else None
result = {'schema':'Root-native-single-submission/v1', 'start_utc':start, 'start_ns':ns, 'end_utc':now(),
          'end_ns':time.time_ns(), 'cwd':str(root), 'pid':proc.pid, 'exit':proc.returncode,
          'argv_file':'native-submit-argv.json', 'argv_prefix':prefix,
          'actual_payload':release['actual'], 'release_sha256':hashlib.sha256(release_raw).hexdigest(),
          'stdout_bytes':len(stdout),'stdout_sha256':hashlib.sha256(stdout).hexdigest(),
          'stderr_bytes':len(stderr),'stderr_sha256':hashlib.sha256(stderr).hexdigest(),
          'task_id':task, 'state':'NATIVE_TASK_CREATED_NOT_ACCEPTED' if task else 'STOP_WITH_RAW_NO_AUTOMATIC_RETRY',
          'automatic_retry':False, 'source_accepted':False, 'all_final_gates_held':True}
dump(out / 'native-submit.json', result)
if task:
    (out / 'task-id.txt').write_text(task + '\n')
print(json.dumps({k:result[k] for k in ['task_id','pid','exit','start_utc','end_utc','state','stdout_bytes','stderr_bytes']}))
sys.exit(0 if task else 1)
