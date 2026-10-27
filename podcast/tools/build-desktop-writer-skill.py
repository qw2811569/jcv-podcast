#!/usr/bin/env python3
"""Build the installable desktop-writer Skill ZIP offline from an authorized source root.

Status of every successful build is BUILT_NOT_INSTALLED: the builder never uploads,
installs or overwrites an account Skill, and its receipt is not native app evidence.
"""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import sys
import zipfile
import zlib

SKILL_DIR = 'podcast/skills/desktop-writer'
SCHEMA = 'jcv-desktop-skill-references/1'
BINDING = 'PROGRAM_PROVIDED_SESSION_PACKET'
MAX_FILE = 2 * 1024 * 1024
MAX_TOTAL = 16 * 1024 * 1024
MAX_FILES = 30
ORIGINALS = {'broadcast-script.md', 'title-and-description.md', 'candidate-review.md', 'submission.json'}
TRIGGERS = ('現在開始做Podcast', '錄完了該收尾')
SHA = re.compile(r'[a-f0-9]{64}')
SENSITIVE_NAME = re.compile(r'(?i)(^|/)(\.env(\.[^/]*)?|\.netrc|\.npmrc|\.pypirc|\.git|\.ssh|id_(rsa|ed25519|ecdsa)[^/]*'
                            r'|[^/]*\.(pem|key|p12|pfx)|[^/]*(credential|secret|token|password)[^/]*)(/|$)')
SENSITIVE_CONTENT = re.compile(rb'-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-ant-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{30,}'
                               rb'|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,}'
                               rb'|ntn_[A-Za-z0-9]{30,}|secret_[A-Za-z0-9]{40,}')
# Authored router files must not pin an episode, air date or slot; the program supplies those per session.
FIXED_EPISODE = re.compile(r'EP\.?\s?\d{1,3}|(?<![\w-])ep\d{1,3}(?![\w-])|20\d\d[-/.]\d\d[-/.]\d\d')
FIXED_FIELDS = {'episode', 'air_date', 'slot', 'slot_type', 'weekday', 'active_episode'}


def need(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def load(data):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            need(key not in result, 'DUPLICATE_KEY:' + key)
            result[key] = value
        return result
    return json.loads(data, object_pairs_hook=unique, parse_constant=lambda _: need(False, 'NONFINITE_JSON'))


def relative(value):
    need(isinstance(value, str) and value and '\\' not in value and '\0' not in value
         and not value.startswith('/') and all(p not in ('', '.', '..') for p in value.split('/')), 'PATH_INVALID')
    need(not SENSITIVE_NAME.search(value), 'SENSITIVE_PATH:' + value)
    return value


def no_symlink_chain(path):
    for part in [path, *path.parents]:
        need(not part.is_symlink(), 'SYMLINK_FORBIDDEN:' + str(part))


def safe_root(value):
    path = Path(value).absolute()
    need('..' not in path.parts, 'ROOT_PATH_INVALID')
    no_symlink_chain(path)
    need(path.is_dir(), 'ROOT_NOT_DIRECTORY')
    return path


def read_under(root, rel, limit=MAX_FILE, missing='SOURCE_MISSING'):
    path = root / relative(rel)
    no_symlink_chain(path)
    need(path.resolve().is_relative_to(root.resolve()), 'PATH_ESCAPE:' + rel)
    need(path.exists(), missing + ':' + rel)
    mode = path.lstat().st_mode
    need(stat.S_ISREG(mode), 'NOT_REGULAR_FILE:' + rel)
    need(path.stat().st_size <= limit, 'FILE_TOO_LARGE:' + rel)
    data = path.read_bytes()
    need(len(data) <= limit, 'FILE_TOO_LARGE:' + rel)
    return data


def frontmatter(text, skill_id):
    need(text.startswith('---\n') and '\n---\n' in text[4:], 'SKILL_FRONTMATTER_MISSING')
    head = text[4:text.index('\n---\n', 4)]
    fields = {}
    for line in head.split('\n'):
        key, sep, value = line.partition(':')
        need(sep and key in {'name', 'description'} and key not in fields, 'SKILL_FRONTMATTER_INVALID')
        fields[key] = value.strip()
    need(set(fields) == {'name', 'description'}, 'SKILL_FRONTMATTER_INVALID')
    need(fields['name'] == skill_id and re.fullmatch(r'[a-z0-9-]{1,64}', skill_id), 'SKILL_NAME_INVALID')
    description = fields['description']
    need(0 < len(description) <= 1024 and '<' not in description and '>' not in description, 'SKILL_DESCRIPTION_INVALID')
    need(all(phrase in description for phrase in TRIGGERS), 'SKILL_TRIGGER_MISSING')
    return fields


def jsonl_extract(data, ids, rel):
    lines = {}
    for raw in data.split(b'\n'):
        if not raw.strip():
            continue
        row = load(raw)
        need(isinstance(row, dict) and isinstance(row.get('id'), str), 'EXTRACT_ROW_INVALID:' + rel)
        need(row['id'] not in lines, 'EXTRACT_ID_DUPLICATE:' + row['id'])
        lines[row['id']] = raw + b'\n'
    missing = [value for value in ids if value not in lines]
    need(not missing, 'EXTRACT_ID_MISSING:' + ','.join(missing))
    return {value: lines[value] for value in ids}


def check_pin(entry, data, code):
    need(type(entry.get('bytes')) is int and isinstance(entry.get('sha256'), str) and SHA.fullmatch(entry['sha256']),
         'MANIFEST_PIN_INVALID')
    need(len(data) == entry['bytes'] and digest(data) == entry['sha256'], code)


def collect(source_root):
    root = safe_root(source_root)
    skill = root / SKILL_DIR
    no_symlink_chain(skill)
    need(skill.is_dir(), 'SKILL_SOURCE_MISSING')
    manifest_raw = read_under(root, SKILL_DIR + '/references/source-manifest.json', 256 * 1024)
    manifest = load(manifest_raw)
    need(isinstance(manifest, dict) and manifest.get('schema') == SCHEMA, 'MANIFEST_SCHEMA_INVALID')
    skill_id = manifest.get('skill_id')
    need(isinstance(skill_id, str) and re.fullmatch(r'[a-z0-9-]{1,64}', skill_id), 'MANIFEST_SKILL_ID_INVALID')
    need(isinstance(manifest.get('skill_version'), str) and re.fullmatch(r'\d+\.\d+\.\d+', manifest['skill_version']),
         'MANIFEST_VERSION_INVALID')
    # Episode identity is a per-session program input; a manifest that pins one is the wrong contract.
    need(manifest.get('episode_binding') == BINDING and FIXED_FIELDS.isdisjoint(manifest), 'EPISODE_CONTRACT_INVALID')
    for key in ('authored', 'canonical', 'extracts', 'provenance'):
        need(isinstance(manifest.get(key), list), 'MANIFEST_SECTION_INVALID:' + key)
    need(manifest['canonical'], 'MANIFEST_CANONICAL_EMPTY')

    files = {'SKILL.md': read_under(root, SKILL_DIR + '/SKILL.md'),
             'references/source-manifest.json': manifest_raw}
    rows = [dict(path='SKILL.md', origin='authored'), dict(path='references/source-manifest.json', origin='authored')]

    def claim(reference, data, row):
        relative(reference)
        need(reference.startswith('references/') and reference not in files, 'REFERENCE_COLLISION:' + reference)
        files[reference] = data
        rows.append(dict(path=reference, **row))

    for entry in manifest['authored']:
        reference = entry.get('path')
        need(isinstance(reference, str) and not reference.startswith('references/canonical/'), 'AUTHORED_PATH_INVALID')
        data = read_under(root, SKILL_DIR + '/' + relative(reference))
        check_pin(entry, data, 'AUTHORED_DRIFT:' + reference)
        claim(reference, data, dict(origin='authored'))
    for entry in manifest['canonical']:
        reference, source = entry.get('reference_path'), entry.get('source_repo_path')
        need(isinstance(reference, str) and reference.startswith('references/canonical/')
             and isinstance(source, str) and source.startswith('podcast/') and not source.startswith(SKILL_DIR + '/'),
             'CANONICAL_ENTRY_INVALID')
        data = read_under(root, source, missing='CANONICAL_MISSING')
        check_pin(entry, data, 'CANONICAL_DRIFT:' + source)
        claim(reference, data, dict(origin='canonical', source_repo_path=source, transform='exact bytes'))
    for entry in manifest['extracts']:
        reference, source, ids = entry.get('reference_path'), entry.get('source_repo_path'), entry.get('ids')
        need(isinstance(reference, str) and reference.startswith('references/canonical/') and reference.endswith('.jsonl')
             and isinstance(source, str) and source.endswith('.jsonl') and source.startswith('podcast/')
             and isinstance(ids, list) and ids and len(ids) == len(set(ids))
             and isinstance(entry.get('line_sha256'), dict) and set(entry['line_sha256']) == set(ids),
             'EXTRACT_ENTRY_INVALID')
        lines = jsonl_extract(read_under(root, source, missing='CANONICAL_MISSING'), ids, source)
        for value, line in lines.items():
            need(digest(line) == entry['line_sha256'][value], 'EXTRACT_DRIFT:' + value)
        data = b''.join(lines.values())
        check_pin(entry, data, 'EXTRACT_DRIFT:' + reference)
        claim(reference, data, dict(origin='canonical-extract', source_repo_path=source,
                                    transform='exact JSONL lines selected by id, listed order'))
    provenance = []
    for entry in manifest['provenance']:
        source = entry.get('source_repo_path')
        need(isinstance(source, str), 'PROVENANCE_ENTRY_INVALID')
        data = read_under(root, source, missing='PROVENANCE_MISSING')
        check_pin(entry, data, 'PROVENANCE_DRIFT:' + source)
        provenance.append(dict(source_repo_path=source, bytes=len(data), sha256=digest(data), packaged=False))

    # Exactly the listed files may live in the source directory; strays (outbox data, .env, copies) refuse.
    expected = {'SKILL.md', 'references/source-manifest.json'} | {e['path'] for e in manifest['authored']}
    actual = set()
    for path in skill.rglob('*'):
        need(not path.is_symlink(), 'SYMLINK_FORBIDDEN:' + str(path))
        need(not SENSITIVE_NAME.search(path.relative_to(skill).as_posix()), 'SENSITIVE_PATH:' + path.name)
        if path.is_file():
            actual.add(path.relative_to(skill).as_posix())
        else:
            need(path.is_dir(), 'NOT_REGULAR_FILE:' + str(path))
    need(actual == expected, 'SKILL_UNLISTED_FILE:' + ','.join(sorted(actual ^ expected)))

    need(len(files) <= MAX_FILES and sum(map(len, files.values())) <= MAX_TOTAL, 'SKILL_TOO_LARGE')
    for name, data in files.items():
        need(not SENSITIVE_CONTENT.search(data), 'SENSITIVE_CONTENT:' + name)
    text = files['SKILL.md'].decode('utf-8')
    frontmatter(text, skill_id)
    for name in ['SKILL.md', *[e['path'] for e in manifest['authored']]]:
        found = FIXED_EPISODE.search(files[name].decode('utf-8'))
        need(found is None, 'EPISODE_CONTRACT_INVALID:' + name + ':' + (found.group(0) if found else ''))
    links = re.findall(r'\]\((references/[^)#]+)\)', text)
    for link in links:
        need(link in files, 'SKILL_LINK_MISSING:' + link)
    need('references/source-manifest.json' in links, 'SKILL_MANIFEST_LINK_MISSING')
    for name, data in files.items():
        if name.endswith(('.md', '.json', '.jsonl')):
            data.decode('utf-8')
    return root, skill, manifest, files, rows, provenance


def archive(skill_id, files):
    payload = io.BytesIO()
    with zipfile.ZipFile(payload, 'w') as target:
        for name, raw in sorted(files.items()):
            info = zipfile.ZipInfo(f'{skill_id}/{name}', date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o100444 << 16
            target.writestr(info, raw, compresslevel=9)
    return payload.getvalue()


def inspect(data, skill_id, files):
    with zipfile.ZipFile(io.BytesIO(data)) as source:
        need(source.testzip() is None, 'SKILL_ZIP_CRC_FAILURE')
        names = source.namelist()
        need(names == sorted(f'{skill_id}/{name}' for name in files), 'SKILL_ZIP_LISTING_MISMATCH')
        for name, raw in files.items():
            need(source.read(f'{skill_id}/{name}') == raw, 'SKILL_ZIP_READBACK_FAILURE:' + name)


def outside_exchange_outbox(path):
    # The builder is never told where the exchange lives, so the outbox is recognised from the path itself: no
    # ancestor (lexical or resolved) may be named outbox, which also covers an empty outbox/ or outbox/r0/ and
    # any deeper directory, and no ancestor may already hold a candidate original under its fixed name.
    resolved = path.parent.resolve()
    for ancestor in (*path.parents, resolved, *resolved.parents):
        need(ancestor.name.casefold() != 'outbox', 'OUTPUT_IN_EXCHANGE_OUTBOX:' + str(ancestor))
        need(not any(os.path.lexists(ancestor / name) for name in ORIGINALS), 'OUTPUT_IN_EXCHANGE_OUTBOX:' + str(ancestor))


def check_output(path, suffix, skill, inputs):
    path = Path(path).absolute()
    need('..' not in path.parts and path.suffix == suffix, 'OUTPUT_PATH_INVALID')
    parent = path.parent
    no_symlink_chain(parent)
    outside_exchange_outbox(path)
    need(not os.path.lexists(path), 'OUTPUT_EXISTS')
    need(parent.is_dir(), 'OUTPUT_PARENT_MISSING')
    need(not path.is_relative_to(skill), 'OUTPUT_INSIDE_SKILL_SOURCE')
    need(path not in inputs, 'OUTPUT_OVERWRITES_SOURCE')
    return path


def write_new(path, data):
    with path.open('xb') as stream:
        stream.write(data)
    need(path.read_bytes() == data, 'OUTPUT_READBACK_FAILURE')


def build(source_root, output, receipt=None):
    root, skill, manifest, files, rows, provenance = collect(source_root)
    inputs = {(skill / row['path']).absolute() for row in rows if row['origin'] == 'authored'}
    inputs |= {(root / row['source_repo_path']).absolute() for row in rows if 'source_repo_path' in row}
    out = check_output(output, '.zip', skill, inputs)
    receipt_path = check_output(receipt, '.json', skill, inputs) if receipt is not None else None
    need(receipt_path != out, 'OUTPUT_PATH_INVALID')
    data = archive(manifest['skill_id'], files)
    inspect(data, manifest['skill_id'], files)
    for row in rows:
        row.update(bytes=len(files[row['path']]), sha256=digest(files[row['path']]))
    result = {
        'schema': 'jcv-desktop-skill-build/1', 'status': 'BUILT_NOT_INSTALLED',
        'skill_id': manifest['skill_id'], 'skill_version': manifest['skill_version'],
        'zip_name': out.name, 'zip_bytes': len(data), 'zip_sha256': digest(data),
        'skill_md_sha256': digest(files['SKILL.md']),
        'source_manifest_sha256': digest(files['references/source-manifest.json']),
        'file_count': len(files), 'files': sorted(rows, key=lambda row: row['path']), 'provenance': provenance,
        'episode_binding': BINDING, 'account_install_performed': False, 'native_desktop_verified': False,
        'toolchain': {'python': '.'.join(map(str, sys.version_info[:3])), 'zlib': zlib.ZLIB_RUNTIME_VERSION},
    }
    write_new(out, data)
    inspect(out.read_bytes(), manifest['skill_id'], files)
    if receipt_path is not None:
        write_new(receipt_path, (json.dumps(result, ensure_ascii=False, indent=2) + '\n').encode())
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-root', required=True, help='authorized repo root that contains podcast/')
    parser.add_argument('--output', required=True, help='new .zip path; existing files are never replaced')
    parser.add_argument('--receipt', help='optional new .json receipt path')
    args = parser.parse_args()
    try:
        print(json.dumps(build(args.source_root, args.output, args.receipt), ensure_ascii=False, indent=2))
    except (ValueError, OSError, KeyError, TypeError, UnicodeError, zipfile.BadZipFile) as error:
        parser.exit(2, f'{error}\n')
