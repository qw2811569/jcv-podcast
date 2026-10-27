"""R17 bounded R16 Coordinator: original physical backend/lease root binding.

Original R14 backend remains the only transaction engine. Native remains locked.
"""
from __future__ import annotations

from lease_owned import OwnedLease, PUBLIC_REASONS, Refused, _runtime


class RootBindingRefused(Refused):
    """Distinct name survives the original backend's closed exception mapping."""


def _unknown_truth():
    return {'state': 'OWNERSHIP_UNKNOWN', 'producerFlock': 'UNKNOWN',
            'marker': {'exists': None, 'ownership': 'UNKNOWN'},
            'fds': {field: {'state': 'UNKNOWN', 'ownership': 'UNPROVEN'}
                    for field in ('producer', 'marker')},
            'checked': False, 'evidence': 'SYNTHETIC', 'formal': False}


class ContextLease:
    """Adapter around precisely the checked R16 subclass of original OwnedLease."""
    def __init__(self, owned):
        if type(owned) is not OwnedLease:
            raise Refused('R16_OWNED_LEASE_REQUIRED')
        self.owned = owned

    def acquire(self):
        self.owned.__enter__()
        return self

    def check(self): return self.owned.barrier()
    def release(self): return self.owned.__exit__(None, None, None)
    def snapshot(self):
        try:
            return self.owned.snapshot()
        except BaseException:
            # Observation failure must not replace an existing transaction error
            # or manufacture evidence that descriptors/marker have disappeared.
            return _unknown_truth()


class Coordinator:
    def __init__(self, backend, *, guard, lease):
        self._checked_context(lease)
        self.backend = backend
        self.guard = guard
        self.lease = lease
        self._backend = backend
        self._context = lease
        self._owned = lease.owned
        # Pin explicit original Plan.root, never a fresh collector observation.
        # Native construction/execute still performs no lease filesystem reads.
        self._binding = self._physical_binding() if backend.p.synthetic is True else None

    def _physical_binding(self):
        try:
            root = _runtime.physical(self.backend.p.root)
            podcast = _runtime.physical(self.lease.owned.podcast)
            if podcast != root / 'podcast':
                raise RootBindingRefused('R17_LEASE_ROOT_BINDING')
            return (root, podcast, _runtime._identity(root.stat()),
                    _runtime._identity(podcast.stat()))
        except (OSError, RuntimeError, TypeError, AttributeError):
            raise RootBindingRefused('R17_LEASE_ROOT_BINDING') from None

    def _check_binding(self):
        self._checked_context(self.lease)
        if (self.backend is not self._backend or self.lease is not self._context or
                self.lease.owned is not self._owned or self._binding is None or
                self._physical_binding() != self._binding):
            raise RootBindingRefused('R17_LEASE_ROOT_BINDING')

    def _barrier(self):
        self._check_binding()
        self.lease.check()
        self._check_binding()

    @staticmethod
    def _checked_context(lease):
        if type(lease) is not ContextLease or type(lease.owned) is not OwnedLease:
            raise Refused('R16_CHECKED_CONTEXT_LEASE_REQUIRED')

    def _capture(self):
        self._barrier()
        result = self.guard()
        self._barrier()
        return result

    def execute(self):
        self._checked_context(self.lease)
        b = self.backend
        if b.p.synthetic is not True:
            # No snapshot here: native refusal must precede even lease FS reads.
            return self._result('REFUSED', 'R16_NATIVE_RELEASE_NOT_INTEGRATED', observe=False)
        self._check_binding()
        original_capture, original_runner = b.capture_seam, b.runner
        try:
            b.synthetic_scope()
            self._check_binding()
            self.lease.acquire()
            self._barrier()
        except BaseException as error:
            # __enter__ can fail after original acquire. Snapshot, never release.
            result = self._result('REFUSED_BEFORE_MUTATION', self._code(error, 'PREFLIGHT'))
            if result['leaseState'] != 'NOT_ACQUIRED':
                result['status'] = 'LEASE_REQUIRES_OWNER'
            return result

        def checked_runner(args, *, cwd):
            self._barrier()
            if cwd != self._binding[0]:
                raise RootBindingRefused('R17_LEASE_ROOT_BINDING')
            value = original_runner(args, cwd=cwd)
            self._barrier()
            return value

        b.capture_seam, b.runner = self._capture, checked_runner
        try:
            result = b.execute()
            if result.get('primaryError') == 'ADAPTER_EXCEPTION_RootBindingRefused':
                result = dict(result, primaryError='R17_LEASE_ROOT_BINDING')
            if result['status'] in ('SYNTHETIC_OWN_CHANGES_VERIFIED',
                                    'FAILED_OWN_CHANGES_ROLLED_BACK',
                                    'REFUSED_BEFORE_MUTATION'):
                try:
                    self._barrier()
                    self.lease.release()
                except BaseException as error:
                    result = dict(result, status='HELD_REQUIRES_OWNER',
                                  primaryError=result.get('primaryError') or self._code(error, 'RELEASE'),
                                  blockers=[*result.get('blockers', []), 'OWNED_LEASE_RELEASE_BLOCKED'])
            # Result status is the backend workflow; leaseState/leaseTruth are
            # independent current authority. Never infer a flock from HELD status.
            return self._with_truth(result)
        except BaseException as error:
            return self._result('HELD_REQUIRES_OWNER', self._code(error, 'EXECUTION'))
        finally:
            b.capture_seam, b.runner = original_capture, original_runner

    @staticmethod
    def _code(error, phase):
        if type(error) is RootBindingRefused:
            return 'R17_LEASE_ROOT_BINDING'
        if (type(error) is Refused and len(error.args) == 1 and
                type(error.args[0]) is str and error.args[0] in PUBLIC_REASONS):
            return error.args[0]
        # Exception class names are a finite built-in mapping, never caller text.
        names = {RuntimeError: 'RuntimeError', ValueError: 'ValueError',
                 FileNotFoundError: 'FileNotFoundError', FileExistsError: 'FileExistsError',
                 PermissionError: 'PermissionError', BlockingIOError: 'BlockingIOError',
                 OSError: 'OSError', Refused: 'Refused'}
        phases = {'PREFLIGHT', 'RELEASE', 'EXECUTION'}
        return 'R16_' + (phase if phase in phases else 'EXECUTION') + '_' + names.get(type(error), 'Exception')

    def _with_truth(self, result):
        try:
            self._check_binding()
        except (OSError, RuntimeError):
            # Do not observe a swapped context/path or infer authority after drift.
            truth = _unknown_truth()
        else:
            truth = self.lease.snapshot()
        terminal = ('SYNTHETIC_OWN_CHANGES_VERIFIED', 'FAILED_OWN_CHANGES_ROLLED_BACK')
        if (truth['state'] not in ('NOT_ACQUIRED', 'RELEASED', 'HELD') or
                (result['status'] in terminal and truth['state'] != 'RELEASED')):
            result = dict(result, backendStatus=result['status'], status='LEASE_REQUIRES_OWNER',
                          primaryError=result.get('primaryError') or 'R16_LEASE_FINAL_STATE_UNPROVEN')
        return dict(result, leaseState=truth['state'], leaseTruth=truth,
                    coordinator='R16_SYNTHETIC_INTEGRATION', formal=False, productionReady=False)

    def _result(self, status, primary, *, observe=True):
        result = {'status': status, 'primaryError': primary, 'actions': [],
                  'formal': False, 'productionReady': False, 'evidence': 'NO_NATIVE_EXECUTION'}
        if observe:
            return self._with_truth(result)
        return dict(result, leaseState='NOT_OBSERVED', leaseTruth=None,
                    coordinator='R16_SYNTHETIC_INTEGRATION')
