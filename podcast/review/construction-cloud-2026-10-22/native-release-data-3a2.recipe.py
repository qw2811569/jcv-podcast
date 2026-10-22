"""Root REPL data-producer recipe: G1/G2/G5/G6 for frozen source 3a2a6d1c (tree d7cf2a89).

Operational fragment only.  NOT a CLI, dispatcher, Permit path or manager/unit/systemd
caller; never applies or restores.  Native code comes only from the caller's
``modules = entry['verified_modules']()`` (native_entry.py:154-203); this file imports
the standard library only.  Every staging-observed value is a required keyword argument
(no default, no guess, no synthetic stand-in); an absent or inconsistent value raises
RecipeRefused / contracts.Refused and the caller stops.  Approval is the caller's explicit
``approved_capture_sha256``; no verdict, ACCEPT or runAllowed is ever produced here -- review
verdicts are only transcribed from the reviewers' own raw bytes.

Root TTY use (as root).  Privileged load ONLY from a Root-owned, non-writable copy whose
sha256 Root has compared with the reviewed delivery -- never from the writable repo checkout:
    import runpy
    entry   = runpy.run_path(<root-installed native_entry.py>)
    modules = entry['verified_modules']()
    recipe  = runpy.run_path(<Root-owned sha-checked copy of this file>)
    ctx     = recipe['context'](modules)
    ... steps in the order of native-release-data-3a2.md; afterwards only entry['main']([...]).
The data-only preflight below is NEVER native acceptance; the full verify_release runs only in
entry['main'](['inspect', ...]) after the real append and the F5 check.
"""
import copy
import hashlib
import json
import os
import re
import stat
import tarfile
import time
from pathlib import Path

# Facts Root already observed for the frozen source (work order 2026-10-22).  They are
# assertions on the caller's Refs, never substitutes for them.
EXPECTED = {
    "head": "3a2a6d1c639bd6391ec899e252723ac186682dae",
    "tree": "d7cf2a89b70c1419715e426f63f2346d97f3ada5",
    "rows": 7704, "rowBytes": 841223243,
    "artifactBytes": 291032456,
    "artifactSha256": "451f6a8c2a02e479250692c142c2de8bf7adbb163c306240f041b54d68cf1b2e",
    "manifestSha256": "e6cb50116385c2c43796d4e367f1b90392e0fdb171b1fff6b8b4c6292370cd72",
    "sourceManifestSha256": "6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae",
}
VERIFIED = ("native_systemd", "native_adapter", "native_trust", "native_capture", "native_transaction")
NATIVE6 = ("native_entry.py", "native_adapter.py", "native_trust.py", "native_capture.py",
           "native_transaction.py", "native_systemd.py")
OPERATOR_DIR = "scripts/friday-operator/"
PROVIDERS = {"codex": "openai", "claude": "anthropic"}           # native_trust.py:1041
VERDICT_KEYS = {"provider", "status", "runAllowed", "scope", "round", "target", "tree", "planDigest"}
LEASE_TOKEN = re.compile(r"[A-Za-z0-9._:-]{16,256}\Z")           # native_adapter.py:227-228
MIN_WINDOW_SEC = 300


class RecipeRefused(RuntimeError):
    """Static reason; the caller stops at this gate."""


def need(ok, reason):
    if not ok:
        raise RecipeRefused(reason)


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True,
                      allow_nan=False).encode()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def noted(value, source_note, reason):
    """Every caller parameter carries a non-empty note of where it was observed."""
    need(value is not None and type(source_note) is str and source_note.strip(), reason)
    return value


# ---- context -----------------------------------------------------------------------

def context(modules):
    need(type(modules) is dict and set(VERIFIED) <= set(modules), "VERIFIED_MODULES_REQUIRED")
    need(os.geteuid() == 0, "ROOT_REQUIRED")
    trust = modules["native_trust"]
    contracts = modules["native_adapter"]._contracts()             # native_adapter.py:715-718
    doc, private = trust._host_document(contracts)                 # native_trust.py:235-293
    return {"trust": trust, "contracts": contracts, "adapter": modules["native_adapter"],
            "host": doc, "hostPrivate": private, "vault": Path(doc["vaultRoot"])}


def require_window(fixture):
    """Reads ONLY the frozen 3600 s deadline value of the fixture Root's TTY holds
    (native_systemd.py:2615, :4426-4431).  The holder stays opaque: no method call, no
    renewal, no holder change; holding, check() and close() belong to the real Root TTY."""
    left = fixture._deadline - time.monotonic()
    need(left >= MIN_WINDOW_SEC, "F5_WINDOW_UNDER_300S")
    return left


def vault_path(ctx, path):
    trust, contracts, vault = ctx["trust"], ctx["contracts"], ctx["vault"]
    p = trust._absolute(path, contracts)                          # native_trust.py:117-123
    try:
        rel = p.relative_to(vault)
    except ValueError:
        raise RecipeRefused("PATH_OUTSIDE_VAULT") from None
    need(p != vault and rel.parts[0] not in (trust.CANDIDATE_DIR, trust.PREP_DIR), "PATH_NAMESPACE")
    return p


def read_ref(ctx, ref, observed=None):
    return ctx["trust"]._read_ref(ref, ctx["vault"], ctx["contracts"], {} if observed is None else observed)


def vault_write(ctx, path, raw):
    """Exclusive root 0600 create of exact bytes at a caller-named vault path whose parent
    directory Root already created; no mkdir, no overwrite.  Read back through _read_ref."""
    trust, contracts = ctx["trust"], ctx["contracts"]
    p = vault_path(ctx, path)
    need(type(raw) is bytes and len(raw) <= trust.MAX_DOCUMENT, "VAULT_WRITE_INPUT")
    trust._secure_parents(p, contracts, include=False)            # native_trust.py:134-142
    dfd = os.open(str(p.parent), os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        fd = os.open(p.name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600,
                     dir_fd=dfd)
        try:
            os.fchmod(fd, 0o600)
            view = memoryview(raw)
            while view:
                view = view[os.write(fd, view):]
            os.fsync(fd)
        finally:
            os.close(fd)
        os.fsync(dfd)
    finally:
        os.close(dfd)
    ref = {"path": str(p), "bytes": len(raw), "sha256": sha(raw)}
    need(read_ref(ctx, ref) == raw, "VAULT_READBACK")
    return ref


# ---- G1: approved exact baseline --------------------------------------------------------

def approve_baseline(ctx, *, candidate_id, sidecar_sha256, approved_capture_sha256, approved_baseline_path):
    """candidate_id / sidecar_sha256: the inspect output of the candidate run
    (native_capture.py:1124-1130).  approved_capture_sha256: the sha Root itself reviewed and
    approved -- passed explicitly, never inferred.  The original stays in candidates/."""
    trust, contracts, guard = ctx["trust"], ctx["contracts"], ctx["contracts"].guard
    need(type(candidate_id) is str and re.fullmatch(r"fb-[0-9a-f]{32}", candidate_id) is not None,
         "CANDIDATE_ID")
    need(type(approved_capture_sha256) is str and re.fullmatch(r"[0-9a-f]{64}", approved_capture_sha256),
         "APPROVED_SHA_REQUIRED")
    sink = ctx["vault"] / trust.CANDIDATE_DIR
    side_raw, _ = trust._read_regular(sink / (candidate_id + ".sidecar.json"), contracts)
    need(sha(side_raw) == sidecar_sha256, "SIDECAR_SHA_MISMATCH")
    side = trust._strict_json(side_raw, contracts)
    need(type(side) is dict and side.get("schema") == "friday-native-first-baseline-candidate/v1" and
         side.get("candidate") == candidate_id and side.get("review") == "UNREVIEWED" and
         side.get("approved") is False and side.get("formal") is False and side.get("deployAllowed") is False and
         side.get("result") == "COMPLETE" and type(side.get("capture")) is dict and
         side["capture"].get("name") == candidate_id + ".capture.json",
         "CANDIDATE_SIDECAR")                                      # native_capture.py:1096-1101
    expected = {"path": str(sink / side["capture"]["name"]), "bytes": side["capture"]["bytes"],
                "sha256": side["capture"]["sha256"]}
    raw, _ = trust._read_regular(Path(expected["path"]), contracts, expected=expected)
    need(sha(raw) == approved_capture_sha256, "APPROVED_SHA_MISMATCH")
    document = trust._strict_json(raw, contracts)
    need(type(document) is dict and set(document) == set(guard.CAPTURE_KEYS), "FIVE_FIELD_CAPTURE")
    guard._validate(guard._capture(contracts.Capture(**document)))  # same call as native_trust.py:1270-1271
    snap = document["snapshot"]
    coverage = snap["coverage"]
    # The exact original set, every value True; no count literal, nothing added or removed
    # (capture_guard.py:16-20 and :90-92; friday_operator.py:28-31 and :242).
    need(set(coverage) == set(guard.COVERAGE_KEYS) == set(contracts.operator.COVERAGE) and
         all(coverage[k] is True for k in guard.COVERAGE_KEYS), "BASELINE_COVERAGE_INCOMPLETE")
    need(document["contract_gaps"] == [] and
         all(snap["source"][k] is True for k in ("liveCommittedExact", "closureExact", "observedIndexLiveExact")),
         "BASELINE_NOT_COMPLETE")                                  # native_capture.py:1002-1004
    semantic = sha(guard._semantic(document).encode())            # capture_guard.py:128-135
    need(semantic == side.get("semanticSha256") and canonical(document) == raw,
         "SEMANTIC_OR_CANONICAL")                                  # native_capture.py:967-969, :1086-1088
    need(side["input"]["target"] == {"head": EXPECTED["head"], "tree": EXPECTED["tree"]} and
         document["receipt"]["target"] == EXPECTED["head"], "CANDIDATE_TARGET_NOT_3A2")
    ref = vault_write(ctx, approved_baseline_path, raw)            # exact bytes; no normalization
    return {"baselineRef": ref, "baselineSemanticSha256": semantic, "snapshot": copy.deepcopy(snap)}


# ---- G2 source: rows from the exact artifact, then the native consumer -----------------

def build_source(ctx, *, artifact_ref, manifest_ref, source_manifest_ref):
    """Refs are Root's vault Refs.  Rows follow _verify_artifact's member rules
    (native_trust.py:472-530); the result is checked by _verify_source (:687-745),
    which also runs the owner-repo full-tree comparison."""
    trust, contracts, vault = ctx["trust"], ctx["contracts"], ctx["vault"]
    e = EXPECTED
    need(artifact_ref.get("bytes") == e["artifactBytes"] and artifact_ref.get("sha256") == e["artifactSha256"]
         and manifest_ref.get("sha256") == e["manifestSha256"]
         and source_manifest_ref.get("sha256") == e["sourceManifestSha256"], "SOURCE_REF_EXPECTATION")
    path = trust._validate_artifact_ref(artifact_ref, vault, contracts)
    stream, _ = trust._open_regular(path, contracts, expected=artifact_ref, maximum=trust.MAX_ARTIFACT)
    rows = []
    with stream, tarfile.open(fileobj=stream, mode="r|gz") as archive:
        for member in archive:
            name = member.name[:-1] if member.name.endswith("/") else member.name
            if member.isdir():
                continue
            need(member.isfile() or member.issym(), "ARTIFACT_MEMBER_TYPE")
            if member.issym():
                raw, mode = member.linkname.encode("utf-8"), "120000"
            else:
                raw = archive.extractfile(member).read()
                mode = "100755" if member.mode & 0o111 else "100644"
            rows.append({"path": name, "bytes": len(raw), "sha256": sha(raw), "mode": mode, "type": "blob",
                         "blob": hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()})
    rows.sort(key=lambda r: r["path"])
    need(len(rows) == e["rows"] and sum(r["bytes"] for r in rows) == e["rowBytes"], "SOURCE_ROW_TOTALS")
    by_path = {r["path"]: r for r in rows}
    sman = trust._strict_json(read_ref(ctx, source_manifest_ref), contracts)
    names = [OPERATOR_DIR + n for n in NATIVE6] + [OPERATOR_DIR + "source/" + r["path"] for r in sman["files"]]
    need(all(n in by_path for n in names), "NATIVE_ROW_MISSING")
    manifest = trust._strict_json(read_ref(ctx, manifest_ref), contracts)
    source = {"head": e["head"], "tree": e["tree"], "artifactRef": dict(artifact_ref),
              "manifestRef": dict(manifest_ref), "pins": len(manifest["files"]), "exports": len(rows),
              "rows": rows, "nativeRows": [by_path[n] for n in sorted(names)],
              "sourceManifestRef": dict(source_manifest_ref)}
    return trust._verify_source(source, ctx["host"], vault, contracts, {})


# ---- G2 plan: reviewed plan, 12 fields, envelope ----------------------------------------

def build_plan(ctx, *, baseline, source, reviewed_plan_path, target_config_ref, unit_refs,
               changed_paths, changed_paths_source, backup_upper_bytes, backup_upper_bytes_source,
               lease_token, lease_token_source):
    """Plan = friday_operator.Plan (12 fields).  reviewed_plan_sha is a field of the plan, so the
    reviewed-plan bytes are canonical(plan WITHOUT reviewed_plan_sha): no self-reference, and the
    planDigest (over all 12) is computed only after.  lease_token is the transaction lease nonce
    (native_transaction.py:543, :662): Root's own value, never generated here."""
    trust, contracts = ctx["trust"], ctx["contracts"]
    noted(changed_paths, changed_paths_source, "CHANGED_PATHS_SOURCE_REQUIRED")
    noted(backup_upper_bytes, backup_upper_bytes_source, "BACKUP_BOUND_SOURCE_REQUIRED")
    noted(lease_token, lease_token_source, "LEASE_TOKEN_SOURCE_REQUIRED")
    need(type(lease_token) is str and LEASE_TOKEN.fullmatch(lease_token) is not None, "LEASE_TOKEN_SHAPE")
    need(type(backup_upper_bytes) is int and 0 < backup_upper_bytes < 2 ** 63, "BACKUP_BOUND_INVALID")
    need(type(changed_paths) in (list, tuple) and changed_paths, "CHANGED_PATHS_REQUIRED")
    need(type(unit_refs) is dict and set(unit_refs) == trust.UNITS, "UNIT_REFS_INPUT")
    for ref in (target_config_ref, *unit_refs.values()):
        vault_path(ctx, ref["path"])
        read_ref(ctx, ref)
    adapter_rows = [r for r in source["nativeRows"] if r["path"] == OPERATOR_DIR + "native_adapter.py"]
    need(len(adapter_rows) == 1, "OPERATOR_ROW")
    body = {"before": copy.deepcopy(baseline["snapshot"]), "target": source["head"],
            "package_sha": source["artifactRef"]["sha256"], "operator_sha": adapter_rows[0]["sha256"],
            "target_config": target_config_ref["sha256"],
            "unit_shas": {k: v["sha256"] for k, v in sorted(unit_refs.items())},
            "changed_paths": list(changed_paths), "backup_upper_bytes": backup_upper_bytes,
            "lease_token": lease_token, "deadline_enabled": True, "deadline_active": True}
    reviewed_ref = vault_write(ctx, reviewed_plan_path, canonical(body))
    plan = dict(body, reviewed_plan_sha=reviewed_ref["sha256"])
    normalized = trust._plan_data(contracts.Plan(**dict(plan, changed_paths=tuple(plan["changed_paths"]))),
                                  contracts)                         # native_trust.py:417-436
    need(normalized == plan, "PLAN_NORMALIZATION")
    return {"plan": plan, "planDigest": trust._digest(plan, contracts), "reviewedPlanRef": reviewed_ref,
            "targetConfigRef": dict(target_config_ref), "unitRefs": {k: dict(v) for k, v in unit_refs.items()},
            "inputSources": {"changed_paths": changed_paths_source, "backup_upper_bytes": backup_upper_bytes_source,
                             "lease_token": lease_token_source}}


def write_envelope(ctx, *, release_id, plan, envelope_path):
    """The apply/inspect envelope {release, plan} (native_entry.py:235-238); its sha is
    planFileSha256 and the --plan-sha256 argument."""
    trust, contracts = ctx["trust"], ctx["contracts"]
    need(trust.SAFE_ID.fullmatch(release_id or "") is not None, "RELEASE_ID_INVALID")
    need(release_id not in ctx["host"]["releaseRefs"], "RELEASE_ID_TAKEN")
    raw = canonical({"release": release_id, "plan": plan["plan"]})
    need(trust._plan_envelope(raw, release_id, contracts) == plan["plan"], "ENVELOPE_ROUNDTRIP")  # :439-453
    return vault_write(ctx, envelope_path, raw)


# ---- G5 subject and the two real reviews ------------------------------------------------

REVIEW_FORMAT = ("Review every Ref of this subject from its real bytes (baseline, reviewed plan, envelope, "
                 "target config, three units, source artifact/manifest/SOURCE28, and every CI original in "
                 "subject.ci: run/job API JSON, checkout and tree witnesses, job logs, both workflow files); "
                 "re-derive the 7704 source rows / 34 nativeRows from the artifact bytes and compare with "
                 "sourceRowsSha256/nativeRowsSha256. Summaries are not evidence. End your report with ONE "
                 "final line that is a JSON object with exactly the keys provider, status, runAllowed, scope, "
                 "round, target, tree, planDigest. status is ACCEPT or REVISE; runAllowed is true or false; "
                 "scope is operator-release only if that is the scope you accept; copy round, target, tree "
                 "and planDigest from this subject. Your verdict is yours; nothing is pre-filled.")


def rows_sha(rows):
    return sha(canonical(rows))


def build_subject(ctx, *, round_id, round_id_source, source, plan, envelope_ref, baseline, ci, ci_source,
                  subject_path):
    """Consumer needs round + (target, tree, planDigest) (native_trust.py:1026-1033); the rest
    are the real Refs under review.  ``ci`` is Root's exact CI_KEYS dict of real originals; every
    one of its Refs is read and checked by _verify_ci (native_trust.py:916-1015) before it is
    copied verbatim into the subject, so both reviewers see the very ci the descriptor must carry.
    Source rows are not inlined: they are a pure function of the artifact Ref (re-derivable by the
    reviewers) and are bound by sha.  No verdict field."""
    trust, contracts = ctx["trust"], ctx["contracts"]
    noted(round_id, round_id_source, "ROUND_SOURCE_REQUIRED")
    noted(ci, ci_source, "CI_SOURCE_REQUIRED")
    need(type(round_id) is str and round_id and round_id.strip() == round_id, "ROUND_REQUIRED")
    need(type(ci) is dict and set(ci) == trust.CI_KEYS, "CI_EXACT_DICT_REQUIRED")
    trust._verify_ci(ci, ctx["vault"], contracts, {}, source)
    subject = {"round": round_id, "target": source["head"], "tree": source["tree"],
               "planDigest": plan["planDigest"], "scope": "operator-release", "origin": "NATIVE",
               "planFileRef": dict(envelope_ref), "reviewedPlanRef": plan["reviewedPlanRef"],
               "baselineRef": baseline["baselineRef"], "baselineSemanticSha256": baseline["baselineSemanticSha256"],
               "targetConfigRef": plan["targetConfigRef"], "unitRefs": plan["unitRefs"],
               "source": {k: source[k] for k in ("head", "tree", "artifactRef", "manifestRef", "pins", "exports",
                                                 "sourceManifestRef")},
               "sourceRowsSha256": rows_sha(source["rows"]), "nativeRowsSha256": rows_sha(source["nativeRows"]),
               "ci": copy.deepcopy(ci),
               "hostConfigSha256": ctx["hostPrivate"]["policySha256"], "reviewFormat": REVIEW_FORMAT}
    ref = vault_write(ctx, subject_path, canonical(subject))
    return {"subjectRef": ref, "identity": (round_id, source["head"], source["tree"], plan["planDigest"])}


def codex_argv(subject_ref):
    """The only local launcher shape the consumer accepts (native_trust.py:1076-1087).
    Root runs it through the existing launcher; this function runs nothing."""
    return ["bash", "/home/chenkuichen/app/jcv-agent-bridge/scripts/launch-codex.sh", "--local", subject_ref["path"]]


def cloud_brief(subject_ref, identity):
    """Brief CONTENT for a fresh independent Claude Cloud session via Root's existing official
    `claude --model <m> --cloud <brief>` route; it must name subject sha, round, head, tree and
    planDigest (native_trust.py:1180-1191).  Root creates and records the session itself."""
    round_id, head, tree, digest = identity
    return ("Independent operator-release review (fresh Anthropic Cloud session).\n"
            "subjectSha256: " + subject_ref["sha256"] + "\nsubjectPath: " + subject_ref["path"] +
            "\nround: " + round_id + "\ntarget: " + head + "\ntree: " + tree + "\nplanDigest: " + digest +
            "\n" + REVIEW_FORMAT + "\n")


def raw_verdict(raw, provider, identity):
    """Transcribe the reviewer's OWN final JSON line; refuse rather than fill anything in."""
    need(provider in PROVIDERS and type(raw) is bytes, "VERDICT_INPUT")
    lines = [line for line in raw.decode("utf-8", "strict").splitlines() if line.strip()]
    need(lines, "VERDICT_MISSING")
    try:
        verdict = json.loads(lines[-1])
    except ValueError:
        raise RecipeRefused("VERDICT_MISSING") from None
    need(type(verdict) is dict and set(verdict) == VERDICT_KEYS and verdict["provider"] == provider and
         (verdict["round"], verdict["target"], verdict["tree"], verdict["planDigest"]) == tuple(identity) and
         verdict["status"] in ("ACCEPT", "REVISE") and type(verdict["runAllowed"]) is bool and
         type(verdict["scope"]) is str, "VERDICT_UNBOUND")
    return verdict


def build_report(ctx, *, provider, raw_ref, identity, report_path):
    verdict = raw_verdict(read_ref(ctx, raw_ref), provider, identity)
    report = {"provider": provider, "model_family": PROVIDERS[provider], "status": verdict["status"],
              "runAllowed": verdict["runAllowed"], "scope": verdict["scope"], "round": identity[0],
              "target": identity[1], "tree": identity[2], "planDigest": identity[3], "origin": "NATIVE",
              "rawRef": dict(raw_ref)}                               # keys read at native_trust.py:1058-1062
    return {"report": vault_write(ctx, report_path, canonical(report)), "verdict": verdict, "rawRef": dict(raw_ref)}


def build_codex_launcher(ctx, *, subject_ref, report, observed_argv, observed_exit, observed_source, identity,
                         launcher_path):
    """Exactly what Root's launcher record shows; exit must already be 0."""
    noted(observed_exit, observed_source, "LAUNCH_SOURCE_REQUIRED")
    need(observed_argv == codex_argv(subject_ref) and type(observed_exit) is int and observed_exit == 0,
         "LOCAL_LAUNCH_OBSERVATION")
    doc = {"schema": ctx["trust"].LOCAL_LAUNCH_SCHEMA, "provider": "codex", "model_family": "openai",
           "exit": observed_exit, "round": identity[0], "target": identity[1], "tree": identity[2],
           "planDigest": identity[3], "report": report["report"], "rawRef": report["rawRef"],
           "argv": list(observed_argv)}
    return vault_write(ctx, launcher_path, canonical(doc))


def build_cloud_launcher(ctx, *, report, observed_argv, observed_exit, observed_source, cloud_refs, identity,
                         launcher_path):
    """CLOUD_LAUNCH_KEYS (native_trust.py:1098-1099); cloud_refs are Root's five root-custody
    receipts (creation/message/session/environment/reviewBinding), verified at :1154-1237."""
    noted(observed_exit, observed_source, "LAUNCH_SOURCE_REQUIRED")
    need(type(cloud_refs) is dict and set(cloud_refs) == ctx["trust"].CLOUD_REF_KEYS, "CLOUD_REFS_INPUT")
    doc = {"schema": ctx["trust"].CLOUD_LAUNCH_SCHEMA, "provider": "claude", "model_family": "anthropic",
           "exit": observed_exit, "round": identity[0], "target": identity[1], "tree": identity[2],
           "planDigest": identity[3], "report": report["report"], "rawRef": report["rawRef"],
           "argv": list(observed_argv), "cloudRefs": {k: dict(v) for k, v in cloud_refs.items()}}
    return vault_write(ctx, launcher_path, canonical(doc))


def build_reviews(ctx, *, subject_ref, reports, launchers, app_delta_refs, identity, source, aggregate_path):
    """reports/launchers: {"codex": ..., "claude": ...}.  The aggregate is written only if BOTH
    transcribed verdicts are ACCEPT + runAllowed true + scope operator-release; otherwise stop."""
    trust, contracts = ctx["trust"], ctx["contracts"]
    need(set(reports) == set(launchers) == set(PROVIDERS) and type(app_delta_refs) is list, "REVIEW_PAIR_INPUT")
    need(all(r["verdict"]["status"] == "ACCEPT" and r["verdict"]["runAllowed"] is True and
             r["verdict"]["scope"] == "operator-release" for r in reports.values()), "REVIEWS_NOT_ACCEPTED")
    order = sorted(PROVIDERS)
    aggregate = {"round": identity[0], "target": identity[1], "tree": identity[2], "planDigest": identity[3],
                 "status": "ACCEPT", "runAllowed": True, "scope": "operator-release", "origin": "NATIVE",
                 "reviews": [{"provider": p, "report": reports[p]["report"], "launcher": launchers[p],
                              "rawRef": reports[p]["rawRef"]} for p in order]}
    aggregate_ref = vault_write(ctx, aggregate_path, canonical(aggregate))
    reviews = {"subjectRef": dict(subject_ref), "aggregateRef": aggregate_ref,
               "reportRefs": [reports[p]["report"] for p in order], "launcherRefs": [launchers[p] for p in order],
               "rawReportRefs": [reports[p]["rawRef"] for p in order], "appDeltaRefs": list(app_delta_refs)}
    trust._verify_reviews(reviews, ctx["vault"], contracts, {}, source, identity[3])   # :1018-1091
    return reviews


# ---- G5 descriptor + preflight; G6 append-only index ------------------------------------

def subject_binding(subject, doc):
    """Pure: the reviewed subject and the descriptor must carry the SAME ci (exact dict
    equality), plan/baseline/source bindings -- no swap after review."""
    need(type(subject) is dict and type(doc) is dict, "SUBJECT_BINDING_INPUT")
    need(subject.get("ci") == doc.get("ci"), "SUBJECT_CI_NOT_DESCRIPTOR_CI")
    need(subject.get("planDigest") == doc.get("planDigest") and
         subject.get("planFileRef", {}).get("sha256") == doc.get("planFileSha256") and
         subject.get("reviewedPlanRef") == doc.get("reviewedPlanRef") and
         subject.get("baselineRef") == doc.get("baselineRef") and
         subject.get("baselineSemanticSha256") == doc.get("baselineSemanticSha256") and
         subject.get("targetConfigRef") == doc.get("targetConfigRef") and subject.get("unitRefs") == doc.get("unitRefs")
         and type(doc.get("source")) is dict and
         subject.get("source") == {k: doc["source"].get(k) for k in subject.get("source", {})} and
         subject.get("sourceRowsSha256") == rows_sha(doc["source"].get("rows")) and
         subject.get("nativeRowsSha256") == rows_sha(doc["source"].get("nativeRows")) and
         subject.get("hostConfigSha256") == doc.get("hostConfigSha256"), "SUBJECT_NOT_DESCRIPTOR")
    return True


def build_descriptor(ctx, *, release_id, not_before_utc, not_after_utc, permit_ttl_sec, window_source,
                     envelope_ref, plan, baseline, source, ci, reviews, recovery_allowed, recovery_not_after_utc,
                     recovery_source, descriptor_path):
    """ci: Root's exact CI dict, which must equal the copy inside the reviewed subject
    (subject_binding); re-checked by _verify_ci (native_trust.py:916).  This recipe never
    builds, summarises or reinterprets CI evidence."""
    trust, contracts = ctx["trust"], ctx["contracts"]
    noted(not_after_utc, window_source, "WINDOW_SOURCE_REQUIRED")
    noted(recovery_allowed, recovery_source, "RECOVERY_SOURCE_REQUIRED")
    need(type(permit_ttl_sec) is int and 0 < permit_ttl_sec <= 3600 and type(recovery_allowed) is bool,
         "DESCRIPTOR_SCALARS")
    need(type(reviews) is dict and type(reviews.get("subjectRef")) is dict, "REVIEWS_SUBJECT_REQUIRED")
    trust._verify_ci(ci, ctx["vault"], contracts, {}, source)
    doc = {"schema": "friday-native-release/v1", "id": release_id, "scope": "staging",
           "notBeforeUtc": not_before_utc, "notAfterUtc": not_after_utc, "permitTtlSec": permit_ttl_sec,
           "hostConfigSha256": ctx["hostPrivate"]["policySha256"], "planFileSha256": envelope_ref["sha256"],
           "planDigest": plan["planDigest"], "reviewedPlanRef": plan["reviewedPlanRef"],
           "baselineRef": baseline["baselineRef"], "baselineSemanticSha256": baseline["baselineSemanticSha256"],
           "source": source, "targetConfigRef": plan["targetConfigRef"], "unitRefs": plan["unitRefs"],
           "ci": ci, "reviews": reviews,
           "recovery": {"allowed": recovery_allowed, "notAfterUtc": recovery_not_after_utc,
                        "scope": "only-owned-cas"}}
    need(set(doc) == trust.RELEASE_KEYS, "DESCRIPTOR_KEYS")       # native_trust.py:30
    subject_binding(trust._doc_ref(reviews["subjectRef"], ctx["vault"], contracts, {}), doc)
    return vault_write(ctx, descriptor_path, canonical(doc))


# Checks that only the original entry can make, after the real append + F5 check.
PENDING_ORIGINAL_ENTRY = (
    "release id present in the installed host releaseRefs index (native_trust.py:1243-1244)",
    "host raw/witness re-read bound to load_host_config custody receiver (:1247-1249)",
    "verify_release as a whole, incl. its single shared observed-Ref map and frozen result (:1240-1305)",
    "derive_request / TrustedGate / Permit / WAL and every live state read of host_session (adapter :746-759)",
    "live staging state at inspect time (the data preflight sees only the stored baseline)",
)


def data_only_unindexed_preflight(ctx, *, release_id, descriptor_ref, envelope_ref):
    """DATA_ONLY_UNINDEXED_PREFLIGHT -- plain-dict data check of the stored files before the
    irreversible append.  It uses only the existing pure schema/SHA/Ref/date/source/CI/reviews/
    capture checks and validate_plan on plain dicts; it builds no trusted receiver (no
    _Custodied, no _private), and calls no verify_release, load_host_config, host_session, gate,
    authorize, derive_request, Permit or WAL.  Its result is NEVER native acceptance; the
    PENDING_ORIGINAL_ENTRY items are verified only by entry['main'](['inspect', ...])."""
    trust, contracts, adapter, vault = ctx["trust"], ctx["contracts"], ctx["adapter"], ctx["vault"]
    guard = contracts.guard
    host, private = trust._host_document(contracts)               # plain read; same parser as :235-293
    need(private["policySha256"] == ctx["hostPrivate"]["policySha256"] and release_id not in host["releaseRefs"],
         "HOST_POLICY_CHANGED_OR_ID_TAKEN")
    observed = {}
    doc = trust._doc_ref(descriptor_ref, vault, contracts, observed)
    need(set(doc) == trust.RELEASE_KEYS and doc["schema"] == "friday-native-release/v1" and
         doc["id"] == release_id and doc["scope"] == "staging", "RELEASE_SCHEMA")
    now = time.time()
    need(trust._utc(doc["notBeforeUtc"], contracts) <= now < trust._utc(doc["notAfterUtc"], contracts),
         "RELEASE_EXPIRED_OR_NOT_YET_VALID")
    need(type(doc["permitTtlSec"]) is int and 0 < doc["permitTtlSec"] <= 3600, "PERMIT_TTL_INVALID")
    need(doc["hostConfigSha256"] == private["policySha256"], "HOST_POLICY_MISMATCH")
    envelope = read_ref(ctx, envelope_ref, observed)
    need(doc["planFileSha256"] == sha(envelope), "PLAN_FILE_SHA_MISMATCH")
    plan_data = trust._plan_envelope(envelope, release_id, contracts)
    need(trust._digest(plan_data, contracts) == doc["planDigest"], "PLAN_DIGEST_MISMATCH")
    need(sha(read_ref(ctx, doc["reviewedPlanRef"], observed)) == plan_data["reviewed_plan_sha"],
         "REVIEWED_PLAN_MISMATCH")
    need(not trust._in_candidates(trust._validate_ref(doc["baselineRef"], vault, contracts), vault),
         "BASELINE_CANDIDATE_NOT_APPROVED")
    baseline = trust._doc_ref(doc["baselineRef"], vault, contracts, observed)
    guard._validate(guard._capture(contracts.Capture(**baseline)))
    need(not baseline["contract_gaps"] and sha(guard._semantic(baseline).encode()) == doc["baselineSemanticSha256"]
         and plan_data["before"] == baseline["snapshot"], "BASELINE_BINDING_MISMATCH")
    source = trust._verify_source(doc["source"], host, vault, contracts, observed)
    need(plan_data["target"] == source["head"], "PLAN_SOURCE_TARGET_MISMATCH")
    need(type(doc["unitRefs"]) is dict and set(doc["unitRefs"]) == trust.UNITS, "UNIT_REFS_INVALID")
    need(sha(read_ref(ctx, doc["targetConfigRef"], observed)) == plan_data["target_config"],
         "TARGET_CONFIG_BINDING_MISMATCH")
    for name, ref in doc["unitRefs"].items():
        need(sha(read_ref(ctx, ref, observed)) == plan_data["unit_shas"].get(name), "UNIT_BINDING_MISMATCH")
    trust._verify_ci(doc["ci"], vault, contracts, observed, source)
    trust._verify_reviews(doc["reviews"], vault, contracts, observed, source, doc["planDigest"])
    subject_binding(trust._doc_ref(doc["reviews"]["subjectRef"], vault, contracts, observed), doc)
    recovery = doc["recovery"]
    need(type(recovery) is dict and set(recovery) == trust.RECOVERY_KEYS and type(recovery["allowed"]) is bool
         and recovery["scope"] == "only-owned-cas" and trust._utc(recovery["notAfterUtc"], contracts) >= now,
         "RECOVERY_POLICY_INVALID")
    plan = contracts.Plan(**dict(plan_data, changed_paths=tuple(plan_data["changed_paths"])))
    adapter.validate_plan(plan, dict(doc, baseline=baseline), dict(host))   # plain dicts; adapter :199-262
    return {"status": "DATA_ONLY_UNINDEXED_PREFLIGHT", "nativeAccepted": False,
            "planFileSha256": sha(envelope), "planDigest": doc["planDigest"],
            "pendingOriginalEntry": list(PENDING_ORIGINAL_ENTRY)}


# Serialisations the existing host file may already use; the append keeps whichever one the
# old bytes match exactly, else refuses (the format is Root's, never chosen here).
_HOST_FORMATS = (
    lambda d: canonical(d),
    lambda d: json.dumps(d, sort_keys=True, indent=2, ensure_ascii=True).encode() + b"\n",
    lambda d: json.dumps(d, sort_keys=True, indent=2, ensure_ascii=False).encode() + b"\n",
    lambda d: json.dumps(d, indent=2, ensure_ascii=False).encode() + b"\n",
)


def append_host_index(ctx, *, release_id, descriptor_ref, expected_host_raw_sha256, fixture):
    """Append-only compare-and-swap of releaseRefs in HOST_CONFIG_PATH: old raw sha must match,
    id must be new, every old entry and the stable policy digest stay exact.  Not undoable."""
    trust, contracts = ctx["trust"], ctx["contracts"]
    require_window(fixture)
    doc, private = trust._host_document(contracts)
    need(private["rawSha256"] == expected_host_raw_sha256 and private == ctx["hostPrivate"] and
         release_id not in doc["releaseRefs"], "HOST_INDEX_CAS")
    target = Path(trust.HOST_CONFIG_PATH)
    old_raw, _ = trust._read_regular(target, contracts)
    fmt = [f for f in _HOST_FORMATS if f(doc) == old_raw]
    need(fmt, "HOST_RAW_FORMAT_UNMAPPED")
    new = copy.deepcopy(doc)
    new["releaseRefs"] = dict(doc["releaseRefs"], **{release_id: dict(descriptor_ref)})
    need(trust._digest(trust._policy(new, contracts), contracts) == private["policySha256"], "POLICY_DIGEST_MOVED")
    raw = fmt[0](new)
    st = os.lstat(target)
    need(stat.S_ISREG(st.st_mode) and st.st_uid == 0 and not st.st_mode & 0o022, "HOST_FILE_CUSTODY")
    tmp = target.with_name("." + target.name + "." + release_id + ".new")
    fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)
    try:
        os.fchown(fd, st.st_uid, st.st_gid)
        os.fchmod(fd, stat.S_IMODE(st.st_mode))
        view = memoryview(raw)
        while view:
            view = view[os.write(fd, view):]
        os.fsync(fd)
    finally:
        os.close(fd)
    again, _ = trust._read_regular(target, contracts)
    if again != old_raw:
        os.unlink(str(tmp))
        raise RecipeRefused("HOST_INDEX_CAS")
    os.replace(str(tmp), str(target))
    dfd = os.open(str(target.parent), os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
    try:
        os.fsync(dfd)
    finally:
        os.close(dfd)
    after, after_private = trust._host_document(contracts)
    need(after_private["policySha256"] == private["policySha256"] and
         trust._policy(after, contracts) == trust._policy(doc, contracts) and
         all(after["releaseRefs"].get(k) == v for k, v in doc["releaseRefs"].items()) and
         after["releaseRefs"] == new["releaseRefs"], "HOST_INDEX_READBACK")
    return {"beforeRawSha256": private["rawSha256"], "afterRawSha256": after_private["rawSha256"],
            "policySha256": after_private["policySha256"], "added": release_id}


def confirm_index_advance(check_result, release_id):
    """After the caller's own ``fixture.check()`` (native_systemd.py:4245-4273): the held
    fixture must have recorded the durable INDEX_ADVANCE of exactly this id (:4059-4065)."""
    need(type(check_result) is dict and check_result.get("status") == "HELD" and
         check_result.get("policyAdvance") == [release_id], "INDEX_ADVANCE_NOT_OBSERVED")
    return True
