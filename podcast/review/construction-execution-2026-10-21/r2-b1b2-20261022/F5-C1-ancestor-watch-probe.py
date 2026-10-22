"""A real kernel counterexample in a disposable private directory only."""
import ctypes
import ctypes.util
import datetime
import json
import os
from pathlib import Path
import sys
import tempfile

lib = ctypes.CDLL(ctypes.util.find_library('c'), use_errno=True)
lib.inotify_init1.argtypes = [ctypes.c_int]
lib.inotify_add_watch.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]
mask = 0x2 | 0x4 | 0x8 | 0x40 | 0x80 | 0x100 | 0x200 | 0x400 | 0x800
with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    unit = root/'ancestor/systemd/user'
    unit.mkdir(parents=True)
    (unit/'template.service').write_text('original')
    fd = lib.inotify_init1(os.O_NONBLOCK | os.O_CLOEXEC)
    assert fd >= 0
    try:
        assert lib.inotify_add_watch(fd, os.fsencode(unit), mask) >= 0
        assert lib.inotify_add_watch(fd, os.fsencode(unit/'template.service'), mask) >= 0
        os.rename(root/'ancestor', root/'ancestor-old')
        new = root/'ancestor/systemd/user'
        new.mkdir(parents=True)
        (new/'template.service').write_text('different')
        try:
            event_bytes = len(os.read(fd, 65536))
        except BlockingIOError:
            event_bytes = 0
        receipt = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                   'tier': 'REAL_LINUX_INOTIFY_PRIVATE_TEMP_ONLY',
                   'watched': 'file inode and immediate unit directory',
                   'operation': 'rename unwatched ancestor and install new subtree at original path',
                   'eventsObservedBytes': event_bytes,
                   'freshPathBytesDiffer': (new/'template.service').read_text() != 'original',
                   'nativeAccepted': False}
    finally:
        os.close(fd)
Path(sys.argv[1]).write_text(json.dumps(receipt, indent=2)+'\n')
print(json.dumps(receipt))
