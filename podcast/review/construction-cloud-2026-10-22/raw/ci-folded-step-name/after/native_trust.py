"""Root-custodied release evidence verification for the native Friday operator.

This module deliberately contains no deployment mechanism.  It turns an exact,
independently-owned host policy and release descriptor into data, and only then
into the already canonical R13 ``Permit`` supplied by the composition root.
"""
from __future__ import annotations

import copy
import datetime as _datetime
import hashlib
import json
import math
import os
from pathlib import Path
import re
import stat
import subprocess
import tarfile
import time


HOST_CONFIG_PATH = "/etc/jcv-podcast/friday-host.json"
MAX_DOCUMENT = 64 * 1024 * 1024
MAX_ARTIFACT = 1024 * 1024 * 1024
SHA64 = re.compile(r"[0-9a-f]{64}\Z")
SHA40 = re.compile(r"[0-9a-f]{40}\Z")
SAFE_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}\Z")
HOST_KEYS = set("schema repo home owner identity origin shared sharedHelper peerReceipt peerMaxAgeSec unitDirs unitInstallDir pinFile configPath producer markerPath protected aliases vaultRoot releaseRefs".split())
RELEASE_KEYS = set("schema id scope notBeforeUtc notAfterUtc permitTtlSec hostConfigSha256 planFileSha256 planDigest reviewedPlanRef baselineRef baselineSemanticSha256 source targetConfigRef unitRefs ci reviews recovery".split())
REF_KEYS = {"path", "bytes", "sha256"}
SOURCE_KEYS = set("head tree artifactRef manifestRef pins exports rows nativeRows sourceManifestRef".split())
CI_KEYS = set("runRefs jobRefs checkoutRefs treeRefs logRefs workflowRefs requiredJobs requiredCommands pythonCounts allowedSkipCase".split())
REVIEW_KEYS = set("subjectRef aggregateRef reportRefs launcherRefs rawReportRefs appDeltaRefs".split())
RECOVERY_KEYS = {"allowed", "notAfterUtc", "scope"}
UNITS = {"jcv-podcast-friday-cards-deadline.timer", "jcv-podcast-biaotai-preview.timer", "jcv-podcast-postclose.timer"}
REQUIRED_SUITES = {"test:ci", "test:friday-cards", "test:bug45", "operator"}
REQUIRED_JOBS = {"fast", "friday-cards", "bug45", "friday-operator"}
REQUIRED_COMMANDS = {"npm run -s test:ci", "npm run -s test:friday-cards",
                     "npm run -s test:bug45",
                     "python3 -I -B scripts/friday-operator/run-checks.py",
                     *{"python3 -I -B scripts/friday-operator/test_native_" + name + ".py"
                       for name in ("trust", "capture", "transaction", "adapter", "systemd", "ci",
                                    # A4/C1 complete portable native boundary suites (root workflow f8c8ebab…).
                                    "owned_lease", "owner_observer", "backup_streaming", "ff_canonical",
                                    "git_ff", "git_undo", "marker_git", "restore_canonical",
                                    "typed_restore_canonical")}}
ALLOWED_SKIP = "真EP63唯讀143來源/73176335bytes與工具樹可digest，原件SHA前後相同"
ALLOWED_SKIP_GUARD = "!process.env.EP65_FLOW_REAL_EP63_ROOT"
SOURCE_MANIFEST_SHA256 = "6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae"
M1_FAST_SHA256 = "a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99"
SKIP_GUARD_ROW = ("podcast/tools/ep65-flow.test.mjs",
                  "148e924fee0fc15ad9b65d442a45c2933d41eeb70f3432911e28298336764f83")
P3_ORIGIN = "https://github.com/qw2811569/jcv-podcast.git"
# First-baseline candidate acquisition (design bc90980f…): a fixed vault
# namespace that no approved Ref may ever point into, and one root-installed
# prospective-target input leaf.  Neither is release or plan approval.
CANDIDATE_DIR = "candidates"
FIRST_BASELINE_INPUT = "first-baseline-input.json"
_CANDIDATE_OWNER = 0     # root custody; only SYNTHETIC tests rebind it
# Staging service prep journal (design 8cc8d0b2…, F5): root-only private
# records that no normal release Ref consumer may read as evidence.
PREP_DIR = "staging-service-prep"


def _refused(contracts, code):
    raise contracts.Refused(code)


def _need(ok, contracts, code):
    if not ok:
        _refused(contracts, code)


def _encode(value, contracts):
    try:
        # guard encoding is authoritative, including ensure_ascii behaviour.
        copied = contracts.guard._copy(value)
        return json.dumps(copied, sort_keys=True, separators=(",", ":"),
                          ensure_ascii=True, allow_nan=False).encode()
    except (TypeError, ValueError, OverflowError, RecursionError):
        _refused(contracts, "INVALID_JSON_SCOPE")


def _digest(value, contracts):
    return contracts.guard._digest(value)


def _strict_json(raw, contracts):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            _need(type(key) is str and key not in result, contracts, "DUPLICATE_JSON_KEY")
            result[key] = value
        return result
    try:
        value = json.loads(raw, object_pairs_hook=unique,
                           parse_constant=lambda _x: _refused(contracts, "NONFINITE_JSON"))
        _encode(value, contracts)
        return value
    except contracts.Refused:
        raise
    except (UnicodeError, ValueError, TypeError, RecursionError, OverflowError):
        _refused(contracts, "INVALID_JSON")


def _utc(value, contracts, code="UTC_TIMESTAMP_INVALID"):
    _need(type(value) is str and value.endswith("Z"), contracts, code)
    try:
        parsed = _datetime.datetime.fromisoformat(value[:-1] + "+00:00")
    except ValueError:
        _refused(contracts, code)
    _need(parsed.tzinfo is not None, contracts, code)
    return parsed.timestamp()


def _absolute(value, contracts):
    _need(type(value) is str and value.startswith("/") and "\0" not in value,
          contracts, "ABSOLUTE_PATH_REQUIRED")
    path = Path(value)
    _need(str(path) == value and not any(p in ("", ".", "..") for p in path.parts[1:]),
          contracts, "PATH_ALIAS")
    return path


def _safe_rel(value, contracts):
    _need(type(value) is str and value and not value.startswith("/") and "\\" not in value
          and not any(ord(c) < 32 for c in value), contracts, "UNSAFE_RELATIVE_PATH")
    _need(all(p not in ("", ".", "..") for p in value.split("/")), contracts,
          "UNSAFE_RELATIVE_PATH")
    return value


def _secure_parents(path, contracts, *, include=True):
    nodes = [path, *path.parents] if include else list(path.parents)
    for node in nodes:
        try:
            st = os.lstat(node)
        except OSError:
            _refused(contracts, "CUSTODY_PATH_MISSING")
        _need(not stat.S_ISLNK(st.st_mode), contracts, "CUSTODY_SYMLINK")
        _need(st.st_uid == 0 and not (st.st_mode & 0o022), contracts, "CUSTODY_WRITABLE_OR_NOT_ROOT")


def _physical_owner_dir(path, owner, contracts):
    """Validate an owner directory without following any component symlink."""
    path = _absolute(str(path), contracts)
    for node in reversed((path, *path.parents)):
        try:
            current = os.lstat(node)
        except OSError:
            _refused(contracts, "HOST_OWNER_PATH_MISSING")
        _need(not stat.S_ISLNK(current.st_mode), contracts, "HOST_OWNER_PATH_SYMLINK")
    _need(stat.S_ISDIR(current.st_mode) and current.st_uid == owner["uid"] and
          current.st_gid == owner["gid"], contracts, "HOST_OWNER_PATH_INVALID")
    return path


def _open_regular(path, contracts, *, expected=None, maximum=MAX_DOCUMENT):
    path = _absolute(str(path), contracts)
    if expected is not None:
        _need(set(expected) == REF_KEYS and type(expected["bytes"]) is int and
              expected["bytes"] >= 0 and SHA64.fullmatch(expected["sha256"] or "") and
              expected["path"] == str(path), contracts, "REF_SCHEMA")
    _secure_parents(path, contracts, include=False)
    directory = os.open("/", os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
    fd = None
    try:
        for component in path.parts[1:-1]:
            nxt = os.open(component, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC,
                          dir_fd=directory)
            os.close(directory)
            directory = nxt
        fd = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC,
                     dir_fd=directory)
        before = os.fstat(fd)
        _need(stat.S_ISREG(before.st_mode) and before.st_uid == 0 and
              not (before.st_mode & 0o022), contracts, "CUSTODY_FILE_INVALID")
        _need(before.st_size <= maximum, contracts, "CUSTODY_FILE_OVERSIZE")
    except contracts.Refused:
        if fd is not None:
            os.close(fd)
        raise
    except OSError:
        if fd is not None:
            os.close(fd)
        _refused(contracts, "CUSTODY_READ_FAILED")
    finally:
        os.close(directory)
    if expected is not None:
        if before.st_size != expected["bytes"]:
            os.close(fd)
            _refused(contracts, "REF_DRIFT")
    witness = (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns,
               before.st_mode, before.st_uid, before.st_gid)
    return os.fdopen(fd, "rb"), witness


def _read_regular(path, contracts, *, expected=None):
    stream, witness = _open_regular(path, contracts, expected=expected)
    with stream:
        raw = stream.read(MAX_DOCUMENT + 1)
        after = os.fstat(stream.fileno())
    _need(witness == (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns,
                      after.st_mode, after.st_uid, after.st_gid), contracts, "CUSTODY_READ_RACE")
    if expected is not None:
        _need(len(raw) == expected["bytes"] and hashlib.sha256(raw).hexdigest() == expected["sha256"],
              contracts, "REF_DRIFT")
    return raw, witness


class _Custodied(dict):
    """Data receiver with non-serialised read witnesses."""
    def __deepcopy__(self, memo):
        result = type(self)(copy.deepcopy(dict(self), memo))
        result._private = copy.deepcopy(self._private, memo)
        return result


def _policy(config, contracts):
    value = copy.deepcopy(dict(config))
    value.pop("releaseRefs", None)
    return value


class _CapturePolicy(dict):
    """Capture-only host policy receiver.  Deliberately NOT ``_Custodied``:
    verify_release, derive_request and TrustedGate refuse it by type."""
    def __deepcopy__(self, memo):
        result = type(self)(copy.deepcopy(dict(self), memo))
        result._private = copy.deepcopy(self._private, memo)
        return result


def _host_document(contracts):
    """Shared strict host-policy read; releaseRefs must be a dict whose
    entries are each valid, but emptiness is decided by the receiver."""
    raw, witness = _read_regular(Path(HOST_CONFIG_PATH), contracts)
    doc = _strict_json(raw, contracts)
    _need(type(doc) is dict and set(doc) == HOST_KEYS and doc["schema"] == "friday-native-host/v1",
          contracts, "HOST_CONFIG_SCHEMA")
    for name in ("repo", "home", "unitInstallDir", "pinFile", "configPath", "markerPath", "vaultRoot"):
        _absolute(doc[name], contracts)
    owner = doc["owner"]
    _need(type(owner) is dict and set(owner) == {"name", "uid", "gid"} and
          type(owner["name"]) is str and owner["name"] and type(owner["uid"]) is int and
          type(owner["gid"]) is int and owner["uid"] > 0 and owner["gid"] > 0,
          contracts, "HOST_OWNER_INVALID")
    _need(type(doc["unitDirs"]) is list and doc["unitDirs"] and len(set(doc["unitDirs"])) == len(doc["unitDirs"]),
          contracts, "HOST_UNIT_DIRS_INVALID")
    for item in doc["unitDirs"] + doc["aliases"]:
        _absolute(item, contracts)
    _need(type(doc["aliases"]) is list and len(set(doc["aliases"])) == len(doc["aliases"]),
          contracts, "HOST_ALIASES_INVALID")
    _need(doc["origin"] == P3_ORIGIN, contracts, "HOST_ORIGIN_INVALID")
    _need(type(doc["identity"]) is dict and set(doc["identity"]) == {"name", "project", "instanceId"}
          and all(type(x) is str and x for x in doc["identity"].values()), contracts, "HOST_IDENTITY_INVALID")
    _need(type(doc["shared"]) is dict and set(doc["shared"]) == {"revision", "stateSha256"}
          and type(doc["shared"]["revision"]) is int and doc["shared"]["revision"] > 0 and
          SHA64.fullmatch(doc["shared"]["stateSha256"] or ""), contracts, "HOST_SHARED_INVALID")
    _need(type(doc["peerMaxAgeSec"]) is int and not isinstance(doc["peerMaxAgeSec"], bool)
          and 0 < doc["peerMaxAgeSec"] <= 86400, contracts, "HOST_PEER_AGE_INVALID")
    _need(type(doc["protected"]) is dict and len(doc["protected"]) == 6 and
          all(_safe_rel(k, contracts) and SHA64.fullmatch(v or "") for k, v in doc["protected"].items()),
          contracts, "HOST_PROTECTED_INVALID")
    _need(type(doc["releaseRefs"]) is dict, contracts, "HOST_RELEASE_REFS_INVALID")
    for rid, ref in doc["releaseRefs"].items():
        _need(SAFE_ID.fullmatch(rid or "") is not None, contracts, "RELEASE_ID_INVALID")
        _need(not _in_candidates(_validate_ref(ref, Path(doc["vaultRoot"]), contracts), doc["vaultRoot"]),
              contracts, "RELEASE_REF_CANDIDATE_NAMESPACE")
    for name in ("sharedHelper", "peerReceipt"):
        _validate_ref(doc[name], None, contracts)
    _need(type(doc["producer"]) is dict and set(doc["producer"]) == REF_KEYS,
          contracts, "HOST_PRODUCER_INVALID")
    expected_producer = str(Path(doc["repo"]) / "podcast/.tmp/post-close/producer.lock")
    _need(doc["producer"]["path"] == expected_producer and
          doc["markerPath"] == str(Path(doc["repo"]) / "podcast/data/.production-tick.lock"),
          contracts, "HOST_LOCK_PATH_INVALID")
    vault = Path(doc["vaultRoot"])
    _secure_parents(vault, contracts)
    vst = os.lstat(vault)
    _need(stat.S_ISDIR(vst.st_mode) and stat.S_IMODE(vst.st_mode) == 0o700,
          contracts, "VAULT_CUSTODY_INVALID")
    _physical_owner_dir(doc["repo"], owner, contracts)
    _physical_owner_dir(doc["home"], owner, contracts)
    scopes = [Path(doc["repo"]), Path(doc["home"]), Path(doc["unitInstallDir"]),
              Path(doc["pinFile"]), Path(doc["configPath"]), *map(Path, doc["aliases"])]
    _need(all(vault != p and vault not in p.parents and p not in vault.parents for p in scopes),
          contracts, "VAULT_SCOPE_OVERLAP")
    _need(os.stat(vault).st_dev == os.stat(doc["repo"]).st_dev, contracts, "VAULT_FILESYSTEM_MISMATCH")
    private = {"path": HOST_CONFIG_PATH, "rawSha256": hashlib.sha256(raw).hexdigest(),
               "witness": witness, "policySha256": _digest(_policy(doc, contracts), contracts)}
    return doc, private


def load_host_config(*, contracts):
    """Read the sole host policy path through root-owned, no-follow custody."""
    doc, private = _host_document(contracts)
    _need(doc["releaseRefs"], contracts, "HOST_RELEASE_REFS_INVALID")
    result = _Custodied(copy.deepcopy(doc))
    result._private = private
    return copy.deepcopy(result)


def load_capture_host_policy(*, contracts):
    """The same strict host policy for the fixed first-baseline candidate
    inspect only; an empty releaseRefs index is allowed here and nowhere
    else.  The capture-only vault namespace must already be installed by
    root (no mkdir), physical, root-owned 0700 and on the vault filesystem,
    and may not overlap any product scope."""
    doc, private = _host_document(contracts)
    vault = Path(doc["vaultRoot"]); candidates = vault / CANDIDATE_DIR
    try:
        cst = os.lstat(candidates)
    except OSError:
        _refused(contracts, "CANDIDATE_SINK_NOT_PROVISIONED")
    _need(stat.S_ISDIR(cst.st_mode) and not stat.S_ISLNK(cst.st_mode) and cst.st_uid == _CANDIDATE_OWNER and
          stat.S_IMODE(cst.st_mode) == 0o700 and cst.st_dev == os.lstat(vault).st_dev,
          contracts, "CANDIDATE_SINK_CUSTODY")
    scopes = [Path(doc["repo"]), Path(doc["home"]), Path(doc["unitInstallDir"]), Path(doc["pinFile"]),
              Path(doc["configPath"]), Path(doc["markerPath"]), *map(Path, doc["unitDirs"]),
              *map(Path, doc["aliases"])]
    _need(all(candidates != p and candidates not in p.parents and p not in candidates.parents
              for p in scopes), contracts, "CANDIDATE_SCOPE_OVERLAP")
    result = _CapturePolicy(copy.deepcopy(doc))
    result._private = private
    return copy.deepcopy(result)


def recheck_capture_policy(policy, *, contracts):
    """Re-read the raw host index and stable policy before the private sink."""
    _need(type(policy) is _CapturePolicy and hasattr(policy, "_private"), contracts,
          "CAPTURE_POLICY_RECEIVER_REQUIRED")
    raw, witness = _read_regular(Path(policy._private["path"]), contracts)
    _need(hashlib.sha256(raw).hexdigest() == policy._private["rawSha256"] and
          witness == policy._private["witness"] and
          _digest(_policy(dict(policy), contracts), contracts) == policy._private["policySha256"],
          contracts, "HOST_CONFIG_DRIFT")


def _in_candidates(path, vault):
    candidates = Path(vault) / CANDIDATE_DIR
    return path == candidates or candidates in Path(path).parents


def first_baseline_input(policy, *, contracts):
    """Read the root-installed prospective target (never caller-supplied) and
    prove it is an existing local commit whose tree is exactly the stated one.
    It authorises nothing: no source, plan or release approval."""
    _need(type(policy) is _CapturePolicy and hasattr(policy, "_private"), contracts,
          "CAPTURE_POLICY_RECEIVER_REQUIRED")
    path = Path(policy["vaultRoot"]) / FIRST_BASELINE_INPUT
    raw, witness = _read_regular(path, contracts)
    doc = _strict_json(raw, contracts)
    _need(type(doc) is dict and set(doc) == {"schema", "target"} and
          doc["schema"] == "friday-native-first-baseline-input/v1" and type(doc["target"]) is dict and
          set(doc["target"]) == {"head", "tree"} and
          all(type(v) is str and SHA40.fullmatch(v) for v in doc["target"].values()),
          contracts, "FIRST_BASELINE_INPUT_SCHEMA")
    _verify_git_target(Path(policy["repo"]), policy["owner"], doc["target"], policy["home"], contracts)
    return {"path": str(path), "rawSha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw),
            "witness": list(witness), "target": dict(doc["target"])}


def recheck_first_baseline_input(policy, value, *, contracts):
    _need(type(policy) is _CapturePolicy, contracts, "CAPTURE_POLICY_RECEIVER_REQUIRED")
    raw, witness = _read_regular(Path(policy["vaultRoot"]) / FIRST_BASELINE_INPUT, contracts)
    _need(hashlib.sha256(raw).hexdigest() == value["rawSha256"] and list(witness) == value["witness"],
          contracts, "FIRST_BASELINE_INPUT_DRIFT")


def _validate_ref(ref, vault, contracts):
    _need(type(ref) is dict and set(ref) == REF_KEYS and type(ref["bytes"]) is int and
          ref["bytes"] >= 0 and ref["bytes"] <= MAX_DOCUMENT and
          SHA64.fullmatch(ref["sha256"] or "") is not None, contracts, "REF_SCHEMA")
    path = _absolute(ref["path"], contracts)
    if vault is not None:
        try:
            relative = path.relative_to(vault)
        except ValueError:
            _refused(contracts, "REF_OUTSIDE_VAULT")
        _need(path != vault, contracts, "REF_OUTSIDE_VAULT")
        _need(relative.parts[0] != PREP_DIR, contracts, "REF_PREP_NAMESPACE")
    return path


def _validate_artifact_ref(ref, vault, contracts):
    _need(type(ref) is dict and set(ref) == REF_KEYS and type(ref["bytes"]) is int and
          not isinstance(ref["bytes"], bool) and 0 < ref["bytes"] <= MAX_ARTIFACT and
          SHA64.fullmatch(ref["sha256"] or ""), contracts, "ARTIFACT_REF_SCHEMA")
    path = _absolute(ref["path"], contracts)
    try:
        relative = path.relative_to(vault)
    except ValueError:
        _refused(contracts, "REF_OUTSIDE_VAULT")
    _need(path != vault, contracts, "REF_OUTSIDE_VAULT")
    _need(relative.parts[0] != PREP_DIR, contracts, "REF_PREP_NAMESPACE")
    return path


def _read_ref(ref, vault, contracts, observed):
    path = _validate_ref(ref, vault, contracts)
    raw, witness = _read_regular(path, contracts, expected=ref)
    key = str(path)
    frozen = (copy.deepcopy(ref), witness)
    _need(key not in observed or observed[key] == frozen, contracts, "REF_SUBSTITUTION")
    observed[key] = frozen
    return raw


def _doc_ref(ref, vault, contracts, observed):
    value = _strict_json(_read_ref(ref, vault, contracts, observed), contracts)
    _need(type(value) is dict, contracts, "REF_JSON_OBJECT_REQUIRED")
    return value


def _plan_data(plan, contracts):
    _need(isinstance(plan, contracts.Plan), contracts, "PLAN_TYPE")
    fields = tuple(getattr(plan, "__dataclass_fields__", {}).keys())
    _need(fields, contracts, "PLAN_SCHEMA")
    result = {}
    for key in fields:
        value = getattr(plan, key)
        result[key] = list(value) if key == "changed_paths" else copy.deepcopy(value)
    _encode(result, contracts)
    _need(type(result.get("backup_upper_bytes")) is int and result["backup_upper_bytes"] >= 0 and
          type(result.get("deadline_enabled")) is bool and type(result.get("deadline_active")) is bool,
          contracts, "PLAN_FIELD_TYPE")
    _need(type(result.get("changed_paths")) is list and len(result["changed_paths"]) == len(set(result["changed_paths"]))
          and all(_safe_rel(p, contracts) for p in result["changed_paths"]), contracts, "PLAN_CHANGED_PATHS")
    _need(type(result.get("unit_shas")) is dict and set(result["unit_shas"]) == UNITS and
          all(SHA64.fullmatch(v or "") for v in result["unit_shas"].values()), contracts, "PLAN_UNITS")
    for key in ("package_sha", "operator_sha", "reviewed_plan_sha", "target_config"):
        _need(SHA64.fullmatch(result.get(key, "")) is not None, contracts, "PLAN_SHA")
    _need(SHA40.fullmatch(result.get("target", "")) is not None, contracts, "PLAN_TARGET")
    return result


def _plan_envelope(raw, release_id, contracts):
    envelope = _strict_json(raw, contracts)
    _need(type(envelope) is dict and set(envelope) == {"release", "plan"} and
          envelope["release"] == release_id and type(envelope["plan"]) is dict,
          contracts, "PLAN_ENVELOPE_INVALID")
    try:
        supplied = copy.deepcopy(envelope["plan"])
        supplied["changed_paths"] = tuple(supplied["changed_paths"])
        normalized = _plan_data(contracts.Plan(**supplied), contracts)
    except contracts.Refused:
        raise
    except (TypeError, KeyError):
        _refused(contracts, "PLAN_SCHEMA")
    _need(normalized == envelope["plan"], contracts, "PLAN_DIGEST_MISMATCH")
    return normalized


def _rows(rows, contracts):
    _need(type(rows) is list and rows, contracts, "SOURCE_ROWS_EMPTY")
    result = {}
    for row in rows:
        _need(type(row) is dict and set(row) == {"path", "bytes", "sha256", "mode", "type", "blob"},
              contracts, "SOURCE_ROW_SCHEMA")
        path = _safe_rel(row["path"], contracts)
        _need(path not in result and type(row["bytes"]) is int and not isinstance(row["bytes"], bool)
              and row["bytes"] >= 0 and SHA64.fullmatch(row["sha256"] or "") and
              ((row["mode"] in ("100644", "100755") and row["type"] == "blob") or
               (row["mode"] == "120000" and row["type"] == "blob")) and
              SHA40.fullmatch(row["blob"] or ""), contracts, "SOURCE_ROW_INVALID")
        result[path] = row
    return result


def _verify_artifact(ref, vault, rows, contracts, observed):
    """Stream a root-custodied git archive; never materialise its 266MB body."""
    path = _validate_artifact_ref(ref, vault, contracts)
    stream, witness = _open_regular(path, contracts, expected=ref, maximum=MAX_ARTIFACT)
    digest, count, seen = hashlib.sha256(), 0, set()
    class HashingReader:
        def read(self, size=-1):
            nonlocal count
            data = stream.read(size)
            digest.update(data); count += len(data)
            return data
        def readable(self): return True
    try:
        with tarfile.open(fileobj=HashingReader(), mode="r|gz") as archive:
            for member in archive:
                name = member.name[:-1] if member.name.endswith("/") else member.name
                _safe_rel(name, contracts)
                _need(not member.isdev() and not member.isfifo() and not member.issparse() and
                      not member.islnk(), contracts, "ARTIFACT_SPECIAL_MEMBER")
                if member.isdir():
                    continue
                _need(name in rows and name not in seen and (member.isfile() or member.issym()),
                      contracts, "ARTIFACT_EXTRA_OR_DUPLICATE")
                row = rows[name]
                if member.issym():
                    raw = member.linkname.encode("utf-8")
                    _need(row["mode"] == "120000", contracts, "ARTIFACT_MODE_MISMATCH")
                else:
                    _need(member.size == row["bytes"] and member.size <= MAX_DOCUMENT,
                          contracts, "ARTIFACT_MEMBER_SIZE")
                    extracted = archive.extractfile(member)
                    _need(extracted is not None, contracts, "ARTIFACT_MEMBER_READ")
                    raw = extracted.read(row["bytes"] + 1)
                    _need(len(raw) == row["bytes"], contracts, "ARTIFACT_MEMBER_SIZE")
                    expected_mode = "100755" if member.mode & 0o111 else "100644"
                    _need(row["mode"] == expected_mode, contracts, "ARTIFACT_MODE_MISMATCH")
                blob = hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()
                _need(len(raw) == row["bytes"] and hashlib.sha256(raw).hexdigest() == row["sha256"]
                      and blob == row["blob"], contracts, "ARTIFACT_CONTENT_MISMATCH")
                seen.add(name)
        # tarfile may stop at the end marker before consuming gzip trailer.
        while True:
            chunk = stream.read(1024 * 1024)
            if not chunk: break
            digest.update(chunk); count += len(chunk)
        after = os.fstat(stream.fileno())
    except contracts.Refused:
        raise
    except (OSError, tarfile.TarError, UnicodeError):
        _refused(contracts, "ARTIFACT_INVALID")
    finally:
        stream.close()
    _need(seen == set(rows), contracts, "ARTIFACT_INCOMPLETE")
    _need(count == ref["bytes"] and digest.hexdigest() == ref["sha256"] and
          witness == (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns,
                      after.st_mode, after.st_uid, after.st_gid), contracts, "ARTIFACT_REF_DRIFT")
    key = str(path); frozen = (copy.deepcopy(ref), witness)
    _need(key not in observed or observed[key] == frozen, contracts, "REF_SUBSTITUTION")
    observed[key] = frozen


def _verify_source_row_bindings(rows, native, manifest_ref, contracts):
    """Bind both approved projections to the exact full artifact rows."""
    _need(set(native) <= set(rows) and all(native[path] == rows[path] for path in native),
          contracts, "NATIVE_CLOSURE_NOT_IN_SOURCE")
    manifest = rows.get("deploy/vm-runtime-manifest.json")
    _need(type(manifest_ref) is dict and set(manifest_ref) == REF_KEYS and
          manifest is not None and manifest["mode"] == "100644" and manifest["type"] == "blob" and
          manifest_ref.get("bytes") == manifest["bytes"] and
          manifest_ref.get("sha256") == manifest["sha256"], contracts,
          "RUNTIME_MANIFEST_ARTIFACT_MISMATCH")


def _pure_git_preflight(repo, home, contracts):
    """Reject helper-capable Git state using only no-follow filesystem reads."""
    forbidden_env = ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_CONFIG",
                     "GIT_CONFIG_COUNT", "GIT_CONFIG_SYSTEM", "GIT_CONFIG_GLOBAL",
                     "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES",
                     "GIT_COMMON_DIR", "GIT_CEILING_DIRECTORIES", "GIT_EXEC_PATH",
                     "GIT_EXTERNAL_DIFF", "GIT_SSH", "GIT_SSH_COMMAND", "GIT_ASKPASS")
    _need(not any(os.environ.get(key) for key in forbidden_env), contracts, "GIT_ENV_UNSAFE")
    gitdir = repo / ".git"
    try:
        gst = os.lstat(gitdir)
    except OSError:
        _refused(contracts, "GITDIR_UNSAFE")
    _need(stat.S_ISDIR(gst.st_mode) and not stat.S_ISLNK(gst.st_mode), contracts, "GITDIR_UNSAFE")
    for special, code in ((gitdir / "objects/info/alternates", "GIT_ALTERNATES_UNSAFE"),
                          (gitdir / "index", "GIT_INDEX_UNSAFE")):
        try:
            special_stat = os.lstat(special)
        except FileNotFoundError:
            continue
        except OSError:
            _refused(contracts, code)
        if special.name == "alternates":
            _refused(contracts, code)
        _need(stat.S_ISREG(special_stat.st_mode) and not stat.S_ISLNK(special_stat.st_mode),
              contracts, code)

    allowed = {"core": {"repositoryformatversion", "filemode", "bare", "logallrefupdates",
                         "ignorecase", "precomposeunicode"},
               "remote": {"url", "fetch", "pushurl"},
               "branch": {"remote", "merge", "vscode-merge-base"}}

    def read_config(path):
        try:
            st = os.lstat(path)
        except FileNotFoundError:
            return
        except OSError:
            _refused(contracts, "GIT_CONFIG_UNSAFE")
        _need(stat.S_ISREG(st.st_mode) and not stat.S_ISLNK(st.st_mode) and st.st_size <= 1024 * 1024,
              contracts, "GIT_CONFIG_UNSAFE")
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC)
            with os.fdopen(fd, "rb") as stream:
                raw = stream.read(1024 * 1024 + 1)
                after = os.fstat(stream.fileno())
        except OSError:
            _refused(contracts, "GIT_CONFIG_UNSAFE")
        _need(len(raw) <= 1024 * 1024 and
              (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns) ==
              (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns),
              contracts, "GIT_CONFIG_UNSAFE")
        try:
            lines = raw.decode("utf-8", "strict").splitlines()
        except UnicodeError:
            _refused(contracts, "GIT_CONFIG_UNSAFE")
        section = None
        for original in lines:
            line = original.strip()
            if not line or line.startswith(("#", ";")):
                continue
            if line.startswith("[") and line.endswith("]"):
                section = line[1:-1].strip().lower()
                continue
            key, separator, _value = line.partition("=")
            key = key.strip().lower()
            base = (section or "").split(' "', 1)[0]
            _need(separator == "=" and base in allowed and key in allowed[base],
                  contracts, "GIT_CONFIG_UNSUPPORTED")

    read_config(gitdir / "config")
    read_config(Path("/etc/gitconfig"))
    read_config(Path(home) / ".gitconfig")
    read_config(Path(home) / ".config/git/config")
    hooks = gitdir / "hooks"
    try:
        hooks_stat = os.lstat(hooks)
    except FileNotFoundError:
        hooks_stat = None
    except OSError:
        _refused(contracts, "GIT_HOOKS_UNSAFE")
    if hooks_stat is not None:
        _need(stat.S_ISDIR(hooks_stat.st_mode) and not stat.S_ISLNK(hooks_stat.st_mode),
              contracts, "GIT_HOOKS_UNSAFE")
        hooks_fd = None
        try:
            try:
                hooks_fd = os.open(hooks, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
                opened_hooks = os.fstat(hooks_fd)
                _need((hooks_stat.st_dev, hooks_stat.st_ino, hooks_stat.st_mode) ==
                      (opened_hooks.st_dev, opened_hooks.st_ino, opened_hooks.st_mode),
                      contracts, "GIT_HOOKS_UNSAFE")
                entries = os.listdir(hooks_fd)
            except OSError:
                _refused(contracts, "GIT_HOOKS_UNSAFE")
            for name in entries:
                try:
                    hst = os.stat(name, dir_fd=hooks_fd, follow_symlinks=False)
                except OSError:
                    _refused(contracts, "GIT_HOOKS_UNSAFE")
                _need(stat.S_ISREG(hst.st_mode), contracts, "GIT_HOOKS_ACTIVE")
                _need(not (hst.st_mode & 0o111) or name.endswith(".sample"),
                      contracts, "GIT_HOOKS_ACTIVE")
        finally:
            if hooks_fd is not None:
                os.close(hooks_fd)


def _verify_git_target(repo, owner, source, home, contracts):
    """Run fixed read-only Git only after the pure preflight has accepted."""
    _pure_git_preflight(repo, home, contracts)
    def demote():
        os.setgroups([])
        os.setgid(owner["gid"])
        os.setuid(owner["uid"])
    env = {"PATH": "/usr/bin:/bin", "HOME": "/nonexistent", "LANG": "C", "LC_ALL": "C",
           "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null",
           "GIT_CONFIG_COUNT": "5", "GIT_CONFIG_KEY_0": "core.hooksPath", "GIT_CONFIG_VALUE_0": "/dev/null",
           "GIT_CONFIG_KEY_1": "core.fsmonitor", "GIT_CONFIG_VALUE_1": "false",
           "GIT_CONFIG_KEY_2": "filter.lfs.required", "GIT_CONFIG_VALUE_2": "false",
           "GIT_CONFIG_KEY_3": "protocol.file.allow", "GIT_CONFIG_VALUE_3": "never",
           "GIT_CONFIG_KEY_4": "include.path", "GIT_CONFIG_VALUE_4": "/dev/null",
           "GIT_TERMINAL_PROMPT": "0", "GIT_EXTERNAL_DIFF": "", "GIT_ATTR_NOSYSTEM": "1"}
    try:
        proc = subprocess.run(["/usr/bin/git", "-C", str(repo), "rev-parse", source["head"] + "^{tree}"],
                              stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              env=env, close_fds=True, check=False, timeout=30,
                              preexec_fn=demote if os.geteuid() == 0 else None)
        _need(proc.returncode == 0 and proc.stdout.strip().decode("ascii") == source["tree"],
              contracts, "GIT_TARGET_TREE_MISMATCH")
        tree = subprocess.run(["/usr/bin/git", "-C", str(repo), "ls-tree", "-rz", "-r", "--full-tree", source["head"]],
                              stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              env=env, close_fds=True, check=False, timeout=30,
                              preexec_fn=demote if os.geteuid() == 0 else None)
        _need(tree.returncode == 0, contracts, "GIT_TREE_UNAVAILABLE")
        return tree.stdout
    except contracts.Refused:
        raise
    except (OSError, subprocess.SubprocessError, UnicodeError, ValueError):
        _refused(contracts, "GIT_OBJECT_CHECK_FAILED")


def _verify_source(source, config, vault, contracts, observed):
    _need(type(source) is dict and set(source) == SOURCE_KEYS and SHA40.fullmatch(source["head"] or "")
          and SHA40.fullmatch(source["tree"] or ""), contracts, "SOURCE_SCHEMA")
    rows = _rows(source["rows"], contracts)
    native = _rows(source["nativeRows"], contracts)
    _verify_source_row_bindings(rows, native, source["manifestRef"], contracts)
    _verify_artifact(source["artifactRef"], vault, rows, contracts, observed)
    manifest = _doc_ref(source["manifestRef"], vault, contracts, observed)
    mrows = manifest.get("files")
    _need(type(mrows) is list and len(mrows) == source["pins"], contracts, "RUNTIME_MANIFEST_COUNT")
    mindex = {r.get("path"): r for r in mrows if type(r) is dict}
    _need(len(mindex) == len(mrows), contracts, "RUNTIME_MANIFEST_DUPLICATE")
    for path, row in mindex.items():
        _need(path in rows and row.get("sha256") == rows[path]["sha256"] and
              ("bytes" not in row or row["bytes"] == rows[path]["bytes"]), contracts,
              "RUNTIME_MANIFEST_DRIFT")
    sman_raw = _read_ref(source["sourceManifestRef"], vault, contracts, observed)
    _need(hashlib.sha256(sman_raw).hexdigest() == SOURCE_MANIFEST_SHA256, contracts,
          "ORIGINAL_SOURCE_MANIFEST_SHA")
    sman = _strict_json(sman_raw, contracts)
    _need(type(sman) is dict and sman.get("nativeAllowed") is False and sman.get("formal") is False and
          type(sman.get("files")) is list and len(sman["files"]) == 28, contracts, "ORIGINAL_SOURCE_MANIFEST")
    original_rows = sman["files"]
    _need(all(type(r) is dict and set(r) == {"path", "sha256", "bytes"} and
              type(r["bytes"]) is int and not isinstance(r["bytes"], bool) and r["bytes"] >= 0 and
              SHA64.fullmatch(r["sha256"] or "") for r in original_rows), contracts,
          "ORIGINAL_SOURCE_MANIFEST")
    original = {r["path"]: r for r in original_rows}
    _need(len(original) == 28, contracts, "ORIGINAL_SOURCE_MANIFEST")
    required_native = {"native_entry.py", "native_adapter.py", "native_trust.py", "native_capture.py",
                       "native_transaction.py", "native_systemd.py"}
    native_names = set(native)
    _need(all(any(p == name or p.endswith("/" + name) for p in native_names)
              for name in required_native) and
          all(any((p == name or p.endswith("/source/" + name)) and
                  native[p]["bytes"] == row["bytes"] and native[p]["sha256"] == row["sha256"]
                  for p in native_names) for name, row in original.items()), contracts, "NATIVE_IMPORT_CLOSURE")
    _need(type(source["exports"]) is int and not isinstance(source["exports"], bool) and
          source["exports"] == len(rows) and type(source["pins"]) is int and
          not isinstance(source["pins"], bool) and source["pins"] > 0, contracts, "SOURCE_COUNTS")
    # Object existence and the complete approved tree are checked locally.  No
    # remote/fetch is accepted as a substitute for already-present objects.
    owner, repo = config["owner"], Path(config["repo"])
    try:
        tree_output = _verify_git_target(repo, owner, source, config["home"], contracts)
        actual = {}
        for record in tree_output.split(b"\0"):
            if not record: continue
            meta, name = record.split(b"\t", 1)
            mode, typ, blob = meta.decode("ascii").split()
            actual[name.decode("utf-8")] = (mode, typ, blob)
        _need(set(rows) == set(actual) and all(actual[p] == (r["mode"], r["type"], r["blob"])
              for p, r in rows.items()), contracts, "GIT_FULL_TREE_MISMATCH")
    except contracts.Refused:
        raise
    except (OSError, subprocess.SubprocessError, UnicodeError, ValueError):
        _refused(contracts, "GIT_OBJECT_CHECK_FAILED")
    return copy.deepcopy(source)


def _workflow_jobs(raw, contracts):
    """Parse only the deliberately fixed, indentation-based workflow dialect."""
    text = raw.decode("utf-8", "strict")
    jobs_at = re.search(r"(?m)^jobs:\s*$", text)
    _need(jobs_at is not None, contracts, "CI_WORKFLOW_DIALECT")
    result = {}
    matches = list(re.finditer(r"(?m)^  ([A-Za-z0-9_-]+):\s*$", text[jobs_at.end():]))
    for index, match in enumerate(matches):
        name = match.group(1)
        start = jobs_at.end() + match.end()
        end = jobs_at.end() + (matches[index + 1].start() if index + 1 < len(matches) else len(text[jobs_at.end():]))
        body = text[start:end]
        _need(not re.search(r"(?m)^\s{4}(?:if|continue-on-error):", body), contracts,
              "CI_WORKFLOW_BYPASS")
        timeout = "45"  # The loaded 50-minute runner retains five minutes for cleanup.
        _need(name not in REQUIRED_JOBS or
              re.search(r"(?m)^    timeout-minutes:\s*" + timeout + r"\s*$", body) is not None,
              contracts, "CI_WORKFLOW_TIMEOUT")
        step_at = re.search(r"(?m)^    steps:\s*$", body)
        _need(step_at is not None, contracts, "CI_WORKFLOW_STEPS")
        chunks = re.split(r"(?m)(?=^      - )", body[step_at.end():])
        steps = []
        for chunk in chunks:
            if not chunk.startswith("      - "):
                continue
            _need(not re.search(r"(?m)^\s+(?:-\s+)?(?:if|continue-on-error):", chunk), contracts,
                  "CI_WORKFLOW_BYPASS")
            shell = re.search(r"(?m)^\s+shell:\s*(\S+)\s*$", chunk)
            _need(shell is None or shell.group(1) in ("bash", "bash\n"), contracts,
                  "CI_WORKFLOW_SHELL")
            explicit = re.search(r"(?m)^\s+-?\s*name:\s*(.+?)\s*$", chunk)
            uses = re.search(r"(?m)^\s+-?\s*uses:\s*(\S+)\s*$", chunk)
            run = re.search(r"(?m)^\s+-?\s*run:\s*(?:>-|\|)?\s*(.*)$", chunk)
            _need(uses is not None or run is not None, contracts, "CI_WORKFLOW_STEP_DIALECT")
            value = uses.group(1) if uses else run.group(1).strip()
            # Block indicators of the fixed dialect: only literal `|` and folded `>-`,
            # each alone on the key line; any other header is refused, never guessed.
            header = re.search(r"(?m)^( +(?:- +)?)run:[ \t]*([>|].*)$", chunk)
            if uses is None and header is not None:
                _need(header.group(2) in ("|", ">-"), contracts, "CI_WORKFLOW_STEP_DIALECT")
                if header.group(2) == ">-":
                    value = _folded_plain(chunk[header.end() + 1:], len(header.group(1)), contracts)
            steps.append((explicit.group(1).strip() if explicit else "Run " + value, chunk))
        result[name] = {"body": body, "steps": steps}
    return result


def _folded_plain(rest, key_column, contracts):
    """Value of a `>-` block in the fixed dialect (YAML 1.2.2 8.1.3, strip chomping): every
    content line at one equal indentation deeper than the key, no tab, no trailing space, no
    blank line between content lines, no more-indented line.  Each line break between two
    content lines folds to exactly one space; line content (inner spaces included) is kept;
    a leading or inner blank line would change the value, so it refuses (trailing ones are stripped).
    The block ends at the first non-blank line not deeper than the key; anything else refuses."""
    lines, indent, blank = [], None, False
    for line in rest.split("\n"):
        if not line.strip(" "):
            _need("\t" not in line, contracts, "CI_WORKFLOW_FOLDED_DIALECT")
            blank = True   # a blank line may only follow the last content line
            continue
        column = len(line) - len(line.lstrip(" "))
        if column <= key_column:
            break
        if indent is None:
            indent = column
        _need(column == indent and not blank and line[column] != "\t" and line == line.rstrip(" \t"),
              contracts, "CI_WORKFLOW_FOLDED_DIALECT")
        lines.append(line[indent:])
    _need(bool(lines), contracts, "CI_WORKFLOW_FOLDED_DIALECT")
    return " ".join(lines)


def _log_lines(log, job, contracts):
    """Strip authentic gh `job<TAB>step<TAB>timestamp` prefixes, rejecting impostors."""
    names = {s.get("name") for s in job["steps"] if type(s) is dict and type(s.get("name")) is str}
    output = []
    for line in log.splitlines():
        parts = line.split("\t", 3)
        if len(parts) == 4 and re.fullmatch(r"\d{4}-\d\d-\d\dT[^\t]+", parts[2]):
            _need(parts[0] == job["name"] and parts[1] in names, contracts, "CI_LOG_PREFIX_BINDING")
            line = parts[3]
        line = re.sub(r"^\d{4}-\d\d-\d\dT\S+\s+", "", line)
        line = re.sub(r"\x1b\[[0-9;]*m", "", line)
        output.append(line)
    return output


def _command_runs(lines, command):
    # A GitHub `##[group]Run ...` header followed by the shell echo is one run.
    runs = 0
    header = None
    for number, line in enumerate(lines):
        clean = re.sub(r"^\d{4}-\d\d-\d\dT\S+\s+", "", line).strip()
        clean = re.sub(r"\x1b\[[0-9;]*m", "", clean)
        if clean in ("Run " + command, "##[group]Run " + command):
            runs += 1
            header = number
        elif clean == command:
            if header is not None and 0 < number - header <= 2:
                header = None
            else:
                runs += 1
    return runs


CI_WITNESS_STEP = "Actual checkout and complete source tree"
CI_WITNESS_COMMAND = "python3 -I -B scripts/ci/p3-checkout-witness.py"
CI_WITNESS_KEYS = {"schema", "repository", "job", "run_id", "attempt", "check_run_id",
                   "sourceHead", "checkoutHead", "parents", "tree"}


def _ci_checkout_witness(log, job, checkout, tree, source, contracts):
    """Consume the actual witness step, not tokens copied into projections.

    gh logs carry a native job/step prefix. The API's plain job log carries
    the fixed Run group followed by output, ending at the next Run or post
    cleanup. Both observed transports must contain one whole ordered witness.
    """
    names = [s.get("name") for s in job["steps"]]
    _need(names.count(CI_WITNESS_STEP) == 1, contracts, "CI_WITNESS_STEP_BINDING")
    lines = []
    for raw in log.splitlines():
        parts = raw.split("\t", 3)
        tagged = len(parts) == 4 and re.fullmatch(r"\d{4}-\d\d-\d\dT[^\t]+", parts[2]) is not None
        if tagged:
            _need(parts[0] == job["name"] and parts[1] in names, contracts, "CI_LOG_PREFIX_BINDING")
        text = parts[3] if tagged else raw
        text = re.sub(r"^\d{4}-\d\d-\d\dT\S+\s+", "", text.lstrip("\ufeff"))
        text = re.sub(r"\x1b\[[0-9;]*m", "", text)
        lines.append((text, parts[1] if tagged else None))
    prefixed = any(step is not None for _text, step in lines)
    starts = [i for i, (text, step) in enumerate(lines)
              if text in ("Run " + CI_WITNESS_COMMAND, "##[group]Run " + CI_WITNESS_COMMAND)
              and (not prefixed or step == CI_WITNESS_STEP)]
    _need(len(starts) == 1, contracts, "CI_WITNESS_COMMAND_BINDING")
    start, end = starts[0], len(lines)
    for i in range(start + 1, len(lines)):
        text, step = lines[i]
        if ((prefixed and step is not None and step != CI_WITNESS_STEP) or
                text.startswith(("##[group]Run ", "Run ")) or text in ("Post job cleanup.", "Cleaning up orphan processes")):
            end = i
            break
    items = []
    for i, (text, step) in enumerate(lines):
        row = text.startswith("P3_TREE_ROW")
        schema = re.search(r'"schema"\s*:\s*"p3-ci-(?:checkout|tree-seal)/', text)
        if not row and schema is None:
            continue
        _need(start < i < end and (not prefixed or step == CI_WITNESS_STEP),
              contracts, "CI_WITNESS_STEP_BINDING")
        _need(len(items) < 20002, contracts, "CI_WITNESS_BOUND")
        if row:
            _need(text.startswith("P3_TREE_ROW "), contracts, "CI_WITNESS_SCHEMA")
            items.append(("row", _strict_json(text[len("P3_TREE_ROW "):].encode(), contracts)))
        else:
            doc = _strict_json(text.encode(), contracts)
            _need(type(doc) is dict and doc.get("schema") in ("p3-ci-checkout/v1", "p3-ci-tree-seal/v1"),
                  contracts, "CI_WITNESS_SCHEMA")
            items.append(("header" if doc["schema"] == "p3-ci-checkout/v1" else "seal", doc))
    _need(len(items) >= 3 and items[0][0] == "header" and items[-1][0] == "seal" and
          all(kind == "row" for kind, _doc in items[1:-1]), contracts, "CI_WITNESS_INCOMPLETE")
    header, seal = items[0][1], items[-1][1]
    _need(set(header) == CI_WITNESS_KEYS and set(seal) == CI_WITNESS_KEYS | {"entries", "bytes", "rowsSha256"},
          contracts, "CI_WITNESS_SCHEMA")
    _need(all(type(job.get(k)) is int and job[k] > 0 for k in ("id", "run_id", "run_attempt")) and
          all(type(doc.get(k)) is int and doc[k] > 0 for doc in (checkout, tree)
              for k in ("job_id", "run_id", "attempt")), contracts, "CI_WITNESS_CONTEXT")
    _need(all(type(header[k]) is int and header[k] > 0 for k in ("run_id", "attempt", "check_run_id")) and
          header["repository"] == "qw2811569/jcv-podcast" and header["job"] == job["name"] and
          header["run_id"] == job["run_id"] and header["attempt"] == job["run_attempt"] and
          job.get("check_run_url") == "https://api.github.com/repos/qw2811569/jcv-podcast/check-runs/" + str(header["check_run_id"]),
          contracts, "CI_WITNESS_CONTEXT")
    parents = header["parents"]
    _need(type(parents) is list and len(parents) <= 2 and
          all(type(p) is str and SHA40.fullmatch(p) is not None for p in parents) and
          len(set(parents)) == len(parents) and
          all(type(header[k]) is str and SHA40.fullmatch(header[k]) is not None
              for k in ("sourceHead", "checkoutHead", "tree")) and header["checkoutHead"] not in parents and
          header["sourceHead"] == source["head"] and header["tree"] == source["tree"] and
          (header["checkoutHead"] == source["head"] or len(parents) == 2 and source["head"] in parents),
          contracts, "CI_WITNESS_SOURCE")
    for doc in (checkout, tree):
        _need(doc.get("head") == header["checkoutHead"] and doc.get("sourceHead") == header["sourceHead"] and
              doc.get("parents") == parents and doc.get("tree") == header["tree"],
              contracts, "CI_WITNESS_PROJECTION")
    _need(all(seal[k] == v for k, v in header.items() if k != "schema") and
          all(type(seal[k]) is int for k in ("run_id", "attempt", "check_run_id")) and
          all(type(seal[k]) is int and seal[k] >= 0 for k in ("entries", "bytes")) and
          type(seal["rowsSha256"]) is str and SHA64.fullmatch(seal["rowsSha256"]) is not None,
          contracts, "CI_WITNESS_SEAL")
    rows = [doc for _kind, doc in items[1:-1]]
    actual = _rows(rows, contracts)
    expected = _rows(source["rows"], contracts)
    _need(actual == expected == _rows(tree.get("rows"), contracts), contracts, "CI_CHECKOUT_FULL_TREE_MISMATCH")
    total = sum(row["bytes"] for row in rows)
    digest = hashlib.sha256(json.dumps(rows, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    _need(len(rows) == seal["entries"] <= 20000 and total == seal["bytes"] <= MAX_ARTIFACT and
          all(row["bytes"] <= MAX_DOCUMENT for row in rows) and digest == seal["rowsSha256"],
          contracts, "CI_WITNESS_SEAL")


def _verify_ci(ci, vault, contracts, observed, source):
    _need(type(ci) is dict and set(ci) == CI_KEYS, contracts, "CI_SCHEMA")
    for key in ("runRefs", "jobRefs", "checkoutRefs", "treeRefs", "logRefs", "workflowRefs"):
        _need(type(ci[key]) is list and ci[key], contracts, "CI_EVIDENCE_MISSING")
    jobs = [_doc_ref(r, vault, contracts, observed) for r in ci["jobRefs"]]
    runs = [_doc_ref(r, vault, contracts, observed) for r in ci["runRefs"]]
    workflows = [_read_ref(r, vault, contracts, observed) for r in ci["workflowRefs"]]
    checkouts = [_doc_ref(r, vault, contracts, observed) for r in ci["checkoutRefs"]]
    trees = [_doc_ref(r, vault, contracts, observed) for r in ci["treeRefs"]]
    logs = [_read_ref(r, vault, contracts, observed).decode("utf-8", "strict") for r in ci["logRefs"]]
    _need(type(ci["requiredJobs"]) is list and set(ci["requiredJobs"]) == REQUIRED_JOBS, contracts,
          "CI_REQUIRED_JOBS_INCOMPLETE")
    _need(type(ci["requiredCommands"]) is list and set(ci["requiredCommands"]) == REQUIRED_COMMANDS,
          contracts, "CI_REQUIRED_COMMANDS")
    _need(type(ci["pythonCounts"]) is list and ci["pythonCounts"] and
          all(type(x) is int and x > 0 for x in ci["pythonCounts"]), contracts, "CI_PYTHON_COUNTS")
    names = {j.get("name") for j in jobs}
    _need(names == REQUIRED_JOBS and len(jobs) == 4 and all(j.get("status") == "completed" and
          j.get("conclusion") == "success" and j.get("runner_name") == "jcv-ci-1-p3" and
          type(j.get("runner_id")) is int and not isinstance(j.get("runner_id"), bool) and j["runner_id"] > 0 and
          type(j.get("run_attempt")) is int and j["run_attempt"] > 0 and
          type(j.get("steps")) is list and j["steps"] and
          all(s.get("status") == "completed" and s.get("conclusion") == "success" for s in j["steps"])
          for j in jobs), contracts,
          "CI_JOB_NOT_SUCCESSFUL")
    _need(all(r.get("status") == "completed" and r.get("conclusion") == "success" for r in runs),
          contracts, "CI_RUN_NOT_SUCCESSFUL")
    _need(len(runs) == 2 and len(workflows) == 2 and len(checkouts) == len(trees) == len(logs) == 4,
          contracts, "CI_EVIDENCE_CARDINALITY")
    _need(all(type(run.get(key)) is int and run[key] > 0 for run in runs
              for key in ("id", "run_attempt")), contracts, "CI_RUN_CONTEXT")
    run_by_id = {r.get("id"): r for r in runs}
    _need(len(run_by_id) == 2, contracts, "CI_RUN_DUPLICATE")
    source_rows = _rows(source["rows"], contracts)
    workflow_paths = {".github/workflows/podcast-ci.yml", ".github/workflows/friday-operator-ci.yml"}
    _need(workflow_paths <= set(source_rows), contracts, "CI_WORKFLOW_NOT_IN_SOURCE")
    _need({hashlib.sha256(raw).hexdigest() for raw in workflows} ==
          {source_rows[p]["sha256"] for p in workflow_paths}, contracts, "CI_WORKFLOW_SOURCE_DRIFT")
    parsed = {}
    for raw in workflows:
        for name, definition in _workflow_jobs(raw, contracts).items():
            _need(name not in parsed, contracts, "CI_WORKFLOW_JOB_DUPLICATE")
            parsed[name] = definition
    workflow_text = b"\n".join(workflows).decode("utf-8", "strict")
    _need(all(command in workflow_text for command in REQUIRED_COMMANDS), contracts, "CI_WORKFLOW_COMMAND_MISSING")
    _need(REQUIRED_JOBS <= set(parsed), contracts, "CI_WORKFLOW_JOB_MISSING")
    fast_body = parsed["fast"]["body"].rstrip() + "\n"
    _need(hashlib.sha256(fast_body.encode()).hexdigest() == M1_FAST_SHA256, contracts,
          "CI_M1_FAST_DRIFT")
    # Required jobs may not turn failure into success or conditionally bypass their test command.
    _need("continue-on-error: true" not in workflow_text and
          not re.search(r"(?m)^\s*if:\s*(?:false|\$\{\{\s*false\s*\}\})\s*$", workflow_text),
          contracts, "CI_WORKFLOW_BYPASS")
    normalized = {}
    for job, checkout, tree, log in zip(jobs, checkouts, trees, logs):
        run = run_by_id.get(job.get("run_id"))
        identity = (job.get("id"), job.get("run_id"), job.get("run_attempt"))
        _need(run is not None and run.get("head_sha") == source["head"] and
              job.get("head_sha") == source["head"] and
              run.get("run_attempt") == job.get("run_attempt") and
              identity == (checkout.get("job_id"), checkout.get("run_id"), checkout.get("attempt")) and
              checkout.get("tree") == source["tree"] and
              identity == (tree.get("job_id"), tree.get("run_id"), tree.get("attempt")) and
              tree.get("head") == checkout.get("head") and tree.get("tree") == source["tree"],
              contracts, "CI_RUN_JOB_CHECKOUT_BINDING")
        _ci_checkout_witness(log, job, checkout, tree, source, contracts)
        api_names = [s.get("name") for s in job["steps"] if type(s) is dict]
        expected_names = [name for name, _ in parsed[job["name"]]["steps"]]
        cursor = 0
        for expected_name in expected_names:
            while cursor < len(api_names) and api_names[cursor] != expected_name:
                cursor += 1
            _need(cursor < len(api_names), contracts, "CI_JOB_STEP_SOURCE_MISMATCH")
            cursor += 1
        normalized[job["name"]] = _log_lines(log, job, contracts)
    owners = {"npm run -s test:ci": "fast", "npm run -s test:friday-cards": "friday-cards",
              "npm run -s test:bug45": "bug45", **{c: "friday-operator" for c in REQUIRED_COMMANDS
              if c.startswith("python3 -I -B scripts/friday-operator/")}}
    for command, owner in owners.items():
        _need(_command_runs(normalized[owner], command) == 1 and
              all(_command_runs(lines, command) == 0 for name, lines in normalized.items() if name != owner),
              contracts, "CI_COMMAND_LOG_MISSING")
    joined = "\n".join(line for lines in normalized.values() for line in lines)
    python = re.findall(r"(?m)^Ran (\d+) tests? in [0-9.]+s\n(?:\n)?(OK(?: \(skipped=\d+\))?)\s*$", joined)
    _need([int(n) for n, _ in python] == ci["pythonCounts"] and all(ok == "OK" for _, ok in python),
          contracts, "CI_PYTHON_METRICS")
    metrics = re.findall(r"(?m)^(?:ℹ\s+|#\s*)(tests|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*$", joined)
    _need(metrics and len(metrics) % 6 == 0, contracts, "CI_METRICS_FAILURE")
    blocks = [dict((k, int(v)) for k, v in metrics[i:i + 6]) for i in range(0, len(metrics), 6)]
    _need(all(len(block) == 6 and block["tests"] > 0 and block["pass"] > 0 and
              block["tests"] == block["pass"] + block["skipped"] and
              block["fail"] == block["cancelled"] == block["todo"] == 0 for block in blocks),
          contracts, "CI_METRICS_FAILURE")
    skip_lines = [line for line in joined.splitlines() if re.search(r"#\s*SKIP\b", line, re.I)]
    allowed = ci["allowedSkipCase"]
    _need(allowed in (None, ALLOWED_SKIP) and
          (not skip_lines if allowed is None else len(skip_lines) == 1 and ALLOWED_SKIP in skip_lines[0]) and
          sum(block["skipped"] for block in blocks) == (1 if allowed == ALLOWED_SKIP else 0) and
          (allowed is None or source_rows.get(SKIP_GUARD_ROW[0], {}).get("sha256") == SKIP_GUARD_ROW[1]),
          contracts, "CI_SKIP_NOT_ALLOWED")


def _verify_reviews(reviews, vault, contracts, observed, source, plan_digest):
    _need(type(reviews) is dict and set(reviews) == REVIEW_KEYS, contracts, "REVIEWS_SCHEMA")
    subject = _doc_ref(reviews["subjectRef"], vault, contracts, observed)
    aggregate = _doc_ref(reviews["aggregateRef"], vault, contracts, observed)
    reports = [_doc_ref(r, vault, contracts, observed) for r in reviews["reportRefs"]]
    launchers = [_doc_ref(r, vault, contracts, observed) for r in reviews["launcherRefs"]]
    raws = [_read_ref(r, vault, contracts, observed) for r in reviews["rawReportRefs"]]
    for ref in reviews["appDeltaRefs"]: _read_ref(ref, vault, contracts, observed)
    identity = (source["head"], source["tree"], plan_digest)
    def bound(doc):
        return (doc.get("target"), doc.get("tree"), doc.get("planDigest")) == identity
    round_id = subject.get("round")
    _need(type(round_id) is str and round_id and bound(subject) and bound(aggregate) and
          aggregate.get("round") == round_id and aggregate.get("status") == "ACCEPT" and
          aggregate.get("runAllowed") is True and aggregate.get("scope") == "operator-release" and
          aggregate.get("origin") == "NATIVE", contracts, "REVIEW_AGGREGATE_INVALID")
    _need(len(reports) == len(launchers) == len(raws) == 2 and
          len({hashlib.sha256(raw).digest() for raw in raws}) == 2,
          contracts, "REVIEW_PAIR_REQUIRED")
    pairs = aggregate.get("reviews")
    _need(type(pairs) is list and len(pairs) == 2 and all(type(x) is dict and
          set(x) == {"provider", "report", "launcher", "rawRef"} and
          all(type(x[k]) is dict and set(x[k]) == REF_KEYS for k in ("report", "launcher", "rawRef"))
          for x in pairs),
          contracts, "REVIEW_AGGREGATE_PAIRS")
    expected = {"codex": "openai", "claude": "anthropic"}
    report_by_path = {ref["path"]: (ref, doc) for ref, doc in zip(reviews["reportRefs"], reports)}
    launcher_by_path = {ref["path"]: (ref, doc) for ref, doc in zip(reviews["launcherRefs"], launchers)}
    raw_by_path = {ref["path"]: (ref, raw) for ref, raw in zip(reviews["rawReportRefs"], raws)}
    _need(len(report_by_path) == len(launcher_by_path) == len(raw_by_path) == 2,
          contracts, "REVIEW_DUPLICATE_REFS")
    found = {}
    for pair in pairs:
        provider = pair["provider"]
        _need(provider in expected and pair["report"].get("path") in report_by_path and
              pair["launcher"].get("path") in launcher_by_path and pair["rawRef"].get("path") in raw_by_path and
              pair["report"] == report_by_path[pair["report"]["path"]][0] and
              pair["launcher"] == launcher_by_path[pair["launcher"]["path"]][0] and
              pair["rawRef"] == raw_by_path[pair["rawRef"]["path"]][0], contracts, "REVIEW_PAIR_REF_MISMATCH")
        report = report_by_path[pair["report"]["path"]][1]
        launch = launcher_by_path[pair["launcher"]["path"]][1]
        raw_ref, raw = raw_by_path[pair["rawRef"]["path"]]
        _need(provider in expected and provider not in found and report.get("model_family") == expected[provider]
              and report.get("status") == "ACCEPT" and report.get("runAllowed") is True and
              report.get("provider") == provider and report.get("round") == round_id and
              report.get("scope") == "operator-release" and report.get("origin") == "NATIVE" and bound(report) and
              report.get("rawRef") == raw_ref and hashlib.sha256(raw).hexdigest() == raw_ref["sha256"],
              contracts, "REVIEW_PROVIDER_INVALID")
        found[provider] = report
        if launch.get("schema") == CLOUD_LAUNCH_SCHEMA:
            # Only the closed Cloud evidence version, only for claude/anthropic.
            _need(provider == "claude", contracts, "REVIEW_LAUNCHER_INVALID")
            _verify_cloud_launch(launch, pair, reviews, round_id, identity, vault, contracts, observed)
            continue
        # Local branch: the original shape, schema absent or exactly the
        # original SOURCE28 local launcher schema; any other schema, or Cloud
        # receipts on a local-kind document, is kind confusion.
        _need(launch.get("schema", LOCAL_LAUNCH_SCHEMA) == LOCAL_LAUNCH_SCHEMA and "cloudRefs" not in launch,
              contracts, "REVIEW_LAUNCHER_INVALID")
        argv = launch.get("argv")
        exact_prefix = ["bash", "/home/chenkuichen/app/jcv-agent-bridge/scripts/launch-" + provider + ".sh", "--local"]
        _need(provider in expected and launch.get("model_family") == expected[provider] and
              type(launch.get("exit")) is int and launch["exit"] == 0 and
              launch.get("provider") == provider and launch.get("round") == round_id and
              launch.get("report") == pair["report"] and launch.get("rawRef") == pair["rawRef"] and
              type(argv) is list and all(type(x) is str and x for x in argv) and
              len(argv) == 4 and argv[:3] == exact_prefix and argv[3] == reviews["subjectRef"]["path"] and
              bound(launch), contracts,
              "REVIEW_LAUNCHER_INVALID")
    _need(set(found) == set(expected), contracts, "REVIEW_FAMILIES_MISSING")


# ---- Claude Cloud review evidence (design bc90980f… §4) ----------------------
# Only formats actually observed from the official CLI 2.1.306 route are
# normalised; cloudRefs is a LOCAL root-custody index (the official service
# does not return these names).  Saved JSON are root whitelisted projections,
# not unmodified API bodies.  Unknown versions/formats fail closed.
CLOUD_LAUNCH_SCHEMA = "friday-native-cloud-review-launch/v1"
LOCAL_LAUNCH_SCHEMA = "friday-operator-launcher/v1"      # SOURCE28 release_gate legal local launcher
CLOUD_BINDING_SCHEMA = "friday-native-cloud-review-binding/v1"
CLOUD_LAUNCH_KEYS = {"schema", "provider", "model_family", "exit", "round", "target", "tree", "planDigest",
                     "report", "rawRef", "argv", "cloudRefs"}
CLOUD_REF_KEYS = {"creationRef", "messageRef", "sessionRef", "environmentRef", "reviewBindingRef"}
CLOUD_CLI_VERSIONS = {"2.1.306"}
CLOUD_ENVIRONMENT_KIND = "anthropic_cloud"
CLOUD_STATUS_TIER = "READONLY_API_METADATA_FROM_OFFICIAL_CLI_2.1.306_y$_ROUTE"
CLOUD_CREATE_MODE = "official --cloud PTY create, redacted output, fresh independent review"
_SESSION = re.compile(r"session_([A-Za-z0-9]{8,64})\Z")
_SERVED_CLAUDE = re.compile(r"claude-[a-z0-9]+(?:-[a-z0-9]+){1,6}\Z")
_CREATION_KEYS = {"at", "sessionId", "url", "cliVersion", "sourceHead", "briefSha256", "mode", "nativeCreated",
                  "exit", "terminalSession", "modelRequested", "noLocalInference", "sourceAcceptance"}
_MESSAGE_KEYS = {"at", "exit", "briefSha256", "nativeResponse", "noLocalInference"}
_MODEL_KEYS = {"at", "sessionId", "workerStatus", "environmentKind", "sessionContextModel", "lastServedModel",
               "noLocalInference"}
_PROGRESS_KEYS = {"at", "sessionId", "status", "workerStatus", "environmentKind", "lastEventAt",
                  "requiresActionCount", "currentBranches", "taskSummary", "rateLimitStatus", "noLocalInference"}
_STATUS_KEYS = {"at", "tier", "cliId", "noLocalInference", "credentialsPersistedOrTransferredBetweenHosts", "http",
                "id", "status", "workerStatus", "environmentKind", "lastEventAt", "requiresActionCount",
                "rateLimitStatus", "currentBranches", "taskSummary", "contextUsage"}
_BINDING_KEYS = {"schema", "sessionId", "round", "target", "tree", "planDigest", "subjectSha256", "base",
                 "fullDiffRef", "reportBranch", "reportCommit", "reportPath", "reportBlob", "report", "rawRef",
                 "authorSessions", "at"}


def _at(value, contracts, code):
    _need(type(value) is str and value, contracts, code)
    try:
        parsed = _datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        _refused(contracts, code)
    _need(parsed.tzinfo is not None, contracts, code)
    return parsed.timestamp()


def _cloud_session(value, contracts, code):
    _need(type(value) is str and _SESSION.fullmatch(value) is not None, contracts, code)
    return value


def _environment(doc, session, contracts):
    """Either observed readback projection; both must name the same session."""
    if set(doc) == _STATUS_KEYS:
        _need(doc["tier"] == CLOUD_STATUS_TIER and doc["http"] == 200 and doc["cliId"] == session and
              type(doc["id"]) is str and doc["id"].startswith("cse_") and
              doc["id"].split("_", 1)[1] == session.split("_", 1)[1] and
              doc["credentialsPersistedOrTransferredBetweenHosts"] is False, contracts,
              "CLOUD_ENVIRONMENT_INVALID")
    else:
        _need(set(doc) == _PROGRESS_KEYS and doc["sessionId"] == session, contracts,
              "CLOUD_ENVIRONMENT_FORMAT_UNMAPPED")
    _need(doc["environmentKind"] == CLOUD_ENVIRONMENT_KIND and doc["noLocalInference"] is True and
          type(doc["currentBranches"]) is dict and
          all(type(v) is str for v in doc["currentBranches"].values()), contracts, "CLOUD_ENVIRONMENT_INVALID")
    return doc


def _verify_cloud_launch(launch, pair, reviews, round_id, identity, vault, contracts, observed):
    """Cross-family Claude review run in Anthropic Cloud, proven only by root
    custody of the actual receipts plus a root binding of the DELIVERED report.
    A creation or message acknowledgement, or an idle worker, is not completion."""
    _need(set(launch) == CLOUD_LAUNCH_KEYS and launch["provider"] == "claude" and
          launch["model_family"] == "anthropic" and type(launch["exit"]) is int and
          not isinstance(launch["exit"], bool) and launch["exit"] == 0 and launch["round"] == round_id and
          (launch["target"], launch["tree"], launch["planDigest"]) == identity and
          launch["report"] == pair["report"] and launch["rawRef"] == pair["rawRef"],
          contracts, "CLOUD_LAUNCH_SCHEMA")
    refs = launch["cloudRefs"]
    _need(type(refs) is dict and set(refs) == CLOUD_REF_KEYS and
          len({json.dumps(r, sort_keys=True) for r in refs.values()}) == len(CLOUD_REF_KEYS),
          contracts, "CLOUD_REFS_SCHEMA")
    docs = {name: _doc_ref(ref, vault, contracts, observed) for name, ref in sorted(refs.items())}
    creation, message, model = docs["creationRef"], docs["messageRef"], docs["sessionRef"]
    binding = docs["reviewBindingRef"]
    _need(set(binding) == _BINDING_KEYS and binding["schema"] == CLOUD_BINDING_SCHEMA and
          type(binding["subjectSha256"]) is str and SHA64.fullmatch(binding["subjectSha256"]) is not None,
          contracts, "CLOUD_BINDING_SCHEMA")
    # Creation: official `--cloud <brief CONTENTS>` in a root-captured PTY.
    _need(set(creation) == _CREATION_KEYS, contracts, "CLOUD_CREATION_FORMAT_UNMAPPED")
    _need(creation["cliVersion"] in CLOUD_CLI_VERSIONS, contracts, "CLOUD_CLI_VERSION_UNMAPPED")
    session = _cloud_session(creation["sessionId"], contracts, "CLOUD_CREATION_INVALID")
    _need(creation["url"] == "https://claude.ai/code/" + session and creation["nativeCreated"] is True and
          type(creation["exit"]) is int and not isinstance(creation["exit"], bool) and creation["exit"] == 0 and
          creation["mode"] == CLOUD_CREATE_MODE and creation["noLocalInference"] is True and
          type(creation["terminalSession"]) is int and not isinstance(creation["terminalSession"], bool) and
          creation["terminalSession"] > 0 and type(creation["modelRequested"]) is str and
          SHA64.fullmatch(creation["briefSha256"] or "") is not None and
          SHA40.fullmatch(creation["sourceHead"] or "") is not None, contracts, "CLOUD_CREATION_INVALID")
    argv = launch["argv"]
    _need(type(argv) is list and all(type(x) is str and x for x in argv) and argv[:1] == ["claude"] and
          argv.count("--cloud") == 1 and "--print" not in argv and "-p" not in argv and
          argv.index("--cloud") == len(argv) - 2 and argv[1:-2] == ["--model", creation["modelRequested"]],
          contracts, "CLOUD_ARGV_INVALID")
    brief = argv[-1]
    _need(hashlib.sha256(brief.encode("utf-8")).hexdigest() == creation["briefSha256"] and
          "\n" in brief and not brief.startswith("/"), contracts, "CLOUD_BRIEF_NOT_CONTENT")
    # The review brief itself must name this exact release subject; a
    # source-only review brief can never be reused as release review.
    _need(binding["subjectSha256"] in brief and identity[2] in brief and round_id in brief and
          identity[0] in brief and identity[1] in brief, contracts, "CLOUD_BRIEF_SUBJECT_UNBOUND")
    _need(creation["sourceHead"] == identity[0], contracts, "CLOUD_SUBJECT_MISMATCH")
    # Message: `--print` only messages the existing session; never creation.
    _need(set(message) == _MESSAGE_KEYS and type(message["nativeResponse"]) is dict and
          set(message["nativeResponse"]) == {"ok", "session_id", "url"}, contracts,
          "CLOUD_MESSAGE_FORMAT_UNMAPPED")
    _need(message["nativeResponse"]["ok"] is True and message["nativeResponse"]["session_id"] == session and
          message["nativeResponse"]["url"].startswith("https://claude.ai/code/" + session + "?") and
          type(message["exit"]) is int and not isinstance(message["exit"], bool) and message["exit"] == 0 and
          message["noLocalInference"] is True and SHA64.fullmatch(message["briefSha256"] or "") is not None,
          contracts, "CLOUD_MESSAGE_INVALID")
    # Actual served model (not the requested alias) of the same session.
    _need(set(model) == _MODEL_KEYS, contracts, "CLOUD_SESSION_FORMAT_UNMAPPED")
    _need(model["sessionId"] == session and type(model["lastServedModel"]) is str and
          _SERVED_CLAUDE.fullmatch(model["lastServedModel"]) is not None and
          model["environmentKind"] == CLOUD_ENVIRONMENT_KIND and model["noLocalInference"] is True,
          contracts, "CLOUD_SERVED_MODEL_INVALID")
    environment = _environment(docs["environmentRef"], session, contracts)
    created = _at(creation["at"], contracts, "CLOUD_RECEIPT_TIME_INVALID")
    _need(all(_at(doc["at"], contracts, "CLOUD_RECEIPT_TIME_INVALID") >= created
              for doc in (message, model, environment, binding)) and
          _at(binding["at"], contracts, "CLOUD_RECEIPT_TIME_INVALID") >=
          max(_at(doc["at"], contracts, "CLOUD_RECEIPT_TIME_INVALID") for doc in (message, model, environment)),
          contracts, "CLOUD_RECEIPT_ORDER")
    # Completion: root binding of the report actually delivered by that
    # session to Git, to this subject/plan/round and the reviewed full diff.
    subject_raw = _read_ref(reviews["subjectRef"], vault, contracts, observed)
    raw = _read_ref(pair["rawRef"], vault, contracts, observed)
    _need(binding["sessionId"] == session and binding["round"] == round_id and
          (binding["target"], binding["tree"], binding["planDigest"]) == identity and
          binding["subjectSha256"] == hashlib.sha256(subject_raw).hexdigest() and
          SHA40.fullmatch(binding["base"] or "") is not None and binding["base"] != identity[0] and
          SHA40.fullmatch(binding["reportCommit"] or "") is not None and
          binding["report"] == pair["report"] and binding["rawRef"] == pair["rawRef"] and
          type(binding["reportBranch"]) is str and binding["reportBranch"] in environment["currentBranches"].values()
          and binding["reportPath"] == _safe_rel(binding["reportPath"], contracts) and
          binding["reportBlob"] == hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest(),
          contracts, "CLOUD_BINDING_MISMATCH")
    _read_ref(binding["fullDiffRef"], vault, contracts, observed)
    authors = binding["authorSessions"]
    _need(type(authors) is list and authors and all(_SESSION.fullmatch(x or "") for x in authors) and
          session not in authors, contracts, "CLOUD_AUTHOR_SELF_REVIEW")


def verify_release(config, release_id, plan_bytes, *, contracts):
    """Verify and freeze a release descriptor and every referenced witness."""
    _need(type(config) is _Custodied and hasattr(config, "_private"), contracts, "HOST_CONFIG_RECEIVER_REQUIRED")
    _need(SAFE_ID.fullmatch(release_id or "") is not None and release_id in config["releaseRefs"],
          contracts, "RELEASE_UNKNOWN")
    _need(type(plan_bytes) is bytes and len(plan_bytes) <= MAX_DOCUMENT, contracts, "PLAN_BYTES_REQUIRED")
    # Re-read both raw host index and the stable policy before trusting its ref.
    raw, witness = _read_regular(Path(config._private["path"]), contracts)
    _need(hashlib.sha256(raw).hexdigest() == config._private["rawSha256"] and witness == config._private["witness"],
          contracts, "HOST_CONFIG_DRIFT")
    observed = {}
    vault = Path(config["vaultRoot"])
    release_ref = config["releaseRefs"][release_id]
    release_raw = _read_ref(release_ref, vault, contracts, observed)
    doc = _strict_json(release_raw, contracts)
    _need(type(doc) is dict and set(doc) == RELEASE_KEYS and doc["schema"] == "friday-native-release/v1"
          and doc["id"] == release_id and doc["scope"] in ("staging", "production"), contracts,
          "RELEASE_SCHEMA")
    now = time.time()
    _need(_utc(doc["notBeforeUtc"], contracts) <= now < _utc(doc["notAfterUtc"], contracts),
          contracts, "RELEASE_EXPIRED_OR_NOT_YET_VALID")
    _need(type(doc["permitTtlSec"]) is int and 0 < doc["permitTtlSec"] <= 3600,
          contracts, "PERMIT_TTL_INVALID")
    _need(doc["hostConfigSha256"] == config._private["policySha256"], contracts, "HOST_POLICY_MISMATCH")
    _need(doc["planFileSha256"] == hashlib.sha256(plan_bytes).hexdigest(), contracts, "PLAN_FILE_SHA_MISMATCH")
    plan_data = _plan_envelope(plan_bytes, release_id, contracts)
    _need(_digest(plan_data, contracts) == doc["planDigest"], contracts,
          "PLAN_DIGEST_MISMATCH")
    reviewed_raw = _read_ref(doc["reviewedPlanRef"], vault, contracts, observed)
    _need(hashlib.sha256(reviewed_raw).hexdigest() == plan_data["reviewed_plan_sha"], contracts,
          "REVIEWED_PLAN_MISMATCH")
    _need(not _in_candidates(_validate_ref(doc["baselineRef"], vault, contracts), vault), contracts,
          "BASELINE_CANDIDATE_NOT_APPROVED")
    baseline = _doc_ref(doc["baselineRef"], vault, contracts, observed)
    try:
        capture = contracts.Capture(**baseline)
        contracts.guard._validate(contracts.guard._capture(capture))
    except contracts.Refused:
        raise
    except (TypeError, AttributeError):
        _refused(contracts, "BASELINE_CAPTURE_INVALID")
    _need(not baseline["contract_gaps"] and
          hashlib.sha256(contracts.guard._semantic(baseline).encode()).hexdigest() == doc["baselineSemanticSha256"]
          and plan_data["before"] == baseline["snapshot"], contracts, "BASELINE_BINDING_MISMATCH")
    source = _verify_source(doc["source"], config, vault, contracts, observed)
    _need(plan_data["target"] == source["head"], contracts, "PLAN_SOURCE_TARGET_MISMATCH")
    _need(type(doc["unitRefs"]) is dict and set(doc["unitRefs"]) == UNITS, contracts, "UNIT_REFS_INVALID")
    config_raw = _read_ref(doc["targetConfigRef"], vault, contracts, observed)
    _need(hashlib.sha256(config_raw).hexdigest() == plan_data["target_config"], contracts,
          "TARGET_CONFIG_BINDING_MISMATCH")
    for name, ref in doc["unitRefs"].items():
        unit_raw = _read_ref(ref, vault, contracts, observed)
        _need(hashlib.sha256(unit_raw).hexdigest() == plan_data["unit_shas"].get(name),
              contracts, "UNIT_BINDING_MISMATCH")
    _verify_ci(doc["ci"], vault, contracts, observed, source)
    _verify_reviews(doc["reviews"], vault, contracts, observed, source, doc["planDigest"])
    recovery = doc["recovery"]
    _need(type(recovery) is dict and set(recovery) == RECOVERY_KEYS and type(recovery["allowed"]) is bool and
          recovery["scope"] == "only-owned-cas" and _utc(recovery["notAfterUtc"], contracts) >= now,
          contracts, "RECOVERY_POLICY_INVALID")
    result = _Custodied(copy.deepcopy(doc))
    result.update(baseline=copy.deepcopy(baseline), configIdentity=copy.deepcopy(config["identity"]),
                  configRepo=config["repo"], configOwner=copy.deepcopy(config["owner"]),
                  ciSha256=_digest(doc["ci"], contracts), reviewsSha256=_digest(doc["reviews"], contracts))
    result._private = {"observed": observed, "releaseRef": copy.deepcopy(release_ref),
                       "releaseRawSha256": hashlib.sha256(release_raw).hexdigest(),
                       "config": copy.deepcopy(config), "planBytes": bytes(plan_bytes),
                       "frozen": _encode(dict(result), contracts)}
    return result


def derive_request(plan, *, plan_file_sha256, release, operation="apply", transaction=None, contracts):
    data = _plan_data(plan, contracts)
    _need(type(release) is _Custodied and hasattr(release, "_private"), contracts, "VERIFIED_RELEASE_REQUIRED")
    _need(operation in ("inspect", "apply", "restore"), contracts, "REQUEST_OPERATION_INVALID")
    _need(SHA64.fullmatch(plan_file_sha256 or "") is not None and plan_file_sha256 == release["planFileSha256"],
          contracts, "REQUEST_PLAN_FILE_SHA")
    if operation == "restore":
        _need(type(transaction) is str and SHA64.fullmatch(transaction), contracts, "RESTORE_TRANSACTION_INVALID")
    else:
        _need(transaction is None, contracts, "REQUEST_TRANSACTION_INVALID")
    _need(_digest(data, contracts) == release["planDigest"], contracts, "REQUEST_PLAN_DIGEST")
    return {"schema": "friday-native-request/v1", "operation": operation, "releaseId": release["id"],
            "plan": data, "planDigest": release["planDigest"], "planFileSha256": plan_file_sha256,
            "baselineSemanticSha256": release["baselineSemanticSha256"],
            "hostConfigSha256": release["hostConfigSha256"], "identity": copy.deepcopy(release["configIdentity"]),
            "repo": release["configRepo"], "owner": copy.deepcopy(release["configOwner"]),
            "source": copy.deepcopy(release["source"]), "ciSha256": release["ciSha256"],
            "reviewsSha256": release["reviewsSha256"], "transaction": transaction,
            "recoveryScope": release["recovery"]["scope"]}


class TrustedGate:
    def __init__(self, config, contracts, release, *, monotonic=time.monotonic):
        _need(type(config) is _Custodied and type(release) is _Custodied, contracts, "TRUST_RECEIVER_REQUIRED")
        self._config, self._contracts, self._release = copy.deepcopy(config), contracts, copy.deepcopy(release)
        self._monotonic = monotonic
        self._issued = {}

    def _fresh(self):
        c = self._contracts
        _need(_encode(dict(self._release), c) == self._release._private["frozen"], c, "RELEASE_BINDING_MUTATED")
        fresh = verify_release(self._config, self._release["id"], self._release._private["planBytes"], contracts=c)
        _need(_encode(dict(fresh), c) == self._release._private["frozen"], c, "RELEASE_CUSTODY_DRIFT")

    def _expected(self, request):
        c = self._contracts
        plan = c.Plan(**{**request["plan"], "changed_paths": tuple(request["plan"]["changed_paths"])})
        return derive_request(plan, plan_file_sha256=self._release["planFileSha256"], release=self._release,
                              operation=request["operation"], transaction=request["transaction"], contracts=c)

    def authorize(self, request):
        c = self._contracts
        _need(type(request) is dict, c, "REQUEST_SCHEMA")
        self._fresh()
        expected = self._expected(request)
        frozen = _encode(expected, c)
        _need(_encode(request, c) == frozen, c, "REQUEST_BINDING_MISMATCH")
        now = self._monotonic()
        _need(type(now) in (int, float) and not isinstance(now, bool) and math.isfinite(now), c, "MONOTONIC_INVALID")
        wall_left = (_utc(self._release["notAfterUtc"], c) - time.time())
        if request["operation"] == "restore":
            _need(self._release["recovery"]["allowed"] and
                  _utc(self._release["recovery"]["notAfterUtc"], c) > time.time(), c, "RECOVERY_AUTHORITY_EXPIRED")
            wall_left = min(wall_left, _utc(self._release["recovery"]["notAfterUtc"], c) - time.time())
        _need(wall_left > 0, c, "RELEASE_AUTHORITY_EXPIRED")
        deadline = now + min(self._release["permitTtlSec"], wall_left)
        permit = c.Permit(bindings=copy.deepcopy(expected), expires_monotonic=deadline)
        self._issued[id(permit)] = (frozen, deadline)
        return permit

    def revalidate(self, permit, request):
        c = self._contracts
        _need(isinstance(permit, c.Permit) and id(permit) in self._issued, c, "PERMIT_NOT_ISSUED")
        frozen, deadline = self._issued[id(permit)]
        _need(type(permit.expires_monotonic) in (int, float) and not isinstance(permit.expires_monotonic, bool)
              and math.isfinite(permit.expires_monotonic) and permit.expires_monotonic == deadline,
              c, "PERMIT_DEADLINE_MUTATED")
        _need(_encode(permit.bindings, c) == frozen and _encode(request, c) == frozen,
              c, "PERMIT_BINDING_MUTATED")
        _need(self._monotonic() < deadline, c, "PERMIT_EXPIRED")
        self._fresh()
        _need(_encode(self._expected(request), c) == frozen, c, "REQUEST_BINDING_MISMATCH")
        return permit
