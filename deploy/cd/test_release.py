#!/usr/bin/env python3
"""Offline tests for jcv-podcast mac-mini CD contract, release lifecycle, and blackout windows."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import unittest

REPO_ROOT = Path(__file__).resolve().parents[2]
RELEASE_PY = REPO_ROOT / "deploy" / "cd" / "release.py"
LANE_SH = REPO_ROOT / "deploy" / "cd" / "jcv-podcast-lane.sh"
CD_JSON = REPO_ROOT / "deploy" / "cd.json"

spec = importlib.util.spec_from_file_location("cd_release", RELEASE_PY)
cd_release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cd_release)

TAIPEI_TZ = timezone(timedelta(hours=8))
WEEKDAY_MAP = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _evaluate_blackout(now_tpe: datetime, windows: list[dict], budget_sec: int) -> tuple[bool, str | None]:
    """Standalone Taipei UTC+8 blackout evaluator matching cd_puller.py semantics."""
    min_until: float | None = None
    upcoming_reason: str | None = None
    for win in windows:
        if win["kind"] != "weekly":
            continue
        weekdays = {WEEKDAY_MAP[w] if isinstance(w, str) else int(w) for w in win["weekdays"]}
        sh, sm = (int(x) for x in win["start"].split(":"))
        eh, em = (int(x) for x in win["end"].split(":"))
        base_date = now_tpe.date()
        for day_offset in (-1, 0, 1):
            day = base_date + timedelta(days=day_offset)
            if day.weekday() not in weekdays:
                continue
            start_dt = datetime(day.year, day.month, day.day, sh, sm, tzinfo=TAIPEI_TZ)
            end_dt = datetime(day.year, day.month, day.day, eh, em, tzinfo=TAIPEI_TZ)
            if end_dt <= start_dt:
                end_dt += timedelta(days=1)
            if start_dt <= now_tpe < end_dt:
                return False, win.get("reason")
            if start_dt > now_tpe:
                delta = (start_dt - now_tpe).total_seconds()
                if min_until is None or delta < min_until:
                    min_until = delta
                    upcoming_reason = win.get("reason")
    if min_until is not None and min_until <= float(budget_sec):
        return False, f"within budget margin ({int(min_until)}s <= {budget_sec}s): {upcoming_reason}"
    return True, None


def _build_source_tree(dest: Path, *, bump_comment: str | None = None) -> None:
    manifest = json.loads((REPO_ROOT / "deploy" / "vm-runtime-manifest.json").read_text(encoding="utf-8"))
    for row in manifest["files"]:
        rel = row["path"]
        src = REPO_ROOT / rel
        dst = dest / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(str(src), str(dst))
    for rel in (
        "deploy/cd/release.py",
        "deploy/cd/jcv-podcast-lane.sh",
        "deploy/runtime-external-inputs.json",
        "deploy/vm-runtime-manifest.json",
    ):
        src = REPO_ROOT / rel
        dst = dest / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(str(src), str(dst))
    if bump_comment:
        trig = dest / "podcast" / "tools" / "post-close-trigger.sh"
        trig.write_text(trig.read_text(encoding="utf-8") + f"\n# {bump_comment}\n", encoding="utf-8")
        new_sha = _sha256_bytes(trig.read_bytes())
        for row in manifest["files"]:
            if row["path"] == "podcast/tools/post-close-trigger.sh":
                row["sha256"] = new_sha
                break
        (dest / "deploy" / "vm-runtime-manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )


def _setup_runtime_root(runtime_root: Path, pin_file: Path) -> str:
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
    local_bytes = (json.dumps(local_cfg, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    (runtime_root / ".podcast-local.json").write_bytes(local_bytes)
    os.chmod(str(runtime_root / ".podcast-local.json"), 0o600)

    node_bin = shutil.which("node") or "/usr/local/bin/node"
    host_cfg = {
        "pin_file": str(pin_file),
        "node_binary": node_bin,
        "drive_candidate_runtime_override": {
            "host": host,
            "identity": {"host": host},
            "node_binary": node_bin,
            "candidate_root": str(runtime_root / "podcast/data/drive-candidates"),
            "received_root": str(runtime_root / "podcast/data/drive-received"),
            "state_root": str(runtime_root / "podcast/data/drive-discovery"),
            "lock_path": str(runtime_root / "podcast/data/drive-receive.lock"),
        },
    }
    (runtime_root / ".cd-host-config.json").write_text(
        json.dumps(host_cfg, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    pin_file.write_text(
        "OTHER_HOST_KEY=keep-me-untouched\n"
        f"PODCAST_VM_CONFIG_SHA256={'0' * 64}\n"
        f"PODCAST_VM_MANIFEST_SHA256={'0' * 64}\n",
        encoding="utf-8",
    )
    os.chmod(str(pin_file), 0o600)

    (runtime_root / "podcast" / "data" / "vm-runtime" / "postclose").mkdir(parents=True, exist_ok=True)
    (runtime_root / "podcast" / "data" / "vm-runtime" / "postclose" / "latest.json").write_text(
        '{"status":"COMMAND_COMPLETED","episode":"ep79"}\n',
        encoding="utf-8",
    )
    (runtime_root / "podcast" / "ep79").mkdir(parents=True, exist_ok=True)
    (runtime_root / "podcast" / "ep79" / "draft.md").write_text("# ep79\n", encoding="utf-8")
    (runtime_root / "podcast" / "episode-registry.json").write_text(
        '{"schema_version":1,"active_episode":"ep79","episodes":{"ep79":{"episode":79}}}\n',
        encoding="utf-8",
    )
    return host


class PodcastCdTest(unittest.TestCase):
    def test_contract_structure_and_required_windows(self) -> None:
        contract = json.loads(CD_JSON.read_text(encoding="utf-8"))
        self.assertEqual(contract["schema"], "jcv.cd-contract/v1")
        self.assertEqual(contract["repo"], "qw2811569/jcv-podcast")
        self.assertEqual(contract["release_branch"], "release/p3-drive-flow-v3")
        self.assertEqual(contract["required_checks"], ["fast", "app-python313"])
        for req_gate in (
            "deploy/cd.json",
            "deploy/vm-runtime-manifest.json",
            ".host-runtime/**",
            "deploy/cd/**",
            "podcast/tools/vendor/**",
        ):
            self.assertIn(req_gate, contract["manual_gate_paths"])

        comp = contract["components"][0]
        self.assertEqual(comp["id"], "podcast-runtime")
        self.assertTrue(comp["maintenance_marker"])
        self.assertGreaterEqual(comp["keep_releases"], 3)
        for phase in ("preflight", "prepare_release", "activate", "healthcheck", "rollback"):
            self.assertTrue(comp[phase], f"missing {phase}")
        self.assertTrue(comp["natural_acceptance"])

        windows = contract["blackout_windows"]
        for label, dt in [
            ("wed_drive_feed", datetime(2026, 12, 16, 15, 35, tzinfo=TAIPEI_TZ)),
            ("fri_biaotai", datetime(2026, 12, 18, 17, 0, tzinfo=TAIPEI_TZ)),
            ("tue_postclose_1", datetime(2026, 12, 15, 18, 30, tzinfo=TAIPEI_TZ)),
            ("tue_postclose_2", datetime(2026, 12, 15, 20, 30, tzinfo=TAIPEI_TZ)),
            ("thu_postclose", datetime(2026, 12, 17, 18, 30, tzinfo=TAIPEI_TZ)),
            ("thu_preflight", datetime(2026, 12, 17, 20, 0, tzinfo=TAIPEI_TZ)),
            ("wed_preflight_am", datetime(2026, 12, 16, 9, 30, tzinfo=TAIPEI_TZ)),
            ("fri_preflight_noon", datetime(2026, 12, 18, 12, 30, tzinfo=TAIPEI_TZ)),
            ("sat_mainline", datetime(2026, 12, 19, 0, 35, tzinfo=TAIPEI_TZ)),
            ("wed_budget_edge", datetime(2026, 12, 16, 14, 58, tzinfo=TAIPEI_TZ)),
        ]:
            allowed, reason = _evaluate_blackout(dt, windows, comp["budget_sec"])
            self.assertFalse(allowed, f"{label} should be blocked, got allowed ({reason})")

        for label, dt in [
            ("thu_daytime", datetime(2026, 12, 17, 10, 30, tzinfo=TAIPEI_TZ)),
            ("sun_daytime", datetime(2026, 12, 20, 14, 0, tzinfo=TAIPEI_TZ)),
        ]:
            allowed, reason = _evaluate_blackout(dt, windows, comp["budget_sec"])
            self.assertTrue(allowed, f"{label} should be allowed, got blocked: {reason}")

    def test_full_lifecycle_rollback_shared_data_and_drift_detection(self) -> None:
        sha1 = "a" * 40
        sha2 = "b" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-test-") as tmp:
            base = Path(tmp)
            src1 = base / "src1"
            src2 = base / "src2"
            rt = base / "runtime"
            pin_file = base / "mac-pins.env"

            _build_source_tree(src1)
            _build_source_tree(src2, bump_comment="v2 release")
            _setup_runtime_root(rt, pin_file)

            # Unmigrated runtime root (no current symlink) fails preflight
            with self.assertRaises(cd_release.ReleaseError) as ctx:
                cd_release.cmd_preflight(src1, rt, rt, require_migrated=True)
            self.assertEqual(ctx.exception.code, "UNMIGRATED_RUNTIME_ROOT")

            # Bootstrap v1 baseline
            boot = cd_release.cmd_bootstrap_baseline(src1, rt, sha1, shared_root=rt)
            self.assertTrue(boot["ok"])
            self.assertEqual((rt / "current").resolve(), (rt / "releases" / sha1).resolve())
            self.assertEqual(set(boot["healthcheck"]["verified_lanes"]), set(cd_release.SUPPORTED_LANES))

            pin_text_v1 = pin_file.read_text(encoding="utf-8")
            self.assertIn("OTHER_HOST_KEY=keep-me-untouched", pin_text_v1)

            # Simulate renameSync replacing podcast/episode-registry.json symlink and new ep80 dir in v1
            rel1 = rt / "releases" / sha1
            reg_link = rel1 / "podcast" / "episode-registry.json"
            self.assertTrue(reg_link.is_symlink())
            reg_link.unlink()
            reg_link.write_text(
                '{"schema_version":1,"active_episode":"ep80","episodes":{"ep80":{"episode":80}}}\n',
                encoding="utf-8",
            )
            (rel1 / "podcast" / "ep80").mkdir()
            (rel1 / "podcast" / "ep80" / "intake.json").write_text('{"episode":"ep80"}\n', encoding="utf-8")

            # Preflight v2 succeeds even when allowlisted mutable files detached via renameSync
            pre2 = cd_release.cmd_preflight(src2, rt, rt, prev_sha=sha1)
            self.assertEqual(pre2["active_sha"], sha1)

            # Wrong prev_sha fails preflight
            with self.assertRaises(cd_release.ReleaseError) as ctx_sha:
                cd_release.cmd_preflight(src2, rt, rt, prev_sha="c" * 40)
            self.assertEqual(ctx_sha.exception.code, "LIVE_SHA_MISMATCH_PREV_SHA")

            # Prepare + activate + healthcheck v2
            rel2 = rt / "releases" / sha2
            prep2 = cd_release.cmd_prepare(src2, rt, rel2, sha2, shared_root=rt)
            self.assertTrue(prep2["ok"])
            act2 = cd_release._activate_common(rt, rel2, rt / "current", shared_root=rt, phase="activate")
            self.assertTrue(act2["ok"])
            self.assertIn("podcast/episode-registry.json", act2["reconciled_files"])
            self.assertIn("podcast/ep80", act2["reconciled_ep_dirs"])
            hc2 = cd_release.cmd_healthcheck(rt, sha2, rt / "current", shared_root=rt)
            self.assertTrue(hc2["ok"])

            # Verify shared data survived and was reconciled into shared_root and both releases
            self.assertTrue((rel1 / "podcast" / "episode-registry.json").is_symlink())
            self.assertTrue((rel2 / "podcast" / "episode-registry.json").is_symlink())
            self.assertIn('"ep80"', (rt / "podcast" / "episode-registry.json").read_text(encoding="utf-8"))
            self.assertTrue((rel2 / "podcast" / "ep80" / "intake.json").is_file())
            self.assertTrue((rel2 / "podcast" / "ep79" / "draft.md").is_file())
            self.assertTrue((rel2 / "podcast" / "data" / "vm-runtime" / "postclose" / "latest.json").is_file())

            # External pin updated atomically without disturbing unrelated lines
            pin_text_v2 = pin_file.read_text(encoding="utf-8")
            self.assertNotEqual(pin_text_v1, pin_text_v2)
            self.assertIn("OTHER_HOST_KEY=keep-me-untouched", pin_text_v2)

            # Verify drive-candidate-runtime.production.json has zero symlinks on its podcast_dir path
            dcr = json.loads((rel2 / "deploy" / "drive-candidate-runtime.production.json").read_text(encoding="utf-8"))
            self.assertEqual(dcr["podcast_dir"], str(rel2 / "podcast"))
            self.assertFalse((rel2 / "podcast").is_symlink())
            self.assertFalse((rel2 / ".podcast-local.json").is_symlink())

            # Rollback one-step from v2 -> v1 restores current AND external pin
            rb = cd_release._activate_common(rt, rel1, rt / "current", shared_root=rt, phase="rollback")
            self.assertTrue(rb["ok"])
            self.assertEqual((rt / "current").resolve(), rel1.resolve())
            self.assertEqual(pin_file.read_text(encoding="utf-8"), pin_text_v1)
            hc1 = cd_release.cmd_healthcheck(rt, sha1, rt / "current", shared_root=rt)
            self.assertTrue(hc1["ok"])

            # Drift detection: modifying a code file in active release fails preflight & healthcheck
            target_code = rel1 / "podcast" / "tools" / "post-close-trigger.sh"
            orig_code = target_code.read_bytes()
            target_code.write_bytes(orig_code + b"\n# hotfix overlay\n")
            with self.assertRaises(cd_release.ReleaseError) as ctx_drift:
                cd_release.cmd_preflight(src2, rt, rt, prev_sha=sha1)
            self.assertEqual(ctx_drift.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            with self.assertRaises(cd_release.ReleaseError) as ctx_hc_drift:
                cd_release.cmd_healthcheck(rt, sha1, rt / "current", shared_root=rt)
            self.assertEqual(ctx_hc_drift.exception.code, "HEALTHCHECK_VERIFY_FAILED")
            target_code.write_bytes(orig_code)

            # Drift detection: extra untracked code file inside active release fails preflight
            extra = rel1 / "podcast" / "tools" / "untracked-overlay.py"
            extra.write_text("print('hi')\n", encoding="utf-8")
            with self.assertRaises(cd_release.ReleaseError) as ctx_extra:
                cd_release.cmd_preflight(src2, rt, rt, prev_sha=sha1)
            self.assertEqual(ctx_extra.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            extra.unlink()

            # Drift detection: mismatched external pin fails preflight
            pin_file.write_text(
                "OTHER_HOST_KEY=keep-me-untouched\n"
                f"PODCAST_VM_CONFIG_SHA256={'f' * 64}\n"
                f"PODCAST_VM_MANIFEST_SHA256={'f' * 64}\n",
                encoding="utf-8",
            )
            with self.assertRaises(cd_release.ReleaseError) as ctx_pin:
                cd_release.cmd_preflight(src2, rt, rt, prev_sha=sha1)
            self.assertEqual(ctx_pin.exception.code, "EXTERNAL_PIN_MISMATCH")

            # Hardening: activate fails BEFORE switching current if pin_file is malformed
            pin_file.write_text("OTHER_HOST_KEY=keep-me-untouched\n", encoding="utf-8")
            with self.assertRaises(cd_release.ReleaseError) as ctx_bad_pin:
                cd_release._activate_common(rt, rel2, rt / "current", shared_root=rt, phase="activate")
            self.assertEqual(ctx_bad_pin.exception.code, "PIN_KEY_MISSING")
            self.assertEqual((rt / "current").resolve(), rel1.resolve())
            pin_file.write_text(pin_text_v1, encoding="utf-8")

            # Hardening: replacing a SHARED_MUTABLE_DIRS symlink with a real dir fails preflight
            vm_rt_link = rel1 / "podcast" / "data" / "vm-runtime"
            vm_rt_target = vm_rt_link.resolve()
            vm_rt_link.unlink()
            vm_rt_link.mkdir()
            with self.assertRaises(cd_release.ReleaseError) as ctx_sdir:
                cd_release.cmd_preflight(src2, rt, rt, prev_sha=sha1)
            self.assertEqual(ctx_sdir.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            vm_rt_link.rmdir()
            os.symlink(str(vm_rt_target), str(vm_rt_link))

            # Hardening: sync-mutable rejects release_dir == shared_root
            with self.assertRaises(cd_release.ReleaseError) as ctx_sync:
                cd_release._sync_mutable_for_release(rt, rt)
            self.assertEqual(ctx_sync.exception.code, "UNSAFE_SYNC_ROOT")

    def test_lane_wrapper_maintenance_guard_and_pin_resolution(self) -> None:
        proc = subprocess.run(["/bin/bash", "-n", str(LANE_SH)], capture_output=True, text=True, check=False)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        no_arg = subprocess.run(["/bin/bash", str(LANE_SH)], capture_output=True, text=True, check=False)
        self.assertEqual(no_arg.returncode, 2)
        self.assertIn("CD_LANE_REQUIRED", no_arg.stderr)
        with tempfile.TemporaryDirectory(prefix="p3-lane-sh-") as tmp:
            base = Path(tmp)
            fake_home = base / "home"
            (fake_home / ".config" / "jcv-podcast").mkdir(parents=True)
            (fake_home / ".config" / "jcv-podcast" / ".qop28-maintenance").write_text("1", encoding="utf-8")
            res = subprocess.run(
                ["/bin/bash", str(LANE_SH), "release"],
                env={"HOME": str(fake_home), "PATH": "/usr/bin:/bin"},
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res.returncode, 75)
            self.assertIn("QOP28_MAINTENANCE_PAUSED", res.stderr)

            # Active current symlink resolution + .cd-release-pin.env sourcing + sync-mutable
            (fake_home / ".config" / "jcv-podcast" / ".qop28-maintenance").unlink()
            rt = base / "runtime"
            rel_dir = rt / "releases" / ("a" * 40)
            (rel_dir / "podcast" / "tools").mkdir(parents=True)
            (rel_dir / "deploy" / "cd").mkdir(parents=True)
            shutil.copy2(str(RELEASE_PY), str(rel_dir / "deploy" / "cd" / "release.py"))
            shutil.copy2(str(REPO_ROOT / "deploy/runtime-external-inputs.json"), str(rel_dir / "deploy/runtime-external-inputs.json"))
            (rel_dir / "deploy" / "vm-runtime-manifest.json").write_text(
                '{"schema":"podcast-vm-runtime/v1","files":[{"path":"podcast/tools/run-temporary-vm-lane.mjs","sha256":"' + ("0" * 64) + '"}]}\n',
                encoding="utf-8",
            )
            (rel_dir / ".cd-release-pin.env").write_text(
                "PODCAST_VM_MANIFEST_SHA256=" + ("1" * 64) + "\nPODCAST_VM_CONFIG_SHA256=" + ("2" * 64) + "\n",
                encoding="utf-8",
            )
            (rel_dir / "podcast" / "tools" / "run-temporary-vm-lane.mjs").write_text("", encoding="utf-8")
            os.symlink(str(rel_dir), str(rt / "current"))

            fake_node_dir = fake_home / ".nvm" / "versions" / "node" / "v24.13.1" / "bin"
            fake_node_dir.mkdir(parents=True)
            probe_out = base / "probe.json"
            fake_node = fake_node_dir / "node"
            fake_node.write_text(
                "#!/usr/bin/env python3\n"
                "import json, os, sys\n"
                f"open({str(probe_out)!r}, 'w').write(json.dumps({{'cwd': os.getcwd(), 'argv': sys.argv[1:], 'm': os.environ.get('PODCAST_VM_MANIFEST_SHA256'), 'c': os.environ.get('PODCAST_VM_CONFIG_SHA256')}}))\n",
                encoding="utf-8",
            )
            os.chmod(str(fake_node), 0o755)
            res2 = subprocess.run(
                ["/bin/bash", str(LANE_SH), "release"],
                env={"HOME": str(fake_home), "PATH": "/usr/bin:/bin", "PODCAST_RUNTIME_ROOT": str(rt)},
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res2.returncode, 0, res2.stderr)
            probe = json.loads(probe_out.read_text(encoding="utf-8"))
            self.assertEqual(probe["cwd"], str((rel_dir / "podcast").resolve()))
            self.assertEqual(probe["argv"], ["tools/run-temporary-vm-lane.mjs", "--mode", "production-vm", "release"])
            self.assertEqual(probe["m"], "1" * 64)
            self.assertEqual(probe["c"], "2" * 64)


if __name__ == "__main__":
    unittest.main()
