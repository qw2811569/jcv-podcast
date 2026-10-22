# SOURCE-DELTA / CI5 SAME-DATA REGRESSION REPLAY (Cloud root namespace, private copy).
# Root's real CI5 originals (evidence f7517109) staged byte-exact at the SAME absolute Ref
# paths, read through the UNMODIFIED trust readers (_read_ref/_read_regular custody).  The
# jobs ran on frozen 3a2; this proves only the consumer delta.  Not CI6, not native, not Gate.
import hashlib, json, os, subprocess, sys, types
from pathlib import Path
EV, REPO, BEFORE, AFTER = Path(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]
HEAD = "3a2a6d1c639bd6391ec899e252723ac186682dae"
INP = EV / "CI-fifth-native-consumer/input"
def load(n, p):
    m = types.ModuleType(n); m.__file__ = str(p); sys.modules[n] = m
    exec(compile(Path(p).read_bytes(), str(p), "exec"), m.__dict__); return m
src = Path("/tmp/r4/scripts/friday-operator")
op = load("o", src / "source/friday-r13-operator/friday_operator.py")
col = load("c", src / "source/friday-r14-collector/native_collector.py")
g = load("g", src / "source/friday-r15-bridge/capture_guard.py")
C = types.SimpleNamespace(Plan=op.Plan, Permit=op.Permit, Capture=col.Capture, Refused=op.Refused, guard=g,
                          collector=col, operator=op)
ci = json.loads((INP / "ci-reproduction-input.json").read_bytes())
source = json.loads((INP / "source.json").read_bytes())
terminal = json.loads((EV / "CI-fifth-round-terminal/root-terminal.json").read_bytes())
vault = Path(ci["runRefs"][0]["path"]).parent
out = {"label": "SOURCE-DELTA / CI5 same-data regression replay; jobs ran on 3a2; not CI6/native/Gate",
       "uid": os.geteuid(), "vault": str(vault),
       "inputSha256": {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(INP.iterdir())}}
# --- source.json vs local Git objects of 3a2 -------------------------------------------
ls = subprocess.run(["git", "-C", REPO, "ls-tree", "-r", "-z", HEAD], capture_output=True, check=True).stdout
batch = subprocess.Popen(["git", "-C", REPO, "cat-file", "--batch"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
rows = []
for rec in (r for r in ls.split(b"\0") if r):
    meta, name = rec.split(b"\t", 1); mode, typ, blob = meta.decode().split()
    batch.stdin.write(blob.encode() + b"\n"); batch.stdin.flush()
    size = int(batch.stdout.readline().split()[2]); raw = batch.stdout.read(size); batch.stdout.read(1)
    rows.append({"path": name.decode(), "bytes": size, "sha256": hashlib.sha256(raw).hexdigest(),
                 "mode": mode, "type": typ, "blob": blob})
batch.stdin.close(); batch.wait()
key = lambda r: r["path"]
out["sourceJsonEqualsLocalGit3a2"] = (source["head"] == HEAD and source["tree"] == "d7cf2a89b70c1419715e426f63f2346d97f3ada5"
                                      and sorted(source["rows"], key=key) == sorted(rows, key=key))
out["sourceRows"], out["sourceBytes"] = len(source["rows"]), sum(r["bytes"] for r in source["rows"])
# --- stage byte-exact private root copies at the original absolute paths ----------------
origin = {}
for i, job in enumerate(terminal["jobs"]):
    folder = EV.parents[2] / Path(job["rootG1"]).parent.relative_to("podcast/review") if False else \
        Path("/tmp/r5") / Path(job["rootG1"]).parent
    for f in ("job.json", "checkout.json", "tree.json", "job.log"):
        origin[str(vault / ("job-%d" % i) / f)] = folder / f
for i in range(2):
    origin[str(vault / ("run-%d.json" % i))] = INP / ("run-%d.json" % i)
wf = {}
for name in ("podcast-ci.yml", "friday-operator-ci.yml"):
    wf[str(vault / name)] = subprocess.run(["git", "-C", REPO, "show", HEAD + ":.github/workflows/" + name],
                                           capture_output=True, check=True).stdout
os.umask(0o077)
staged = []
for k in ("runRefs", "jobRefs", "checkoutRefs", "treeRefs", "logRefs", "workflowRefs"):
    for ref in ci[k]:
        raw = wf[ref["path"]] if ref["path"] in wf else origin[ref["path"]].read_bytes()
        assert len(raw) == ref["bytes"] and hashlib.sha256(raw).hexdigest() == ref["sha256"], ("REF_MISMATCH", ref)
        p = Path(ref["path"]); p.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd = os.open(str(p), os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        os.write(fd, raw); os.fsync(fd); os.close(fd)
        staged.append({"path": ref["path"], "bytes": ref["bytes"], "sha256": ref["sha256"],
                       "from": "frozen 3a2 git" if ref["path"] in wf else str(origin[ref["path"]]).replace("/tmp/r5/", "")})
out["stagedRefsAllByteExact"] = len(staged); out["staged"] = staged
results = {}
for tag, path in (("before_a8ab7605", BEFORE), ("after_candidate", AFTER)):
    t = load("trust_" + tag, path)
    try:
        t._verify_ci(json.loads(json.dumps(ci)), vault, C, {}, json.loads(json.dumps(source)))
        results[tag] = "ACCEPTED_BY_VERIFY_CI"
    except op.Refused as e:
        results[tag] = "REFUSED:" + str(e)
out["trustSha256"] = {"before_a8ab7605": hashlib.sha256(Path(BEFORE).read_bytes()).hexdigest(),
                      "after_candidate": hashlib.sha256(Path(AFTER).read_bytes()).hexdigest()}
out["verifyCi"] = results
print(json.dumps(out, indent=1, sort_keys=True, ensure_ascii=False))
