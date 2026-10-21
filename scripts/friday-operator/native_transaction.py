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
import io
import os
from pathlib import Path
import re
import stat
import subprocess
import tarfile
import tempfile
import time
from types import SimpleNamespace

_SPECIAL = ("guard-acquire", "prepare-backup", "marker-publish", "commit-seal",
            "marker-release", "guard-close")
_SHA40 = re.compile(r"[0-9a-f]{40}\Z")
_SHA64 = re.compile(r"[0-9a-f]{64}\Z")
_RESERVE = 4 * 1024 ** 3


def _canon(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=True, allow_nan=False).encode()


def _sha(value):
    return hashlib.sha256(value if isinstance(value, bytes) else _canon(value)).hexdigest()


def _copy(value):
    return copy.deepcopy(value)


def _write_all(fd, data):
    view = memoryview(data)
    while view:
        written = os.write(fd, view)
        if written <= 0:
            raise OSError("short write")
        view = view[written:]


def _strict_json(raw):
    def pairs(values):
        out = {}
        for key, value in values:
            if key in out:
                raise ValueError("duplicate key")
            out[key] = value
        return out
    return json.loads(raw, object_pairs_hook=pairs,
                      parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)))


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
        self.marker_path = Path(backend.config["markerPath"])
        self.token, self.uid, self.gid, self.source = token, uid, gid, source
        self.fd = self.marker_fd = None
        self.producer = self.marker = None
        self.guard_delta = self.marker_delta = None
        self.process_identity = None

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
            self.process_identity=(os.getpid(),int(Path('/proc/self/stat').read_text().split()[21]),
                                   Path('/proc/sys/kernel/random/boot_id').read_text().strip())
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

    def _kernel_lock(self):
        """Return the collector's exact row for this FD's lock, not a guess."""
        st = os.fstat(self.fd); suffix = f":{st.st_ino}"
        rows=[]
        try: lines=Path("/proc/locks").read_text().splitlines()
        except OSError as exc: raise self.backend.Refused("LEASE_LOCK_AUDIT_UNAVAILABLE") from exc
        for line in lines:
            words=line.split()
            if len(words) >= 8 and words[1] == "->": words.pop(1)
            if (len(words) >= 8 and words[1] == "FLOCK" and words[2] == "ADVISORY"
                    and words[3] == "WRITE" and int(words[4]) == os.getpid()
                    and words[5].endswith(suffix)):
                rows.append({"type":words[1],"scope":words[2],"access":words[3],
                             "pid":int(words[4]),"inodeKey":words[5],
                             "start":words[6],"end":words[7]})
        if len(rows) != 1: self._refuse("LEASE_KERNEL_LOCK_IDENTITY")
        return rows[0]

    def _process_row(self):
        """Exact canonical proc row caused by the retained O_RDWR marker FD."""
        try:
            start=Path("/proc/self/stat").read_text().rsplit(")",1)[1].split()[19]
            argv=Path("/proc/self/cmdline").read_bytes().split(b"\0")
            cgroup=Path("/proc/self/cgroup").read_text()
        except OSError as exc: raise self.backend.Refused("LEASE_PROC_AUDIT_UNAVAILABLE") from exc
        marker=str(self.marker_path)
        writes=[]
        for entry in Path("/proc/self/fd").iterdir():
            try:
                target=os.readlink(entry)
                flags=[x.split()[1] for x in Path("/proc/self/fdinfo",entry.name).read_text().splitlines()
                       if x.startswith("flags:")]
                if len(flags)!=1: self._refuse("LEASE_FDINFO_UNAVAILABLE")
                if int(flags[0],8)&3 and target==marker: writes.append(_sha(target.encode()))
            except FileNotFoundError: continue
        if writes != [_sha(marker.encode())]: self._refuse("MARKER_FD_IDENTITY")
        return {"pid":os.getpid(),"startTicks":start,
                "laneProcess":any(b"/podcast/tools/" in a or a.startswith(b"podcast/tools/") for a in argv),
                "writePathShas":writes,"cgroupSha":_sha(cgroup.encode())}

    def check(self, require_marker=False):
        if self.fd is None or self.producer is None:
            self._refuse("LEASE_ORIGINAL_FD_LOST")
        st, pst = os.fstat(self.fd), os.stat(self.path, follow_symlinks=False)
        identity = lambda x: (x.st_dev, x.st_ino, x.st_uid, x.st_gid)
        wanted = (self.producer["dev"], self.producer["ino"], self.uid, self.gid)
        if identity(st) != wanted or identity(pst) != wanted or not self._flock_proven():
            self._refuse("LEASE_ORIGINAL_FD_LOST")
        now_identity=(os.getpid(),int(Path('/proc/self/stat').read_text().split()[21]),
                      Path('/proc/sys/kernel/random/boot_id').read_text().strip())
        if now_identity != self.process_identity or self._row(self.path,self.fd) != self.producer:
            self._refuse("LEASE_ORIGINAL_FD_LOST")
        lock=self._kernel_lock()
        if self.guard_delta is not None and lock != self.guard_delta["kernelLock"]:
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
            if self.marker_delta is not None and self._process_row() != self.marker_delta["process"]:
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
            _write_all(fd, raw); os.fchmod(fd, 0o600); os.fchown(fd, self.uid, self.gid)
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
        # Same-process recovery proof only; journal replay never fabricates FDs.
        self._original_fds = {}
        self._original_parent_fds = {}
        self._restore_histories = {}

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
        try: _write_all(fd, raw); os.fsync(fd)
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
                row=_strict_json(raw)
                self._need(row["transaction"]==txid and row["sequence"]==n and
                           row["prevRecordSha"]==prev, "WAL_CHAIN_INVALID")
                prev=_sha(row); rows.append(row)
            self._need(rows or allow_empty, "WAL_EMPTY")
            return rows
        except self.Refused: raise
        except Exception as exc: raise self.Refused("WAL_INVALID") from exc

    def begin(self, plan, baseline, permits, *, boundary):
        plan_doc = _copy(getattr(plan, "__dict__", plan))
        if isinstance(plan_doc.get("changed_paths"), tuple):
            plan_doc["changed_paths"] = list(plan_doc["changed_paths"])
        base_doc = self.contracts.guard._capture(baseline)
        seed = {"host":self.config["identity"], "release":self.release["id"],
                "plan":self.contracts.guard._digest(plan_doc), "baseline":self.contracts.guard._digest(base_doc),
                "nonce":plan_doc["lease_token"]}
        txid=_sha(seed); tx={"id":txid,"planDigest":seed["plan"],"baselineSubject":seed["baseline"]}
        self._pending=txid
        d=self._txdir(txid)
        # The trust root and discoverable registry are provisioned by the host;
        # transaction code must never silently manufacture either one.
        self._need(d.parent.is_dir() and not d.parent.is_symlink(), "VAULT_REGISTRY_UNAVAILABLE")
        phase=self._phase_from_capture(baseline,0)
        boundary.check(baseline,phase,permits.get("apply"),None,"before:begin",lease_mode="none")
        try:
            # The discoverable registration is the first write, before mkdir.
            registration=d.parent/(txid+".begin")
            rfd=os.open(registration,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_CLOEXEC,0o600)
            try:
                _write_all(rfd,_canon({"transaction":txid,"plan":seed["plan"],
                                       "baseline":seed["baseline"],"state":"BEGIN_INTENT"}))
                os.fsync(rfd)
            finally: os.close(rfd)
            _fsync_dir(d.parent)
            d.mkdir(mode=0o700); _fsync_dir(d.parent)
            (d/"wal.jsonl").touch(mode=0o600, exist_ok=False); _fsync_dir(d)
            private=getattr(self.release,"_private",None)
            if private is None and isinstance(self.release,dict): private=self.release.get("_private")
            raw=(private or {}).get("planBytes")
            self._need(type(raw) is bytes,"APPLY_ENVELOPE_REQUIRED")
            fd=os.open(d/"apply-envelope.bin",os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_CLOEXEC,0o600)
            try: _write_all(fd,raw); os.fsync(fd)
            finally: os.close(fd)
            contract={"schema":"friday-native-transaction/v1","transaction":txid,
                      "releaseId":self.release["id"],"planDigest":seed["plan"],
                      "baselineSubject":seed["baseline"],"applyEnvelopeSha256":_sha(raw),
                      "plan":plan_doc,"backupUpperBytes":plan_doc["backup_upper_bytes"],
                      "expected":base_doc,"originalExpected":base_doc,
                      "phase":phase,"originalPhase":phase}
            (d/"contract.json").write_bytes(_canon(contract));
            cfd=os.open(d/"contract.json",os.O_RDONLY|os.O_CLOEXEC); os.fsync(cfd); os.close(cfd); _fsync_dir(d)
            self._append(tx,"NEW",before=seed)
        except FileExistsError as exc:
            raise self.Refused("TRANSACTION_COLLISION") from exc
        return _copy(tx)

    def _custody(self, tx, catalog):
        """Take durable same-filesystem custody of original inodes."""
        root=self._txdir(tx["id"])/"originals"
        root.mkdir(mode=0o700); _fsync_dir(root.parent)
        manifest=[]
        for number,key in enumerate(sorted(catalog)):
            row=catalog[key]; path=self._catalog_path(key)
            actual,_=self._read_catalog_entry(path,row,collect=False)
            if actual is None:
                manifest.append({"key":key,"type":"ABSENT"}); continue
            self._need(actual["dev"]==os.stat(root).st_dev,"BACKUP_FILESYSTEM_MISMATCH")
            if actual["type"]=="directory":
                parent,name=self._open_parent(path)
                try:fd=os.open(name,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=parent)
                finally:os.close(parent)
                st=os.fstat(fd)
                if (st.st_dev,st.st_ino,stat.S_IMODE(st.st_mode),st.st_uid,st.st_gid)!=tuple(actual[k] for k in ("dev","ino","mode","uid","gid")):
                    os.close(fd);self._need(False,"ORIGINAL_CUSTODY_INVALID")
                self._original_fds[(tx["id"],key)]=fd
                manifest.append({"key":key,"type":"directory","row":actual}); continue
            parent,name=self._open_parent(path);vault_fd=os.open(root,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW|os.O_CLOEXEC)
            fd=None
            try:
                os.link(name,str(number),src_dir_fd=parent,dst_dir_fd=vault_fd,follow_symlinks=False);os.fsync(vault_fd)
                vst=os.stat(str(number),dir_fd=vault_fd,follow_symlinks=False)
                self._need((vst.st_dev,vst.st_ino)==(actual["dev"],actual["ino"]),"ORIGINAL_CUSTODY_INVALID")
                flags=(os.O_PATH if actual["type"]=="symlink" else os.O_RDONLY)|os.O_NOFOLLOW|os.O_CLOEXEC
                fd=os.open(name,flags,dir_fd=parent);st=os.fstat(fd)
                self._need((st.st_dev,st.st_ino,stat.S_IMODE(st.st_mode),st.st_uid,st.st_gid)==
                    (actual["dev"],actual["ino"],actual["mode"],actual["uid"],actual["gid"]),"ORIGINAL_CUSTODY_INVALID")
                self._original_fds[(tx["id"],key)]=fd;fd=None
                self._original_parent_fds[(tx["id"],key)]=parent;parent=None
            finally:
                if fd is not None:os.close(fd)
                if parent is not None:os.close(parent)
                os.close(vault_fd)
            manifest.append({"key":key,"type":actual["type"],"row":actual,"vault":str(number)})
        raw=_canon({"schema":"friday-native-custody/v1","entries":manifest})
        fd=os.open(root/"manifest.json",os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_CLOEXEC,0o600)
        try: _write_all(fd,raw); os.fsync(fd)
        finally: os.close(fd)
        _fsync_dir(root)

    def close_originals(self):
        """Release read-only custody descriptions; durable original links stay."""
        for name in ("_original_fds","_original_parent_fds"):
            mapping=getattr(self,name,{})
            for key in tuple(mapping):
                fd=mapping.pop(key)
                try:os.close(fd)
                except OSError:pass

    def _open_parent(self,path):
        path=Path(path)
        self._need(path.is_absolute() and path.name and ".." not in path.parts,"CATALOG_PATH_INVALID")
        fd=os.open("/",os.O_RDONLY|os.O_DIRECTORY|os.O_CLOEXEC)
        try:
            for part in path.parts[1:-1]:
                nxt=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=fd)
                os.close(fd);fd=nxt
            return fd,path.name
        except BaseException:os.close(fd);raise
        return manifest

    def _phase_from_capture(self, capture, sequence):
        d=self.contracts.guard._capture(capture); s=d["snapshot"]
        return {"sequence":sequence,"releaseId":self.release["id"],
                "source":{"head":s["repo"]["head"],"summary":_copy(s["source"])},
                "configSha256":s["config"],"diskPins":_copy(s["pins"]["disk"]),
                "loadedPins":_copy(s["pins"]["loaded"]),"unitBytes":_copy(s["units"]),
                "timerState":_copy(s["timers"]),"lease":_copy(s["lease"]),
                "expectedCaptureSubject":_sha(self.contracts.guard._semantic(d).encode())}

    def pending_transaction(self): return self._pending

    def checked_lease(self, tx, plan, owner_uid, owner_gid, source_subject):
        self._need(type(owner_uid) is int and type(owner_gid) is int and owner_uid > 0 and owner_gid > 0,
                   "NONZERO_OWNER_REQUIRED")
        token=getattr(plan,"lease_token",None) or plan["lease_token"]
        lease=_Lease(self,tx["id"],token,owner_uid,owner_gid,source_subject)
        self._leases[tx["id"]]=lease; return lease

    def _phase(self, expected, phase, lease_value, sequence):
        out=self._phase_from_capture(expected,sequence)
        self._need(out["lease"]==lease_value,"PHASE_LEASE_INVALID")
        return out

    def _effect(self, field, path, before, after):
        return {"field":field,"path":path,"before":_copy(before),"after":_copy(after)}

    @staticmethod
    def _lease_scopes(kind):
        common=(("lease",""),("snapshot","writers"),("private_observations","kernelLocks"))
        if kind in ("marker-publish","marker-release"):
            return common + (("snapshot","runtime"),("snapshot","dirty"),
                             ("private_catalog","__MARKER__"))
        return common

    def intent(self, tx, expected, phase, action):
        kind=action if isinstance(action,str) else action.get("kind")
        allowed=False
        if kind in _SPECIAL:
            allowed=type(action) is str and action==kind
        elif type(action) is dict and kind == "restore-step":
            allowed=action in self.undo_actions(tx["id"])
        elif type(action) is dict:
            contract=_strict_json((self._txdir(tx["id"])/"contract.json").read_bytes())
            allowed=action in self.actions(SimpleNamespace(**contract["plan"]))
        self._need(allowed,"ACTION_NOT_ALLOWED")
        sequence=phase["sequence"]+1
        doc=self.contracts.guard._capture(expected)
        scopes={
            "guard-acquire":self._lease_scopes(kind), "prepare-backup":(),
            "marker-publish":self._lease_scopes(kind), "marker-release":self._lease_scopes(kind),
            "guard-close":self._lease_scopes(kind), "commit-seal":(),
            "config":(("snapshot","config"),("private_catalog","config")),
            "pins":(("snapshot","pins/disk"),("private_catalog","pins")),
            "ff":(("snapshot","repo/head"),("snapshot","source")),
            "reload":(("snapshot","pins/loaded"),),
            "timer":(("snapshot","timers"),), "verify":(),
        }
        if kind == "restore-step":
            original=self._restore_original(tx["id"],action)
            pairs=tuple((p["field"],p["path"]) for p in reversed(original["effects"]))
        elif kind == "unit":
            key="unit:"+str(Path(self.config["unitInstallDir"])/action["name"])
            pairs=(("snapshot","units"),*[("private_catalog",x) for x in
                   self._catalog_presentations(doc,key)])
        else:
            pairs=scopes[kind]
            if kind in ("config","pins"):
                primary=kind
                pairs=tuple(x for x in pairs if x[0]!="private_catalog")+tuple(
                    ("private_catalog",x) for x in self._catalog_presentations(doc,primary))
        marker_key="repo:"+str(Path(self.config["markerPath"]).relative_to(self.config["repo"]))
        pairs=tuple((f,marker_key if p=="__MARKER__" else p) for f,p in pairs)
        def before_value(field,path):
            if field == "lease": return _copy(doc["snapshot"]["lease"])
            if field == "private_catalog":
                return _copy(doc["private_catalog"].get(path,{"type":"ABSENT"}))
            target=doc[field]
            for part in (x for x in path.split('/') if x): target=target[part]
            return _copy(target)
        modes={"guard-acquire":("none","guard"),"marker-publish":("guard","marker"),
               "marker-release":("marker","guard"),"guard-close":("guard","released")}
        default="guard" if kind in ("prepare-backup","restore-step") else "marker"
        mode_before,mode_after=modes.get(kind,(default,default))
        owned=self._leases.get(tx["id"])
        authority={"effects":[{"field":f,"path":p,"before":before_value(f,p)} for f,p in pairs],
                   "leaseModeBefore":mode_before,"leaseModeAfter":mode_after,
                   "desired":{"pid":os.getpid(),"producerPath":str(Path(self.config["producer"]["path"])),
                              "markerPath":str(Path(self.config["markerPath"])),"sourceSubject":
                              (owned.source if owned is not None else
                               (doc["snapshot"].get("lease") or {}).get("sourceSubject"))}}
        if kind == "marker-publish":
            authority["desired"]["markerGit"] = self._marker_git_preflight(expected)
        if kind == "restore-step":
            authority["desired"]["originalSequence"]=action["originalSequence"]
            authority["desired"]["originalIntentSha256"]=action["originalIntentSha256"]
        value={"schema":"friday-native-intent/v1","transaction":tx["id"],"sequence":sequence,
               "kind":kind,"action":_copy(action),"beforeSubject":phase["expectedCaptureSubject"],
               "authority":authority}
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

    def mutate(self, tx, intent, lease, boundary, baseline=None):
        kind=intent["kind"]; effects=[]; proof={}
        if kind=="guard-acquire":
            row=lease.acquire_guard(); effects,proof=self._owned_guard_effects(baseline,lease,True); proof["producer"]=row
        elif kind=="marker-publish":
            self._verify_backup_proof(tx)
            self._need(intent["authority"]["desired"].get("markerGit")=="untracked",
                       "MARKER_GIT_CLASS_DRIFT")
            row=lease.publish(); effects,proof=self._owned_marker_effects(baseline,lease,True); proof["marker"]=row
            proof["markerGit"]="untracked"
        elif kind=="marker-release":
            row=lease.release_marker(); effects,proof=self._owned_marker_effects(baseline,lease,False); proof["removed"]=row
        elif kind=="guard-close":
            effects,proof=self._owned_guard_effects(baseline,lease,False); lease.close_guard(); proof["closed"]=True
        elif kind=="prepare-backup":
            proof=self._backup(tx,intent,lease,baseline)
            proof_path=self._txdir(tx["id"])/"backup-proof.json"
            fd=os.open(proof_path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_CLOEXEC,0o600)
            try: _write_all(fd,_canon(proof)); os.fsync(fd)
            finally: os.close(fd)
            _fsync_dir(proof_path.parent)
        elif kind=="commit-seal": proof={"wal":True}
        elif kind=="restore-step":
            effects,proof=self._restore_step(tx,intent,baseline)
        elif kind=="config":
            effects,proof=self._write_ref_effect(baseline,"config",Path(self.config["configPath"]),
                                                 self.release["targetConfigRef"],"config")
        elif kind=="pins":
            snap=self.contracts.guard._capture(baseline)["snapshot"]
            path=Path(self.config["pinFile"]); raw=path.read_bytes()
            desired=self.contracts.operator.replace_pins(raw,snap["pins"]["disk"],
                {"manifest":self.release["source"]["manifestRef"]["sha256"],
                 "config":self.release["targetConfigRef"]["sha256"]})
            effects,proof=self._write_bytes_effect(baseline,"pins",path,desired,"pins")
        elif kind=="unit":
            name=intent["action"]["name"]
            effects,proof=self._write_ref_effect(baseline,"unit",Path(self.config["unitInstallDir"])/name,
                                                 self.release["unitRefs"][name],"unit:"+str(Path(self.config["unitInstallDir"])/name))
        elif kind=="ff":
            effects,proof=self._ff(baseline,intent["action"]["target"])
        elif kind=="verify":
            proof=self._child(("node","podcast/tools/run-temporary-vm-lane.mjs","--mode","production-vm",
                               "--verify-only",intent["action"]["lane"]),timeout=120)
        elif kind=="reload":
            proof=self._child(("systemctl","--user","daemon-reload"),timeout=30)
            snap=self.contracts.guard._capture(baseline)["snapshot"]
            loaded={lane:_copy(snap["pins"]["disk"]) for lane in self.contracts.operator.LANES}
            effects=[self._effect("snapshot","pins/loaded",snap["pins"]["loaded"],loaded)]
        elif kind=="timer":
            effects,proof=self._timer(baseline,intent["action"])
        else:
            self._need(False,"ACTION_NOT_IMPLEMENTED")
        outcome={"schema":"friday-native-outcome/v1","transaction":tx["id"],
                 "sequence":intent["sequence"],"intentSha256":intent["intentSha256"],
                 "kind":kind,"beforeSubject":intent["beforeSubject"],"effects":effects,
                 "proof":proof,"status":"DONE"}
        return outcome

    def _owned_guard_effects(self, expected, lease, acquire):
        doc=self.contracts.guard._capture(expected); snap=doc["snapshot"]
        if acquire:
            lock=lease._kernel_lock(); value=self._lease_value(lease,"guard")
            writers=_copy(snap["writers"]); writers["excludedOwnLease"]=_copy(value)
            producer_rel=str(Path(lease.path).relative_to(self.config["repo"]))
            writers.setdefault("locks",[])
            self._need(producer_rel not in writers["locks"],"OWNED_LOCK_ALREADY_PRESENT")
            writers["locks"]=sorted(writers["locks"]+[producer_rel])
            kernel=_copy(doc["private_observations"]["kernelLocks"])
            self._need(lock not in kernel,"OWNED_LOCK_ALREADY_PRESENT")
            kernel=sorted(kernel+[lock],key=lambda x:_canon(x))
            lease.guard_delta={"beforeWriters":_copy(snap["writers"]),"afterWriters":_copy(writers),
                "beforeKernel":_copy(doc["private_observations"]["kernelLocks"]),
                "afterKernel":_copy(kernel),"kernelLock":_copy(lock),"producerRel":producer_rel}
            before_lease=snap["lease"]; after_lease=value
        else:
            self._need(type(lease.guard_delta) is dict,"OWNED_GUARD_PROOF_MISSING")
            g=lease.guard_delta
            self._need(snap["writers"]==g["afterWriters"] and
                doc["private_observations"]["kernelLocks"]==g["afterKernel"],"OWNED_DELTA_DRIFT")
            writers,kernel=_copy(g["beforeWriters"]),_copy(g["beforeKernel"])
            before_lease=snap["lease"]; after_lease=None
        return [self._effect("lease","",before_lease,after_lease),
                self._effect("snapshot","writers",snap["writers"],writers),
                self._effect("private_observations","kernelLocks",
                             doc["private_observations"]["kernelLocks"],kernel)], {
                    "kernelLock":_copy(lease.guard_delta["kernelLock"])}

    def _marker_git_preflight(self, expected):
        """Refuse unsupported tracked/ignored markers before sealing or writing."""
        doc=self.contracts.guard._capture(expected)
        try:
            rel=str(Path(self.config["markerPath"]).relative_to(self.config["repo"]))
            index=self._catalog_path("git:index")
            before={**self._path_row(index),"pathSha256":_sha(str(index).encode())}
        except (OSError,ValueError) as exc:
            raise self.Refused("MARKER_GIT_INDEX_DRIFT") from exc
        self._need(before==doc["private_catalog"].get("git:index"),"MARKER_GIT_INDEX_DRIFT")
        owner=self.config["owner"]; uid=owner["uid"]; gid=owner["gid"]
        self._need(type(uid) is int and uid>0 and type(gid) is int and gid>0,"NONZERO_OWNER_REQUIRED")
        self._need(os.geteuid()==0 or (os.geteuid(),os.getegid())==(uid,gid),"MARKER_GIT_OWNER")
        env={"HOME":self.config["home"],"PATH":"/usr/bin:/bin","LANG":"C.UTF-8","LC_ALL":"C.UTF-8",
             "GIT_CONFIG_NOSYSTEM":"1","GIT_CONFIG_GLOBAL":"/dev/null","GIT_OPTIONAL_LOCKS":"0",
             "GIT_TERMINAL_PROMPT":"0"}
        def demote():
            os.setgroups([]); os.setgid(gid); os.setuid(uid)
        prefix=("/usr/bin/git","--no-optional-locks","-c","core.fsmonitor=false",
                "-c","core.hooksPath=/dev/null","-c","filter.lfs.required=false","-c","diff.external=")
        def query(args):
            try:
                cp=subprocess.run((*prefix,*args),cwd=self.config["repo"],env=env,
                    stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                    timeout=10,close_fds=True,preexec_fn=demote if os.geteuid()==0 else None)
                current={**self._path_row(index),"pathSha256":_sha(str(index).encode())}
                self._need(current==before,"MARKER_GIT_INDEX_DRIFT")
            except (OSError,subprocess.TimeoutExpired) as exc:
                raise self.Refused("MARKER_GIT_QUERY_FAILED") from exc
            self._need(cp.returncode in (0,1),"MARKER_GIT_QUERY_FAILED")
            return cp.returncode
        self._need(query(("ls-files","--error-unmatch","--",rel))==1,"MARKER_GIT_TRACKED")
        self._need(query(("check-ignore","--no-index","--quiet","--",rel))==1,"MARKER_GIT_IGNORED")
        return "untracked"

    def _owned_marker_effects(self, expected, lease, publish):
        doc=self.contracts.guard._capture(expected); snap=doc["snapshot"]
        key="repo:"+str(lease.marker_path.relative_to(self.config["repo"])); rel=key[5:]
        if publish:
            process=lease._process_row()
            marker={"type":"file",**{k:v for k,v in lease.marker.items() if k not in ("path","fd")}}
            marker["bytes"]=os.fstat(lease.marker_fd).st_size
            self._need(doc["private_catalog"].get(key,{"type":"ABSENT"}).get("type")=="ABSENT",
                       "MARKER_CATALOG_ALREADY_PRESENT")
            writers=_copy(snap["writers"]); writers["excludedOwnLease"]=_copy(self._lease_value(lease,"marker"))
            self._need(process not in writers.setdefault("proc",[]),"OWNED_PROCESS_ALREADY_PRESENT")
            writers["proc"]=sorted(writers["proc"]+[process],key=lambda x:_canon(x))
            runtime=_copy(snap["runtime"]); runtime[rel]=_copy(marker)
            dirty=_copy(snap["dirty"])
            if all(k in dirty for k in ("status","entries","untracked")):
                self._need(rel not in dirty["status"] and rel not in dirty["untracked"],"MARKER_DIRTY_ALREADY_PRESENT")
                dirty["status"][rel]="??"; dirty["untracked"]=sorted(dirty["untracked"]+[rel])
                for path in [rel,*[str(Path(*Path(rel).parts[:n])) for n in range(1,len(Path(rel).parts))]]:
                    dirty["entries"][path]=_copy(marker if path==rel else doc["private_catalog"]["repo:"+path])
            lease.marker_delta={"process":_copy(process),"marker":_copy(marker),
                "beforeWriters":_copy(snap["writers"]),"afterWriters":_copy(writers),
                "beforeRuntime":_copy(snap["runtime"]),"afterRuntime":_copy(runtime),
                "beforeDirty":_copy(snap["dirty"]),"afterDirty":_copy(dirty),
                "beforeCatalog":_copy(doc["private_catalog"].get(key,{"type":"ABSENT"}))}
            before_lease=snap["lease"]; after_lease=self._lease_value(lease,"marker"); catalog_after=marker
        else:
            self._need(type(lease.marker_delta) is dict,"OWNED_MARKER_PROOF_MISSING"); d=lease.marker_delta
            # Publication is deliberately a narrow owned delta.  Other reviewed
            # actions run while the marker is held, so comparing/resetting the
            # complete publish-time runtime/dirty dictionaries would either
            # reject a legitimate transaction or erase its proven effects.
            self._need(doc["private_catalog"].get(key)==d["marker"] and
                       snap["runtime"].get(rel)==d["marker"],"OWNED_DELTA_DRIFT")
            writers=_copy(snap["writers"])
            self._need(writers.get("excludedOwnLease")==snap["lease"] and
                       d["process"] in writers.get("proc",[]),"OWNED_DELTA_DRIFT")
            writers["proc"].remove(d["process"])
            writers["excludedOwnLease"]=_copy(d["beforeWriters"].get("excludedOwnLease"))
            runtime=_copy(snap["runtime"]); runtime.pop(rel,None)
            dirty=_copy(snap["dirty"])
            if all(k in dirty for k in ("status","entries","untracked")):
                self._need(dirty["status"].get(rel)=="??" and rel in dirty["untracked"],
                           "OWNED_DELTA_DRIFT")
                dirty["status"].pop(rel); dirty["untracked"].remove(rel)
                dirty["untracked"]=sorted(dirty["untracked"])
                dirty["entries"].pop(rel,None)
                # Retain a directory presentation while any current dirty row
                # still descends from it; otherwise remove only the row that
                # marker publication introduced.
                for n in range(len(Path(rel).parts)-1,0,-1):
                    parent=str(Path(*Path(rel).parts[:n]))
                    if (parent not in d["beforeDirty"].get("entries",{}) and
                        not any(x==parent or x.startswith(parent+"/")
                                for x in dirty["status"])):
                        dirty["entries"].pop(parent,None)
            before_lease=snap["lease"]; after_lease=self._lease_value(lease,"guard"); catalog_after=_copy(d["beforeCatalog"])
        return [self._effect("lease","",before_lease,after_lease),
                self._effect("snapshot","writers",snap["writers"],writers),
                self._effect("private_observations","kernelLocks",doc["private_observations"]["kernelLocks"],doc["private_observations"]["kernelLocks"]),
                self._effect("snapshot","runtime",snap["runtime"],runtime),
                self._effect("snapshot","dirty",snap["dirty"],dirty),
                self._effect("private_catalog",key,doc["private_catalog"].get(key,{"type":"ABSENT"}),catalog_after)], {
                    "process":_copy(lease.marker_delta["process"]),"kernelLock":_copy(lease.guard_delta["kernelLock"])}

    def _verify_backup_proof(self,tx):
        proof_path=self._txdir(tx["id"])/"backup-proof.json"; archive=self._txdir(tx["id"])/"backup.tar.gz"
        try: proof=_strict_json(proof_path.read_bytes())
        except Exception as exc: raise self.Refused("BACKUP_NOT_VERIFIED") from exc
        h=hashlib.sha256(); total=0
        try:
            with open(archive,"rb",buffering=0) as f:
                while True:
                    block=f.read(1024*1024)
                    if not block: break
                    h.update(block); total+=len(block)
        except OSError as exc: raise self.Refused("BACKUP_NOT_VERIFIED") from exc
        self._need(proof.get("readback") is True and proof.get("sha256")==h.hexdigest() and
                   proof.get("bytes")==total,"BACKUP_NOT_VERIFIED")

    def _child(self, argv, timeout=30):
        owner=self.config.get("owner",{}); uid=owner.get("uid"); gid=owner.get("gid")
        self._need(type(uid) is int and uid>0 and type(gid) is int and gid>0,"NONZERO_OWNER_REQUIRED")
        env={"HOME":self.config["home"],"PATH":"/usr/bin:/bin","LANG":"C","LC_ALL":"C",
             "GIT_CONFIG_NOSYSTEM":"1","GIT_TERMINAL_PROMPT":"0"}
        def demote():
            os.setgroups([]); os.setgid(gid); os.setuid(uid)
        started=time.monotonic_ns()
        try:
            cp=subprocess.run(argv,cwd=self.config["repo"],env=env,stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout,
                              preexec_fn=demote if os.geteuid()==0 else None)
        except subprocess.TimeoutExpired as exc: raise self.Refused("CHILD_TIMEOUT") from exc
        self._need(cp.returncode==0,"CHILD_FAILED")
        return {"argv":list(argv),"exit":cp.returncode,"startedMonotonicNs":started,
                "stdoutSha256":_sha(cp.stdout),"stderrSha256":_sha(cp.stderr)}

    def _path_row(self,path):
        st=os.lstat(path); common={"mode":stat.S_IMODE(st.st_mode),"uid":st.st_uid,"gid":st.st_gid,
                                  "dev":st.st_dev,"ino":st.st_ino}
        if stat.S_ISREG(st.st_mode):
            h=hashlib.sha256(); total=0
            with open(path,"rb",buffering=0) as f:
                while True:
                    b=f.read(1024*1024)
                    if not b: break
                    total+=len(b); h.update(b)
            return {"type":"file",**common,"bytes":total,"sha256":h.hexdigest()}
        if stat.S_ISDIR(st.st_mode): return {"type":"directory",**common}
        if stat.S_ISLNK(st.st_mode): return {"type":"symlink",**common,"target":os.readlink(path)}
        raise self.Refused("CATALOG_TYPE_UNSUPPORTED")

    def _write_bytes_effect(self,expected,field,path,raw,catalog_key):
        doc=self.contracts.guard._capture(expected); before=doc["private_catalog"].get(catalog_key,{"type":"ABSENT"})
        if path.exists() or path.is_symlink():
            self._need(self._path_row(path)==before,"FILE_CAS_BEFORE")
            mode=before["mode"]
        else: mode=0o600
        fd,name=tempfile.mkstemp(prefix=".friday-native-",dir=path.parent)
        try:
            os.fchmod(fd,mode); os.fchown(fd,self.config["owner"]["uid"],self.config["owner"]["gid"])
            view=memoryview(raw)
            while view:
                n=os.write(fd,view); self._need(n>0,"PARTIAL_WRITE"); view=view[n:]
            os.fsync(fd)
            if path.exists() or path.is_symlink(): self._need(self._path_row(path)==before,"FILE_CAS_REPLACE")
            os.replace(name,path); _fsync_dir(path.parent); after=self._path_row(path)
        finally:
            os.close(fd)
            try: os.unlink(name)
            except FileNotFoundError: pass
        effects=[self._effect("private_catalog",key,doc["private_catalog"].get(key,{"type":"ABSENT"}),after)
                 for key in self._catalog_presentations(doc,catalog_key)]
        snap=doc["snapshot"]
        if field=="config": effects.append(self._effect("snapshot","config",snap["config"],_sha(raw)))
        elif field=="pins":
            target={"manifest":self.release["source"]["manifestRef"]["sha256"],"config":self.release["targetConfigRef"]["sha256"]}
            effects.append(self._effect("snapshot","pins/disk",snap["pins"]["disk"],target))
        elif field=="unit":
            units=_copy(snap["units"]); units[catalog_key]=after
            effects.append(self._effect("snapshot","units",snap["units"],units))
        return effects,{"path":str(path),"after":after,"bytesSha256":_sha(raw)}

    def _catalog_presentations(self,doc,primary):
        """All canonical catalog keys naming the same fixed physical object."""
        wanted=self._catalog_path(primary)
        keys=[]
        for key in doc["private_catalog"]:
            try: same=self._catalog_path(key)==wanted
            except self.Refused: same=False
            if same: keys.append(key)
        if primary not in keys: keys.append(primary)
        return tuple(sorted(keys))

    def _write_ref_effect(self,expected,field,path,ref,catalog_key):
        raw=Path(ref["path"]).read_bytes()
        self._need(len(raw)==ref["bytes"] and _sha(raw)==ref["sha256"],"RELEASE_REF_DRIFT")
        return self._write_bytes_effect(expected,field,path,raw,catalog_key)

    def _ff(self,expected,target):
        self._need(type(target) is str and _SHA40.fullmatch(target),"TARGET_INVALID")
        snap=self.contracts.guard._capture(expected)["snapshot"]
        self._need(target==self.release["source"]["head"],"TARGET_NOT_APPROVED")
        proof=self._child(("git","merge","--ff-only",target),timeout=120)
        head=subprocess.run(("git","rev-parse","HEAD"),cwd=self.config["repo"],env={"PATH":"/usr/bin:/bin","LC_ALL":"C"},stdout=subprocess.PIPE,check=True).stdout.decode().strip()
        self._need(head==target,"FF_HEAD_MISMATCH")
        source={k:_copy(self.release["source"][k]) for k in ("manifest","pins","exports")}
        source.update(liveCommittedExact=True,closureExact=True,observedIndexLiveExact=True,
                      sourceDigest=self.release["source"].get("sourceDigest",snap["source"].get("sourceDigest")))
        return [self._effect("snapshot","repo/head",snap["repo"]["head"],target),
                self._effect("snapshot","source",snap["source"],source)],proof

    def _timer(self,expected,action):
        doc=self.contracts.guard._capture(expected); snap=doc["snapshot"]; lane=action["lane"]
        before=snap["timers"][lane]; desired={**before,"enabled":action["enabled"],"active":action["active"]}
        proofs=[]; unit="jcv-podcast-"+lane+".timer"
        if before["enabled"] != desired["enabled"]:
            proofs.append(self._child(("systemctl","--user","enable" if desired["enabled"] else "disable",unit)))
        if before["active"] != desired["active"]:
            helper=getattr(self.contracts,"native_systemd",None); self._need(helper is not None,"SYSTEMD_HELPER_REQUIRED")
            properties=doc["private_observations"].get("unitProperties",{}).get(unit)
            self._need(type(properties) is dict,"TIMER_PROPERTIES_MISSING")
            proofs.append(helper.run_timer_job(self.config["owner"],self.config["home"],
                          "StartUnit" if desired["active"] else "StopUnit",unit,_copy(properties)))
        timers=_copy(snap["timers"]); timers[lane]=desired
        return [self._effect("snapshot","timers",snap["timers"],timers)],{"operations":proofs}

    def _lease_value(self, lease, state):
        return {"state":state,"transaction":lease.txid,"nonceSha256":_sha(lease.token.encode()),
                "pid":os.getpid(),"startTicks":int(Path('/proc/self/stat').read_text().split()[21]),
                "bootId":Path('/proc/sys/kernel/random/boot_id').read_text().strip(),
                "sourceSubject":lease.source,"producer":_copy(lease.producer),
                "marker":_copy(lease.marker) if state=="marker" else None}

    def _catalog_path(self, key):
        if key == "git:index":
            git=Path(self.config["repo"])/".git"
            if git.is_file():
                line=git.read_text().strip(); self._need(line.startswith("gitdir: "),"GITDIR_INVALID")
                git=(Path(self.config["repo"])/line[8:]).resolve()
            return git/"index"
        if key.startswith("repo:"):
            rel=Path(key[5:]); self._need(not rel.is_absolute() and ".." not in rel.parts,"CATALOG_PATH_INVALID")
            return Path(self.config["repo"]) / rel
        if key.startswith("unit:"): return Path(key[5:])
        if key.startswith("alias:"): return Path(key[6:])
        if key.startswith("parent:"):
            path=Path(key[7:]);self._need(path.is_absolute() and ".." not in path.parts,"CATALOG_PATH_INVALID")
            return path
        if key in ("config","host:config"): return Path(self.config["configPath"])
        if key in ("pins","host:pins"): return Path(self.config["pinFile"])
        if key.startswith("protected:"):
            rel=Path(key.split(":",1)[1]); self._need(not rel.is_absolute() and ".." not in rel.parts,"CATALOG_PATH_INVALID")
            return Path(self.config["repo"])/rel
        self._need(False,"CATALOG_PATH_INVALID")

    def _read_catalog_entry(self, path, row, *, collect=True):
        try:parent,name=self._open_parent(path)
        except FileNotFoundError:
            self._need(row.get("type")=="ABSENT","BASELINE_DRIFT");return None,b""
        try:return self._read_catalog_at(parent,name,path,row,collect=collect)
        finally:os.close(parent)

    def _read_catalog_at(self,parent,name,path,row,*,collect):
        try: st=os.stat(name,dir_fd=parent,follow_symlinks=False)
        except FileNotFoundError:
            self._need(row.get("type")=="ABSENT","BASELINE_DRIFT"); return None,b""
        common={"mode":stat.S_IMODE(st.st_mode),"uid":st.st_uid,"gid":st.st_gid,
                "dev":st.st_dev,"ino":st.st_ino}
        if stat.S_ISREG(st.st_mode):
            fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=parent)
            try:
                first=os.fstat(fd); chunks=[]; h=hashlib.sha256(); total=0
                sig=lambda x:(x.st_dev,x.st_ino,x.st_mode,x.st_uid,x.st_gid,x.st_size,x.st_mtime_ns,x.st_ctime_ns)
                self._need(sig(first)==sig(st),"BASELINE_DRIFT")
                while True:
                    health=getattr(self,"_backup_health",None)
                    if health is not None:health()
                    block=os.read(fd,1024*1024)
                    if not block: break
                    if collect:chunks.append(block)
                    total+=len(block); h.update(block)
                last=os.fstat(fd)
            finally: os.close(fd)
            sig=lambda x:(x.st_dev,x.st_ino,x.st_mode,x.st_uid,x.st_gid,x.st_size,x.st_mtime_ns,x.st_ctime_ns)
            self._need(sig(first)==sig(last),"BASELINE_DRIFT")
            data=b"".join(chunks); actual={"type":"file",**common,"bytes":total,"sha256":h.hexdigest()}
        elif stat.S_ISDIR(st.st_mode): data=b""; actual={"type":"directory",**common}
        elif stat.S_ISLNK(st.st_mode):
            target=os.readlink(name,dir_fd=parent); data=b""; actual={"type":"symlink",**common,"target":target}
        else: self._need(False,"CATALOG_TYPE_UNSUPPORTED")
        for name,value in row.items():
            if name in actual: self._need(actual[name]==value,"BASELINE_DRIFT")
        fresh,fresh_name=self._open_parent(path)
        try:
            self._need((os.fstat(fresh).st_dev,os.fstat(fresh).st_ino)==
                       (os.fstat(parent).st_dev,os.fstat(parent).st_ino),"BASELINE_DRIFT")
            now=os.stat(fresh_name,dir_fd=fresh,follow_symlinks=False)
        finally:os.close(fresh)
        self._need((now.st_dev,now.st_ino,now.st_mode,now.st_uid,now.st_gid)==
                   (st.st_dev,st.st_ino,st.st_mode,st.st_uid,st.st_gid),"BASELINE_DRIFT")
        return actual,data

    def _backup(self, tx, intent, lease, baseline):
        lease.check(False)
        contract=_strict_json((self._txdir(tx["id"])/"contract.json").read_bytes())
        upper=contract.get("backupUpperBytes")
        self._need(type(upper) is int and not isinstance(upper,bool),"BACKUP_BOUND_REQUIRED")
        self._need(upper>0,"BACKUP_BOUND_REQUIRED")
        rs=os.stat(self.config["repo"]); vs=os.stat(self.config["vaultRoot"])
        self._need(rs.st_dev==vs.st_dev,"BACKUP_FILESYSTEM_MISMATCH")
        v=os.statvfs(self.config["repo"]); free=v.f_bavail*v.f_frsize
        self._need(free>_RESERVE+upper,"CAPACITY_INSUFFICIENT")
        catalog=self.contracts.guard._capture(baseline)["private_catalog"]
        def health():
            lease.check(False)
            permit=getattr(self,"_active_permit",None)
            deadline=getattr(permit,"expires_monotonic",None)
            if deadline is not None:self._need(time.monotonic()<deadline,"PERMIT_EXPIRED")
        need=self._need
        class Sink:
            def __init__(inner,raw):inner.raw=raw;inner.count=0;inner.name=raw.name
            def write(inner,data):
                health();need(inner.count+len(data)<=upper,"BACKUP_BOUND_EXCEEDED")
                _write_all(inner.raw.fileno(),data);inner.count+=len(data);return len(data)
            def flush(inner):inner.raw.flush()
            def tell(inner):return inner.count
        class Original:
            def __init__(inner,fd,row):
                inner.fd=os.dup(fd);inner.row=row;inner.left=row["bytes"];inner.hash=hashlib.sha256()
                os.lseek(inner.fd,0,os.SEEK_SET);inner.first=os.fstat(inner.fd)
            def read(inner,size):
                health();need(type(size) is int and size>=0,"BACKUP_READBACK_FAILED")
                data=os.read(inner.fd,min(size,inner.left));inner.left-=len(data);inner.hash.update(data);return data
            def finish(inner):
                last=os.fstat(inner.fd)
                sig=lambda st:(st.st_dev,st.st_ino,st.st_mode,st.st_uid,st.st_gid,st.st_size,st.st_mtime_ns,st.st_ctime_ns)
                need(inner.left==0 and not os.read(inner.fd,1) and
                     inner.hash.hexdigest()==inner.row["sha256"] and sig(last)==sig(inner.first),"BASELINE_DRIFT")
            def close(inner):os.close(inner.fd)
        class Expanded:
            def __init__(inner,stream):inner.stream=stream;inner.count=0
            def read(inner,size):
                health();need(type(size) is int and size>=0,"BACKUP_READBACK_FAILED")
                data=inner.stream.read(min(size,upper-inner.count+1));inner.count+=len(data)
                need(inner.count<=upper,"BACKUP_BOUND_EXCEEDED");return data
        self._need(not hasattr(self,"_backup_health"),"BACKUP_REENTRANT")
        self._backup_health=health
        try:
            self._custody(tx,catalog)
            path=self._txdir(tx["id"])/"backup.tar.gz"; manifest=[]; wanted={}; expanded_size=0
            with open(path,"xb",buffering=0) as raw:
                os.fchmod(raw.fileno(),0o600)
                with gzip.GzipFile(fileobj=Sink(raw),mode="wb",mtime=0) as gz, tarfile.open(fileobj=gz,mode="w|") as tar:
                    def add(info,source=None):
                        nonlocal expanded_size
                        size=len(info.tobuf(tar.format,tar.encoding,tar.errors))+((info.size+511)//512)*512
                        expanded_size+=size
                        final=((expanded_size+1024+tarfile.RECORDSIZE-1)//tarfile.RECORDSIZE)*tarfile.RECORDSIZE
                        need(final<=upper,"BACKUP_BOUND_EXCEEDED");tar.addfile(info,source)
                    for number,key in enumerate(sorted(catalog)):
                        health();row=catalog[key];actual,_=self._read_catalog_entry(self._catalog_path(key),row,collect=False)
                        manifest.append({"key":key,"row":row})
                        if actual is None:continue
                        info=tarfile.TarInfo(f"objects/{number}");info.mode=actual["mode"];info.uid=actual["uid"];info.gid=actual["gid"];info.mtime=0
                        wanted[info.name]=row
                        if actual["type"]=="file":
                            info.size=actual["bytes"];source=Original(self._original_fds[(tx["id"],key)],actual)
                            try:add(info,source);source.finish()
                            finally:source.close()
                        elif actual["type"]=="directory":info.type=tarfile.DIRTYPE;add(info)
                        else:info.type=tarfile.SYMTYPE;info.linkname=actual["target"];add(info)
                    payload=_canon({"schema":"friday-native-backup/v1","baseline":tx["baselineSubject"],"entries":manifest})
                    info=tarfile.TarInfo("MANIFEST.json");info.size=len(payload);info.mode=0o600;info.mtime=0
                    add(info,io.BytesIO(payload));wanted[info.name]={"type":"file","bytes":len(payload),"sha256":_sha(payload),"mode":0o600,"uid":0,"gid":0}
                raw.flush();os.fsync(raw.fileno())
            _fsync_dir(path.parent);need(path.stat().st_size<=upper,"BACKUP_BOUND_EXCEEDED")
            seen=set()
            try:
                with gzip.open(path,"rb") as gz:
                    expanded=Expanded(gz)
                    with tarfile.open(fileobj=expanded,mode="r|") as tar:
                        for member in tar:
                            need(member.name not in seen and member.name in wanted,"BACKUP_READBACK_FAILED")
                            row=wanted[member.name];seen.add(member.name)
                            need(member.mode==row["mode"] and member.uid==row["uid"] and member.gid==row["gid"],"BACKUP_READBACK_FAILED")
                            if row["type"]=="file":
                                need(member.isfile() and member.size==row["bytes"],"BACKUP_READBACK_FAILED")
                                digest=hashlib.sha256();size=0;source=tar.extractfile(member)
                                for block in iter(lambda:source.read(1024*1024),b""):
                                    size+=len(block);need(size<=row["bytes"],"BACKUP_BOUND_EXCEEDED");digest.update(block)
                                need(size==row["bytes"] and digest.hexdigest()==row["sha256"],"BACKUP_READBACK_FAILED")
                            elif row["type"]=="directory":need(member.isdir(),"BACKUP_READBACK_FAILED")
                            else:need(member.issym() and member.linkname==row["target"],"BACKUP_READBACK_FAILED")
                    while expanded.read(65536):pass
            except self.Refused:raise
            except Exception as exc:raise self.Refused("BACKUP_READBACK_FAILED") from exc
            need(seen==set(wanted),"BACKUP_READBACK_FAILED")
            digest=hashlib.sha256()
            with open(path,"rb",buffering=0) as stream:
                for block in iter(lambda:stream.read(1024*1024),b""):health();digest.update(block)
            return {"pathSha256":_sha(str(path).encode()),"sha256":digest.hexdigest(),
                    "contentSha256":_sha(payload),"bytes":path.stat().st_size,"entries":len(manifest),"readback":True}
        finally:del self._backup_health

    def predict(self, expected, phase, intent, outcome):
        self._need(outcome["transaction"]==intent["transaction"] and
                   outcome["sequence"]==intent["sequence"] and outcome["intentSha256"]==intent["intentSha256"] and
                   outcome["beforeSubject"]==phase["expectedCaptureSubject"],"OUTCOME_BINDING_INVALID")
        out=_copy(expected); doc=self.contracts.guard._capture(out)
        marker_key="repo:"+str(Path(self.config["markerPath"]).relative_to(self.config["repo"]))
        lease_scope=lambda kind:{(f,marker_key if p=="__MARKER__" else p) for f,p in self._lease_scopes(kind)}
        expected_scope={
            "guard-acquire":lease_scope("guard-acquire"),"prepare-backup":set(),"marker-publish":lease_scope("marker-publish"),
            "marker-release":lease_scope("marker-release"),"guard-close":lease_scope("guard-close"),"commit-seal":set(),
            "config":None,"pins":None,
            "ff":{("snapshot","repo/head"),("snapshot","source")},
            "reload":{("snapshot","pins/loaded")},"timer":{("snapshot","timers")},
            "verify":set(),"unit":None,"restore-step":None}
        scope=expected_scope.get(intent["kind"])
        self._need(scope is not None or intent["kind"] in ("unit","restore-step","config","pins"),"OUTCOME_EFFECT_SCOPE")
        if intent["kind"]=="unit":
            key="unit:"+str(Path(self.config["unitInstallDir"])/intent["action"]["name"])
            scope={("snapshot","units"),*(("private_catalog",x)
                   for x in self._catalog_presentations(doc,key))}
        elif intent["kind"]=="restore-step":
            original=self._restore_original(intent["transaction"],intent["action"])
            scope={(p["field"],p["path"]) for p in original["effects"]}
        elif intent["kind"] in ("config","pins"):
            primary=intent["kind"]
            main=("snapshot","config" if primary=="config" else "pins/disk")
            scope={main,*(("private_catalog",x) for x in self._catalog_presentations(doc,primary))}
        self._need(len(outcome["effects"])==len(scope) and
                   {(p.get("field"),p.get("path")) for p in outcome["effects"]}==scope,
                   "OUTCOME_EFFECT_SCOPE")
        authority=intent.get("authority")
        desired_keys={"pid","producerPath","markerPath","sourceSubject"}
        if intent["kind"]=="marker-publish": desired_keys.add("markerGit")
        if intent["kind"]=="restore-step":
            desired_keys.update(("originalSequence","originalIntentSha256"))
        self._need(type(authority) is dict and set(authority)=={"effects","leaseModeBefore","leaseModeAfter","desired"} and
                   type(authority["desired"]) is dict and set(authority["desired"])==desired_keys,
                   "SEALED_INTENT_INVALID")
        desired=authority["desired"]
        self._need(type(desired["pid"]) is int and desired["pid"] > 0 and
                   desired["producerPath"]==self.config["producer"]["path"] and
                   desired["markerPath"]==self.config["markerPath"] and type(desired["sourceSubject"]) is str,
                   "SEALED_INTENT_INVALID")
        sealed={(p["field"],p["path"]):p["before"] for p in authority["effects"]}
        self._need(set(sealed)==scope,"SEALED_INTENT_INVALID")
        allowed={"lease","snapshot","private_catalog","private_observations"}
        for patch in outcome["effects"]:
            self._need(type(patch) is dict and set(patch)=={"field","path","before","after"} and
                       patch["field"] in allowed,"OUTCOME_EFFECT_SCOPE")
            self._need(sealed[(patch["field"],patch["path"])]==patch["before"],
                       "OUTCOME_BEFORE_MISMATCH")
            if patch["field"]=="lease": target=doc["snapshot"]; keys=["lease"]
            elif patch["field"]=="private_catalog": target=doc; keys=["private_catalog",patch["path"]]
            elif patch["field"]=="private_observations": target=doc; keys=["private_observations",patch["path"]]
            else: target=doc; keys=[patch["field"]]+([x for x in patch["path"].split('/') if x] if patch["path"] else [])
            for key in keys[:-1]: target=target[key]
            current=target.get(keys[-1],{"type":"ABSENT"}) if patch["field"]=="private_catalog" else target.get(keys[-1])
            self._need(current==patch["before"],"OUTCOME_BEFORE_MISMATCH")
            if patch["field"]=="private_catalog" and patch["after"]=={"type":"ABSENT"}:
                target.pop(keys[-1],None)
            else: target[keys[-1]]=_copy(patch["after"])
        proof=outcome.get("proof")
        self._need(type(proof) is dict,"OUTCOME_PROOF_INVALID")
        if intent["kind"]=="guard-acquire":
            lease_after=outcome["effects"][0].get("after")
            self._need(type(lease_after) is dict and lease_after.get("state")=="guard" and
                       lease_after.get("pid")==desired["pid"] and
                       lease_after.get("sourceSubject")==desired["sourceSubject"] and
                       proof.get("producer")==lease_after.get("producer") and type(proof.get("kernelLock")) is dict,
                       "OUTCOME_PROOF_INVALID")
        elif intent["kind"]=="marker-publish":
            lease_after=outcome["effects"][0].get("after")
            self._need(type(lease_after) is dict and lease_after.get("state")=="marker" and
                       lease_after.get("pid")==desired["pid"] and
                       lease_after.get("sourceSubject")==desired["sourceSubject"] and
                       proof.get("marker")==lease_after.get("marker") and type(proof.get("process")) is dict and
                       desired.get("markerGit")==proof.get("markerGit")=="untracked",
                       "OUTCOME_PROOF_INVALID")
        elif intent["kind"]=="marker-release":
            self._need(type(proof.get("removed")) is dict and type(proof.get("process")) is dict,"OUTCOME_PROOF_INVALID")
        elif intent["kind"]=="guard-close":
            self._need(proof.get("closed") is True and type(proof.get("kernelLock")) is dict,
                       "OUTCOME_PROOF_INVALID")
        elif intent["kind"]=="restore-step":
            original=self._restore_original(intent["transaction"],intent["action"])
            inverse={(p["field"],p["path"]):(p["after"],p["before"])
                     for p in original["effects"]}
            self._need(all(inverse[(p["field"],p["path"])]==(p["before"],p["after"])
                           for p in outcome["effects"]) and
                       proof.get("originalSequence")==original["sequence"] and
                       proof.get("originalIntentSha256")==original["intentSha256"] and
                       proof.get("fileCAS") is True,"RESTORE_PROOF_INVALID")
        receipt=doc["receipt"]
        if "entries" in receipt: receipt["entries"]=len(doc["private_catalog"])
        if "contractGaps" in receipt: receipt["contractGaps"]=_copy(doc["contract_gaps"])
        if "snapshotSha256" in receipt: receipt["snapshotSha256"]=self.contracts.guard._digest(doc["snapshot"])
        if "catalogSha256" in receipt:
            receipt["catalogSha256"]=self.contracts.guard._digest(
                {"catalog":doc["private_catalog"],**doc["private_observations"]})
        # Canonical Capture classes are reused, never manufactured.
        for name in ("snapshot","private_catalog","private_observations","contract_gaps","receipt"):
            setattr(out,name,doc[name])
        newphase=self._phase(out,phase,doc["snapshot"].get("lease"),intent["sequence"])
        return out,newphase

    def step(self, tx, expected, phase, action, permits, lease, boundary):
        kind=action if isinstance(action,str) else action.get("kind")
        if kind=="marker-publish":
            self._need((self._txdir(tx["id"])/"backup-proof.json").is_file(),"BACKUP_NOT_VERIFIED")
        intent=self.intent(tx,expected,phase,action); kind=intent["kind"]
        if kind=="marker-publish":
            # Read-only classification precedes the fresh authority barrier;
            # it must not consume permit lifetime between that check and write.
            self._need(self._marker_git_preflight(expected)==intent["authority"]["desired"]["markerGit"],
                       "MARKER_GIT_CLASS_DRIFT")
        before_mode={"guard-acquire":"none","marker-publish":"guard","marker-release":"marker","guard-close":"guard"}.get(
            kind,"guard" if kind in ("prepare-backup","restore-step") else "marker")
        permit=(permits.get("recovery") if isinstance(permits,dict) and "recovery" in permits
                else permits.get("apply") if isinstance(permits,dict) else permits)
        boundary.check(expected,phase,permit,lease,"before:"+kind,lease_mode=before_mode)
        self._active_permit=permit
        try:outcome=self.mutate(tx,intent,lease,boundary,expected)
        finally:self._active_permit=None
        projected,newphase=self.predict(expected,phase,intent,outcome)
        after_mode={"guard-acquire":"guard","marker-publish":"marker","marker-release":"guard","guard-close":"released"}.get(kind,before_mode)
        try: boundary.check(projected,newphase,permit,lease,"after:"+kind,lease_mode=after_mode)
        except BaseException:
            self._append(tx,"HELD_REQUIRES_OWNER",before=intent["beforeSubject"],intent=intent,after=outcome)
            return {"expected":projected,"phase":newphase,"outcomes":[outcome],"status":"HELD_REQUIRES_OWNER"}
        state=("COMMITTED" if kind=="guard-close" else
               "COMMITTING" if kind=="commit-seal" else "MUTATING")
        self._append(tx,state,before=intent["beforeSubject"],intent=intent,after=outcome)
        contract_path=self._txdir(tx["id"])/"contract.json"
        contract=_strict_json(contract_path.read_bytes()); contract["expected"]=self.contracts.guard._capture(projected); contract["phase"]=newphase
        tmp=contract_path.with_suffix(".tmp"); fd=os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_CLOEXEC,0o600)
        try: _write_all(fd,_canon(contract)); os.fsync(fd)
        finally: os.close(fd)
        os.replace(tmp,contract_path); _fsync_dir(contract_path.parent)
        return {"expected":projected,"phase":newphase,"outcomes":[outcome],"status":"DONE"}

    def actions(self, plan):
        self._need(plan is not None,"PLAN_REQUIRED")
        before=getattr(plan,"before",None); target=getattr(plan,"target",None)
        self._need(type(before) is dict and type(before.get("timers")) is dict,
                   "PLAN_BEFORE_INVALID")
        op=self.contracts.operator; result=[]
        for lane in op.OLD_LANES:
            row=before["timers"].get(lane)
            self._need(type(row) is dict and type(row.get("enabled")) is bool and
                       type(row.get("active")) is bool,"PLAN_TIMER_INVALID")
            if row["active"]:
                result.append({"kind":"timer","lane":lane,
                               "enabled":row["enabled"],"active":False})
        result += [{"kind":"ff","target":target},{"kind":"config"},{"kind":"pins"}]
        result += [{"kind":"unit","name":name} for name in op.INSTALL_UNITS]
        result.append({"kind":"reload"})
        result += [{"kind":"verify","lane":lane} for lane in op.LANES]
        result += [{"kind":"timer","lane":lane,"enabled":before["timers"][lane]["enabled"],
                    "active":before["timers"][lane]["active"]} for lane in op.OLD_LANES]
        result.append({"kind":"timer","lane":op.DEADLINE,
                       "enabled":getattr(plan,"deadline_enabled"),
                       "active":getattr(plan,"deadline_active")})
        return tuple(_copy(result))

    def recover(self, tx, recovery_permit, lease, *, boundary):
        rows=self._records(tx["id"])
        ambiguous=any(r["state"]=="INTENT" and not any((x.get("after") or {}).get("intentSha256")==r["intent"]["intentSha256"] for x in rows) for r in rows)
        # No ambiguous intent is promoted to an outcome.  The durable WAL state is
        # the specific blocker inspected by root; StepResult retains its exact API.
        if ambiguous:
            self._append(tx,"HELD_REQUIRES_OWNER",before="AMBIGUOUS_INTENT")
            return {"expected":None,"phase":None,"outcomes":[],"status":"HELD_REQUIRES_OWNER"}
        return self.restore_owned(tx["id"],recovery_permit,lease,boundary=boundary)

    def restore_owned(self, ref, permit, lease, *, boundary):
        history=self._verified_history(ref)
        actions=self.undo_actions(ref)       # static blockers before any lease/mutation
        self._restore_histories[ref]=history
        expected,phase=history["expected"],history["phase"]
        tx={"id":ref,"planDigest":history["planDigest"],"baselineSubject":history["baselineSubject"]}
        outcomes=[]
        for action in ("guard-acquire",*actions,"guard-close"):
            result=self.step(tx,expected,phase,action,{"recovery":permit},lease,boundary)
            outcomes.extend(result["outcomes"])
            expected,phase=result["expected"],result["phase"]
            if result["status"]!="DONE": return {"expected":expected,"phase":phase,
                "outcomes":outcomes,"status":"HELD_REQUIRES_OWNER"}
        self._append(tx,"RESTORED",before=history["baselineSubject"])
        return {"expected":expected,"phase":phase,"outcomes":outcomes,"status":"DONE"}

    def _restore_original(self, ref, action):
        self._need(type(action) is dict and set(action)=={"kind","originalSequence","originalIntentSha256"}
                   and action["kind"]=="restore-step" and type(action["originalSequence"]) is int
                   and _SHA64.fullmatch(action["originalIntentSha256"] or ""),"RESTORE_ACTION_INVALID")
        history=self._restore_histories.get(ref)
        if history is None:
            history=self._verified_history(ref); self._restore_histories[ref]=history
        found=[x for x in history["outcomes"] if x["sequence"]==action["originalSequence"] and
               x["intentSha256"]==action["originalIntentSha256"]]
        self._need(len(found)==1,"RESTORE_ACTION_INVALID")
        return found[0]

    def _custody_rows(self,ref):
        try:
            doc=_strict_json((self._txdir(ref)/"originals/manifest.json").read_bytes())
            self._need(doc.get("schema")=="friday-native-custody/v1" and
                       type(doc.get("entries")) is list,"ORIGINAL_CUSTODY_INVALID")
            return {x["key"]:x for x in doc["entries"]}
        except self.Refused: raise
        except Exception as exc: raise self.Refused("ORIGINAL_CUSTODY_INVALID") from exc

    def _restore_catalog_object(self,ref,key,after,before,sequence):
        path=self._catalog_path(key)
        actual=self._path_row(path) if os.path.lexists(path) else {"type":"ABSENT"}
        self._need(actual==after,"FILE_AFTER_IMAGE_CAS")
        if before.get("type")=="ABSENT":
            if after.get("type")=="directory":
                try: path.rmdir()
                except OSError as exc: raise self.Refused("OWNED_DIRECTORY_NOT_EMPTY") from exc
            else: os.unlink(path)
            _fsync_dir(path.parent)
            return {"type":"ABSENT"}
        custody=self._custody_rows(ref).get(key)
        self._need(type(custody) is dict and custody.get("row")==before and
                   before["type"] in ("file","symlink"),"ORIGINAL_CUSTODY_INVALID")
        vault=self._txdir(ref)/"originals"/custody["vault"]
        self._need(self._path_row(vault)==before,"ORIGINAL_VAULT_CAS")
        flags=(os.O_PATH if before["type"]=="symlink" else os.O_RDONLY)|os.O_NOFOLLOW|os.O_CLOEXEC
        held=os.open(vault,flags)
        temporary=self._txdir(ref)/"originals"/(".restore-"+str(sequence))
        try:
            self._need(os.fstat(held).st_ino==before["ino"] and os.fstat(held).st_dev==before["dev"],
                       "ORIGINAL_VAULT_CAS")
            os.link(vault,temporary,follow_symlinks=False); _fsync_dir(temporary.parent)
            self._need((self._path_row(path) if os.path.lexists(path) else {"type":"ABSENT"})==after,
                       "FILE_AFTER_IMAGE_CAS")
            os.replace(temporary,path); _fsync_dir(path.parent)
        finally:
            os.close(held)
            try: os.unlink(temporary)
            except FileNotFoundError: pass
        restored=self._path_row(path)
        self._need(restored==before,"ORIGINAL_INODE_RESTORE_INVALID")
        return restored

    def _restore_step(self,tx,intent,expected):
        original=self._restore_original(tx["id"],intent["action"])
        inverse=[self._effect(p["field"],p["path"],p["after"],p["before"])
                 for p in reversed(original["effects"])]
        restored_paths={}
        for patch in inverse:
            if patch["field"]=="private_catalog":
                physical=str(self._catalog_path(patch["path"]))
                if physical in restored_paths:
                    self._need(restored_paths[physical]==patch["after"] and
                               self._path_row(Path(physical))==patch["after"],
                               "DUPLICATE_PRESENTATION_INVALID")
                else:
                    restored_paths[physical]=self._restore_catalog_object(
                        tx["id"],patch["path"],patch["before"],patch["after"],intent["sequence"])
        return inverse,{"fileCAS":True,"originalSequence":original["sequence"],
                        "originalIntentSha256":original["intentSha256"]}

    def _backup_objects(self,ref):
        result={}; manifest=None; numbered={}
        try:
            with tarfile.open(self._txdir(ref)/"backup.tar.gz","r:gz") as tar:
                manifest=json.load(tar.extractfile("MANIFEST.json"))
                for number,item in enumerate(manifest["entries"]):
                    member=tar.getmember(f"objects/{number}") if item["row"].get("type")!="ABSENT" else None
                    numbered[item["key"]]=(member,tar.extractfile(member).read() if member and member.isfile() else None)
        except Exception as exc: raise self.Refused("BACKUP_READBACK_FAILED") from exc
        return numbered

    def restore_lease(self, ref, owner_uid, owner_gid, source_subject):
        self._need(not os.path.lexists(self.config["markerPath"]),"STALE_MARKER_REQUIRES_OWNER")
        lease=_Lease(self,ref,"restore:"+ref,owner_uid,owner_gid,source_subject)
        self._leases[ref]=lease
        return lease

    def _verified_history(self, ref):
        """Authenticate and replay immutable history, ignoring mutable checkpoints."""
        rows=self._records(ref); d=self._txdir(ref)
        try:
            contract=_strict_json((d/"contract.json").read_bytes())
            envelope=(d/"apply-envelope.bin").read_bytes()
        except Exception as exc:
            raise self.Refused("TRANSACTION_CONTRACT_INVALID") from exc
        exact={"schema","transaction","releaseId","planDigest","baselineSubject",
               "applyEnvelopeSha256","plan","backupUpperBytes","expected","originalExpected",
               "phase","originalPhase"}
        self._need(set(contract)==exact and contract["schema"]=="friday-native-transaction/v1" and
                   rows and rows[0]["state"]=="NEW" and rows[0].get("intent") is None and
                   rows[0].get("after") is None and
                   contract["transaction"]==ref and contract["releaseId"]==rows[0]["release"] and
                   contract["planDigest"]==rows[0]["plan"] and
                   contract["baselineSubject"]==rows[0]["baseline"] and
                   contract["applyEnvelopeSha256"]==_sha(envelope),"TRANSACTION_CONTRACT_INVALID")
        try: envelope_doc=_strict_json(envelope)
        except Exception as exc: raise self.Refused("APPLY_ENVELOPE_INVALID") from exc
        self._need(type(envelope_doc) is dict and set(envelope_doc)=={"release","plan"} and
                   envelope_doc["release"]==contract["releaseId"] and
                   envelope_doc["plan"]==contract["plan"] and
                   self.contracts.guard._digest(contract["plan"])==contract["planDigest"] and
                   contract["backupUpperBytes"]==contract["plan"].get("backup_upper_bytes"),
                   "APPLY_ENVELOPE_INVALID")
        baseline=self.contracts.Capture(**_copy(contract["originalExpected"]))
        if not self.release:
            self.release={"id":contract["releaseId"]}
        self._need(self.contracts.guard._digest(self.contracts.guard._capture(baseline))==
                   contract["baselineSubject"],"TRANSACTION_BASELINE_INVALID")
        derived=self._phase_from_capture(baseline,0)
        self._need(contract["originalPhase"]==derived,"TRANSACTION_ORIGINAL_PHASE_INVALID")
        phase=_copy(derived); expected=baseline; outcomes=[]
        intents={}
        for row in rows:
            intent=row.get("intent"); outcome=row.get("after")
            if row["state"]=="INTENT":
                self._need(type(intent) is dict and intent.get("transaction")==ref and
                           intent.get("sequence")==phase["sequence"]+1 and
                           intent.get("beforeSubject")==phase["expectedCaptureSubject"] and
                           _sha({k:v for k,v in intent.items() if k!="intentSha256"})==intent.get("intentSha256") and
                           intent["sequence"] not in intents,"WAL_INTENT_INVALID")
                intents[intent["sequence"]]=intent
            if type(outcome) is dict and outcome.get("schema")=="friday-native-outcome/v1":
                seq=outcome.get("sequence")
                self._need(seq in intents and not any(x["sequence"]==seq for x in outcomes) and
                           seq==phase["sequence"]+1 and
                           outcome.get("intentSha256")==intents[seq]["intentSha256"],
                           "WAL_OUTCOME_INVALID")
                expected,phase=self.predict(expected,phase,intents[seq],outcome)
                outcomes.append(_copy(outcome))
        self._need(not set(intents)-{x["sequence"] for x in outcomes},"WAL_AMBIGUOUS_INTENT")
        # Mutable fields are merely checkpoints and must agree if present.
        self._need(self.contracts.guard._capture(expected)==contract["expected"] and
                   phase==contract["phase"],"TRANSACTION_CHECKPOINT_INVALID")
        return {"transaction":ref,"releaseId":contract["releaseId"],"planDigest":contract["planDigest"],
                "baselineSubject":contract["baselineSubject"],"applyEnvelopeBytes":envelope,
                "baseline":baseline,"expected":expected,"phase":phase,"outcomes":tuple(outcomes),
                "state":rows[-1]["state"]}

    def undo_actions(self, ref):
        history=self._restore_histories.get(ref) or self._verified_history(ref)
        self._restore_histories[ref]=history
        self._need(history["state"]=="COMMITTED","RESTORE_NOT_COMMITTED")
        unsupported={"ff","reload","timer"}
        blockers=sorted({x["kind"] for x in history["outcomes"] if x["kind"] in unsupported})
        self._need(not blockers,"RESTORE_UNSUPPORTED_"+"_".join(x.upper() for x in blockers))
        reversible={"config","pins","unit"}
        return tuple({"kind":"restore-step","originalSequence":x["sequence"],
                      "originalIntentSha256":x["intentSha256"]}
                     for x in reversed(history["outcomes"]) if x["kind"] in reversible)

    @classmethod
    def load_transaction(cls, config, contracts, ref):
        obj=object.__new__(cls); obj.config=_copy(config); obj.contracts=contracts
        obj.Refused=contracts.Refused; obj.release={}; obj._original_fds={}
        history=obj._verified_history(ref)
        return {k:v for k,v in history.items() if k not in ("baseline","outcomes")}
