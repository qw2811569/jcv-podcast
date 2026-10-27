#!/usr/bin/env python3
"""EP65 B offline intake. Integrity and canonical structure only; no models or remote writes."""
import argparse
import datetime as dt
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import zipfile

SHA = re.compile(r'[a-f0-9]{64}')
FILES = {'broadcast-script.md', 'title-and-description.md', 'candidate-review.md'}
SKILL = 'jcv-ep65-app-writer'
VERSIONS = {'0.3.0-ep65', '0.4.0-ep65', '0.5.0-ep65'}
DELIVERY_REFERENCE = 'references/app-self-review-contract.md'
DELIVERY_SOURCE = ('podcast/review/claude-app-skills-pilot-2026-10-16/app-trial-ep65/'
                   'skill-source/jcv-ep65-app-writer/' + DELIVERY_REFERENCE)
MAX = 2 * 1024 * 1024


def need(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False) + '\n').encode()


def load(data):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            need(key not in result, 'DUPLICATE_KEY:' + key)
            result[key] = value
        return result
    return json.loads(data, object_pairs_hook=unique, parse_constant=lambda _: need(False, 'NONFINITE_JSON'))


def safe_root(value):
    path = Path(value).absolute()
    need('..' not in path.parts, 'ROOT_PATH_INVALID')
    for part in [path, *path.parents]:
        need(not part.is_symlink(), 'SYMLINK_FORBIDDEN')
    need(path.is_dir(), 'ROOT_NOT_DIRECTORY')
    return path


def relative(value):
    need(isinstance(value, str) and value and '\\' not in value and '\0' not in value
         and not value.startswith('/') and all(p not in ('', '.', '..') for p in value.split('/')), 'PATH_INVALID')
    return value


def read(root, name, limit=MAX, text=True):
    path = root / relative(name)
    for part in [path, *path.parents]:
        need(not part.is_symlink(), 'SYMLINK_FORBIDDEN')
    # O_NOFOLLOW plus fstat prevent reading a replaced symlink, pipe or device.
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(stream.fileno())
        need(stat.S_ISREG(info.st_mode) and 0 < info.st_size <= limit, 'FILE_INVALID_OR_TOO_LARGE')
        data = stream.read(limit + 1)
    need(0 < len(data) <= limit, 'FILE_INVALID_OR_TOO_LARGE')
    if text:
        decoded = data.decode('utf-8')
        need('\0' not in decoded, 'INVALID_TEXT')
    return data


def inventory(root):
    files = set()
    count = 0
    for current, dirs, names in os.walk(root, followlinks=False):
        for name in dirs + names:
            child = Path(current) / name
            count += 1
            need(count <= 1000 and len(child.relative_to(root).parts) <= 16, 'FILES_TREE_LIMIT')
            need(not child.is_symlink(), 'SYMLINK_FORBIDDEN')
        for name in names:
            files.add((Path(current) / name).relative_to(root).as_posix())
    return files


def verify_files(root, entries, metadata, limit=MAX, total_limit=20*MAX, text=True):
    need(isinstance(entries, list) and 0 < len(entries) <= 100, 'FILES_INVALID')
    files = {}
    total = 0
    for entry in entries:
        name = relative(entry['path'])
        need(name not in files and name not in metadata and type(entry['bytes']) is int
             and 0 < entry['bytes'] <= limit and SHA.fullmatch(entry['sha256']), 'FILES_INVALID')
        value = read(root, name, limit=limit, text=text)
        need(len(value) == entry['bytes'] and digest(value) == entry['sha256'], 'FILE_DRIFT:' + name)
        total += len(value)
        need(total <= total_limit, 'FILES_TOO_LARGE')
        files[name] = value
    need(inventory(root) == set(files) | set(metadata), 'FILES_UNLISTED_OR_MISSING')
    return files


def package_proof(directory, expected):
    path = Path(__file__).with_name('ep65-package-proof.py')
    need(path.is_file() and not path.is_symlink(), 'PACKAGE_PROOF_HELPER_MISSING')
    spec = importlib.util.spec_from_file_location('ep65_package_proof', path)
    proof = importlib.util.module_from_spec(spec); spec.loader.exec_module(proof)
    return proof.verify_frozen_run(directory, expected)


def verify_package(directory, expected):
    package_proof(directory, expected)
    manifest = read(safe_root(directory), 'manifest.json', 4 * 1024 * 1024)
    need(digest(manifest) == expected, 'PACKAGE_SHA_MISMATCH')
    return manifest



def verify_skill(file, expected):
    path = Path(file).absolute()
    safe_root(path.parent)
    need(not path.is_symlink() and path.is_file() and path.stat().st_size <= 8 * MAX, 'SKILL_FILE_INVALID')
    data = path.read_bytes()
    need(isinstance(expected, str) and SHA.fullmatch(expected) and digest(data) == expected, 'SKILL_SHA_MISMATCH')
    with zipfile.ZipFile(path) as archive:
        infos = archive.infolist()
        names = [i.filename for i in infos]
        need(len(names) == len(set(names)) and 3 <= len(names) <= 30, 'SKILL_FILES_INVALID')
        for info in infos:
            relative(info.filename)
            need(info.filename.startswith(SKILL + '/') and not info.is_dir() and info.file_size <= MAX
                 and not stat.S_ISLNK(info.external_attr >> 16), 'SKILL_PATH_INVALID')
        need(sum(i.file_size for i in infos) <= 8 * MAX, 'SKILL_TOO_LARGE')
        need(archive.testzip() is None, 'SKILL_CRC_FAILURE')
        blobs = {name[len(SKILL)+1:]: archive.read(name) for name in names}
    need('SKILL.md' in blobs and 'references/source-manifest.json' in blobs, 'SKILL_MANIFEST_MISSING')
    manifest = load(blobs['references/source-manifest.json'])
    need(manifest.get('schema') == 'jcv-skill-references/1' and manifest.get('skill_id') == SKILL
         and manifest.get('skill_version') in VERSIONS, 'SKILL_MANIFEST_INVALID')
    listed = {'SKILL.md', 'references/source-manifest.json'}
    for entry in manifest['files']:
        name = relative(entry['path'])
        need(name.startswith('references/') and name not in listed and name in blobs, 'SKILL_REFERENCE_INVALID')
        listed.add(name)
        need(len(blobs[name]) == entry['bytes'] and digest(blobs[name]) == entry['sha256'], 'SKILL_REFERENCE_DRIFT')
    need(set(blobs) == listed, 'SKILL_UNLISTED_FILE')
    text = blobs['SKILL.md'].decode('utf-8')
    need(text.startswith('---\n') and re.search(r'^name: ' + SKILL + r'\s*$', text, re.M), 'SKILL_FRONTMATTER_INVALID')
    for link in re.findall(r'\]\((references/[^)]+)\)', text):
        need(link in blobs, 'SKILL_LINK_MISSING:' + link)
    mapping = manifest.get('reference_method_map')
    need(isinstance(mapping, list), 'SKILL_METHOD_MAP_INVALID')
    mapped_sources = set(); mapped_refs = set()
    entries = {row['path']:row for row in manifest['files']}
    for row in mapping:
        source = relative(row['source_path']); reference = relative(row['reference_path'])
        need(reference in entries and source not in mapped_sources and reference not in mapped_refs
             and entries[reference].get('source_repo_path') == 'podcast/' + source, 'SKILL_METHOD_MAP_INVALID')
        mapped_sources.add(source); mapped_refs.add(reference)
    delivery = {DELIVERY_REFERENCE} if manifest['skill_version'] in {'0.4.0-ep65', '0.5.0-ep65'} else set()
    need(mapped_refs.isdisjoint(delivery) and mapped_refs | delivery == set(entries), 'SKILL_METHOD_MAP_INVALID')
    if delivery:
        item = entries[DELIVERY_REFERENCE]
        need(item.get('source_repo_path') == DELIVERY_SOURCE and item.get('source_sha256') == item['sha256'],
             'SKILL_METHOD_MAP_INVALID')
    if manifest['skill_version'] == '0.5.0-ep65':
        frozen = manifest.get('frozen_package')
        need(isinstance(frozen, dict) and isinstance(frozen.get('manifest_sha256'), str)
             and SHA.fullmatch(frozen['manifest_sha256'])
             and isinstance(frozen.get('method_manifest_sha256'), str) and SHA.fullmatch(frozen['method_manifest_sha256'])
             and frozen.get('method_manifest_path') == 'ep65/cowork/method-snapshots/manifest.json'
             and type(frozen.get('method_count')) is int and 0 < frozen['method_count'] <= len(mapping),
             'SKILL_PACKAGE_BINDING_INVALID')
    return {'skill_id': SKILL, 'version': manifest['skill_version'], 'zip_sha256': expected,
            'skill_sha256': digest(blobs['SKILL.md']), 'references': len(manifest['files']), 'files': len(blobs)}


def verify_skill_methods(package_dir, package_sha, skill_zip, skill_sha):
    proof = package_proof(package_dir, package_sha)
    verify_skill(skill_zip, skill_sha)
    with zipfile.ZipFile(skill_zip) as archive:
        prefix = SKILL + '/'
        refs = load(archive.read(prefix + 'references/source-manifest.json'))
        if refs['skill_version'] == '0.5.0-ep65':
            frozen = refs['frozen_package']
            method_manifest = next(row for row in proof['manifest']['files'] if row['path'] == frozen['method_manifest_path'])
            need(frozen['manifest_sha256'] == package_sha
                 and frozen['method_manifest_sha256'] == method_manifest['sha256']
                 and frozen['method_count'] == len(proof['method_inputs']), 'SKILL_PACKAGE_MISMATCH')
        mapping = {r['source_path']:r['reference_path'] for r in refs['reference_method_map']}
        snapshots = {r['source_path']:r for r in proof['method_inputs']}
        package_only = sorted(set(snapshots) - set(mapping))
        need(not package_only, 'SKILL_METHOD_MISSING:' + ','.join(package_only))
        skill_only = sorted(set(mapping) - set(snapshots))
        if refs['skill_version'] == '0.5.0-ep65':
            need(not skill_only, 'SKILL_METHOD_NOT_IN_FREEZE:' + ','.join(skill_only))
        compared = []
        for source in sorted(set(mapping) & set(snapshots)):
            value = archive.read(prefix + mapping[source]); snapshot = snapshots[source]
            need(len(value) == snapshot['bytes'] and digest(value) == snapshot['sha256'], 'SKILL_METHOD_DRIFT:' + source)
            compared.append({'source_path':source, 'reference_path':mapping[source], 'sha256':digest(value)})
    return {'compared':compared, 'package_only':package_only,
            'skill_only':skill_only}


def validate_script(script, validator_root=None):
    # Invoke the existing recording gate parser/selector and episode-type contract.
    root = safe_root(validator_root or Path(__file__).resolve().parents[1])
    module = root / 'tools/lib/recording-draft-segments.mjs'
    need(module.is_file() and not module.is_symlink(), 'SCRIPT_VALIDATOR_UNAVAILABLE')
    code = """import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const [root] = process.argv.slice(1);
const {inspectDraftSegments} = await import(pathToFileURL(root+'/tools/lib/recording-draft-segments.mjs'));
const config=JSON.parse(fs.readFileSync(root+'/tools/episode-types.json','utf8'));
const script=fs.readFileSync(0,'utf8');
console.log(JSON.stringify(inspectDraftSegments({type:config.types.wed}, 'ep65', ()=>script)));
"""
    try:
        checked = subprocess.run(['node','--input-type=module','-e',code,str(root)],input=script,
                                 text=True,capture_output=True,timeout=20)
    except (OSError, subprocess.TimeoutExpired):
        raise ValueError('SCRIPT_VALIDATOR_UNAVAILABLE') from None
    need(checked.returncode == 0 and len(checked.stdout.encode()) <= 65536, 'SCRIPT_VALIDATOR_FAILED')
    errors = load(checked.stdout)
    need(isinstance(errors,list) and not errors, 'SCRIPT_CANONICAL_SEGMENTS_INVALID')
    # Title identity complements the canonical segment validator; it does not replace it.
    need(re.match(r'^# EP\.?65(?:[\s｜|]|$)',script), 'SCRIPT_EPISODE_OR_STRUCTURE_INVALID')
    return {'validator':'tools/lib/recording-draft-segments.mjs', 'episode_types':'tools/episode-types.json', 'errors':errors}


def identity(manifest):
    return {key: manifest[key] for key in ['episode', 'candidate', 'revision', 'package_sha256',
            'skill_zip_sha256', 'parent_subject_sha256', 'files']}


def verify_received(directory):
    root = safe_root(directory)
    manifest = load(read(root, 'manifest.json'))
    need(manifest['subject_sha256'] == digest(canonical(identity(manifest))), 'RECEIPT_SUBJECT_DRIFT')
    need(digest(read(root, 'submission.json')) == manifest['submission_sha256'], 'RECEIPT_SUBMISSION_DRIFT')
    verify_files(root, manifest['files'], {'manifest.json', 'submission.json'})
    return manifest


def validate_declaration(meta):
    need(meta['author_platform'] == 'Claude app' and isinstance(meta['visible_model'], str) and meta['visible_model'].strip()
         and isinstance(meta['app_session_url'], str) and re.fullmatch(r'https://claude\.ai/chat/[A-Za-z0-9-]{8,100}', meta['app_session_url']), 'APP_PROVENANCE_REQUIRED')
    try:
        exported = dt.datetime.fromisoformat(meta['exported_at'])
        need(exported.tzinfo is not None and exported <= dt.datetime.now(dt.timezone.utc), 'SUBMISSION_TIME_INVALID')
    except (TypeError, ValueError):
        raise ValueError('SUBMISSION_TIME_INVALID') from None
    revision = meta['revision']
    need(type(revision) is int and revision in (0, 1), 'REVISION_LIMIT')
    parent = meta['parent_subject_sha256']
    need(parent is None if revision == 0 else isinstance(parent, str) and SHA.fullmatch(parent), 'REVISION_PARENT_INVALID')
    return revision, parent


def receive(package_dir, package_sha, skill_zip, skill_sha, submission_dir, output_root, validator_root=None):
    package_bytes = verify_package(package_dir, package_sha)
    skill = verify_skill(skill_zip, skill_sha)
    method_proof = verify_skill_methods(package_dir, package_sha, skill_zip, skill_sha)
    root = safe_root(submission_dir)
    submission = read(root, 'submission.json', 64 * 1024)
    meta = load(submission)
    fields = {'schema','episode','candidate','author_platform','package_sha256','skill_zip_sha256','revision',
              'parent_subject_sha256','app_session_url','visible_model','exported_at','files'}
    need(set(meta) == fields and meta['schema'] == 'jcv-ep65-app-submission/1', 'SUBMISSION_SCHEMA_INVALID')
    need(meta['episode'] == 'ep65' and meta['candidate'] == 'B', 'SUBMISSION_EPISODE_MISMATCH')
    need(meta['package_sha256'] == package_sha, 'SUBMISSION_PACKAGE_MISMATCH')
    need(meta['skill_zip_sha256'] == skill_sha, 'SUBMISSION_SKILL_MISMATCH')
    revision, parent = validate_declaration(meta)
    files = verify_files(root, meta['files'], {'submission.json'})
    need(set(files) == FILES, 'SUBMISSION_FILES_INVALID')
    script = files['broadcast-script.md'].decode('utf-8')
    structure = validate_script(script, validator_root)
    record = {**identity(meta), 'files': sorted(meta['files'], key=lambda row: row['path'])}
    subject = digest(canonical(record))
    record.update(schema='jcv-ep65-app-intake/1', subject_sha256=subject, submission_sha256=digest(submission),
                  status='RECEIVED_UNREVIEWED', recording_ready=False, publication_allowed=False,
                  received_at=dt.datetime.now(dt.timezone.utc).isoformat(), skill=skill, method_proof=method_proof, structure=structure,
                  provenance={'status':'CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED',
                              **{key:meta[key] for key in ['author_platform','app_session_url','visible_model','exported_at']}})
    output = Path(output_root).absolute()
    need('..' not in output.parts, 'OUTPUT_PATH_INVALID')
    # Keep input bytes and canonical episode trees outside the intake store.
    for source in [Path(package_dir).absolute(), root, Path(skill_zip).absolute()]:
        need(not output.is_relative_to(source) and not source.is_relative_to(output), 'OUTPUT_INPUT_OVERLAP')
    canonical_podcast = Path(__file__).resolve().parents[1]
    if output.is_relative_to(canonical_podcast):
        rel = output.relative_to(canonical_podcast)
        need(not rel.parts or not re.fullmatch(r'ep\d+', rel.parts[0]), 'OUTPUT_CANONICAL_EPISODE_FORBIDDEN')
    for part in [output, *output.parents]:
        need(not part.is_symlink(), 'SYMLINK_FORBIDDEN')
    output.mkdir(parents=True, exist_ok=True)
    output = safe_root(output)
    fd = os.open(output / '.intake.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'a') as lock:
        need(stat.S_ISREG(os.fstat(lock.fileno()).st_mode), 'INTAKE_LOCK_INVALID')
        fcntl.flock(lock, fcntl.LOCK_EX)
        need(verify_package(package_dir, package_sha) == package_bytes, 'PACKAGE_DRIFT')
        verify_skill(skill_zip, skill_sha)
        need(not list(output.glob('.pending-*')), 'INTAKE_INTERRUPTED_PRESERVE_PENDING')
        existing = {}
        for generation in [0, 1]:
            path = output / f'r{generation}'
            if path.exists() or path.is_symlink():
                existing[generation] = verify_received(path)
        if revision in existing:
            old = existing[revision]
            need(old['subject_sha256'] == subject and old['submission_sha256'] == digest(submission), 'LINEAGE_CONFLICT')
            return {**old, 'directory':str(output/f'r{revision}'), 'status':'NOOP'}
        if revision == 0:
            need(not existing, 'LINEAGE_CONFLICT')
        else:
            initial = existing.get(0)
            need(initial is not None and initial['subject_sha256'] == parent and initial['package_sha256'] == package_sha
                 and initial['skill_zip_sha256'] == skill_sha, 'LINEAGE_MISMATCH')
        temporary = Path(tempfile.mkdtemp(prefix='.pending-', dir=output))
        # On error preserve the pending directory and original bytes for diagnosis.
        for name, value in {**files, 'submission.json':submission, 'manifest.json':canonical(record)}.items():
            with (temporary/name).open('xb') as stream:
                stream.write(value); stream.flush(); os.fsync(stream.fileno())
            (temporary/name).chmod(0o444)
        verify_received(temporary)
        os.rename(temporary, output / f'r{revision}')
        sync_fd = os.open(output, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(sync_fd)
        finally:
            os.close(sync_fd)
    return {**record, 'directory':str(output/f'r{revision}')}


def prepare_submission(package_dir, package_sha, skill_zip, skill_sha, submission_dir, revision, parent,
                       app_session_url, visible_model, exported_at, validator_root=None):
    """Operator explicitly declares app provenance; tool only calculates original byte hashes."""
    verify_package(package_dir, package_sha)
    verify_skill(skill_zip, skill_sha)
    verify_skill_methods(package_dir, package_sha, skill_zip, skill_sha)
    root = safe_root(submission_dir)
    need(inventory(root) == FILES, 'SUBMISSION_FILES_INVALID_OR_ALREADY_PREPARED')
    entries = []
    for name in sorted(FILES):
        data = read(root, name)
        entries.append({'path':name,'bytes':len(data),'sha256':digest(data)})
    validate_script(read(root, 'broadcast-script.md').decode('utf-8'), validator_root)
    meta = {'schema':'jcv-ep65-app-submission/1','episode':'ep65','candidate':'B','author_platform':'Claude app',
            'package_sha256':package_sha,'skill_zip_sha256':skill_sha,'revision':revision,
            'parent_subject_sha256':parent,'app_session_url':app_session_url,'visible_model':visible_model,
            'exported_at':exported_at,'files':entries}
    validate_declaration(meta)
    with (root/'submission.json').open('xb') as stream:
        stream.write(canonical(meta))
    return meta


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    verify = sub.add_parser('verify-skill')
    verify.add_argument('--skill-zip', required=True); verify.add_argument('--skill-sha', required=True)
    package = sub.add_parser('verify-package')
    package.add_argument('--package-dir', required=True); package.add_argument('--package-sha', required=True)
    intake = sub.add_parser('receive')
    prepare = sub.add_parser('prepare')
    for command in [intake, prepare]:
        for key in ['package-dir','package-sha','skill-zip','skill-sha','submission-dir']:
            command.add_argument('--'+key, required=True)
    intake.add_argument('--output-root', required=True)
    for command in [intake, prepare]: command.add_argument('--validator-root')
    prepare.add_argument('--revision', type=int, choices=[0,1], required=True)
    prepare.add_argument('--parent-subject-sha')
    for key in ['app-session-url','visible-model','exported-at']:
        prepare.add_argument('--'+key, required=True)
    args = parser.parse_args()
    try:
        if args.command == 'verify-skill':
            result = verify_skill(args.skill_zip, args.skill_sha)
        elif args.command == 'verify-package':
            raw = verify_package(args.package_dir, args.package_sha)
            result = {'status':'INTEGRITY_VERIFIED_DECLARED_FROZEN','manifest_sha256':digest(raw),
                      'publication_allowed':False}
        elif args.command == 'prepare':
            result = prepare_submission(args.package_dir,args.package_sha,args.skill_zip,args.skill_sha,args.submission_dir,
                                        args.revision,args.parent_subject_sha,args.app_session_url,args.visible_model,args.exported_at,args.validator_root)
        else:
            result = receive(args.package_dir,args.package_sha,args.skill_zip,args.skill_sha,args.submission_dir,args.output_root,args.validator_root)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (ValueError, OSError, KeyError, TypeError, zipfile.BadZipFile) as error:
        parser.exit(2, str(error)+'\n')

if __name__ == '__main__':
    main()
