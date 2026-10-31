#!/usr/bin/env python3
"""Offline first-create proposal for Claude review; no Drive client or write path."""
import argparse
import importlib.util
import json
from pathlib import Path
import sys
sys.dont_write_bytecode = True

spec = importlib.util.spec_from_file_location('skill_sources', Path(__file__).with_name('check-desktop-writer-sources.py'))
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dry-run', action='store_true', required=True)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[2])
    args = parser.parse_args()
    try:
        checker.verify(args.root)
        files = []
        for name in checker.RULE_FILES:
            raw = checker.read_inside(args.root / checker.METHOD, name)
            files.append({'file_name': name, 'local_path': str((args.root / checker.METHOD / name).resolve()),
                          'bytes': len(raw), 'sha256': checker.digest(raw), 'mime_type': 'text/markdown',
                          'folder_id': '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'})
        print(json.dumps({'status': 'PLAN_ONLY_REQUIRES_CLAUDE_REVIEW', 'dry_run': True,
                          'external_mutations': 0, 'files': files}, ensure_ascii=False, indent=2))
    except (ValueError, KeyError, OSError) as error:
        print(json.dumps({'status': 'FAIL', 'error': str(error)}))
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
