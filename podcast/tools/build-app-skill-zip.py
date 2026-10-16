#!/usr/bin/env python3
"""Build a portable Skill ZIP from exact canonical reference copies, offline."""
import argparse
import hashlib
import json
from pathlib import Path
import zipfile


def digest(data):
    return hashlib.sha256(data).hexdigest()


def build(skill_dir, output):
    skill_dir = Path(skill_dir)
    output = Path(output)
    if skill_dir.is_symlink() or not skill_dir.is_dir():
        raise ValueError('SKILL_ROOT_INVALID')
    source_manifest = skill_dir / 'references/source-manifest.json'
    manifest = json.loads(source_manifest.read_bytes())
    if manifest.get('schema') != 'jcv-skill-references/1' or manifest.get('skill_id') != skill_dir.name:
        raise ValueError('SKILL_MANIFEST_INVALID')
    names = ['SKILL.md', 'references/source-manifest.json']
    for entry in manifest['files']:
        rel = entry['path']
        if not rel.startswith('references/') or any(p in ('', '.', '..') for p in rel.split('/')) or '\\' in rel:
            raise ValueError('SKILL_REFERENCE_PATH_INVALID')
        if rel in names:
            raise ValueError('SKILL_REFERENCE_DUPLICATE')
        names.append(rel)
    files = {}
    for name in names:
        file = skill_dir / name
        if any(parent.is_symlink() for parent in [file, *file.parents]):
            raise ValueError('SKILL_SYMLINK_FORBIDDEN')
        if not file.is_file():
            raise ValueError('SKILL_FILE_MISSING')
        files[name] = file.read_bytes()
    actual = {p.relative_to(skill_dir).as_posix() for p in skill_dir.rglob('*') if p.is_file() or p.is_symlink()}
    if actual != set(names):
        raise ValueError('SKILL_UNLISTED_FILE')
    for entry in manifest['files']:
        raw = files[entry['path']]
        if len(raw) != entry['bytes'] or digest(raw) != entry['sha256']:
            raise ValueError('SKILL_REFERENCE_DRIFT:' + entry['path'])
    if not files['SKILL.md'].startswith(b'---\n'):
        raise ValueError('SKILL_FRONTMATTER_MISSING')
    output.parent.mkdir(parents=True, exist_ok=True)
    # Exclusive creation: an existing delivery is never silently replaced.
    with output.open('xb') as stream:
        with zipfile.ZipFile(stream, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
            for name, raw in sorted(files.items()):
                info = zipfile.ZipInfo(f'{skill_dir.name}/{name}', date_time=(1980, 1, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o100444 << 16
                archive.writestr(info, raw)
    with zipfile.ZipFile(output) as archive:
        if archive.testzip() is not None:
            raise ValueError('SKILL_ZIP_CRC_FAILURE')
        for name, raw in files.items():
            if archive.read(f'{skill_dir.name}/{name}') != raw:
                raise ValueError('SKILL_ZIP_READBACK_FAILURE')
    return {'schema': 'jcv-app-skill-zip/1', 'skill_id': manifest['skill_id'], 'version': manifest['skill_version'],
            'skill_sha256': digest(files['SKILL.md']), 'skill_fingerprint': 'sha256(SKILL.md raw bytes); reference files pinned by references/source-manifest.json',
            'references_manifest_sha256': digest(files['references/source-manifest.json']),
            'zip_sha256': digest(output.read_bytes()), 'file_count': len(files),
            'status': 'DRAFT_PENDING_CLAUDE_REVIEW', 'cloud_upload_performed': False}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--skill-dir', required=True)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(build(args.skill_dir, args.output), ensure_ascii=False, indent=2))
    except (ValueError, OSError, KeyError, zipfile.BadZipFile) as error:
        parser.exit(2, f'{error}\n')
