#!/usr/bin/env python3
"""UNEXECUTED DRAFT. Root review required before either command is used.

No tests, source execution, model/network/VM commands, Git mutation or archives.
Only apply may replace three explicitly allowed mechanical files. Unknown
computed imports/copy/fixture edges block; an accepted, byte-pinned S2 package
must supply actual-source proof. This is not a JavaScript interpreter.
"""
from pathlib import Path
import argparse
import ast
import difflib
import hashlib
import json
import os
import re
import shlex
import stat
import subprocess
import sys
import tempfile

ALLOWED = frozenset(("package.json", "deploy/vm-runtime-manifest.json",
                     "podcast/tools/lib/friday-runtime-resources.mjs"))
RUNTIME = "podcast/tools/lib/friday-runtime-resources.mjs"
MANIFEST = "deploy/vm-runtime-manifest.json"
SOURCE = "scripts/friday-operator/SOURCE.json"
NATIVE = "scripts/friday-operator/NATIVE-SOURCE.json"
SOURCE_SHA = "6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae"
M1_SHA = "a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99"
SELECTORS = ("test:ci", "test:friday-cards", "test:bug45")
DIRECT = ("podcast/tools/event-runtime-scope.test.mjs",
          "podcast/tools/lib/event-runtime-context.test.mjs",
          "podcast/tools/lib/podcast-source-freeze.test.mjs",
          "podcast/tools/lib/podcast-web-session.test.mjs",
          "podcast/tools/check-card-source-alignment.test.mjs",
          "podcast/tools/lib/png-rgba-decoder.test.mjs")
NATIVE_NAMES = frozenset(("native_entry.py", "native_adapter.py", "native_capture.py",
                          "native_trust.py", "native_transaction.py", "native_systemd.py"))


class Blocked(Exception):
    pass


def need(value, reason):
    if not value:
        raise Blocked(reason)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def strict_json(raw):
    def pairs(items):
        result = {}
        for key, value in items:
            need(key not in result, "DUPLICATE_JSON_KEY " + key)
            result[key] = value
        return result
    return json.loads(raw, object_pairs_hook=pairs,
                      parse_constant=lambda v: (_ for _ in ()).throw(Blocked("JSON_CONSTANT " + v)))


def relative(name):
    need(isinstance(name, str) and name and not name.startswith("/") and "\\" not in name
         and not any(ord(c) < 32 for c in name)
         and all(p not in ("", ".", "..") for p in name.split("/")), "UNSAFE_RELATIVE_PATH " + repr(name))
    return name


def physical(path):
    path = Path(os.path.abspath(path))
    need(str(path) == str(path.resolve(strict=True)), "PATH_ALIAS " + str(path))
    return path


def regular(repo, name):
    path = repo / relative(name)
    for part in (path, *path.parents):
        if part == repo.parent:
            break
        need(not part.is_symlink(), "SOURCE_ALIAS " + str(part))
    row = path.lstat()
    need(stat.S_ISREG(row.st_mode) and row.st_nlink == 1, "SOURCE_NOT_PRIVATE_REGULAR " + name)
    return path


def read(repo, name):
    path = regular(repo, name)
    with path.open("rb") as stream:
        before = os.fstat(stream.fileno())
        raw = stream.read()
        after = os.fstat(stream.fileno())
    signature = lambda s: (s.st_dev, s.st_ino, s.st_mode, s.st_size, s.st_mtime_ns, s.st_ctime_ns)
    need(signature(before) == signature(after) == signature(path.lstat()), "SOURCE_READ_RACE " + name)
    return raw


def git(repo, *args):
    need(args and args[0] in {"rev-parse", "ls-tree", "for-each-ref", "cat-file", "merge-base"},
         "GIT_MUTATION_FORBIDDEN")
    result = subprocess.run(["git", "--no-optional-locks", "-C", str(repo), *args],
                            capture_output=True, timeout=120,
                            env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"})
    need(result.returncode == 0, "GIT_READ_FAILED " + args[0])
    return result.stdout


def subject(repo, expected):
    need(re.fullmatch(r"[a-f0-9]{40}", expected), "EXPECTED_FULL_HEAD_REQUIRED")
    need(git(repo, "rev-parse", "--show-toplevel").decode().strip() == str(repo), "WRONG_REPO")
    need(git(repo, "rev-parse", "HEAD").decode().strip() == expected, "HEAD_CHANGED")
    return git(repo, "rev-parse", expected + "^{tree}").decode().strip()


def tree_rows(repo, head):
    rows = {}
    for item in git(repo, "ls-tree", "-r", "-z", "--full-tree", head).split(b"\0"):
        if not item:
            continue
        meta, name = item.split(b"\t", 1)
        mode, kind, blob = meta.decode().split()
        name = name.decode()
        need(kind == "blob" and mode in {"100644", "100755", "120000"}, "UNSUPPORTED_GIT_TREE " + name)
        rows[relative(name)] = (mode, blob)
    return rows


def protected_digest(repo, rows):
    """Read ALL tracked bytes outside the three mechanical files, not a subset.

    Git symlinks are compared as their link-text blob; never follow them. Only
    compact count/digest is emitted, with exact failing path on a discrepancy.
    """
    digest = hashlib.sha256()
    count = total = 0
    for name, (mode, blob) in sorted(rows.items()):
        if name in ALLOWED:
            continue
        path = repo / name
        # Refuse aliased ancestor directories even for a tracked symlink leaf.
        for ancestor in path.parents:
            if ancestor == repo.parent:
                break
            need(not ancestor.is_symlink(), "PROTECTED_ANCESTOR_ALIAS " + name)
        before = path.lstat()
        if mode == "120000":
            need(stat.S_ISLNK(before.st_mode), "PROTECTED_TYPE_DRIFT " + name)
            raw = os.readlink(path).encode()
            after = path.lstat()
            need((before.st_dev, before.st_ino, before.st_mode, before.st_mtime_ns, before.st_ctime_ns)
                 == (after.st_dev, after.st_ino, after.st_mode, after.st_mtime_ns, after.st_ctime_ns),
                 "PROTECTED_SYMLINK_READ_RACE " + name)
        else:
            raw = read(repo, name)
            need(bool(before.st_mode & 0o111) == (mode == "100755"), "PROTECTED_MODE_DRIFT " + name)
        actual = hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()
        need(actual == blob, "PROTECTED_BYTES_DRIFT " + name)
        row = {"path": name, "mode": mode, "blob": blob, "bytes": len(raw), "sha256": sha(raw)}
        digest.update(json.dumps(row, sort_keys=True, separators=(",", ":")).encode() + b"\n")
        count += 1
        total += len(raw)
    return {"files": count, "bytes": total, "sha256": digest.hexdigest()}


def refs_digest(repo):
    raw = git(repo, "for-each-ref", "--format=%(refname) %(objectname)")
    return {"sha256": sha(raw), "rows": len(raw.splitlines())}


def pin_ref(repo, ref):
    need(isinstance(ref, dict) and set(ref) == {"path", "bytes", "sha256"}, "EVIDENCE_REF_SCHEMA")
    raw = read(repo, ref["path"])
    need(len(raw) == ref["bytes"] and sha(raw) == ref["sha256"], "EVIDENCE_REF_DRIFT " + ref["path"])
    return raw


def pins_exact(repo, rows):
    seen = set()
    for row in rows:
        name = relative(row["path"])
        need(name not in seen, "DUPLICATE_SOURCE_PIN " + name)
        seen.add(name)
        raw = read(repo, name)
        need(len(raw) == row["bytes"] and sha(raw) == row["sha256"], "ACCEPTED_SOURCE_PIN_DRIFT " + name)
    return seen


def accepted_s2(repo, package_path, expected):
    need(package_path.is_file(), "S2_ACCEPTED_PACKAGE_MISSING " + str(package_path))
    package_path = physical(package_path)
    raw = package_path.read_bytes()
    doc = strict_json(raw)
    need(doc.get("schema") == "c14-final-accepted-s2-closure/v1"
         and doc.get("status") == "ROOT_ACCEPTED_S2"
         and doc.get("acceptedHead") == expected, "S2_NOT_ROOT_ACCEPTED_FOR_EXPECTED_HEAD")
    need(re.fullmatch(r"task_e_[a-f0-9]+", doc.get("nativeTask", "")), "REAL_S2_NATIVE_TASK_REQUIRED")
    decision = strict_json(pin_ref(repo, doc["rootAdoptionRef"]))
    need(str(decision.get("decision", "")).startswith(("ADOPT_", "ACCEPT_")), "ROOT_S2_DECISION_NOT_ACCEPTED")
    names = pins_exact(repo, doc["sourcePins"])
    need("podcast/tools/lib/calendar-source-binding.mjs" in names, "S2_ACTUAL_BINDING_SOURCE_REQUIRED")
    # The normalized package must point back to exact root decision source pins.
    by_path = lambda rows: {r["path"]: (r["bytes"], r["sha256"]) for r in rows}
    need(by_path(decision.get("sourcePostPins", [])) == by_path(doc["sourcePins"]), "S2_ROOT_DECISION_PIN_SET_MISMATCH")
    test_names = pins_exact(repo, doc.get("testPins", []))
    need(doc.get("requiredTests") and len(set(doc["requiredTests"])) == len(doc["requiredTests"]), "S2_ACTUAL_TEST_SET_REQUIRED")
    need(doc.get("requiredTestsRef"), "S2_ACTUAL_TEST_SELECTION_RECEIPT_REQUIRED")
    selection = strict_json(pin_ref(repo, doc["requiredTestsRef"]))
    need(selection.get("schema") == "c14-actual-test-selection/v1"
         and selection.get("tests") == doc["requiredTests"], "S2_ACTUAL_TEST_SELECTION_MISMATCH")
    need(by_path(selection.get("testPins", [])) == by_path(doc["testPins"]), "S2_TEST_SELECTION_PIN_SET_MISMATCH")
    pin_ref(repo, selection["nativeReceiptRef"])
    for name in doc["requiredTests"]:
        need(name in test_names and name.endswith(".test.mjs"), "S2_TEST_NOT_PINNED " + name)
        read(repo, name)  # Absent future tests cannot be borrowed from a design.
    tracked = tree_rows(repo, expected)
    need(names | test_names <= set(tracked), "ACCEPTED_S2_SOURCE_OR_TEST_NOT_COMMITTED")
    for name in names | test_names:
        raw = read(repo, name)
        need(hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest() == tracked[name][1],
             "S2_BYTES_DIFFER_EXPECTED_HEAD " + name)
    need(re.fullmatch(r"[a-f0-9]{40}", doc.get("protectedBaselineHead", "")), "PROTECTED_BASELINE_REQUIRED")
    git(repo, "merge-base", "--is-ancestor", doc["protectedBaselineHead"], expected)
    # Refuse missing actual scan metadata before an expensive full-tree read.
    doc["_validatedScans"] = actual_scans(repo, doc)
    return doc, {"path": str(package_path), "bytes": len(raw), "sha256": sha(raw)}


def invariant_snapshot(repo, package):
    source_raw = read(repo, SOURCE)
    need(sha(source_raw) == SOURCE_SHA, "SOURCE28_MANIFEST_DRIFT")
    source = strict_json(source_raw)
    need(source.get("sourceFiles") == 28 and len(source.get("files", [])) == 28
         and source.get("nativeAllowed") is False and source.get("formal") is False, "SOURCE28_BOUNDARY_DRIFT")
    native_raw = read(repo, NATIVE)
    native = strict_json(native_raw)
    need({r["path"] for r in native["files"]} == NATIVE_NAMES, "NATIVE_SIX_SET_DRIFT")
    need(native.get("sourceFiles") == 28 and native.get("sourceManifest") == "SOURCE.json"
         and native.get("sourceManifestSha256") == SOURCE_SHA, "NATIVE_METADATA_DRIFT")
    rows_sha = sha(json.dumps(source["files"], sort_keys=True, separators=(",", ":")).encode())
    need(native.get("sourceRowsSha256") == rows_sha, "ORIGINAL_SOURCE_ROWS_DRIFT")
    bundle = {SOURCE, NATIVE}
    for prefix, rows in (("source/", source["files"]), ("", native["files"])):
        for row in rows:
            name = "scripts/friday-operator/" + prefix + row["path"]
            raw = read(repo, name)
            need(len(raw) == row["bytes"] and sha(raw) == row["sha256"], "NATIVE36_BYTES_DRIFT " + name)
            bundle.add(name)
    need(len(bundle) == 36, "NATIVE36_COUNT_DRIFT")
    # No old six-SHA recipe: protect actual accepted baseline Git bytes instead.
    baseline = package["protectedBaselineHead"]
    baseline_rows = tree_rows(repo, baseline)
    explicit = set(bundle)
    explicit.update(p for p in baseline_rows if p.startswith("scripts/friday-operator/") and p.endswith(".py"))
    explicit.update((".github/workflows/podcast-ci.yml", ".github/workflows/friday-operator-ci.yml",
                     "scripts/ci/jcv-p3-ci-runner.service"))
    protected = []
    for name in sorted(explicit):
        current = read(repo, name)
        approved = git(repo, "cat-file", "blob", baseline + ":" + name)
        need(current == approved, "PROTECTED_BASELINE_DRIFT " + name)
        protected.append({"path": name, "bytes": len(current), "sha256": sha(current)})
    workflow = read(repo, ".github/workflows/podcast-ci.yml").decode()
    operator = read(repo, ".github/workflows/friday-operator-ci.yml").decode()
    jobs_at = re.search(r"(?m)^jobs:\s*$", workflow)
    need(jobs_at, "WORKFLOW_JOBS_MISSING")
    matches = list(re.finditer(r"(?m)^  ([A-Za-z0-9_-]+):\s*$", workflow[jobs_at.end():]))
    jobs = {}
    for index, match in enumerate(matches):
        start = jobs_at.end() + match.end()
        end = jobs_at.end() + matches[index + 1].start() if index + 1 < len(matches) else len(workflow)
        jobs[match[1]] = workflow[start:end]
    need({"fast", "friday-cards", "bug45"} <= set(jobs), "REQUIRED_JOB_MISSING")
    need(sha((jobs["fast"].rstrip() + "\n").encode()) == M1_SHA, "M1_FAST_BODY_DRIFT")
    need("  friday-operator:" in operator and re.findall(r"timeout-minutes:\s*(\d+)", workflow + operator) == ["45"] * 4, "JOB_45MIN_DRIFT")
    need("RuntimeMaxSec=50min" in read(repo, "scripts/ci/jcv-p3-ci-runner.service").decode(), "RUNNER_50MIN_SOURCE_DRIFT")
    need("python3 podcast/tools/build-desktop-writer-skill.test.py" in jobs["friday-cards"], "REQUIRED_WRITER_SKILL_MISSING")
    need(not re.search(r"(?m)^\s*(?:if|continue-on-error):", jobs["friday-cards"]), "REQUIRED_JOB_BYPASS")
    return {"SOURCE28": 28, "native36": 36, "M1NormalizedFastSha256": M1_SHA,
            "protectedBaselineHead": baseline, "protectedRows": protected,
            "PermitAndCapture": "original SOURCE and native Python/test bytes exact",
            "HAndE": "all refs fingerprinted; write scope excludes every historical source/evidence path"}


# Conservative lexical tokens: comments are removed, quoted/template strings are
# retained as SINGLE tokens so generated source is never resolved against its
# producer directory by mistake. Interpolated/nonliteral edges require proof.
TOKEN = re.compile(r"(?P<space>\s+)|(?P<comment>//[^\n]*|/\*[\s\S]*?\*/)|"
                   r"(?P<string>'(?:\\[\s\S]|[^'\\])*'|\"(?:\\[\s\S]|[^\"\\])*\")|"
                   r"(?P<template>`(?:\\[\s\S]|[^`\\])*`)|(?P<id>[A-Za-z_$][\w$]*)|(?P<other>.)")


def tokens(source):
    result = []
    for match in TOKEN.finditer(source):
        kind = match.lastgroup
        if kind in {"space", "comment"}:
            continue
        value = match[0]
        if kind == "string":
            try:
                value = ast.literal_eval(value)
            except (SyntaxError, ValueError):
                raise Blocked("UNSUPPORTED_JS_STRING_AT " + str(match.start()))
        result.append((kind, value, match.start(), match.end()))
    return result


def js_edges(name, raw):
    source = raw.decode()
    ts = tokens(source)
    imports, gaps = [], []
    def gap(kind, token):
        line = source.count("\n", 0, token[2]) + 1
        # Full source + kind + offset identifies this exact call/string; no
        # private source line or entire fixture is dumped to the report.
        identity = sha((name + "\0" + kind + "\0" + str(token[2]) + "\0" + sha(raw)).encode())
        gaps.append({"id": identity, "kind": kind, "owner": name, "ownerSha256": sha(raw),
                     "line": line, "offset": token[2], "token": str(token[1])[:80]})
    for i, token in enumerate(ts):
        kind, value, _, _ = token
        nxt = ts[i + 1] if i + 1 < len(ts) else (None, None, 0, 0)
        if kind == "id" and value == "from" and nxt[0] == "string":
            imports.append(nxt[1])
        elif kind == "id" and value == "import" and nxt[0] == "string":
            imports.append(nxt[1])
        elif kind == "id" and value in {"import", "require"} and nxt[1] == "(":
            arg = ts[i + 2] if i + 2 < len(ts) else (None, None, 0, 0)
            end = ts[i + 3] if i + 3 < len(ts) else (None, None, 0, 0)
            if arg[0] == "string" and end[1] in {",", ")"}:
                imports.append(arg[1])
            else:
                gap("computed-module-import", token)
        if kind == "id" and value in {"cpSync", "copyFileSync", "copyFile", "cp", "spawn", "spawnSync", "execFile", "execFileSync"} and nxt[1] == "(":
            gap("copy-operation" if "copy" in value.lower() or value in {"cp", "cpSync"} else "child-runtime", token)
        if kind in {"string", "template"} and re.search(r"(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)['\"]\.", value):
            gap("generated-module-text", token)
    return imports, gaps


def array_block(raw, name):
    source = raw.decode()
    match = re.search(r"export const " + re.escape(name) + r" = Object\.freeze\(\[(.*?)\]\)", source, re.S)
    need(match, "RUNTIME_ARRAY_DIALECT " + name)
    ts = tokens(match[1])
    need(all(t[0] == "string" or t[1] == "," for t in ts), "NONLITERAL_RUNTIME_ARRAY " + name)
    values = [t[1] for t in ts if t[0] == "string"]
    need(len(values) == len(set(values)), "DUPLICATE_RUNTIME_ARRAY " + name)
    return match, values


def edge_resolver(repo, package, gap, base_bytes):
    proofs = [p for p in package.get("edgeProofs", []) if p.get("id") == gap["id"]]
    if len(proofs) != 1:
        return None
    proof = proofs[0]
    need(proof.get("owner") == gap["owner"] and proof.get("ownerSha256") == gap["ownerSha256"], "EDGE_PROOF_OWNER_DRIFT " + gap["id"])
    evidence = strict_json(pin_ref(repo, proof["evidenceRef"]))
    need(evidence.get("schema") == "c14-actual-source-edge-witness/v1"
         and evidence.get("id") == gap["id"] and evidence.get("ownerSha256") == gap["ownerSha256"], "EDGE_WITNESS_SCHEMA " + gap["id"])
    mode = evidence.get("mode")
    need(mode in {"local-module-targets", "copied-source-files", "data-only-call"}, "EDGE_WITNESS_MODE " + gap["id"])
    need(bool(evidence.get("nativeReceiptRef")), "ACTUAL_NATIVE_EDGE_RECEIPT_REQUIRED " + gap["id"])
    pin_ref(repo, evidence["nativeReceiptRef"])
    if mode == "data-only-call":
        need(gap["kind"] in {"copy-operation", "child-runtime"} and evidence.get("reason") and not evidence.get("targets"), "EDGE_CANNOT_DISMISS_MODULE_IMPORT")
        return []
    if mode == "copied-source-files":
        need(gap["kind"] == "copy-operation" and evidence.get("files"), "COPY_WITNESS_FILES_REQUIRED")
        seen = set()
        for row in evidence["files"]:
            source = relative(row["source"])
            relative(row["destination"])
            need(source not in seen, "COPY_WITNESS_DUPLICATE " + source)
            seen.add(source)
            current = base_bytes(source)
            need(len(current) == row["bytes"] and sha(current) == row["sha256"], "COPIED_SOURCE_DRIFT " + source)
        for target in evidence.get("requiredLocalTargets", []):
            need(target in seen, "COPY_WITNESS_MISSING_CHILD " + target)
        has_code = any(p.endswith((".mjs", ".js")) for p in seen)
        need(not has_code or evidence.get("executedLocalModules"),
             "COPY_HAS_CODE_WITHOUT_EXECUTED_TARGET_RECEIPT " + gap["id"])
        external = set()
        for row in evidence.get("externalSourceFiles", []):
            name = relative(row["path"])
            raw = base_bytes(name)
            need(len(raw) == row["bytes"] and sha(raw) == row["sha256"], "COPY_EXTERNAL_INPUT_DRIFT " + name)
            external.add(name)
        package.setdefault("_copyWitnesses", {})[gap["id"]] = {
            "owner": gap["owner"], "copied": sorted(seen), "external": sorted(external),
            "entries": evidence.get("executedLocalModules", []), "evidenceRef": proof["evidenceRef"]}
        # Copied tools are fixture inputs, not automatically deployed runtime.
        return []
    targets = evidence.get("targets")
    need(isinstance(targets, list) and targets, "EDGE_ACTUAL_TARGETS_REQUIRED")
    for target in targets:
        base_bytes(relative(target))
    return targets


def actual_scans(repo, package):
    """Require byte-pinned actual syntax-tree/call evidence, never lexer luck.

    This draft does not install a parser or fabricate a scan receipt. A future
    root-approved S2 closure package must pin the real scanner/native receipt.
    Our lexer below is only a disagreement diagnostic, not completeness proof.
    """
    need(package.get("sourceScanRef"), "ACTUAL_SOURCE_SCAN_RECEIPT_REQUIRED")
    doc = strict_json(pin_ref(repo, package["sourceScanRef"]))
    need(doc.get("schema") == "c14-actual-source-scan/v1"
         and doc.get("acceptedHead") == package["acceptedHead"], "SOURCE_SCAN_SUBJECT_DRIFT")
    need(doc.get("producer", {}).get("method") == "syntax-tree-and-call-arguments"
         and doc["producer"].get("tool") and doc["producer"].get("version"), "ACTUAL_PARSER_IDENTITY_REQUIRED")
    pin_ref(repo, doc["nativeReceiptRef"])
    rows = {}
    for row in doc.get("files", []):
        name = relative(row["path"])
        need(name not in rows, "DUPLICATE_SOURCE_SCAN_ROW " + name)
        raw = read(repo, name)
        need(len(raw) == row["bytes"] and sha(raw) == row["sha256"], "SOURCE_SCAN_BYTES_DRIFT " + name)
        need(row.get("complete") is True and not row.get("parseErrors")
             and isinstance(row.get("literalImports"), list)
             and isinstance(row.get("localTargets"), list)
             and isinstance(row.get("computedOrCopyEdges"), list), "INCOMPLETE_SOURCE_SCAN " + name)
        rows[name] = row
    need(rows, "EMPTY_ACTUAL_SOURCE_SCAN")
    return rows


def closure(repo, entries, package, base_bytes, gaps, scans):
    pending, seen = list(entries), set()
    while pending:
        name = relative(pending.pop())
        if name in seen:
            continue
        seen.add(name)
        raw = base_bytes(name)
        specs = []
        found = []
        if name.endswith((".mjs", ".js")):
            need(name in scans, "SOURCE_SCAN_MISSING_ACTUAL_FILE " + name)
            row = scans[name]
            need(row["sha256"] == sha(raw), "SOURCE_SCAN_CHANGED_DURING_CLOSURE " + name)
            # Compare a conservative lexer with real syntax-tree evidence.
            # Any mismatch blocks rather than silently choosing one result.
            diagnostic_specs, _ = js_edges(name, raw)
            specs = row["literalImports"]
            need(set(diagnostic_specs) <= set(specs), "LEXER_PARSER_IMPORT_DISAGREEMENT " + name)
            found = row["computedOrCopyEdges"]
            for spec in specs:
                need(isinstance(spec, str) and not spec.startswith(("/", "file:", "\\")),
                     "EXTERNAL_LOCAL_MODULE_REQUIRES_BOUNDARY_PROOF " + name)
                if not spec.startswith("."):
                    continue  # npm/builtin dependencies remain package-lock inputs.
                child = os.path.normpath(os.path.join(os.path.dirname(name), spec)).replace(os.sep, "/")
                relative(child)
                need(child.endswith((".mjs", ".js", ".json")), "LOCAL_MODULE_EXTENSION_OR_PACKAGE_REQUIRES_PROOF " + name + " " + spec)
                pending.append(child)
            pending.extend(row["localTargets"])
        elif name.endswith((".sh", ".py")) and not name.startswith("scripts/friday-operator/"):
            need(name in scans, "SOURCE_SCAN_MISSING_ACTUAL_FILE " + name)
            row = scans[name]
            need(row["sha256"] == sha(raw), "SOURCE_SCAN_CHANGED_DURING_CLOSURE " + name)
            found = row["computedOrCopyEdges"]
            pending.extend(row["localTargets"])
        for item in found:
            need(item.get("owner") == name and item.get("ownerSha256") == sha(raw)
                 and item.get("id") == sha((name + "\0" + item["kind"] + "\0" + str(item["offset"]) + "\0" + sha(raw)).encode()),
                 "ACTUAL_EDGE_IDENTITY_DRIFT " + name)
            resolved = edge_resolver(repo, package, item, base_bytes)
            if resolved is None:
                gaps[item["id"]] = item
            else:
                pending.extend(resolved)
    return seen


def selector_paths(command):
    argv = shlex.split(command)
    need(len(argv) >= 3 and argv[:2] == ["node", "--test"]
         and not any(t in {";", "&&", "||", "|"} for t in argv), "REQUIRED_SELECTOR_DIALECT")
    paths = [relative(t) for t in argv[2:] if not t.startswith("--")]
    need(all(p.endswith(".test.mjs") and not any(c in p for c in "*?[]") for p in paths), "NONLITERAL_REQUIRED_TEST_PATH")
    need(len(paths) == len(set(paths)), "ORIGINAL_SELECTOR_DUPLICATE")
    return paths


def legacy_friday_literal_contract(entries, base_bytes):
    """The existing test's predicate, read-only; never modify its assertions.

    Parser facts establish actual edges. This independent compatibility check
    prevents a mechanical inventory addition that the original literal/native
    closure tests would reject. A source/test-contract conflict is returned to
    the source owner, not hidden by weakening tests in this controller.
    """
    pattern = re.compile(r'''(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*|\brequire\s*\(\s*)['"](\.[^'"\n]+)['"]''')
    pending, seen = list(entries), set()
    while pending:
        name = relative(pending.pop())
        if name in seen:
            continue
        seen.add(name)
        source = base_bytes(name).decode()
        for match in pattern.finditer(source):
            child = os.path.normpath(os.path.join(os.path.dirname(name), match[1])).replace(os.sep, "/")
            if child.endswith((".mjs", ".js", ".json")):
                pending.append(child)
    return seen


def propose(repo, expected, package):
    original = {p: read(repo, p) for p in ALLOWED}
    tracked = tree_rows(repo, expected)
    scans = package["_validatedScans"]
    source_cache = {}
    def base_bytes(name):
        name = relative(name)
        need(name in tracked, "UNCOMMITTED_RUNTIME_OR_TEST_INPUT " + name)
        if name not in source_cache:
            source_cache[name] = read(repo, name)
        return source_cache[name]
    manifest = strict_json(original[MANIFEST])
    need(manifest.get("schema") == "podcast-vm-runtime/v1" and manifest.get("files"), "VM_MANIFEST_SCHEMA")
    old_rows = {r["path"]: dict(r) for r in manifest["files"]}
    need(len(old_rows) == len(manifest["files"]), "VM_MANIFEST_DUPLICATE")
    need(MANIFEST not in old_rows, "SELF_REFERENTIAL_VM_MANIFEST_PIN")
    for name in old_rows:
        relative(name)
        base_bytes(name)
    entry_match, entry_values = array_block(original[RUNTIME], "FRIDAY_RUNTIME_ENTRYPOINTS")
    code_match, code_values = array_block(original[RUNTIME], "FRIDAY_RUNTIME_CODE")
    _, schemas = array_block(original[RUNTIME], "FRIDAY_RUNTIME_SCHEMAS")
    _, fonts = array_block(original[RUNTIME], "FRIDAY_RUNTIME_FONTS")
    gaps = {}
    friday_entries = ["podcast/" + n for n in entry_values]
    friday = closure(repo, friday_entries, package, base_bytes, gaps, scans)
    all_entries = [p for p in old_rows if p.endswith((".mjs", ".js", ".py", ".sh"))]
    all_entries += [relative(n) for n in package.get("runtimeEntrypoints", [])]
    deployed = closure(repo, all_entries, package, base_bytes, gaps, scans)
    # Scan actual accepted direct tests and their helper imports/copy operations;
    # these are proof inputs, never automatically added to runtime rows.
    required_tests = list(dict.fromkeys((*DIRECT, *package["requiredTests"])))
    fixture_entries = required_tests + package.get("fixtureProducers", [])
    fixture = closure(repo, fixture_entries, package, base_bytes, gaps, scans)
    checked_copies = set()
    while set(package.get("_copyWitnesses", {})) - checked_copies:
        identity = next(iter(set(package["_copyWitnesses"]) - checked_copies))
        checked_copies.add(identity)
        witness = package["_copyWitnesses"][identity]
        copied_closure = closure(repo, witness["entries"], package, base_bytes, gaps, scans)
        absent = copied_closure - set(witness["copied"]) - set(witness["external"])
        need(not absent, "ACTUAL_FIXTURE_COPY_IMPORT_GAP " + identity + " " + repr(sorted(absent)))
    for test in required_tests:
        need(test.endswith(".test.mjs"), "INVALID_DIRECT_TEST " + test)
        base_bytes(test)
    friday_new = sorted(n[len("podcast/"):] for n in friday
                        if n.startswith("podcast/") and n.endswith((".mjs", ".js", ".json")) and n[len("podcast/"):] not in set(code_values + schemas + fonts))
    need(all(n.startswith("tools/") for n in friday_new), "FRIDAY_NEW_NONCODE_RESOURCE_REQUIRES_ROOT_DESIGN " + repr(friday_new))
    need(all(re.fullmatch(r"tools/[A-Za-z0-9_./-]+", n) for n in friday_new),
         "RUNTIME_NAME_REQUIRES_QUOTING_REVIEW " + repr(friday_new))
    # Preserve old runtime names. Only necessary reachable members may be added.
    for old in code_values:
        if old.endswith((".mjs", ".js")):
            need("podcast/" + old in friday, "OLD_FRIDAY_MEMBER_NO_LONGER_REACHABLE " + old)
    legacy = legacy_friday_literal_contract(friday_entries, base_bytes)
    incompatible = sorted(p for p in code_values + friday_new if p.endswith(".mjs") and "podcast/" + p not in legacy)
    need(not incompatible, "EXISTING_FRIDAY_CLOSURE_CONTRACT_REQUIRES_SOURCE_OWNER " + repr(incompatible))
    body = code_match[1]
    addition = "".join("  '" + n + "',\n" for n in friday_new)
    source = original[RUNTIME].decode()
    updated_runtime = (source[:code_match.start(1)] + body + addition + source[code_match.end(1):]).encode()
    for name in ("FRIDAY_RUNTIME_ENTRYPOINTS", "FRIDAY_RUNTIME_SCHEMAS", "FRIDAY_RUNTIME_FONTS"):
        need(array_block(updated_runtime, name)[1] == array_block(original[RUNTIME], name)[1], "NONCODE_RUNTIME_ARRAY_CHANGED " + name)
    pkg = strict_json(original["package.json"])
    before_scripts = dict(pkg["scripts"])
    selected = set()
    for selector in SELECTORS:
        selected.update(selector_paths(pkg["scripts"][selector]))
    # Existing isolated core + extras also belong to required fast execution.
    selected.update(selector_paths(pkg["scripts"]["test:podcast-runtime"]))
    iso = base_bytes("podcast/tools/test-isolated-runtime.mjs").decode()
    extra = re.search(r"export const FIXED_EXTRA_TESTS = Object.freeze\(\[(.*?)\]\)", iso, re.S)
    need(extra, "ISOLATED_FIXED_EXTRA_DIALECT")
    selected.update(t[1] for t in tokens(extra[1]) if t[0] == "string")
    for name in selected:
        base_bytes(name)
    additions = [p for p in required_tests if p not in selected]
    pkg["scripts"]["test:ci"] += "".join(" " + p for p in additions)
    for selector in SELECTORS:
        need(set(selector_paths(before_scripts[selector])) <= set(selector_paths(pkg["scripts"][selector])), "ORIGINAL_REQUIRED_SELECTOR_REMOVED")
    need(all(before_scripts[k] == v for k, v in pkg["scripts"].items() if k != "test:ci"), "OTHER_SCRIPT_CHANGED")
    updated_pkg = encode(pkg)
    virtual = {RUNTIME: updated_runtime, "package.json": updated_pkg}
    # No fixed 511/507 overwrite. Retain all current rows and add only actual
    # deployed closure plus shared Friday static resources.
    additions_to_manifest = deployed | {"podcast/" + p for p in code_values + friday_new + schemas + fonts}
    needed = set(old_rows) | additions_to_manifest
    new_rows = []
    for name in sorted(needed):
        raw = virtual[name] if name in virtual else base_bytes(name)
        row = dict(old_rows.get(name, {"path": name}))
        row["sha256"] = sha(raw)
        if "bytes" in row:
            row["bytes"] = len(raw)
        new_rows.append(row)
    manifest["files"] = new_rows
    virtual[MANIFEST] = encode(manifest)
    need(set(old_rows) <= {r["path"] for r in new_rows}, "EXISTING_VM_ROW_REMOVED")
    for row in new_rows:
        raw = virtual[row["path"]] if row["path"] in virtual else base_bytes(row["path"])
        need(row["sha256"] == sha(raw), "VIRTUAL_RUNTIME_REHASH_FAILED " + row["path"])
    need(set(virtual) == ALLOWED, "MECHANICAL_WRITE_SCOPE_CHANGED")
    changes = [{"path": p, "oldBytes": len(original[p]), "oldSha256": sha(original[p]),
                "newBytes": len(virtual[p]), "newSha256": sha(virtual[p])} for p in sorted(ALLOWED)]
    return original, virtual, {"changes": changes, "newFridayMembers": friday_new,
                              "newVMRows": sorted(set(needed) - set(old_rows)), "VMRowsBefore": len(old_rows),
                              "VMRowsAfter": len(new_rows), "addedRequiredTestPaths": additions,
                              "allRequiredTestsExist": True, "actualS2Tests": len(package["requiredTests"]),
                              "FridayClosureFiles": len(friday), "deployedClosureFiles": len(deployed),
                              "fixtureClosureFiles": len(fixture), "unknownEdges": list(gaps.values()),
                              "actualCopyWitnessesChecked": len(checked_copies), "proposalComplete": not gaps}


def out_path(repo, supplied, create):
    out = Path(os.path.abspath(supplied))
    parent = physical(out.parent)
    need(out.parent == parent and not out.is_symlink(), "OUTPUT_ALIAS")
    review = repo / "podcast/review"
    need(out.is_relative_to(review) and out != review, "OUTPUT_MUST_BE_NEW_REVIEW_SUBDIRECTORY")
    if create:
        out.mkdir(mode=0o700, exist_ok=False)
    else:
        physical(out)
    return out


def atomic_replace(path, raw, expected_raw, mode):
    need(path.read_bytes() == expected_raw and not path.is_symlink(), "WRITE_CAS_REFUSED " + str(path))
    fd, temp = tempfile.mkstemp(prefix=".closure-", dir=path.parent)
    try:
        os.fchmod(fd, mode)
        with os.fdopen(fd, "wb") as stream:
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
        need(path.read_bytes() == expected_raw and not path.is_symlink(), "WRITE_CAS_CHANGED " + str(path))
        os.replace(temp, path)
        directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        if os.path.lexists(temp):
            os.unlink(temp)


def preflight(args, repo, package, package_ref):
    tree = subject(repo, args.expected_head)
    rows = tree_rows(repo, args.expected_head)
    for name in ALLOWED:
        raw = read(repo, name)
        need(hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest() == rows[name][1],
             "MECHANICAL_INPUT_DIFFERS_EXPECTED_HEAD_SAVE_FOREIGN_EDITS " + name)
    protected = protected_digest(repo, rows)
    refs = refs_digest(repo)
    invariants = invariant_snapshot(repo, package)
    original, proposed, detail = propose(repo, args.expected_head, package)
    need(protected_digest(repo, rows) == protected and refs_digest(repo) == refs, "PREFLIGHT_SUBJECT_DRIFT")
    out = out_path(repo, args.out, create=True)
    diffs = []
    for name in sorted(ALLOWED):
        token = name.replace("/", "__")
        (out / (token + ".before")).write_bytes(original[name])
        (out / (token + ".proposed")).write_bytes(proposed[name])
        diffs.extend(difflib.unified_diff(original[name].decode().splitlines(True), proposed[name].decode().splitlines(True),
                                        fromfile="a/" + name, tofile="b/" + name))
    (out / "proposed.patch").write_text("".join(diffs))
    status = "READY_FOR_ROOT_REVIEW_NOT_APPLIED" if detail["proposalComplete"] else "BLOCKED_UNKNOWN_DYNAMIC_OR_FIXTURE_GAPS"
    plan = {"schema": "c14-mechanical-closure-plan/v1", "status": status,
            "repo": str(repo), "head": args.expected_head, "tree": tree, "acceptedS2Package": package_ref,
            "protected": protected, "refs": refs, "invariants": invariants, "proposal": detail,
            "scriptSha256": sha(Path(__file__).read_bytes()), "writeAllowlist": sorted(ALLOWED)}
    (out / "plan.json").write_bytes(encode(plan))
    print(json.dumps({"status": plan["status"], "out": str(out), "unknownEdgeCount": len(detail["unknownEdges"]),
                      "proposalComplete": detail["proposalComplete"]}, ensure_ascii=False))
    need(detail["proposalComplete"], "SEE_BLOCKED_PLAN_FOR_CONCRETE_DYNAMIC_OR_FIXTURE_GAPS")


def apply(args, repo, package, package_ref):
    # Recompute every proposal and exact protected input before any replacement.
    # A hand-edited plan/proposed file cannot substitute for this calculation.
    out = out_path(repo, args.out, create=False)
    need(not any((out / n).exists() for n in ("apply.json", "apply-refused.json", "apply-attempt.json")),
         "APPLY_ATTEMPT_ALREADY_RECORDED")
    plan = strict_json((out / "plan.json").read_bytes())
    need(plan.get("status") == "READY_FOR_ROOT_REVIEW_NOT_APPLIED"
         and plan.get("repo") == str(repo) and plan.get("head") == args.expected_head
         and plan.get("acceptedS2Package") == package_ref
         and plan.get("scriptSha256") == sha(Path(__file__).read_bytes()), "PLAN_OR_SCRIPT_CHANGED")
    tree = subject(repo, args.expected_head)
    rows = tree_rows(repo, args.expected_head)
    need(tree == plan["tree"] and protected_digest(repo, rows) == plan["protected"]
         and refs_digest(repo) == plan["refs"], "APPLY_INPUT_DRIFT")
    need(invariant_snapshot(repo, package) == plan["invariants"], "PROTECTED_INVARIANT_DRIFT")
    original, proposed, detail = propose(repo, args.expected_head, package)
    need(detail["proposalComplete"] and detail == plan["proposal"], "RECOMPUTED_PROPOSAL_CHANGED_OR_BLOCKED")
    for name in ALLOWED:
        token = name.replace("/", "__")
        need((out / (token + ".before")).read_bytes() == original[name]
             and (out / (token + ".proposed")).read_bytes() == proposed[name], "REVIEWED_BYTES_CHANGED " + name)
    modes = {name: stat.S_IMODE(regular(repo, name).stat().st_mode) for name in ALLOWED}
    # Exclusive, durable attempt marker. No second controller may enter this
    # reviewed output; failure does not clear it or pretend no attempt occurred.
    with (out / "apply-attempt.json").open("xb") as stream:
        stream.write(encode({"head": args.expected_head, "acceptedS2Package": package_ref,
                             "status": "ENTERING_MECHANICAL_APPLY_NO_TESTS_OR_GIT_MUTATION"}))
        stream.flush()
        os.fsync(stream.fileno())
    written = []
    try:
        subject(repo, args.expected_head)
        for name in sorted(ALLOWED):
            atomic_replace(regular(repo, name), proposed[name], original[name], modes[name])
            written.append(name)
        need(protected_digest(repo, rows) == plan["protected"] and refs_digest(repo) == plan["refs"], "POST_APPLY_PROTECTED_DRIFT")
        need(invariant_snapshot(repo, package) == plan["invariants"], "POST_APPLY_INVARIANT_DRIFT")
        subject(repo, args.expected_head)
        for name in ALLOWED:
            need(read(repo, name) == proposed[name], "POST_APPLY_MECHANICAL_DRIFT " + name)
        receipt = {"status": "APPLIED_MECHANICAL_FILES_ONLY_NOT_CI_OR_FREEZE", "head": args.expected_head,
                   "changes": detail["changes"], "protectedReadbackExact": True, "refsUnchanged": True,
                   "testsRun": 0, "archivesCreated": 0}
        with (out / "apply.json").open("xb") as stream:
            stream.write(encode(receipt))
        print(json.dumps(receipt))
    except BaseException as error:
        # Roll back ONLY our own still-matching proposed bytes, never a foreign
        # edit. A refused rollback is preserved as a concrete manual blocker.
        rollback = []
        for name in reversed(written):
            try:
                atomic_replace(regular(repo, name), original[name], proposed[name], modes[name])
                rollback.append({"path": name, "ownBytesRestored": True})
            except BaseException as restore_error:
                rollback.append({"path": name, "ownBytesRestored": False, "reason": str(restore_error)})
        with (out / "apply-refused.json").open("xb") as stream:
            stream.write(encode({"status": "REFUSED_NO_CI_CLAIM", "error": str(error), "rollback": rollback}))
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=("preflight", "apply"))
    parser.add_argument("--repo", required=True)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--accepted-s2-package", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    repo = physical(args.repo)
    subject(repo, args.expected_head)
    # Deliberately before out creation or any source replacement. Missing,
    # design-only, candidate, different-head or incomplete S2 packages refuse.
    package, package_ref = accepted_s2(repo, Path(args.accepted_s2_package), args.expected_head)
    if args.stage == "preflight":
        preflight(args, repo, package, package_ref)
    else:
        apply(args, repo, package, package_ref)


if __name__ == "__main__":
    try:
        main()
    except (Blocked, KeyError, ValueError, OSError, subprocess.SubprocessError) as error:
        print(json.dumps({"status": "BLOCKED", "reason": str(error), "testsRun": 0,
                          "CICloudPiVMNetwork": 0}, ensure_ascii=False), file=sys.stderr)
        raise SystemExit(2)
