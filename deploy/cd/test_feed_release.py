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
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

REPO_ROOT = Path(__file__).resolve().parents[2]
os.environ.setdefault("PODCAST_PYTHON_BIN", sys.executable)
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


# ---------------------------------------------------------------------------
# Pinned verbatim copy of `evaluate_blackout` & `match_path_pattern` helpers
# for offline CI where `jcv-ops` is not checked out (M7).
# Source file   : /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/cd_puller.py
# File SHA-256  : 7f20fc802038154a1f83d1a045727b4754ec641b66cccc840cfaf11aa2d2ff93
# Locally on mac-mini when ENGINE_DIR exists, tests run BOTH live and vendored.
# ---------------------------------------------------------------------------
WEEKDAY_NAMES = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}


def _parse_iso_dt(raw: str) -> datetime:
    text = raw[:-1] + "+00:00" if raw.endswith("Z") else raw
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        raise ValueError(f"timestamp missing timezone: {raw!r}")
    return dt


def _normalize_weekdays(raw_weekdays: list | None) -> set[int]:
    if not raw_weekdays:
        return {0, 1, 2, 3, 4, 5, 6}
    return {WEEKDAY_NAMES[w.lower()] if isinstance(w, str) else int(w) for w in raw_weekdays}


def _strip_dot_slash(text: str) -> str:
    out = str(text)
    while out.startswith("./"):
        out = out[2:]
    return out


def _glob_to_regex(pattern: str) -> re.Pattern[str]:
    pat = _strip_dot_slash(pattern)
    if pat.endswith("/"):
        return re.compile("^" + re.escape(pat.rstrip("/")) + "(?:/.*)?$")
    parts: list[str] = ["^"]
    i = 0
    n = len(pat)
    while i < n:
        if pat.startswith("**/", i):
            parts.append("(?:.*/)?")
            i += 3
        elif pat.startswith("**", i):
            parts.append(".*")
            i += 2
        elif pat[i] == "*":
            parts.append("[^/]*")
            i += 1
        elif pat[i] == "?":
            parts.append("[^/]")
            i += 1
        else:
            parts.append(re.escape(pat[i]))
            i += 1
    parts.append("$")
    return re.compile("".join(parts))


def _vendored_match_path_pattern(rel_path: str, pattern: str) -> bool:
    return _glob_to_regex(pattern).fullmatch(_strip_dot_slash(rel_path)) is not None


def _matches(rel: str, patterns: list[str]) -> bool:
    return any(_vendored_match_path_pattern(rel, p) for p in patterns)


def _vendored_evaluate_blackout(now_utc: datetime, windows: list[dict], budget_sec: int) -> dict:
    now_utc = now_utc.astimezone(timezone.utc)
    now_tpe = now_utc.astimezone(TAIPEI_TZ)
    in_blackout = False
    active_reason: str | None = None
    min_until: float | None = None
    upcoming_reason: str | None = None
    for win in windows:
        kind = win["kind"]
        reason = win.get("reason") or f"{kind}_window"
        if kind == "weekly":
            weekdays = _normalize_weekdays(win.get("weekdays"))
            sh, sm = (int(x) for x in win["start"].split(":"))
            eh, em = (int(x) for x in win["end"].split(":"))
            base_date = now_tpe.date()
            for day_offset in (-1, 0, 1, 2):
                day = base_date + timedelta(days=day_offset)
                if day.weekday() not in weekdays:
                    continue
                start_dt = datetime(day.year, day.month, day.day, sh, sm, tzinfo=TAIPEI_TZ)
                end_dt = datetime(day.year, day.month, day.day, eh, em, tzinfo=TAIPEI_TZ)
                if end_dt <= start_dt:
                    end_dt += timedelta(days=1)
                if start_dt <= now_tpe < end_dt:
                    in_blackout, active_reason = True, reason
                    break
                if start_dt > now_tpe:
                    delta = (start_dt - now_tpe).total_seconds()
                    if min_until is None or delta < min_until:
                        min_until, upcoming_reason = delta, reason
        elif kind == "hourly":
            s_min, e_min = int(win["start_minute"]), int(win["end_minute"])
            hour_base = now_tpe.replace(minute=0, second=0, microsecond=0)
            for hour_offset in (0, 1):
                base_hr = hour_base + timedelta(hours=hour_offset)
                start_dt = base_hr + timedelta(minutes=s_min)
                end_dt = base_hr + timedelta(minutes=e_min)
                if start_dt <= now_tpe < end_dt:
                    in_blackout, active_reason = True, reason
                    break
                if start_dt > now_tpe:
                    delta = (start_dt - now_tpe).total_seconds()
                    if min_until is None or delta < min_until:
                        min_until, upcoming_reason = delta, reason
        elif kind == "once":
            start_dt = _parse_iso_dt(win["start_iso"]).astimezone(timezone.utc)
            end_dt = _parse_iso_dt(win["end_iso"]).astimezone(timezone.utc)
            if start_dt <= now_utc < end_dt:
                in_blackout, active_reason = True, reason
            elif start_dt > now_utc:
                delta = (start_dt - now_utc).total_seconds()
                if min_until is None or delta < min_until:
                    min_until, upcoming_reason = delta, reason
        if in_blackout:
            break
    if in_blackout:
        return {"allowed": False, "in_blackout": True, "seconds_until_blackout": 0, "window_reason": active_reason}
    if min_until is not None and min_until <= float(budget_sec):
        return {"allowed": False, "in_blackout": False, "seconds_until_blackout": int(min_until),
                "window_reason": f"即將進入禁止窗（{upcoming_reason}，剩餘 {int(min_until)}s <= budget {budget_sec}s）"}
    return {"allowed": True, "in_blackout": False,
            "seconds_until_blackout": int(min_until) if min_until is not None else None, "window_reason": None}


def _load_live_puller():
    if not (ENGINE_DIR / "cd_puller.py").is_file():
        return None
    sys.path.insert(0, str(ENGINE_DIR))
    try:
        sp = importlib.util.spec_from_file_location("cd_puller_live", ENGINE_DIR / "cd_puller.py")
        mod = importlib.util.module_from_spec(sp)
        sp.loader.exec_module(mod)
        return mod
    finally:
        sys.path.remove(str(ENGINE_DIR))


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
    if (st / "pause_before_bootstrap").exists():
        (st / "pause_before_bootstrap").unlink()
        (st / "before_bootstrap_ready").write_text("1")
        import time; time.sleep(30)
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
        "    with (flags / 'probe_launch.log').open('a', encoding='utf-8') as fh: fh.write(sha + '\\n')\n"
        "    if (flags / f'launch_fail_{sha}').exists(): sys.exit(1)\n"
        "    print('{\"probe\":\"launch-chain\",\"status\":\"VERIFIED_ONLY\"}'); sys.exit(0)\n"
        "sys.exit(1)\n"
    )


def _make_release_dir(rt: Path, clone: Path, sha: str, payload: bytes = b"print('9999')\n",
                      *, include_self: bool = True, include_manifest: bool = True) -> tuple[Path, str, str]:
    rel = rt / "releases" / sha
    rel.mkdir(parents=True, exist_ok=True)
    (rel / "podcast/tools").mkdir(parents=True, exist_ok=True)
    (rel / "podcast/tools/sample.py").write_bytes(payload)
    if include_manifest:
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


def _make_fake_python(directory: Path, version: str = "3.14.11") -> Path:
    shim = directory / f"fake-python-{version}"
    shim.write_text(
        "#!/bin/sh\n"
        'if [ "$1" = "-I" ] && [ "$2" = "-c" ]; then\n'
        f'  case "$3" in *version_info*) echo "{version}"; exit 0;; esac\n'
        "fi\n"
        f'exec {shlex.quote(sys.executable)} "$@"\n',
        encoding="utf-8",
    )
    shim.chmod(0o755)
    return shim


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
    fake_py = _make_fake_python(bin_dir, "3.14.11")
    cfg = {
        "label": TEST_LABEL, "plist_path": str(plist_path), "launchctl": str(lctl),
        "clone_dir": str(clone), "installer_mode": "command",
        "approved_install": {
            "home": str(home), "python": str(fake_py), "runtime_path": "/usr/bin:/bin",
            "workspace": str(ws), "env_file": str(env_file),
        },
    }
    (rt / ".cd-host-config.json").write_text(json.dumps(cfg), encoding="utf-8")
    return {
        "base": real_base, "clone": clone, "rt": rt, "home": home, "state": state,
        "env_file": env_file, "ws": ws, "lctl_state": lctl_state, "lctl": lctl,
        "flags": flags, "bin_dir": bin_dir, "plist_path": plist_path, "wrapper": wrapper,
        "rel1": rel1, "sums1": sums1, "pins1": pins1, "sha1": sha1, "cfg": cfg,
    }


def _write_fake_installer(bin_dir: Path, world: dict, *, extra_diff: str | None = None,
                          python_path: str | None = None, wrap_override: str | None = None,
                          record_repo_file: Path | None = None,
                          touch_running_file: Path | None = None, fail_with_secret: bool = False,
                          check_absent_path: Path | None = None) -> Path:
    script = bin_dir / "fake-installer.py"
    script.write_text(f"""#!/usr/bin/env python3
import argparse, hashlib, json, os, plistlib, sys
from pathlib import Path
p = argparse.ArgumentParser()
p.add_argument("--repository", required=True)
p.add_argument("--release-sha", required=True)
p.add_argument("--releases-root", required=True)
p.add_argument("--unit-output", required=True)
args = p.parse_args()
if {str(check_absent_path) if check_absent_path else None!r}:
    if Path({str(check_absent_path) if check_absent_path else ''!r}).exists():
        sys.stderr.write("STOPPED: STALE_SRC_STILL_EXISTS\\n")
        sys.exit(9)
if {str(record_repo_file) if record_repo_file else None!r}:
    entries = sorted(x.name for x in Path(args.repository).iterdir() if x.name != ".git")
    Path({str(record_repo_file) if record_repo_file else ''!r}).write_text(json.dumps(entries), encoding="utf-8")
if {fail_with_secret!r}:
    sys.stderr.write("STOPPED: FAKE_CODE_9999: secret=" + {FAKE_SECRET!r} + "\\n")
    sys.exit(2)
rel = Path(args.releases_root) / args.release_sha
rel.mkdir(parents=True, exist_ok=True)
(rel / "podcast/tools").mkdir(parents=True, exist_ok=True)
(rel / "podcast/tools/sample.py").write_text("print('new-9999')\\n", encoding="utf-8")
sums = hashlib.sha256((rel / "podcast/tools/sample.py").read_bytes()).hexdigest() + "  podcast/tools/sample.py\\n"
(rel / "SHA256SUMS").write_text(sums, encoding="utf-8")
sums_sha = hashlib.sha256(sums.encode()).hexdigest()
clone = Path({str(world["clone"])!r})
pins = f"release={{rel.lstat().st_ino}},clone={{clone.lstat().st_ino}}"
doc = plistlib.loads(Path({str(world["plist_path"])!r}).read_bytes())
if {python_path!r}:
    doc["ProgramArguments"][0] = {python_path!r}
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
if {str(touch_running_file) if touch_running_file else None!r}:
    Path({str(touch_running_file) if touch_running_file else ''!r}).write_text("1", encoding="utf-8")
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
            "podcast/tools/lib/pinned-python.mjs", "package-lock.json",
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

        # Blackout windows + path_filters + manual_gate_paths using vendored engine helpers
        # (and verified for exact parity against live cd_puller.py when available on mac-mini).
        live_puller = _load_live_puller()
        bw = contract["blackout_windows"]
        for label, dt_tpe, exp_allowed, exp_in_blk in (
            ("wed_1540", datetime(2026, 12, 30, 15, 40, tzinfo=TAIPEI_TZ), False, True),
            ("fri_1845", datetime(2027, 1, 1, 18, 45, tzinfo=TAIPEI_TZ), False, True),
            ("tue_1900", datetime(2026, 12, 29, 19, 0, tzinfo=TAIPEI_TZ), False, True),
            ("daily_2230", datetime(2026, 12, 31, 22, 30, tzinfo=TAIPEI_TZ), False, True),
            ("daily_0010", datetime(2026, 12, 31, 0, 10, tzinfo=TAIPEI_TZ), False, True),
            ("tue_1800_budget", datetime(2026, 12, 29, 18, 0, tzinfo=TAIPEI_TZ), False, False),
            ("thu_1200", datetime(2026, 12, 31, 12, 0, tzinfo=TAIPEI_TZ), True, False),
            ("mon_1000", datetime(2026, 12, 28, 10, 0, tzinfo=TAIPEI_TZ), True, False),
        ):
            dt_utc = dt_tpe.astimezone(timezone.utc)
            vr = _vendored_evaluate_blackout(dt_utc, bw, 1200)
            self.assertEqual((vr["allowed"], vr["in_blackout"]), (exp_allowed, exp_in_blk), label)
            if live_puller is not None:
                self.assertEqual(live_puller.evaluate_blackout(dt_utc, bw, 1200), vr, label)

        gates = contract["manual_gate_paths"]
        for path, exp_gate in (
            ("deploy/cd.json", True), ("deploy/cd/feed_release.py", True),
            ("deploy/cd/manual/note.md", True), ("deploy/a.plist", True),
            ("deploy/install-drive-feed.py", True), ("deploy/drive-feed-launchd-wrapper.py", True),
            ("podcast/tools/lib/pinned-python.mjs", True), ("package-lock.json", True), ("podcast/tools/drive-cycle.py", False),
            ("deploy/cd/DEPLOY.md", False),
        ):
            vr = any(_vendored_match_path_pattern(path, p) for p in gates)
            self.assertEqual(vr, exp_gate, path)
            if live_puller is not None:
                lr = any(live_puller.match_path_pattern(path, p) for p in gates)
                self.assertEqual(lr, vr, path)

        if live_puller is not None:
            for p in required:
                self.assertEqual(any(live_puller.match_path_pattern(p, pat) for pat in filters), True, p)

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

            # M6: verify prod installer command uses pinned Python (never Homebrew).
            with patch.dict(os.environ, {"PODCAST_PYTHON_BIN": sys.executable}):
                prod_cmd = feed_release._build_prod_installer_cmd(Path("/tmp/r"), sha2, Path("/tmp/u"))
            self.assertEqual(prod_cmd, [
                sys.executable, "-I", "/tmp/r/deploy/install-drive-feed.py",
                "--platform", "macos", "--repository", "/tmp/r", "--release-sha", sha2,
                "--workspace-root", "/Volumes/JCV-Projects/runtime/podcast-workspace/caa7535ec",
                "--unit-output", "/tmp/u",
            ])

            # M6: live plist tampered on PATH, PODCAST_WORKSPACE_ROOT, or Python path -> 76, field name only.
            import io, contextlib
            real_wrap = (REPO_ROOT / "deploy/drive-feed-launchd-wrapper.py").read_text(encoding="utf-8")
            base_doc = plistlib.loads(_make_plist_bytes(w["rt"], w["home"], w["ws"], w["env_file"], real_wrap, w["rel1"], w["sums1"], w["pins1"]))
            base_doc["ProgramArguments"][0] = w["cfg"]["approved_install"]["python"]
            for label, mutator, want_field, secret_val in (
                ("path", lambda d: d["EnvironmentVariables"].__setitem__("PATH", "/evil/bin:" + FAKE_SECRET), "EnvironmentVariables.PATH", FAKE_SECRET),
                ("workspace", lambda d: d["EnvironmentVariables"].__setitem__("PODCAST_WORKSPACE_ROOT", "/evil/" + FAKE_SECRET), "EnvironmentVariables.PODCAST_WORKSPACE_ROOT", FAKE_SECRET),
                ("python", lambda d: d["ProgramArguments"].__setitem__(0, "/evil/python-" + FAKE_SECRET), "ProgramArguments[0]", FAKE_SECRET),
            ):
                with self.subTest(label):
                    td = plistlib.loads(plistlib.dumps(base_doc))
                    mutator(td)
                    w["plist_path"].write_bytes(plistlib.dumps(td))
                    bo, be = io.StringIO(), io.StringIO()
                    with contextlib.redirect_stdout(bo), contextlib.redirect_stderr(be):
                        rc_t = feed_release.main([
                            "prepare", "--source-dir", str(src_no_git), "--runtime-root", str(w["rt"]),
                            "--release-dir", str(w["rt"] / "releases" / sha2), "--sha", sha2, f"--prev-sha={w['sha1']}",
                        ])
                    self.assertEqual(rc_t, 76, bo.getvalue() + be.getvalue())
                    self.assertIn(want_field, be.getvalue())
                    self.assertNotIn(secret_val, bo.getvalue() + be.getvalue())
                    self.assertFalse((w["rt"] / "releases" / sha2).exists())

            # Restore clean live plist; confirm stale .cd-state/src is cleaned and absent after prepare (M5).
            w["plist_path"].write_bytes(plistlib.dumps(base_doc))
            stale = w["rt"] / ".cd-state/src/stale"
            stale.mkdir(parents=True)
            (stale / "leftover.txt").write_text("old", encoding="utf-8")
            rc_ok = feed_release.main([
                "prepare", "--source-dir", str(src_no_git), "--runtime-root", str(w["rt"]),
                "--release-dir", str(w["rt"] / "releases" / sha2), "--sha", sha2, f"--prev-sha={w['sha1']}",
            ])
            self.assertEqual(rc_ok, 0)
            self.assertFalse((w["rt"] / ".cd-state/src").exists())
            rel2 = w["rt"] / "releases" / sha2
            self.assertTrue((rel2 / ".jcv-release-manifest.json").is_file())
            self.assertTrue((rel2 / "deploy/cd/feed_release.py").is_file())
            sums2 = feed_release._verify_release_files(rel2)
            staged = plistlib.loads(feed_release._staged_plist_path(w["rt"], sha2).read_bytes())
            self.assertEqual(staged["ProgramArguments"][5], sums2)

    def test_m3_m5_m2_error_redaction_and_sparse_staging(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            w = _setup_world(Path(tmp))
            work = w["base"] / "work"
            work.mkdir()
            (work / "deploy/cd").mkdir(parents=True)
            (work / "deploy/cd/feed_release.py").write_bytes(FEED_RELEASE_PY.read_bytes())
            (work / "podcast").mkdir()
            (work / "podcast/big.txt").write_text("skip-me\n", encoding="utf-8")
            _git(work, "init", "-q")
            _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "9999")
            sha2 = _git(work, "rev-parse", "HEAD")
            mirror = w["base"] / "m.git"
            _git(w["base"], "clone", "--quiet", "--bare", str(work), str(mirror))
            repo_list = w["base"] / "repo-entries.json"
            stale_src = w["rt"] / ".cd-state/src/stale"
            stale_src.mkdir(parents=True)
            (stale_src / "leftover.txt").write_text("old", encoding="utf-8")
            inst = _write_fake_installer(w["bin_dir"], w, record_repo_file=repo_list, check_absent_path=stale_src)
            cfg = dict(w["cfg"], installer_mode="command", installer_cmd=[sys.executable, str(inst)], mirror_dir=str(mirror))
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(cfg), encoding="utf-8")
            self.assertEqual(feed_release.main([
                "prepare", "--source-dir", str(work), "--runtime-root", str(w["rt"]),
                "--release-dir", str(w["rt"] / "releases" / sha2), "--sha", sha2, f"--prev-sha={w['sha1']}",
            ]), 0)
            self.assertEqual(json.loads(repo_list.read_text(encoding="utf-8")), ["deploy"])
            self.assertFalse((w["rt"] / ".cd-state/src").exists())

            # m2: installer error prints error code only (never value after colon).
            bad_inst = _write_fake_installer(w["bin_dir"], w, fail_with_secret=True)
            cfg["installer_cmd"] = [sys.executable, str(bad_inst)]
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(cfg), encoding="utf-8")
            proc = subprocess.run([
                sys.executable, "-I", "-B", str(FEED_RELEASE_PY), "prepare",
                "--source-dir", str(work), "--runtime-root", str(w["rt"]),
                "--release-dir", str(w["rt"] / "releases" / ("c" * 40)), "--sha", sha2, f"--prev-sha={w['sha1']}",
            ], capture_output=True, text=True, check=False)
            self.assertEqual(proc.returncode, 1)
            self.assertIn("FAKE_CODE_9999", proc.stderr)
            self.assertNotIn(FAKE_SECRET, proc.stdout + proc.stderr)

            # m2: unexpected exception prints exception class name only (never str(exc)).
            import io, contextlib
            buf_err = io.StringIO()
            with patch.object(feed_release, "cmd_preflight", side_effect=RuntimeError("secret=" + FAKE_SECRET)), \
                    contextlib.redirect_stderr(buf_err):
                rc_exc = feed_release.main(["preflight", "--runtime-root", str(w["rt"]), f"--prev-sha={w['sha1']}"])
            self.assertEqual(rc_exc, 1)
            self.assertIn("RuntimeError", buf_err.getvalue())
            self.assertNotIn(FAKE_SECRET, buf_err.getvalue())

    def test_b1_m8_real_sigkill_activate_and_engine_rescue(self) -> None:
        def wait_file(path: Path, timeout: float = 10.0) -> None:
            deadline = time.monotonic() + timeout
            while time.monotonic() < deadline:
                if path.exists():
                    return
                time.sleep(0.05)
            self.fail(f"timed out waiting for {path}")

        # Subtest A: real SIGKILL on activate subprocess after bootout -> rescue entry recovers.
        with tempfile.TemporaryDirectory() as tmp:
            w = _setup_world(Path(tmp))
            old_bytes = w["plist_path"].read_bytes()
            work = w["base"] / "work"
            work.mkdir()
            (work / "deploy/cd").mkdir(parents=True)
            (work / "deploy/cd/feed_release.py").write_bytes(FEED_RELEASE_PY.read_bytes())
            _git(work, "init", "-q"); _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "9999")
            sha2 = _git(work, "rev-parse", "HEAD")
            mirror = w["base"] / "m.git"
            _git(w["base"], "clone", "--quiet", "--bare", str(work), str(mirror))
            inst = _write_fake_installer(w["bin_dir"], w)
            w["cfg"].update(installer_mode="command", installer_cmd=[sys.executable, str(inst)], mirror_dir=str(mirror))
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(w["cfg"]), encoding="utf-8")
            self.assertEqual(feed_release.main([
                "prepare", "--source-dir", str(work), "--runtime-root", str(w["rt"]),
                "--release-dir", str(w["rt"] / "releases" / sha2), "--sha", sha2, f"--prev-sha={w['sha1']}",
            ]), 0)
            (w["lctl_state"] / "pause_before_bootstrap").write_text("1")
            ready = w["lctl_state"] / "before_bootstrap_ready"
            proc = subprocess.Popen([
                sys.executable, "-I", "-B", str(FEED_RELEASE_PY), "activate",
                "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha2),
                "--link", str(w["rt"] / "current"), "--sha", sha2, f"--prev-sha={w['sha1']}",
            ], start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            wait_file(ready)
            rescue = w["rt"] / ".cd-state/feed_release.py"
            self.assertTrue(rescue.is_file())
            self.assertEqual(rescue.stat().st_mode & 0o777, 0o500)
            self.assertFalse((w["lctl_state"] / "loaded").exists())
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait(timeout=5)
            self.assertEqual(proc.returncode, -signal.SIGKILL)
            self.assertFalse((w["lctl_state"] / "loaded").exists())
            rb = subprocess.run([
                sys.executable, "-I", "-B", str(rescue), "rollback",
                "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}",
                "--link", str(w["rt"] / "current"), f"--prev-sha={w['sha1']}",
            ], capture_output=True, text=True, check=False)
            self.assertEqual(rb.returncode, 0, rb.stdout + rb.stderr)
            self.assertEqual(w["plist_path"].read_bytes(), old_bytes)
            self.assertTrue((w["lctl_state"] / "loaded").exists())
            self.assertEqual(Path(os.path.realpath(w["rt"] / "current")).name, w["sha1"])

        # Subtest B: real SIGKILL on entire cd_puller.run_once process after bootout -> rescue entry recovers.
        if not (ENGINE_DIR / "cd_puller.py").is_file():
            print("真引擎演練沒跑，由 t11 在 mac-mini 跑")
            self.skipTest("真引擎演練沒跑，由 t11 在 mac-mini 跑")
        tmp_parent = REPO_ROOT / ".tmp"
        tmp_parent.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="feed-cd-kill-eng-", dir=str(tmp_parent)) as tmp:
            base = Path(os.path.realpath(tmp))
            eng_copy = base / "engine"
            eng_copy.mkdir()
            shutil.copy2(ENGINE_DIR / "cd_puller.py", eng_copy / "cd_puller.py")
            shutil.copy2(ENGINE_DIR / "validate_contract.py", eng_copy / "validate_contract.py")
            w = _setup_world(base)
            work, bare = base / "work", base / "remote.git"
            work.mkdir()
            _git(base, "init", "--bare", "-q", "-b", "base/jp73-drive-feed", str(bare))
            _git(work, "init", "-q", "-b", "base/jp73-drive-feed")
            _git(work, "remote", "add", "origin", str(bare))
            contract = json.loads(CD_JSON.read_text(encoding="utf-8"))
            comp = contract["components"][0]
            comp["runtime_root"] = str(w["rt"])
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
p.add_argument("--baseline", required=True); p.add_argument("--repo", required=True); p.add_argument("--reasons", required=True)
a = p.parse_args()
out = Path({str(receipts)!r}) / a.target; out.mkdir(parents=True, exist_ok=True)
(out / f"{{a.release}}.json").write_text(json.dumps({{
  "schema":"jcv.podcast-replay/v1","target":a.target,"release_sha":a.release,"baseline_sha":a.baseline,
  "inputs_sha256":{inputs_sha!r},"episodes":["EP82","EP83","EP84"],
  "expected_outputs":{{"EP82":1,"EP83":1,"EP84":1}},"compared":{{"EP82":1,"EP83":1,"EP84":1}},
  "differences":[],"expectations":[{{"episode":"EP82","name":"ok","ok":True}},{{"episode":"EP83","name":"ok","ok":True}},{{"episode":"EP84","name":"ok","ok":True}}],
  "result":"pass","finished_at":"2026-12-31T08:00:00+08:00"
}}), encoding="utf-8")
""", encoding="utf-8")
            fake_replay.chmod(0o755)
            comp["prepare_release"][0].extend(["--replay-script", str(fake_replay), "--replay-work-dir", str(receipts.parent / "replay-work"), "--receipts-dir", str(receipts)])
            (work / "deploy/cd").mkdir(parents=True)
            (work / "deploy/cd.json").write_text(json.dumps(contract, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            (work / "deploy/cd/feed_release.py").write_bytes(FEED_RELEASE_PY.read_bytes())
            (work / "deploy/cd/replay_gate.py").write_bytes(REPLAY_GATE_PY.read_bytes())
            (work / "podcast/tools/lib").mkdir(parents=True, exist_ok=True)
            (work / "podcast/tools/lib/pinned_python.py").write_bytes((REPO_ROOT / "podcast/tools/lib/pinned_python.py").read_bytes())
            (work / "podcast/tools/lib/pinned-python.json").write_text(json.dumps({
                "schema": "jcv-podcast-pinned-python/v1", "pinned_python": sys.executable, "env_override": "PODCAST_PYTHON_BIN",
            }) + "\n", encoding="utf-8")
            (work / "podcast/tools/drive-cycle.py").write_text("# v1\n", encoding="utf-8")
            _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "base")
            sha1 = _git(work, "rev-parse", "HEAD")
            _git(work, "push", "-q", "origin", "base/jp73-drive-feed")
            shutil.rmtree(w["rel1"]); (w["rt"] / "current").unlink()
            rel1, sums1, pins1 = _make_release_dir(w["rt"], w["clone"], sha1, b"# v1\n", include_self=False, include_manifest=False)
            old_bytes = _make_plist_bytes(w["rt"], w["home"], w["ws"], w["env_file"], w["wrapper"], rel1, sums1, pins1)
            w["plist_path"].write_bytes(old_bytes)
            os.symlink(str(rel1), str(w["rt"] / "current"))
            (work / "podcast/tools/drive-cycle.py").write_text("# v2\n", encoding="utf-8")
            _git(work, "add", "."); _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "v2")
            _git(work, "push", "-q", "origin", "base/jp73-drive-feed")
            inst = _write_fake_installer(w["bin_dir"], w)
            w["cfg"]["installer_cmd"] = [sys.executable, str(inst)]
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(w["cfg"]), encoding="utf-8")
            cd_root = base / "cd-root"; cd_root.mkdir()
            reg = {
                "schema": "jcv.cd-registry/v1", "cd_root": str(cd_root), "allow_local_remotes": True,
                "require_ssd_mounted": False, "min_free_gib": 0.0, "telegram": {"env_file": str(base / "no-tg.env")},
                "repos": [{"repo": "qw2811569/jcv-podcast", "release_branch": "base/jp73-drive-feed",
                           "git_url": str(bare), "allowed_runtime_roots": [str(w["rt"])], "enabled": True}],
            }
            (cd_root / "state.json").write_text(json.dumps({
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
            }), encoding="utf-8")
            (w["lctl_state"] / "pause_before_bootstrap").write_text("1")
            ready = w["lctl_state"] / "before_bootstrap_ready"
            runner_code = f"""
import importlib.util, json, sys
from datetime import datetime, timedelta, timezone
sys.path.insert(0, {str(eng_copy)!r})
sp = importlib.util.spec_from_file_location("cd_puller_k", {str(eng_copy / 'cd_puller.py')!r})
m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m)
m.dispatch_telegram = lambda cfg, text: (True, "mock")
m.fetch_check_runs = lambda *a, **k: {{"not_modified": False, "etag": "e", "api_calls": 1, "check_runs": [
  {{"id":1,"name":"fast","status":"completed","conclusion":"success","started_at":"2026-12-31T00:00:00Z","completed_at":"2026-12-31T00:01:00Z"}},
  {{"id":2,"name":"app-python313","status":"completed","conclusion":"success","started_at":"2026-12-31T00:00:00Z","completed_at":"2026-12-31T00:02:00Z"}},
]}}
m.run_once(json.loads({json.dumps(reg)!r}), now_utc=datetime(2026, 12, 31, 4, 0, tzinfo=timezone.utc), budget_sec=1200)
"""
            proc = subprocess.Popen([sys.executable, "-c", runner_code], start_new_session=True,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            wait_file(ready)
            rescue = w["rt"] / ".cd-state/feed_release.py"
            self.assertTrue(rescue.is_file())
            self.assertFalse((w["lctl_state"] / "loaded").exists())
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait(timeout=5)
            self.assertEqual(proc.returncode, -signal.SIGKILL)
            self.assertFalse((w["lctl_state"] / "loaded").exists())
            rb = subprocess.run([
                sys.executable, "-I", "-B", str(rescue), "rollback",
                "--runtime-root", str(w["rt"]), f"--prev-release-dir={rel1}",
                "--link", str(w["rt"] / "current"), f"--prev-sha={sha1}",
            ], capture_output=True, text=True, check=False)
            self.assertEqual(rb.returncode, 0, rb.stdout + rb.stderr)
            self.assertEqual(w["plist_path"].read_bytes(), old_bytes)
            self.assertTrue((w["lctl_state"] / "loaded").exists())
            self.assertEqual(Path(os.path.realpath(w["rt"] / "current")).name, sha1)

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
            # m5: newly activated COMPLETED release running MUST fail healthcheck with LABEL_NOT_IDLE
            import io, contextlib
            (w["lctl_state"] / "running").write_text("1")
            be = io.StringIO()
            with contextlib.redirect_stderr(be):
                rc_idle = feed_release.main(["healthcheck", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha2), "--link", str(w["rt"] / "current"), "--expected-sha", sha2])
            self.assertEqual(rc_idle, 1)
            self.assertIn("LABEL_NOT_IDLE", be.getvalue())
            (w["lctl_state"] / "running").unlink()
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

            # Tampered backup with trailing newline in ProgramArguments[7] -> refuse (when live isn't cleanly loaded at sha1)
            (w["lctl_state"] / "loaded").unlink()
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

    def test_m9_busy_and_rescue_failure_preserve_previous_rollback(self) -> None:
        import io, contextlib
        with tempfile.TemporaryDirectory() as tmp:
            w = _setup_world(Path(tmp))
            sha_a = w["sha1"]
            bytes_a = w["plist_path"].read_bytes()
            work = w["base"] / "work"
            work.mkdir()
            (work / "deploy/cd").mkdir(parents=True)
            (work / "deploy/cd/feed_release.py").write_bytes(FEED_RELEASE_PY.read_bytes())
            _git(work, "init", "-q")
            _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "B")
            sha_b = _git(work, "rev-parse", "HEAD")
            (work / "deploy/cd/note.txt").write_text("C\n", encoding="utf-8")
            _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "C")
            sha_c = _git(work, "rev-parse", "HEAD")
            mirror = w["base"] / "m.git"
            _git(w["base"], "clone", "--quiet", "--bare", str(work), str(mirror))
            inst = _write_fake_installer(w["bin_dir"], w)
            w["cfg"].update(installer_mode="command", installer_cmd=[sys.executable, str(inst)], mirror_dir=str(mirror))
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(w["cfg"]), encoding="utf-8")

            def prep_and_act(prev_s: str, target_s: str) -> int:
                self.assertEqual(feed_release.main([
                    "prepare", "--source-dir", str(work), "--runtime-root", str(w["rt"]),
                    "--release-dir", str(w["rt"] / "releases" / target_s), "--sha", target_s, f"--prev-sha={prev_s}",
                ]), 0)
                return feed_release.main([
                    "activate", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / target_s),
                    "--link", str(w["rt"] / "current"), "--sha", target_s, f"--prev-sha={prev_s}",
                ])

            # Case 1: A->B succeeds, B->C hits busy (75), healthcheck(B) while running passes, manual rollback to A restores A.
            self.assertEqual(prep_and_act(sha_a, sha_b), 0)
            latest_ab = (w["rt"] / ".cd-journal/latest.json").read_bytes()
            bytes_b = w["plist_path"].read_bytes()
            self.assertEqual(feed_release.main([
                "prepare", "--source-dir", str(work), "--runtime-root", str(w["rt"]),
                "--release-dir", str(w["rt"] / "releases" / sha_c), "--sha", sha_c, f"--prev-sha={sha_b}",
            ]), 0)
            (w["lctl_state"] / "running").write_text("1")
            self.assertEqual(feed_release.main([
                "activate", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha_c),
                "--link", str(w["rt"] / "current"), "--sha", sha_c, f"--prev-sha={sha_b}",
            ]), 75)
            self.assertEqual((w["rt"] / ".cd-journal/latest.json").read_bytes(), latest_ab)
            attempt = json.loads((w["rt"] / ".cd-journal/last-attempt.json").read_text(encoding="utf-8"))
            self.assertEqual((attempt["target_sha"], attempt["outcome"]), (sha_c, "BUSY"))
            bo = io.StringIO()
            with contextlib.redirect_stdout(bo):
                self.assertEqual(feed_release.main([
                    "healthcheck", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha_b),
                    "--link", str(w["rt"] / "current"), "--expected-sha", sha_b,
                ]), 0)
            self.assertEqual(json.loads(bo.getvalue())["state"], "running")
            (w["lctl_state"] / "running").unlink()
            bo = io.StringIO()
            with contextlib.redirect_stdout(bo):
                self.assertEqual(feed_release.main([
                    "rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}",
                    "--link", str(w["rt"] / "current"), f"--prev-sha={sha_a}",
                ]), 0)
            self.assertEqual(json.loads(bo.getvalue())["status"], "ROLLED_BACK")
            self.assertEqual(w["plist_path"].read_bytes(), bytes_a)
            self.assertEqual(Path(os.path.realpath(w["rt"] / "current")).name, sha_a)

            # Case 2: Re-deploy A->B, B->C fails at _install_rescue_entry -> engine rollback(B) returns NOTHING_TO_ROLL_BACK,
            # wrong --prev-sha fails with JOURNAL_PREV_SHA_MISMATCH, human rollback(A) restores A.
            feed_release._cleanup_dir(w["rt"] / "releases" / sha_b)
            feed_release._cleanup_dir(w["rt"] / "releases" / sha_c)
            self.assertEqual(prep_and_act(sha_a, sha_b), 0)
            latest_ab2 = (w["rt"] / ".cd-journal/latest.json").read_bytes()
            bytes_b2 = w["plist_path"].read_bytes()
            self.assertEqual(feed_release.main([
                "prepare", "--source-dir", str(work), "--runtime-root", str(w["rt"]),
                "--release-dir", str(w["rt"] / "releases" / sha_c), "--sha", sha_c, f"--prev-sha={sha_b}",
            ]), 0)
            with patch.object(feed_release, "_install_rescue_entry", side_effect=feed_release.FeedReleaseError("RESCUE_COPY_FAILED", "disk")):
                self.assertEqual(feed_release.main([
                    "activate", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha_c),
                    "--link", str(w["rt"] / "current"), "--sha", sha_c, f"--prev-sha={sha_b}",
                ]), 1)
            self.assertEqual((w["rt"] / ".cd-journal/latest.json").read_bytes(), latest_ab2)
            self.assertEqual(w["plist_path"].read_bytes(), bytes_b2)
            lctl_log = w["lctl_state"] / "launchctl.log"
            before_rb_b = lctl_log.read_text(encoding="utf-8") if lctl_log.exists() else ""
            bo = io.StringIO()
            with contextlib.redirect_stdout(bo), \
                    patch.object(feed_release, "_atomic_write_bytes", wraps=feed_release._atomic_write_bytes) as m_write, \
                    patch.object(feed_release, "_atomic_symlink", wraps=feed_release._atomic_symlink) as m_link:
                self.assertEqual(feed_release.main([
                    "rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rt'] / 'releases' / sha_b}",
                    "--link", str(w["rt"] / "current"), f"--prev-sha={sha_b}",
                ]), 0)
            self.assertEqual(json.loads(bo.getvalue())["status"], "NOTHING_TO_ROLL_BACK")
            self.assertEqual(m_write.call_count, 0)
            self.assertEqual(m_link.call_count, 0)
            after_rb_b = lctl_log.read_text(encoding="utf-8") if lctl_log.exists() else ""
            self.assertNotIn("bootout", after_rb_b[len(before_rb_b):])
            self.assertNotIn("bootstrap", after_rb_b[len(before_rb_b):])
            be = io.StringIO()
            with contextlib.redirect_stderr(be):
                self.assertEqual(feed_release.main([
                    "rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}",
                    "--link", str(w["rt"] / "current"), "--prev-sha=" + "e" * 40,
                ]), 1)
            self.assertIn("JOURNAL_PREV_SHA_MISMATCH", be.getvalue())
            bo = io.StringIO()
            with contextlib.redirect_stdout(bo):
                self.assertEqual(feed_release.main([
                    "rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}",
                    "--link", str(w["rt"] / "current"), f"--prev-sha={sha_a}",
                ]), 0)
            self.assertEqual(json.loads(bo.getvalue())["status"], "ROLLED_BACK")
            self.assertEqual(w["plist_path"].read_bytes(), bytes_a)
            self.assertEqual(Path(os.path.realpath(w["rt"] / "current")).name, sha_a)

    def test_m11_failed_rollback_probe_must_not_short_circuit_on_retry(self) -> None:
        import io, contextlib
        with tempfile.TemporaryDirectory() as tmp:
            w = _setup_world(Path(tmp))
            sha_a = w["sha1"]
            bytes_a = w["plist_path"].read_bytes()
            work = w["base"] / "work"
            work.mkdir()
            (work / "deploy/cd").mkdir(parents=True)
            (work / "deploy/cd/feed_release.py").write_bytes(FEED_RELEASE_PY.read_bytes())
            _git(work, "init", "-q")
            _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "B")
            sha_b = _git(work, "rev-parse", "HEAD")
            mirror = w["base"] / "m.git"
            _git(w["base"], "clone", "--quiet", "--bare", str(work), str(mirror))
            inst = _write_fake_installer(w["bin_dir"], w)
            w["cfg"].update(installer_mode="command", installer_cmd=[sys.executable, str(inst)], mirror_dir=str(mirror))
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(w["cfg"]), encoding="utf-8")
            self.assertEqual(feed_release.main([
                "prepare", "--source-dir", str(work), "--runtime-root", str(w["rt"]),
                "--release-dir", str(w["rt"] / "releases" / sha_b), "--sha", sha_b, f"--prev-sha={sha_a}",
            ]), 0)
            self.assertEqual(feed_release.main([
                "activate", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha_b),
                "--link", str(w["rt"] / "current"), "--sha", sha_b, f"--prev-sha={sha_a}",
            ]), 0)
            rb_args = [
                "rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}",
                "--link", str(w["rt"] / "current"), f"--prev-sha={sha_a}",
            ]
            lctl_log = w["lctl_state"] / "launchctl.log"
            # 1st & 2nd attempts with broken --probe-launch on A must both fail and never mark ROLLED_BACK.
            # Attempt 2 (live already A) must NOT call bootout/bootstrap, _atomic_write_bytes, or _atomic_symlink.
            (w["flags"] / f"launch_fail_{sha_a}").write_text("1", encoding="utf-8")
            for attempt in (1, 2):
                before = lctl_log.read_text(encoding="utf-8")
                be = io.StringIO()
                with contextlib.redirect_stderr(be), \
                        patch.object(feed_release, "_atomic_write_bytes", wraps=feed_release._atomic_write_bytes) as m_write, \
                        patch.object(feed_release, "_atomic_symlink", wraps=feed_release._atomic_symlink) as m_link:
                    self.assertEqual(feed_release.main(rb_args), 1, f"attempt {attempt}")
                self.assertIn("ROLLBACK_PROBE_FAILED", be.getvalue())
                _, j = feed_release._read_latest_journal(w["rt"])
                self.assertNotEqual(j["state"], "ROLLED_BACK", f"attempt {attempt}")
                if attempt == 2:
                    delta = lctl_log.read_text(encoding="utf-8")[len(before):]
                    self.assertNotIn("bootout", delta)
                    self.assertNotIn("bootstrap", delta)
                    self.assertEqual(m_write.call_count, 0)
                    self.assertEqual(m_link.call_count, 0)
            # 3rd attempt after probe is fixed marks ROLLED_BACK without bootout/bootstrap/symlink/plist write.
            (w["flags"] / f"launch_fail_{sha_a}").unlink()
            before = lctl_log.read_text(encoding="utf-8")
            bo = io.StringIO()
            with contextlib.redirect_stdout(bo), \
                    patch.object(feed_release, "_atomic_write_bytes", wraps=feed_release._atomic_write_bytes) as m_write, \
                    patch.object(feed_release, "_atomic_symlink", wraps=feed_release._atomic_symlink) as m_link:
                self.assertEqual(feed_release.main(rb_args), 0)
            self.assertEqual(json.loads(bo.getvalue())["status"], "ROLLED_BACK")
            delta = lctl_log.read_text(encoding="utf-8")[len(before):]
            self.assertNotIn("bootout", delta)
            self.assertNotIn("bootstrap", delta)
            self.assertEqual(m_link.call_count, 0)
            self.assertTrue(all(Path(c.args[0]).name == "journal.json" for c in m_write.call_args_list))
            _, j = feed_release._read_latest_journal(w["rt"])
            self.assertEqual(j["state"], "ROLLED_BACK")
            self.assertEqual(w["plist_path"].read_bytes(), bytes_a)
            self.assertEqual(Path(os.path.realpath(w["rt"] / "current")).name, sha_a)
            # 4th attempt returns NOTHING_TO_ROLL_BACK without touching any file or calling bootout/bootstrap.
            before = lctl_log.read_text(encoding="utf-8")
            bo = io.StringIO()
            with contextlib.redirect_stdout(bo), \
                    patch.object(feed_release, "_atomic_write_bytes", wraps=feed_release._atomic_write_bytes) as m_write, \
                    patch.object(feed_release, "_atomic_symlink", wraps=feed_release._atomic_symlink) as m_link:
                self.assertEqual(feed_release.main(rb_args), 0)
            self.assertEqual(json.loads(bo.getvalue())["status"], "NOTHING_TO_ROLL_BACK")
            delta = lctl_log.read_text(encoding="utf-8")[len(before):]
            self.assertNotIn("bootout", delta)
            self.assertNotIn("bootstrap", delta)
            self.assertEqual(m_write.call_count, 0)
            self.assertEqual(m_link.call_count, 0)

    def test_m12_pre_bootout_interrupt_after_latest_does_not_bootout(self) -> None:
        import io, contextlib
        with tempfile.TemporaryDirectory() as tmp:
            w = _setup_world(Path(tmp))
            sha_a = w["sha1"]
            work = w["base"] / "work"
            work.mkdir()
            (work / "deploy/cd").mkdir(parents=True)
            (work / "deploy/cd/feed_release.py").write_bytes(FEED_RELEASE_PY.read_bytes())
            _git(work, "init", "-q")
            _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "B")
            sha_b = _git(work, "rev-parse", "HEAD")
            (work / "deploy/cd/note.txt").write_text("C\n", encoding="utf-8")
            _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "C")
            sha_c = _git(work, "rev-parse", "HEAD")
            mirror = w["base"] / "m.git"
            _git(w["base"], "clone", "--quiet", "--bare", str(work), str(mirror))
            inst = _write_fake_installer(w["bin_dir"], w)
            w["cfg"].update(installer_mode="command", installer_cmd=[sys.executable, str(inst)], mirror_dir=str(mirror))
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(w["cfg"]), encoding="utf-8")
            for cmd in (
                ["prepare", "--source-dir", str(work), "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha_b), "--sha", sha_b, f"--prev-sha={sha_a}"],
                ["activate", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha_b), "--link", str(w["rt"] / "current"), "--sha", sha_b, f"--prev-sha={sha_a}"],
            ):
                self.assertEqual(feed_release.main(cmd), 0)
            bytes_b = w["plist_path"].read_bytes()
            lctl_log = w["lctl_state"] / "launchctl.log"

            def assert_reprobe_rolled_back(tx_dir: Path) -> None:
                probe_log = w["flags"] / "probe_launch.log"
                probe_before = probe_log.read_text(encoding="utf-8").splitlines() if probe_log.exists() else []
                before = lctl_log.read_text(encoding="utf-8")
                bo = io.StringIO()
                with contextlib.redirect_stdout(bo), \
                        patch.object(feed_release, "_run_probe", wraps=feed_release._run_probe) as m_probe, \
                        patch.object(feed_release, "_atomic_write_bytes", wraps=feed_release._atomic_write_bytes) as m_write, \
                        patch.object(feed_release, "_atomic_symlink", wraps=feed_release._atomic_symlink) as m_link:
                    self.assertEqual(feed_release.main([
                        "rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rt'] / 'releases' / sha_b}",
                        "--link", str(w["rt"] / "current"), f"--prev-sha={sha_b}",
                    ]), 0)
                self.assertEqual(json.loads(bo.getvalue())["status"], "ROLLED_BACK")
                self.assertEqual(m_probe.call_count, 1)
                self.assertEqual(m_probe.call_args.args[1], "--probe-launch")
                self.assertEqual(probe_log.read_text(encoding="utf-8").splitlines()[len(probe_before):], [sha_b])
                delta = lctl_log.read_text(encoding="utf-8")[len(before):]
                self.assertNotIn("bootout", delta)
                self.assertNotIn("bootstrap", delta)
                self.assertEqual(m_link.call_count, 0)
                self.assertEqual([Path(c.args[0]) for c in m_write.call_args_list], [tx_dir / "journal.json"])
                j_after = json.loads((tx_dir / "journal.json").read_text(encoding="utf-8"))
                self.assertEqual(j_after["state"], "ROLLED_BACK")
                self.assertIn("rolled_back_at_utc", j_after)

            # Subcase 1: fsync fails right after latest.json os.replace (before bootout).
            self.assertEqual(feed_release.main([
                "prepare", "--source-dir", str(work), "--runtime-root", str(w["rt"]),
                "--release-dir", str(w["rt"] / "releases" / sha_c), "--sha", sha_c, f"--prev-sha={sha_b}",
            ]), 0)
            orig_fsync = feed_release._fsync_dir
            journal_dir = w["rt"] / ".cd-journal"

            def _fail_latest_fsync(p: Path) -> None:
                if p == journal_dir:
                    raise OSError("fsync failed")
                return orig_fsync(p)

            with patch.object(feed_release, "_fsync_dir", side_effect=_fail_latest_fsync):
                self.assertEqual(feed_release.main([
                    "activate", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha_c),
                    "--link", str(w["rt"] / "current"), "--sha", sha_c, f"--prev-sha={sha_b}",
                ]), 1)
            tx_dir1, j1 = feed_release._read_latest_journal(w["rt"])
            self.assertEqual((j1["prev_sha"], j1["target_sha"], j1["state"], j1["mutated"]), (sha_b, sha_c, "BOOTOUT_STARTED", True))
            self.assertEqual(w["plist_path"].read_bytes(), bytes_b)
            assert_reprobe_rolled_back(tx_dir1)

            # Subcase 2: pause right before calling bootout, then SIGKILL only the activate process.
            feed_release._cleanup_dir(w["rt"] / "releases" / sha_c)
            self.assertEqual(feed_release.main([
                "prepare", "--source-dir", str(work), "--runtime-root", str(w["rt"]),
                "--release-dir", str(w["rt"] / "releases" / sha_c), "--sha", sha_c, f"--prev-sha={sha_b}",
            ]), 0)
            ready = w["lctl_state"] / "before_bootout_ready"
            act_argv = ["activate", "--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha_c),
                        "--link", str(w["rt"] / "current"), "--sha", sha_c, f"--prev-sha={sha_b}"]
            act_code = (
                "import importlib.util, time\n"
                "from pathlib import Path\n"
                f"sp = importlib.util.spec_from_file_location('fr', {str(FEED_RELEASE_PY)!r})\n"
                "m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m)\n"
                "orig = m._launchctl\n"
                "def pause_bootout(cfg, *args, **kw):\n"
                f"    if args and args[0] == 'bootout': Path({str(ready)!r}).write_text('1'); time.sleep(30)\n"
                "    return orig(cfg, *args, **kw)\n"
                "m._launchctl = pause_bootout\n"
                f"raise SystemExit(m.main({act_argv!r}))\n"
            )
            before_act = lctl_log.read_text(encoding="utf-8")
            proc = subprocess.Popen([sys.executable, "-I", "-B", "-c", act_code],
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            deadline = time.monotonic() + 10.0
            while time.monotonic() < deadline and not ready.exists():
                time.sleep(0.05)
            self.assertTrue(ready.exists(), "did not reach pre-bootout pause")
            os.kill(proc.pid, signal.SIGKILL)
            proc.wait(timeout=5)
            self.assertEqual(proc.returncode, -signal.SIGKILL)
            self.assertNotIn("bootout", lctl_log.read_text(encoding="utf-8")[len(before_act):])
            self.assertTrue((w["lctl_state"] / "loaded").exists())
            tx_dir2, j2 = feed_release._read_latest_journal(w["rt"])
            self.assertEqual((j2["prev_sha"], j2["target_sha"], j2["state"], j2["mutated"]), (sha_b, sha_c, "BOOTOUT_STARTED", True))
            assert_reprobe_rolled_back(tx_dir2)

    def test_rollback_reprobe_timeout_and_oserror_return_probe_failed(self) -> None:
        import io, contextlib
        with tempfile.TemporaryDirectory() as tmp:
            w = _setup_world(Path(tmp))
            tx_dir = w["rt"] / ".cd-journal" / "tx-test-9999"
            tx_dir.mkdir(parents=True)
            j_path = tx_dir / "journal.json"
            j_path.write_text(json.dumps({
                "schema": "jcv.feed-cd-journal/v1", "tx_id": "tx-test-9999",
                "state": "BOOTOUT_STARTED", "mutated": True, "prev_sha": w["sha1"],
            }), encoding="utf-8")
            (w["rt"] / ".cd-journal" / "latest.json").write_text(json.dumps({"tx_id": "tx-test-9999"}), encoding="utf-8")
            orig_run = feed_release.subprocess.run
            for label, exc in (
                ("timeout", subprocess.TimeoutExpired(["probe", FAKE_SECRET], 300)),
                ("oserror", OSError(f"exec failed {FAKE_SECRET}")),
            ):
                with self.subTest(label):
                    def fake_run(cmd, *a, _exc=exc, **kw):
                        if "--probe-launch" in cmd:
                            raise _exc
                        return orig_run(cmd, *a, **kw)
                    be = io.StringIO()
                    with patch.object(feed_release.subprocess, "run", side_effect=fake_run), contextlib.redirect_stderr(be):
                        rc = feed_release.main([
                            "rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}",
                            "--link", str(w["rt"] / "current"), f"--prev-sha={w['sha1']}",
                        ])
                    self.assertEqual(rc, 1)
                    self.assertEqual(json.loads(be.getvalue())["code"], "ROLLBACK_PROBE_FAILED")
                    self.assertNotIn(FAKE_SECRET, be.getvalue())
                    self.assertEqual(json.loads(j_path.read_text(encoding="utf-8"))["state"], "BOOTOUT_STARTED")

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
                "--replay-script", str(fake), "--replay-work-dir", str(base / "replay-work"), "--receipts-dir", str(receipts),
                "--state-dir", str(state_dir),
            ]
            mode_file.write_text(json.dumps({"diffs": []}), encoding="utf-8")
            with patch.dict(os.environ, {"PODCAST_PYTHON_BIN": sys.executable}):
                self.assertEqual(rg.main(common), 0)
                (receipts / "drive-feed" / f"{sha_b}.json").unlink()
                mode_file.write_text(json.dumps({"diffs": [{"episode": "EP82", "file": "out.json", "old_sha256": "1" * 64, "new_sha256": "2" * 64, "reason": None}]}), encoding="utf-8")
                self.assertEqual(rg.main(common), 76)

    def test_real_cd_puller_engine_drill(self) -> None:
        if not (ENGINE_DIR / "cd_puller.py").is_file():
            print("真引擎演練沒跑，由 t11 在 mac-mini 跑")
            self.skipTest("真引擎演練沒跑，由 t11 在 mac-mini 跑")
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
                "--replay-script", str(fake_replay), "--replay-work-dir", str(receipts.parent / "replay-work"), "--receipts-dir", str(receipts),
            ])
            (work / "deploy/cd").mkdir(parents=True)
            (work / "deploy/cd.json").write_text(json.dumps(contract, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            (work / "deploy/cd/feed_release.py").write_bytes(FEED_RELEASE_PY.read_bytes())
            (work / "deploy/cd/replay_gate.py").write_bytes(REPLAY_GATE_PY.read_bytes())
            (work / "podcast/tools/lib").mkdir(parents=True, exist_ok=True)
            (work / "podcast/tools/lib/pinned_python.py").write_bytes((REPO_ROOT / "podcast/tools/lib/pinned_python.py").read_bytes())
            (work / "podcast/tools/lib/pinned-python.json").write_text(json.dumps({
                "schema": "jcv-podcast-pinned-python/v1", "pinned_python": sys.executable, "env_override": "PODCAST_PYTHON_BIN",
            }) + "\n", encoding="utf-8")
            (work / "podcast/tools/drive-cycle.py").write_text("# v1 9999\n", encoding="utf-8")
            _git(work, "add", ".")
            _git(work, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "base")
            sha1 = _git(work, "rev-parse", "HEAD")
            _git(work, "push", "-q", "origin", "base/jp73-drive-feed")

            # Align w["rel1"] / live plist to exact sha1 in manual-install layout (no CD files, M8).
            shutil.rmtree(w["rel1"])
            (w["rt"] / "current").unlink()
            rel1, sums1, pins1 = _make_release_dir(w["rt"], w["clone"], sha1, b"# v1 9999\n",
                                                   include_self=False, include_manifest=False)
            self.assertFalse((rel1 / "deploy/cd/feed_release.py").exists())
            self.assertFalse((rel1 / ".jcv-release-manifest.json").exists())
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

                # 1. Deploy succeeds (DEPLOYED) & all 14 prior releases survive & rescue entry installed
                r_ok = cd_puller.run_once(reg, now_utc=thu_ok, budget_sec=1200)
                self.assertEqual(r_ok["repos"][0]["status"], "DEPLOYED", r_ok)
                self.assertEqual(Path(os.path.realpath(w["rt"] / "current")).name, sha_b)
                self.assertEqual((w["rt"] / ".cd-state/feed_release.py").stat().st_mode & 0o777, 0o500)
                for s in old_shas:
                    self.assertTrue((w["rt"] / "releases" / s).is_dir(), s)
                self.assertTrue(rel1.is_dir())

                # M2: job starts running AFTER preflight & prepare, BEFORE activate -> activate exits 75,
                # busy_prev_healthcheck passes on sha_b while running -> WAIT_BUSY (not rolled back / not failed).
                sha_race = push_change("9999-busy-before-activate")
                inst_race = _write_fake_installer(w["bin_dir"], w, touch_running_file=w["lctl_state"] / "running")
                w["cfg"]["installer_cmd"] = [sys.executable, str(inst_race)]
                (w["rt"] / ".cd-host-config.json").write_text(json.dumps(w["cfg"]), encoding="utf-8")
                r_race = cd_puller.run_once(reg, now_utc=thu_ok, budget_sec=1200)
                self.assertEqual(r_race["repos"][0]["status"], "WAIT_BUSY", r_race)
                self.assertEqual(Path(os.path.realpath(w["rt"] / "current")).name, sha_b)
                self.assertFalse((w["rt"] / "releases" / sha_race).exists())
                st_after = json.loads((cd_root / "state.json").read_text(encoding="utf-8"))
                self.assertEqual(st_after["components"]["podcast-drive-feed"]["consecutive_failures"], 0)
                self.assertNotIn(sha_race, st_after["repos"]["qw2811569/jcv-podcast"]["blocked_shas"])
                (w["lctl_state"] / "running").unlink()
                inst_ok_race = _write_fake_installer(w["bin_dir"], w)
                w["cfg"]["installer_cmd"] = [sys.executable, str(inst_ok_race)]
                (w["rt"] / ".cd-host-config.json").write_text(json.dumps(w["cfg"]), encoding="utf-8")
                r_race_ok = cd_puller.run_once(reg, now_utc=thu_ok, budget_sec=1200)
                self.assertEqual(r_race_ok["repos"][0]["status"], "DEPLOYED", r_race_ok)
                self.assertEqual(Path(os.path.realpath(w["rt"] / "current")).name, sha_race)
                sha_b = sha_race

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

                # 6. Post-bootout crash inside fake launchctl -> engine rolls back & pauses on 2nd consecutive failure
                sha_kill = push_change("9999-kill-after-bootout")
                inst_ok = _write_fake_installer(w["bin_dir"], w)
                w["cfg"]["installer_cmd"] = [sys.executable, str(inst_ok)]
                (w["rt"] / ".cd-host-config.json").write_text(json.dumps(w["cfg"]), encoding="utf-8")
                (w["lctl_state"] / "bootstrap_fail_once").write_text("1")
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


    def test_pinned_python_missing_is_reported_to_engine(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            w = _setup_world(Path(tmp))
            # 1) Missing pinned Python in prod cli path stops, preserves live plist, never notifies directly.
            old_bytes = w["plist_path"].read_bytes()
            src_dir = w["base"] / "src-alert"
            (src_dir / "podcast/tools/lib").mkdir(parents=True)
            shutil.copy2(REPO_ROOT / "podcast/tools/lib/pinned_python.py", src_dir / "podcast/tools/lib/pinned_python.py")
            (src_dir / "podcast/tools/lib/pinned-python.json").write_text(
                json.dumps({"schema": "jcv-podcast-pinned-python/v1", "pinned_python": str(w["base"] / "absent-py314"), "env_override": "PODCAST_PYTHON_BIN"}),
                encoding="utf-8",
            )
            alert_log = w["base"] / "alerts.log"
            fake_node = w["bin_dir"] / "fake-node.sh"
            fake_node.write_text(f'#!/bin/sh\nprintf "%s\\n" "$*" >> "{alert_log}"\nexit 0\n', encoding="utf-8")
            fake_node.chmod(0o755)
            alert_script = w["rt"] / "podcast/tools/send-ops-alert.mjs"
            alert_script.parent.mkdir(parents=True, exist_ok=True)
            alert_script.write_text("// stub\n", encoding="utf-8")
            cfg_with_node = dict(w["cfg"], node_binary=str(fake_node))
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(cfg_with_node), encoding="utf-8")
            base_env = {k: v for k, v in os.environ.items() if k not in ("PODCAST_PYTHON_BIN", "PODCAST_DISABLE_TELEGRAM_ALERT", "PODCAST_NODE_BIN")}
            for disabled in (False, True):
                alert_log.unlink(missing_ok=True)
                env = dict(base_env)
                if disabled:
                    env["PODCAST_DISABLE_TELEGRAM_ALERT"] = "1"
                with patch.dict(os.environ, env, clear=True):
                    with self.assertRaises(feed_release.FeedReleaseError) as ctx:
                        feed_release._resolve_prod_python(src_dir)
                self.assertEqual(ctx.exception.code, "PINNED_PYTHON_MISSING")
                self.assertEqual(w["plist_path"].read_bytes(), old_bytes)
                calls = alert_log.read_text(encoding="utf-8").splitlines() if alert_log.exists() else []
                self.assertEqual(len(calls), 0, calls)

    def test_pinned_python_tls_exit_codes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            w = _setup_world(Path(tmp))
            # _run_tls_check delegates to shared check_pinned_python_tls:
            # missing helper -> exit 1; timeout (rc 1) -> exit 75; cert/cafile (rc 2) -> exit 1; ok (rc 0) -> pass.
            tls_src = w["base"] / "src-tls"
            tls_lib = tls_src / "podcast/tools/lib"
            tls_script = tls_src / "podcast/tools/check-pinned-python-tls.py"
            with patch.object(feed_release, "__file__", str(tls_src / "deploy/cd/feed_release.py")):
                with self.assertRaises(feed_release.FeedReleaseError) as ctx_miss:
                    feed_release._run_tls_check(tls_src)
                self.assertEqual(ctx_miss.exception.code, "PINNED_PYTHON_TLS_CHECK_MISSING")
                self.assertEqual(ctx_miss.exception.exit_code, 1)
                tls_lib.mkdir(parents=True, exist_ok=True)
                shutil.copy2(REPO_ROOT / "podcast/tools/lib/pinned_python.py", tls_lib / "pinned_python.py")
                (tls_lib / "pinned-python.json").write_text(
                    json.dumps({
                        "schema": "jcv-podcast-pinned-python/v1",
                        "pinned_python": sys.executable,
                        "env_override": "PODCAST_PYTHON_BIN",
                    }) + "\n",
                    encoding="utf-8",
                )
                tls_env = {k: v for k, v in os.environ.items() if k != "PODCAST_PYTHON_BIN"}
                with patch.dict(os.environ, tls_env, clear=True):
                    for mode, body, exp_rc, exp_text in (
                        ("timeout", "print('www.twse.com.tw｜不通｜TimeoutError: timed out'); sys.exit(1)\n", feed_release.EXIT_BUSY, "www.twse.com.tw"),
                        ("cert", "print('www.twse.com.tw｜不通｜SSLCertVerificationError: bad cert'); sys.exit(2)\n", 1, "www.twse.com.tw"),
                        ("cafile", "print('TLS_ENV｜不通｜cafile 不在工具資料夾底下'); sys.exit(2)\n", 1, "cafile"),
                    ):
                        with self.subTest(tls_mode=mode):
                            tls_script.write_text("import sys\n" + body, encoding="utf-8")
                            with self.assertRaises(feed_release.FeedReleaseError) as ctx_fail:
                                feed_release._run_tls_check(tls_src)
                            self.assertEqual(ctx_fail.exception.code, "PINNED_PYTHON_TLS_FAILED")
                            self.assertEqual(ctx_fail.exception.exit_code, exp_rc)
                            self.assertIn(exp_text, ctx_fail.exception.detail)
                    tls_script.write_text("import sys; sys.exit(0)\n", encoding="utf-8")
                    feed_release._run_tls_check(tls_src)

    def _prepare_fixture(self, tmp: str) -> tuple[dict, list[str], list[str]]:
        w = _setup_world(Path(tmp))
        source = w["base"] / "source"
        (source / "deploy/cd").mkdir(parents=True)
        shutil.copy2(FEED_RELEASE_PY, source / "deploy/cd/feed_release.py")
        _git(source, "init", "-q")
        _git(source, "add", ".")
        _git(source, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "9999")
        sha = _git(source, "rev-parse", "HEAD")
        mirror = w["base"] / "mirror.git"
        _git(w["base"], "clone", "--quiet", "--bare", str(source), str(mirror))
        w["cfg"]["mirror_dir"] = str(mirror)
        common = ["--runtime-root", str(w["rt"]), "--release-dir", str(w["rt"] / "releases" / sha),
                  "--sha", sha, f"--prev-sha={w['sha1']}"]
        return w, ["prepare", "--source-dir", str(source), *common], ["activate", "--link", str(w["rt"] / "current"), *common]

    def test_pinned_python_prepare_tls_failure_never_installs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            w, prepare, _ = self._prepare_fixture(tmp)
            cfg = dict(w["cfg"], installer_mode="cli")
            (w["rt"] / ".cd-host-config.json").write_text(json.dumps(cfg))
            source = Path(prepare[prepare.index("--source-dir") + 1])
            lib = source / "podcast/tools/lib"
            lib.mkdir(parents=True)
            shutil.copy2(REPO_ROOT / "podcast/tools/lib/pinned_python.py", lib)
            (lib.parent / "check-pinned-python-tls.py").write_text(
                "import sys\nsys.exit(1 if 'drive-feed' in sys.argv[1:] else 2)\n")
            old = w["plist_path"].read_bytes()
            with patch.object(feed_release, "_build_prod_installer_cmd", side_effect=AssertionError("installer reached")) as installer:
                self.assertEqual(feed_release.main(prepare), 75)
                installer.assert_not_called()
            self.assertEqual(w["plist_path"].read_bytes(), old)

    def test_pinned_python_only_forward_migration_then_restore(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            w, prepare, activate = self._prepare_fixture(tmp)
            old = "/opt/homebrew/bin/python3"
            pinned = json.loads((REPO_ROOT / "podcast/tools/lib/pinned-python.json").read_text())["pinned_python"]
            other = str(w["bin_dir"] / "other")
            live = plistlib.loads(w["plist_path"].read_bytes())
            for before, after, expected in ((pinned, old, 76), (old, other, 76), (other, pinned, 76), (old, pinned, 0)):
                with self.subTest(before=before, after=after):
                    live["ProgramArguments"][0] = before
                    backup = plistlib.dumps(live)
                    w["plist_path"].write_bytes(backup)
                    inst = _write_fake_installer(w["bin_dir"], w, python_path=after)
                    cfg = dict(w["cfg"], installer_cmd=[sys.executable, str(inst)])
                    (w["rt"] / ".cd-host-config.json").write_text(json.dumps(cfg))
                    self.assertEqual(feed_release.main(prepare), expected)
                    self.assertEqual(w["plist_path"].read_bytes(), backup)
            self.assertEqual(feed_release.main(activate), 0)
            self.assertEqual(plistlib.loads(w["plist_path"].read_bytes())["ProgramArguments"][0], pinned)
            target = Path(activate[activate.index("--release-dir") + 1])
            self.assertEqual((w["rt"] / "current").resolve(), target)
            # Exercise the real backup and rollback. Redirect only the old launch probe to a local shim.
            probe = feed_release._run_probe
            old_shim = _make_fake_python(w["bin_dir"], "3.14.5")

            def probe_backup(doc, mode):
                self.assertEqual(doc["ProgramArguments"][0], old)
                return probe(dict(doc, ProgramArguments=[str(old_shim), *doc["ProgramArguments"][1:]]), mode)

            with patch.object(feed_release, "_run_probe", side_effect=probe_backup) as checked, \
                    patch.object(feed_release, "_run_tls_check", side_effect=AssertionError("rollback must not call TLS")), \
                    patch.dict(os.environ, {"PODCAST_PYTHON_BIN": other}):
                self.assertEqual(feed_release.main([
                    "rollback", "--runtime-root", str(w["rt"]), f"--prev-release-dir={w['rel1']}",
                    "--link", str(w["rt"] / "current"), f"--prev-sha={w['sha1']}",
                ]), 0)
                checked.assert_called_once()
            self.assertEqual(w["plist_path"].read_bytes(), backup)
            self.assertEqual((w["rt"] / "current").resolve(), w["rel1"])


if __name__ == "__main__":
    unittest.main()
