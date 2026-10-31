#!/usr/bin/env python3
"""Offline first-create proposal for Claude review; no Drive client or write path."""
import argparse
import hashlib
import importlib.util
import json
import re
import subprocess
from pathlib import Path
import sys
sys.dont_write_bytecode = True

METHOD_FOLDER_ID = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'


def build_file_plan(root, rule_files, commit=None):
    if commit is not None:
        if not isinstance(commit, str) or not re.fullmatch(r'[a-f0-9]{40}', commit):
            raise ValueError('METHOD_PLAN_COMMIT_INVALID')
        result = subprocess.run(['git', '-C', str(root), 'cat-file', '-t', commit],
                                capture_output=True, text=True)
        if result.returncode or result.stdout.strip() != 'commit':
            raise ValueError('METHOD_PLAN_COMMIT_UNAVAILABLE')
    files = []
    for name in rule_files:
        path = root / 'podcast/method' / name
        if path.is_symlink() or not path.resolve().is_relative_to(root.resolve()):
            raise ValueError('unsafe method source: ' + name)
        if commit is None:
            raw = path.read_bytes()
        else:
            result = subprocess.run(['git', '-C', str(root), 'show',
                                     commit + ':podcast/method/' + name], capture_output=True)
            if result.returncode:
                raise ValueError('METHOD_PLAN_COMMIT_FILE_UNAVAILABLE: ' + name)
            raw = result.stdout
        files.append({'file_name': name, 'local_path': str(path.resolve()),
                      'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                      'mime_type': 'text/markdown', 'folder_id': METHOD_FOLDER_ID})
    return files


def main():
    spec = importlib.util.spec_from_file_location('skill_sources', Path(__file__).with_name('check-desktop-writer-sources.py'))
    checker = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(checker)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dry-run', action='store_true', required=True)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument('--release-export', action='store_true', help='Allow a release export without Git provenance')
    args = parser.parse_args()
    try:
        checker.verify(args.root, release_export=args.release_export)
        files = build_file_plan(args.root, checker.RULE_FILES)
        print(json.dumps({'status': 'PLAN_ONLY_REQUIRES_CLAUDE_REVIEW', 'dry_run': True,
                          'external_mutations': 0, 'files': files}, ensure_ascii=False, indent=2))
    except (ValueError, KeyError, OSError) as error:
        print(json.dumps({'status': 'FAIL', 'error': str(error)}))
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
