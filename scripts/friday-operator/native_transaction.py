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
import sys
import struct
import signal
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
_FF_CHILD_SCHEMA = "friday-native-ff-child/v1"
_FF_CHILD_MAX = 16 * 1024 * 1024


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


def _index_structure(raw):
    """Validate the complete index envelope, not merely its stage-0 view."""
    if len(raw) < 32 or raw[:4] != b"DIRC" or hashlib.sha1(raw[:-20]).digest() != raw[-20:]:
        raise ValueError("index checksum")
    version, count = struct.unpack(">II", raw[4:12])
    if version not in (2, 3):
        raise ValueError("index version")
    pos = 12; entries = []
    for _ in range(count):
        start = pos
        if pos + 62 > len(raw) - 20: raise ValueError("index entry")
        fields = struct.unpack(">10I20sH", raw[pos:pos + 62]); flags = fields[-1]; pos += 62
        # assume-valid, extended flags, and non-stage-zero entries are outside
        # this primitive's closed transition policy.
        if flags & 0x8000 or flags & 0x4000 or flags & 0x3000: raise ValueError("index flags")
        end = raw.find(b"\0", pos, len(raw) - 20)
        if end < 0: raise ValueError("index path")
        name = raw[pos:end]
        if not name or b"\0" in name: raise ValueError("index path")
        try: path = name.decode("utf-8", "strict")
        except UnicodeError as exc: raise ValueError("index path") from exc
        if (flags & 0xfff) != min(len(name), 0xfff): raise ValueError("index length")
        pos = start + ((end + 1 - start + 7) & ~7)
        if pos > len(raw) - 20: raise ValueError("index padding")
        entries.append({"path": path, "mode": "%06o" % fields[6],
                        "blob": fields[10].hex(), "flags": flags})
    extensions = []
    while pos < len(raw) - 20:
        if pos + 8 > len(raw) - 20: raise ValueError("index extension")
        sig = raw[pos:pos + 4]; size = struct.unpack(">I", raw[pos + 4:pos + 8])[0]; pos += 8
        if pos + size > len(raw) - 20 or sig not in (b"TREE",):
            raise ValueError("index extension")
        extensions.append({"signature": sig.decode("ascii"), "sha256": _sha(raw[pos:pos + size]), "bytes": size})
        pos += size
    if pos != len(raw) - 20: raise ValueError("index trailer")
    return {"version": version, "entries": entries, "extensions": extensions,
            "checksum": raw[-20:].hex(), "sha256": _sha(raw), "bytes": len(raw)}


def _ff_source_bytes():
    bundle = globals().get("_VERIFIED_BUNDLE")
    if bundle is not None:
        raw = bundle.get("native_transaction.py")
        if isinstance(raw, bytes): return raw
        raise RuntimeError("FF_CHILD_SOURCE_UNAVAILABLE")
    # Source-tree execution is allowed only when it is already non-root.  Root
    # production must be descended from native_entry's immutable bundle.
    if os.geteuid() == 0: raise RuntimeError("FF_CHILD_SOURCE_UNAVAILABLE")
    return Path(__file__).read_bytes()


def _ff_child_row(path):
    st = os.lstat(path); common = {"mode": stat.S_IMODE(st.st_mode), "uid": st.st_uid,
        "gid": st.st_gid, "dev": st.st_dev, "ino": st.st_ino}
    if stat.S_ISREG(st.st_mode):
        raw = Path(path).read_bytes(); return {"type":"file", **common, "bytes":len(raw), "sha256":_sha(raw)}
    if stat.S_ISDIR(st.st_mode): return {"type":"directory", **common}
    if stat.S_ISLNK(st.st_mode): return {"type":"symlink", **common, "target":os.readlink(path)}
    raise ValueError("artifact type")


def _ff_git_paths(repo):
    """Resolve only the fixed, preflighted metadata paths affected by FF."""
    gitdir=Path(repo)/".git"
    if not gitdir.is_dir() or gitdir.is_symlink() or (gitdir/"commondir").exists():
        raise ValueError("layout")
    raw=(gitdir/"HEAD").read_bytes()
    if len(raw)>4096 or not raw.endswith(b"\n"): raise ValueError("head")
    paths={"git:HEAD":gitdir/"HEAD","git:index":gitdir/"index",
           "git:logs-HEAD":gitdir/"logs/HEAD","git:ORIG_HEAD":gitdir/"ORIG_HEAD",
           "git:packed-refs":gitdir/"packed-refs"}
    if raw.startswith(b"ref: "):
        ref=raw[5:-1].decode("ascii")
        if not re.fullmatch(r"refs/heads/[A-Za-z0-9][A-Za-z0-9._/-]*",ref) or ".." in ref or "//" in ref or ref.endswith(("/",".lock")):
            raise ValueError("head")
        paths.update({"git:branch-ref":gitdir/ref,"git:logs-branch":gitdir/"logs"/ref})
    elif _SHA40.fullmatch(raw[:-1].decode("ascii","ignore")):
        pass
    else: raise ValueError("head")
    return paths


def _ff_sealed_child(payload, source_sha):
    owner=payload["owner"]
    if (os.getuid()==0 or os.geteuid()==0 or os.getuid()!=owner["uid"] or
            os.getgid()!=owner["gid"] or os.getgroups()): raise ValueError("privilege")
    os.umask(payload["umask"])
    env={"HOME":payload["home"],"PATH":"/usr/bin:/bin","LANG":"C","LC_ALL":"C",
         "GIT_CONFIG_NOSYSTEM":"1","GIT_CONFIG_GLOBAL":"/dev/null","GIT_TERMINAL_PROMPT":"0",
         "GIT_OPTIONAL_LOCKS":"0","GIT_ATTR_NOSYSTEM":"1"}
    argv=["/usr/bin/git","-c","core.hooksPath=/dev/null","-c","core.fsmonitor=false",
          "-c","credential.helper=","-c","diff.external=","-c","gc.auto=0","-c","maintenance.auto=false","merge","--ff-only","--no-edit",payload["target"]]
    # The parent supplies names only as a redundant binding.  The child derives
    # all Git metadata paths from the approved repository, never from a caller.
    derived=_ff_git_paths(payload["repo"])
    for key,path in derived.items():
        if key in payload["paths"] and payload["paths"][key]!=str(path):
            raise ValueError("path")
    # Durable custody is a hardlink.  Break that link inside the controlled
    # child before Git can append a reflog or rewrite an index in place; the
    # original inode then remains immutable in the vault for undo.
    for path in derived.values():
        if not os.path.exists(path) or not stat.S_ISREG(os.lstat(path).st_mode): continue
        st=os.lstat(path)
        temporary=path.with_name(".ff-cow-"+str(os.getpid())+"-"+os.urandom(8).hex())
        fd=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_CLOEXEC,stat.S_IMODE(st.st_mode))
        try:
            _write_all(fd,Path(path).read_bytes());os.fchmod(fd,stat.S_IMODE(st.st_mode));os.fsync(fd)
        finally:os.close(fd)
        os.replace(temporary,path);_fsync_dir(path.parent)
    cp=subprocess.run(argv,cwd=payload["repo"],env=env,stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=payload["timeout"],close_fds=True)
    if cp.returncode: raise ValueError("merge")
    def git(*args):
        p=subprocess.run(["/usr/bin/git",*args],cwd=payload["repo"],env=env,stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=30,close_fds=True)
        if p.returncode: raise ValueError("query")
        return p.stdout
    rows={}
    for key,path in payload["paths"].items():
        rows[key]={"type":"ABSENT"} if not os.path.lexists(path) else _ff_child_row(path)
        if key=="git:index": rows[key]["pathSha256"]=_sha(path.encode())
    index_path=payload["paths"]["git:index"]; index_raw=Path(index_path).read_bytes()
    structure=_index_structure(index_raw)
    ticks=int(Path("/proc/self/stat").read_text().rsplit(")",1)[1].split()[19])
    return {"schema":_FF_CHILD_SCHEMA,"pid":os.getpid(),"startTicks":ticks,"sourceSha256":source_sha,
        "target":payload["target"],"head":git("rev-parse","HEAD").decode().strip(),
        "tree":git("rev-parse","HEAD^{tree}").decode().strip(),"indexStage":git("ls-files","-z","--stage").hex(),
        "rawIndexHex":index_raw.hex(),"rawIndexStructure":structure,"catalogAfter":rows,
        "argv":argv,"stdoutSha256":_sha(cp.stdout),"stderrSha256":_sha(cp.stderr),"exit":0}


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
        self._verified_ff_children = {}
        self._ff_witnesses = {}
        self._native_witnesses = {}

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
        elif kind=="timer":
            timer_spec=self._timer_spec(expected,action)
            pairs=tuple(self._timer_scope(expected,action,timer_spec))
        elif kind=="ff":
            ff_projection=self._ff_preflight(expected,action["target"])
            pairs=tuple(tuple(x) for x in ff_projection["scope"])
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
        if kind=="ff":authority["desired"]["ffProjection"]=ff_projection
        if kind=="timer":authority["desired"]["timerSpec"]=timer_spec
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
                                                 self.release["targetConfigRef"],"config",tx=tx)
        elif kind=="pins":
            snap=self.contracts.guard._capture(baseline)["snapshot"]
            path=Path(self.config["pinFile"]); raw=path.read_bytes()
            desired=self.contracts.operator.replace_pins(raw,snap["pins"]["disk"],
                {"manifest":self.release["source"]["manifestRef"]["sha256"],
                 "config":self.release["targetConfigRef"]["sha256"]})
            effects,proof=self._write_bytes_effect(baseline,"pins",path,desired,"pins",tx=tx)
        elif kind=="unit":
            name=intent["action"]["name"]
            effects,proof=self._write_ref_effect(baseline,"unit",Path(self.config["unitInstallDir"])/name,
                                                 self.release["unitRefs"][name],"unit:"+str(Path(self.config["unitInstallDir"])/name),tx=tx)
        elif kind=="ff":
            effects,proof=self._ff(baseline,intent["action"]["target"],intent["authority"]["desired"].get("ffProjection"))
            self._seal_ff_witness(tx,intent,proof["child"])
        elif kind=="verify":
            proof=self._child(("node","podcast/tools/run-temporary-vm-lane.mjs","--mode","production-vm",
                               "--verify-only",intent["action"]["lane"]),timeout=120)
        elif kind=="reload":
            proof=self._child(("systemctl","--user","daemon-reload"),timeout=30)
            snap=self.contracts.guard._capture(baseline)["snapshot"]
            loaded={lane:_copy(snap["pins"]["disk"]) for lane in self.contracts.operator.LANES}
            effects=[self._effect("snapshot","pins/loaded",snap["pins"]["loaded"],loaded)]
        elif kind=="timer":
            effects,proof=self._timer(baseline,intent["action"],intent["authority"]["desired"]["timerSpec"])
            self._seal_native_witness(tx,intent,proof)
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

    def _row_at(self,parent,name):
        try:st=os.stat(name,dir_fd=parent,follow_symlinks=False)
        except FileNotFoundError:return {"type":"ABSENT"}
        common={"mode":stat.S_IMODE(st.st_mode),"uid":st.st_uid,"gid":st.st_gid,
                "dev":st.st_dev,"ino":st.st_ino}
        identity=lambda value:(value.st_dev,value.st_ino,value.st_mode,value.st_uid,value.st_gid,
                                value.st_size,value.st_mtime_ns,value.st_ctime_ns)
        if stat.S_ISREG(st.st_mode):
            fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=parent)
            try:
                self._need(identity(os.fstat(fd))==identity(st),"FILE_READ_RACE")
                h=hashlib.sha256();total=0
                while True:
                    data=os.read(fd,1024*1024)
                    if not data:break
                    total+=len(data);h.update(data)
                self._need(identity(os.fstat(fd))==identity(st),"FILE_READ_RACE")
            finally:os.close(fd)
            row={"type":"file",**common,"bytes":total,"sha256":h.hexdigest()}
        elif stat.S_ISDIR(st.st_mode):row={"type":"directory",**common}
        elif stat.S_ISLNK(st.st_mode):row={"type":"symlink",**common,"target":os.readlink(name,dir_fd=parent)}
        else:raise self.Refused("CATALOG_TYPE_UNSUPPORTED")
        self._need(identity(os.stat(name,dir_fd=parent,follow_symlinks=False))==identity(st),"FILE_READ_RACE")
        return row

    def _path_row(self,path):
        parent,name=self._open_parent(path)
        try:
            row=self._row_at(parent,name)
            check,_=self._open_parent(path)
            try:self._need(os.fstat(parent).st_dev==os.fstat(check).st_dev and
                           os.fstat(parent).st_ino==os.fstat(check).st_ino,"FILE_PARENT_DRIFT")
            finally:os.close(check)
            return row
        finally:os.close(parent)

    def _check_parent(self,expected,path,parent):
        catalog=self.contracts.guard._capture(expected)["private_catalog"]
        rows=[]
        for key,row in catalog.items():
            try:match=self._catalog_path(key)==path.parent
            except self.Refused:continue
            if match:rows.append(row)
        st=os.fstat(parent);actual={"type":"directory","mode":stat.S_IMODE(st.st_mode),
            "uid":st.st_uid,"gid":st.st_gid,"dev":st.st_dev,"ino":st.st_ino}
        self._need(rows and all(row==actual for row in rows),"FILE_PARENT_DRIFT")
        current,_=self._open_parent(path)
        try:self._need(os.fstat(current).st_dev==st.st_dev and os.fstat(current).st_ino==st.st_ino,"FILE_PARENT_DRIFT")
        finally:os.close(current)

    def _write_bytes_effect(self,expected,field,path,raw,catalog_key,*,tx):
        doc=self.contracts.guard._capture(expected);before=doc["private_catalog"].get(catalog_key,{"type":"ABSENT"})
        self._need(before.get("type") in ("file","ABSENT"),"FILE_TYPE_UNSUPPORTED")
        parent,name=self._open_parent(path);vault_fd=None;fd=None;temporary=None
        try:
            self._check_parent(expected,path,parent)
            self._need(self._row_at(parent,name)==before,"FILE_CAS_BEFORE")
            mode=before["mode"] if before["type"]=="file" else 0o600
            vault_fd,_=self._open_parent(self._txdir(tx["id"])/".anchor")
            self._need(os.fstat(vault_fd).st_dev==os.fstat(parent).st_dev,"BACKUP_FILESYSTEM_MISMATCH")
            temporary=".apply-"+os.urandom(16).hex()
            fd=os.open(temporary,os.O_RDWR|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_CLOEXEC,0o600,dir_fd=vault_fd)
            os.fchmod(fd,mode);os.fchown(fd,self.config["owner"]["uid"],self.config["owner"]["gid"])
            _write_all(fd,raw);os.fsync(fd)
            after=self._row_at(vault_fd,temporary)
            self._need(after.get("sha256")==_sha(raw) and after.get("bytes")==len(raw),"FILE_WRITE_READBACK")
            self._check_parent(expected,path,parent)
            self._need(self._row_at(parent,name)==before,"FILE_CAS_REPLACE")
            os.replace(temporary,name,src_dir_fd=vault_fd,dst_dir_fd=parent);temporary=None
            os.fsync(parent);os.fsync(vault_fd)
            self._need(self._row_at(parent,name)==after,"FILE_CAS_AFTER")
        finally:
            if fd is not None:os.close(fd)
            if temporary is not None:
                try:os.unlink(temporary,dir_fd=vault_fd)
                except FileNotFoundError:pass
            if vault_fd is not None:os.close(vault_fd)
            os.close(parent)
        effects=[self._effect("private_catalog",key,doc["private_catalog"].get(key,{"type":"ABSENT"}),after)
                 for key in self._catalog_presentations(doc,catalog_key)]
        snap=doc["snapshot"]
        if field=="config":effects.append(self._effect("snapshot","config",snap["config"],_sha(raw)))
        elif field=="pins":
            target={"manifest":self.release["source"]["manifestRef"]["sha256"],"config":self.release["targetConfigRef"]["sha256"]}
            effects.append(self._effect("snapshot","pins/disk",snap["pins"]["disk"],target))
        elif field=="unit":
            units=_copy(snap["units"]);units[catalog_key]=after
            effects.append(self._effect("snapshot","units",snap["units"],units))
        return effects,{"path":str(path),"after":after,"bytesSha256":_sha(raw)}

    def _catalog_presentations(self,doc,primary):
        wanted=self._catalog_path(primary);keys=[]
        for key in doc["private_catalog"]:
            try:same=self._catalog_path(key)==wanted
            except self.Refused:same=False
            if same:keys.append(key)
        if primary not in keys:keys.append(primary)
        return tuple(sorted(keys))

    def _write_ref_effect(self,expected,field,path,ref,catalog_key,*,tx):
        raw=Path(ref["path"]).read_bytes()
        self._need(len(raw)==ref["bytes"] and _sha(raw)==ref["sha256"],"RELEASE_REF_DRIFT")
        return self._write_bytes_effect(expected,field,path,raw,catalog_key,tx=tx)

    def _git(self, *args, timeout=30, mutate=False):
        """Run the fixed Git binary as the configured, non-root owner.

        Git's optional helpers are disabled here as defence in depth.  The
        root trust layer has already rejected unsafe repository/global config;
        this command must not accidentally re-enable a prompt, hook, filter,
        fsmonitor, credential helper, or index refresh.
        """
        argv=("/usr/bin/git","-c","core.hooksPath=/dev/null","-c","core.fsmonitor=false",
              "-c","credential.helper=","-c","diff.external=",*args)
        owner=self.config.get("owner",{}); uid=owner.get("uid"); gid=owner.get("gid")
        self._need(type(uid) is int and uid>0 and type(gid) is int and gid>0,
                   "NONZERO_OWNER_REQUIRED")
        env={"HOME":self.config["home"],"PATH":"/usr/bin:/bin","LANG":"C","LC_ALL":"C",
             "GIT_CONFIG_NOSYSTEM":"1","GIT_CONFIG_GLOBAL":"/dev/null",
             "GIT_TERMINAL_PROMPT":"0","GIT_OPTIONAL_LOCKS":"0","GIT_ATTR_NOSYSTEM":"1"}
        def demote(): os.setgroups([]); os.setgid(gid); os.setuid(uid)
        started=time.monotonic_ns()
        try:
            cp=subprocess.run(argv,cwd=self.config["repo"],env=env,stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout,close_fds=True,
                preexec_fn=demote if os.geteuid()==0 else None)
        except subprocess.TimeoutExpired as exc:
            raise self.Refused("GIT_FF_TIMEOUT" if mutate else "GIT_PREFLIGHT_FAILED") from exc
        witness=getattr(self,"_ff_index_witness",None)
        if witness is not None and not mutate:
            path,before=witness
            try: current={**self._path_row(path),"pathSha256":_sha(str(path).encode())}
            except OSError as exc: raise self.Refused("FF_INDEX_BEFORE_DRIFT") from exc
            self._need(current==before,"FF_INDEX_BEFORE_DRIFT")
        self._need(cp.returncode==0,"GIT_FF_FAILED" if mutate else "GIT_PREFLIGHT_FAILED")
        return cp.stdout,{"argv":list(argv),"exit":cp.returncode,"startedMonotonicNs":started,
                          "stdoutSha256":_sha(cp.stdout),"stderrSha256":_sha(cp.stderr)}


    def _approved_rows(self):
        source=self.release.get("source")
        required={"head","tree","artifactRef","manifestRef","pins","exports","rows",
                  "nativeRows","sourceManifestRef"}
        self._need(type(source) is dict and set(source)==required,"FF_SOURCE_SCHEMA")
        rows={}
        for row in source["rows"]:
            self._need(type(row) is dict and set(row)=={"path","bytes","sha256","mode","type","blob"},
                       "FF_SOURCE_ROW_INVALID")
            path=row["path"]
            self._need(type(path) is str and path and not path.startswith("/") and
                       ".." not in Path(path).parts and path not in rows and
                       type(row["bytes"]) is int and not isinstance(row["bytes"],bool) and
                       row["bytes"]>=0 and _SHA64.fullmatch(row["sha256"] or "") and
                       row["mode"] in ("100644","100755","120000") and row["type"]=="blob" and
                       _SHA40.fullmatch(row["blob"] or ""),"FF_SOURCE_ROW_INVALID")
            rows[path]=_copy(row)
        self._need(len(rows)==source["exports"] and type(source["pins"]) is int and
                   not isinstance(source["pins"],bool) and source["pins"]>0,
                   "FF_SOURCE_COUNTS")
        return source,rows


    @staticmethod
    def _parse_ls_tree(raw):
        rows={}
        for field in raw.split(b"\0"):
            if not field: continue
            meta,name=field.split(b"\t",1); mode,kind,blob=meta.decode("ascii").split()
            rows[name.decode("utf-8","strict")]={"mode":mode,"type":kind,"blob":blob}
        return rows


    def _parse_index(self,raw):
        rows={}
        for field in raw.split(b"\0"):
            if not field: continue
            meta,name=field.split(b"\t",1); mode,blob,stage=meta.decode("ascii").split()
            path=name.decode("utf-8","strict")
            self._need(stage=="0" and path not in rows,"FF_INDEX_UNMERGED")
            rows[path]={"mode":mode,"blob":blob}
        return rows


    def _source_summary(self,source,rows):
        ref=source["manifestRef"]
        self._need(type(ref) is dict and set(ref)=={"path","bytes","sha256"},"FF_MANIFEST_REF_INVALID")
        self._need(type(ref["bytes"]) is int and not isinstance(ref["bytes"],bool) and
                   0 < ref["bytes"] <= 16*1024*1024 and Path(ref["path"]).is_absolute(),
                   "FF_MANIFEST_REF_INVALID")
        try:
            fd=os.open(ref["path"],os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC)
            try:
                before=os.fstat(fd); raw=os.read(fd,ref["bytes"]+1); after=os.fstat(fd)
            finally: os.close(fd)
        except OSError as exc: raise self.Refused("FF_MANIFEST_REF_INVALID") from exc
        identity=lambda st:(st.st_dev,st.st_ino,st.st_mode,st.st_uid,st.st_gid,st.st_size,st.st_mtime_ns)
        self._need(stat.S_ISREG(before.st_mode) and identity(before)==identity(after) and
                   len(raw)==ref["bytes"] and _sha(raw)==ref["sha256"],"FF_MANIFEST_REF_INVALID")
        try: manifest=json.loads(raw)
        except (UnicodeError,json.JSONDecodeError) as exc: raise self.Refused("FF_MANIFEST_REF_INVALID") from exc
        manifest_row=rows.get("deploy/vm-runtime-manifest.json")
        self._need(type(manifest_row) is dict and manifest_row["mode"]=="100644" and
                   manifest_row["bytes"]==ref["bytes"] and manifest_row["sha256"]==ref["sha256"],
                   "FF_MANIFEST_BINDING")
        files=manifest.get("files") if type(manifest) is dict else None
        self._need(type(files) is list and len(files)==source["pins"],"FF_MANIFEST_BINDING")
        pins={}
        for item in files:
            self._need(type(item) is dict and set(item) in ({"path","sha256"},{"path","sha256","bytes"}) and
                       item.get("path") in rows and item["path"] not in pins and
                       item.get("sha256")==rows[item["path"]]["sha256"] and
                       ("bytes" not in item or item["bytes"]==rows[item["path"]]["bytes"]),
                       "FF_MANIFEST_BINDING")
            pins[item["path"]]=item["sha256"]
        return {"manifest":ref["sha256"],"pins":source["pins"],"exports":len(rows),
                "liveCommittedExact":True,"closureExact":True,"observedIndexLiveExact":True,
                "sourceDigest":self.contracts.guard._digest(pins)}


    def _ff_preflight(self,expected,target):
        self._need(type(target) is str and _SHA40.fullmatch(target),"TARGET_INVALID")
        doc=self.contracts.guard._capture(expected); path=self._catalog_path("git:index")
        try: row={**self._path_row(path),"pathSha256":_sha(str(path).encode())}
        except OSError as exc: raise self.Refused("FF_INDEX_BEFORE_DRIFT") from exc
        self._need(row==doc["private_catalog"].get("git:index"),"FF_INDEX_BEFORE_DRIFT")
        self._need(not hasattr(self,"_ff_index_witness"),"FF_PREFLIGHT_REENTRANT")
        self._ff_index_witness=(path,row)
        try: return self._ff_projection(expected,target)
        finally: del self._ff_index_witness


    def _ff_projection(self,expected,target):
        self._need(type(target) is str and _SHA40.fullmatch(target),"TARGET_INVALID")
        source,rows=self._approved_rows(); doc=self.contracts.guard._capture(expected); snap=doc["snapshot"]
        self._need(target==source["head"] and snap["repo"]["head"]!=target,"TARGET_NOT_APPROVED")
        head,_=self._git("rev-parse","HEAD"); tree,_=self._git("rev-parse",target+"^{tree}")
        self._need(head.decode().strip()==snap["repo"]["head"],"FF_HEAD_BEFORE_DRIFT")
        self._need(tree.decode().strip()==source["tree"],"FF_TARGET_TREE_DRIFT")
        ancestor,_=self._git("merge-base","--is-ancestor",snap["repo"]["head"],target)
        rawtree,_=self._git("ls-tree","-rz","-r","--full-tree",target)
        actual=self._parse_ls_tree(rawtree)
        self._need(set(actual)==set(rows) and all(actual[p]=={k:rows[p][k] for k in ("mode","type","blob")} for p in rows),
                   "FF_TARGET_ROWS_DRIFT")
        beforetree_raw,_=self._git("ls-tree","-rz","-r","--full-tree",snap["repo"]["head"])
        beforetree=self._parse_ls_tree(beforetree_raw)
        touched=sorted(p for p in set(beforetree)|set(rows) if beforetree.get(p)!=
                       ({k:rows[p][k] for k in ("mode","type","blob")} if p in rows else None))
        self._need(not set(touched)&set(snap.get("protected",{})),"FF_PROTECTED_PATH")
        for key in doc["private_catalog"]:
            if key in ("config","host:config","pins","host:pins") or key.startswith("unit:"):
                path=self._catalog_path(key)
                if path.is_relative_to(self.config["repo"]):
                    self._need(str(path.relative_to(self.config["repo"])) not in touched,
                               "FF_COLOCATED_NAMED_SCOPE")
        status,_=self._git("status","--porcelain=v1","-z","--untracked-files=all","--ignored=matching","--",*touched)
        self._need(not status,"FF_TOUCHED_PATH_DIRTY")
        index_raw=self._catalog_path("git:index").read_bytes()
        index_rows_raw,_=self._git("ls-files","-z","--stage")
        before_index=self._parse_index(index_rows_raw)
        try: before_structure=_index_structure(index_raw)
        except ValueError as exc: raise self.Refused("FF_INDEX_STRUCTURE_UNSUPPORTED") from exc
        self._need(_sha(index_raw)==snap["dirty"]["indexSha"] and
                   _sha(index_rows_raw)==snap["dirty"]["trackedIndexSha"] and
                   before_index=={p:{"mode":r["mode"],"blob":r["blob"]} for p,r in beforetree.items()},
                   "FF_INDEX_BEFORE_DRIFT")
        try: metadata=_ff_git_paths(self.config["repo"])
        except (OSError,ValueError,UnicodeError) as exc: raise self.Refused("GIT_LAYOUT_UNSUPPORTED") from exc
        keys=set(metadata)
        # The Capture, not a current-path discovery, approves the complete
        # namespace (including explicit absence).
        self._need(all(key in doc["private_catalog"] for key in keys),"FF_GIT_METADATA_INCOMPLETE")
        for path in touched:
            keys.add("repo:"+path)
            parent=Path(path).parent
            while str(parent)!=".": keys.add("repo:"+str(parent)); parent=parent.parent
        scope=[("snapshot","repo/head"),("snapshot","source"),("snapshot","dirty"),
               ("snapshot","runtime")]+[("private_catalog",k) for k in sorted(keys)]+[("private_observations","aliases")]
        for field,key in scope:
            if field!="private_catalog": continue
            self._need(key in doc["private_catalog"] or key.startswith("repo:"),"FF_CATALOG_SCOPE_MISSING")
            before=doc["private_catalog"].get(key,{"type":"ABSENT"})
            if key.startswith("repo:") and before.get("type")=="directory":
                prefix=key[5:]+"/"
                self._need(any(path.startswith(prefix) for path in rows),"FF_ORIGINAL_DIRECTORY_REMOVAL")
        # Seal every permission outcome before mutation.  Git's regular-file
        # creation policy is derived from the approved 0644/0664 index before
        # mutation. Existing directories retain their exact complete modes.
        index_mode=doc["private_catalog"]["git:index"]["mode"]
        self._need(index_mode in (0o644,0o664),"FF_MODE_POLICY_UNSUPPORTED")
        child_umask=0o022 if index_mode==0o644 else 0o002
        modes={"git:index":index_mode}
        for key in metadata:
            if key!="git:index":modes[key]=doc["private_catalog"][key].get("mode")
        parents={str(Path(p).parent) for p in rows}
        parents={str(Path(*Path(p).parts[:i])) for p in parents for i in range(1,len(Path(p).parts)+1) if p!="."}
        for key in keys:
            if key=="git:index": continue
            rel=key[5:]; target_row=rows.get(rel); before=doc["private_catalog"].get(key,{"type":"ABSENT"})
            if target_row and target_row["mode"]!="120000": modes[key]=(0o777 if target_row["mode"]=="100755" else 0o666) & ~child_umask
            elif target_row: modes[key]=0o777
            elif rel in parents: modes[key]=before["mode"] if before.get("type")=="directory" else 0o777 & ~child_umask
            elif rel in touched: modes[key]=None
            else: modes[key]=before.get("mode")
            if before.get("type") in ("file","directory"):
                self._need(before["mode"] & ~0o777 == 0,"FF_MODE_POLICY_UNSUPPORTED")
        return {"target":target,"tree":source["tree"],"rows":rows,"touched":touched,
                "beforeIndex":before_index,"beforeIndexSha256":_sha(index_raw),
                "beforeIndexStructure":before_structure,"modes":modes,"umask":child_umask,
                "summary":self._source_summary(source,rows),"scope":[list(x) for x in scope]}


    def _ff_catalog_proof(self,expected,declared,after_rows):
        """Validate each closed target artifact, without adopting foreign bytes."""
        doc=self.contracts.guard._capture(expected); owner=self.config["owner"]
        parents={str(Path(p).parent) for p in declared["rows"]}
        parents={str(Path(*Path(p).parts[:i])) for p in parents
                 for i in range(1,len(Path(p).parts)+1) if p!="."}
        for field,key in declared["scope"]:
            if field!="private_catalog": continue
            self._need(field=="private_catalog" and key in after_rows,"FF_AFTER_ARTIFACT_DRIFT")
            row=after_rows[key]
            if key=="git:index":
                self._need(row.get("type")=="file" and (row.get("uid"),row.get("gid"))==
                           (owner["uid"],owner["gid"]) and row.get("mode")==declared["modes"][key],
                           "FF_AFTER_ARTIFACT_DRIFT")
                continue
            if key.startswith("git:"):
                # Git may replace these files atomically. Their bytes and full
                # identity are sealed by the child; semantic constraints below
                # ensure the ref cannot escape the approved FF.
                self._need(row.get("type") in ("file","ABSENT"),"FF_AFTER_ARTIFACT_DRIFT")
                continue
            rel=key[5:]; target=declared["rows"].get(rel)
            if target is not None:
                self._need((row.get("uid"),row.get("gid"))==(owner["uid"],owner["gid"]),
                           "FF_AFTER_ARTIFACT_DRIFT")
                if target["mode"]=="120000":
                    raw=os.fsencode(row.get("target",""))
                    exact=row.get("type")=="symlink" and len(raw)==target["bytes"] and _sha(raw)==target["sha256"]
                else:
                    exact=(row.get("type")=="file" and row.get("sha256")==target["sha256"] and
                           row.get("bytes")==target["bytes"] and row.get("mode")==declared["modes"][key])
                if target["mode"]=="120000": exact=exact and row.get("mode")==declared["modes"][key]
                self._need(exact,"FF_AFTER_ARTIFACT_DRIFT")
            elif rel in parents:
                before=doc["private_catalog"].get(key,{"type":"ABSENT"})
                self._need(row.get("type")=="directory","FF_AFTER_ARTIFACT_DRIFT")
                if before.get("type")=="directory": self._need(row==before,"FF_AFTER_ARTIFACT_DRIFT")
                else: self._need((row.get("uid"),row.get("gid"),row.get("mode"))==
                                     (owner["uid"],owner["gid"],declared["modes"][key]),"FF_AFTER_ARTIFACT_DRIFT")
            elif rel in declared["touched"]:
                self._need(row=={"type":"ABSENT"},"FF_AFTER_ARTIFACT_DRIFT")
            else:
                self._need(row==doc["private_catalog"].get(key),"FF_AFTER_ARTIFACT_DRIFT")


    def _ff_metadata(self,expected,declared,after_rows,index_sha):
        doc=self.contracts.guard._capture(expected);snap=doc["snapshot"]
        catalog=_copy(doc["private_catalog"])
        for key,row in after_rows.items():
            if row=={"type":"ABSENT"}:catalog.pop(key,None)
            else:catalog[key]=_copy(row)
        index_bytes=b"".join((row["mode"]+" "+row["blob"]+" 0\t").encode()+path.encode()+b"\0"
            for path,row in sorted(declared["rows"].items(),key=lambda item:item[0].encode()))
        dirty=_copy(snap["dirty"])
        dirty.update(indexSha=index_sha,trackedIndexSha=_sha(index_bytes),
            aliases={k[5:]:v for k,v in catalog.items() if k.startswith("repo:") and v.get("type")=="symlink"})
        runtime=_copy(snap["runtime"])
        for key,row in after_rows.items():
            if key.startswith("repo:"):
                rel=key[5:]
                if rel.startswith(("podcast/data/","podcast/.tmp/",".tmp/")) or re.match(r"^podcast/ep[^/]*(/|$)",rel):
                    if row=={"type":"ABSENT"}:runtime.pop(rel,None)
                    else:runtime[rel]=_copy(row)
        aliases={k:v for k,v in catalog.items() if v.get("type")=="symlink"}
        return dirty,runtime,aliases


    def _run_ff_child(self, declared, timeout=120):
        try: source=_ff_source_bytes()
        except Exception as exc: raise self.Refused("FF_CHILD_SOURCE_UNAVAILABLE") from exc
        sha=_sha(source); fd=os.memfd_create("jcv-native-ff",os.MFD_CLOEXEC|getattr(os,"MFD_ALLOW_SEALING",0))
        os.write(fd,source); os.lseek(fd,0,os.SEEK_SET)
        paths={key:str(self._catalog_path(key)) for field,key in declared["scope"] if field=="private_catalog"}
        payload={"owner":self.config["owner"],"home":self.config["home"],"repo":self.config["repo"],
                 "target":declared["target"],"paths":paths,"umask":declared["umask"],"timeout":timeout}
        owner=self.config["owner"]
        def demote(): os.setgroups([]); os.setgid(owner["gid"]); os.setuid(owner["uid"])
        try:
            fcntl.fcntl(fd,fcntl.F_ADD_SEALS,fcntl.F_SEAL_WRITE|fcntl.F_SEAL_GROW|fcntl.F_SEAL_SHRINK|fcntl.F_SEAL_SEAL)
            os.set_inheritable(fd,True)
            proc=subprocess.Popen(["/usr/bin/python3","-I","-B",f"/proc/self/fd/{fd}","--sealed-ff-child",sha],
                stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                env={"PATH":"/usr/bin:/bin","LANG":"C"},pass_fds=(fd,),preexec_fn=demote if os.geteuid()==0 else None,
                start_new_session=True)
            try:
                stat_raw=Path(f"/proc/{proc.pid}/stat").read_bytes(); ticks=int(stat_raw.rsplit(b")",1)[1].split()[19])
                out,_=proc.communicate(_canon(payload),timeout=timeout+2)
            except subprocess.TimeoutExpired as exc:
                os.killpg(proc.pid,signal.SIGKILL); proc.wait(); raise self.Refused("GIT_FF_TIMEOUT") from exc
        except self.Refused: raise
        except Exception as exc: raise self.Refused("FF_CHILD_FAILED") from exc
        finally: os.close(fd)
        self._need(proc.returncode==0 and len(out)<=_FF_CHILD_MAX,"FF_CHILD_FAILED")
        try: result=json.loads(out)
        except Exception as exc: raise self.Refused("FF_CHILD_FAILED") from exc
        self._need(type(result) is dict and result.get("schema")==_FF_CHILD_SCHEMA and
                   result.get("pid")==proc.pid and result.get("startTicks")==ticks and
                   result.get("sourceSha256")==sha,"FF_CHILD_PROVENANCE_INVALID")
        self._verified_ff_children[_sha(result)]=_canon(result)
        return result


    def _seal_ff_witness(self,tx,intent,child):
        raw=_canon(child); digest=_sha(raw)
        self._need(self._verified_ff_children.pop(digest,None)==raw,"FF_CHILD_WITNESS_MISMATCH")
        key=(tx["id"],intent["sequence"],intent["intentSha256"])
        self._need(key not in self._ff_witnesses,"FF_CHILD_WITNESS_REUSE")
        record={"schema":"friday-native-ff-witness/v1","transaction":key[0],
                "sequence":key[1],"intentSha256":key[2],"child":child}
        parent,name=self._open_witness_parent(tx["id"],intent["sequence"])
        try:
            fd=os.open(name,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_CLOEXEC,0o600,dir_fd=parent)
            try:
                os.fchmod(fd,0o600);view=memoryview(_canon(record))
                while view:
                    count=os.write(fd,view);self._need(count>0,"PARTIAL_WRITE");view=view[count:]
                os.fsync(fd)
            finally:os.close(fd)
            os.fsync(parent)
        finally:os.close(parent)
        self._ff_witnesses[key]=raw


    def _open_witness_parent(self,ref,sequence):
        parent=self._txdir(ref)
        fd,_=self._open_parent(parent/".anchor")
        return fd,"ff-witness-"+str(sequence)+".json"


    def _load_ff_witnesses(self,ref):
        """Read producer-owned records once; pure replay only consumes frozen bytes."""
        self._ff_witnesses={}
        for row in self._records(ref):
            intent=row.get("intent")
            if row["state"]!="INTENT" or not intent or intent.get("kind")!="ff":continue
            parent,name=self._open_witness_parent(ref,intent["sequence"])
            try:
                fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=parent)
                try:
                    before=os.fstat(fd)
                    self._need(stat.S_ISREG(before.st_mode) and stat.S_IMODE(before.st_mode)==0o600 and
                               before.st_uid==os.geteuid() and before.st_size<=_FF_CHILD_MAX,
                               "FF_CHILD_WITNESS_INVALID")
                    raw=b""
                    while len(raw)<=_FF_CHILD_MAX:
                        part=os.read(fd,min(1024*1024,_FF_CHILD_MAX+1-len(raw)))
                        if not part:break
                        raw+=part
                    after=os.fstat(fd)
                    identity=lambda st:(st.st_dev,st.st_ino,st.st_mode,st.st_uid,st.st_gid,st.st_size,st.st_mtime_ns,st.st_ctime_ns)
                    self._need(identity(before)==identity(after) and len(raw)==before.st_size,"FF_CHILD_WITNESS_INVALID")
                finally:os.close(fd)
            finally:os.close(parent)
            record=_strict_json(raw)
            self._need(type(record) is dict and set(record)=={"schema","transaction","sequence","intentSha256","child"} and
                       record["schema"]=="friday-native-ff-witness/v1" and record["transaction"]==ref and
                       record["sequence"]==intent["sequence"] and record["intentSha256"]==intent["intentSha256"],
                       "FF_CHILD_WITNESS_INVALID")
            self._ff_witnesses[(ref,intent["sequence"],intent["intentSha256"])]=_canon(record["child"])


    def _ff(self,expected,target,declared):
        # step() repeats all read-only queries before the fresh authority
        # barrier.  No extra queries may consume that authority before merge.
        self._need(type(declared) is dict and declared.get("target")==target==self.release["source"]["head"],
                   "FF_PREFLIGHT_DRIFT")
        doc=self.contracts.guard._capture(expected); snap=doc["snapshot"]
        child=self._run_ff_child(declared)
        hook=getattr(self,"_ff_after_child_test_hook",None)
        if hook is not None: hook()
        index_raw=bytes.fromhex(child["rawIndexHex"]); index_out=bytes.fromhex(child["indexStage"]); index_rows=self._parse_index(index_out)
        wanted={p:{"mode":r["mode"],"blob":r["blob"]} for p,r in declared["rows"].items()}
        self._need(child["head"]==target and child["tree"]==declared["tree"] and
                   index_rows==wanted,"FF_AFTER_GIT_DRIFT")
        effects=[self._effect("snapshot","repo/head",snap["repo"]["head"],target),
                 self._effect("snapshot","source",snap["source"],declared["summary"])]
        catalog=_copy(doc["private_catalog"]); after_rows={}
        for field,key in declared["scope"]:
            if field!="private_catalog": continue
            after=child["catalogAfter"][key]
            before=catalog.get(key,{"type":"ABSENT"}); effects.append(self._effect(field,key,before,after))
            if after=={"type":"ABSENT"}: catalog.pop(key,None)
            else: catalog[key]=after
            after_rows[key]=after
        self._ff_catalog_proof(expected,declared,after_rows)
        try: structure=_index_structure(index_raw)
        except ValueError as exc: raise self.Refused("FF_INDEX_STRUCTURE_UNSUPPORTED") from exc
        self._need(structure==child["rawIndexStructure"],"FF_AFTER_GIT_DRIFT")
        # The parent authorizes only the immutable child-owned outcome.  Any
        # chmod/index rewrite after child exit is ambiguous and is left intact.
        live={}
        for key in after_rows:
            path=self._catalog_path(key); live[key]={"type":"ABSENT"} if not (path.exists() or path.is_symlink()) else self._path_row(path)
            if key=="git:index": live[key]["pathSha256"]=_sha(str(path).encode())
        self._need(live==after_rows and Path(self._catalog_path("git:index")).read_bytes()==index_raw,
                   "FF_AFTER_CHILD_DRIFT")
        dirty,runtime,aliases=self._ff_metadata(expected,declared,after_rows,_sha(index_raw))
        self._need(dirty["trackedIndexSha"]==_sha(index_out),"FF_AFTER_GIT_DRIFT")
        effects.insert(2,self._effect("snapshot","dirty",snap["dirty"],dirty))
        effects.insert(3,self._effect("snapshot","runtime",snap["runtime"],runtime))
        effects.append(self._effect("private_observations","aliases",doc["private_observations"]["aliases"],aliases))
        proof={"child":child,"target":target,"tree":declared["tree"],"touched":declared["touched"],
               "targetRows":declared["rows"],"indexEntries":index_rows,
               "rawIndex":{"beforeSha256":declared["beforeIndexSha256"],"afterSha256":_sha(index_raw),
                           "structure":structure,"after":after_rows["git:index"]},"catalogAfter":after_rows,
               "sourceSummary":declared["summary"]}
        return effects,proof


    def _systemd_source_sha(self):
        helper=getattr(self.contracts,"native_systemd",None)
        self._need(helper is not None,"SYSTEMD_HELPER_REQUIRED")
        try:return _sha(helper._source_bytes())
        except Exception as exc:raise self.Refused("SYSTEMD_SOURCE_UNAVAILABLE") from exc

    def _timer_spec(self,expected,action):
        doc=self.contracts.guard._capture(expected);lane=action["lane"]
        self._need(lane in self.contracts.operator.LANES,"TIMER_LANE_INVALID")
        before=doc["snapshot"]["timers"].get(lane)
        self._need(type(before) is dict,"TIMER_BEFORE_MISSING")
        unit="jcv-podcast-"+lane+".timer"
        if before["enabled"]==action["enabled"] and before["active"]==action["active"]:
            return {"unit":unit,"noop":True,"sourceSha256":None,"fileOperation":None,"files":None}
        properties=doc["private_observations"]["unitProperties"].get(unit)
        helper=getattr(self.contracts,"native_systemd",None)
        self._need(helper is not None and type(properties) is dict and set(properties)==set(helper.PROPS),
                   "TIMER_PROPERTIES_MISSING")
        source=self._systemd_source_sha();files=None;file_operation=None
        if before["enabled"]!=action["enabled"]:
            directory=Path(self.config["unitInstallDir"]);prefix="unit:"+str(directory)
            state={key[len(prefix)+1:] if key!=prefix else "":_copy(row)
                   for key,row in doc["private_catalog"].items() if key==prefix or key.startswith(prefix+"/")}
            path=directory/unit;row=state.get(unit)
            self._need(type(row) is dict and row.get("type")=="file","TIMER_UNIT_FILE_MISSING")
            _,raw=self._read_catalog_entry(path,row)
            try:text=raw.decode("utf-8","strict")
            except UnicodeError as exc:raise self.Refused("TIMER_UNIT_FILE_INVALID") from exc
            unit_file={"row":_copy(row),"text":text}
            link=state.get("timers.target.wants/"+unit)
            physical=type(link) is dict and link.get("type")=="symlink" and link.get("target")==str(path)
            if physical!=action["enabled"]:
                file_operation="EnableUnitFiles" if action["enabled"] else "DisableUnitFiles"
                files={"unit_install_dir":str(directory),"unit_file":unit_file,"file_state":state}
                helper._unit_file_policy(properties,unit=unit,operation=file_operation,**files)
        return {"unit":unit,"noop":False,"sourceSha256":source,"fileOperation":file_operation,"files":files}

    def _timer_scope(self,expected,action,spec):
        result=[("snapshot","timers")]
        if spec["noop"]:return result
        result.append(("private_observations","unitProperties"))
        if spec["fileOperation"] is not None:
            path=Path(spec["files"]["unit_install_dir"])/"timers.target.wants"/spec["unit"]
            self._need(not path.is_relative_to(self.config["repo"]),"TIMER_COLOCATED_FILES_UNSUPPORTED")
            result.extend((("snapshot","units"),("private_catalog","unit:"+str(path)),
                           ("private_observations","aliases")))
        return result

    def _timer_projection(self,expected,action,spec,proof):
        doc=self.contracts.guard._capture(expected);snap=doc["snapshot"];unit=spec["unit"]
        self._need(type(proof) is dict and set(proof)=={"schema","unit","sourceSha256","unitFile","activation"} and
                   proof["schema"]=="friday-native-timer-transition/v1" and proof["unit"]==unit and
                   proof["sourceSha256"]==spec["sourceSha256"],"TIMER_PROOF_INVALID")
        if spec["noop"]:
            self._need(proof["unitFile"] is None and proof["activation"] is None,"TIMER_PROOF_INVALID")
            return [self._effect("snapshot","timers",snap["timers"],snap["timers"])]
        helper=self.contracts.native_systemd;props=_copy(doc["private_observations"]["unitProperties"])
        current=props[unit];changes=[]
        if spec["fileOperation"] is not None:
            projection=helper.project_unit_file_change(current,proof["unitFile"],unit=unit,
                operation=spec["fileOperation"],source_sha256=spec["sourceSha256"],**spec["files"])
            current=projection["properties"];changes=projection["fileChanges"]
        else:self._need(proof["unitFile"] is None,"TIMER_PROOF_INVALID")
        if snap["timers"][action["lane"]]["active"]!=action["active"]:
            operation="StartUnit" if action["active"] else "StopUnit"
            current=helper.project_timer_activation(current,proof["activation"],unit=unit,
                operation=operation,source_sha256=spec["sourceSha256"])
        else:self._need(proof["activation"] is None,"TIMER_PROOF_INVALID")
        props[unit]=current;timers=_copy(snap["timers"])
        timers[action["lane"]]={"enabled":current["UnitFileState"]=="enabled",
            "active":current["ActiveState"]=="active","lastTrigger":current["LastTriggerUSec"]}
        effects=[self._effect("snapshot","timers",snap["timers"],timers),
                 self._effect("private_observations","unitProperties",doc["private_observations"]["unitProperties"],props)]
        if changes:
            self._need(len(changes)==1,"TIMER_PROOF_INVALID")
            change=changes[0];key="unit:"+change["path"];catalog=_copy(doc["private_catalog"])
            self._need(catalog.get(key,{"type":"ABSENT"})==change["before"],"TIMER_PROOF_INVALID")
            if change["after"]=={"type":"ABSENT"}:catalog.pop(key,None)
            else:catalog[key]=_copy(change["after"])
            units={k:v for k,v in catalog.items() if k.startswith("unit:")}
            aliases={k:v for k,v in catalog.items() if v.get("type")=="symlink"}
            effects.extend((self._effect("snapshot","units",snap["units"],units),
                self._effect("private_catalog",key,change["before"],change["after"]),
                self._effect("private_observations","aliases",doc["private_observations"]["aliases"],aliases)))
        return effects

    def _timer(self,expected,action,spec=None):
        spec=self._timer_spec(expected,action) if spec is None else spec
        proof={"schema":"friday-native-timer-transition/v1","unit":spec["unit"],
               "sourceSha256":spec["sourceSha256"],"unitFile":None,"activation":None}
        if not spec["noop"]:
            helper=self.contracts.native_systemd
            props=_copy(self.contracts.guard._capture(expected)["private_observations"]["unitProperties"][spec["unit"]])
            deadline=getattr(getattr(self,"_active_permit",None),"expires_monotonic",None)
            if spec["fileOperation"] is not None:
                proof["unitFile"]=helper.run_unit_file_change(self.config["owner"],self.config["home"],
                    spec["fileOperation"],spec["unit"],props,deadline_monotonic=deadline,**spec["files"])
                props=helper.project_unit_file_change(props,proof["unitFile"],unit=spec["unit"],
                    operation=spec["fileOperation"],source_sha256=spec["sourceSha256"],**spec["files"])["properties"]
            before=self.contracts.guard._capture(expected)["snapshot"]["timers"][action["lane"]]
            if before["active"]!=action["active"]:
                proof["activation"]=helper.run_timer_job(self.config["owner"],self.config["home"],
                    "StartUnit" if action["active"] else "StopUnit",spec["unit"],props,deadline_monotonic=deadline)
        return self._timer_projection(expected,action,spec,proof),proof

    def _seal_native_witness(self,tx,intent,proof):
        raw=_canon(proof);key=(tx["id"],intent["sequence"],intent["intentSha256"])
        self._need(key not in self._native_witnesses,"NATIVE_WITNESS_REUSE")
        parent,_=self._open_parent(self._txdir(tx["id"])/".anchor")
        try:
            name="native-witness-"+str(intent["sequence"])+".json"
            fd=os.open(name,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_CLOEXEC,0o600,dir_fd=parent)
            try:
                os.fchmod(fd,0o600);_write_all(fd,_canon({"schema":"friday-native-event-witness/v1",
                    "transaction":key[0],"sequence":key[1],"intentSha256":key[2],"kind":intent["kind"],"proof":proof}));os.fsync(fd)
            finally:os.close(fd)
            os.fsync(parent)
        finally:os.close(parent)
        self._native_witnesses[key]=raw

    def _load_native_witnesses(self,ref):
        self._native_witnesses={}
        for row in self._records(ref):
            intent=row.get("intent")
            if row["state"]!="INTENT" or not intent or intent.get("kind")!="timer":continue
            parent,_=self._open_parent(self._txdir(ref)/".anchor")
            try:
                fd=os.open("native-witness-"+str(intent["sequence"])+".json",os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=parent)
                try:
                    st=os.fstat(fd);self._need(stat.S_ISREG(st.st_mode) and st.st_uid==os.geteuid() and
                        stat.S_IMODE(st.st_mode)==0o600 and st.st_size<=_FF_CHILD_MAX,"NATIVE_WITNESS_INVALID")
                    raw=b""
                    while len(raw)<=_FF_CHILD_MAX:
                        part=os.read(fd,min(1024*1024,_FF_CHILD_MAX+1-len(raw)))
                        if not part:break
                        raw+=part
                    end=os.fstat(fd);identity=lambda v:(v.st_dev,v.st_ino,v.st_mode,v.st_uid,v.st_gid,v.st_size,v.st_mtime_ns,v.st_ctime_ns)
                    self._need(identity(st)==identity(end) and len(raw)==st.st_size,"NATIVE_WITNESS_INVALID")
                finally:os.close(fd)
            finally:os.close(parent)
            value=_strict_json(raw)
            self._need(type(value) is dict and set(value)=={"schema","transaction","sequence","intentSha256","kind","proof"} and
                value["schema"]=="friday-native-event-witness/v1" and value["transaction"]==ref and
                value["sequence"]==intent["sequence"] and value["intentSha256"]==intent["intentSha256"] and value["kind"]==intent["kind"],
                "NATIVE_WITNESS_INVALID")
            self._native_witnesses[(ref,intent["sequence"],intent["intentSha256"])]=_canon(value["proof"])

    def _lease_value(self, lease, state):
        return {"state":state,"transaction":lease.txid,"nonceSha256":_sha(lease.token.encode()),
                "pid":os.getpid(),"startTicks":int(Path('/proc/self/stat').read_text().split()[21]),
                "bootId":Path('/proc/sys/kernel/random/boot_id').read_text().strip(),
                "sourceSubject":lease.source,"producer":_copy(lease.producer),
                "marker":_copy(lease.marker) if state=="marker" else None}

    def _catalog_path(self, key):
        git_parents={"git-parent:root":".","git-parent:refs":"refs",
                     "git-parent:heads":"refs/heads","git-parent:logs":"logs",
                     "git-parent:logs-heads":"logs/refs/heads"}
        if key in git_parents:
            git=Path(self.config["repo"])/".git"
            self._need(git.is_dir() and not git.is_symlink(),"GITDIR_INVALID")
            return git/git_parents[key]
        if key.startswith("git:"):
            try: paths=_ff_git_paths(self.config["repo"])
            except (OSError,ValueError,UnicodeError) as exc: raise self.Refused("GITDIR_INVALID") from exc
            self._need(key in paths and paths[key] is not None,"CATALOG_PATH_INVALID")
            return paths[key]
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
        if intent["kind"]=="timer":expected_scope["timer"]=set(self._timer_scope(expected,intent["action"],intent["authority"]["desired"]["timerSpec"]))
        if intent["kind"]=="ff":expected_scope["ff"]={tuple(x) for x in intent["authority"]["desired"]["ffProjection"]["scope"]}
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
        if intent["kind"]=="ff":desired_keys.add("ffProjection")
        if intent["kind"]=="timer":desired_keys.add("timerSpec")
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
                # Named scopes may explicitly record absence; inventory scopes
                # omit missing entries. Preserve the immutable original shape.
                original_catalog={}
                if intent["kind"]=="restore-step":
                    history=self._restore_histories.get(intent["transaction"])
                    self._need(type(history) is dict and "baseline" in history,"RESTORE_BASELINE_INVALID")
                    original_catalog=self.contracts.guard._capture(history["baseline"])["private_catalog"]
                if (original_catalog.get(patch["path"])=={"type":"ABSENT"} or
                        patch["path"].startswith("git:")):
                    target[keys[-1]]={"type":"ABSENT"}
                else:target.pop(keys[-1],None)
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
        elif intent["kind"]=="timer":
            witness=self._native_witnesses.get((intent["transaction"],intent["sequence"],intent["intentSha256"]))
            self._need(witness is not None and witness==_canon(proof),"NATIVE_WITNESS_MISMATCH")
            expected_effects=self._timer_projection(expected,intent["action"],desired["timerSpec"],proof)
            self._need(outcome["effects"]==expected_effects,"TIMER_PROOF_INVALID")
        elif intent["kind"]=="ff":
            projection=desired["ffProjection"]
            witness=getattr(self,"_ff_witnesses",{}).get((intent["transaction"],intent["sequence"],intent["intentSha256"]))
            self._need(witness is not None and witness==_canon(proof.get("child")),"FF_CHILD_WITNESS_MISMATCH")
            patches={(p["field"],p["path"]):p for p in outcome["effects"]}
            expected_index={p:{"mode":r["mode"],"blob":r["blob"]}
                            for p,r in projection["rows"].items()}
            try:
                child_index=bytes.fromhex(proof.get("child",{}).get("rawIndexHex",""))
                child_stage=bytes.fromhex(proof.get("child",{}).get("indexStage",""))
                child_structure=_index_structure(child_index)
                raw_entries={r["path"]:{"mode":r["mode"],"blob":r["blob"]} for r in child_structure["entries"]}
                self._need(len(raw_entries)==len(child_structure["entries"]) and raw_entries==expected_index,
                           "OUTCOME_PROOF_INVALID")
            except (TypeError,ValueError):
                child_index=b""; child_stage=b""; child_structure=None
            self._need(set(proof)=={"child","target","tree","touched","targetRows","indexEntries",
                       "rawIndex","catalogAfter","sourceSummary"} and
                       proof["target"]==projection["target"] and proof["tree"]==projection["tree"] and
                       proof["touched"]==projection["touched"] and proof["targetRows"]==projection["rows"] and
                       proof["indexEntries"]==expected_index and
                       proof["sourceSummary"]==projection["summary"] and
                       proof["rawIndex"].get("beforeSha256")==projection["beforeIndexSha256"] and
                       proof["rawIndex"].get("after")==proof["catalogAfter"].get("git:index") and
                       patches[("snapshot","repo/head")]["after"]==projection["target"] and
                       patches[("snapshot","source")]["after"]==projection["summary"] and
                       type(proof["child"]) is dict and proof["child"].get("exit")==0 and
                       proof["child"].get("schema")==_FF_CHILD_SCHEMA and
                       proof["child"].get("target")==projection["target"] and
                       proof["child"].get("head")==projection["target"] and
                       proof["child"].get("tree")==projection["tree"] and
                       proof["child"].get("catalogAfter")==proof["catalogAfter"] and
                       type(proof["child"].get("pid")) is int and proof["child"]["pid"]>0 and
                       type(proof["child"].get("startTicks")) is int and proof["child"]["startTicks"]>0 and
                       _SHA64.fullmatch(proof["child"].get("sourceSha256","") or "") and
                       child_structure==proof["child"].get("rawIndexStructure")==proof["rawIndex"].get("structure") and
                       self._parse_index(child_stage)==expected_index and
                       _sha(child_index)==proof["rawIndex"].get("afterSha256"),
                       "OUTCOME_PROOF_INVALID")
            catalog_scope={p for f,p in scope if f=="private_catalog"}
            self._need(set(proof["catalogAfter"])==catalog_scope and
                       all(patches[("private_catalog",key)]["after"]==row
                           for key,row in proof["catalogAfter"].items()) and
                       patches[("snapshot","dirty")]["after"].get("indexSha")==
                           proof["rawIndex"].get("afterSha256"),"OUTCOME_PROOF_INVALID")
            self._ff_catalog_proof(expected,projection,proof["catalogAfter"])
            self._need(proof["rawIndex"]["afterSha256"]==proof["rawIndex"]["after"]["sha256"],
                       "OUTCOME_PROOF_INVALID")
            dirty,runtime,aliases=self._ff_metadata(expected,projection,proof["catalogAfter"],proof["rawIndex"]["afterSha256"])
            self._need(patches[("snapshot","dirty")]["after"]==dirty and
                       patches[("snapshot","runtime")]["after"]==runtime and
                       patches[("private_observations","aliases")]["after"]==aliases,
                       "OUTCOME_PROOF_INVALID")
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
        if kind=="timer":
            self._need(self._timer_spec(expected,intent["action"])==intent["authority"]["desired"]["timerSpec"],"TIMER_PREFLIGHT_DRIFT")
        if kind=="ff":
            self._need(self._ff_preflight(expected,intent["action"]["target"])==intent["authority"]["desired"]["ffProjection"],"FF_PREFLIGHT_DRIFT")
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
        state=("RESTORING" if isinstance(permits,dict) and "recovery" in permits else
               "COMMITTED" if kind=="guard-close" else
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
        self._restore_histories[ref]=history
        actions=self.undo_actions(ref)       # blockers precede all restoration writes
        expected,phase=history["expected"],history["phase"]
        tx={"id":ref,"planDigest":history["planDigest"],"baselineSubject":history["baselineSubject"]}
        mode=(self.contracts.guard._capture(expected)["snapshot"].get("lease") or {}).get("state")
        if mode is None:
            self._need(lease is not None and lease.fd is None and lease.marker_fd is None,
                       "RESTORE_LEASE_INVALID")
            prefix=("guard-acquire",)
        else:
            self._need(mode in ("guard","marker") and self._leases.get(ref) is lease and
                       lease is not None and lease.txid==ref and lease.check(mode=="marker") is True,
                       "RESTORE_LEASE_INVALID")
            boundary.check(expected,phase,permit,lease,"restore-retained-lease",lease_mode=mode)
            prefix=("marker-release",) if mode=="marker" else ()
        outcomes=[]
        for action in (*prefix,*actions,"guard-close"):
            result=self.step(tx,expected,phase,action,{"recovery":permit},lease,boundary)
            outcomes.extend(result["outcomes"])
            expected,phase=result["expected"],result["phase"]
            if result["status"]!="DONE":return {"expected":expected,"phase":phase,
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

    def _restore_catalog_object(self,ref,key,after,before,sequence,*,expected):
        path=self._catalog_path(key);parent,name=self._open_parent(path)
        vault_fd=None;held=None;temporary=None
        try:
            self._check_parent(expected,path,parent)
            self._need(self._row_at(parent,name)==after,"FILE_AFTER_IMAGE_CAS")
            if before.get("type")=="ABSENT":
                self._check_parent(expected,path,parent)
                self._need(self._row_at(parent,name)==after,"FILE_AFTER_IMAGE_CAS")
                if after.get("type")=="directory":
                    try:os.rmdir(name,dir_fd=parent)
                    except OSError as exc:raise self.Refused("OWNED_DIRECTORY_NOT_EMPTY") from exc
                else:os.unlink(name,dir_fd=parent)
                os.fsync(parent);return {"type":"ABSENT"}
            custody=self._custody_rows(ref).get(key)
            self._need(type(custody) is dict and custody.get("row")==before and
                       before["type"] in ("file","symlink") and
                       type(custody.get("vault")) is str and re.fullmatch(r"[0-9]+",custody["vault"]),
                       "ORIGINAL_CUSTODY_INVALID")
            vault_fd,_=self._open_parent(self._txdir(ref)/"originals/.anchor")
            original=custody["vault"]
            self._need(self._row_at(vault_fd,original)==before,"ORIGINAL_VAULT_CAS")
            flags=(os.O_PATH if before["type"]=="symlink" else os.O_RDONLY)|os.O_NOFOLLOW|os.O_CLOEXEC
            held=os.open(original,flags,dir_fd=vault_fd)
            st=os.fstat(held)
            self._need((st.st_dev,st.st_ino)==(before["dev"],before["ino"]),"ORIGINAL_VAULT_CAS")
            temporary=".restore-"+str(sequence)+"-"+os.urandom(16).hex()
            os.link(original,temporary,src_dir_fd=vault_fd,dst_dir_fd=vault_fd,follow_symlinks=False)
            os.fsync(vault_fd)
            self._need(self._row_at(vault_fd,temporary)==before,"ORIGINAL_VAULT_CAS")
            self._check_parent(expected,path,parent)
            self._need(self._row_at(parent,name)==after,"FILE_AFTER_IMAGE_CAS")
            os.replace(temporary,name,src_dir_fd=vault_fd,dst_dir_fd=parent);temporary=None
            os.fsync(parent);os.fsync(vault_fd)
            self._need(self._row_at(parent,name)==before,"ORIGINAL_INODE_RESTORE_INVALID")
            return _copy(before)
        finally:
            if held is not None:os.close(held)
            if temporary is not None:
                try:os.unlink(temporary,dir_fd=vault_fd)
                except FileNotFoundError:pass
            if vault_fd is not None:os.close(vault_fd)
            os.close(parent)

    def _restore_step(self,tx,intent,expected):
        original=self._restore_original(tx["id"],intent["action"])
        inverse=[self._effect(p["field"],p["path"],p["after"],p["before"])
                 for p in reversed(original["effects"])]
        # One FF restore is atomic with respect to authorization: establish
        # every owned after-image before relinking even the first original.
        for patch in inverse:
            if patch["field"]!="private_catalog":continue
            live=self._path_row(self._catalog_path(patch["path"]))
            wanted=patch["before"]
            if patch["path"]=="git:index":wanted={k:v for k,v in wanted.items() if k!="pathSha256"}
            self._need(live==wanted,"FILE_AFTER_IMAGE_CAS")
        restored_paths={}
        for patch in inverse:
            if patch["field"]=="private_catalog":
                physical=str(self._catalog_path(patch["path"]))
                if physical in restored_paths:
                    self._need(restored_paths[physical]==patch["after"] and
                               self._path_row(Path(physical))==patch["after"],
                               "DUPLICATE_PRESENTATION_INVALID")
                else:
                    current,original_row=patch["before"],patch["after"]
                    if current==original_row:
                        self._need(self._path_row(Path(physical))==current,"FILE_AFTER_IMAGE_CAS")
                        restored_paths[physical]=patch["after"]
                        continue
                    if patch["path"]=="git:index":
                        # pathSha256 binds the derived pathname presentation;
                        # the generic inode restorer intentionally compares only
                        # filesystem rows and custody manifests.
                        current={k:v for k,v in current.items() if k!="pathSha256"}
                        original_row={k:v for k,v in original_row.items() if k!="pathSha256"}
                    # Capture may explicitly carry ABSENT path bindings; the
                    # custody manifest has no inode row for those entries.
                    self._restore_catalog_object(tx["id"],patch["path"],current,original_row,
                                                 intent["sequence"],expected=expected)
                    restored_paths[physical]=patch["after"]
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
        self._load_ff_witnesses(ref)
        self._load_native_witnesses(ref)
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
        if not hasattr(self,"_restore_histories"):self._restore_histories={}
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
                self._restore_histories[ref]={"baseline":baseline,"expected":expected,"phase":phase,
                    "outcomes":tuple(outcomes),"state":"REPLAYING"}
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
        self._need(history["state"] in ("COMMITTED","MUTATING","COMMITTING","NEW"),"RESTORE_NOT_COMMITTED")
        self._need(not any(x["kind"]=="restore-step" for x in history["outcomes"]),"RESTORE_ALREADY_STARTED")
        unsupported={"reload","timer"}
        blockers=sorted({x["kind"] for x in history["outcomes"] if x["kind"] in unsupported})
        self._need(not blockers,"RESTORE_UNSUPPORTED_"+"_".join(x.upper() for x in blockers))
        baseline_catalog=self.contracts.guard._capture(history["baseline"])["private_catalog"]
        for outcome in (x for x in history["outcomes"] if x["kind"]=="ff"):
            try:
                required=set(_ff_git_paths(self.config["repo"]))
            except (OSError,ValueError,UnicodeError) as exc:
                raise self.Refused("RESTORE_FF_LAYOUT_UNSUPPORTED") from exc
            described={p.get("path") for p in outcome.get("effects",())
                       if p.get("field")=="private_catalog" and str(p.get("path","")).startswith("git:")}
            witness=self._ff_witnesses.get((ref,outcome["sequence"],outcome["intentSha256"]))
            self._need(required==described and required <= set(baseline_catalog) and witness is not None,
                       "RESTORE_FF_HISTORY_INCOMPLETE")
        reversible={"config","pins","unit","ff"}
        return tuple({"kind":"restore-step","originalSequence":x["sequence"],
                      "originalIntentSha256":x["intentSha256"]}
                     for x in reversed(history["outcomes"]) if x["kind"] in reversible)

    @classmethod
    def load_transaction(cls, config, contracts, ref):
        obj=object.__new__(cls); obj.config=_copy(config); obj.contracts=contracts
        obj.Refused=contracts.Refused; obj.release={}; obj._original_fds={}; obj._original_parent_fds={}; obj._restore_histories={}
        history=obj._verified_history(ref)
        return {k:v for k,v in history.items() if k not in ("baseline","outcomes")}


def _ff_child_main():
    if len(sys.argv)!=3 or sys.argv[1]!="--sealed-ff-child" or not _SHA64.fullmatch(sys.argv[2]): return 64
    try:
        match=re.fullmatch(r"/proc/self/fd/(\d+)",sys.argv[0])
        if not match: raise ValueError("source")
        fd=int(match.group(1)); raw=b""; offset=0
        while True:
            part=os.pread(fd,1024*1024,offset)
            if not part: break
            raw+=part; offset+=len(part)
            if len(raw)>2*1024*1024: raise ValueError("source")
        if _sha(raw)!=sys.argv[2]: raise ValueError("source")
        incoming=sys.stdin.buffer.read(_FF_CHILD_MAX+1)
        if len(incoming)>_FF_CHILD_MAX: raise ValueError("input")
        payload=json.loads(incoming)
        required={"owner","home","repo","target","paths","umask","timeout"}
        if type(payload) is not dict or set(payload)!=required: raise ValueError("input")
        result=_ff_sealed_child(payload,sys.argv[2])
        sys.stdout.write(json.dumps(result,sort_keys=True,separators=(",",":")))
        return 0
    except Exception:
        sys.stdout.write('{"error":"FF_CHILD_FAILED"}')
        return 70



if __name__=="__main__":
    raise SystemExit(_ff_child_main())
