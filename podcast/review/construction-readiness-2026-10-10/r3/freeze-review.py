#!/usr/bin/env python3
"""Freeze a bounded review package; reviewer signatures bind the same bytes."""
from pathlib import Path
import hashlib
import json
import shutil
import sys

ROOT = Path(__file__).resolve().parent
FILES = ['PROPOSAL.md', 'REQUIREMENTS.md', 'START-HERE.md',
         'CURRENT-GAPS.md', 'USER-INTENT.md', 'HISTORY.md', 'RULING-COVERAGE.json',
         'verify-package.py', 'verify-package.test.py', 'freeze-review.py']

def bundle(directory):
    digest = hashlib.sha256()
    rows = []
    declared = directory / 'subject.json'
    names = [row['path'] for row in json.loads(declared.read_text())['files']] if declared.exists() else FILES
    for name in names:
        content = (directory / name).read_bytes()
        digest.update(name.encode() + b'\0' + content + b'\0')
        rows.append({'path': name, 'sha256': hashlib.sha256(content).hexdigest(),
                     'bytes': len(content)})
    return digest.hexdigest(), rows

if __name__ == '__main__':
    target = ROOT / sys.argv[1]
    target.mkdir(exist_ok=False)
    for name in FILES:
        shutil.copyfile(ROOT / name, target / name)
    subject, rows = bundle(target)
    (target / 'subject.json').write_text(json.dumps({'subject_sha256': subject,
        'algorithm': 'sha256(name+NUL+bytes+NUL) in declared FILES order',
        'files': rows}, ensure_ascii=False, indent=2) + '\n')
    print(subject)
