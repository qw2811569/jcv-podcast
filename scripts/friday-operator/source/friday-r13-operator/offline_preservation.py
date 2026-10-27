"""SYNTHETIC local preservation functions; no production/transport adapter.

Explicit paths only. Archives are never extracted or used to restore runtime.
Calls write only the exclusive archive destination. No cleanup of partial files.
"""
from __future__ import annotations

import gzip
import hashlib
import os
import pathlib
import stat
import tarfile

from friday_operator import RESERVE, Refused, need

MARGIN = 1024**2


def _safe_rel(rel):
    need(isinstance(rel, str) and rel and not rel.startswith('/') and
         all(x not in ('', '.', '..') for x in rel.split('/')), 'UNSAFE_PRESERVATION_PATH')
    return rel


def _root(root):
    root = pathlib.Path(root)
    need(root.is_absolute() and root.resolve() == root and root.is_dir() and
         not any(x.is_symlink() for x in (root, *root.parents)), 'ROOT_OR_PARENT_ALIAS')
    return root


def _path(root, rel):
    rel = _safe_rel(rel)
    path = root / rel
    need(not any(x.is_symlink() for x in path.parents if x != root and root in x.parents), 'PARENT_ALIAS')
    return path


def _file_digest(path, expected_stat=None):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode), 'REGULAR_FILE_REQUIRED')
        if expected_stat is not None:
            need((before.st_dev, before.st_ino, before.st_mode, before.st_uid, before.st_gid,
                  before.st_size, before.st_mtime_ns, before.st_ctime_ns) ==
                 (expected_stat.st_dev, expected_stat.st_ino, expected_stat.st_mode,
                  expected_stat.st_uid, expected_stat.st_gid, expected_stat.st_size,
                  expected_stat.st_mtime_ns, expected_stat.st_ctime_ns), 'FILE_RACED_BEFORE_READ')
        h = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024**2), b''):
            h.update(chunk)
        after = os.fstat(stream.fileno())
        need((before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) ==
             (after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns), 'FILE_RACED_DURING_READ')
        return h.hexdigest()


def file_row(path):
    st = path.lstat()
    row = {'mode': stat.S_IMODE(st.st_mode), 'uid': st.st_uid, 'gid': st.st_gid}
    if stat.S_ISLNK(st.st_mode):
        row.update(type='symlink', target=os.readlink(path))
    elif stat.S_ISDIR(st.st_mode):
        row.update(type='directory')
    elif stat.S_ISREG(st.st_mode):
        row.update(type='file', bytes=st.st_size, sha256=_file_digest(path, st))
    else:
        raise Refused('SPECIAL_FILE_IN_PRESERVATION_SCOPE')
    return row


def inventory(root, paths):
    """Full recursive catalog of explicit roots including empty dirs/symlinks.

    Does not follow symlinks; dangling/escaping symlink leafs are recorded as
    original targets. Parent aliases and special files are refused. Caller must
    compare the COMPLETE catalog again to detect new or removed entries.
    """
    root = _root(root)
    need(isinstance(paths, tuple) and paths, 'EXPLICIT_ROOTS_REQUIRED')
    rows = {}

    def walk(rel):
        path = _path(root, rel)
        row = file_row(path)
        if rel in rows:
            need(rows[rel] == row, 'DUPLICATE_INVENTORY_DRIFT')
            return
        rows[rel] = row
        if row['type'] == 'directory':
            for child in sorted(path.iterdir()):
                walk(rel + '/' + child.name)

    for rel in paths:
        walk(_safe_rel(rel))
    return rows


def _free(path):
    st = os.statvfs(path)
    return st.f_bavail * st.f_frsize


def archive_upper_bound(entries):
    # PAX long paths/links/numeric uid metadata are bounded conservatively per
    # entry. gzip deflate worst case is covered by 1% plus an extra MiB.
    total = 10240
    for rel, row in entries.items():
        _safe_rel(rel)
        metadata = len(rel.encode()) + len(str(row).encode()) + 4096
        total += ((metadata + 511) // 512) * 512
        total += ((row.get('bytes', 0) + 511) // 512) * 512
    return total + total // 100 + MARGIN


def verify_backup(destination, expected):
    """Read every archive member; never extract and never accept hardlinks."""
    destination = pathlib.Path(destination)
    need(destination.is_file() and not destination.is_symlink(), 'BACKUP_NOT_REGULAR')
    seen = set()
    try:
        with tarfile.open(destination, 'r:gz') as tf:
            for item in tf:
                _safe_rel(item.name)
                need(item.name in expected and item.name not in seen, 'BACKUP_CATALOG_MISMATCH')
                seen.add(item.name)
                row = expected[item.name]
                need(item.mode == row['mode'] and item.uid == row['uid'] and item.gid == row['gid'], 'BACKUP_METADATA_MISMATCH')
                if row['type'] == 'directory':
                    need(item.isdir(), 'BACKUP_DIRECTORY_MISMATCH')
                elif row['type'] == 'symlink':
                    need(item.issym() and item.linkname == row['target'], 'BACKUP_SYMLINK_MISMATCH')
                elif row['type'] == 'file':
                    need(item.isfile() and not item.islnk() and item.size == row['bytes'], 'BACKUP_FILE_TYPE_OR_SIZE_MISMATCH')
                    h = hashlib.sha256(); count = 0
                    with tf.extractfile(item) as stream:
                        for chunk in iter(lambda: stream.read(1024**2), b''):
                            h.update(chunk); count += len(chunk)
                    need(count == row['bytes'] and h.hexdigest() == row['sha256'], 'BACKUP_CONTENT_MISMATCH')
                else:
                    raise Refused('BACKUP_UNKNOWN_ENTRY_TYPE')
    except (tarfile.TarError, OSError, EOFError) as error:
        raise Refused('BACKUP_UNREADABLE') from error
    need(seen == set(expected), 'BACKUP_MISSING_ENTRIES')
    return True


def create_backup(root, entries, destination, *, free=_free):
    """SYNTHETIC local helper; production adapter must additionally bind scope.

    Precheck lossless gzip upper bound + 4GiB + 1MiB BEFORE creating the file;
    stream enforces same reserve; postwrite/readback also check it. Never
    overwrites, deletes, extracts or restores anything, including partial output.
    """
    root = _root(root)
    destination = pathlib.Path(destination)
    need(destination.is_absolute() and destination.resolve() == destination and destination.parent.is_dir() and
         not any(p.is_symlink() for p in destination.parents), 'BACKUP_PARENT_ALIAS')
    need(destination.parent.stat().st_dev == root.stat().st_dev, 'BACKUP_FILESYSTEM_MISMATCH')
    need(bool(entries), 'BACKUP_EMPTY_CATALOG')
    roots = tuple(rel for rel in entries if not any(
        rel.startswith(parent + '/') for parent in entries if parent != rel))
    need(inventory(root, roots) == entries, 'SOURCE_CATALOG_DRIFT_BEFORE_BACKUP')
    for rel, expected in entries.items():
        need(file_row(_path(root, rel)) == expected, 'SOURCE_DRIFT_BEFORE_BACKUP')
    upper = archive_upper_bound(entries)
    start_free = free(root)
    need(type(start_free) is int and start_free > RESERVE + upper + MARGIN, 'CAPACITY_BEFORE_BACKUP')
    if root in destination.parents:
        dest_rel = str(destination.relative_to(root))
        need(all(dest_rel != rel and not dest_rel.startswith(rel + '/') for rel in roots), 'BACKUP_INSIDE_CATALOG')

    class BudgetWriter:
        def __init__(self, raw): self.raw = raw; self.count = 0
        def write(self, data):
            need(self.count + len(data) <= upper and free(root) > RESERVE + MARGIN + len(data), 'CAPACITY_DURING_BACKUP')
            written = self.raw.write(data)
            need(written == len(data), 'BACKUP_SHORT_WRITE')
            self.count += written
            return written
        def flush(self): self.raw.flush()
        def tell(self): return self.raw.tell()

    fd = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb', buffering=0) as raw:
        budget = BudgetWriter(raw)
        with gzip.GzipFile(filename='', fileobj=budget, mode='wb', mtime=0, compresslevel=1) as gz:
            with tarfile.open(fileobj=gz, mode='w|', format=tarfile.PAX_FORMAT) as tf:
                for rel in sorted(entries):
                    path = _path(root, rel); row = entries[rel]
                    need(file_row(path) == row, 'SOURCE_DRIFT_DURING_BACKUP')
                    item = tarfile.TarInfo(rel)
                    item.mode = row['mode']; item.uid = row['uid']; item.gid = row['gid']; item.mtime = 0
                    if row['type'] == 'directory':
                        item.type = tarfile.DIRTYPE; tf.addfile(item)
                    elif row['type'] == 'symlink':
                        item.type = tarfile.SYMTYPE; item.linkname = row['target']; tf.addfile(item)
                    else:
                        item.size = row['bytes']
                        source_fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
                        with os.fdopen(source_fd, 'rb') as stream:
                            need(stat.S_ISREG(os.fstat(stream.fileno()).st_mode), 'SOURCE_TYPE_RACED')
                            tf.addfile(item, stream)
        raw.flush(); os.fsync(raw.fileno())
    need(free(root) > RESERVE + MARGIN, 'CAPACITY_AFTER_BACKUP')
    verify_backup(destination, entries)
    for rel, expected in entries.items():
        need(file_row(_path(root, rel)) == expected, 'SOURCE_DRIFT_AFTER_BACKUP')
    need(inventory(root, roots) == entries, 'SOURCE_CATALOG_DRIFT_AFTER_BACKUP')
    after_free = free(root)
    need(after_free > RESERVE + MARGIN, 'CAPACITY_AFTER_READBACK')
    return {'evidence': 'SYNTHETIC', 'verified': True, 'archiveSha256': _file_digest(destination),
            'entries': len(entries), 'compressedBytes': destination.stat().st_size,
            'freeBytesBefore': start_free, 'freeBytesAfter': after_free,
            'reserveBytes': RESERVE, 'filesystem': root.stat().st_dev, 'sourceDeletion': False}
