"""Native B3 composition boundary.

This module deliberately reuses the reviewed R13 Plan/Permit and R14/R15 Capture
contracts.  It contains no alternate authorisation or capture schema.  Native
host observations and mutations are capabilities supplied by the fixed local
factory; JSON can never select them.
"""
from __future__ import annotations

import copy
import fcntl
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import re
import stat
import sys
import time
from types import ModuleType

HERE = Path(__file__).resolve().parent
SOURCE = HERE / "source"
SOURCE_MANIFEST = HERE / "SOURCE.json"
NATIVE_MANIFEST = HERE / "NATIVE-SOURCE.json"
HOST_FACTORY = Path("/usr/lib/jcv-podcast/friday_native_host.py")
HOST_FACTORY_PIN = Path("/etc/jcv-podcast/friday-native-factory.sha256")


def _sha(raw):
    return hashlib.sha256(raw).hexdigest()


def _load_pinned(name, relative, expected):
    path = SOURCE / relative
    raw = path.read_bytes()
    if _sha(raw) != expected:
        raise RuntimeError("SOURCE_PIN_DRIFT")
    module = ModuleType(name)
    module.__file__ = str(path)
    sys.modules[name] = module
    exec(compile(raw, str(path), "exec"), module.__dict__)
    return module


# These hashes are trust anchors copied from immutable SOURCE.json, not computed
# from a request or NATIVE-SOURCE.json.
_operator = _load_pinned("_b3_r13_operator", "friday-r13-operator/friday_operator.py",
                         "3d8e255fb4208b291e483470adfbc83812a17a91a2ab2d00e90bdfdcd8251402")
_collector = _load_pinned("_b3_r14_collector", "friday-r14-collector/native_collector.py",
                          "2763e6785bdf6b8efa5721f8e1fd5bc414d64a8b70a7b3ced07bdd9f553bd3c2")
_guard = _load_pinned("_b3_r15_guard", "friday-r15-bridge/capture_guard.py",
                      "03a2d8b21e04ab05f1ec6aa425a6b41ce8f9d562f1d747e5df955133760bb800")
Plan = _operator.Plan
Permit = _operator.Permit
Capture = _collector.Capture
SNAPSHOT_KEYS = _operator.SNAPSHOT_KEYS
COVERAGE = _operator.COVERAGE
Refused = _operator.Refused


def need(ok, code):
    if not ok:
        raise Refused(code)


def digest(value):
    return _operator.digest(value)


def verify_source_closure():
    """Verify every byte in the original 28-file closure and this adapter set."""
    doc = json.loads(SOURCE_MANIFEST.read_bytes())
    need(doc.get("nativeAllowed") is False and doc.get("formal") is False,
         "SYNTHETIC_SOURCE_BOUNDARY_DRIFT")
    rows = doc.get("files")
    need(isinstance(rows, list) and len(rows) == doc.get("sourceFiles") == 28,
         "SOURCE_CLOSURE_DRIFT")
    normalized = []
    for row in rows:
        rel = row.get("path", "")
        need(rel and not rel.startswith("/") and all(x not in ("", ".", "..") for x in rel.split("/")),
             "SOURCE_PATH_SCOPE")
        raw = (SOURCE / rel).read_bytes()
        need(len(raw) == row.get("bytes") and _sha(raw) == row.get("sha256"), "SOURCE_BYTES_DRIFT")
        normalized.append(row)
    need(_sha(json.dumps(normalized, sort_keys=True, separators=(",", ":")).encode()) ==
         json.loads(NATIVE_MANIFEST.read_bytes()).get("sourceRowsSha256"), "SOURCE_ROWS_DRIFT")
    return _sha(SOURCE_MANIFEST.read_bytes())


def capture_document(capture):
    """Validate and copy the canonical five-field Capture."""
    document = _guard._capture(capture)
    _guard._validate(document)
    return document


class CheckedLease:
    """A checked open-description lease; checks never acquire a lock."""
    def __init__(self, path, *, token, owner_uid, source_subject):
        self.path = Path(path)
        self.token = token
        self.owner_uid = owner_uid
        self.source_subject = source_subject
        self.fd = None
        self.identity = None

    def acquire(self):
        need(self.fd is None and isinstance(self.token, str) and self.token, "LEASE_CONTEXT_NOT_NEW")
        fd = os.open(self.path, os.O_RDWR | os.O_CREAT | os.O_CLOEXEC | os.O_NOFOLLOW, 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            st = os.fstat(fd)
            need(stat.S_ISREG(st.st_mode) and st.st_uid == self.owner_uid, "LEASE_ROOT_BINDING")
            self.fd = fd
            self.identity = (st.st_dev, st.st_ino, st.st_uid, st.st_gid)
            self.check()
        except BaseException:
            os.close(fd)
            raise
        return self

    def check(self):
        need(self.fd is not None and self.identity is not None, "LEASE_NOT_HELD")
        st = os.fstat(self.fd)
        need((st.st_dev, st.st_ino, st.st_uid, st.st_gid) == self.identity, "LEASE_ORIGINAL_FD_CHANGED")
        pst = self.path.stat(follow_symlinks=False)
        need((pst.st_dev, pst.st_ino, pst.st_uid, pst.st_gid) == self.identity, "LEASE_PATH_CHANGED")
        # Linux fdinfo reports locks owned by this exact open file description;
        # unlike flock(), this cannot reacquire a released lock.
        info = Path(f"/proc/self/fdinfo/{self.fd}").read_text()
        need(any(line.startswith("lock:") and "FLOCK" in line and "WRITE" in line
                 for line in info.splitlines()), "LEASE_FLOCK_NOT_HELD_BY_ORIGINAL_FD")
        return {"tokenSha256": _sha(self.token.encode()), "source": self.source_subject,
                "uid": self.owner_uid, "dev": st.st_dev, "ino": st.st_ino}

    def close(self):
        if self.fd is not None:
            os.close(self.fd)
            self.fd = None


class NativeSession:
    """Composition of independently trusted gates, collector, lease and backend.

    ``gate`` owns release evidence loading and returns the canonical Permit.
    ``collector`` returns a fresh canonical Capture on every call. ``backend``
    owns the closed R13 action implementation and durable journal/backup.
    """
    def __init__(self, root, *, gate, collector, backend, source_subject,
                 owner_uid, owner_gid, monotonic=time.monotonic):
        self.root = Path(root)
        need(self.root.is_absolute() and self.root.resolve() == self.root and (self.root / ".git").is_dir(),
             "ROOT_REQUIRED")
        need(type(owner_uid) is int and type(owner_gid) is int and owner_uid > 0 and owner_gid > 0,
             "NONROOT_OWNER_REQUIRED")
        need(re.fullmatch("[0-9a-f]{64}", source_subject or "") is not None, "SOURCE_SUBJECT_REQUIRED")
        need(callable(getattr(gate, "authorize", None)), "TRUSTED_GATE_REQUIRED")
        need(callable(collector) and backend is not None, "NATIVE_COMPOSITION_REQUIRED")
        self.gate, self.collector, self.backend = gate, collector, backend
        self.source_subject = source_subject
        self.owner_uid, self.owner_gid = owner_uid, owner_gid
        self.monotonic = monotonic
        verify_source_closure()

    def authorize(self, request):
        """Return only the canonical R13 Permit, with all request fields bound."""
        need(type(request) is dict and bool(request), "REQUEST_SCHEMA")
        permit = self.gate.authorize(copy.deepcopy(request))
        need(isinstance(permit, Permit) and permit.bindings == request and
             type(permit.expires_monotonic) in (int, float) and
             math.isfinite(permit.expires_monotonic) and
             self.monotonic() < permit.expires_monotonic, "RELEASE_PERMIT_INVALID")
        return permit

    def capture_full(self):
        verify_source_closure()
        capture = self.collector()
        document = capture_document(capture)
        # Native collection may truthfully report gaps but may never authorize a
        # mutation until D1 observes all coverage and no gaps.
        need(document["receipt"]["evidence"] == "NATIVE_READ_ONLY_UNREVIEWED",
             "NATIVE_CAPTURE_REQUIRED")
        need(not document["contract_gaps"] and
             set(document["snapshot"]["coverage"]) == set(COVERAGE) and
             all(document["snapshot"]["coverage"].values()), "D1_CAPTURE_INCOMPLETE")
        return capture, _guard._digest(document)

    def _barrier(self, expected, permit, lease):
        need(self.monotonic() < permit.expires_monotonic, "RELEASE_PERMIT_EXPIRED")
        lease.check()
        actual, _ = self.capture_full()
        expected_doc = capture_document(expected)
        actual_doc = capture_document(actual)
        need(_guard._semantic(actual_doc) == _guard._semantic(expected_doc), "FULL_CAPTURE_DRIFT")
        return actual

    def execute(self, request):
        need(type(request) is dict and set(request) == {"plan", "authorization"}, "REQUEST_SCHEMA")
        plan = request["plan"]
        permit = self.authorize(request["authorization"])
        need(isinstance(plan, Plan), "PLAN_TYPE")
        _operator._validate_plan(plan)
        need(getattr(self.backend, "native", False) is True, "NATIVE_BACKEND_REQUIRED")
        lease = self.backend.checked_lease(plan, self.owner_uid, self.owner_gid, self.source_subject)
        try:
            lease.acquire()
            baseline, _ = self.capture_full()
            self._barrier(baseline, permit, lease)
            # Backend must make and verify the lossless backup and durable WAL
            # before returning a transaction handle. No action has occurred yet.
            tx = self.backend.prepare(plan, baseline, permit, lease)
            need(type(tx) is dict and tx.get("backupVerified") is True and tx.get("walDurable") is True,
                 "BACKUP_AND_WAL_REQUIRED")
            expected = baseline
            for action in self.backend.actions(plan):
                self._barrier(expected, permit, lease)
                predicted = self.backend.predict(expected, action)
                need(isinstance(predicted, Capture), "FULL_CAPTURE_PREDICTION_REQUIRED")
                self.backend.mutate(tx, action, lease)
                self._barrier(predicted, permit, lease)
                expected = predicted
            self.backend.commit(tx, expected, lease)
            return {"status": "COMMITTED", "transaction": tx["id"]}
        except BaseException:
            # Recovery is backend/WAL driven and only-owned CAS. Never guess a
            # reverse checkout or blanket-restore runtime here.
            if "tx" in locals():
                self.backend.recover(tx, lease)
            raise
        finally:
            lease.close()

    def restore(self, request):
        need(type(request) is dict and set(request) == {"transaction", "authorization"}, "REQUEST_SCHEMA")
        permit = self.authorize(request["authorization"])
        ref = request["transaction"]
        need(type(ref) is str and re.fullmatch("[0-9a-f]{64}", ref) is not None,
             "TRANSACTION_UNKNOWN")
        lease = self.backend.restore_lease(ref, self.owner_uid, self.owner_gid, self.source_subject)
        try:
            lease.acquire()
            return self.backend.restore_owned(ref, permit, lease, self.capture_full)
        finally:
            lease.close()


def host_session():
    """Load the one fixed, root-owned, hash-pinned host-local composition."""
    try:
        st = HOST_FACTORY.stat(follow_symlinks=False)
        pin_st = HOST_FACTORY_PIN.stat(follow_symlinks=False)
        need(st.st_uid == 0 and pin_st.st_uid == 0 and stat.S_IMODE(st.st_mode) & 0o022 == 0 and
             stat.S_IMODE(pin_st.st_mode) & 0o022 == 0, "HOST_FACTORY_TRUST")
        expected = HOST_FACTORY_PIN.read_text().strip()
        raw = HOST_FACTORY.read_bytes()
        need(re.fullmatch("[0-9a-f]{64}", expected or "") is not None and _sha(raw) == expected,
             "HOST_FACTORY_PIN_DRIFT")
        spec = importlib.util.spec_from_file_location("_jcv_friday_native_host", HOST_FACTORY)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        session = module.create_session(NativeSession=NativeSession)
        need(isinstance(session, NativeSession), "HOST_FACTORY_SESSION_REQUIRED")
        return session
    except (FileNotFoundError, OSError, ValueError, Refused):
        raise Refused("NATIVE_TRUST_WIRING_NOT_PROVISIONED") from None
