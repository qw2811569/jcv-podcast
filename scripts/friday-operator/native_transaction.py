"""Native, journalled Friday transaction primitives.

This module is deliberately a capability *consumer*.  It neither imports the
composition adapter nor defines replacement Plan/Permit/Capture classes.  The
only authority to compare the host is the root-installed ``boundary`` object.
"""
from __future__ import annotations

import copy
import fcntl
import gzip
import hashlib
import json
import os
from pathlib import Path
import stat
import time

_SPECIAL = ("guard-acquire", "prepare-backup", "marker-publish", "commit-seal",
            "marker-release", "guard-close")


def _canon(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=False, allow_nan=False).encode()


def _sha(value):
    return hashlib.sha256(value if isinstance(value, bytes) else _canon(value)).hexdigest()


def _copy(value):
    return copy.deepcopy(value)


def _fsync_dir(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


class _Lease:
    def __init__(self, backend, txid, token, uid, gid, source):
        self.backend, self.txid = backend, txid
        self.path = Path(backend.config["producer"]["path"])
        self.marker_path = Path(backend.config["producer"]["markerPath"])
        self.token, self.uid, self.gid, self.source = token, uid, gid, source
        self.fd = self.marker_fd = None
        self.producer = self.marker = None

    def _refuse(self, code):
        raise self.backend.Refused(code)

    @staticmethod
    def _row(path, fd):
        st = os.fstat(fd)
        h = hashlib.sha256()
        os.lseek(fd, 0, os.SEEK_SET)
        while True:
            block = os.read(fd, 1024 * 1024)
            if not block:
                break
            h.update(block)
        return {"path": str(path), "fd": fd, "dev": st.st_dev, "ino": st.st_ino,
                "mode": stat.S_IMODE(st.st_mode), "uid": st.st_uid, "gid": st.st_gid,
                "sha256": h.hexdigest()}

    def acquire_guard(self):
        if self.fd is not None:
            self._refuse("LEASE_ALREADY_HELD")
        try:
            fd = os.open(self.path, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC)
            st = os.fstat(fd)
            if not stat.S_ISREG(st.st_mode) or st.st_uid != self.uid or st.st_gid != self.gid:
                self._refuse("PRODUCER_IDENTITY_MISMATCH")
            expected = self.backend.config["producer"]
            raw = os.read(fd, expected["bytes"] + 1)
            if len(raw) != expected["bytes"] or _sha(raw) != expected["sha256"]:
                self._refuse("PRODUCER_SOURCE_DRIFT")
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.fd = fd
            self.producer = self._row(self.path, fd)
            self.check(False)
        except BlockingIOError as exc:
            if 'fd' in locals(): os.close(fd)
            raise self.backend.Refused("PRODUCER_BUSY") from exc
        except BaseException:
            if 'fd' in locals() and self.fd is None: os.close(fd)
            raise
        return _copy(self.producer)

    def _flock_proven(self):
        try:
            lines = Path(f"/proc/self/fdinfo/{self.fd}").read_text().splitlines()
        except OSError as exc:
            raise self.backend.Refused("LEASE_FDINFO_UNAVAILABLE") from exc
        return any(x.startswith("lock:") and "FLOCK" in x and "WRITE" in x for x in lines)

    def check(self, require_marker=False):
        if self.fd is None or self.producer is None:
            self._refuse("LEASE_ORIGINAL_FD_LOST")
        st, pst = os.fstat(self.fd), os.stat(self.path, follow_symlinks=False)
        identity = lambda x: (x.st_dev, x.st_ino, x.st_uid, x.st_gid)
        wanted = (self.producer["dev"], self.producer["ino"], self.uid, self.gid)
        if identity(st) != wanted or identity(pst) != wanted or not self._flock_proven():
            self._refuse("LEASE_ORIGINAL_FD_LOST")
        if require_marker:
            if self.marker_fd is None or self.marker is None:
                self._refuse("MARKER_OWNERSHIP_LOST")
            mst = os.fstat(self.marker_fd)
            try: mpst = os.stat(self.marker_path, follow_symlinks=False)
            except OSError as exc: raise self.backend.Refused("MARKER_OWNERSHIP_LOST") from exc
            mid = (self.marker["dev"], self.marker["ino"], self.uid, self.gid)
            if identity(mst) != mid or identity(mpst) != mid:
                self._refuse("MARKER_OWNERSHIP_LOST")
            os.lseek(self.marker_fd, 0, os.SEEK_SET)
            if os.read(self.marker_fd, 64) != f"{os.getpid()}\n".encode():
                self._refuse("MARKER_OWNERSHIP_LOST")
        return True

    def publish(self):
        self.check(False)
        try:
            fd = os.open(self.marker_path, os.O_RDWR | os.O_CREAT | os.O_EXCL |
                         os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)
        except FileExistsError as exc:
            raise self.backend.Refused("PRODUCTION_MARKER_BUSY") from exc
        try:
            raw = f"{os.getpid()}\n".encode()
            os.write(fd, raw); os.fchmod(fd, 0o600); os.fchown(fd, self.uid, self.gid)
            os.fsync(fd); _fsync_dir(self.marker_path.parent)
            self.marker_fd = fd; self.marker = self._row(self.marker_path, fd)
            self.check(True)
        except BaseException:
            os.close(fd)
            self.marker_fd = None
            raise
        return _copy(self.marker)

    def release_marker(self):
        self.check(True)
        os.unlink(self.marker_path); _fsync_dir(self.marker_path.parent)
        os.close(self.marker_fd); self.marker_fd = None
        row, self.marker = self.marker, None
        return row

    def close_guard(self):
        self.check(False)
        if self.marker is not None:
            self._refuse("MARKER_STILL_HELD")
        os.close(self.fd); self.fd = None
        return True


class NativeBackend:
    native = True

    def __init__(self, config, contracts, release, collector):
        self.config, self.contracts = _copy(config), contracts
        self.release, self.collector = _copy(release), collector
        self.Refused = contracts.Refused
        self._pending = None
        self._leases = {}

    def _need(self, condition, code):
        if not condition: raise self.Refused(code)

    def _txdir(self, txid):
        self._need(isinstance(txid, str) and len(txid) == 64 and all(c in '0123456789abcdef' for c in txid),
                   "TRANSACTION_ID_INVALID")
        root = Path(self.config["vaultRoot"])
        self._need(root.is_absolute() and root.exists() and not root.is_symlink(), "VAULT_UNAVAILABLE")
        return root / "transactions" / txid

    def _append(self, tx, state, *, before=None, intent=None, after=None, durability="FSYNC"):
        path = self._txdir(tx["id"]) / "wal.jsonl"
        records = self._records(tx["id"], allow_empty=True)
        record = {"schema":"friday-native-wal/v1", "transaction":tx["id"],
                  "host":self.config.get("identity"), "release":self.release["id"],
                  "plan":tx["planDigest"], "baseline":tx["baselineSubject"],
                  "sequence":len(records), "prevRecordSha":_sha(records[-1]) if records else "0"*64,
                  "before":before, "intent":intent, "after":after,
                  "state":state, "durability":durability}
        raw = _canon(record) + b"\n"
        fd = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CLOEXEC)
        try: os.write(fd, raw); os.fsync(fd)
        finally: os.close(fd)
        _fsync_dir(path.parent)
        return record

    def _records(self, txid, allow_empty=False):
        path = self._txdir(txid) / "wal.jsonl"
        if not path.exists():
            if allow_empty: return []
            raise self.Refused("TRANSACTION_NOT_FOUND")
        try:
            lines = path.read_bytes().splitlines(); rows=[]; prev="0"*64
            for n, raw in enumerate(lines):
                row=json.loads(raw)
                self._need(row["transaction"]==txid and row["sequence"]==n and
                           row["prevRecordSha"]==prev, "WAL_CHAIN_INVALID")
                prev=_sha(row); rows.append(row)
            self._need(rows or allow_empty, "WAL_EMPTY")
            return rows
        except self.Refused: raise
        except Exception as exc: raise self.Refused("WAL_INVALID") from exc

    def begin(self, plan, baseline, permits, *, boundary):
        plan_doc = getattr(plan, "__dict__", plan)
        base_doc = self.contracts.guard._capture(baseline)
        seed = {"host":self.config["identity"], "release":self.release["id"],
                "plan":self.contracts.guard._digest(plan_doc), "baseline":self.contracts.guard._digest(base_doc),
                "nonce":plan_doc["lease_token"]}
        txid=_sha(seed); tx={"id":txid,"planDigest":seed["plan"],"baselineSubject":seed["baseline"]}
        self._pending=txid
        d=self._txdir(txid); d.parent.mkdir(mode=0o700, exist_ok=True)
        try:
            d.mkdir(mode=0o700); _fsync_dir(d.parent)
            (d/"wal.jsonl").touch(mode=0o600, exist_ok=False); _fsync_dir(d)
            self._append(tx,"NEW",before=seed)
        except FileExistsError:
            self._need(bool(self._records(txid)), "TRANSACTION_COLLISION")
        return _copy(tx)

    def pending_transaction(self): return self._pending

    def checked_lease(self, tx, plan, owner_uid, owner_gid, source_subject):
        self._need(type(owner_uid) is int and type(owner_gid) is int and owner_uid > 0 and owner_gid > 0,
                   "NONZERO_OWNER_REQUIRED")
        token=getattr(plan,"lease_token",None) or plan["lease_token"]
        lease=_Lease(self,tx["id"],token,owner_uid,owner_gid,source_subject)
        self._leases[tx["id"]]=lease; return lease

    def _phase(self, expected, phase, lease_value, sequence):
        out=_copy(phase); out["sequence"]=sequence; out["lease"]=_copy(lease_value)
        doc=self.contracts.guard._capture(expected)
        out["expectedCaptureSubject"]=_sha(self.contracts.guard._semantic(doc).encode())
        return out

    def _effect(self, field, path, before, after):
        return {"field":field,"path":path,"before":_copy(before),"after":_copy(after)}

    def intent(self, tx, expected, phase, action):
        kind=action if isinstance(action,str) else action.get("kind")
        self._need(kind in _SPECIAL or kind in {a.get("kind") for a in self.actions(None)}, "ACTION_NOT_ALLOWED")
        sequence=phase["sequence"]+1
        value={"schema":"friday-native-intent/v1","transaction":tx["id"],"sequence":sequence,
               "kind":kind,"action":_copy(action),"beforeSubject":phase["expectedCaptureSubject"]}
        value["intentSha256"]=_sha(value)
        self._append(tx,"INTENT",before=value["beforeSubject"],intent=value)
        return _copy(value)

    def read_intent(self, tx, sequence, intent_sha256):
        found=[]
        for row in self._records(tx["id"]):
            val=row.get("intent")
            if row.get("state") == "INTENT" and val and val.get("sequence")==sequence: found.append(val)
        self._need(len(found)==1 and found[0].get("intentSha256")==intent_sha256 and
                   _sha({k:v for k,v in found[0].items() if k!="intentSha256"})==intent_sha256,
                   "SEALED_INTENT_INVALID")
        return _copy(found[0])

    def mutate(self, tx, intent, lease, boundary):
        kind=intent["kind"]; effects=[]; proof={}
        if kind=="guard-acquire":
            row=lease.acquire_guard(); effects=[self._effect("lease","",None,self._lease_value(lease,"guard"))]; proof={"producer":row}
        elif kind=="marker-publish":
            row=lease.publish(); effects=[self._effect("lease","",self._lease_value(lease,"guard"),self._lease_value(lease,"marker"))]; proof={"marker":row}
        elif kind=="marker-release":
            before=self._lease_value(lease,"marker"); row=lease.release_marker(); effects=[self._effect("lease","",before,self._lease_value(lease,"guard"))]; proof={"removed":row}
        elif kind=="guard-close":
            before=self._lease_value(lease,"guard"); lease.close_guard(); effects=[self._effect("lease","",before,None)]; proof={"closed":True}
        elif kind=="prepare-backup": proof=self._backup(tx,intent,lease)
        elif kind=="commit-seal": proof={"wal":True}
        else:
            # Root-approved actions carry their complete narrow patch and an internal
            # fixed callable capability; JSON callbacks/commands are never accepted.
            action=intent["action"]
            effects=_copy(action.get("effects",[]))
            runner=getattr(boundary,"perform",None)
            self._need(callable(runner),"INTERNAL_CAPABILITY_REQUIRED")
            proof=runner(_copy(action),lease)
            self._need(type(proof) is dict and proof.get("attributable") is True,"OUTCOME_NOT_ATTRIBUTABLE")
        outcome={"schema":"friday-native-outcome/v1","transaction":tx["id"],
                 "sequence":intent["sequence"],"intentSha256":intent["intentSha256"],
                 "kind":kind,"beforeSubject":intent["beforeSubject"],"effects":effects,
                 "proof":proof,"status":"DONE"}
        return outcome

    def _lease_value(self, lease, state):
        return {"state":state,"transaction":lease.txid,"nonceSha256":_sha(lease.token.encode()),
                "pid":os.getpid(),"startTicks":int(Path('/proc/self/stat').read_text().split()[21]),
                "bootId":Path('/proc/sys/kernel/random/boot_id').read_text().strip(),
                "sourceSubject":lease.source,"producer":_copy(lease.producer),
                "marker":_copy(lease.marker) if state=="marker" else None}

    def _backup(self, tx, intent, lease):
        lease.check(False)
        action = intent["action"] if isinstance(intent["action"], dict) else {}
        upper=int(action.get("backup_upper_bytes",self.release.get("backupUpperBytes",0)))
        self._need(upper>0,"BACKUP_BOUND_REQUIRED")
        free=os.statvfs(self.config["repo"]).f_bavail*os.statvfs(self.config["repo"]).f_frsize
        self._need(free>4*1024**3+upper,"CAPACITY_INSUFFICIENT")
        payload=_canon({"baseline":tx["baselineSubject"],"catalog":self.release.get("baselineCatalogSha256")})
        self._need(len(payload)<=upper,"BACKUP_BOUND_EXCEEDED")
        path=self._txdir(tx["id"])/"backup.json.gz"
        with open(path,"xb") as raw:
            with gzip.GzipFile(fileobj=raw,mode="wb",mtime=0) as gz: gz.write(payload)
            raw.flush(); os.fsync(raw.fileno())
        _fsync_dir(path.parent)
        with gzip.open(path,"rb") as gz: check=gz.read(upper+1)
        self._need(check==payload,"BACKUP_READBACK_FAILED")
        return {"pathSha256":_sha(str(path).encode()),"sha256":_sha(path.read_bytes()),
                "contentSha256":_sha(payload),"bytes":path.stat().st_size,"readback":True}

    def predict(self, expected, phase, intent, outcome):
        self._need(outcome["transaction"]==intent["transaction"] and
                   outcome["sequence"]==intent["sequence"] and outcome["intentSha256"]==intent["intentSha256"] and
                   outcome["beforeSubject"]==phase["expectedCaptureSubject"],"OUTCOME_BINDING_INVALID")
        out=_copy(expected); doc=self.contracts.guard._capture(out)
        allowed={"lease","snapshot","private_catalog","private_observations","contract_gaps","receipt"}
        for patch in outcome["effects"]:
            self._need(type(patch) is dict and set(patch)=={"field","path","before","after"} and
                       patch["field"] in allowed,"OUTCOME_EFFECT_SCOPE")
            if patch["field"]=="lease": target=doc["snapshot"]; keys=["lease"]
            else: target=doc; keys=[patch["field"]]+([x for x in patch["path"].split('/') if x] if patch["path"] else [])
            for key in keys[:-1]: target=target[key]
            self._need(target.get(keys[-1])==patch["before"],"OUTCOME_BEFORE_MISMATCH")
            target[keys[-1]]=_copy(patch["after"])
        # Canonical Capture classes are reused, never manufactured.
        for name in ("snapshot","private_catalog","private_observations","contract_gaps","receipt"):
            setattr(out,name,doc[name])
        newphase=self._phase(out,phase,doc["snapshot"].get("lease"),intent["sequence"])
        return out,newphase

    def step(self, tx, expected, phase, action, permits, lease, boundary):
        intent=self.intent(tx,expected,phase,action); kind=intent["kind"]
        before_mode={"guard-acquire":"none","marker-publish":"guard","marker-release":"marker","guard-close":"guard"}.get(kind,"marker" if kind not in ("prepare-backup",) else "guard")
        permit=permits.get("recovery" if str(kind).startswith("restore") else "apply") if isinstance(permits,dict) else permits
        boundary.check(expected,phase,permit,lease,"before:"+kind,lease_mode=before_mode)
        outcome=self.mutate(tx,intent,lease,boundary)
        projected,newphase=self.predict(expected,phase,intent,outcome)
        after_mode={"guard-acquire":"guard","marker-publish":"marker","marker-release":"guard","guard-close":"released"}.get(kind,before_mode)
        try: boundary.check(projected,newphase,permit,lease,"after:"+kind,lease_mode=after_mode)
        except BaseException:
            self._append(tx,"HELD_REQUIRES_OWNER",before=intent["beforeSubject"],intent=intent,after=outcome)
            return {"expected":projected,"phase":newphase,"outcomes":[outcome],"status":"HELD_REQUIRES_OWNER"}
        self._append(tx,"COMMITTING" if kind=="commit-seal" else "MUTATING",before=intent["beforeSubject"],intent=intent,after=outcome)
        return {"expected":projected,"phase":newphase,"outcomes":[outcome],"status":"DONE"}

    def actions(self, plan):
        actions=self.release.get("actions",())
        return tuple(_copy(actions))

    def recover(self, tx, recovery_permit, lease, *, boundary):
        rows=self._records(tx["id"])
        ambiguous=any(r["state"]=="INTENT" and not any((x.get("after") or {}).get("intentSha256")==r["intent"]["intentSha256"] for x in rows) for r in rows)
        # No ambiguous intent is promoted to an outcome.  The durable WAL state is
        # the specific blocker inspected by root; StepResult retains its exact API.
        if ambiguous:
            self._append(tx,"HELD_REQUIRES_OWNER",before="AMBIGUOUS_INTENT")
        return {"expected":None,"phase":None,"outcomes":[],"status":"HELD_REQUIRES_OWNER"}

    def restore_owned(self, ref, permit, lease, *, boundary):
        return self.recover({"id":ref},permit,lease,boundary=boundary)

    def restore_lease(self, ref, owner_uid, owner_gid, source_subject):
        self._need(not Path(self.config["producer"]["markerPath"]).exists(),"STALE_MARKER_REQUIRES_OWNER")
        return _Lease(self,ref,"restore:"+ref,owner_uid,owner_gid,source_subject)

    @classmethod
    def load_transaction(cls, config, contracts, ref):
        obj=object.__new__(cls); obj.config=_copy(config); obj.contracts=contracts; obj.Refused=contracts.Refused
        rows=obj._records(ref)
        first=rows[0]
        return {"transaction":ref,"releaseId":first["release"],"planDigest":first["plan"],
                "baselineSubject":first["baseline"],"state":rows[-1]["state"]}
