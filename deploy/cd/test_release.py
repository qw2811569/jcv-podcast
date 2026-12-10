#!/usr/bin/env python3
"""Offline tests for jcv-podcast mac-mini CD contract, Option 1 journaled projection,
real SIGKILL step recovery, rejection+rollback safety, fail-closed launchd/lock guards,
CRLF pin preservation, healthcheck timeouts, and blackout windows.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import stat
import subprocess
import sys
import tempfile
import unittest

REPO_ROOT = Path(__file__).resolve().parents[2]
RELEASE_PY = REPO_ROOT / "deploy" / "cd" / "release.py"
CD_JSON = REPO_ROOT / "deploy" / "cd.json"
JCV_OPS_PULLER = Path("/Volumes/JCV-Projects/app/jcv-ops/macmini/cd-puller/cd_puller.py")

spec = importlib.util.spec_from_file_location("cd_release", RELEASE_PY)
cd_release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cd_release)

# ---------------------------------------------------------------------------
# Pinned verbatim copy of `evaluate_blackout` & helpers for offline CI where
# `jcv-ops` is not checked out.
# Source repo   : qw2811569/jcv-ops
# Source file   : macmini/cd-puller/cd_puller.py (+ validate_contract.py WEEKDAY_NAMES)
# Source commit : cbc7aa99ff4b93461d91936ee8222270ec8be3ff
# File SHA-256  : 0c694743633b46e7c9ecb4c59db748dd486bc1aef81a11aa7a9aecc513267a51
# Locally on mac-mini when JCV_OPS_PULLER exists, tests run BOTH live and vendored.
# ---------------------------------------------------------------------------
TAIPEI_TZ = timezone(timedelta(hours=8))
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


def _vendored_evaluate_blackout(now_utc: datetime, windows: list[dict], budget_sec: int) -> dict:
    """Check whether `now_utc` falls inside any window or within `budget_sec` before one."""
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
        return {"allowed": False, "in_blackout": False, "seconds_until_blackout": int(min_until), "window_reason": f"即將進入禁止窗（{upcoming_reason}，剩餘 {int(min_until)}s <= budget {budget_sec}s）"}
    return {"allowed": True, "in_blackout": False, "seconds_until_blackout": int(min_until) if min_until is not None else None, "window_reason": None}


FIXTURE_TICK_OK_TEMPLATE = """#!/usr/bin/env python3
import argparse, hashlib, json, os, socket, sys
from pathlib import Path
p = argparse.ArgumentParser()
p.add_argument("--runtime-contract", required=True)
p.add_argument("--verify-only", action="store_true")
args = p.parse_args()
if not args.verify_only:
    sys.exit(2)
contract = json.loads(Path(args.runtime_contract).read_text(encoding="utf-8"))
host = socket.gethostname().split(".")[0]
if contract.get("host") != host or contract.get("identity") != {{"host": host}}:
    sys.stderr.write("RUNTIME_FORMAL_HOST_REQUIRED\\n")
    sys.exit(1)
rt = Path(contract["podcast_dir"]).parent
m_sha = hashlib.sha256((rt / "deploy/vm-runtime-manifest.json").read_bytes()).hexdigest()
c_sha = hashlib.sha256((rt / ".podcast-local.json").read_bytes()).hexdigest()
if os.environ.get("PODCAST_VM_MANIFEST_SHA256") != m_sha or os.environ.get("PODCAST_VM_CONFIG_SHA256") != c_sha:
    sys.stderr.write("VM_RUNTIME_PIN_MISMATCH\\n")
    sys.exit(1)
print(json.dumps({{"status": "VERIFIED_ONLY", "host": host}}))
"""

FIXTURE_TICK_FAIL_PY = """#!/usr/bin/env python3
import sys
sys.stderr.write("RUNTIME_FORMAL_HOST_REQUIRED: simulated non-mac-mini host\\n")
sys.exit(1)
"""


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _build_source_tree(
    dest: Path,
    *,
    bump_comment: str | None = None,
    include_old_helper: bool = False,
    add_new_helper: bool = False,
    fail_tick: bool = False,
    compact_manifest: bool = False,
    localize_runtime_root: Path | None = None,
) -> None:
    manifest = json.loads((REPO_ROOT / "deploy" / "vm-runtime-manifest.json").read_text(encoding="utf-8"))
    for row in manifest["files"]:
        rel = row["path"]
        src, dst = REPO_ROOT / rel, dest / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(str(src), str(dst))
        os.chmod(str(dst), 0o755 if (os.stat(str(src)).st_mode & 0o111) else 0o644)
    for rel in ("deploy/cd/release.py", "deploy/runtime-external-inputs.json", "deploy/vm-runtime-manifest.json"):
        src, dst = REPO_ROOT / rel, dest / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(str(src), str(dst))
        os.chmod(str(dst), 0o755 if rel.endswith(".py") else 0o644)

    tick_path = dest / "podcast" / "tools" / "run-drive-receive-tick.py"
    tick_path.write_text(FIXTURE_TICK_FAIL_PY if fail_tick else FIXTURE_TICK_OK_TEMPLATE.format(), encoding="utf-8")
    os.chmod(str(tick_path), 0o755)

    if bump_comment:
        trig = dest / "podcast" / "tools" / "post-close-trigger.sh"
        trig.write_text(trig.read_text(encoding="utf-8") + f"\n# {bump_comment}\n", encoding="utf-8")
        os.chmod(str(trig), 0o755)

    if include_old_helper:
        old_rel = "podcast/tools/cd4-old-helper.sh"
        old_p = dest / old_rel
        old_p.write_text("#!/bin/bash\necho v1\n", encoding="utf-8")
        os.chmod(str(old_p), 0o755)
        manifest["files"].append({"path": old_rel, "sha256": _sha256_bytes(old_p.read_bytes())})

    if add_new_helper:
        new_rel = "podcast/tools/cd4-added-helper.mjs"
        new_p = dest / new_rel
        new_p.write_text("export const CD4_ADDED = true\n", encoding="utf-8")
        os.chmod(str(new_p), 0o644)
        manifest["files"].append({"path": new_rel, "sha256": _sha256_bytes(new_p.read_bytes())})

    if localize_runtime_root is not None:
        # Simulate localized drive-candidate-runtime.production.json on repo (post JP-34) for verbatim prepare test
        host = socket.gethostname().split(".")[0]
        c_path = dest / "deploy" / "drive-candidate-runtime.production.json"
        c_doc = json.loads(c_path.read_text(encoding="utf-8"))
        c_doc["host"] = host
        c_doc["identity"] = {"host": host}
        c_doc["podcast_dir"] = str((localize_runtime_root / "podcast").resolve())
        c_path.write_text(json.dumps(c_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    for row in manifest["files"]:
        row["sha256"] = _sha256_bytes((dest / row["path"]).read_bytes())
    raw_json = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) if compact_manifest else json.dumps(manifest, ensure_ascii=False, indent=2)
    (dest / "deploy" / "vm-runtime-manifest.json").write_text(raw_json + "\n", encoding="utf-8")
    os.chmod(str(dest / "deploy" / "vm-runtime-manifest.json"), 0o644)


def _setup_runtime_root(runtime_root: Path, pin_file: Path, marker_file: Path, *, use_override: bool = True) -> tuple[str, dict[str, bytes]]:
    runtime_root.mkdir(parents=True, exist_ok=True)
    host = socket.gethostname().split(".")[0]
    local_cfg = {
        "mode": "production-vm",
        "writerHost": host,
        "workspaceRoot": str(runtime_root / ".tmp" / "workspace"),
        "envFile": str(runtime_root / "unused.env"),
        "enabledLanes": list(cd_release.SUPPORTED_LANES),
        "recordingNotionWriter": "claude-app",
    }
    (runtime_root / ".podcast-local.json").write_text(json.dumps(local_cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.chmod(str(runtime_root / ".podcast-local.json"), 0o600)

    rt_real = runtime_root.resolve()
    node_bin = os.path.realpath(shutil.which("node") or "/usr/local/bin/node")
    host_cfg: dict = {
        "pin_file": str(pin_file),
        "maintenance_marker_file": str(marker_file),
        "node_binary": node_bin,
        "python_binary": sys.executable,
        "skip_launchd_check": True,
    }
    if use_override:
        host_cfg["drive_candidate_runtime_override"] = {
            "host": host,
            "identity": {"host": host},
            "node_binary": node_bin,
            "candidate_root": str(rt_real / "podcast/data/drive-candidates"),
            "received_root": str(rt_real / "podcast/data/drive-received"),
            "state_root": str(rt_real / "podcast/data/drive-discovery"),
            "lock_path": str(rt_real / "podcast/data/drive-receive.lock"),
        }
    (runtime_root / ".cd-host-config.json").write_text(json.dumps(host_cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Use CRLF line endings + sentinel PODCAST_VM_CONFIG_SHA256 to prove pin updates touch ONLY PODCAST_VM_MANIFEST_SHA256 (m8)
    pin_file.write_bytes(
        (
            "OTHER_HOST_KEY=keep-me-untouched\r\n"
            f"PODCAST_VM_CONFIG_SHA256={'a' * 64}\r\n"
            f"PODCAST_VM_MANIFEST_SHA256={'0' * 64}\r\n"
        ).encode("utf-8")
    )
    os.chmod(str(pin_file), 0o600)

    preserved_files: dict[str, bytes] = {
        "podcast/episode-registry.json": b'{"schema_version":1,"active_episode":"ep79","episodes":{"ep79":{"episode":79}}}\n',
        "podcast/data/shared-research/latest.json": b'{"shared":"latest"}\n',
        "podcast/data/shared-research/publication-authorization.json": b'{"authorized":true}\n',
        "podcast/data/shared-research/publish-receipt.json": b'{"receipt":"r1"}\n',
        "podcast/data/cowork/tracking-universe.snapshot.json": b'{"snapshot":1}\n',
        "podcast/data/challenger-models/wistron-forward-model-20260917.json": b'{"model":"wistron"}\n',
        "podcast/data/vm-runtime/postclose/latest.json": b'{"status":"COMMAND_COMPLETED","episode":"ep79"}\n',
        "podcast/data/author-resume-authorities/ep79.json": b'{"authority":"ok"}\n',
        "podcast/data/lane-health/state.json": b'{"incidents":[]}\n',
        "podcast/data/postrecord-jobs/ep79/status.json": b'{"done":true}\n',
        "podcast/data/app-card-audit/ep79.settled.json": b'{"settled":true}\n',
        "podcast/data/raw/ep79-market.json": b'{"raw":true}\n',
        "podcast/ep79/draft.md": b"# ep79 draft\n",
    }
    for rel, content in preserved_files.items():
        fp = runtime_root / rel
        fp.parent.mkdir(parents=True, exist_ok=True)
        fp.write_bytes(content)
    return host, preserved_files


def _populate_live_root_from_source(source_dir: Path, runtime_root: Path, pin_file: Path, *, render_contract: bool = True) -> None:
    """Populate fake live root (outside release.py, since --sync-live was removed per m4)."""
    host_cfg = cd_release._load_host_config(runtime_root)
    m_raw = (source_dir / "deploy/vm-runtime-manifest.json").read_bytes()
    m_doc = json.loads(m_raw.decode("utf-8"))
    for row in m_doc["files"]:
        rel = row["path"]
        src, dst = source_dir / rel, runtime_root / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(str(src), str(dst))
        os.chmod(str(dst), stat.S_IMODE(src.stat().st_mode))
    ext_src = source_dir / "deploy/runtime-external-inputs.json"
    shutil.copyfile(str(ext_src), str(runtime_root / "deploy/runtime-external-inputs.json"))
    os.chmod(str(runtime_root / "deploy/runtime-external-inputs.json"), 0o644)

    if render_contract and host_cfg.get("drive_candidate_runtime_override"):
        rendered = cd_release._render_drive_contract((source_dir / "deploy/drive-candidate-runtime.production.json").read_bytes(), runtime_root, host_cfg)
        (runtime_root / "deploy/drive-candidate-runtime.production.json").write_bytes(rendered)
        for row in m_doc["files"]:
            row["sha256"] = _sha256_bytes((runtime_root / row["path"]).read_bytes())
        m_raw = (json.dumps(m_doc, ensure_ascii=False, indent=2) + "\n").encode("utf-8")

    (runtime_root / "deploy/vm-runtime-manifest.json").write_bytes(m_raw)
    os.chmod(str(runtime_root / "deploy/vm-runtime-manifest.json"), 0o644)
    pin_bytes, pin_mode, _ = cd_release._prepare_manifest_pin_update(pin_file, _sha256_bytes(m_raw))
    pin_file.write_bytes(pin_bytes)
    os.chmod(str(pin_file), pin_mode)


class PodcastCdTest(unittest.TestCase):
    def test_contract_and_blackout_using_vendored_and_real_puller(self) -> None:
        contract = json.loads(CD_JSON.read_text(encoding="utf-8"))
        self.assertEqual(contract["schema"], "jcv.cd-contract/v1")
        self.assertEqual(contract["repo"], "qw2811569/jcv-podcast")
        self.assertEqual(contract["release_branch"], "release/p3-drive-flow-v3")
        self.assertEqual(contract["required_checks"], ["fast", "app-python313"])
        for gate in ("deploy/cd.json", "deploy/vm-runtime-manifest.json", ".host-runtime/**", "deploy/cd/**", "podcast/tools/vendor/**", "package.json", "package-lock.json"):
            self.assertIn(gate, contract["manual_gate_paths"])

        comp = contract["components"][0]
        self.assertTrue(comp["maintenance_marker"])
        self.assertEqual(comp["budget_sec"], 180)
        self.assertLess(cd_release.DEFAULT_HEALTHCHECK_TIMEOUT_SEC, 60.0)
        self.assertIn("--prev-sha={prev_sha}", comp["activate"][0])

        # Verify release.py has no --sync-live, no --allow-existing-link, no test kill hook, and uses os.link (m3, m4, m8)
        release_src = RELEASE_PY.read_text(encoding="utf-8")
        self.assertNotIn("--sync-live", release_src)
        self.assertNotIn("--allow-existing-link", release_src)
        self.assertNotIn("PODCAST_CD_TEST_KILL_AFTER_STEP", release_src)
        self.assertIn("os.link(", release_src)
        self.assertLess(len(release_src.splitlines()), 1600)
        cd_release._validate_python_syntax(REPO_ROOT / "podcast/tools/run-drive-receive-tick.py", "repo run-drive-receive-tick.py")
        _, manifest_map = cd_release._load_vm_manifest(REPO_ROOT, check_hashes=False)
        cd_release._assert_manifest_boundary(manifest_map, cd_release._load_external_inputs(REPO_ROOT))
        self.assertFalse((REPO_ROOT / "deploy" / "cd" / "jcv-podcast-lane.sh").exists())

        real_eval = None
        if JCV_OPS_PULLER.is_file():
            puller_spec = importlib.util.spec_from_file_location("cd_puller_mod", JCV_OPS_PULLER)
            puller_mod = importlib.util.module_from_spec(puller_spec)
            puller_spec.loader.exec_module(puller_mod)
            real_eval = puller_mod.evaluate_blackout

        windows = contract["blackout_windows"]
        cases = [
            ("wed_drive_feed", datetime(2026, 12, 16, 15, 35, tzinfo=TAIPEI_TZ), False),
            ("fri_biaotai", datetime(2026, 12, 18, 17, 0, tzinfo=TAIPEI_TZ), False),
            ("tue_postclose_1", datetime(2026, 12, 15, 18, 30, tzinfo=TAIPEI_TZ), False),
            ("tue_postclose_2", datetime(2026, 12, 15, 20, 30, tzinfo=TAIPEI_TZ), False),
            ("thu_postclose", datetime(2026, 12, 17, 18, 30, tzinfo=TAIPEI_TZ), False),
            ("thu_preflight", datetime(2026, 12, 17, 20, 0, tzinfo=TAIPEI_TZ), False),
            ("wed_preflight_am", datetime(2026, 12, 16, 9, 30, tzinfo=TAIPEI_TZ), False),
            ("fri_preflight_noon", datetime(2026, 12, 18, 12, 30, tzinfo=TAIPEI_TZ), False),
            ("sat_mainline", datetime(2026, 12, 19, 0, 50, tzinfo=TAIPEI_TZ), False),
            ("wed_budget_edge", datetime(2026, 12, 16, 14, 58, tzinfo=TAIPEI_TZ), False),
            ("thu_daytime", datetime(2026, 12, 17, 10, 15, tzinfo=TAIPEI_TZ), True),
            ("sun_daytime", datetime(2026, 12, 20, 14, 15, tzinfo=TAIPEI_TZ), True),
        ]
        for label, dt, expected_allowed in cases:
            dt_utc = dt.astimezone(timezone.utc)
            v_res = _vendored_evaluate_blackout(dt_utc, windows, comp["budget_sec"])
            self.assertEqual(v_res["allowed"], expected_allowed, f"{label}: {v_res}")
            if real_eval is not None:
                self.assertEqual(v_res, real_eval(dt_utc, windows, comp["budget_sec"]), f"parity mismatch at {label}")

    def test_option1_lifecycle_brief_write_corrupt_ext_inputs_and_crlf_pin(self) -> None:
        sha1, sha2 = "a" * 40, "b" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-opt1-") as tmp:
            base = Path(tmp)
            src1, src2, rt = base / "src1", base / "src2", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"

            _build_source_tree(src1, include_old_helper=True)
            _build_source_tree(src2, bump_comment="v2 release", add_new_helper=True)
            _, preserved_files = _setup_runtime_root(rt, pin_file, marker_file)

            with self.assertRaises(cd_release.ReleaseError) as ctx_unmig:
                cd_release.cmd_preflight(src1, rt, require_migrated=True)
            self.assertEqual(ctx_unmig.exception.code, "UNMIGRATED_RUNTIME_ROOT")

            _populate_live_root_from_source(src1, rt, pin_file)
            boot = cd_release.cmd_bootstrap_baseline(src1, rt, sha1)
            self.assertTrue(boot["ok"])
            pin_bytes_v1 = pin_file.read_bytes()
            self.assertIn(b"OTHER_HOST_KEY=keep-me-untouched\r\n", pin_bytes_v1)
            self.assertIn(f"PODCAST_VM_CONFIG_SHA256={'a' * 64}\r\n".encode("ascii"), pin_bytes_v1)

            for rel, content in preserved_files.items():
                fp = rt / rel
                self.assertFalse(fp.is_symlink())
                self.assertEqual(fp.read_bytes(), content)

            rel2 = rt / "releases" / sha2
            cd_release.cmd_prepare(src2, rt, rel2, sha2)
            act2 = cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
            self.assertTrue(act2["ok"])
            self.assertIn("podcast/tools/cd4-added-helper.mjs", act2["added_files"])
            self.assertIn("podcast/tools/cd4-old-helper.sh", act2["removed_files"])
            self.assertFalse(marker_file.exists())
            self.assertIn(b"OTHER_HOST_KEY=keep-me-untouched\r\n", pin_file.read_bytes())
            self.assertIn(f"PODCAST_VM_CONFIG_SHA256={'a' * 64}\r\n".encode("ascii"), pin_file.read_bytes())
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha2, rt / "current")["ok"])

            # Real build-cowork-brief.mjs writeCoworkBrief execution on fake runtime's ep79
            node_bin = shutil.which("node")
            brief_script = (
                "import { writeCoworkBrief } from './podcast/tools/build-cowork-brief.mjs';"
                f"console.log(JSON.stringify(writeCoworkBrief({{ podcastDir: {str((rt / 'podcast').resolve())!r}, brief: {{ episode: 'ep79', episode_number: 79, slot_type: 'fri', phase: 'writing', air_date: '2026-12-18', schema_version: 1, cd4_probe: true }} }})));"
            )
            bp = subprocess.run([node_bin, "--input-type=module", "-e", brief_script], cwd=str(rt.resolve()), capture_output=True, text=True, check=False)
            self.assertEqual(bp.returncode, 0, bp.stderr)
            brief_out = rt / "podcast/ep79/cowork/brief.writing.json"
            self.assertTrue(brief_out.is_file() and not brief_out.is_symlink())
            brief_bytes = brief_out.read_bytes()

            # m13 + M3: corrupt v2 manifest, live script, AND live runtime-external-inputs.json -> journal-only rollback recovers cleanly!
            (rel2 / "deploy/vm-runtime-manifest.json").write_text("{corrupt", encoding="utf-8")
            (rt / "podcast/tools/post-close-trigger.sh").write_bytes(b"corrupt\n")
            (rt / "deploy/runtime-external-inputs.json").write_text("{corrupt", encoding="utf-8")

            rel1 = rt / "releases" / sha1
            rb = cd_release.cmd_rollback(rt, rel1, rt / "current")
            self.assertEqual(rb["status"], "ROLLED_BACK")
            self.assertFalse((rt / "podcast/tools/cd4-added-helper.mjs").exists())
            self.assertEqual(stat.S_IMODE((rt / "podcast/tools/cd4-old-helper.sh").stat().st_mode), 0o755)
            self.assertEqual(pin_file.read_bytes(), pin_bytes_v1)
            self.assertEqual(brief_out.read_bytes(), brief_bytes)
            for rel, content in preserved_files.items():
                self.assertEqual((rt / rel).read_bytes(), content)
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha1, rt / "current")["ok"])

            # Idempotent re-rollback returns NOTHING_TO_ROLL_BACK
            rb2 = cd_release.cmd_rollback(rt, rel1, rt / "current")
            self.assertEqual(rb2["status"], "NOTHING_TO_ROLL_BACK")

            # Corrupt journal halts safely and keeps marker up
            (rt / ".cd-journal/latest.json").write_text("{corrupt", encoding="utf-8")
            marker_file.parent.mkdir(parents=True, exist_ok=True)
            marker_file.write_bytes(b"keep-me\n")
            with self.assertRaises(cd_release.ReleaseError) as ctx_cj:
                cd_release.cmd_rollback(rt, rel1, rt / "current")
            self.assertEqual(ctx_cj.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists())

    def test_real_sigkill_at_all_nine_points_via_test_wrapper(self) -> None:
        """m4 + m5: Real SIGKILL (-9) from test-side wrapper (no test hook in release.py) at 9 points."""
        sha1 = "a" * 40
        kill_wrapper = (
            "import importlib.util, os, signal, sys\n"
            "from pathlib import Path\n"
            "spec = importlib.util.spec_from_file_location('cd_release', sys.argv[1])\n"
            "r = importlib.util.module_from_spec(spec); spec.loader.exec_module(r)\n"
            "rt, target, link, prev_sha, point = Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4]), sys.argv[5], sys.argv[6]\n"
            "orig_json, orig_bytes = r._atomic_write_json, r._atomic_write_bytes\n"
            "orig_acq, orig_rel = r._acquire_maintenance_marker, r._release_owned_maintenance_marker\n"
            "seen = {'projecting': False, 'live_writes': 0}\n"
            "def die(): os.kill(os.getpid(), signal.SIGKILL)\n"
            "def w_acq(*a, **kw):\n"
            "    if point == 'after_preparing': die()\n"
            "    return orig_acq(*a, **kw)\n"
            "def w_rel(*a, **kw):\n"
            "    if point == 'after_completed_before_marker_clear': die()\n"
            "    return orig_rel(*a, **kw)\n"
            "def w_bytes(path, data, mode):\n"
            "    res = orig_bytes(path, data, mode)\n"
            "    if point == 'mid_code_partial' and seen['projecting'] and path.is_relative_to(rt) and '.cd-journal' not in path.parts:\n"
            "        seen['live_writes'] += 1\n"
            "        if seen['live_writes'] == 1: die()\n"
            "    return res\n"
            "def w_json(path, data, mode=0o600):\n"
            "    res = orig_json(path, data, mode)\n"
            "    if isinstance(data, dict) and data.get('schema') == 'jcv.cd-journal/v1':\n"
            "        st = data.get('state')\n"
            "        if st == 'CODE_PROJECTING': seen['projecting'] = True\n"
            "        mapping = {'after_marker_set': 'MARKER_SET', 'after_backup_done': 'BACKUP_DONE',\n"
            "                   'after_code_projected': 'CODE_PROJECTED', 'after_manifest_updated': 'MANIFEST_UPDATED',\n"
            "                   'after_pin_updated': 'PIN_UPDATED', 'after_current_switched': 'CURRENT_SWITCHED'}\n"
            "        if mapping.get(point) == st: die()\n"
            "    return res\n"
            "r._acquire_maintenance_marker, r._release_owned_maintenance_marker = w_acq, w_rel\n"
            "r._atomic_write_bytes, r._atomic_write_json = w_bytes, w_json\n"
            "r.cmd_activate(rt, target, link, prev_sha=prev_sha)\n"
        )
        points = (
            ("after_preparing", False, False),
            ("after_marker_set", True, False),
            ("after_backup_done", True, False),
            ("mid_code_partial", True, True),
            ("after_code_projected", True, True),
            ("after_manifest_updated", True, True),
            ("after_pin_updated", True, True),
            ("after_current_switched", True, True),
            ("after_completed_before_marker_clear", True, True),
        )
        with tempfile.TemporaryDirectory(prefix="p3-cd-kill-") as tmp:
            base = Path(tmp)
            src1, src2, rt = base / "src1", base / "src2", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"

            _build_source_tree(src1, include_old_helper=True)
            _build_source_tree(src2, bump_comment="v2", add_new_helper=True)
            _, preserved_files = _setup_runtime_root(rt, pin_file, marker_file)
            _populate_live_root_from_source(src1, rt, pin_file)
            cd_release.cmd_bootstrap_baseline(src1, rt, sha1)
            pin_bytes_v1 = pin_file.read_bytes()
            rel1 = rt / "releases" / sha1

            for idx, (point, expect_marker, expect_mutated) in enumerate(points):
                sha2 = f"{idx}{'2' * 39}"
                rel2 = rt / "releases" / sha2
                cd_release.cmd_prepare(src2, rt, rel2, sha2)

                proc = subprocess.run(
                    [sys.executable, "-c", kill_wrapper, str(RELEASE_PY), str(rt), str(rel2), str(rt / "current"), sha1, point],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(proc.returncode, -signal.SIGKILL, f"expected SIGKILL at {point}, rc={proc.returncode}, err={proc.stderr}")
                self.assertEqual(marker_file.is_file(), expect_marker, f"marker state mismatch at {point}")

                if expect_mutated:
                    (rel2 / "deploy/vm-runtime-manifest.json").write_text("{corrupt", encoding="utf-8")

                rb_proc = subprocess.run(
                    [sys.executable, str(RELEASE_PY), "rollback", "--runtime-root", str(rt), "--target", str(rel1), "--link", str(rt / "current")],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(rb_proc.returncode, 0, f"rollback failed after {point}: {rb_proc.stderr}")
                rb_out = json.loads(rb_proc.stdout)
                self.assertEqual(rb_out["status"], "ROLLED_BACK" if expect_mutated else "NOTHING_TO_ROLL_BACK", point)
                self.assertFalse(marker_file.exists())
                self.assertEqual((rt / "current").resolve(), rel1.resolve())
                self.assertEqual(pin_file.read_bytes(), pin_bytes_v1)
                self.assertEqual(stat.S_IMODE((rt / "podcast/tools/cd4-old-helper.sh").stat().st_mode), 0o755)
                self.assertFalse((rt / "podcast/tools/cd4-added-helper.mjs").exists())
                for rel, content in preserved_files.items():
                    self.assertEqual((rt / rel).read_bytes(), content)
                self.assertTrue(cd_release.cmd_healthcheck(rt, sha1, rt / "current")["ok"])

    def _snapshot_tree(self, runtime_root: Path, pin_file: Path) -> dict:
        files: dict[str, tuple[bytes, int]] = {}
        for root_str, dirs, fnames in os.walk(str(runtime_root), followlinks=False):
            rp = Path(root_str)
            dirs[:] = [d for d in dirs if d not in (".cd-journal", "releases")]
            for fn in fnames:
                fp = rp / fn
                if fp.is_symlink() or fp.name == ".qop28-maintenance":
                    continue
                files[fp.relative_to(runtime_root).as_posix()] = (fp.read_bytes(), stat.S_IMODE(fp.stat().st_mode))
        link = runtime_root / "current"
        return {
            "files": files,
            "link": os.readlink(str(link)) if link.is_symlink() else None,
            "pin": (pin_file.read_bytes(), stat.S_IMODE(pin_file.stat().st_mode)),
        }

    def test_rejections_byte_parity_m1_marker_retention_and_m2_journal_guards(self) -> None:
        sha1, sha2, sha3 = "a" * 40, "b" * 40, "c" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-guards-") as tmp:
            base = Path(tmp)
            src1, src2, rt = base / "src1", base / "src2", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"

            _build_source_tree(src1)
            _build_source_tree(src2, bump_comment="v2", add_new_helper=True)
            _setup_runtime_root(rt, pin_file, marker_file)
            _populate_live_root_from_source(src1, rt, pin_file)
            cd_release.cmd_bootstrap_baseline(src1, rt, sha1)
            rel1, rel2, rel3 = rt / "releases" / sha1, rt / "releases" / sha2, rt / "releases" / sha3
            cd_release.cmd_prepare(src2, rt, rel2, sha2)

            # 1. m6: Lane busy rejection -> rollback returns NOTHING_TO_ROLL_BACK, full tree byte+mode unchanged
            snap0 = self._snapshot_tree(rt, pin_file)
            with self.assertRaises(cd_release.ReleaseError) as ctx_lane:
                cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1, launchd_probe=lambda: ["local.jcv.podcast.postclose"])
            self.assertEqual(ctx_lane.exception.code, "LANES_STILL_RUNNING")
            self.assertFalse(marker_file.exists())
            self.assertEqual(cd_release.cmd_rollback(rt, rel1, rt / "current")["status"], "NOTHING_TO_ROLL_BACK")
            self.assertFalse(marker_file.exists())
            self.assertEqual(self._snapshot_tree(rt, pin_file), snap0)

            # 2. m6: Lock busy rejection -> rollback returns NOTHING_TO_ROLL_BACK, full tree byte+mode unchanged
            prod_lock = rt / "podcast/.tmp/post-close/producer.lock"
            prod_lock.parent.mkdir(parents=True, exist_ok=True)
            lock_fd = os.open(str(prod_lock), os.O_CREAT | os.O_RDWR, 0o600)
            fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                with self.assertRaises(cd_release.ReleaseError) as ctx_lock:
                    cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
                self.assertEqual(ctx_lock.exception.code, "RUNTIME_LOCK_BUSY")
                self.assertFalse(marker_file.exists())
                self.assertEqual(cd_release.cmd_rollback(rt, rel1, rt / "current")["status"], "NOTHING_TO_ROLL_BACK")
                self.assertEqual(self._snapshot_tree(rt, pin_file), snap0)
            finally:
                fcntl.flock(lock_fd, fcntl.LOCK_UN)
                os.close(lock_fd)

            # 3. M1 + m6 + m7: Content drift, mode drift, & runtime-external-inputs.json drift -> rollback MUST NOT overwrite!
            live_trig = rt / "podcast/tools/post-close-trigger.sh"
            orig_trig = live_trig.read_bytes()
            live_trig.write_bytes(orig_trig + b"\n# live drift\n")
            snap_drift = self._snapshot_tree(rt, pin_file)
            with self.assertRaises(cd_release.ReleaseError) as ctx_d:
                cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
            self.assertEqual(ctx_d.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            self.assertFalse(marker_file.exists())
            self.assertEqual(cd_release.cmd_rollback(rt, rel1, rt / "current")["status"], "NOTHING_TO_ROLL_BACK")
            self.assertEqual(self._snapshot_tree(rt, pin_file), snap_drift)
            live_trig.write_bytes(orig_trig)

            os.chmod(str(live_trig), 0o644)
            with self.assertRaises(cd_release.ReleaseError) as ctx_mode:
                cd_release.cmd_preflight(src2, rt, prev_sha=sha1)
            self.assertEqual(ctx_mode.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            os.chmod(str(live_trig), 0o755)

            live_ext = rt / "deploy/runtime-external-inputs.json"
            orig_ext = live_ext.read_bytes()
            live_ext.write_bytes(orig_ext + b" ")
            with self.assertRaises(cd_release.ReleaseError) as ctx_ext_d:
                cd_release.cmd_preflight(src2, rt, prev_sha=sha1)
            self.assertEqual(ctx_ext_d.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            live_ext.write_bytes(orig_ext)

            # 4. m1: After v1->v2 COMPLETED, early reject of v3 (marker present / config mismatch) -> rollback(v2) returns NOTHING_TO_ROLL_BACK
            cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
            cd_release.cmd_prepare(src2, rt, rel3, sha3)
            marker_file.parent.mkdir(parents=True, exist_ok=True)
            marker_file.write_bytes(b"operator-hold\n")
            with self.assertRaises(cd_release.ReleaseError) as ctx_early_op:
                cd_release.cmd_activate(rt, rel3, rt / "current", prev_sha=sha2)
            self.assertEqual(ctx_early_op.exception.code, "MAINTENANCE_MARKER_ALREADY_PRESENT")
            self.assertEqual(marker_file.read_bytes(), b"operator-hold\n")
            self.assertEqual(cd_release.cmd_rollback(rt, rel2, rt / "current")["status"], "NOTHING_TO_ROLL_BACK")
            self.assertEqual(marker_file.read_bytes(), b"operator-hold\n")
            marker_file.unlink()

            # Early RELEASE_PIN_MISMATCH after COMPLETED v1->v2 also yields NOTHING_TO_ROLL_BACK (not JOURNAL_TARGET_MISMATCH)
            # Re-activate cleanly into rel3 to test config mismatch after COMPLETED
            cd_release.cmd_activate(rt, rel3, rt / "current", prev_sha=sha2)
            rel_bad_cfg = rt / "releases" / ("d" * 40)
            cd_release.cmd_prepare(src2, rt, rel_bad_cfg, "d" * 40)
            orig_local_cfg = (rt / ".podcast-local.json").read_bytes()
            (rt / ".podcast-local.json").write_bytes(orig_local_cfg.replace(b'"production-vm"', b'"production-vm" '))
            with self.assertRaises(cd_release.ReleaseError) as ctx_pin_early:
                cd_release.cmd_activate(rt, rel_bad_cfg, rt / "current", prev_sha=sha3)
            self.assertEqual(ctx_pin_early.exception.code, "RELEASE_PIN_MISMATCH")
            self.assertEqual(cd_release.cmd_rollback(rt, rel3, rt / "current")["status"], "NOTHING_TO_ROLL_BACK")
            (rt / ".podcast-local.json").write_bytes(orig_local_cfg)

            # 5. M1 (3 paths): Activate rel3 -> rel4 so latest.json is COMPLETED from_sha=sha3
            sha4 = "e" * 40
            rel4 = rt / "releases" / sha4
            cd_release.cmd_prepare(src1, rt, rel4, sha4)
            cd_release.cmd_activate(rt, rel4, rt / "current", prev_sha=sha3)

            # Path A1: COMPLETED + busy lock -> clears fresh marker
            lock_fd = os.open(str(prod_lock), os.O_CREAT | os.O_RDWR, 0o600)
            fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                with self.assertRaises(cd_release.ReleaseError) as ctx_rb_busy:
                    cd_release.cmd_rollback(rt, rel3, rt / "current", lock_wait_sec=0.0)
                self.assertEqual(ctx_rb_busy.exception.code, "RUNTIME_LOCK_BUSY")
                self.assertFalse(marker_file.exists())
            finally:
                fcntl.flock(lock_fd, fcntl.LOCK_UN)
                os.close(lock_fd)

            latest_doc = json.loads((rt / ".cd-journal/latest.json").read_text(encoding="utf-8"))
            tx_dir = rt / ".cd-journal" / f"tx-{latest_doc['tx_id']}"
            j_path = tx_dir / "journal.json"
            j_saved = j_path.read_bytes()
            j_obj = json.loads(j_saved.decode("utf-8"))

            # Path C: non-COMPLETED mutated journal (FAILED) with missing marker + busy lock -> MUST KEEP marker!
            j_obj["state"] = "FAILED"
            j_path.write_text(json.dumps(j_obj, indent=2), encoding="utf-8")
            lock_fd = os.open(str(prod_lock), os.O_CREAT | os.O_RDWR, 0o600)
            fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                with self.assertRaises(cd_release.ReleaseError) as ctx_fail_lock:
                    cd_release.cmd_rollback(rt, rel3, rt / "current", lock_wait_sec=0.0)
                self.assertEqual(ctx_fail_lock.exception.code, "RUNTIME_LOCK_BUSY")
                self.assertTrue(marker_file.exists(), "M1: FAILED state must keep freshly placed marker on lock busy!")
            finally:
                fcntl.flock(lock_fd, fcntl.LOCK_UN)
                os.close(lock_fd)
            marker_file.unlink()
            j_path.write_bytes(j_saved)

            # Path A2: COMPLETED + BACKUP_CORRUPT -> MUST KEEP freshly placed marker!
            bk_file = tx_dir / "backups" / j_obj["replaced_files"][0]["backup_file"]
            bk_saved = bk_file.read_bytes()
            bk_file.write_bytes(b"corrupted-backup")
            with self.assertRaises(cd_release.ReleaseError) as ctx_bk:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_bk.exception.code, "BACKUP_CORRUPT")
            self.assertTrue(marker_file.exists(), "M1: BACKUP_CORRUPT must keep marker!")
            marker_file.unlink()
            bk_file.write_bytes(bk_saved)

            # Path A3: COMPLETED + missing manifest_backup -> CORRUPT_JOURNAL and MUST KEEP marker!
            j_no_m = dict(j_obj)
            j_no_m["manifest_backup"] = None
            j_path.write_text(json.dumps(j_no_m, indent=2), encoding="utf-8")
            with self.assertRaises(cd_release.ReleaseError) as ctx_nm:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_nm.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists(), "M1: missing manifest_backup must keep marker!")
            marker_file.unlink()
            j_path.write_bytes(j_saved)

            # Path B: COMPLETED + no marker + corrupt latest.json -> MUST place marker before raising CORRUPT_JOURNAL!
            latest_saved = (rt / ".cd-journal/latest.json").read_bytes()
            (rt / ".cd-journal/latest.json").write_text("{corrupt", encoding="utf-8")
            self.assertFalse(marker_file.exists())
            with self.assertRaises(cd_release.ReleaseError) as ctx_cl:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_cl.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists(), "M1: corrupt latest.json must place maintenance marker before raising!")
            marker_file.unlink()
            (rt / ".cd-journal/latest.json").write_bytes(latest_saved)

            # 6. m2: Contradictory state+mutated and marker/journal mismatch raise CORRUPT_JOURNAL & keep marker
            j_bad_combo = dict(j_obj)
            j_bad_combo["state"] = "CODE_PROJECTED"
            j_bad_combo["mutated"] = False
            j_path.write_text(json.dumps(j_bad_combo, indent=2), encoding="utf-8")
            with self.assertRaises(cd_release.ReleaseError) as ctx_combo:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_combo.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists())
            marker_file.unlink()
            j_path.write_bytes(j_saved)

            # Mutated journal + CD-owned marker with mismatched tx_id -> CORRUPT_JOURNAL & keeps marker
            cd_release._acquire_maintenance_marker(marker_file, "other-tx", "activate", sha4)
            marker_before = marker_file.read_bytes()
            with self.assertRaises(cd_release.ReleaseError) as ctx_mut_txm:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_mut_txm.exception.code, "CORRUPT_JOURNAL")
            self.assertEqual(marker_file.read_bytes(), marker_before)
            marker_file.unlink()

            # Complete rollback rel4 -> rel3, then test missing latest.json with CD-owned marker & mismatched tx_id marker
            self.assertEqual(cd_release.cmd_rollback(rt, rel3, rt / "current")["status"], "ROLLED_BACK")
            latest_path = rt / ".cd-journal/latest.json"
            latest_bytes = latest_path.read_bytes()
            latest_path.unlink()
            cd_release._acquire_maintenance_marker(marker_file, "ghost-tx", "activate", sha4)
            with self.assertRaises(cd_release.ReleaseError) as ctx_orphan:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_orphan.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists())
            marker_file.unlink()
            latest_path.write_bytes(latest_bytes)

            # Marker tx_id != journal tx_id when journal is pre-mutation/rolled-back
            cd_release._acquire_maintenance_marker(marker_file, "other-tx", "activate", sha4)
            with self.assertRaises(cd_release.ReleaseError) as ctx_txm:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_txm.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists())
            marker_file.unlink()

            # 7. M3 fail-closed launchd check & SKIP_LAUNCHD_FORBIDDEN on prod root
            with self.assertRaises(cd_release.ReleaseError) as ctx_skip:
                cd_release._running_podcast_lanes(Path(cd_release.PROD_RUNTIME_ROOT), {"skip_launchd_check": True})
            self.assertEqual(ctx_skip.exception.code, "SKIP_LAUNCHD_FORBIDDEN")

            real_sub_run = cd_release.subprocess.run
            try:
                cd_release.subprocess.run = lambda *a, **kw: (_ for _ in ()).throw(subprocess.TimeoutExpired("launchctl", 3))
                self.assertEqual(len(cd_release._running_podcast_lanes(rt, {})), len(cd_release.LAUNCHD_LANE_JOBS))

                class _FakeProc:
                    def __init__(self, rc: int, stdout: str) -> None:
                        self.returncode, self.stdout = rc, stdout

                cd_release.subprocess.run = lambda *a, **kw: _FakeProc(0, "state = running\n")
                self.assertEqual(cd_release._running_podcast_lanes(rt, {}), list(cd_release.LAUNCHD_LANE_JOBS))

                cd_release.subprocess.run = lambda *a, **kw: _FakeProc(0, "state = not running\n")
                self.assertEqual(cd_release._running_podcast_lanes(rt, {}), [])
            finally:
                cd_release.subprocess.run = real_sub_run

    def test_register_only_bootstrap_verbatim_manifest_and_failure_cleanup(self) -> None:
        sha1, sha_fail = "1" * 40, "e" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-reg-") as tmp:
            base = Path(tmp)
            src_ok, src_fail, rt = base / "src_ok", base / "src_fail", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"

            # Compact un-indented manifest copied verbatim into live root (m14)
            _build_source_tree(src_ok, compact_manifest=True, localize_runtime_root=rt)
            _build_source_tree(src_fail, fail_tick=True)
            _setup_runtime_root(rt, pin_file, marker_file, use_override=False)

            # First test m5: live fails healthcheck during bootstrap-baseline -> cleans up current & releases/<sha>
            _populate_live_root_from_source(src_fail, rt, pin_file, render_contract=False)
            with self.assertRaises(cd_release.ReleaseError) as ctx_boot_fail:
                cd_release.cmd_bootstrap_baseline(src_fail, rt, sha_fail)
            self.assertEqual(ctx_boot_fail.exception.code, "DRIVE_RECEIVE_VERIFY_FAILED")
            self.assertFalse((rt / "current").exists() or (rt / "current").is_symlink())
            self.assertFalse((rt / "releases" / sha_fail).exists())

            # Now populate live verbatim from compact-manifest src_ok while operator marker exists -> succeeds!
            _populate_live_root_from_source(src_ok, rt, pin_file, render_contract=False)
            marker_file.parent.mkdir(parents=True, exist_ok=True)
            marker_file.write_bytes(b"operator-maintenance\n")
            res = cd_release.cmd_bootstrap_baseline(src_ok, rt, sha1)
            self.assertTrue(res["ok"])
            self.assertEqual((rt / "releases" / sha1 / "deploy/vm-runtime-manifest.json").read_bytes(), (src_ok / "deploy/vm-runtime-manifest.json").read_bytes())
            self.assertEqual(marker_file.read_bytes(), b"operator-maintenance\n")
            marker_file.unlink()
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha1, rt / "current")["ok"])

            # M4 CLI timeout JSON output check
            slow_node = base / "slow-node.sh"
            slow_node.write_text("#!/bin/sh\nsleep 3\n", encoding="utf-8")
            os.chmod(str(slow_node), 0o755)
            to_proc = subprocess.run(
                [sys.executable, str(RELEASE_PY), "healthcheck", "--runtime-root", str(rt), "--expected-sha", sha1, "--link", str(rt / "current"), "--node-bin", str(slow_node), "--timeout-sec", "1"],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(to_proc.returncode, 1)
            err_json = json.loads(to_proc.stderr.strip())
            self.assertEqual((err_json["ok"], err_json["code"]), (False, "LANE_VERIFY_TIMEOUT"))


if __name__ == "__main__":
    unittest.main()
