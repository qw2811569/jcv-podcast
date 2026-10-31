#!/usr/bin/env python3
"""Verify the desktop Skill projection against its pinned repo authorities.

Repo/CI only: this does not restore the frozen app startup SHA gate. A changed
ledger (including a new decision) requires human classification and re-pinning;
hashes cannot establish that a paraphrase preserves the decision's meaning.
"""
import argparse
import datetime
import subprocess
import hashlib
import json
from pathlib import Path
import re

SKILL = Path('podcast/skills/desktop-writer')
METHOD = Path('podcast/method')
MANIFEST = METHOD / 'source-manifest.json'
RULE_FILES = ('app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md')
HEADER = '<!-- jcv-method-version: '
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


def split_rule(raw):
    line, separator, body = raw.partition(b'\n')
    if not separator or not line.startswith(HEADER.encode()) or not line.endswith(b' -->'):
        raise ValueError('METHOD_VERSION_HEADER_MISSING')
    metadata = json.loads(line[len(HEADER):-4])
    if not isinstance(metadata, dict) or not re.fullmatch(r'\d+\.\d+\.\d+', metadata.get('version', '')) \
            or not re.fullmatch(r'[a-f0-9]{40}', metadata.get('source_commit', '')) \
            or metadata.get('sha256_scope') != 'body_utf8_after_header_newline' \
            or metadata.get('sha256') != digest(body) or not body.strip():
        raise ValueError('METHOD_VERSION_HEADER_INVALID')
    return metadata, body


def verify_first_create_receipt(receipt):
    if receipt.get('schema_version') != 'desktop-method-first-create/1' or not isinstance(receipt.get('files'), list):
        raise ValueError('METHOD_FIRST_CREATE_RECEIPT_INVALID')
    if receipt.get('status') == 'PENDING_CLAUDE_CREATION' and receipt['files'] == []:
        return
    if receipt.get('status') != 'CREATED' or len(receipt['files']) != len(RULE_FILES):
        raise ValueError('METHOD_FIRST_CREATE_RECEIPT_INVALID')
    names, ids = set(), set()
    for row in receipt['files']:
        if not isinstance(row, dict) or row.get('file_name') not in RULE_FILES \
                or row['file_name'] in names or not re.fullmatch(r'[A-Za-z0-9_-]+', row.get('file_id', '')) \
                or row['file_id'] in ids or row.get('folder_id') != '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW' \
                or type(row.get('bytes')) is not int or row['bytes'] < 1 \
                or not re.fullmatch(r'[a-f0-9]{64}', row.get('sha256', '')) \
                or not isinstance(row.get('created_by'), str) or not row['created_by'].strip():
            raise ValueError('METHOD_FIRST_CREATE_RECEIPT_INVALID')
        try:
            created = datetime.datetime.fromisoformat(row.get('created_at', ''))
            if created.tzinfo is None or created.utcoffset() is None:
                raise ValueError('timezone required')
        except (ValueError, TypeError):
            raise ValueError('METHOD_FIRST_CREATE_RECEIPT_INVALID')
        names.add(row['file_name']); ids.add(row['file_id'])


def verify_source_commit(root, name, metadata):
    # Exported release trees have no Git database. In a checkout, an unverifiable
    # object is a failure, never a reason to silently skip the provenance check.
    git = subprocess.run(['git', '-C', str(root), 'rev-parse', '--show-toplevel'],
                         capture_output=True, text=True)
    if git.returncode:
        return
    relative = str(METHOD / name)
    result = subprocess.run(['git', '-C', str(root), 'show', metadata['source_commit'] + ':' + relative],
                            capture_output=True)
    original = result.stdout
    body = original.partition(b'\n')[2] if original.startswith(HEADER.encode()) else original
    if result.returncode or digest(body) != metadata['sha256']:
        raise ValueError('METHOD_SOURCE_COMMIT_BODY_MISMATCH: ' + relative)


def verify(root):
    skill = root / SKILL
    verify_first_create_receipt(json.loads(read_inside(root, str(METHOD / 'first-create-receipt.json'))))
    manifest = json.loads(read_inside(root, str(MANIFEST)))
    if manifest.get('schema_version') != 'desktop-writer-sources/2':
        raise ValueError('unsupported source-manifest schema')
    bundled = {str(p.relative_to(skill)) for p in skill.rglob('*') if p.is_file() or p.is_symlink()}
    if bundled != {'SKILL.md'} or set(manifest['sha256']) != bundled:
        raise ValueError('Skill shell inventory drift; rules must live only in method')
    if set(manifest['method_sha256']) != set(RULE_FILES):
        raise ValueError('method file inventory drift')
    for scope, entries in [(skill, manifest['sha256']), (root / METHOD, manifest['method_sha256']), (root, manifest['sources'])]:
        for relative, expected in entries.items():
            if not re.fullmatch(r'[a-f0-9]{64}', expected) or digest(read_inside(scope, relative)) != expected:
                raise ValueError(f'source/projection drift: {relative}')
    version = manifest['version']
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise ValueError('invalid Skill version')
    text = read_inside(skill, 'SKILL.md').decode('utf-8')
    if f'版本 {version}。' not in text:
        raise ValueError('Skill version differs from source-manifest')
    for name in RULE_FILES:
        metadata, _ = split_rule(read_inside(root / METHOD, name))
        verify_source_commit(root, name, metadata)
        if metadata['version'] != manifest['method_version']:
            raise ValueError('method version differs from source-manifest')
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
            if not separator or not heading or name not in manifest['method_sha256']:
                raise ValueError(f'invalid ruling reference: {reference}')
            if heading not in read_inside(root / METHOD, name).decode('utf-8'):
                raise ValueError(f'ruling reference missing: {reference}')
    return {'status': 'PASS', 'version': version, 'method_version': manifest['method_version'],
            'files': len(bundled), 'methods': len(RULE_FILES),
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
