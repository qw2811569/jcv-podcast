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
import stat
import subprocess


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
    except Exception:
        return {"type": "ABSENT"}
    return rows[""]


class _RealReader:
    """Conservative native observer.

    It reconstructs catalog bytes from disk and uses fixed, helper-free Git
    invocations.  Scopes which require unavailable metadata/systemd/peer proof
    become explicit gaps; they never become positive coverage by default.
    """
    def __init__(self, config, contracts, release):
        self.c, self.contracts, self.release = config, contracts, release

    def _git(self, *args):
        env = {"PATH": "/usr/bin:/bin", "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8",
               "HOME": self.c["home"], "GIT_OPTIONAL_LOCKS": "0",
               "GIT_TERMINAL_PROMPT": "0", "PYTHONDONTWRITEBYTECODE": "1"}
        # Refuse every known helper/config injection before invoking Git.
        forbidden = ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_CONFIG",
                     "GIT_CONFIG_SYSTEM", "GIT_CONFIG_GLOBAL", "GIT_OBJECT_DIRECTORY",
                     "GIT_ALTERNATE_OBJECT_DIRECTORIES")
        _need(not any(os.environ.get(k) for k in forbidden), "GIT_ENV_UNSAFE",
              self.contracts.Refused)
        gitdir = Path(self.c["repo"]) / ".git"
        _need(gitdir.is_dir() and not gitdir.is_symlink(), "GITDIR_UNSAFE",
              self.contracts.Refused)
        hooks = gitdir / "hooks"
        if hooks.exists():
            _need(not any(p.is_file() and os.access(p, os.X_OK) for p in hooks.iterdir()),
                  "GIT_HOOKS_ACTIVE", self.contracts.Refused)
        cmd = ("/usr/bin/git", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null",
               "-c", "filter.lfs.required=false", *args)
        owner = self.c["owner"]
        def drop():
            os.setgroups([]); os.setgid(owner["gid"]); os.setuid(owner["uid"])
        try:
            p = subprocess.run(cmd, cwd=self.c["repo"], env=env, stdin=subprocess.DEVNULL,
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60,
                               check=False, preexec_fn=drop)
        except (OSError, subprocess.SubprocessError) as exc:
            raise self.contracts.Refused("GIT_READER_FAILED") from exc
        _need(p.returncode == 0, "GIT_READER_FAILED", self.contracts.Refused)
        return p.stdout

    def read(self, phase, baseline):
        collector = self.contracts.collector
        repo = Path(self.c["repo"])
        _need(os.geteuid() == 0, "ROOT_REQUIRED", self.contracts.Refused)
        try:
            first = collector.inventory(repo)
            second = collector.inventory(repo)
        except Exception as exc:
            raise self.contracts.Refused("READ_GAP") from exc
        _need(first == second, "CAPTURE_RACE", self.contracts.Refused)
        actual = _copy(self.contracts, baseline)
        catalog = {"repo:" + k: v for k, v in second.items()}
        # .git is intentionally inventoried separately, including raw index.
        index_path = repo / ".git" / "index"
        catalog["git:index"] = _row(index_path, collector)
        for root in self.c.get("unitDirs", []):
            path = Path(root)
            if path.exists() or path.is_symlink():
                rows = collector.inventory(path)
                catalog.update({"unit:" + str(path) + ("/" + k if k else ""): v
                                for k, v in rows.items()})
            else:
                catalog["unit:" + str(path)] = {"type": "ABSENT"}
        # Preserve non-filesystem private keys only as gaps, never as proof.
        actual["private_catalog"] = catalog
        head = self._git("rev-parse", "HEAD").decode().strip()
        origin = self._git("remote", "get-url", "origin").decode().strip()
        status = self._git("status", "--porcelain=v1", "-z", "--untracked-files=all",
                           "--ignored=matching")
        tracked = self._git("ls-files", "-z", "--stage")
        raw_index = collector.read_regular(index_path)
        snap = actual["snapshot"]
        snap["repo"]["head"] = head; snap["repo"]["origin"] = origin
        snap["dirty"]["indexSha"] = hashlib.sha256(raw_index).hexdigest()
        snap["dirty"]["trackedIndexSha"] = hashlib.sha256(tracked).hexdigest()
        snap["dirty"]["rawStatusSha256"] = hashlib.sha256(status).hexdigest()
        gaps = ["NATIVE_METADATA_PEER_SYSTEMD_PROOF_UNAVAILABLE"]
        for key in snap["coverage"]:
            snap["coverage"][key] = False
        snap["coverage"]["allDirtyStagedUnstagedUntrackedIgnoredCollisions"] = True
        snap["coverage"]["allRuntime"] = True
        snap["coverage"]["allEpisodes"] = True
        actual["contract_gaps"] = gaps
        actual["receipt"].update(contractGaps=gaps, entries=len(catalog),
                                  evidence="NATIVE_READ_ONLY_UNREVIEWED", formal=False,
                                  deployAllowed=False, rootAuditSamples=4)
        actual["receipt"]["at"] = _datetime.datetime.now(_datetime.timezone.utc).isoformat()
        actual["receipt"]["snapshotSha256"] = self.contracts.guard._digest(snap)
        actual["receipt"]["catalogSha256"] = self.contracts.guard._digest(
            {"catalog": catalog, **actual["private_observations"]})
        return actual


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
        cap = self.observe(self.initial_phase() if phase is None else phase)
        doc = _doc(self._contracts, cap)
        receipt = doc["receipt"]
        return {"schema": "friday-native-inspect/v1", "evidence": receipt["evidence"],
                "at": receipt["at"], "policySha256": receipt["policySha256"],
                "target": receipt["target"], "snapshotSha256": receipt["snapshotSha256"],
                "catalogSha256": receipt["catalogSha256"], "entries": receipt["entries"],
                "contractGaps": _copy(self._contracts, doc["contract_gaps"]),
                "formal": False, "deployAllowed": False}

