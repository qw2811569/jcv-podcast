#!/usr/bin/env python3
"""Review recovered Cloud diffs without applying to the engineering candidate."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path('/home/chenkuichen/app/jcv-podcast')
OUT = Path(__file__).resolve().parent
CANDIDATE = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
HEAD = 'ee1f967dab3a0c369d6616fac52178a30d437eaf'
OWNED = {
    'O1-deadline': {
        'podcast/tools/podcast-recording-deadline.mjs',
        'podcast/tools/podcast-recording-deadline.test.mjs',
        'podcast/review/system-completion-2026-10-23/cloud/O1-deadline-report.md',
    },
    'O2-news': {
        'podcast/tools/collect-research-news.mjs',
        'podcast/tools/collect-research-news.test.mjs',
        'podcast/tools/lib/research-news-events.mjs',
        'podcast/tools/lib/research-news-events.test.mjs',
        'podcast/review/system-completion-2026-10-23/cloud/O2-news-report.md',
    },
    'C02-holiday-calendar': {
        'podcast/tools/prepare-research-mainline-calendar.mjs',
        'podcast/tools/prepare-research-mainline-calendar.test.mjs',
        'podcast/tools/lib/research-mainline-calendar-refresh.mjs',
        'podcast/tools/lib/research-mainline-calendar-refresh.test.mjs',
        'podcast/review/system-completion-2026-10-23/cloud/C02-holiday-calendar-report.md',
    },
}


def command(argv, cwd=ROOT):
    proc = subprocess.run(argv, cwd=cwd, capture_output=True)
    return {'argv': argv, 'exit': proc.returncode, 'stdout': proc.stdout.decode(errors='replace'),
            'stderr': proc.stderr.decode(errors='replace')}


def main(name):
    dispatch = json.loads((OUT / 'dispatch.json').read_text())
    row = next(task for task in dispatch['tasks'] if task['name'] == name)
    last = row['last_readback']
    diff_path = ROOT / last['diff_path']
    patch = diff_path.read_bytes()
    paths = [p.decode() for p in re.findall(rb'^diff --git a/[^\r\n]+ b/([^\r\n]+)$', patch, re.MULTILINE)]
    result = {'schema': 'p3-cloud-bounded-source-check/v1', 'task_id': row['task_id'],
              'name': name, 'baseline': HEAD, 'diff_path': last['diff_path'],
              'diff_sha256': hashlib.sha256(patch).hexdigest(), 'paths': paths,
              'checks': [], 'full_behavior_replayed': False, 'accepted': False}
    if last['diff_exit'] or not paths or set(paths) - OWNED[name]:
        result['status'] = 'BLOCKED_OR_SCOPE_REJECTED'
        result['outside_ownership'] = sorted(set(paths) - OWNED[name])
    elif re.search(rb'^(?:new file mode|old mode|new mode|deleted file mode) 120000$', patch, re.MULTILINE):
        result['status'] = 'SYMLINK_REJECTED'
    else:
        check = command(['git', 'apply', '--check', str(diff_path)], CANDIDATE)
        result['checks'].append(check)
        target = OUT / f'{name}-recovered'
        if target.exists():
            raise SystemExit('EXISTING_RECONSTRUCTION_PRESERVED: do not overwrite')
        target.mkdir()
        for path in paths:
            proc = subprocess.run(['git', 'show', f'{HEAD}:{path}'], cwd=CANDIDATE, capture_output=True)
            if proc.returncode == 0:
                destination = target / path
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(proc.stdout)
        apply = command(['git', 'apply', '--unsafe-paths', '--directory', str(target.relative_to(ROOT)), str(diff_path)])
        result['checks'].append(apply)
        if apply['exit'] == 0:
            for path in paths:
                file = target / path
                if path.endswith('.mjs') and file.is_file():
                    result['checks'].append(command(['node', '--check', str(file)]))
            result['status'] = 'STATIC_CHECKS_PASS' if all(item['exit'] == 0 for item in result['checks']) else 'STATIC_CHECKS_FAILED'
            result['reconstruction'] = str(target.relative_to(ROOT))
        else:
            result['status'] = 'RECONSTRUCTION_FAILED'
    (OUT / f'{name}-source-check.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    if len(sys.argv) != 2 or sys.argv[1] not in OWNED:
        raise SystemExit('usage: review-source.py O1-deadline|O2-news|C02-holiday-calendar')
    main(sys.argv[1])
