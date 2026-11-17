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
import importlib.util
import json
from pathlib import Path
import re

SKILL = Path('podcast/skills/desktop-writer')
METHOD = Path('podcast/method')
MANIFEST = METHOD / 'source-manifest.json'
RULE_FILES = ('app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md')
OPTIONAL_WRITING_RULE = 'app-writing-rules.md'
HEADER = '<!-- jcv-method-version: '
LEDGER = 'podcast/decisions/owner-rulings.jsonl'

spec = importlib.util.spec_from_file_location('method_create_plan', Path(__file__).with_name('plan-drive-method-create.py'))
create_plan = importlib.util.module_from_spec(spec)
spec.loader.exec_module(create_plan)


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


def verify_first_create_receipt(root, receipt, release_export=False):
    if receipt.get('schema_version') != 'desktop-method-first-create/1' or not isinstance(receipt.get('files'), list):
        raise ValueError('METHOD_FIRST_CREATE_RECEIPT_INVALID')
    if receipt.get('status') == 'PENDING_CLAUDE_CREATION' and receipt['files'] == []:
        return
    plan_commit = receipt.get('plan_commit')
    if not isinstance(plan_commit, str) or not re.fullmatch(r'[a-f0-9]{40}', plan_commit):
        raise ValueError('METHOD_FIRST_CREATE_PLAN_COMMIT_INVALID')
    # Historical first-create bytes stay pinned while current rules keep evolving.
    # Explicit exports validate schema only; Git provenance is unavailable there.
    expected = None if release_export else {
        row['file_name']: row for row in create_plan.build_file_plan(root, RULE_FILES, commit=plan_commit)}
    if receipt.get('status') != 'CREATED' or len(receipt['files']) != len(RULE_FILES):
        raise ValueError('METHOD_FIRST_CREATE_RECEIPT_INVALID')
    names, ids = set(), set()
    for row in receipt['files']:
        if not isinstance(row, dict) or row.get('file_name') not in RULE_FILES \
                or row['file_name'] in names or not re.fullmatch(r'[A-Za-z0-9_-]+', row.get('file_id', '')) \
                or row['file_id'] in ids or row.get('folder_id') != create_plan.METHOD_FOLDER_ID \
                or type(row.get('bytes')) is not int or row['bytes'] <= 0 \
                or not isinstance(row.get('sha256'), str) or not re.fullmatch(r'[a-f0-9]{64}', row['sha256']) \
                or not isinstance(row.get('created_by'), str) or not row['created_by'].strip():
            raise ValueError('METHOD_FIRST_CREATE_RECEIPT_INVALID')
        if expected is not None and (row['bytes'] != expected[row['file_name']]['bytes']
                                     or row['sha256'] != expected[row['file_name']]['sha256']):
            raise ValueError('METHOD_FIRST_CREATE_RECEIPT_INVALID')
        try:
            created = datetime.datetime.fromisoformat(row.get('created_at', ''))
            if created.tzinfo is None or created.utcoffset() is None:
                raise ValueError('timezone required')
        except (ValueError, TypeError):
            raise ValueError('METHOD_FIRST_CREATE_RECEIPT_INVALID')
        names.add(row['file_name']); ids.add(row['file_id'])
    if names != set(RULE_FILES):
        raise ValueError('METHOD_FIRST_CREATE_RECEIPT_INVALID')


def verify_source_commit(root, name, metadata, release_export=False):
    # Only explicit release exports may lack Git; a checkout must match root
    # and retain the source object so provenance cannot be silently skipped.
    git = subprocess.run(['git', '-C', str(root), 'rev-parse', '--show-toplevel'],
                         capture_output=True, text=True)
    if git.returncode:
        if release_export:
            return
        raise ValueError('METHOD_SOURCE_COMMIT_GIT_UNAVAILABLE')
    if Path(git.stdout.strip()).resolve() != root.resolve():
        raise ValueError('METHOD_SOURCE_COMMIT_ROOT_MISMATCH')
    relative = str(METHOD / name)
    result = subprocess.run(['git', '-C', str(root), 'show', metadata['source_commit'] + ':' + relative],
                            capture_output=True)
    original = result.stdout
    body = original.partition(b'\n')[2] if original.startswith(HEADER.encode()) else original
    if result.returncode or digest(body) != metadata['sha256']:
        raise ValueError('METHOD_SOURCE_COMMIT_BODY_MISMATCH: ' + relative)


def verify(root, release_export=False):
    skill = root / SKILL
    verify_first_create_receipt(root, json.loads(read_inside(root, str(METHOD / 'first-create-receipt.json'))),
                                release_export=release_export)
    manifest = json.loads(read_inside(root, str(MANIFEST)))
    if manifest.get('schema_version') != 'desktop-writer-sources/2':
        raise ValueError('unsupported source-manifest schema')
    bundled = {str(p.relative_to(skill)) for p in skill.rglob('*') if p.is_file() or p.is_symlink()}
    if bundled != {'SKILL.md'} or set(manifest['sha256']) != bundled:
        raise ValueError('Skill shell inventory drift')
    warnings = []
    if set(manifest['method_sha256']) - set(RULE_FILES) or set(RULE_FILES) - {OPTIONAL_WRITING_RULE} - set(manifest['method_sha256']):
        raise ValueError('method file inventory drift')
    for scope, entries in [(skill, manifest['sha256']), (root / METHOD, {name: sha for name, sha in manifest['method_sha256'].items() if name != OPTIONAL_WRITING_RULE}), (root, manifest['sources'])]:
        for relative, expected in entries.items():
            if not re.fullmatch(r'[a-f0-9]{64}', expected) or digest(read_inside(scope, relative)) != expected:
                raise ValueError(f'source/projection drift: {relative}')
    version = manifest['version']
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise ValueError('invalid Skill version')
    text = read_inside(skill, 'SKILL.md').decode('utf-8')
    if f'版本 {version}。' not in text:
        raise ValueError('Skill version differs from source-manifest')
    valid_methods = set()
    for name in RULE_FILES:
        try:
            raw = read_inside(root / METHOD, name)
            if digest(raw) != manifest['method_sha256'].get(name):
                raise ValueError('source/projection drift: ' + name)
            metadata, _ = split_rule(raw)
            verify_source_commit(root, name, metadata, release_export=release_export)
            if metadata['version'] != manifest['method_version']:
                raise ValueError('method version differs from source-manifest')
            valid_methods.add(name)
        except (ValueError, OSError, KeyError, TypeError) as error:
            if name != OPTIONAL_WRITING_RULE:
                raise
            warnings.append(f'{name}: {error}; candidate-review 列缺，寫稿端照寫')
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
            if not separator or not heading or name not in RULE_FILES:
                raise ValueError(f'invalid ruling reference: {reference}')
            if name == OPTIONAL_WRITING_RULE:
                continue
            if heading not in read_inside(root / METHOD, name).decode('utf-8'):
                raise ValueError(f'ruling reference missing: {reference}')
    return {'status': 'PASS', 'version': version, 'method_version': manifest['method_version'],
            'files': len(bundled), 'methods': len(valid_methods), 'warnings': warnings,
            'sources': len(manifest['sources']), 'rulings': len(manifest['ruling_bindings'])}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument('--release-export', action='store_true', help='Allow a release export without Git provenance')
    args = parser.parse_args()
    try:
        print(json.dumps(verify(args.root, release_export=args.release_export), ensure_ascii=False))
    except (ValueError, KeyError, OSError, TypeError) as error:
        print(json.dumps({'status': 'FAIL', 'error': str(error)}, ensure_ascii=False))
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
