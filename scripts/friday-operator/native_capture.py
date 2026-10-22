"""Read-only, phase-aware native capture for the B3 operator.

The collector deliberately has no authorisation side effects.  A phase is a
claim made by the transaction journal; this module observes the host and then
compares the claim with the observation.  In particular, phase values are
never copied into an observation merely to make a transition pass.
"""
from __future__ import annotations

import copy
import datetime as _datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import stat
import subprocess
import urllib.request


_SHA40 = re.compile(r"[0-9a-f]{40}\Z")
_SHA64 = re.compile(r"[0-9a-f]{64}\Z")
_PHASE_KEYS = frozenset(("sequence", "releaseId", "source", "configSha256",
                         "diskPins", "loadedPins", "unitBytes", "timerState",
                         "lease", "expectedCaptureSubject"))
_SOURCE_KEYS = frozenset(("head", "summary"))
_SUMMARY_KEYS = frozenset(("manifest", "pins", "exports", "liveCommittedExact",
                           "closureExact", "observedIndexLiveExact", "sourceDigest"))
_PIN_KEYS = frozenset(("manifest", "config"))


def _need(ok, reason, refused):
    if not ok:
        raise refused(reason)


def _copy(contracts, value):
    return contracts.guard._copy(value)


def _doc(contracts, capture):
    value = contracts.guard._capture(capture)
    contracts.guard._validate(value)
    return value


def _subject(contracts, document):
    raw = contracts.guard._semantic(document).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def _baseline(release, contracts):
    """Find the already verified baseline data, never a path or callback."""
    for key in ("baseline", "baselineCapture", "approvedBaseline"):
        value = release.get(key) if type(release) is dict else None
        if value is not None:
            if isinstance(value, contracts.Capture):
                return _doc(contracts, value)
            if type(value) is dict:
                # Convert only through the canonical class.  This also prevents
                # accepting a competing Capture-shaped class.
                cap = contracts.Capture(value["snapshot"], value["private_catalog"],
                                        value["contract_gaps"], value["receipt"],
                                        value["private_observations"])
                return _doc(contracts, cap)
    raise contracts.Refused("APPROVED_BASELINE_REQUIRED")


def _phase_from_document(document, release_id, contracts):
    s = document["snapshot"]
    phase = {
        "sequence": 0,
        "releaseId": release_id,
        "source": {"head": s["repo"]["head"], "summary": _copy(contracts, s["source"])},
        "configSha256": s["config"],
        "diskPins": _copy(contracts, s["pins"]["disk"]),
        "loadedPins": _copy(contracts, s["pins"]["loaded"]),
        "unitBytes": _copy(contracts, s["units"]),
        "timerState": _copy(contracts, s["timers"]),
        "lease": _copy(contracts, s["lease"]),
        "expectedCaptureSubject": _subject(contracts, document),
    }
    return phase


def _validate_phase(phase, release_id, contracts):
    refused = contracts.Refused
    _need(type(phase) is dict and set(phase) == _PHASE_KEYS, "PHASE_SCHEMA", refused)
    _need(type(phase["sequence"]) is int and not isinstance(phase["sequence"], bool)
          and phase["sequence"] >= 0, "PHASE_SEQUENCE", refused)
    _need(phase["releaseId"] == release_id, "PHASE_RELEASE", refused)
    source = phase["source"]
    _need(type(source) is dict and set(source) == _SOURCE_KEYS and
          type(source["head"]) is str and _SHA40.fullmatch(source["head"]),
          "PHASE_SOURCE", refused)
    summary = source["summary"]
    _need(type(summary) is dict and set(summary) == _SUMMARY_KEYS,
          "PHASE_SOURCE", refused)
    for key in ("manifest", "sourceDigest"):
        _need(type(summary[key]) is str and _SHA64.fullmatch(summary[key]),
              "PHASE_SOURCE", refused)
    _need(all(type(summary[k]) is int and not isinstance(summary[k], bool) and summary[k] > 0
              for k in ("pins", "exports")), "PHASE_SOURCE", refused)
    _need(all(type(summary[k]) is bool for k in
              ("liveCommittedExact", "closureExact", "observedIndexLiveExact")),
          "PHASE_SOURCE", refused)
    for value in (phase["configSha256"], phase["expectedCaptureSubject"]):
        _need(type(value) is str and _SHA64.fullmatch(value), "PHASE_DIGEST", refused)
    for field in ("diskPins",):
        pins = phase[field]
        _need(type(pins) is dict and set(pins) == _PIN_KEYS and
              all(type(v) is str and _SHA64.fullmatch(v) for v in pins.values()),
              "PHASE_PINS", refused)
    loaded = phase["loadedPins"]
    _need(type(loaded) is dict and bool(loaded), "PHASE_LOADED_PINS", refused)
    for lane, pins in loaded.items():
        _need(type(lane) is str and lane and type(pins) is dict and set(pins) == _PIN_KEYS
              and all(type(v) is str and _SHA64.fullmatch(v) for v in pins.values()),
              "PHASE_LOADED_PINS", refused)
    _need(type(phase["unitBytes"]) is dict and bool(phase["unitBytes"]) and
          all(type(k) is str and k.startswith("unit:/") for k in phase["unitBytes"]),
          "PHASE_UNITS", refused)
    timers = phase["timerState"]
    _need(type(timers) is dict and bool(timers), "PHASE_TIMERS", refused)
    for lane, row in timers.items():
        _need(type(lane) is str and type(row) is dict and set(row) ==
              {"enabled", "active", "lastTrigger"} and
              type(row["enabled"]) is bool and type(row["active"]) is bool and
              type(row["lastTrigger"]) is str, "PHASE_TIMERS", refused)
    lease = phase["lease"]
    if lease is not None:
        required = {"state", "transaction", "nonceSha256", "pid", "startTicks",
                    "bootId", "sourceSubject", "producer", "marker"}
        _need(type(lease) is dict and set(lease) == required and
              lease["state"] in ("guard", "marker"), "PHASE_LEASE", refused)
        for key in ("transaction", "nonceSha256", "sourceSubject"):
            _need(type(lease[key]) is str and _SHA64.fullmatch(lease[key]),
                  "PHASE_LEASE", refused)
        _need(all(type(lease[k]) is int and not isinstance(lease[k], bool) and lease[k] > 0
                  for k in ("pid", "startTicks")) and type(lease["bootId"]) is str
              and bool(lease["bootId"]), "PHASE_LEASE", refused)
        for label in ("producer", "marker"):
            row = lease[label]
            if row is None:
                _need(label == "marker" and lease["state"] == "guard", "PHASE_LEASE", refused)
                continue
            _need(type(row) is dict and set(row) ==
                  {"path", "fd", "dev", "ino", "mode", "uid", "gid", "sha256"}
                  and type(row["path"]) is str and row["path"].startswith("/")
                  and all(type(row[k]) is int and not isinstance(row[k], bool)
                          for k in ("fd", "dev", "ino", "mode", "uid", "gid"))
                  and row["fd"] >= 0 and row["uid"] > 0 and
                  type(row["sha256"]) is str and _SHA64.fullmatch(row["sha256"]),
                  "PHASE_LEASE", refused)
        _need((lease["marker"] is not None) == (lease["state"] == "marker"),
              "PHASE_LEASE", refused)
    return _copy(contracts, phase)


def _row(path, collector):
    try:
        rows = collector.inventory(Path(path))
    except FileNotFoundError:
        return {"type": "ABSENT"}
    except collector.Refused as error:
        # The pinned collector wraps ENOENT as READ_GAP. Disambiguate only an
        # actually missing leaf under a physically opened parent; permission,
        # parent, race and every other read gap remain refusals.
        if str(error)!="READ_GAP":raise
        path=Path(path);parent=collector._open_dir(path.parent)
        try:
            try:os.stat(path.name,dir_fd=parent,follow_symlinks=False)
            except FileNotFoundError:return {"type":"ABSENT"}
        finally:os.close(parent)
        raise
    return rows[""]


def _catalog_named_file(catalog, key, path, collector):
    """Add a canonical external-file key without coalescing physical aliases.

    Config and pins may also live below the repository (and therefore already
    have a ``repo:`` row).  Both names are contractual lookup keys, while the
    repeated dev/ino metadata makes their shared physical identity explicit.
    """
    rows = collector.inventory(Path(path))
    _need(set(rows) == {""}, "NAMED_CATALOG_NOT_FILE", collector.Refused)
    row = rows[""]
    _need(row.get("type") == "file", "NAMED_CATALOG_NOT_FILE", collector.Refused)
    catalog[key] = row


def _catalog_named_parent(catalog, path, collector):
    """Bind the external endpoint's parent, without inspecting siblings."""
    parent=Path(path).parent
    fd=collector._open_dir(parent)
    try:
        before=os.fstat(fd)
        fresh=collector._open_dir(parent)
        try:after=os.fstat(fresh)
        finally:os.close(fresh)
    finally:os.close(fd)
    identity=lambda st:(st.st_dev,st.st_ino,stat.S_IMODE(st.st_mode),st.st_uid,st.st_gid)
    _need(stat.S_ISDIR(before.st_mode) and identity(before)==identity(after),
          "NAMED_PARENT_DRIFT",collector.Refused)
    catalog["parent:"+str(parent)]={"type":"directory","dev":before.st_dev,"ino":before.st_ino,
        "mode":stat.S_IMODE(before.st_mode),"uid":before.st_uid,"gid":before.st_gid}


def _project_unit_properties(name, raw, props, refused):
    """Strictly project only documented mixed timer/service inapplicability."""
    row = {}
    try:
        lines = raw.decode("utf-8", "strict").splitlines()
    except UnicodeError as exc:
        raise refused("UNIT_PROPERTIES_INCOMPLETE") from exc
    for line in lines:
        key, sep, value = line.partition("=")
        _need(sep and key in props and key not in row,
              "UNIT_PROPERTIES_INCOMPLETE", refused)
        row[key] = value
    if row.get("LoadState") in ("loaded", "not-found"):
        _need(name.endswith((".timer", ".service")), "UNIT_TYPE_UNSUPPORTED", refused)
        inapplicable = (("MainPID", "ControlGroup") if name.endswith(".timer")
                        else ("LastTriggerUSec", "NextElapseUSecRealtime"))
        for key in inapplicable:
            if key not in row: row[key] = ""
    _need(set(row) == set(props), "UNIT_PROPERTIES_INCOMPLETE", refused)
    return {key: row[key] for key in props}


class _StreamingProcPath(type(Path())):
    """The reader's fixed /proc receiver (F6).  pathlib's iterdir materialises
    a listing and closes its own directory FD before returning, so a scan of
    /proc/<this PID>/fd names a descriptor that no longer exists and the
    original collector correctly reports FD_RACE.  Streaming keeps the listing
    FD open until the original loop has read every entry; ``/`` keeps child
    paths in this class.  Nothing is skipped, excluded or swallowed."""
    def iterdir(self):
        with os.scandir(self) as entries:
            for entry in entries:
                yield type(self)(entry.path)


class _RealReader:
    """A real, read-only host observer (no values are copied from baseline)."""
    def __init__(self, config, contracts, release):
        self.c, self.contracts, self.release = config, contracts, release
        self.repo = Path(config["repo"])
        self._target = release.get("source", {}).get("head")
        self.proc = _StreamingProcPath("/proc")
        self.cgroup = Path("/sys/fs/cgroup")

    def _root(self):
        _need(os.geteuid() == 0, "ROOT_REQUIRED", self.contracts.Refused)

    def _read(self, path):
        return self.contracts.collector.read_regular(Path(path))

    def _git_preflight(self):
        """Inspect config before the first Git process can load a helper."""
        gitdir = Path(self.c["repo"]) / ".git"
        _need(gitdir.is_dir() and not gitdir.is_symlink(), "GITDIR_UNSAFE",
              self.contracts.Refused)
        forbidden_env = ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_CONFIG",
                         "GIT_CONFIG_COUNT", "GIT_CONFIG_SYSTEM", "GIT_CONFIG_GLOBAL",
                         "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES",
                         "GIT_COMMON_DIR", "GIT_CEILING_DIRECTORIES")
        _need(not any(os.environ.get(k) for k in forbidden_env), "GIT_ENV_UNSAFE",
              self.contracts.Refused)
        _need(not (gitdir / "objects" / "info" / "alternates").exists(),
              "GIT_ALTERNATES_UNSAFE", self.contracts.Refused)
        seen = set()
        def inspect(path):
            path = Path(path)
            _need(path.is_absolute(), "GIT_CONFIG_UNSAFE", self.contracts.Refused)
            real = str(path.resolve(strict=True))
            _need(real not in seen, "GIT_CONFIG_INCLUDE_CYCLE", self.contracts.Refused)
            seen.add(real)
            raw = self._read(path)
            _need(len(raw) <= 1024 * 1024, "GIT_CONFIG_TOO_LARGE", self.contracts.Refused)
            section = ""
            for original in raw.decode("utf-8", "strict").splitlines():
                line = original.strip()
                if not line or line[0] in "#;": continue
                if line.startswith("[") and line.endswith("]"):
                    section = line[1:-1].strip().lower(); continue
                key, sep, value = line.partition("=")
                key = key.strip().lower(); value = value.strip().strip('"')
                full = section.split(' "', 1)[0] + "." + key
                _need(not (full.startswith("filter.") or full.startswith("diff.") and
                           key in ("textconv", "command") or full in
                           ("core.fsmonitor", "core.hookspath")),
                      "GIT_HELPER_CONFIGURED", self.contracts.Refused)
                _need(full not in ("core.worktree", "core.gitdir", "core.splitindex",
                                   "extensions.worktreeconfig", "extensions.refstorage"),
                      "GIT_LAYOUT_UNSUPPORTED", self.contracts.Refused)
                if section == "include" or section.startswith("includeif "):
                    _need(key == "path", "GIT_CONFIG_UNSAFE", self.contracts.Refused)
                    child = Path(value).expanduser()
                    if not child.is_absolute(): child = path.parent / child
                    inspect(child)
        inspect(gitdir / "config")
        # These files are disabled for every child Git process below, but are
        # nevertheless inspected: silently ignoring an ambient helper is not
        # evidence that the host is clean.
        for ambient in self._ambient_git_configs():
            if ambient.exists(): inspect(ambient)
        hooks = gitdir / "hooks"
        if hooks.exists():
            for p in hooks.iterdir():
                # Git's distributed *.sample files are inert even if executable.
                _need(not (p.is_file() and os.access(p, os.X_OK) and
                           not p.name.endswith(".sample")), "GIT_HOOKS_ACTIVE",
                      self.contracts.Refused)

        # FF is deliberately a closed metadata transaction.  Layouts which can
        # redirect the index/ref/reflog writes outside this physical gitdir are
        # not guessed at (linked worktrees, split/shared indexes, alternates and
        # unusual ref backends all need their own policy).
        _need(not (gitdir / "commondir").exists() and
              not any(gitdir.glob("sharedindex.*")),
              "GIT_LAYOUT_UNSUPPORTED", self.contracts.Refused)
        head = self._read(gitdir / "HEAD")
        _need(len(head) <= 4096 and head.endswith(b"\n"), "GIT_HEAD_UNSAFE",
              self.contracts.Refused)
        if head.startswith(b"ref: "):
            try: ref = head[5:-1].decode("ascii")
            except UnicodeError as exc: raise self.contracts.Refused("GIT_HEAD_UNSAFE") from exc
            _need(re.fullmatch(r"refs/heads/[A-Za-z0-9][A-Za-z0-9._/-]*", ref) is not None
                  and ".." not in ref and "//" not in ref and not ref.endswith(("/", ".lock")),
                  "GIT_HEAD_UNSAFE", self.contracts.Refused)
        else:
            _need(_SHA40.fullmatch(head[:-1].decode("ascii", "ignore")) is not None,
                  "GIT_HEAD_UNSAFE", self.contracts.Refused)

    def _git_metadata(self):
        """Return the fixed FF metadata namespace and its physical paths."""
        gitdir=self.repo/".git"; head=self._read(gitdir/"HEAD")
        symbolic=head.startswith(b"ref: ")
        ref=head[5:-1].decode("ascii") if symbolic else None
        paths={"git:HEAD":gitdir/"HEAD", "git:index":gitdir/"index",
               "git:logs-HEAD":gitdir/"logs/HEAD", "git:ORIG_HEAD":gitdir/"ORIG_HEAD",
               "git:packed-refs":gitdir/"packed-refs"}
        if symbolic:
            paths["git:branch-ref"]=gitdir/ref
            paths["git:logs-branch"]=gitdir/"logs"/ref
        return paths

    def _ambient_git_configs(self):
        return (Path("/etc/gitconfig"), Path(self.c["home"]) / ".gitconfig",
                Path(self.c["home"]) / ".config/git/config")

    def _git_result(self, *args, ok=(0,)):
        env = {"PATH": "/usr/bin:/bin", "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8",
               "HOME": self.c["home"], "GIT_OPTIONAL_LOCKS": "0",
               "GIT_TERMINAL_PROMPT": "0", "PYTHONDONTWRITEBYTECODE": "1"}
        env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL="/dev/null")
        cmd = ("/usr/bin/git", "--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null",
               "-c", "filter.lfs.required=false", "-c", "diff.external=", *args)
        owner = self.c["owner"]
        _need(type(owner["uid"]) is int and type(owner["gid"]) is int and
              owner["uid"] > 0 and owner["gid"] > 0,
              "NONZERO_OWNER_REQUIRED", self.contracts.Refused)
        def drop():
            os.setgroups([]); os.setgid(owner["gid"]); os.setuid(owner["uid"])
        # The full native read separately requires root. This narrow read-only
        # helper also runs in ordinary CI with that same real, nonzero owner.
        if os.geteuid() == 0:
            child_setup = drop
        else:
            _need(os.getuid() == os.geteuid() == owner["uid"] and
                  os.getgid() == os.getegid() == owner["gid"],
                  "GIT_OWNER_MISMATCH", self.contracts.Refused)
            child_setup = None
        try:
            p = subprocess.run(cmd, cwd=self.c["repo"], env=env, stdin=subprocess.DEVNULL,
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60,
                               check=False, preexec_fn=child_setup)
        except (OSError, subprocess.SubprocessError) as exc:
            raise self.contracts.Refused("GIT_READER_FAILED") from exc
        # Every Git invocation is a potentially helper-capable boundary.  Bind
        # it to the index that existed before the first invocation, rather than
        # allowing a first-query A->B refresh/replacement to become our sample.
        if hasattr(self, "_index_witness"):
            self._check_index_witness()
        _need(p.returncode in ok, "GIT_READER_FAILED", self.contracts.Refused)
        return p

    def _begin_index_witness(self):
        path = self.repo / ".git" / "index"
        raw = self._read(path)
        row = self.contracts.collector.inventory(path)[""]
        _need(row.get("type") == "file", "GIT_INDEX_UNSAFE", self.contracts.Refused)
        self._index_witness = (path, raw, row)

    def _check_index_witness(self):
        path, raw, row = self._index_witness
        try:
            now_raw = self._read(path)
            now_row = self.contracts.collector.inventory(path)[""]
        except (FileNotFoundError, OSError) as exc:
            raise self.contracts.Refused("GIT_INDEX_CHANGED") from exc
        _need(now_raw == raw and now_row == row, "GIT_INDEX_CHANGED",
              self.contracts.Refused)

    def _git(self, *args, ok=(0,)):
        return self._git_result(*args, ok=ok).stdout

    def _audit(self, props):
        """One indivisible proc/fd, kernel-lock and cgroup observation."""
        C = self.contracts.collector
        groups = {x["ControlGroup"] for x in props.values() if x.get("ControlGroup")}
        return (C.proc_audit(self), C.kernel_lock_audit(self),
                C.cgroup_audit(self, groups))

    def _git_rows(self, revision):
        """Return the complete blob/link rows of a tree, without checkout filters."""
        raw = self._git("ls-tree", "-rz", "-r", "--full-tree", revision, "--")
        rows = {}
        for field in raw.split(b"\0"):
            if not field: continue
            meta, name = field.split(b"\t", 1)
            mode, kind, blob = meta.decode("ascii").split()
            _need(kind == "blob" and mode in ("100644", "100755", "120000"),
                  "SOURCE_GIT_ROW_UNSUPPORTED", self.contracts.Refused)
            path = name.decode("utf-8", "strict")
            data = self._git("cat-file", "blob", blob)
            rows[path] = {"mode": mode, "blob": blob, "bytes": len(data),
                          "sha256": hashlib.sha256(data).hexdigest()}
        return rows

    def _source_facts(self, catalog, head, *, strict=False):
        """Intrinsic current-source facts from the live inventory, the HEAD
        tree and the stage-0 index only (no expected phase).  ``strict`` (the
        candidate) also refuses duplicate/non-finite manifest JSON and requires
        the manifest itself to be committed at HEAD, staged and live alike."""
        manifest_path = "deploy/vm-runtime-manifest.json"
        raw = self._read(self.repo / manifest_path)
        try:
            if strict:
                def unique(pairs):
                    value = {}
                    for key, item in pairs:
                        _need(key not in value, "RUNTIME_MANIFEST_DUPLICATE", self.contracts.Refused)
                        value[key] = item
                    return value
                def nonfinite(_value):
                    raise self.contracts.Refused("RUNTIME_MANIFEST_INVALID")
                document = json.loads(raw, object_pairs_hook=unique, parse_constant=nonfinite)
            else:
                document = json.loads(raw)
        except (UnicodeError, json.JSONDecodeError) as exc:
            raise self.contracts.Refused("RUNTIME_MANIFEST_INVALID") from exc
        files = document.get("files") if type(document) is dict else None
        _need(type(files) is list and files, "RUNTIME_MANIFEST_INVALID", self.contracts.Refused)
        pins = {}
        for item in files:
            _need(type(item) is dict and set(item) in ({"path", "sha256"},
                  {"path", "sha256", "bytes"}) and type(item["path"]) is str and
                  item["path"] and not item["path"].startswith("/") and ".." not in
                  Path(item["path"]).parts and _SHA64.fullmatch(item["sha256"] or ""),
                  "RUNTIME_MANIFEST_INVALID", self.contracts.Refused)
            _need(item["path"] not in pins, "RUNTIME_MANIFEST_DUPLICATE",
                  self.contracts.Refused)
            if strict and "bytes" in item:
                _need(type(item["bytes"]) is int and not isinstance(item["bytes"], bool) and item["bytes"] >= 0,
                      "RUNTIME_MANIFEST_INVALID", self.contracts.Refused)
            pins[item["path"]] = item["sha256"]
        tree = self._git_rows(head)
        index = {}
        for field in self._git("ls-files", "-z", "--stage").split(b"\0"):
            if not field: continue
            meta, name = field.split(b"\t", 1); mode, blob, stage = meta.decode().split()
            if stage == "0": index[name.decode("utf-8", "strict")] = (mode, blob)
        exact = True
        for path, digest in pins.items():
            live = catalog.get("repo:" + path, {})
            row = tree.get(path)
            exact &= (live.get("type") == "file" and live.get("sha256") == digest and
                      row is not None and row["sha256"] == digest and
                      index.get(path) == (row["mode"], row["blob"]) and
                      type(live.get("mode")) is int and
                      bool(live["mode"] & 0o111) == (row["mode"] == "100755"))
            if strict:
                # Pinned runtime source is regular only: a Git symlink (120000)
                # whose link bytes equal a live regular file is type drift.
                exact &= row is not None and row["mode"] in ("100644", "100755")
                declared = next(x for x in files if x["path"] == path)
                exact &= "bytes" not in declared or (row is not None and row["bytes"] == declared["bytes"] and
                                                     live.get("bytes") == declared["bytes"])
        manifest_sha = hashlib.sha256(raw).hexdigest()
        if strict:
            own, own_live = tree.get(manifest_path), catalog.get("repo:" + manifest_path, {})
            exact &= (own is not None and own["mode"] in ("100644", "100755") and own["sha256"] == manifest_sha and
                      own_live.get("type") == "file" and own_live.get("sha256") == manifest_sha and
                      type(own_live.get("mode")) is int and
                      bool(own_live["mode"] & 0o111) == (own["mode"] == "100755") and
                      index.get(manifest_path) == (own["mode"], own["blob"]))
        return manifest_sha, pins, tree, bool(exact)

    def _current_source(self, catalog, head, phase):
        manifest_sha, pins, tree, exact = self._source_facts(catalog, head)
        source_digest = self.contracts.guard._digest(pins)
        wanted = phase["source"]["summary"]
        exact &= (phase["source"]["head"] == head and wanted["manifest"] == manifest_sha and
                  wanted["pins"] == len(pins) and wanted["exports"] == len(tree) and
                  wanted["sourceDigest"] == source_digest)
        summary = {"manifest": manifest_sha, "pins": len(pins), "exports": len(tree),
                   "liveCommittedExact": bool(exact), "closureExact": bool(exact),
                   "observedIndexLiveExact": bool(exact), "sourceDigest": source_digest}
        return summary, tree

    def _candidate_source(self, catalog, head):
        """Candidate: the same summary shape from intrinsic facts only; the
        three bools are never supplied, a drift makes them false (+ gap)."""
        manifest_sha, pins, tree, exact = self._source_facts(catalog, head, strict=True)
        summary = {"manifest": manifest_sha, "pins": len(pins), "exports": len(tree),
                   "liveCommittedExact": exact, "closureExact": exact,
                   "observedIndexLiveExact": exact, "sourceDigest": self.contracts.guard._digest(pins)}
        return summary, tree

    def _shared_peer(self):
        """Read the pinned shared checker and the fresh peer receipt once."""
        gaps=[]; shared={"check":"GAP","revision":"","stateSha256":""}
        try:
            ref=self.c["sharedHelper"]; raw=self._read(ref["path"])
            _need(len(raw)==ref["bytes"] and hashlib.sha256(raw).hexdigest()==ref["sha256"],
                  "SHARED_HELPER_DRIFT",self.contracts.Refused)
            owner=self.c["owner"]
            def drop(): os.setgroups([]); os.setgid(owner["gid"]); os.setuid(owner["uid"])
            p=subprocess.run(("/usr/bin/python3","-I","-B",ref["path"],"check"),cwd=self.repo,
                env={"PATH":"/usr/bin:/bin","HOME":self.c["home"],"LANG":"C.UTF-8","LC_ALL":"C.UTF-8"},
                stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,
                timeout=60,check=False,preexec_fn=drop)
            _need(p.returncode==0,"SHARED_READ_GAP",self.contracts.Refused)
            value=json.loads(p.stdout)
            _need(value.get("status")=="PASS" and all(value.get(k)==v for k,v in self.c["shared"].items()),
                  "SHARED_DRIFT",self.contracts.Refused)
            shared={"check":"PASS",**self.c["shared"]}
        except (OSError,subprocess.SubprocessError): gaps.append("SHARED_HELPER_UNAVAILABLE")
        try:
            ref=self.c["peerReceipt"]; meta=self.contracts.collector.inventory(Path(ref["path"]))[""]
            _need(meta["uid"]==0 and not meta["mode"]&0o022,"PEER_RECEIPT_CUSTODY",self.contracts.Refused)
            raw=self._read(ref["path"])
            _need(len(raw)==ref["bytes"] and hashlib.sha256(raw).hexdigest()==ref["sha256"],
                  "PEER_RECEIPT_DRIFT",self.contracts.Refused)
            peer=json.loads(raw)
            _need(set(peer)=={"schema","identity","revision","stateSha256","at","receiptSha256"}
                  and peer["schema"]=="friday-native-peer/v1" and peer["identity"]!=self.c["identity"]
                  and peer["revision"]==self.c["shared"]["revision"] and
                  peer["stateSha256"]==self.c["shared"]["stateSha256"],
                  "PEER_RECEIPT_INVALID",self.contracts.Refused)
            body={k:v for k,v in peer.items() if k!="receiptSha256"}
            _need(self.contracts.guard._digest(body)==peer["receiptSha256"],"PEER_RECEIPT_INVALID",self.contracts.Refused)
            age=(_datetime.datetime.now(_datetime.timezone.utc)-_datetime.datetime.fromisoformat(peer["at"].replace("Z","+00:00"))).total_seconds()
            _need(0<=age<=self.c["peerMaxAgeSec"],"PEER_RECEIPT_STALE",self.contracts.Refused)
        except (FileNotFoundError,OSError): gaps.append("PEER_RECEIPT_UNAVAILABLE")
        return shared,gaps

    def _metadata(self):
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        out = {}
        for key, suffix in (("name", "instance/name"), ("project", "project/project-id"),
                            ("instanceId", "instance/id")):
            req = urllib.request.Request("http://169.254.169.254/computeMetadata/v1/" + suffix,
                                         headers={"Metadata-Flavor": "Google"})
            with opener.open(req, timeout=5) as response:
                _need(response.headers.get("Metadata-Flavor") == "Google",
                      "METADATA_RESPONSE_INVALID", self.contracts.Refused)
                raw = response.read(4097)
                _need(0 < len(raw) <= 4096, "METADATA_RESPONSE_INVALID", self.contracts.Refused)
                out[key] = raw.decode().strip()
        return out

    def _observed_lease(self, claimed):
        marker = Path(self.c["markerPath"])
        if claimed is None:
            _need(not marker.exists(), "UNOWNED_MARKER_PRESENT", self.contracts.Refused)
            return None
        _need(claimed["pid"] == os.getpid(), "LEASE_NOT_OWN_PROCESS", self.contracts.Refused)
        return self._claimed_lease(claimed)

    def _unowned_candidate_lease(self):
        """Candidate holds no lease and can exclude none: any marker entry at
        all, including a dangling symlink, refuses."""
        _need(not os.path.lexists(self.c["markerPath"]), "UNOWNED_MARKER_PRESENT", self.contracts.Refused)
        return None

    def _claimed_lease(self, claimed):
        stat_words=(Path("/proc/self/stat").read_text().rsplit(")",1)[1].split())
        _need(int(stat_words[19]) == claimed["startTicks"], "LEASE_PID_REUSED", self.contracts.Refused)
        for label in ("producer","marker"):
            row=claimed[label]
            if row is None: continue
            st=os.fstat(row["fd"]); pst=os.stat(row["path"],follow_symlinks=False)
            _need((st.st_dev,st.st_ino)==(pst.st_dev,pst.st_ino)==(row["dev"],row["ino"]),
                  "LEASE_FD_DRIFT",self.contracts.Refused)
            _need(stat.S_IMODE(st.st_mode)==row["mode"] and st.st_uid==row["uid"] and
                  st.st_gid==row["gid"],"LEASE_FD_DRIFT",self.contracts.Refused)
            os.lseek(row["fd"],0,os.SEEK_SET); raw=os.read(row["fd"],4097)
            _need(len(raw)<=4096 and hashlib.sha256(raw).hexdigest()==row["sha256"],
                  "LEASE_CONTENT_DRIFT",self.contracts.Refused)
        return _copy(self.contracts,claimed)

    def _absence_allowance(self, catalog, phase, baseline):
        """Owner decision B3-MANAGER-ABSENCE-20261022: the one controlled cut
        where the approved new N fragment is on disk and the manager has no
        object yet (after its file-only CAS, before its own RefUnit; or after
        its GC release, before the fragment is retired).  Allowed only when
        the immutable baseline has N as the canonical missing row with no
        fragment, the root-approved phase names exactly these unit bytes, the
        release ref approves them and the actual inventory shows them."""
        C = self.contracts.collector; helper = self.contracts.native_systemd
        install = self.c.get("unitInstallDir")
        if phase is None or baseline is None or not install: return {}
        name = "jcv-podcast-"+C.DEADLINE+".timer"; path = str(Path(install)/name); key = "unit:"+path
        approved = phase["unitBytes"].get(key); ref = (self.release.get("unitRefs") or {}).get(name)
        if (baseline["private_observations"]["unitProperties"].get(name) != helper._missing_observation(name) or
                baseline["private_catalog"].get(key, {"type":"ABSENT"}) != {"type":"ABSENT"} or
                type(approved) is not dict or approved.get("type") != "file" or type(ref) is not dict or
                approved.get("sha256") != ref.get("sha256") or approved.get("bytes") != ref.get("bytes") or
                catalog.get(key) != approved):
            return {}
        return {name: path}

    def _units(self, catalog, phase=None, baseline=None):
        C = self.contracts.collector; props = {}; loaded = {}; timers = {}; services = {}
        names = {"jcv-podcast@.service", "jcv-podcast-lane-health.service",
                 "jcv-podcast-lane-health.timer"}
        for lane in C.LANES:
            names.update(("jcv-podcast-"+lane+".timer", "jcv-podcast@"+lane+".service"))
        helper = getattr(self.contracts, "native_systemd", None)
        _need(helper is not None and callable(getattr(helper, "observe_owner_units", None)),
              "SYSTEMD_READ_GAP", self.contracts.Refused)
        absent=self._absence_allowance(catalog,phase,baseline)
        try: witness=helper.observe_owner_units(self.c["owner"],self.c["home"],sorted(names),absent=absent)
        except Exception as exc:
            if isinstance(exc,self.contracts.Refused):raise
            raise self.contracts.Refused(str(exc)) from exc
        _need(type(witness) is dict and witness.get("schema")=="friday-native-owner-observer/v1" and
              type(witness.get("units")) is dict and type(witness.get("environment")) is dict and
              type(witness.get("absence")) is dict and set(witness["absence"]).issubset(absent),
              "SYSTEMD_READ_GAP",self.contracts.Refused)
        for name,path in absent.items():
            # The canonical missing row stands for manager absence only with
            # the actual NoSuchUnit witness of that exact listed fragment.
            row=witness["units"].get(name); seen=witness["absence"].get(name)
            _need(seen is None if row!=helper._missing_observation(name) else
                  (type(seen) is dict and seen.get("getUnit")=="NoSuchUnit" and seen.get("fragmentPath")==path and
                   name not in witness["environment"]),"UNIT_NOT_LOADED",self.contracts.Refused)
        for name,row in witness["units"].items():
            _need(type(name) is str and type(row) is dict and set(row)==set(C.PROPS) and
                  all(type(v) is str for v in row.values()),"SYSTEMD_READ_GAP",self.contracts.Refused)
            props[name]=row
            for p in ([row["FragmentPath"]] if row["FragmentPath"] else []) + shlex.split(row["DropInPaths"]):
                if "unit:"+p not in catalog:
                    # A held unit keeps a cached FragmentPath after its file
                    # was removed: present that actual leaf as named ABSENT.
                    # Any existing file outside the inventoried unit dirs
                    # still refuses.
                    _need(_row(p, C) == {"type":"ABSENT"}, "UNIT_FRAGMENT_UNOBSERVED", self.contracts.Refused)
                    catalog["unit:"+p] = {"type":"ABSENT"}
            if row["LoadState"] != "not-found":
                _need(row["LoadState"] == "loaded", "UNIT_LOAD_UNSUPPORTED", self.contracts.Refused)
                env=witness["environment"].get(name);pins={}
                _need(type(env) is list and all(type(v) is str for v in env),"LOADED_PIN_INVALID",self.contracts.Refused)
                for label,key in C.PIN_KEYS.items():
                    vals=[v.split("=",1)[1] for v in env if v.startswith(key+"=")]
                    if vals: _need(len(vals)==1 and _SHA64.fullmatch(vals[0]), "LOADED_PIN_INVALID", self.contracts.Refused); pins[label]=vals[0]
                loaded[name]=pins
        for lane in C.LANES:
            t=props["jcv-podcast-"+lane+".timer"]; s=props["jcv-podcast@"+lane+".service"]
            if t["LoadState"] != "not-found": timers[lane]={"enabled":t["UnitFileState"]=="enabled", "active":t["ActiveState"]=="active", "lastTrigger":t["LastTriggerUSec"]}
            services[lane]={"active":s["ActiveState"] not in ("inactive","failed"), "pid":int(s["MainPID"] or 0), "cgroupPids":[], "invocation":s["InvocationID"], "properties":s}
        lanepins={lane:loaded["jcv-podcast@"+lane+".service"] for lane in C.LANES if "jcv-podcast@"+lane+".service" in loaded}
        _need(type(witness.get("owner")) is str and witness["owner"].startswith(":"), "SYSTEMD_READ_GAP", self.contracts.Refused)
        return props,lanepins,timers,services,witness["owner"]

    def read(self, phase, baseline):
        return self._read_samples(phase, baseline, self._target)

    def read_candidate(self, target):
        """Two complete whole samples without phase, baseline, lease or N
        allowance; ``target`` is only the root-installed prospective head."""
        _need(type(target) is str and _SHA40.fullmatch(target) is not None, "CANDIDATE_TARGET_INVALID",
              self.contracts.Refused)
        return self._read_samples(None, None, target)

    def _read_samples(self, phase, baseline, target):
        C=self.contracts.collector; repo=self.repo; gaps=[]
        self._root(); self._git_preflight()
        refused=tuple(dict.fromkeys((self.contracts.Refused, getattr(C,"Refused",self.contracts.Refused))))
        audit_gap_names={"PROC_PERMISSION_GAP","PROC_INCOMPLETE","PROC_AUDIT_FAILED","FD_FLAGS_MISSING",
                         "FD_RACE","PID_REUSED","CGROUP_PERMISSION_OR_RACE","CGROUP_UNOBSERVED",
                         "CGROUP_PROCS_MISSING","KERNEL_LOCK_PERMISSION_GAP","KERNEL_LOCK_FORMAT"}

        def audited(props):
            try: return self._audit(props), []
            except refused as exc:
                if str(exc) not in audit_gap_names: raise
                return ([],[],{}), [str(exc)]

        def sample():
            self._begin_index_witness()
            identity_start={}; local_gaps=[]
            try: identity_start=self._metadata()
            except Exception: local_gaps.append("METADATA_UNAVAILABLE")
            before,bg=audited({}); local_gaps += bg
            rows=C.inventory(repo, exclude=(".git",)); catalog={"repo:"+k:v for k,v in rows.items()}
            _catalog_named_file(catalog, "config", self.c["configPath"], C)
            _catalog_named_file(catalog, "pins", self.c["pinFile"], C)
            endpoints=[self.c["configPath"],self.c["pinFile"],self.c.get("producer",{}).get("path")]
            if self.c.get("unitInstallDir"):
                endpoints.append(str(Path(self.c["unitInstallDir"])/".parent-witness"))
            for endpoint in endpoints:
                if endpoint is not None and not Path(endpoint).parent.is_relative_to(repo):
                    _catalog_named_parent(catalog,endpoint,C)
            for root in self.c.get("unitDirs",[]):
                p=Path(root)
                if p.exists() or p.is_symlink():
                    rr=C.inventory(p); catalog.update({"unit:"+str(p)+(('/'+k) if k else ''):v for k,v in rr.items()})
                else: catalog["unit:"+str(p)]={"type":"ABSENT"}
            aliases=set(self.c.get("aliases",[]))
            # Configured aliases and symlinks immediately above the repo are in scope.
            for parent in repo.parents:
                try:
                    for child in parent.iterdir():
                        if child.is_symlink() and child.resolve(strict=False)==repo: aliases.add(str(child))
                except (OSError,PermissionError): break
                break
            for alias in sorted(aliases):
                rr=C.inventory(Path(alias)); _need(set(rr)=={""} and rr[""]["type"]=="symlink",
                    "DECLARED_ALIAS_NOT_SYMLINK",self.contracts.Refused); catalog["alias:"+alias]=rr[""]
            status=C.parse_status(self._git("status","--porcelain=v1","-z","--untracked-files=all","--ignored=matching"))
            tracked=self._git("ls-files","-z","--stage")
            untracked=[x for x in self._git("ls-files","--others","--exclude-standard","-z").decode("utf8","surrogateescape").split("\0") if x]
            ignored=[x for x in self._git("ls-files","--others","--ignored","--exclude-standard","-z").decode("utf8","surrogateescape").split("\0") if x]
            staged=self._git("diff-index","--cached","-p","--binary","--no-ext-diff","HEAD","--")
            unstaged=self._git("diff-files","-p","--binary","--no-ext-diff","--")
            head=self._git("rev-parse","HEAD").decode().strip(); origin=self._git("remote","get-url","origin").decode().strip()
            expanded=set(status)
            for path in tuple(status):
                parts=Path(path).parts
                expanded.update(str(Path(*parts[:n])) for n in range(1,len(parts)))
            entries={p:catalog.get("repo:"+p,{"type":"ABSENT"}) for p in sorted(expanded)}
            dirty={"status":status,"entries":entries,"indexSha":"",
                   "trackedIndexSha":hashlib.sha256(tracked).hexdigest(),"untracked":untracked,
                   "ignoredCollisions":ignored,
                   "aliases":{k[5:]:v for k,v in catalog.items() if k.startswith("repo:") and v.get("type")=="symlink"},
                   "stagedDeltaSha":hashlib.sha256(staged).hexdigest(),"unstagedDeltaSha":hashlib.sha256(unstaged).hexdigest()}
            try: props,loaded,timers,services,epoch=self._units(catalog,phase,baseline)
            except refused as exc:
                if str(exc)!="SYSTEMD_READ_GAP": raise
                props={}; loaded={}; timers={}; services={}; epoch=None; local_gaps.append("SYSTEMD_UNAVAILABLE")
            configraw=self._read(self.c["configPath"]); pinraw=self._read(self.c["pinFile"]).decode()
            protected={}
            for path,want in self.c["protected"].items():
                _need(catalog.get("repo:"+path,{}).get("sha256")==want,"PROTECTED_DRIFT",self.contracts.Refused)
                protected[path]=want
            runtime={k[5:]:v for k,v in catalog.items() if k.startswith("repo:") and
                     (k[5:].startswith(("podcast/data/","podcast/.tmp/",".tmp/")) or
                      re.match(r"^podcast/ep[^/]*(/|$)",k[5:]))}
            source,_current_rows=(self._current_source(catalog,head,phase) if phase is not None else
                                  self._candidate_source(catalog,head))
            descendant=self._git_result("merge-base","--is-ancestor",head,target,
                                        ok=(0,1)).returncode==0
            # Candidate only: the actual current tree of the observed HEAD
            # (never the prospective target tree), compared across samples.
            current_tree=(self._git("rev-parse",head+"^{tree}").decode("ascii").strip()
                          if phase is None else None)
            # Preserve the pre-first-Git index as the sample and check it once
            # more at the end; per-query checks above prevent absorbing a
            # one-time bytes or inode replacement in either complete pass.
            self._check_index_witness()
            index_path,rawindex,index_row=self._index_witness
            catalog["git:index"]={**index_row,
                "pathSha256":hashlib.sha256(str(index_path).encode()).hexdigest()}
            # Preserve explicit ABSENT versus omission for every member of the
            # closed FF metadata set.  Custody therefore archives the exact raw
            # bytes/inodes of existing refs and reflogs, not just their values.
            for key,path in self._git_metadata().items():
                if key == "git:index": continue
                row=_row(path,C)
                catalog[key]=row
            gitdir=repo/".git"
            metadata=self._git_metadata(); parent_paths={gitdir}
            for path in metadata.values():
                parent=path.parent
                while parent != gitdir.parent:
                    parent_paths.add(parent)
                    if parent == gitdir: break
                    parent=parent.parent
            for path in sorted(parent_paths,key=str):
                key="git-parent:"+str(path.relative_to(gitdir))
                row=_row(path,C)
                _need(row.get("type")=="directory","GIT_LAYOUT_UNSUPPORTED",self.contracts.Refused)
                catalog[key]=row
            dirty["indexSha"]=hashlib.sha256(rawindex).hexdigest()
            lease=self._observed_lease(phase["lease"]) if phase is not None else self._unowned_candidate_lease()
            repo_stat=os.stat(repo); sv=os.statvfs(repo)
            filesystem=(repo_stat.st_uid,repo_stat.st_dev,sv.f_bavail*sv.f_frsize)
            shared,sg=self._shared_peer(); local_gaps += sg
            after,ag=audited(props); local_gaps += ag
            identity_end={}
            try: identity_end=self._metadata()
            except Exception: local_gaps.append("METADATA_UNAVAILABLE_END")
            if identity_start and identity_end:
                _need(identity_start==identity_end==self.c["identity"],"WRONG_HOST",self.contracts.Refused)
            self._check_index_witness()
            del self._index_witness
            # The manager epoch (unique bus name) is compared across both
            # complete samples but stays OUT of the canonical Capture schema.
            return (catalog,dirty,head,origin,props,loaded,timers,services,shared,
                    identity_end or identity_start,before,after,local_gaps,configraw,pinraw,
                    protected,runtime,source,lease,filesystem,descendant,epoch,current_tree)

        first=sample(); self._root(); self._root(); second=sample(); self._root()
        # Available blocks are a capacity reading, not object identity.  Host
        # noise may consume/free blocks between the two complete passes; bind
        # the conservative minimum while still requiring filesystem uid/dev
        # and every catalog/proc/unit observation to be byte-for-byte stable.
        first_stable = list(first); second_stable = list(second)
        first_stable[19] = first[19][:2]; second_stable[19] = second[19][:2]
        _need(first_stable==second_stable,"CAPTURE_RACE",self.contracts.Refused)
        second = list(second)
        second[19] = (*second[19][:2], min(first[19][2], second[19][2]))
        (catalog,dirty,head,origin,props,loaded,timers,services,shared,identity,
         audit_before,audit_after,sample_gaps,configraw,pinraw,protected,runtime,
         source,lease,filesystem,descendant,_epoch,current_tree)=second
        self.candidate_current_tree=current_tree
        gaps.extend(sample_gaps)
        processes,kernel,cgroups=audit_after
        disk={}
        for label,key in C.PIN_KEYS.items():
            vals=re.findall(r"^Environment="+key+r"=([a-f0-9]{64})$",pinraw,re.M)
            _need(len(vals)==1,"DISK_PIN_INVALID",self.contracts.Refused); disk[label]=vals[0]
        source_ok=all(source[k] for k in ("liveCommittedExact","closureExact","observedIndexLiveExact"))
        if not source_ok: gaps.append("SOURCE_LIVE_CLOSURE_DRIFT")
        locks=[k for k,v in runtime.items() if v.get("type")=="file" and any(
            row.get("inodeKey","").endswith(":"+str(v.get("ino"))) for row in kernel)]
        coverage={k:False for k in C.COVERAGE}
        for k in ("allDirtyStagedUnstagedUntrackedIgnoredCollisions","allAliases","allRuntime",
                  "allEpisodes","sixProtected","capacitySameFilesystem"): coverage[k]=True
        audit_clean=not any(g in audit_gap_names for g in gaps)
        coverage.update(metadataFresh=bool(identity),sharedBothHosts=shared["check"]=="PASS" and
            "PEER_RECEIPT_UNAVAILABLE" not in gaps,allInstalledUnitsAndDropins=bool(props),
            rootProcFdCgroupFresh=audit_clean,allLocksAndLeases=audit_clean,
            allSourceLiveCommittedClosure=source_ok,deadlineAbsenceRecorded=bool(props),
            allLoadedPins=set(loaded)==set(C.LANES))
        repo_uid,filesystem_id,free_bytes=filesystem
        snap={"identity":identity,"shared":shared,"repo":{"head":head,"origin":origin,"root":str(repo),"uid":repo_uid,"targetIsDescendant":descendant},
              "source":source,"config":hashlib.sha256(configraw).hexdigest(),"pins":{"disk":disk,"loaded":loaded},
              "dirty":dirty,"runtime":runtime,"protected":protected,
              "units":{k:v for k,v in catalog.items() if k.startswith("unit:")},"timers":timers,"services":services,
              "writers":{"proc":processes,"cgroup":[{"groupSha":hashlib.sha256(g.encode()).hexdigest(),"pids":ps} for g,ps in cgroups.items() if ps],"gaps":[g for g in gaps if g in audit_gap_names],"locks":locks,"excludedOwnLease":lease},
              "lease":lease,"coverage":coverage,"freeBytes":free_bytes,"filesystem":filesystem_id}
        private={"aliases":{k:v for k,v in catalog.items() if v.get("type")=="symlink"},
                 "unitProperties":props,"cgroups":cgroups,"kernelLocks":kernel}
        receipt={"schema":"friday-r14-collector/v1","evidence":"NATIVE_READ_ONLY_UNREVIEWED",
                 "at":_datetime.datetime.now(_datetime.timezone.utc).isoformat(),
                 "policySha256":self.contracts.guard._digest({k:v for k,v in self.c.items() if k!="releaseRefs" and not str(k).startswith("_")}),
                 "snapshotSha256":self.contracts.guard._digest(snap),"catalogSha256":self.contracts.guard._digest({"catalog":catalog,**private}),
                 "entries":len(catalog),"contractGaps":gaps,"formal":False,"deployAllowed":False,
                 "rootAuditSamples":4,"target":target}
        return {"snapshot":snap,"private_catalog":catalog,"contract_gaps":gaps,
                "receipt":receipt,"private_observations":private}


class NativeCapture:
    """Observe the configured host and map it to the canonical Capture class."""
    def __init__(self, config, contracts, release):
        _need(type(config) is dict and type(release) is dict, "CAPTURE_CONFIG_REQUIRED",
              contracts.Refused)
        for attr in ("Capture", "Refused", "guard", "collector"):
            _need(hasattr(contracts, attr), "CANONICAL_CONTRACTS_REQUIRED", contracts.Refused)
        self._contracts = contracts
        self._config = _copy(contracts, config)
        self._release = _copy(contracts, release)
        self._baseline = _baseline(release, contracts)
        self._release_id = release.get("id") or release.get("releaseId")
        _need(type(self._release_id) is str and bool(self._release_id),
              "RELEASE_ID_REQUIRED", contracts.Refused)
        policy = {k: v for k, v in config.items() if k != "releaseRefs" and
                  not str(k).startswith("_")}
        self._policy_sha = contracts.guard._digest(policy)
        _need(self._baseline["receipt"]["policySha256"] == self._policy_sha,
              "BASELINE_POLICY_DRIFT", contracts.Refused)
        target = release.get("source", {}).get("head")
        _need(type(target) is str and _SHA40.fullmatch(target), "RELEASE_TARGET_REQUIRED",
              contracts.Refused)
        self._target = target
        self._reader = _RealReader(self._config, contracts, self._release)

    def initial_phase(self):
        return _copy(self._contracts,
                     _phase_from_document(self._baseline, self._release_id, self._contracts))

    def observe(self, phase):
        phase = _validate_phase(phase, self._release_id, self._contracts)
        try:
            actual = self._reader.read(_copy(self._contracts, phase),
                                       _copy(self._contracts, self._baseline))
        except self._contracts.Refused:
            raise
        except Exception as exc:
            raise self._contracts.Refused("CAPTURE_READ_FAILED") from exc
        # Reader output must stand on its own before phase comparison.
        cap = self._contracts.Capture(actual["snapshot"], actual["private_catalog"],
                                      actual["contract_gaps"], actual["receipt"],
                                      actual["private_observations"])
        document = _doc(self._contracts, cap)
        snap = document["snapshot"]
        observed = {"head": snap["repo"]["head"], "summary": snap["source"]}
        _need(observed == phase["source"] and snap["config"] == phase["configSha256"]
              and snap["pins"]["disk"] == phase["diskPins"]
              and snap["pins"]["loaded"] == phase["loadedPins"]
              and snap["units"] == phase["unitBytes"]
              and snap["timers"] == phase["timerState"]
              and snap["lease"] == phase["lease"], "PHASE_OBSERVATION_DRIFT",
              self._contracts.Refused)
        _need(document["receipt"]["policySha256"] == self._policy_sha and
              document["receipt"]["target"] == self._target,
              "CAPTURE_POLICY_DRIFT", self._contracts.Refused)
        # The expected subject is checked, never installed into the result.
        _need(_subject(self._contracts, document) == phase["expectedCaptureSubject"],
              "EXPECTED_CAPTURE_SUBJECT_DRIFT", self._contracts.Refused)
        return cap

    def __call__(self):
        return self.observe(self.initial_phase())

    def inspect(self, phase=None):
        """Return only public receipt/hash metadata; never catalog contents."""
        selected = self.initial_phase() if phase is None else _validate_phase(
            phase, self._release_id, self._contracts)
        # Inspection must expose truthful gaps even when they necessarily make
        # the approved semantic subject differ.  It grants no authority.
        actual = self._reader.read(_copy(self._contracts, selected),
                                   _copy(self._contracts, self._baseline))
        cap = self._contracts.Capture(actual["snapshot"], actual["private_catalog"],
                                      actual["contract_gaps"], actual["receipt"],
                                      actual["private_observations"])
        doc = _doc(self._contracts, cap)
        receipt = doc["receipt"]
        return {"schema": "friday-native-inspect/v1", "evidence": receipt["evidence"],
                "at": receipt["at"], "policySha256": receipt["policySha256"],
                "target": receipt["target"], "snapshotSha256": receipt["snapshotSha256"],
                "catalogSha256": receipt["catalogSha256"], "entries": receipt["entries"],
                "contractGaps": _copy(self._contracts, doc["contract_gaps"]),
                "formal": False, "deployAllowed": False}



# ---- First-baseline candidate (design bc90980f…, F3) --------------------------
# A private, UNREVIEWED, read-only acquisition.  It never builds a phase,
# NativeCapture, gate, backend or Permit, never approves and never points any
# release, approved file or active baseline at its output.
CANDIDATE_DIR = "candidates"
CANDIDATE_LIMIT = 64 * 1024 * 1024
_SINK_OWNER = 0          # root custody; only SYNTHETIC tests rebind it
_CANDIDATE_RESULTS = ("COMPLETE", "GAPPED", "REFUSED")


def _canonical_bytes(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True,
                      allow_nan=False).encode()


def collect_candidate(config, contracts, target):
    """Both complete whole samples, no phase/baseline, mapped through the one
    canonical Capture class.  Unrepresentable states are static refusals."""
    _need(type(config) is dict and type(target) is dict and type(target.get("target")) is dict,
          "CANDIDATE_INPUT_INVALID", contracts.Refused)
    reader = _RealReader(_copy(contracts, config), contracts, {})
    try:
        actual = reader.read_candidate(target["target"]["head"])
        cap = contracts.Capture(actual["snapshot"], actual["private_catalog"], actual["contract_gaps"],
                                actual["receipt"], actual["private_observations"])
        document = _doc(contracts, cap)
    except contracts.Refused as exc:
        reason = str(exc) if re.fullmatch(r"[A-Z][A-Z0-9_]{2,119}", str(exc)) else "CANDIDATE_REFUSED"
        return {"result": "REFUSED", "reason": reason, "document": None}
    except Exception:
        return {"result": "REFUSED", "reason": "CAPTURE_READ_FAILED", "document": None}
    snap = document["snapshot"]
    # A stable foreign writer, lock, cgroup member, active service or audit
    # gap is observed truthfully but is busy: never a completable baseline.
    operator = getattr(contracts, "operator", None); idle = getattr(operator, "_idle", None)
    if not callable(idle):
        return {"result": "REFUSED", "reason": "CANDIDATE_IDLE_CHECK_UNAVAILABLE", "document": None}
    try:
        idle(_copy(contracts, snap))
    except tuple(dict.fromkeys((contracts.Refused, getattr(operator, "Refused", contracts.Refused)))) as exc:
        reason = str(exc) if re.fullmatch(r"[A-Z][A-Z0-9_]{2,119}", str(exc)) else "CANDIDATE_BUSY"
        return {"result": "REFUSED", "reason": reason, "document": None}
    current_tree = reader.candidate_current_tree
    _need(type(current_tree) is str and _SHA40.fullmatch(current_tree) is not None, "CANDIDATE_CURRENT_TREE",
          contracts.Refused)
    complete = (not document["contract_gaps"] and all(snap["coverage"].values()) and
                all(snap["source"][k] for k in ("liveCommittedExact", "closureExact", "observedIndexLiveExact")))
    return {"result": "COMPLETE" if complete else "GAPPED", "reason": None, "document": document,
            "currentTree": current_tree}


def _sink_dir(vault_root, contracts):
    """No-follow walk to the pre-installed root-owned 0700 candidates dir."""
    refused = contracts.Refused
    path = Path(vault_root)
    _need(path.is_absolute() and str(path) == os.path.normpath(str(path)), "CANDIDATE_SINK_CUSTODY", refused)
    fd = os.open("/", os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
    try:
        for part in (*path.parts[1:], CANDIDATE_DIR):
            try:
                nxt = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=fd)
            except OSError as exc:
                raise refused("CANDIDATE_SINK_CUSTODY") from exc
            if part == CANDIDATE_DIR: vault_dev = os.fstat(fd).st_dev
            os.close(fd); fd = nxt
        st = os.fstat(fd)
        _need(stat.S_ISDIR(st.st_mode) and st.st_uid == _SINK_OWNER and stat.S_IMODE(st.st_mode) == 0o700 and
              st.st_dev == vault_dev, "CANDIDATE_SINK_CUSTODY", refused)
        return fd, (st.st_dev, st.st_ino)
    except BaseException:
        os.close(fd); raise


def _exclusive_write(dirfd, identity, name, raw, contracts):
    """Exclusive 0600 create, bounded full write, fsync file and parent, then
    readback through the same FD and an independent no-follow open."""
    refused = contracts.Refused
    _need(len(raw) <= CANDIDATE_LIMIT, "CANDIDATE_OVERSIZE", refused)
    try:
        fd = os.open(name, os.O_RDWR | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600,
                     dir_fd=dirfd)
    except FileExistsError as exc:
        raise refused("CANDIDATE_SINK_COLLISION") from exc
    except OSError as exc:
        raise refused("CANDIDATE_SINK_WRITE_FAILED") from exc
    try:
        os.fchmod(fd, 0o600); st = os.fstat(fd)
        _need(stat.S_ISREG(st.st_mode) and st.st_uid == _SINK_OWNER and stat.S_IMODE(st.st_mode) == 0o600 and
              st.st_nlink == 1 and st.st_dev == identity[0], "CANDIDATE_SINK_CUSTODY", refused)
        try:
            offset = 0
            while offset < len(raw):
                written = os.write(fd, raw[offset:offset + 1024 * 1024])
                _need(written > 0, "CANDIDATE_SINK_WRITE_FAILED", refused)
                offset += written
            os.fsync(fd); os.fsync(dirfd)
        except OSError as exc:
            raise refused("CANDIDATE_SINK_WRITE_FAILED") from exc
        _need(os.pread(fd, len(raw) + 1, 0) == raw, "CANDIDATE_SINK_READBACK", refused)
        try:
            other = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=dirfd)
        except OSError as exc:
            raise refused("CANDIDATE_SINK_READBACK") from exc
        try:
            ost = os.fstat(other)
            _need((ost.st_dev, ost.st_ino, ost.st_size, ost.st_nlink, ost.st_uid) ==
                  (st.st_dev, st.st_ino, len(raw), 1, _SINK_OWNER) and
                  os.pread(other, len(raw) + 1, 0) == raw, "CANDIDATE_SINK_READBACK", refused)
        finally:
            os.close(other)
    finally:
        os.close(fd)
    return {"name": name, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}


def seal_candidate(config, contracts, target, collected, provenance):
    """Write the private candidate (exact original five-field Capture) and its
    acquisition sidecar only into vaultRoot/candidates.  The sidecar is a
    provenance contract, NOT a sixth Capture field.  Public output carries
    hashes, the opaque ID and static status only."""
    refused = contracts.Refused
    _need(type(collected) is dict and collected.get("result") in _CANDIDATE_RESULTS, "CANDIDATE_INPUT_INVALID",
          refused)
    document = collected["document"]
    _need((document is None) == (collected["result"] == "REFUSED"), "CANDIDATE_INPUT_INVALID", refused)
    dirfd, identity = _sink_dir(config["vaultRoot"], contracts)
    try:
        candidate = "fb-" + os.urandom(16).hex()
        capture_row = semantic = current = None
        if document is not None:
            capture_row = _exclusive_write(dirfd, identity, candidate + ".capture.json",
                                           _canonical_bytes(document), contracts)
            semantic = hashlib.sha256(contracts.guard._semantic(document).encode()).hexdigest()
            snap = document["snapshot"]
            current = {"head": snap["repo"]["head"], "tree": collected["currentTree"],
                       "indexSha": snap["dirty"]["indexSha"],
                       "trackedIndexSha": snap["dirty"]["trackedIndexSha"], "source": _copy(contracts, snap["source"]),
                       "receiptTarget": document["receipt"]["target"], "contractGaps": list(document["contract_gaps"])}
        sidecar = {"schema": "friday-native-first-baseline-candidate/v1", "candidate": candidate,
                   "review": "UNREVIEWED", "approved": False, "formal": False, "deployAllowed": False,
                   "result": collected["result"], "reason": collected["reason"], "capture": capture_row,
                   "semanticSha256": semantic, "current": current,
                   "input": {"path": target["path"], "rawSha256": target["rawSha256"], "bytes": target["bytes"],
                             "witness": list(target["witness"]), "target": _copy(contracts, target["target"])},
                   "provenance": _copy(contracts, provenance)}
        side_row = _exclusive_write(dirfd, identity, candidate + ".sidecar.json", _canonical_bytes(sidecar),
                                    contracts)
        # The namespace must still be the same directory (no parent swap).
        again, again_identity = _sink_dir(config["vaultRoot"], contracts)
        os.close(again)
        _need(again_identity == identity, "CANDIDATE_SINK_CUSTODY", refused)
    finally:
        os.close(dirfd)
    return {"status": "BLOCKED" if collected["result"] == "REFUSED" else "CANDIDATE_UNREVIEWED",
            "reason": collected["reason"], "candidate": candidate, "result": collected["result"],
            "review": "UNREVIEWED", "semanticSha256": semantic,
            "captureSha256": None if capture_row is None else capture_row["sha256"],
            "sidecarSha256": side_row["sha256"],
            "contractGaps": [] if document is None else list(document["contract_gaps"]),
            "formal": False, "deployAllowed": False}
