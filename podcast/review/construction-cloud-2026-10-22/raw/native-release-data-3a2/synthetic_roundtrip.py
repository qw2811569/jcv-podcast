# SYNTHETIC pure-data roundtrip: schema/hash dependencies only; NOT native acceptance.
import copy, hashlib, json, runpy, sys, types
from pathlib import Path
SRC = Path(sys.argv[1]); RECIPE = sys.argv[2]
def load(name, path):
    m = types.ModuleType(name); m.__file__ = str(path); sys.modules[name] = m
    exec(compile(path.read_bytes(), str(path), "exec"), m.__dict__); return m
op = load("syn_op", SRC / "source/friday-r13-operator/friday_operator.py")
col = load("syn_col", SRC / "source/friday-r14-collector/native_collector.py")
guard = load("syn_guard", SRC / "source/friday-r15-bridge/capture_guard.py")
trust = load("syn_trust", SRC / "native_trust.py")
c = types.SimpleNamespace(Plan=op.Plan, Permit=op.Permit, Capture=col.Capture, Refused=op.Refused,
                          guard=guard, collector=col, operator=op)
r = runpy.run_path(RECIPE)
out = {"label": "SYNTHETIC pure-data roundtrip; not native/CI/staging acceptance"}
out["coverageSetsEqual"] = set(guard.COVERAGE_KEYS) == set(op.COVERAGE) == set(col.COVERAGE if hasattr(col, "COVERAGE") else op.COVERAGE)
out["coverageCount"] = len(guard.COVERAGE_KEYS)
body = dict(before={"SYNTHETIC": True}, target="1"*40, package_sha="2"*64, operator_sha="3"*64,
            target_config="4"*64, unit_shas={u: "5"*64 for u in sorted(trust.UNITS)},
            changed_paths=["SYNTHETIC/path"], backup_upper_bytes=1, lease_token="SYNTHETIC-token-0001",
            deadline_enabled=True, deadline_active=True)
reviewed = r["canonical"](body); plan = dict(body, reviewed_plan_sha=hashlib.sha256(reviewed).hexdigest())
out["reviewedPlanExcludesOwnSha"] = "reviewed_plan_sha" not in json.loads(reviewed)
norm = trust._plan_data(c.Plan(**dict(plan, changed_paths=tuple(plan["changed_paths"]))), c)
out["planDataRoundtrip"] = norm == plan and len(plan) == 12
env = r["canonical"]({"release": "SYNTHETIC-rel-1", "plan": plan})
out["envelopeRoundtrip"] = trust._plan_envelope(env, "SYNTHETIC-rel-1", c) == plan
digest = trust._digest(plan, c)
out["planDigestEqualsGuardDigest"] = digest == guard._digest(plan)
ident = ("SYNTHETIC-round", "1"*40, "6"*40, digest)
good = b"review text\n" + json.dumps(dict(provider="codex", status="ACCEPT", runAllowed=True, scope="operator-release",
       round=ident[0], target=ident[1], tree=ident[2], planDigest=ident[3])).encode() + b"\n"
out["verdictParsed"] = r["raw_verdict"](good, "codex", ident)["status"] == "ACCEPT"
refusals = {}
for name, raw, prov in [("noVerdict", b"just prose\n", "codex"), ("wrongProvider", good, "claude"),
                        ("wrongDigest", good.replace(digest.encode(), b"0"*64), "codex"),
                        ("extraKey", good.replace(b'"provider"', b'"x": 1, "provider"'), "codex")]:
    try: r["raw_verdict"](raw, prov, ident); refusals[name] = "NOT_REFUSED"
    except r["RecipeRefused"] as e: refusals[name] = str(e)
out["verdictRefusals"] = refusals
desc_keys = {"schema","id","scope","notBeforeUtc","notAfterUtc","permitTtlSec","hostConfigSha256","planFileSha256",
             "planDigest","reviewedPlanRef","baselineRef","baselineSemanticSha256","source","targetConfigRef",
             "unitRefs","ci","reviews","recovery"}
out["descriptorKeysEqualRELEASE_KEYS"] = desc_keys == trust.RELEASE_KEYS
cloud_keys = {"schema","provider","model_family","exit","round","target","tree","planDigest","report","rawRef","argv","cloudRefs"}
out["cloudLaunchKeysEqual"] = cloud_keys == trust.CLOUD_LAUNCH_KEYS
reviews_keys = {"subjectRef","aggregateRef","reportRefs","launcherRefs","rawReportRefs","appDeltaRefs"}
out["reviewsKeysEqual"] = reviews_keys == trust.REVIEW_KEYS
host = {"releaseRefs": {"a": {"path": "/x", "bytes": 1, "sha256": "7"*64}}, "z": "é", "b": 1}
fmts = r["_HOST_FORMATS"]
for i, f in enumerate(fmts):
    raw = f(host); new = copy.deepcopy(host); new["releaseRefs"]["SYNTHETIC-new"] = {"path": "/y", "bytes": 2, "sha256": "8"*64}
    out[f"hostFormat{i}PolicyStable"] = trust._digest(trust._policy(new, c), c) == trust._digest(trust._policy(host, c), c) and [g for g in fmts if g(host) == raw][0] is f
cb = r["cloud_brief"]({"path": "/v/s.json", "sha256": "9"*64}, ident)
out["cloudBriefNamesAll"] = all(x in cb for x in ("9"*64, *ident)) and "\n" in cb and not cb.startswith("/")

# --- 35c fix negatives (SYNTHETIC) ---
import ast
ci_a = {k: ["SYNTHETIC-a"] for k in sorted(trust.CI_KEYS)}
ci_b = copy.deepcopy(ci_a); ci_b["logRefs"] = ["SYNTHETIC-b"]
rows = [{"path": "SYNTHETIC", "bytes": 0}]
src = {"head": "1"*40, "tree": "6"*40, "rows": rows, "nativeRows": rows}
subj = {"ci": ci_a, "planDigest": digest, "planFileRef": {"sha256": "a"*64}, "reviewedPlanRef": {"x": 1},
        "baselineRef": {"y": 1}, "baselineSemanticSha256": "b"*64, "targetConfigRef": {"z": 1}, "unitRefs": {},
        "source": {"head": "1"*40, "tree": "6"*40}, "sourceRowsSha256": r["rows_sha"](rows),
        "nativeRowsSha256": r["rows_sha"](rows), "hostConfigSha256": "c"*64}
desc = {"ci": copy.deepcopy(ci_a), "planDigest": digest, "planFileSha256": "a"*64, "reviewedPlanRef": {"x": 1},
        "baselineRef": {"y": 1}, "baselineSemanticSha256": "b"*64, "targetConfigRef": {"z": 1}, "unitRefs": {},
        "source": src, "hostConfigSha256": "c"*64}
out["subjectBindingEqualCiPasses"] = r["subject_binding"](subj, desc) is True
try:
    r["subject_binding"](subj, dict(desc, ci=ci_b)); out["subjectCiNeDescriptorCi"] = "NOT_REFUSED"
except r["RecipeRefused"] as e:
    out["subjectCiNeDescriptorCi"] = str(e)
tree = ast.parse(open(RECIPE).read())
funcs = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}
path = ["data_only_unindexed_preflight", "subject_binding", "read_ref", "rows_sha", "need", "sha", "canonical"]
used = set()
for name in path:
    for node in ast.walk(funcs[name]):
        if isinstance(node, ast.Name): used.add(node.id)
        if isinstance(node, ast.Attribute): used.add(node.attr)
        if isinstance(node, ast.Constant) and isinstance(node.value, str): pass
forbidden = {"_Custodied", "_private", "Permit", "host_session", "authorize", "TrustedGate", "derive_request",
             "verify_release", "load_host_config", "NativeBackend", "NativeSession", "execute"}
out["preflightForbiddenNamesUsed"] = sorted(used & forbidden)
out["recipeHasNoCustodiedAnywhere"] = "_Custodied" not in {getattr(n, "attr", getattr(n, "id", None)) for n in ast.walk(tree)}
print(json.dumps(out, indent=1, sort_keys=True))
