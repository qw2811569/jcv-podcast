import ctypes
import errno
import hashlib
import json
import os
import pathlib
import platform
import shutil
import subprocess
import tempfile

REPO = pathlib.Path(__file__).resolve().parents[5]
OUT = pathlib.Path(__file__).resolve().parent
CLOUD = OUT.parent
BASE = "cfb7210d8f267a3bae36fba7ee050c1998826a33"

READONLY = [
    REPO / "podcast/tools/lib/research-news-sources.mjs",
    REPO / "podcast/tools/collect-research-news.mjs",
    REPO / "podcast/tools/lib/research-news-sources.test.mjs",
    REPO / "podcast/tools/collect-research-news.test.mjs",
    CLOUD / "C03-raw-transport-R1-root-source-acceptance.json",
    CLOUD / "C03-raw-transport-R1-pi-review.md",
    CLOUD / "C03-raw-transport-R1-pi-review.json",
    CLOUD / "C03-raw-transport-R1-pi-review/run.py",
    CLOUD / "C03-raw-transport-R1-pi-review/probe.mjs",
]


def pin(path):
    data = path.read_bytes()
    return {"path": str(path.relative_to(REPO)), "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


actual_head_before = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=REPO, text=True).strip()
if actual_head_before != BASE:
    raise RuntimeError("TARGET_BASE_MISMATCH: " + actual_head_before)

before = [pin(path) for path in READONLY]
(OUT / "readonly-before.json").write_text(json.dumps(before, indent=2) + "\n")
tmp = pathlib.Path(tempfile.mkdtemp(prefix="c03-unsafe-root-"))
(OUT / "fixture-root.txt").write_text(str(tmp) + "\n")


def sandbox():
    if platform.machine() != "x86_64":
        raise RuntimeError("sandbox requires x86_64")

    class Filter(ctypes.Structure):
        _fields_ = [("code", ctypes.c_ushort), ("jt", ctypes.c_ubyte), ("jf", ctypes.c_ubyte), ("k", ctypes.c_uint)]

    class Program(ctypes.Structure):
        _fields_ = [("len", ctypes.c_ushort), ("filter", ctypes.POINTER(Filter))]

    seq = [Filter(0x20, 0, 0, 0)]
    for syscall in (41, 42, 53):
        seq.extend([Filter(0x15, 0, 1, syscall), Filter(0x06, 0, 0, 0x00050000 | errno.EPERM)])
    seq.append(Filter(0x06, 0, 0, 0x7FFF0000))
    array = (Filter * len(seq))(*seq)
    program = Program(len(seq), array)
    libc = ctypes.CDLL(None, use_errno=True)
    assert libc.prctl(38, 1, 0, 0, 0) == 0
    assert libc.prctl(22, 2, ctypes.byref(program), 0, 0) == 0


node = shutil.which("node")
if subprocess.check_output([node, "--version"], text=True).strip() != "v24.13.1":
    raise RuntimeError("TARGET_NODE_VERSION_MISMATCH")
argv = [
    node,
    "--permission",
    "--allow-child-process",
    "--allow-fs-read=" + str(REPO),
    "--allow-fs-read=" + str(tmp),
    "--allow-fs-write=" + str(tmp),
    str(OUT / "probe.mjs"),
    str(REPO),
    str(tmp),
]
(OUT / "matrix.argv").write_text(json.dumps(argv) + "\n")
proc = subprocess.run(
    argv,
    cwd=tmp,
    env={"PATH": "/usr/bin:/bin", "HOME": str(tmp), "TZ": "UTC"},
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
    timeout=60,
    preexec_fn=sandbox,
)
(OUT / "matrix.stdout").write_bytes(proc.stdout)
(OUT / "matrix.stderr").write_bytes(proc.stderr)
(OUT / "matrix.exit").write_text(str(proc.returncode) + "\n")

after = [pin(path) for path in READONLY]
(OUT / "readonly-after.json").write_text(json.dumps(after, indent=2) + "\n")
summary = {
    "schema": "c03-unsafe-root-native-matrix/v1",
    "base": BASE,
    "branch": subprocess.check_output(["git", "branch", "--show-current"], cwd=REPO, text=True).strip(),
    "head_before_report_commit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=REPO, text=True).strip(),
    "command": argv,
    "exit": proc.returncode,
    "fixture_root": str(tmp),
    "readonly_unchanged": before == after,
    "readonly_files": len(before),
    "network_boundary": "child seccomp denies socket/connect/socketpair; global fetch tripwire; all supplied responses local synthetic",
    "filesystem_boundary": "native local filesystem; Node writes limited to this process-owned temporary tree; fixed-argv /bin/ln helper only creates links whose link and target paths are lexically inside that tree",
    "node_target_actual": subprocess.check_output([node, "--version"], text=True).strip(),
    "node24_target_expected": "v24.13.1",
    "node24_provenance": "actual target binary and this single current 12-path matrix",
}
(OUT / "run-summary.json").write_text(json.dumps(summary, indent=2) + "\n")
print(json.dumps(summary))
raise SystemExit(proc.returncode)
