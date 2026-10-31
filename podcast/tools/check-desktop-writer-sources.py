#!/usr/bin/env python3
"""Verify the desktop Skill projection against its pinned repo authorities.

Repo/CI only: this does not restore the frozen app startup SHA gate. A changed
ledger (including a new decision) requires human classification and re-pinning;
hashes cannot establish that a paraphrase preserves the decision's meaning.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re

SKILL = Path('podcast/skills/desktop-writer')
MANIFEST = Path('references/source-manifest.json')
LEDGER = 'podcast/decisions/owner-rulings.jsonl'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_inside(root, relative):
    candidate = Path(relative)
    if candidate.is_absolute() or '..' in candidate.parts:
        raise ValueError(f'unsafe manifest path: {relative}')
    path = root / candidate
    if path.is_symlink() or not path.resolve().is_relative_to(root.resolve()):
        raise ValueError(f'unsafe source: {relative}')
    return path.read_bytes()


def verify(root):
    skill = root / SKILL
    manifest = json.loads(read_inside(skill, str(MANIFEST)))
    if manifest.get('schema_version') != 'desktop-writer-sources/1':
        raise ValueError('unsupported source-manifest schema')
    bundled = {'SKILL.md'} | {str(p.relative_to(skill)) for p in (skill / 'references').rglob('*') if p.is_file()}
    bundled.discard(str(MANIFEST))
    if bundled != set(manifest['sha256']):
        raise ValueError('Skill file inventory drift; review every bundled reference')
    for scope, entries in [(skill, manifest['sha256']), (root, manifest['sources'])]:
        for relative, expected in entries.items():
            if not re.fullmatch(r'[a-f0-9]{64}', expected) or digest(read_inside(scope, relative)) != expected:
                raise ValueError(f'source/projection drift: {relative}')
    version = manifest['version']
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise ValueError('invalid Skill version')
    text = read_inside(skill, 'SKILL.md').decode('utf-8')
    if f'版本 {version}。' not in text:
        raise ValueError('Skill version differs from source-manifest')
    if LEDGER not in manifest['sources']:
        raise ValueError('owner-rulings ledger must be pinned')
    rulings = {}
    for line in read_inside(root, LEDGER).splitlines(keepends=True):
        row = json.loads(line)
        if row['id'] in rulings:
            raise ValueError(f'duplicate owner ruling: {row["id"]}')
        rulings[row['id']] = digest(line)
    if not manifest['ruling_bindings']:
        raise ValueError('missing owner-ruling bindings')
    for ruling_id, binding in manifest['ruling_bindings'].items():
        if rulings.get(ruling_id) != binding['line_sha256']:
            raise ValueError(f'owner ruling changed or missing: {ruling_id}')
        if not binding['references']:
            raise ValueError(f'no projection for {ruling_id}')
        for reference in binding['references']:
            name, separator, heading = reference.partition('#')
            if not separator or not heading or name not in manifest['sha256']:
                raise ValueError(f'invalid ruling reference: {reference}')
            if heading not in read_inside(skill, name).decode('utf-8'):
                raise ValueError(f'ruling reference missing: {reference}')
    return {'status': 'PASS', 'version': version, 'files': len(bundled),
            'sources': len(manifest['sources']), 'rulings': len(manifest['ruling_bindings'])}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[2])
    args = parser.parse_args()
    try:
        print(json.dumps(verify(args.root), ensure_ascii=False))
    except (ValueError, KeyError, OSError, TypeError) as error:
        print(json.dumps({'status': 'FAIL', 'error': str(error)}, ensure_ascii=False))
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
