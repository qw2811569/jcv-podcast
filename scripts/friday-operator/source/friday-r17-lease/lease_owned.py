"""SYNTHETIC observer around the single pinned R15 OwnedLease engine.

Snapshot never acquires/releases a lock, deletes a marker, or repairs anything.
Descriptor identity alone is explicitly weaker than open-description ownership.
"""
from __future__ import annotations

import errno
import hashlib
import os
from pathlib import Path
import stat
from types import ModuleType, SimpleNamespace


def _load_runtime():
    path = Path(__file__).parent.parent / 'friday-r15-runtime/runtime.py'
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != '750dd861686674418d039fb070ac693fbaa6a6d7930e440087ee9421339fc4cc':
        raise RuntimeError('R16_RUNTIME_SOURCE_PIN_DRIFT')
    module = ModuleType('_r16_pinned_r15_runtime')
    module.__file__ = str(path)
    exec(compile(raw, str(path), 'exec'), module.__dict__)
    return module


_runtime = _load_runtime()
Refused = _runtime.Refused
PUBLIC_REASONS = frozenset((
    'R17_LEASE_ROOT_BINDING',
    'R16_CHECKED_CONTEXT_LEASE_REQUIRED', 'R16_OWNED_LEASE_REQUIRED',
    'LEASE_NOT_HELD', 'LEASE_CONTEXT_NOT_NEW', 'NATIVE_LEASE_LOCKED',
    'PRIVATE_FIXTURE_REQUIRED', 'LEASE_PARENT_DIRECTORY_REQUIRED',
    'PRODUCER_NOT_BOUNDED_REGULAR', 'LEASE_SOURCE_PIN_DRIFT',
    'LEASE_PID_OR_TOKEN_CHANGED', 'LEASE_ORIGINAL_FD_CHANGED',
    'LEASE_PATH_CHANGED', 'PRODUCER_CONTENT_DRIFT',
    'LEASE_FLOCK_NOT_HELD_BY_ORIGINAL_FD', 'PATH_ALIAS_OR_RELATIVE',
))


class OwnedLease(_runtime.OwnedLease):
    """Inherited acquire/check/release; add observational result projection only."""
    def __init__(self, podcast):
        super().__init__(podcast)
        self._release_completed = False

    def __exit__(self, exc_type, exc, traceback):
        result = super().__exit__(exc_type, exc, traceback)
        self._release_completed = self.release_error is None
        return result

    def _fd_snapshot(self, field):
        fd = getattr(self.lease, field, None)
        record = next((r for r in self._records if r[0] == field), None)
        untracked = fd is None
        if untracked:
            if record is None:
                return {'state': 'CLOSED', 'ownership': 'NONE'}
            # Original cleanup can clear its field after a refused close. Read
            # the recorded descriptor as evidence; never close or adopt it here.
            fd = record[1]
        try:
            current = _runtime._identity(os.fstat(fd))
        except OSError as error:
            return {'state': 'CLOSED' if error.errno == errno.EBADF else 'UNKNOWN',
                    'ownership': 'NONE' if error.errno == errno.EBADF else 'UNPROVEN'}
        if record is None or fd != record[1] or current != record[2]:
            return {'state': 'UNTRACKED_OPEN_CHANGED' if untracked else 'CHANGED', 'ownership': 'UNPROVEN'}
        return {'state': 'UNTRACKED_OPEN_IDENTITY_MATCH' if untracked else 'OPEN_IDENTITY_MATCH',
                'ownership': 'UNPROVEN'}

    def _marker_snapshot(self):
        path = self.podcast / 'data/.production-tick.lock'
        try:
            before = path.lstat()
        except FileNotFoundError:
            return {'exists': False, 'ownership': 'ABSENT'}
        except OSError:
            return {'exists': None, 'ownership': 'UNKNOWN'}
        original = getattr(self.lease, 'marker_stat', None)
        if original is None or _runtime._identity(before) != _runtime._identity(original):
            return {'exists': True, 'ownership': 'FOREIGN'}
        token = getattr(self, '_token', None)
        if token is None or not stat.S_ISREG(before.st_mode) or before.st_size > 4096:
            return {'exists': True, 'ownership': 'UNKNOWN'}
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
            try:
                if _runtime._identity(os.fstat(fd)) != _runtime._identity(before):
                    return {'exists': True, 'ownership': 'UNKNOWN'}
                raw = os.read(fd, 4097)
                if (_runtime._identity(path.lstat()) != _runtime._identity(before) or
                        _runtime._identity(os.fstat(fd)) != _runtime._identity(before)):
                    return {'exists': None, 'ownership': 'UNKNOWN'}
            finally:
                os.close(fd)
        except OSError:
            return {'exists': None, 'ownership': 'UNKNOWN'}
        return {'exists': True, 'ownership': 'OWN' if raw == token else 'FOREIGN'}

    def snapshot(self):
        """Fresh bounded evidence; no raw paths/tokens/errors/fd numbers escape."""
        fds = {'producer': self._fd_snapshot('fd'), 'marker': self._fd_snapshot('marker_fd')}
        flock = 'UNKNOWN'
        if fds['producer']['state'] == 'CLOSED':
            flock = 'NOT_HELD_BY_LEASE_FD'
        elif (fds['producer']['state'] == 'OPEN_IDENTITY_MATCH' and
              getattr(self, '_pid', None) == os.getpid()):
            try:
                flock = 'HELD_BY_LEASE_FD' if self._flock_held() else 'NOT_HELD_BY_LEASE_FD'
            except (OSError, ValueError):
                pass
        elif (fds['producer']['state'] == 'UNTRACKED_OPEN_IDENTITY_MATCH' and
              getattr(self, '_pid', None) == os.getpid()):
            fd = next(r[1] for r in self._records if r[0] == 'fd')
            proxy = SimpleNamespace(lease=SimpleNamespace(fd=fd), _pid=self._pid)
            try:
                # Reuse original read-only fdinfo parser; this is not adoption
                # of an open description whose fd field has been cleared.
                held = _runtime.OwnedLease._flock_held(proxy)
                flock = 'HELD_AT_RECORDED_FD' if held else 'NOT_HELD_AT_RECORDED_FD'
            except (OSError, ValueError):
                pass
        if flock == 'HELD_BY_LEASE_FD':
            fds['producer']['ownership'] = 'FLOCK_PROVEN'
        try:
            self._fixture_scope()
        except (OSError, RuntimeError):
            marker = {'exists': None, 'ownership': 'UNKNOWN'}
        else:
            marker = self._marker_snapshot()
        checked = False
        if flock == 'HELD_BY_LEASE_FD' and marker['ownership'] == 'OWN':
            try:
                self.barrier()
                checked = True
            except (OSError, RuntimeError):
                pass
        if (marker['ownership'] == 'UNKNOWN' or flock == 'UNKNOWN' or
                any(row['state'].startswith('UNTRACKED_') for row in fds.values())):
            state = 'OWNERSHIP_UNKNOWN'
        elif marker['ownership'] == 'FOREIGN':
            state = 'FOREIGN_MARKER'
        elif checked:
            state = 'HELD'
        elif marker['ownership'] == 'OWN':
            state = 'MARKER_RETAINED'
        elif (flock == 'NOT_HELD_BY_LEASE_FD' and
              all(row['state'] == 'CLOSED' for row in fds.values())):
            if self._release_completed:
                state = 'RELEASED'
            elif getattr(self.lease, 'marker_stat', None) is None:
                state = 'NOT_ACQUIRED'
            else:
                state = 'OWNERSHIP_LOST'
        else:
            state = 'OWNERSHIP_LOST'
        return {'state': state, 'producerFlock': flock, 'marker': marker, 'fds': fds,
                'checked': checked, 'evidence': 'SYNTHETIC', 'formal': False}
