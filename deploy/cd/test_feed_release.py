#!/usr/bin/env python3
"""Offline contract, lifecycle, safety, and real-engine drill tests for drive-feed auto-CD (JP-106).

Public-repo safe: synthetic fixtures only (9999, 假股甲), never touches ~/Library/LaunchAgents
or the real jcv-podcast-drive-feed label.
"""
from __future__ import annotations

import ast
from datetime import datetime, timedelta, timezone
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import plistlib
import pwd
import re
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

REPO_ROOT = Path(__file__).resolve().parents[2]
CD_JSON = REPO_ROOT / "deploy/cd.json"
FEED_RELEASE_PY = REPO_ROOT / "deploy/cd/feed_release.py"
REPLAY_GATE_PY = REPO_ROOT / "deploy/cd/replay_gate.py"
INSTALLER_PY = REPO_ROOT / "deploy/install-drive-feed.py"
WORKFLOW_YML = REPO_ROOT / ".github/workflows/podcast-ci.yml"
ENGINE_DIR = Path("/Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current")
TAIPEI_TZ = timezone(timedelta(hours=8))
TEST_LABEL = "test.fixture.drive-feed-9999"
FAKE_SECRET = "FAKE_ENV_VALUE_9999"

_spec = importlib.util.spec_from_file_location("feed_release", FEED_RELEASE_PY)
feed_release = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(feed_release)


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _glob_to_re(pat: str) -> re.Pattern[str]:
    out = ["^"]
    i = 0
    while i < len(pat):
        if pat.startswith("**/", i):
            out.append("(?:.*/)?")
            i += 3
        elif pat.startswith("**", i):
            out.append(".*")
            i += 2
        elif pat[i] == "*":
            out.append("[^/]*")
            i += 1
        else:
            out.append(re.escape(pat[i]))
            i += 1
    out.append("$")
    return re.compile("".join(out))


def _matches(rel: str, patterns: list[str]) -> bool:
    return any(_glob_to_re(p).fullmatch(rel) for p in patterns)


def _in_weekly_blackout(dt_utc: datetime, windows: list[dict]) -> bool:
    wd_map = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}
    tpe = dt_utc.astimezone(TAIPEI_TZ)
    for win in windows:
        wds = {wd_map[w] for w in win["weekdays"]}
        sh, sm = (int(x) for x in win["start"].split(":"))
        eh, em = (int(x) for x in win["end"].split(":"))
        for off in (-1, 0):
            day = tpe.date() + timedelta(days=off)
            if day.weekday() not in wds:
                continue
            s = datetime(day.year, day.month, day.day, sh, sm, tzinfo=TAIPEI_TZ)
            e = datetime(day.year, day.month, day.day, eh, em, tzinfo=TAIPEI_TZ)
            if e <= s:
                e += timedelta(days=1)
            if s <= tpe < e:
                return True
    return False


def _load_installer_files() -> list[str]:
    mod = runpy.run_path(str(INSTALLER_PY))
    return list(mod["FILES"])


def _git(cwd: Path, *args: str) -> str:
    proc = subprocess.run(["git", "-C", str(cwd), *args], capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)} failed: {proc.stderr}")
    return proc.stdout.strip()


def _write_fake_launchctl(bin_dir: Path, state_dir: Path, real_agents: Path) -> Path:
    script = bin_dir / "fake-launchctl"
    script.write_text(f"""#!/usr/bin/env python3
import os, sys
from pathlib import Path
args = sys.argv[1:]
joined = " ".join(args)
if "jcv-podcast-drive-feed" in joined or str({str(real_agents)!r}) in joined:
    sys.stderr.write("SAFETY_VIOLATION: touched production label or LaunchAgents\\n")
    sys.exit(99)
st = Path({str(state_dir)!r})
log = st / "launchctl.log"
with log.open("a", encoding="utf-8") as fh:
    fh.write(joined + "\\n")
cmd = args[0] if args else ""
if cmd == "print":
    if (st / "unknown").exists():
        print("Operation not permitted", file=sys.stderr); sys.exit(1)
    if not (st / "loaded").exists():
        print("Bad request."); print('Could not find service "x" in domain for user gui: 501'); sys.exit(113)
    if (st / "running").exists():
        print("\\tstate = running")
    else:
        print("\\tstate = not running")
    sys.exit(0)
if cmd == "bootout":
    if not (st / "loaded").exists():
        sys.exit(3)
    (st / "loaded").unlink()
    if (st / "kill_after_bootout").exists():
        (st / "kill_after_bootout").unlink()
        os._exit(137)
    sys.exit(0)
if cmd == "bootstrap":
    if (st / "bootstrap_fail_once").exists():
        (st / "bootstrap_fail_once").unlink()
        sys.exit(5)
    if (st / "loaded").exists():
        sys.exit(5)
    (st / "loaded").write_text("1")
    sys.exit(0)
sys.exit(1)
""", encoding="utf-8")
    script.chmod(0o755)
    return script


def _make_fake_wrapper(flags_dir: Path) -> str:
    return (
        "import os, sys\n"
        "from pathlib import Path\n"
        f"flags = Path({str(flags_dir)!r})\n"
        "mode = sys.argv[5] if len(sys.argv) > 5 else ''\n"
        "sha = Path(sys.argv[1]).name\n"
        "if mode == '--probe-config':\n"
        "    if (flags / f'cfg_fail_{sha}').exists(): sys.exit(3)\n"
        "    print('{\"probe\":\"config-entry\",\"status\":\"OK\"}'); sys.exit(0)\n"
        "if mode == '--probe-launch':\n"
        "    if (flags / f'launch_fail_{sha}').exists(): sys.exit(1)\n"
        "    print('{\"probe\":\"launch-chain\",\"status\":\"VERIFIED_ONLY\"}'); sys.exit(0)\n"
        "sys.exit(1)\n"
    )


def _make_release_dir(rt: Path, clone: Path, sha: str, payload: bytes = b"print('9999')\n", *, include_self: bool = True) -> tuple[Path, str, str]:
    rel = rt / "releases" / sha
    rel.mkdir(parents=True, exist_ok=True)
    (rel / "podcast/tools").mkdir(parents=True, exist_ok=True)
    (rel / "podcast/tools/sample.py").write_bytes(payload)
    (rel / ".jcv-release-manifest.json").write_text(json.dumps({
        "schema": "jcv.release-manifest/v1", "repo": "qw2811569/jcv-podcast",
        "release_branch": "base/jp73-drive-feed", "component": "podcast-drive-feed",
        "sha": sha, "built_at_utc": "2026-12-31T00:00:00+00:00",
    }) + "\n", encoding="utf-8")
    if include_self:
        dst = rel / "deploy/cd/feed_release.py"
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(FEED_RELEASE_PY.read_bytes())
    sums = feed_release._write_sums(rel)
    pins = f"release={rel.lstat().st_ino},clone={clone.lstat().st_ino}"
    return rel, sums, pins


def _make_plist_bytes(rt: Path, home: Path, ws: Path, env_file: Path, wrapper: str, rel: Path, sums: str, pins: str, *, extra: dict | None = None) -> bytes:
    state = home / ".local/state/jcv-podcast/drive-feed"
    doc = {
        "Label": TEST_LABEL,
        "ProgramArguments": [sys.executable, "-I", "-c", wrapper, str(rel), sums, str(state), pins],
        "WorkingDirectory": str(rel),
        "StartCalendarInterval": [
            {"Weekday": 3, "Hour": 15, "Minute": 35},
            {"Weekday": 5, "Hour": 15, "Minute": 35},
            {"Weekday": 5, "Hour": 18, "Minute": 40},
        ],
        "EnvironmentVariables": {
            "HOME": str(home), "TZ": "Asia/Taipei", "PATH": "/usr/bin:/bin",
            "PODCAST_WORKSPACE_ROOT": str(ws), "PODCAST_ENV_FILE": str(env_file),
            "NODE_OPTIONS": "--max-old-space-size=3072",
        },
        "Umask": 0o077,
        "StandardOutPath": str(state / "logs/stdout.log"),
        "StandardErrorPath": str(state / "logs/stderr.log"),
    }
    if extra:
        doc.update(extra)
    return plistlib.dumps(doc)


def _setup_world(base: Path, sha1: str = "a" * 40) -> dict:
    real_base = Path(os.path.realpath(base))
    clone = real_base / "clone"
    rt = clone / ".host-runtime/share/jcv-podcast/drive-feed"
    (rt / "releases").mkdir(parents=True)
    home = real_base / "home"
    state = home / ".local/state/jcv-podcast/drive-feed"
    for sub in ("state", "runs", "logs"):
        (state / sub).mkdir(parents=True)
    (state / "cutover.json").write_text('{"schema":"drive-feed-cutover/v1","old_state_copied":false}\n', encoding="utf-8")
    (state / "state/ledger-9999.json").write_text('{"ticker":"9999","name":"假股甲"}\n', encoding="utf-8")
    (state / "runs/run-9999.txt").write_text("keep\n", encoding="utf-8")
    (state / "logs/stdout.log").write_text("keep-log\n", encoding="utf-8")
    env_file = home / ".config/jcv/portfolio-dashboard/portfolio-runtime.env"
    env_file.parent.mkdir(parents=True, mode=0o700)
    env_file.write_text(f"TOKEN={FAKE_SECRET}\n", encoding="utf-8")
    env_file.chmod(0o600)
    ws = real_base / "ws"
    ws.mkdir()
    lctl_state = real_base / "lctl"
    lctl_state.mkdir()
    (lctl_state / "loaded").write_text("1", encoding="utf-8")
    flags = real_base / "flags"
    flags.mkdir()
    bin_dir = real_base / "bin"
    bin_dir.mkdir()
    real_agents = Path(pwd.getpwuid(os.getuid()).pw_dir) / "Library/LaunchAgents"
    lctl = _write_fake_launchctl(bin_dir, lctl_state, real_agents)
    plist_path = real_base / "agents" / f"{TEST_LABEL}.plist"
    plist_path.parent.mkdir(parents=True)
    wrapper = _make_fake_wrapper(flags)
    rel1, sums1, pins1 = _make_release_dir(rt, clone, sha1, b"print('v1-9999')\n")
    plist_path.write_bytes(_make_plist_bytes(rt, home, ws, env_file, wrapper, rel1, sums1, pins1))
    plist_path.chmod(0o600)
    os.symlink(str(rel1), str(rt / "current"))
    cfg = {
        "label": TEST_LABEL, "plist_path": str(plist_path), "launchctl": str(lctl),
        "clone_dir": str(clone), "installer_mode": "command",
    }
    (rt / ".cd-host-config.json").write_text(json.dumps(cfg), encoding="utf-8")
    return {
        "base": real_base, "clone": clone, "rt": rt, "home": home, "state": state,
        "env_file": env_file, "ws": ws, "lctl_state": lctl_state, "lctl": lctl,
        "flags": flags, "bin_dir": bin_dir, "plist_path": plist_path, "wrapper": wrapper,
        "rel1": rel1, "sums1": sums1, "pins1": pins1, "sha1": sha1, "cfg": cfg,
    }


def _write_fake_installer(bin_dir: Path, world: dict, *, extra_diff: str | None = None, wrap_override: str | None = None) -> Path:
    script = bin_dir / "fake-installer.py"
    script.write_text(f"""#!/usr/bin/env python3
import argparse, json, os, plistlib, sys
from pathlib import Path
p = argparse.ArgumentParser()
p.add_argument("--repository", required=True)
p.add_argument("--release-sha", required=True)
p.add_argument("--releases-root", required=True)
p.add_argument("--unit-output", required=True)
args = p.parse_args()
rel = Path(args.releases_root) / args.release_sha
rel.mkdir(parents=True, exist_ok=True)
(rel / "podcast/tools").mkdir(parents=True, exist_ok=True)
(rel / "podcast/tools/sample.py").write_text("print('new-9999')\\n", encoding="utf-8")
import hashlib
sums = hashlib.sha256((rel / "podcast/tools/sample.py").read_bytes()).hexdigest() + "  podcast/tools/sample.py\\n"
(rel / "SHA256SUMS").write_text(sums, encoding="utf-8")
sums_sha = hashlib.sha256(sums.encode()).hexdigest()
clone = Path({str(world["clone"])!r})
pins = f"release={{rel.lstat().st_ino}},clone={{clone.lstat().st_ino}}"
doc = plistlib.loads(Path({str(world["plist_path"])!r}).read_bytes())
doc["ProgramArguments"][4] = str(rel)
doc["ProgramArguments"][5] = sums_sha
doc["ProgramArguments"][7] = pins
doc["WorkingDirectory"] = str(rel)
wrap_ov = {wrap_override!r}
if wrap_ov:
    doc["ProgramArguments"][3] = wrap_ov
diff_kind = {extra_diff!r}
if diff_kind == "env":
    doc["EnvironmentVariables"]["SECRET_TOKEN"] = {FAKE_SECRET!r}
elif diff_kind == "schedule":
    doc["StartCalendarInterval"][0]["Minute"] = 45
elif diff_kind == "umask":
    doc["Umask"] = 0o022
elif diff_kind == "wrapper":
    doc["ProgramArguments"][3] = doc["ProgramArguments"][3] + "\\n# drifted\\n"
out = Path(args.unit_output)
out.mkdir(parents=True, exist_ok=True)
(out / "jcv-podcast-drive-feed.plist").write_bytes(plistlib.dumps(doc))
print(json.dumps({{"status": "PREPARED_ONLY"}}))
""", encoding="utf-8")
    script.chmod(0o755)
    return script


class DriveFeedCdTest(unittest.TestCase):
    def test_contract_covers_all_installer_files_and_rules(self) -> None:
        contract = json.loads(CD_JSON.read_text(encoding="utf-8"))
        self.assertEqual(contract["schema"], "jcv.cd-contract/v1")
        self.assertEqual(contract["repo"], "qw2811569/jcv-podcast")
        self.assertEqual(contract["release_branch"], "base/jp73-drive-feed")
        self.assertEqual(contract["required_checks"], ["fast", "app-python313"])
        self.assertEqual(contract["manual_gate_paths"], [
            "deploy/cd.json", "deploy/cd/feed_release.py", "deploy/cd/manual/**",
            "**/*.plist", "deploy/install-drive-feed.py", "deploy/drive-feed-launchd-wrapper.py",
            "package-lock.json",
        ])
        comp = contract["components"][0]
        self.assertEqual(comp["id"], "podcast-drive-feed")
        self.assertEqual(comp["keep_releases"], 1000)
        self.assertEqual(comp["runtime_root"], feed_release.PROD_RUNTIME_ROOT)
        self.assertIn("replay_gate.py", " ".join(comp["prepare_release"][0]))
        self.assertIn("drive-feed", comp["prepare_release"][0])

        files = _load_installer_files()
        self.assertGreater(len(files), 30)
        filters = comp["path_filters"]
        required = set(files) | {
            "deploy/drive-feed-launchd-wrapper.py",
            "deploy/install-drive-feed.py",
            "deploy/cd/feed_release.py",
        }
        missing = sorted(p for p in required if not _matches(p, filters))
        self.assertEqual(missing, [], f"path_filters missing: {missing}")
        # Mutation witness: dropping one entry from FILES must fail the coverage check.
        one_file = files[0]
        mutated = [p for p in filters if p != one_file]
        self.assertFalse(_matches(one_file, mutated))

        # Verify required_checks exist in workflow YAML and push branch is configured.
        wf = WORKFLOW_YML.read_text(encoding="utf-8")
        self.assertIn("base/jp73-drive-feed", wf)
        for chk in contract["required_checks"]:
            self.assertRegex(wf, rf"(?m)^  {re.escape(chk)}:")

        # Blackout windows: Wed 15:40, Fri 18:45, Tue 19:00, daily 22:30, daily 00:10 blocked.
        bw = contract["blackout_windows"]
        for label, dt_tpe, exp in (
            ("wed_1540", datetime(2026, 12, 30, 15, 40, tzinfo=TAIPEI_TZ), True),
            ("fri_1845", datetime(2027, 1, 1, 18, 45, tzinfo=TAIPEI_TZ), True),
            ("tue_1900", datetime(2026, 12, 29, 19, 0, tzinfo=TAIPEI_TZ), True),
            ("daily_2230", datetime(2026, 12, 31, 22, 30, tzinfo=TAIPEI_TZ), True),
            ("daily_0010", datetime(2026, 12, 31, 0, 10, tzinfo=TAIPEI_TZ), True),
            ("thu_1200", datetime(2026, 12, 31, 12, 0, tzinfo=TAIPEI_TZ), False),
            ("mon_1000", datetime(2026, 12, 28, 10, 0, tzinfo=TAIPEI_TZ), False),
        ):
            self.assertEqual(_in_weekly_blackout(dt_tpe.astimezone(timezone.utc), bw), exp, label)

        # Real validator when available on mac-mini.
        val = ENGINE_DIR / "validate_contract.py"
        if val.is_file():
            proc = subprocess.run([sys.executable, "-I", str(val), str(CD_JSON), "--json"], capture_output=True, text=True, check=False)
            self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
            self.assertTrue(json.loads(proc.stdout)["ok"])

    def test_safety_guards_reject_prod_label_agents_and_real_launchctl(self) -> None:
        real_agents = Path(pwd.getpwuid(os.getuid()).pw_dir) / "Library/LaunchAgents"
        with tempfile.TemporaryDirectory() as tmp:
            w = _setup_world(Path(tmp))
            for label, override, want in (
                ("prod_label", {"label": feed_release.PROD_LABEL}, "UNSAFE_TEST_LABEL"),
                ("real_agents", {"plist_path": str(real_agents / "fake.plist")}, "UNSAFE_TEST_TARGET"),
                ("real_launchctl", {"launchctl": "/bin/launchctl"}, "UNSAFE_TEST_LAUNCHCTL"),
            ):
                with self.subTest(label):
                    bad = dict(w["cfg"], **override)
                    (w["rt"] / ".cd-host-config.json").write_text(json.dumps(bad), encoding="utf-8")
                    with self.assertRaises(feed_release.FeedReleaseError) as ctx:
                        feed_release._load_runtime_cfg(w["rt"])
                    self.assertEqual(ctx.exception.code, want)

    def test_preflight_busy_drift_and_prepare_real_installer(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(os.path.realpath(tmp))
            w = _setup_world(base)
            self.assertEqual(feed_release.main(["preflight", "--runtime-root", str(w["rt"]), f"--prev-sha={w['sha1']}"]), 0)
            (w["lctl_state"] / "running").write_text("1")
            self.assertEqual(feed_release.main(["preflight", "--runtime-root", str(w["rt"]), f"--prev-sha={w['sha1']}"]), 75)
            (w["lctl_state"] / "running").unlink()
            self.assertEqual(feed_release.main(["preflight", "--runtime-root", str(w["rt"]), "--prev-sha=" + "f" * 40]), 1)

            # Real install-drive-feed.py materialize() from a git mirror using repo alternates.
            repo_src = base / "repo-src"
            repo_src.mkdir()
            files = set(_load_installer_files()) | {"deploy/install-drive-feed.py", "deploy/drive-feed-launchd-wrapper.py", "deploy/cd/feed_release.py"}
            for rel in files:
                dst = repo_src / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                dst.write_bytes((REPO_ROOT / rel).read_bytes())
            _git(repo_src, "init", "-q")
            objects = _git(REPO_ROOT, "rev-parse", "--path-format=absolute", "--git-path", "objects")
            (repo_src / ".git/objects/info/alternates").write_text(objects + "\n", encoding="utf-8")
            _git(repo_src, "add", ".")
            _git(repo_src, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "9999")
            sha2 = _git(repo_src, "rev-parse", "HEAD")
            mirror = base / "mirror.git"
            _git(base, "clone", "--quiet", "--bare", str(repo_src), str(mirror))
            cfg = dict(w["cfg"], installer_mode="import", mirror_dir=str(mirror))
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(cfg), encoding="utf-8")
            src_no_git = base / "src-no-git"
            src_no_git.mkdir()
            (src_no_git / "deploy/cd").mkdir(parents=True)
            (src_no_git / "deploy/cd/feed_release.py").write_bytes(FEED_RELEASE_PY.read_bytes())
            # Real installer emits its real wrapper & schedule, which differs from test plist's stub wrapper -> 76!
            # Capture output and verify field names ONLY (never env secret).
            import io, contextlib
            buf_out, buf_err = io.StringIO(), io.StringIO()
            with contextlib.redirect_stdout(buf_out), contextlib.redirect_stderr(buf_err):
                rc = feed_release.main([
                    "prepare", "--source-dir", str(src_no_git), "--runtime-root", str(w["rt"]),
                    "--release-dir", str(w["rt"] / "releases" / sha2), "--sha", sha2, f"--prev-sha={w['sha1']}",
                ])
            self.assertEqual(rc, 76, buf_out.getvalue() + buf_err.getvalue())
            self.assertIn("ProgramArguments[3]", buf_err.getvalue())
            self.assertNotIn(FAKE_SECRET, buf_out.getvalue() + buf_err.getvalue())
            self.assertFalse((w["rt"] / "releases" / sha2).exists())

            # Now test real materialize() succeeding when live plist matches the real wrapper & schedule.
            real_wrap = (REPO_ROOT / "deploy/drive-feed-launchd-wrapper.py").read_text(encoding="utf-8")
            w["plist_path"].write_bytes(_make_plist_bytes(w["rt"], w["home"], w["ws"], w["env_file"], real_wrap, w["rel1"], w["sums1"], w["pins1"]))
            rc_ok = feed_release.main([
                "prepare", "--source-dir", str(src_no_git), "--runtime-root", str(w["rt"]),
                "--release-dir", str(w["rt"] / "releases" / sha2), "--sha", sha2, f"--prev-sha={w['sha1']}",
            ])
            self.assertEqual(rc_ok, 0)
            rel2 = w["rt"] / "releases" / sha2
            self.assertTrue((rel2 / ".jcv-release-manifest.json").is_file())
            self.assertTrue((rel2 / "deploy/cd/feed_release.py").is_file())
            sums2 = feed_release._verify_release_files(rel2)
            staged = plistlib.loads(feed_release._staged_plist_path(w["rt"], sha2).read_bytes())
            self.assertEqual(staged["ProgramArguments"][5], sums2)

    def test_prepare_diff_guards_never_leak_values(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            w = _setup_world(Path(tmp))
            sha2 = "b" * 40
            mirror = w["base"] / "m.git"
            work = w["base"] / "work"
            work.mkdir()
            (work / "deploy/cd").mkdir(parents=True)
            (work / "deploy/cd/feed_release.py").write_bytes(FEED_RELEASE_PY.read_bytes())
            _git(work, "init", "-q")
            _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "9999")
            sha2 = _git(work, "rev-parse", "HEAD")
            _git(w["base"], "clone", "--quiet", "--bare", str(work), str(mirror))
            for kind, expected_field in (("env", "EnvironmentVariables.SECRET_TOKEN"), ("schedule", "StartCalendarInterval"), ("umask", "Umask"), ("wrapper", "ProgramArguments[3]")):
                with self.subTest(kind):
                    inst = _write_fake_installer(w["bin_dir"], w, extra_diff=kind)
                    cfg = dict(w["cfg"], installer_mode="command", installer_cmd=[sys.executable, str(inst)], mirror_dir=str(mirror))
                    (w["rt"] / ".cd-host-config.json").write_text(json.dumps(cfg), encoding="utf-8")
                    proc = subprocess.run([
                        sys.executable, "-I", "-B", str(FEED_RELEASE_PY), "prepare",
                        "--source-dir", str(work), "--runtime-root", str(w["rt"]),
                        "--release-dir", str(w["rt"] / "releases" / sha2), "--sha", sha2, f"--prev-sha={w['sha1']}",
                    ], capture_output=True, text=True, check=False)
                    self.assertEqual(proc.returncode, 76, proc.stdout + proc.stderr)
                    self.assertIn(expected_field, proc.stderr)
                    self.assertNotIn(FAKE_SECRET, proc.stdout + proc.stderr)
                    self.assertFalse((w["rt"] / "releases" / sha2).exists())

    def test_activate_healthcheck_rollback_and_state_isolation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            w = _setup_world(Path(tmp))
            old_bytes = w["plist_path"].read_bytes()
            ledger_before = (w["state"] / "state/ledger-9999.json").read_bytes()
            log_before = (w["state"] / "logs/stdout.log").read_bytes()
            work = w["base"] / "work"
            work.mkdir()
            (work / "deploy/cd").mkdir(parents=True)
            (work / "deploy/cd/feed_release.py").write_bytes(FEED_RELEASE_PY.read_bytes())
            _git(work, "init", "-q")
            _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "9999")
            sha2 = _git(work, "rev-parse", "HEAD")
            mirror = w["base"] / "m.git"
            _git(w["base"], "clone", "--quiet", "--bare", str(work), str(mirror))
            inst = _write_fake_installer(w["bin_dir"], w)
            cfg = dict(w["cfg"], installer_mode="command", installer_cmd=[sys.executable, str(inst)], mirror_dir=str(mirror))
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(cfg), encoding="utf-8")

            # Absent journal rollback -> NOTHING_TO_ROLL_BACK
            self.assertEqual(feed_release.main(["rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}", "--link", str(w["rt"] / "current"), f"--prev-sha={w['sha1']}"]), 0)
            self.assertEqual(feed_release.main(["prepare", "--source-dir", str(work), "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha2), "--sha", sha2, f"--prev-sha={w['sha1']}"]), 0)

            # Busy before bootout -> 75, zero mutations
            (w["lctl_state"] / "running").write_text("1")
            self.assertEqual(feed_release.main(["activate", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha2), "--link", str(w["rt"] / "current"), "--sha", sha2, f"--prev-sha={w['sha1']}"]), 75)
            self.assertEqual(w["plist_path"].read_bytes(), old_bytes)
            (w["lctl_state"] / "running").unlink()

            # Bootstrap fails -> auto-restore inside activate, exit 1
            (w["lctl_state"] / "bootstrap_fail_once").write_text("1")
            self.assertEqual(feed_release.main(["activate", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha2), "--link", str(w["rt"] / "current"), "--sha", sha2, f"--prev-sha={w['sha1']}"]), 1)
            self.assertEqual(w["plist_path"].read_bytes(), old_bytes)
            self.assertTrue((w["lctl_state"] / "loaded").exists())

            # Happy path activate + healthcheck + 0600 plist + 0555 release lock
            self.assertEqual(feed_release.main(["activate", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha2), "--link", str(w["rt"] / "current"), "--sha", sha2, f"--prev-sha={w['sha1']}"]), 0)
            self.assertEqual(w["plist_path"].stat().st_mode & 0o777, 0o600)
            self.assertEqual((w["rt"] / "releases" / sha2).stat().st_mode & 0o777, 0o555)
            self.assertEqual(feed_release.main(["healthcheck", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha2), "--link", str(w["rt"] / "current"), "--expected-sha", sha2]), 0)

            # Running job during rollback -> refuse (exit 1)
            (w["lctl_state"] / "running").write_text("1")
            self.assertEqual(feed_release.main(["rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}", "--link", str(w["rt"] / "current"), f"--prev-sha={w['sha1']}"]), 1)
            (w["lctl_state"] / "running").unlink()

            # Simulate crash between bootout and bootstrap -> rollback recovers!
            (w["lctl_state"] / "loaded").unlink()
            self.assertEqual(feed_release.main(["rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}", "--link", str(w["rt"] / "current"), f"--prev-sha={w['sha1']}"]), 0)
            self.assertEqual(w["plist_path"].read_bytes(), old_bytes)
            self.assertTrue((w["lctl_state"] / "loaded").exists())
            # Idempotent re-run
            self.assertEqual(feed_release.main(["rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}", "--link", str(w["rt"] / "current"), f"--prev-sha={w['sha1']}"]), 0)

            # Tampered backup with trailing newline in ProgramArguments[7] -> refuse
            latest = json.loads((w["rt"] / ".cd-journal/latest.json").read_text())
            tx_dir = w["rt"] / ".cd-journal" / latest["tx_id"]
            tampered = plistlib.loads(old_bytes)
            tampered["ProgramArguments"][7] += "\nextra"
            raw_t = plistlib.dumps(tampered)
            (tx_dir / "backup.plist").write_bytes(raw_t)
            j = json.loads((tx_dir / "journal.json").read_text())
            j["backup_sha256"] = _sha256(raw_t)
            j["state"] = "FAILED"
            (tx_dir / "journal.json").write_text(json.dumps(j))
            self.assertEqual(feed_release.main(["rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}", "--link", str(w["rt"] / "current"), f"--prev-sha={w['sha1']}"]), 1)

            # State/runs/logs untouched
            self.assertEqual((w["state"] / "state/ledger-9999.json").read_bytes(), ledger_before)
            self.assertEqual((w["state"] / "logs/stdout.log").read_bytes(), log_before)

    def test_replay_gate_drive_feed_target(self) -> None:
        rg_spec = importlib.util.spec_from_file_location("replay_gate_df", REPLAY_GATE_PY)
        rg = importlib.util.module_from_spec(rg_spec)
        rg_spec.loader.exec_module(rg)
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(os.path.realpath(tmp))
            repo = base / "repo"
            repo.mkdir()
            (repo / "deploy/cd").mkdir(parents=True)
            (repo / "deploy/vm-runtime-manifest.json").write_text('{"files":[]}\n', encoding="utf-8")
            m_sha = _sha256((repo / "deploy/vm-runtime-manifest.json").read_bytes())
            inputs_sha = "5" * 64
            (repo / "deploy/cd/replay-result.json").write_text(json.dumps({
                "schema": "jcv.podcast-replay-result/v1", "vm_runtime_manifest_sha256": m_sha,
                "fixture_set": inputs_sha, "differences": [],
            }), encoding="utf-8")
            _git(repo, "init", "-q")
            _git(repo, "add", ".")
            _git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "a")
            sha_a = _git(repo, "rev-parse", "HEAD")
            (repo / "f.txt").write_text("9999\n", encoding="utf-8")
            _git(repo, "add", ".")
            _git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "b")
            sha_b = _git(repo, "rev-parse", "HEAD")
            receipts, state_dir, rt = base / "receipts", base / "state", base / "rt"
            receipts.mkdir(); state_dir.mkdir(); rt.mkdir()
            (receipts / "inputs.sha256").write_text(f"{inputs_sha}  fixture\n", encoding="utf-8")
            fake = base / "fake-replay.py"
            mode_file = base / "mode.json"
            fake.write_text(f"""#!/usr/bin/env python3
import argparse, json
from pathlib import Path
p = argparse.ArgumentParser()
p.add_argument("target"); p.add_argument("--release", required=True)
p.add_argument("--baseline", required=True); p.add_argument("--repo", required=True)
p.add_argument("--reasons", required=True)
a = p.parse_args()
diffs = json.loads(Path({str(mode_file)!r}).read_text())["diffs"]
out = Path({str(receipts)!r}) / a.target
out.mkdir(parents=True, exist_ok=True)
(out / f"{{a.release}}.json").write_text(json.dumps({{
  "schema": "jcv.podcast-replay/v1", "target": a.target,
  "release_sha": a.release, "baseline_sha": a.baseline,
  "inputs_sha256": {inputs_sha!r}, "episodes": ["EP82","EP83","EP84"],
  "expected_outputs": {{"EP82":1,"EP83":1,"EP84":1}}, "compared": {{"EP82":1,"EP83":1,"EP84":1}},
  "differences": diffs,
  "expectations": [{{"episode":"EP82","name":"ok","ok":True}},{{"episode":"EP83","name":"ok","ok":True}},{{"episode":"EP84","name":"ok","ok":True}}],
  "result": "pass" if not diffs else "fail", "finished_at": "2026-12-31T08:00:00+08:00"
}}), encoding="utf-8")
""", encoding="utf-8")
            fake.chmod(0o755)
            common = [
                "gate", "--target", "drive-feed", f"--prev-sha={sha_a}", "--sha", sha_b,
                "--source-dir", str(repo), "--runtime-root", str(rt), "--repo-dir", str(repo),
                "--replay-script", str(fake), "--receipts-dir", str(receipts),
                "--state-dir", str(state_dir), "--python-bin", sys.executable,
            ]
            mode_file.write_text(json.dumps({"diffs": []}), encoding="utf-8")
            self.assertEqual(rg.main(common), 0)
            (receipts / "drive-feed" / f"{sha_b}.json").unlink()
            mode_file.write_text(json.dumps({"diffs": [{"episode": "EP82", "file": "out.json", "old_sha256": "1" * 64, "new_sha256": "2" * 64, "reason": None}]}), encoding="utf-8")
            self.assertEqual(rg.main(common), 76)

    def test_real_cd_puller_engine_drill(self) -> None:
        if not (ENGINE_DIR / "cd_puller.py").is_file():
            self.skipTest("cd_puller.py not available on this host")
        tmp_parent = REPO_ROOT / ".tmp"
        tmp_parent.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="feed-cd-drill-", dir=str(tmp_parent)) as tmp:
            base = Path(os.path.realpath(tmp))
            eng_copy = base / "engine"
            eng_copy.mkdir()
            shutil.copy2(ENGINE_DIR / "cd_puller.py", eng_copy / "cd_puller.py")
            shutil.copy2(ENGINE_DIR / "validate_contract.py", eng_copy / "validate_contract.py")
            sys.path.insert(0, str(eng_copy))
            try:
                es = importlib.util.spec_from_file_location("cd_puller_drill", eng_copy / "cd_puller.py")
                cd_puller = importlib.util.module_from_spec(es)
                es.loader.exec_module(cd_puller)
            finally:
                sys.path.remove(str(eng_copy))

            w = _setup_world(base)
            # Add 14 old releases: keep_releases=1000 must keep ALL of them.
            old_shas = [f"{i:040x}" for i in range(1, 15)]
            for s in old_shas:
                (w["rt"] / "releases" / s).mkdir()

            # Fake replay.py + receipts dir
            receipts = base / "receipts"
            receipts.mkdir()
            inputs_sha = "7" * 64
            (receipts / "inputs.sha256").write_text(f"{inputs_sha}  fixture\n", encoding="utf-8")
            fake_replay = base / "fake-replay.py"
            fake_replay.write_text(f"""#!/usr/bin/env python3
import argparse, json
from pathlib import Path
p = argparse.ArgumentParser()
p.add_argument("target"); p.add_argument("--release", required=True)
p.add_argument("--baseline", required=True); p.add_argument("--repo", required=True)
p.add_argument("--reasons", required=True)
a = p.parse_args()
out = Path({str(receipts)!r}) / a.target
out.mkdir(parents=True, exist_ok=True)
(out / f"{{a.release}}.json").write_text(json.dumps({{
  "schema": "jcv.podcast-replay/v1", "target": a.target,
  "release_sha": a.release, "baseline_sha": a.baseline,
  "inputs_sha256": {inputs_sha!r}, "episodes": ["EP82","EP83","EP84"],
  "expected_outputs": {{"EP82":1,"EP83":1,"EP84":1}},
  "compared": {{"EP82":1,"EP83":1,"EP84":1}},
  "differences": [],
  "expectations": [{{"episode":"EP82","name":"ok","ok":True}},{{"episode":"EP83","name":"ok","ok":True}},{{"episode":"EP84","name":"ok","ok":True}}],
  "result": "pass", "finished_at": "2026-12-31T08:00:00+08:00"
}}), encoding="utf-8")
""", encoding="utf-8")
            fake_replay.chmod(0o755)

            # Local git repo + bare remote
            work = base / "work"
            work.mkdir()
            bare = base / "remote.git"
            _git(base, "init", "--bare", "-q", "-b", "base/jp73-drive-feed", str(bare))
            _git(work, "init", "-q", "-b", "base/jp73-drive-feed")
            _git(work, "remote", "add", "origin", str(bare))
            contract = json.loads(CD_JSON.read_text(encoding="utf-8"))
            comp = contract["components"][0]
            comp["runtime_root"] = str(w["rt"])
            # Wire replay_gate to fake replay script & receipts dir.
            comp["prepare_release"][0].extend([
                "--replay-script", str(fake_replay), "--receipts-dir", str(receipts), "--python-bin", sys.executable,
            ])
            (work / "deploy/cd").mkdir(parents=True)
            (work / "deploy/cd.json").write_text(json.dumps(contract, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            (work / "deploy/cd/feed_release.py").write_bytes(FEED_RELEASE_PY.read_bytes())
            (work / "deploy/cd/replay_gate.py").write_bytes(REPLAY_GATE_PY.read_bytes())
            (work / "podcast/tools").mkdir(parents=True)
            (work / "podcast/tools/drive-cycle.py").write_text("# v1 9999\n", encoding="utf-8")
            _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "base")
            sha1 = _git(work, "rev-parse", "HEAD")
            _git(work, "push", "-q", "origin", "base/jp73-drive-feed")

            # Align w["rel1"] / live plist to exact sha1
            shutil.rmtree(w["rel1"])
            (w["rt"] / "current").unlink()
            rel1, sums1, pins1 = _make_release_dir(w["rt"], w["clone"], sha1, b"# v1 9999\n")
            w["rel1"] = rel1
            w["plist_path"].write_bytes(_make_plist_bytes(w["rt"], w["home"], w["ws"], w["env_file"], w["wrapper"], rel1, sums1, pins1))
            os.symlink(str(rel1), str(w["rt"] / "current"))

            cd_root = base / "cd-root"
            cd_root.mkdir()
            no_tg = base / "no-tg.env"
            reg = {
                "schema": "jcv.cd-registry/v1", "cd_root": str(cd_root),
                "allow_local_remotes": True, "require_ssd_mounted": False, "min_free_gib": 0.0,
                "telegram": {"env_file": str(no_tg)},
                "repos": [{
                    "repo": "qw2811569/jcv-podcast", "display_name": "放料演練",
                    "release_branch": "base/jp73-drive-feed", "git_url": str(bare),
                    "allowed_runtime_roots": [str(w["rt"])], "enabled": True,
                }],
            }
            init_state = {
                "schema": "jcv.cd-state/v1", "updated_at_utc": None,
                "repos": {"qw2811569/jcv-podcast": {
                    "last_completed_sha": sha1, "ci_green_sha": sha1,
                    "approved_contract_sha256": _sha256((work / "deploy/cd.json").read_bytes()),
                    "ci_cache": {}, "blocked_shas": {}, "manual_gate_shas": {},
                }},
                "components": {"podcast-drive-feed": {
                    "repo": "qw2811569/jcv-podcast", "current_sha": sha1, "prev_sha": None,
                    "consecutive_failures": 0, "paused": False, "pause_reason": None,
                    "paused_at_utc": None, "last_receipt": None,
                }},
            }
            (cd_root / "state.json").write_text(json.dumps(init_state), encoding="utf-8")
            inst = _write_fake_installer(w["bin_dir"], w)
            w["cfg"]["installer_cmd"] = [sys.executable, str(inst)]
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(w["cfg"]), encoding="utf-8")

            def push_change(msg: str) -> str:
                (work / "podcast/tools/drive-cycle.py").write_text(f"# {msg}\n", encoding="utf-8")
                _git(work, "add", "podcast/tools/drive-cycle.py")
                _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", msg)
                _git(work, "push", "-q", "origin", "base/jp73-drive-feed")
                return _git(work, "rev-parse", "HEAD")

            orig_checks = cd_puller.fetch_check_runs
            orig_tg = cd_puller.dispatch_telegram
            cd_puller.dispatch_telegram = lambda cfg, text: (True, "mock")
            cd_puller.fetch_check_runs = lambda *a, **k: {
                "not_modified": False, "etag": "e", "api_calls": 1,
                "check_runs": [
                    {"id": 1, "name": "fast", "status": "completed", "conclusion": "success", "started_at": "2026-12-31T00:00:00Z", "completed_at": "2026-12-31T00:01:00Z"},
                    {"id": 2, "name": "app-python313", "status": "completed", "conclusion": "success", "started_at": "2026-12-31T00:00:00Z", "completed_at": "2026-12-31T00:02:00Z"},
                ],
            }
            try:
                thu_ok = datetime(2026, 12, 31, 12, 0, tzinfo=TAIPEI_TZ).astimezone(timezone.utc)

                # 5. Blackout windows -> WAIT_WINDOW (zero mutations)
                sha_b = push_change("9999-v2")
                for label, dt_tpe in (
                    ("wed", datetime(2026, 12, 30, 15, 40, tzinfo=TAIPEI_TZ)),
                    ("fri", datetime(2027, 1, 1, 18, 45, tzinfo=TAIPEI_TZ)),
                    ("tue", datetime(2026, 12, 29, 19, 0, tzinfo=TAIPEI_TZ)),
                    ("night", datetime(2026, 12, 31, 22, 30, tzinfo=TAIPEI_TZ)),
                    ("early", datetime(2026, 12, 31, 0, 10, tzinfo=TAIPEI_TZ)),
                ):
                    r_win = cd_puller.run_once(reg, now_utc=dt_tpe.astimezone(timezone.utc), budget_sec=1200)
                    self.assertEqual(r_win["repos"][0]["status"], "WAIT_WINDOW", label)

                # 3. Job running -> WAIT_BUSY, then succeeds on next tick
                (w["lctl_state"] / "running").write_text("1")
                r_busy = cd_puller.run_once(reg, now_utc=thu_ok, budget_sec=1200)
                self.assertEqual(r_busy["repos"][0]["status"], "WAIT_BUSY", r_busy)
                (w["lctl_state"] / "running").unlink()

                # 1. Deploy succeeds (DEPLOYED) & all 14 prior releases survive
                r_ok = cd_puller.run_once(reg, now_utc=thu_ok, budget_sec=1200)
                self.assertEqual(r_ok["repos"][0]["status"], "DEPLOYED", r_ok)
                self.assertEqual(Path(os.path.realpath(w["rt"] / "current")).name, sha_b)
                for s in old_shas:
                    self.assertTrue((w["rt"] / "releases" / s).is_dir(), s)
                self.assertTrue(rel1.is_dir())

                # 2. Startup probe fails -> automatic rollback (ROLLED_BACK)
                sha_bad = push_change("9999-bad-probe")
                (w["flags"] / f"launch_fail_{sha_bad}").write_text("1")
                b_bytes = w["plist_path"].read_bytes()
                r_rb = cd_puller.run_once(reg, now_utc=thu_ok, budget_sec=1200)
                self.assertEqual(r_rb["repos"][0]["status"], "ROLLED_BACK", r_rb)
                self.assertEqual(w["plist_path"].read_bytes(), b_bytes)
                self.assertEqual(Path(os.path.realpath(w["rt"] / "current")).name, sha_b)

                # 4. Extra plist diff -> WAIT_HUMAN, no value leaked, release cleaned up
                sha_diff = push_change("9999-extra-diff")
                inst_diff = _write_fake_installer(w["bin_dir"], w, extra_diff="env")
                w["cfg"]["installer_cmd"] = [sys.executable, str(inst_diff)]
                (w["rt"] / ".cd-host-config.json").write_text(json.dumps(w["cfg"]), encoding="utf-8")
                r_hum = cd_puller.run_once(reg, now_utc=thu_ok, budget_sec=1200)
                self.assertEqual(r_hum["repos"][0]["status"], "WAIT_HUMAN", r_hum)
                self.assertIn("EnvironmentVariables.SECRET_TOKEN", r_hum["repos"][0]["detail"])
                self.assertNotIn(FAKE_SECRET, json.dumps(r_hum))
                self.assertFalse((w["rt"] / "releases" / sha_diff).exists())

                # 6. Killed right after bootout -> engine calls rollback & recovers cleanly (2nd consecutive failure pauses)
                sha_kill = push_change("9999-kill-after-bootout")
                inst_ok = _write_fake_installer(w["bin_dir"], w)
                w["cfg"]["installer_cmd"] = [sys.executable, str(inst_ok)]
                (w["rt"] / ".cd-host-config.json").write_text(json.dumps(w["cfg"]), encoding="utf-8")
                (w["lctl_state"] / "kill_after_bootout").write_text("1")
                r_kill = cd_puller.run_once(reg, now_utc=thu_ok, budget_sec=1200)
                self.assertEqual(r_kill["repos"][0]["status"], "ROLLED_BACK_AND_PAUSED", r_kill)
                self.assertEqual(w["plist_path"].read_bytes(), b_bytes)
                self.assertTrue((w["lctl_state"] / "loaded").exists())
                self.assertEqual(Path(os.path.realpath(w["rt"] / "current")).name, sha_b)
                latest_j = json.loads((w["rt"] / ".cd-journal/latest.json").read_text(encoding="utf-8"))
                j_doc = json.loads((w["rt"] / ".cd-journal" / latest_j["tx_id"] / "journal.json").read_text(encoding="utf-8"))
                self.assertEqual(j_doc["state"], "ROLLED_BACK")
            finally:
                cd_puller.fetch_check_runs = orig_checks
                cd_puller.dispatch_telegram = orig_tg


if __name__ == "__main__":
    unittest.main()
