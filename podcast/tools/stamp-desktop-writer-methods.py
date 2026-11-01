#!/usr/bin/env python3
"""Stamp committed method bodies and refresh reviewed projection hashes, offline.

Commit rule-body edits first, then run --write --version X.Y.Z. The referenced
commit must contain those exact bodies. This does not reclassify owner rulings:
authority hashes and per-ruling bindings remain pinned for explicit review.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys
sys.dont_write_bytecode = True

spec = importlib.util.spec_from_file_location('skill_sources', Path(__file__).with_name('check-desktop-writer-sources.py'))
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


def body_of(raw):
    return raw.partition(b'\n')[2] if raw.startswith(checker.HEADER.encode()) else raw


def stamp(root, version, source_commit):
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise ValueError('INVALID_METHOD_VERSION')
    if not re.fullmatch(r'[a-f0-9]{40}', source_commit):
        raise ValueError('EXACT_SOURCE_COMMIT_REQUIRED')
    commit = subprocess.check_output(['git', '-C', str(root), 'rev-parse', source_commit + '^{commit}'], text=True).strip()
    manifest = json.loads(checker.read_inside(root, str(checker.MANIFEST)))
    rendered = {}
    for name in checker.RULE_FILES:
        relative = str(checker.METHOD / name)
        body = body_of(checker.read_inside(root, relative))
        original = subprocess.check_output(['git', '-C', str(root), 'show', commit + ':' + relative])
        if body != body_of(original):
            raise ValueError('RULE_BODY_NOT_COMMITTED: ' + relative)
        metadata = {'version': version, 'source_commit': commit, 'sha256': checker.digest(body),
                    'sha256_scope': 'body_utf8_after_header_newline'}
        rendered[name] = (checker.HEADER + json.dumps(metadata, ensure_ascii=False, separators=(',', ':')) + ' -->\n').encode() + body
    manifest['method_version'] = version
    manifest['sha256'] = {'SKILL.md': checker.digest(checker.read_inside(root / checker.SKILL, 'SKILL.md'))}
    manifest['method_sha256'] = {name: checker.digest(raw) for name, raw in rendered.items()}
    # Validate before mutating any file; do not silently re-pin the authorities.
    for relative, expected in manifest['sources'].items():
        if checker.digest(checker.read_inside(root, relative)) != expected:
            raise ValueError('AUTHORITY_REVIEW_REQUIRED: ' + relative)
    for name, raw in rendered.items():
        (root / checker.METHOD / name).write_bytes(raw)
    (root / checker.MANIFEST).write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    return checker.verify(root)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument('--write', action='store_true', required=True)
    parser.add_argument('--version', required=True)
    parser.add_argument('--source-commit', required=True, help='Exact commit containing the reviewed rule bodies; never defaults to HEAD')
    args = parser.parse_args()
    try:
        print(json.dumps(stamp(args.root, args.version, args.source_commit), ensure_ascii=False))
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        print(json.dumps({'status': 'FAIL', 'error': str(error)}))
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
