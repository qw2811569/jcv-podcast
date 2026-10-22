#!/usr/bin/env python3
"""Fixed native entry: verify the immutable closure before executing repo code."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
from types import MappingProxyType, ModuleType

BOOTSTRAP = Path("/etc/jcv-podcast/friday-bootstrap.json")
ARTIFACTS = Path("/opt/jcv-podcast/friday-operator")
LIMIT = 64 * 1024 * 1024
NATIVE_FILES = frozenset(("native_entry.py", "native_adapter.py", "native_trust.py",
                          "native_capture.py", "native_transaction.py", "native_systemd.py"))
SOURCE_SHA256 = "6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae"
CANDIDATE_RELEASE = "__FIRST_BASELINE_CANDIDATE__"
CANDIDATE_SCHEMA = "friday-native-first-baseline/v1"


class EntryRefused(RuntimeError):
    """Static public codes only."""


def need(value, reason):
    if not value:
        raise EntryRefused(reason)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def strict_json(raw):
    def unique(pairs):
        value = {}
        for key, item in pairs:
            need(key not in value, "DUPLICATE_JSON_KEY")
            value[key] = item
        return value

    def nonfinite(_):
        raise EntryRefused("NONFINITE_JSON")

    try:
        return json.loads(raw, object_pairs_hook=unique, parse_constant=nonfinite)
    except (ValueError, UnicodeError, RecursionError):
        raise EntryRefused("INVALID_JSON") from None


def _signature(row):
    return (row.st_dev, row.st_ino, row.st_mode, row.st_uid, row.st_gid,
            row.st_size, row.st_mtime_ns, row.st_ctime_ns)


def read_regular(path, *, trusted=False):
    """Read original no-follow descriptions; code needs independent root custody."""
    path = Path(path)
    need(path.is_absolute() and str(path) == os.path.normpath(str(path)),
         "ABSOLUTE_PHYSICAL_PATH_REQUIRED")
    directory = os.open("/", os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
    try:
        if trusted:
            root = os.fstat(directory)
            need(root.st_uid == 0 and stat.S_IMODE(root.st_mode) & 0o022 == 0,
                 "ROOT_CUSTODY_REQUIRED")
        for part in path.parts[1:-1]:
            successor = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW |
                                os.O_CLOEXEC, dir_fd=directory)
            os.close(directory)
            directory = successor
            if trusted:
                row = os.fstat(directory)
                need(row.st_uid == 0 and stat.S_IMODE(row.st_mode) & 0o022 == 0,
                     "ROOT_CUSTODY_REQUIRED")
        fd = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK |
                     os.O_CLOEXEC, dir_fd=directory)
        try:
            before = os.fstat(fd)
            need(stat.S_ISREG(before.st_mode) and before.st_size <= LIMIT,
                 "BOUNDED_REGULAR_REQUIRED")
            if trusted:
                need(before.st_uid == 0 and stat.S_IMODE(before.st_mode) & 0o022 == 0,
                     "ROOT_CUSTODY_REQUIRED")
            chunks, size = [], 0
            while True:
                block = os.read(fd, min(1024 * 1024, LIMIT + 1 - size))
                if not block:
                    break
                size += len(block)
                need(size <= LIMIT, "BOUNDED_REGULAR_REQUIRED")
                chunks.append(block)
            need(_signature(before) == _signature(os.fstat(fd)) ==
                 _signature(os.stat(path.name, dir_fd=directory, follow_symlinks=False)),
                 "INPUT_READ_RACE")
            return b"".join(chunks), _signature(before)
        finally:
            os.close(fd)
    finally:
        os.close(directory)


def source_rows(rows):
    need(type(rows) is list and bool(rows), "SOURCE_ROWS_REQUIRED")
    result = {}
    for row in rows:
        need(type(row) is dict and set(row) == {"path", "bytes", "sha256"},
             "SOURCE_ROW_SCHEMA")
        path = row["path"]
        need(type(path) is str and path and not path.startswith("/") and
             chr(92) not in path and not any(ord(c) < 32 for c in path) and
             all(part not in ("", ".", "..") for part in path.split("/")),
             "SOURCE_PATH_SCOPE")
        need(path not in result and type(row["bytes"]) is int and
             0 <= row["bytes"] <= LIMIT and type(row["sha256"]) is str and
             re.fullmatch("[0-9a-f]{64}", row["sha256"]), "SOURCE_ROW_SCHEMA")
        result[path] = row
    return result


def validate_bundle(raws):
    """Pure closure check, independent of filesystem custody."""
    need(SOURCE_SHA256 == sha(raws.get("SOURCE.json", b"")), "ORIGINAL_SOURCE_DRIFT")
    original = strict_json(raws["SOURCE.json"])
    need(type(original) is dict and original.get("nativeAllowed") is False and
         original.get("formal") is False and original.get("sourceFiles") == 28,
         "ORIGINAL_SYNTHETIC_BOUNDARY_DRIFT")
    original_rows = source_rows(original.get("files"))
    need(len(original_rows) == 28, "ORIGINAL_SOURCE_SCOPE")
    native = strict_json(raws.get("NATIVE-SOURCE.json", b""))
    need(type(native) is dict and native.get("schema") == "friday-native-source/v1" and
         native.get("sourceManifest") == "SOURCE.json" and
         native.get("sourceManifestSha256") == SOURCE_SHA256 and
         native.get("sourceFiles") == 28, "NATIVE_SOURCE_SCHEMA")
    native_rows = source_rows(native.get("files"))
    need(set(native_rows) == NATIVE_FILES, "NATIVE_CLOSURE_INCOMPLETE")
    expected = {"SOURCE.json", "NATIVE-SOURCE.json", *NATIVE_FILES,
                *("source/" + name for name in original_rows)}
    need(set(raws) == expected, "BOOTSTRAP_CLOSURE_SCOPE")
    for prefix, rows in (("source/", original_rows), ("", native_rows)):
        for path, row in rows.items():
            raw = raws[prefix + path]
            need(len(raw) == row["bytes"] and sha(raw) == row["sha256"],
                 "VERIFIED_SOURCE_BYTES_DRIFT")
    rows_sha = sha(json.dumps(original["files"], sort_keys=True,
                              separators=(",", ":")).encode())
    need(native.get("sourceRowsSha256") == rows_sha, "SOURCE_ROWS_DRIFT")


def verified_modules():
    bootstrap_raw, bootstrap_witness = read_regular(BOOTSTRAP, trusted=True)
    bootstrap = strict_json(bootstrap_raw)
    need(type(bootstrap) is dict and set(bootstrap) == {"schema", "artifactRoot", "files"}
         and bootstrap["schema"] == "friday-native-bootstrap/v1", "BOOTSTRAP_SCHEMA")
    root = Path(bootstrap["artifactRoot"])
    need(root.is_absolute() and root.parent == ARTIFACTS and
         re.fullmatch("[A-Za-z0-9_-][A-Za-z0-9_.-]{0,79}", root.name) is not None and
         Path(__file__).absolute() == root / "native_entry.py", "FIXED_ARTIFACT_ENTRY_REQUIRED")
    rows = source_rows(bootstrap["files"])
    raws, witnesses = {}, {}
    for name, row in rows.items():
        raw, witness = read_regular(root / name, trusted=True)
        need(len(raw) == row["bytes"] and sha(raw) == row["sha256"], "BOOTSTRAP_PIN_DRIFT")
        raws[name], witnesses[name] = raw, witness
    validate_bundle(raws)
    need(sys.flags.isolated and sys.dont_write_bytecode, "ISOLATED_PYTHON_ENTRY_REQUIRED")
    need(sha(read_regular(Path(__file__), trusted=True)[0]) == sha(raws["native_entry.py"]),
         "ENTRY_BYTES_DRIFT")

    def recheck():
        current, witness = read_regular(BOOTSTRAP, trusted=True)
        need(current == bootstrap_raw and witness == bootstrap_witness, "BOOTSTRAP_CUSTODY_DRIFT")
        for name, original in raws.items():
            current, witness = read_regular(root / name, trusted=True)
            need(current == original and witness == witnesses[name], "ARTIFACT_CUSTODY_DRIFT")

    recheck()
    modules = {}
    bundle = MappingProxyType(dict(raws))
    # Read-only acquisition provenance of THIS verified closure (raw hashes and
    # custody witnesses); never selectable by the caller or the envelope.
    provenance = MappingProxyType({
        "bootstrap": MappingProxyType({"path": str(BOOTSTRAP), "rawSha256": sha(bootstrap_raw),
                                       "witness": tuple(bootstrap_witness)}),
        "artifactRoot": str(root),
        "files": MappingProxyType({name: MappingProxyType({"sha256": sha(raws[name]),
                                                           "witness": tuple(witnesses[name])})
                                   for name in sorted(raws)})})
    for name in ("native_systemd", "native_adapter", "native_trust", "native_capture", "native_transaction"):
        module = ModuleType("_jcv_verified_" + name)
        module.__file__ = str(root / (name + ".py"))
        module.__dict__.update(_VERIFIED_BUNDLE=bundle,
                               _BOOTSTRAP_RECHECK=recheck,
                               _BOOTSTRAP_PROVENANCE=provenance,
                               _PINNED_NATIVE_MODULES=modules)
        sys.modules[module.__name__] = module
        exec(compile(bundle[name + ".py"], module.__file__, "exec"), module.__dict__)
        modules[name] = module
    recheck()
    return modules


def parser():
    result = argparse.ArgumentParser(allow_abbrev=False)
    result.add_argument("action", choices=("inspect", "apply", "restore"))
    result.add_argument("--plan", required=True)
    result.add_argument("--plan-sha256", required=True)
    result.add_argument("--release", required=True)
    return result


def main(argv=None):
    args = parser().parse_args(argv)
    try:
        need(re.fullmatch("[0-9a-f]{64}", args.plan_sha256) is not None,
             "PLAN_SHA256_REQUIRED")
        raw, _ = read_regular(Path(args.plan))
        need(sha(raw) == args.plan_sha256, "PLAN_SHA256_MISMATCH")
        document = strict_json(raw)
        if args.release == CANDIDATE_RELEASE or (type(document) is dict and "candidate" in document):
            # Inspect-only exact envelope; refused before any module, policy,
            # Permit, backend or WAL for apply/restore or any other shape.
            need(args.action == "inspect" and args.release == CANDIDATE_RELEASE and
                 type(document) is dict and set(document) == {"release", "candidate"} and
                 document["release"] == CANDIDATE_RELEASE and document["candidate"] == CANDIDATE_SCHEMA,
                 "CANDIDATE_ENVELOPE_SCHEMA")
            modules = verified_modules()
            result = modules["native_adapter"].first_baseline_candidate(raw)
            print(json.dumps(result, sort_keys=True))
            return 0 if result.get("status") != "BLOCKED" else 3
        fields = {"release", "transaction"} if args.action == "restore" else {"release", "plan"}
        need(type(document) is dict and set(document) == fields and
             type(document["release"]) is str and document["release"] == args.release,
             "REQUEST_ENVELOPE_SCHEMA")
        modules = verified_modules()
        session = modules["native_adapter"].host_session(
            release_id=args.release, plan_bytes=raw, operation=args.action,
            transaction=document.get("transaction"))
        if args.action == "inspect":
            result = session.inspect()
        elif args.action == "apply":
            result = session.execute()
        else:
            result = session.restore(document["transaction"])
        print(json.dumps(result, sort_keys=True))
        return 0 if result.get("status") not in ("BLOCKED", "HELD_REQUIRES_OWNER") else 3
    except (FileNotFoundError, PermissionError):
        reason = "NATIVE_TRUST_WIRING_NOT_PROVISIONED"
    except EntryRefused as error:
        reason = str(error)
    except Exception as error:
        reason = str(error) if re.fullmatch("[A-Z][A-Z0-9_]{2,119}", str(error)) else "NATIVE_ENTRY_REFUSED"
    print(json.dumps({"status": "BLOCKED", "reason": reason,
                      "formal": False, "deployAllowed": False}, sort_keys=True))
    return 3


if __name__ == "__main__":
    raise SystemExit(main())
