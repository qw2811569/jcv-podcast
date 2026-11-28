"""JP-107: prove from OS facts that the common production lock is held for us.

A retained entry started by deploy-staged.mjs must not trust environment
variables, its own arguments or a registry path it was told.  Before its first
write it calls held_by_ancestor(), which answers HELD_BY_ANCESTOR only when all
of these hold at the same time:

* podcast/data/.production-tick.lock is a regular file containing "<pid>\\n";
* that pid is one of our ancestors (walked through /proc/<pid>/stat);
* the ancestor runs `node <registered deploy-staged.mjs>` (from /proc cmdline,
  path resolved by realpath and equal to the registry's wrapper path);
* the ancestor has the very lock inode open (/proc/<pid>/fd/*), so the file is
  the one it created, not a later file with the same name;
* the lock still has the same dev/ino/content after these checks.

Anything else is ABSENT, HELD_BY_OTHER or UNPROVEN, and the caller must not
write.  Without /proc (macOS) the answer is UNPROVEN (fail closed).  Read only.
"""
import os
import re
import sys
from pathlib import Path

LOCK_REL = 'podcast/data/.production-tick.lock'


def _ppid(pid):
    text = Path(f'/proc/{pid}/stat').read_text()
    return int(text[text.rindex(')') + 2:].split()[1])


def ancestors(pid=None):
    pid = os.getpid() if pid is None else pid
    chain = []
    while pid > 1:
        pid = _ppid(pid)
        chain.append(pid)
    return chain


def _lock_identity(lock):
    st = os.lstat(lock)
    if not os.path.isfile(lock) or os.path.islink(lock):
        return None
    with open(lock, 'rb') as f:
        if os.fstat(f.fileno()).st_ino != st.st_ino:
            return None
        raw = f.read(64)
    return (st.st_dev, st.st_ino, raw)


def held_by_ancestor(runtime_root, wrapper_path):
    lock = os.path.join(runtime_root, LOCK_REL)
    if not os.path.isdir('/proc/self/fd'):
        return {'status': 'UNPROVEN', 'reason': 'NO_PROC'}
    try:
        first = _lock_identity(lock)
    except FileNotFoundError:
        return {'status': 'ABSENT', 'lock': lock}
    if first is None:
        return {'status': 'UNPROVEN', 'reason': 'LOCK_NOT_REGULAR', 'lock': lock}
    m = re.fullmatch(rb'([1-9][0-9]*)\n', first[2])
    if not m:
        return {'status': 'UNPROVEN', 'reason': 'LOCK_CONTENT', 'lock': lock}
    holder = int(m.group(1))
    try:
        chain = ancestors()
    except (OSError, ValueError):
        return {'status': 'UNPROVEN', 'reason': 'ANCESTRY_UNREADABLE', 'lock': lock}
    if holder not in chain:
        return {'status': 'HELD_BY_OTHER', 'holder_pid': holder, 'lock': lock}
    try:
        argv = [a.decode() for a in Path(f'/proc/{holder}/cmdline').read_bytes().split(b'\0') if a]
        exe_ok = len(argv) >= 2 and os.path.basename(argv[0]) == 'node'
        script = os.path.realpath(os.path.join(os.readlink(f'/proc/{holder}/cwd'), argv[1])) if exe_ok else None
        open_inode = False
        for fd in os.listdir(f'/proc/{holder}/fd'):
            try:
                st = os.stat(f'/proc/{holder}/fd/{fd}')
            except OSError:
                continue
            if (st.st_dev, st.st_ino) == first[:2]:
                open_inode = True
                break
    except (OSError, UnicodeDecodeError):
        return {'status': 'UNPROVEN', 'reason': 'HOLDER_UNREADABLE', 'holder_pid': holder, 'lock': lock}
    if not exe_ok or script != wrapper_path:
        return {'status': 'UNPROVEN', 'reason': 'HOLDER_NOT_REGISTERED_WRAPPER', 'holder_pid': holder, 'lock': lock}
    if not open_inode:
        return {'status': 'UNPROVEN', 'reason': 'HOLDER_DOES_NOT_HOLD_INODE', 'holder_pid': holder, 'lock': lock}
    try:
        again = _lock_identity(lock)
    except FileNotFoundError:
        again = None
    if again != first:
        return {'status': 'UNPROVEN', 'reason': 'LOCK_CHANGED_DURING_CHECK', 'lock': lock}
    return {'status': 'HELD_BY_ANCESTOR', 'holder_pid': holder, 'inode': first[1], 'lock': lock}


if __name__ == '__main__':
    import json
    print(json.dumps(held_by_ancestor(sys.argv[1], sys.argv[2])))
