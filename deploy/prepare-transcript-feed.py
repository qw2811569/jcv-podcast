#!/usr/bin/env python3
"""JP-37: build a sealed offline package, never install or contact a host/service."""
import sys
sys.dont_write_bytecode = True
import argparse
import copy
import difflib
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import tarfile

BASE = '2f7dde62532a54758a7dd4c31fc6d61fd06f42a7'
SOURCE = '44a02b28189c9f73afcf0ed50c4152a278c572d6'
FEED = 'bdfa22bb90dc9b9334b90f4d2aab19f752a6cb9c'
MANIFEST = 'deploy/vm-runtime-manifest.json'
UPDATED = ('podcast/tools/run-postrecord-transcript.py',
           'podcast/tools/lib/card-registry-source.mjs')
ADDED = ('deploy/postrecord-drive.example.json',
         'deploy/systemd-user-formal/jcv-podcast-transcript-drive.service',
         'deploy/systemd-user-formal/jcv-podcast-transcript-drive.timer',
         'podcast/tools/lib/transcript-drive-adapter.py',
         'podcast/tools/run-postrecord-drive.py')
READER = 'podcast/tools/lib/drive-session/formal-reader.py'
FEED_FILES = ('deploy/install-drive-feed.py', 'podcast/tools/prepare-drive-session.mjs',
              'podcast/tools/lib/card-registry-source.mjs', READER)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def git(repo, *args):
    return subprocess.check_output(['git', '--no-replace-objects', '-C', str(repo), *args])


def blob(repo, commit, path):
    mode = git(repo, 'ls-tree', commit, '--', path).decode().split(' ', 1)[0]
    if mode not in ('100644', '100755'):
        raise ValueError('SOURCE_NOT_REGULAR:' + path)
    return git(repo, 'show', commit + ':' + path)


def apply_hunks(raw, patch):
    """Apply only exact PR hunks; offsets may shift, context cannot be fuzzed."""
    lines = raw.decode().splitlines(keepends=True)
    chunks = re.split(r'^@@ .*? @@[^\n]*\n', patch.decode(), flags=re.M)[1:]
    if not chunks:
        raise ValueError('PATCH_HUNKS_REQUIRED')
    for chunk in chunks:
        before, after = [], []
        for line in chunk.splitlines(keepends=True):
            if line.startswith((' ', '-')):
                before.append(line[1:])
            if line.startswith((' ', '+')):
                after.append(line[1:])
        matches = [i for i in range(len(lines) - len(before) + 1)
                   if lines[i:i + len(before)] == before]
        if len(matches) != 1:
            raise ValueError('PATCH_CONTEXT_NOT_UNIQUE')
        i = matches[0]
        lines[i:i + len(before)] = after
    return ''.join(lines).encode()


def archive(path, files):
    with path.open('xb') as target, gzip.GzipFile(filename='', mode='wb', fileobj=target, mtime=0) as compressed, tarfile.open(fileobj=compressed, mode='w') as output:
        for name, raw in sorted(files.items()):
            if Path(name).is_absolute() or '..' in Path(name).parts:
                raise ValueError('UNSAFE_ARCHIVE_PATH')
            info = tarfile.TarInfo(name)
            info.size, info.mode = len(raw), 0o644
            output.addfile(info, io.BytesIO(raw))


def prepare(repo, out, start='05:00'):
    if not re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]', start):
        raise ValueError('START_TIME_HH_MM_REQUIRED')
    for commit in (BASE, SOURCE, FEED):
        if git(repo, 'rev-parse', commit + '^{commit}').decode().strip() != commit:
            raise ValueError('EXACT_COMMIT_REQUIRED')
    # Never use or overwrite an installed runtime/config, including via symlinks.
    out = out.absolute()
    if any(p.is_symlink() for p in (out, *out.parents)):
        raise ValueError('OUTPUT_SYMLINK_DENIED')
    out.mkdir(parents=True, exist_ok=False)
    base_raw = blob(repo, BASE, MANIFEST)
    base = json.loads(base_raw)
    files = {}
    for row in base['files']:
        raw = blob(repo, BASE, row['path'])
        if sha(raw) != row['sha256'] or row['path'] in files:
            raise ValueError('BASE_MANIFEST_DRIFT')
        files[row['path']] = raw
    if len(files) != 465:
        raise ValueError('BASE_COUNT_DRIFT')
    before = dict(files)
    for name in UPDATED + ADDED:
        files[name] = blob(repo, SOURCE, name)
    # Copying the release reader would also import #118. Preserve the old reader
    # and apply only #137, with exact context and a retained source patch receipt.
    patch = git(repo, 'diff', FEED + '^', FEED, '--', READER)
    # #118 changed this context line before #137. Keep baseline's required=True;
    # only the inserted #137 guard/function may move into the formal package.
    context = b"             add(relative, expected=ref, required=entry['slot_type'] == 'wed' or (root / relative).exists())"
    if patch.count(context) != 1:
        raise ValueError('READER_PATCH_PARENT_CONTEXT_DRIFT')
    adapted_patch = patch.replace(context, b'             add(relative, expected=ref, required=True)')
    files[READER] = apply_hunks(files[READER], adapted_patch)
    timer = 'deploy/systemd-user-formal/jcv-podcast-transcript-drive.timer'
    files[timer] = files[timer].replace(b'06:00', start.encode())
    manifest = copy.deepcopy(base)
    manifest['files'] = [{'path': name, 'sha256': sha(raw)} for name, raw in sorted(files.items())]
    manifest_raw = encoded(manifest)
    delta = {'schema': 'jp37-narrow-diff/v1', 'base': BASE, 'source': SOURCE,
             'feed_patch_source': FEED, 'base_manifest_sha256': sha(base_raw),
             'manifest_sha256': sha(manifest_raw), 'start_taipei': start,
             'before_entries': len(before), 'after_entries': len(files)}
    for key, names in (
        ('changed', sorted(n for n in before if before[n] != files[n])),
        ('added', sorted(files.keys() - before.keys())),
        ('unchanged', sorted(n for n in before if before[n] == files[n]))):
        delta[key] = [{'path': n, 'before_sha256': sha(before[n]) if n in before else None,
                       'after_sha256': sha(files[n])} for n in names]
    delta['removed'] = []
    if {r['path'] for r in delta['changed']} != {*UPDATED, READER}:
        raise ValueError('CHANGED_SCOPE_DRIFT')
    delta['note'] = 'Formal reader is baseline plus PR137 only; timer is SOURCE with start parameter only. Other new/changed files are exact SOURCE bytes. Development feed is a separate unapplied patch.'
    full = {**files, MANIFEST: manifest_raw}
    archive(out / 'runtime.tar.gz', full)
    patch_files = {r['path']: files[r['path']] for k in ('changed', 'added') for r in delta[k]}
    archive(out / 'formal-delta.tar.gz', {**patch_files, MANIFEST: manifest_raw})
    (out / 'manifest-diff.json').write_bytes(encoded(delta))
    (out / 'formal-reader-pr137.patch').write_bytes(patch)
    (out / 'formal-reader-narrow.patch').write_text(''.join(difflib.unified_diff(
        before[READER].decode().splitlines(keepends=True),
        files[READER].decode().splitlines(keepends=True),
        fromfile='a/' + READER, tofile='b/' + READER)))
    (out / 'baseline-manifest.json').write_bytes(base_raw)
    # Separate preparation only: do not run the feed installer or change its
    # current immutable source, units, wakeup, state, or consumed brief.
    feed_patch = git(repo, 'diff', FEED + '^', FEED, '--', *FEED_FILES)
    (out / 'development-feed-pr137.patch').write_bytes(feed_patch)
    (out / 'postrecord-drive.fragment.json').write_bytes(files[ADDED[0]])
    (out / 'manifest.json').write_bytes(manifest_raw)
    (out / 'units').mkdir()
    for name in (n for n in ADDED if n.endswith(('.service', '.timer'))):
        (out / 'units' / Path(name).name).write_bytes(files[name])
    seal = {'schema': 'jp37-preparation/v1', 'kind': 'PREPARED_ONLY',
            'base': BASE, 'source': SOURCE, 'feed_patch_source': FEED,
            'manifest_sha256': sha(manifest_raw),
            'counts': {k: len(delta[k]) for k in ('changed', 'added', 'removed', 'unchanged')},
            'artifacts': {str(p.relative_to(out)): sha(p.read_bytes())
                          for p in sorted(out.rglob('*')) if p.is_file()}}
    (out / 'seal.json').write_bytes(encoded(seal))
    return {k: v for k, v in seal.items() if k != 'artifacts'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repository', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--start-taipei', default='05:00')
    args = parser.parse_args()
    print(json.dumps(prepare(args.repository, args.output, args.start_taipei), ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
