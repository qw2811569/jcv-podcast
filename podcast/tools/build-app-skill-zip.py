#!/usr/bin/env python3
"""Build portable Skill ZIPs offline; optional package mode copies exact frozen snapshots."""
import argparse
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import zipfile
import tempfile


def digest(data):
    return hashlib.sha256(data).hexdigest()


def intake_module():
    path = Path(__file__).with_name('ep65-app-intake.py')
    spec = importlib.util.spec_from_file_location('ep65_skill_intake', path)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


def repetition_section(value):
    # Same byte boundaries as the preserved PR9 section receipt. No rewriting.
    start = '### 同集論點重複\n\n'.encode()
    end = '\n週五事件開獎'.encode()
    if value.count(start) != 1 or end not in value.split(start, 1)[1]:
        raise ValueError('SKILL_PR9_SECTION_MISSING')
    return (start + value.split(start, 1)[1].split(end, 1)[0]).rstrip(b'\n') + b'\n'


def bind_frozen_methods(manifest, files, package_dir, package_sha):
    intake = intake_module()
    proof = intake.package_proof(package_dir, package_sha)
    root = intake.safe_root(package_dir)
    mapping = {row['source_path']:row['reference_path'] for row in manifest['reference_method_map']}
    if len(mapping) != len(manifest['reference_method_map']):
        raise ValueError('SKILL_METHOD_MAP_INVALID')
    # Freeze inputs, never latest canonical files, are authoritative for this bundle.
    inputs = proof['method_inputs']
    if not inputs or 'editorial-method.md' not in {row['source_path'] for row in inputs}:
        raise ValueError('SKILL_PR9_FROZEN_EDITORIAL_MISSING')
    skill_only = sorted(set(mapping) - {row['source_path'] for row in inputs})
    if skill_only:
        raise ValueError('SKILL_METHOD_NOT_IN_FREEZE:' + ','.join(skill_only))
    template_section = repetition_section(files[mapping['editorial-method.md']])
    if digest(template_section) != manifest['pr9']['repetition_section_sha256']:
        raise ValueError('SKILL_PR9_TEMPLATE_DRIFT')
    entries = {row['path']:row for row in manifest['files']}
    for row in inputs:
        source = intake.relative(row['source_path'])
        reference = mapping.get(source, 'references/frozen-methods/' + source)
        # A new nested identity must not overwrite an existing mapped/delivery reference.
        if source not in mapping and reference in files:
            raise ValueError('SKILL_REFERENCE_COLLISION')
        value = intake.read(root/'sources', row['snapshot_path'])
        if len(value) != row['bytes'] or digest(value) != row['sha256']:
            raise ValueError('SKILL_METHOD_SNAPSHOT_DRIFT')
        if source == 'editorial-method.md' and repetition_section(value) != template_section:
            raise ValueError('SKILL_PR9_FROZEN_DRIFT')
        files[reference] = value
        entries[reference] = dict(path=reference, source_repo_path='podcast/' + source,
                                 source_sha256=row['sha256'], bytes=row['bytes'], sha256=row['sha256'],
                                 transform='exact same-package frozen method snapshot; no canonical fallback')
        mapping[source] = reference
    method_path = 'ep65/cowork/method-snapshots/manifest.json'
    method_entry = next(row for row in proof['manifest']['files'] if row['path'] == method_path)
    manifest.update(skill_version='0.5.0-ep65', files=sorted(entries.values(), key=lambda row:row['path']),
                    reference_method_map=[dict(source_path=source,reference_path=reference) for source,reference in sorted(mapping.items())],
                    frozen_package=dict(manifest_sha256=package_sha, method_manifest_path=method_path,
                                        method_manifest_sha256=method_entry['sha256'], method_count=len(inputs)))
    text = files['SKILL.md'].decode('utf-8').replace('版本 0.4.0-ep65。','版本 0.5.0-ep65。')
    old = '收件程式依 reference_method_map'
    before, rest = text.split(old, 1)
    _, after = rest.split('公開寫作前讀', 1)
    text = before + ('收件程式依 reference_method_map 要求本包所有 method snapshots 全數 exact bytes/SHA 納入 references；缺一份或漂移即拒收。'
                    '本版綁定 source-manifest.json 的 frozen_package：僅可用同一 manifest SHA，不能拿 canonical 最新版或別包方法替代。'
                    'editorial-method 的 PR #9 同集論點重複原節須與 freeze 相同，異版交上游處理，不改 snapshot。'
                    '規則只引用該節，不另訂詞表或次數門檻。'
                    ' references 都釘在 [source-manifest.json](references/source-manifest.json)。\n\n'
                    '同包方法逐份入口（包含完整歷史原件，唯讀，不授權執行）：\n\n')
    text += ''.join('- ['+source+']('+reference+')\n' for source,reference in sorted(mapping.items()))
    files['SKILL.md'] = (text + '\n公開寫作前讀' + after).encode()
    files['references/source-manifest.json'] = (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
    return intake


def build(skill_dir, output, package_dir=None, package_sha=None):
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
    if (package_dir is None) != (package_sha is None):
        raise ValueError('SKILL_PACKAGE_ARGUMENTS_REQUIRED')
    intake = bind_frozen_methods(manifest, files, package_dir, package_sha) if package_dir is not None else None
    payload = io.BytesIO()
    with zipfile.ZipFile(payload, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
        for name, raw in sorted(files.items()):
            info = zipfile.ZipInfo(f'{skill_dir.name}/{name}', date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100444 << 16
            archive.writestr(info, raw)
    data = payload.getvalue()
    if intake is not None:
        # Validate the actual archive with the unchanged coverage guard before any delivery write.
        with tempfile.TemporaryDirectory(prefix='ep65-skill-verify-') as temp:
            candidate = Path(temp)/'skill.zip'; candidate.write_bytes(data)
            intake.verify_skill_methods(package_dir, package_sha, candidate, digest(data))
    output.parent.mkdir(parents=True, exist_ok=True)
    # Exclusive creation: an existing delivery is never silently replaced.
    with output.open('xb') as stream:
        stream.write(data)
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
            'status': 'DRAFT_PENDING_CLAUDE_REVIEW', 'cloud_upload_performed': False,
            'frozen_package': manifest.get('frozen_package'), 'native_app_verified': False}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--skill-dir', required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--package-dir')
    parser.add_argument('--package-sha')
    args = parser.parse_args()
    try:
        print(json.dumps(build(args.skill_dir, args.output, args.package_dir, args.package_sha), ensure_ascii=False, indent=2))
    except (ValueError, OSError, KeyError, TypeError, UnicodeError, zipfile.BadZipFile) as error:
        parser.exit(2, f'{error}\n')
