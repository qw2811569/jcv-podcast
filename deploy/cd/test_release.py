#!/usr/bin/env python3
"""Offline tests for jcv-podcast mac-mini CD contract, Option 1 guarded projection,
journaled backups, step failure injection, rollback without broken release, healthcheck,
and blackout windows.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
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
# Locally on mac-mini when JCV_OPS_PULLER exists, tests below run BOTH the live
# `cd_puller.evaluate_blackout` and this vendored copy and assert parity.
# ---------------------------------------------------------------------------
TAIPEI_TZ = timezone(timedelta(hours=8))
WEEKDAY_NAMES = {
    "mon": 0,
    "tue": 1,
    "wed": 2,
    "thu": 3,
    "fri": 4,
    "sat": 5,
    "sun": 6,
}


def _parse_iso_dt(raw: str) -> datetime:
    text = raw[:-1] + "+00:00" if raw.endswith("Z") else raw
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        raise ValueError(f"timestamp missing timezone: {raw!r}")
    return dt


def _normalize_weekdays(raw_weekdays: list | None) -> set[int]:
    if not raw_weekdays:
        return {0, 1, 2, 3, 4, 5, 6}
    result: set[int] = set()
    for item in raw_weekdays:
        if isinstance(item, str):
            result.add(WEEKDAY_NAMES[item.lower()])
        else:
            result.add(int(item))
    return result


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
                    in_blackout = True
                    active_reason = reason
                    break
                if start_dt > now_tpe:
                    delta = (start_dt - now_tpe).total_seconds()
                    if min_until is None or delta < min_until:
                        min_until = delta
                        upcoming_reason = reason
        elif kind == "hourly":
            s_min = int(win["start_minute"])
            e_min = int(win["end_minute"])
            hour_base = now_tpe.replace(minute=0, second=0, microsecond=0)
            for hour_offset in (0, 1):
                base_hr = hour_base + timedelta(hours=hour_offset)
                start_dt = base_hr + timedelta(minutes=s_min)
                end_dt = base_hr + timedelta(minutes=e_min)
                if start_dt <= now_tpe < end_dt:
                    in_blackout = True
                    active_reason = reason
                    break
                if start_dt > now_tpe:
                    delta = (start_dt - now_tpe).total_seconds()
                    if min_until is None or delta < min_until:
                        min_until = delta
                        upcoming_reason = reason
        elif kind == "once":
            start_dt = _parse_iso_dt(win["start_iso"]).astimezone(timezone.utc)
            end_dt = _parse_iso_dt(win["end_iso"]).astimezone(timezone.utc)
            if start_dt <= now_utc < end_dt:
                in_blackout = True
                active_reason = reason
            elif start_dt > now_utc:
                delta = (start_dt - now_utc).total_seconds()
                if min_until is None or delta < min_until:
                    min_until = delta
                    upcoming_reason = reason

        if in_blackout:
            break

    if in_blackout:
        return {
            "allowed": False,
            "in_blackout": True,
            "seconds_until_blackout": 0,
            "window_reason": active_reason,
        }
    if min_until is not None and min_until <= float(budget_sec):
        return {
            "allowed": False,
            "in_blackout": False,
            "seconds_until_blackout": int(min_until),
            "window_reason": f"即將進入禁止窗（{upcoming_reason}，剩餘 {int(min_until)}s <= budget {budget_sec}s）",
        }
    return {
        "allowed": True,
        "in_blackout": False,
        "seconds_until_blackout": int(min_until) if min_until is not None else None,
        "window_reason": None,
    }


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _patch_drive_tick_for_host(tick_path: Path, host: str) -> None:
    src = tick_path.read_text(encoding="utf-8")
    src = src.replace(
        "IDENTITY = {'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319', 'project/project-id': 'jcv-dev-joyce-20260605'}",
        f"IDENTITY = {{'host': {host!r}}}",
    )
    src = src.replace("contract.get('host') != 'jcv-dev'", f"contract.get('host') != {host!r}")
    src = src.replace("config.get('writerHost') != 'jcv-dev'", f"config.get('writerHost') != {host!r}")
    old_meta = (
        "    identity = {}\n"
        "    for key in IDENTITY:\n"
        "        request = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+key, headers={'Metadata-Flavor': 'Google'})\n"
        "        with urllib.request.urlopen(request, timeout=5) as response: identity[key] = response.read().decode()\n"
        "    if identity != IDENTITY: raise ValueError('RUNTIME_FORMAL_HOST_REQUIRED')"
    )
    new_meta = (
        "    import socket\n"
        "    if {'host': socket.gethostname().split('.')[0]} != IDENTITY: raise ValueError('RUNTIME_FORMAL_HOST_REQUIRED')"
    )
    assert old_meta in src, "expected metadata block in run-drive-receive-tick.py"
    src = src.replace(old_meta, new_meta)
    tick_path.write_text(src, encoding="utf-8")


def _build_source_tree(
    dest: Path,
    host: str,
    *,
    bump_comment: str | None = None,
    include_old_helper: bool = False,
    add_new_helper: bool = False,
    patch_drive_tick: bool = True,
) -> None:
    manifest = json.loads((REPO_ROOT / "deploy" / "vm-runtime-manifest.json").read_text(encoding="utf-8"))
    for row in manifest["files"]:
        rel = row["path"]
        src = REPO_ROOT / rel
        dst = dest / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(str(src), str(dst))
    for rel in (
        "deploy/cd/release.py",
        "deploy/runtime-external-inputs.json",
        "deploy/vm-runtime-manifest.json",
    ):
        src = REPO_ROOT / rel
        dst = dest / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(str(src), str(dst))

    if patch_drive_tick:
        _patch_drive_tick_for_host(dest / "podcast" / "tools" / "run-drive-receive-tick.py", host)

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

    for row in manifest["files"]:
        row["sha256"] = _sha256_bytes((dest / row["path"]).read_bytes())
    (dest / "deploy" / "vm-runtime-manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def _setup_runtime_root(
    runtime_root: Path,
    pin_file: Path,
    marker_file: Path | None = None,
) -> tuple[str, dict[str, bytes]]:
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

    rt_real = runtime_root.resolve()
    node_bin = os.path.realpath(shutil.which("node") or "/usr/local/bin/node")
    marker_path = marker_file if marker_file is not None else (rt_real / ".qop28-maintenance")
    host_cfg = {
        "pin_file": str(pin_file),
        "maintenance_marker_file": str(marker_path),
        "node_binary": node_bin,
        "python_binary": sys.executable,
        "skip_launchd_check": True,
        "drive_candidate_runtime_override": {
            "host": host,
            "identity": {"host": host},
            "node_binary": node_bin,
            "candidate_root": str(rt_real / "podcast/data/drive-candidates"),
            "received_root": str(rt_real / "podcast/data/drive-received"),
            "state_root": str(rt_real / "podcast/data/drive-discovery"),
            "lock_path": str(rt_real / "podcast/data/drive-receive.lock"),
        },
    }
    (runtime_root / ".cd-host-config.json").write_text(
        json.dumps(host_cfg, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    # Sentinel config sha and extra host key MUST stay byte-for-byte untouched across deploy/rollback!
    pin_file.write_text(
        "OTHER_HOST_KEY=keep-me-untouched\n"
        f"PODCAST_VM_CONFIG_SHA256={'a' * 64}\n"
        f"PODCAST_VM_MANIFEST_SHA256={'0' * 64}\n",
        encoding="utf-8",
    )
    os.chmod(str(pin_file), 0o600)

    # All 5 nested runtime-external-inputs.json files + extra data subdirs + real ep79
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


class PodcastCdTest(unittest.TestCase):
    def test_contract_and_blackout_using_vendored_and_real_puller(self) -> None:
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
            "package.json",
            "package-lock.json",
        ):
            self.assertIn(req_gate, contract["manual_gate_paths"])

        comp = contract["components"][0]
        self.assertEqual(comp["id"], "podcast-runtime")
        self.assertTrue(comp["maintenance_marker"])
        self.assertGreaterEqual(comp["keep_releases"], 3)
        self.assertEqual(comp["budget_sec"], 180)
        self.assertLess(cd_release.DEFAULT_HEALTHCHECK_TIMEOUT_SEC, 60.0)
        for phase in ("preflight", "prepare_release", "activate", "healthcheck", "rollback"):
            self.assertTrue(comp[phase], f"missing {phase}")
        self.assertIn("--prev-sha={prev_sha}", comp["activate"][0])
        self.assertTrue(comp["natural_acceptance"])

        # Prove zero overlap between vm-runtime-manifest.json and external/runtime/release dirs
        _, manifest_map = cd_release._load_vm_manifest(REPO_ROOT, check_hashes=False)
        ext_inputs = cd_release._load_external_inputs(REPO_ROOT)
        cd_release._assert_manifest_boundary(manifest_map, ext_inputs)
        self.assertFalse((REPO_ROOT / "deploy" / "cd" / "jcv-podcast-lane.sh").exists())

        real_eval = None
        if JCV_OPS_PULLER.is_file():
            puller_spec = importlib.util.spec_from_file_location("cd_puller_mod", JCV_OPS_PULLER)
            puller_mod = importlib.util.module_from_spec(puller_spec)
            puller_spec.loader.exec_module(puller_mod)
            real_eval = puller_mod.evaluate_blackout

        windows = contract["blackout_windows"]
        blocked_cases = [
            ("wed_drive_feed", datetime(2026, 12, 16, 15, 35, tzinfo=TAIPEI_TZ)),
            ("fri_biaotai", datetime(2026, 12, 18, 17, 0, tzinfo=TAIPEI_TZ)),
            ("tue_postclose_1", datetime(2026, 12, 15, 18, 30, tzinfo=TAIPEI_TZ)),
            ("tue_postclose_2", datetime(2026, 12, 15, 20, 30, tzinfo=TAIPEI_TZ)),
            ("thu_postclose", datetime(2026, 12, 17, 18, 30, tzinfo=TAIPEI_TZ)),
            ("thu_preflight", datetime(2026, 12, 17, 20, 0, tzinfo=TAIPEI_TZ)),
            ("wed_preflight_am", datetime(2026, 12, 16, 9, 30, tzinfo=TAIPEI_TZ)),
            ("fri_preflight_noon", datetime(2026, 12, 18, 12, 30, tzinfo=TAIPEI_TZ)),
            ("sat_mainline", datetime(2026, 12, 19, 0, 50, tzinfo=TAIPEI_TZ)),
            ("wed_budget_edge", datetime(2026, 12, 16, 14, 58, tzinfo=TAIPEI_TZ)),
        ]
        allowed_cases = [
            ("thu_daytime", datetime(2026, 12, 17, 10, 15, tzinfo=TAIPEI_TZ)),
            ("sun_daytime", datetime(2026, 12, 20, 14, 15, tzinfo=TAIPEI_TZ)),
        ]

        for label, dt in blocked_cases:
            dt_utc = dt.astimezone(timezone.utc)
            v_res = _vendored_evaluate_blackout(dt_utc, windows, comp["budget_sec"])
            self.assertFalse(v_res["allowed"], f"{label} vendored should be blocked: {v_res}")
            if real_eval is not None:
                r_res = real_eval(dt_utc, windows, comp["budget_sec"])
                self.assertEqual(v_res, r_res, f"vendored vs real mismatch at {label}")

        for label, dt in allowed_cases:
            dt_utc = dt.astimezone(timezone.utc)
            v_res = _vendored_evaluate_blackout(dt_utc, windows, comp["budget_sec"])
            self.assertTrue(v_res["allowed"], f"{label} vendored should be allowed: {v_res}")
            if real_eval is not None:
                r_res = real_eval(dt_utc, windows, comp["budget_sec"])
                self.assertEqual(v_res, r_res, f"vendored vs real mismatch at {label}")

    def test_option1_lifecycle_added_removed_modes_and_real_brief_write(self) -> None:
        sha1 = "a" * 40
        sha2 = "b" * 40
        sha3 = "c" * 40
        host = socket.gethostname().split(".")[0]
        with tempfile.TemporaryDirectory(prefix="p3-cd-opt1-") as tmp:
            base = Path(tmp)
            src1 = base / "src1"
            src2 = base / "src2"
            rt = base / "runtime"
            pin_file = base / "mac-pins.env"
            marker_file = base / "state" / ".qop28-maintenance"

            _build_source_tree(src1, host, include_old_helper=True)
            _build_source_tree(src2, host, bump_comment="v2 release", add_new_helper=True)
            _, preserved_files = _setup_runtime_root(rt, pin_file, marker_file)

            # Unmigrated runtime fails preflight
            with self.assertRaises(cd_release.ReleaseError) as ctx_unmig:
                cd_release.cmd_preflight(src1, rt, require_migrated=True)
            self.assertEqual(ctx_unmig.exception.code, "UNMIGRATED_RUNTIME_ROOT")

            # Bootstrap v1 baseline (--sync-live for clean tmp fixture)
            boot = cd_release.cmd_bootstrap_baseline(src1, rt, sha1, sync_live=True)
            self.assertTrue(boot["ok"])
            self.assertEqual((rt / "current").resolve(), (rt / "releases" / sha1).resolve())
            self.assertEqual(set(boot["healthcheck"]["verified_lanes"]), set(cd_release.SUPPORTED_LANES))
            self.assertEqual(boot["healthcheck"]["drive_receive"], "VERIFIED_ONLY")

            old_helper_live = rt / "podcast" / "tools" / "cd4-old-helper.sh"
            self.assertTrue(old_helper_live.is_file())
            self.assertEqual(stat.S_IMODE(old_helper_live.stat().st_mode), 0o755)

            # Pin file keeps non-manifest keys byte-for-byte untouched
            pin_text_v1 = pin_file.read_text(encoding="utf-8")
            self.assertIn("OTHER_HOST_KEY=keep-me-untouched", pin_text_v1)
            self.assertIn(f"PODCAST_VM_CONFIG_SHA256={'a' * 64}", pin_text_v1)

            # Confirm all 5 nested external-inputs & ep79 are real files, zero symlinks, unchanged bytes
            for rel, content in preserved_files.items():
                fp = rt / rel
                self.assertFalse(fp.is_symlink(), f"must not be symlink: {rel}")
                self.assertEqual(fp.read_bytes(), content, f"content drifted: {rel}")

            # Preflight & prepare v2 (removes cd4-old-helper.sh, adds cd4-added-helper.mjs 0644, updates post-close-trigger.sh)
            pre2 = cd_release.cmd_preflight(src2, rt, prev_sha=sha1)
            self.assertEqual(pre2["active_sha"], sha1)
            rel2 = rt / "releases" / sha2
            prep2 = cd_release.cmd_prepare(src2, rt, rel2, sha2)
            self.assertTrue(prep2["ok"])

            act2 = cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
            self.assertTrue(act2["ok"])
            self.assertIn("podcast/tools/cd4-added-helper.mjs", act2["added_files"])
            self.assertIn("podcast/tools/cd4-old-helper.sh", act2["removed_files"])
            self.assertFalse(marker_file.exists())
            self.assertFalse(old_helper_live.exists())
            added_live = rt / "podcast" / "tools" / "cd4-added-helper.mjs"
            self.assertTrue(added_live.is_file())
            self.assertEqual(stat.S_IMODE(added_live.stat().st_mode), 0o644)
            self.assertIn(f"PODCAST_VM_CONFIG_SHA256={'a' * 64}", pin_file.read_text(encoding="utf-8"))
            self.assertIn("OTHER_HOST_KEY=keep-me-untouched", pin_file.read_text(encoding="utf-8"))

            hc2 = cd_release.cmd_healthcheck(rt, sha2, rt / "current")
            self.assertTrue(hc2["ok"])
            self.assertEqual(hc2["drive_receive"], "VERIFIED_ONLY")

            # B3 proof: invoke the REAL build-cowork-brief.mjs writeCoworkBrief path on fake runtime's podcast/ep79
            node_bin = shutil.which("node")
            brief_script = (
                "import { writeCoworkBrief } from './podcast/tools/build-cowork-brief.mjs';"
                "const res = writeCoworkBrief({"
                f"  podcastDir: {str((rt / 'podcast').resolve())!r},"
                "  brief: { episode: 'ep79', episode_number: 79, slot_type: 'fri', phase: 'writing', air_date: '2026-12-18', schema_version: 1, cd4_probe: true }"
                "});"
                "console.log(JSON.stringify(res));"
            )
            brief_proc = subprocess.run(
                [node_bin, "--input-type=module", "-e", brief_script],
                cwd=str(rt.resolve()),
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(brief_proc.returncode, 0, brief_proc.stderr)
            brief_out = rt / "podcast" / "ep79" / "cowork" / "brief.writing.json"
            self.assertTrue(brief_out.is_file() and not brief_out.is_symlink())
            brief_bytes = brief_out.read_bytes()
            self.assertTrue(json.loads(brief_bytes.decode("utf-8")).get("cd4_probe"))

            # Verify all data files & ep79 remain untouched
            for rel, content in preserved_files.items():
                self.assertEqual((rt / rel).read_bytes(), content)

            # M3 test: corrupt BOTH active v2 release manifest AND live file -> rollback to v1 uses journal+backup ONLY!
            (rel2 / "deploy" / "vm-runtime-manifest.json").write_text("{corrupt", encoding="utf-8")
            (rt / "podcast" / "tools" / "post-close-trigger.sh").write_bytes(b"corrupt live file\n")
            rel1 = rt / "releases" / sha1
            rb = cd_release.cmd_rollback(rt, rel1, rt / "current")
            self.assertTrue(rb["ok"])
            self.assertTrue(rb["used_journal"])
            self.assertEqual((rt / "current").resolve(), rel1.resolve())
            self.assertFalse(marker_file.exists())
            self.assertFalse(added_live.exists())
            self.assertTrue(old_helper_live.is_file())
            self.assertEqual(stat.S_IMODE(old_helper_live.stat().st_mode), 0o755)
            self.assertEqual(stat.S_IMODE((rt / "podcast" / "tools" / "post-close-trigger.sh").stat().st_mode), 0o755)
            self.assertEqual(pin_file.read_text(encoding="utf-8"), pin_text_v1)
            self.assertEqual(brief_out.read_bytes(), brief_bytes)
            for rel, content in preserved_files.items():
                self.assertEqual((rt / rel).read_bytes(), content)
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha1, rt / "current")["ok"])

            # Fallback rollback test (without journal): deploy v3 -> wipe .cd-journal -> corrupt v3 -> rollback still works!
            rel3 = rt / "releases" / sha3
            cd_release.cmd_prepare(src2, rt, rel3, sha3)
            cd_release.cmd_activate(rt, rel3, rt / "current", prev_sha=sha1)
            shutil.rmtree(str(rt / ".cd-journal"))
            (rel3 / "deploy" / "vm-runtime-manifest.json").write_text("{corrupt", encoding="utf-8")
            rb_fallback = cd_release.cmd_rollback(rt, rel1, rt / "current")
            self.assertTrue(rb_fallback["ok"])
            self.assertFalse(rb_fallback["used_journal"])
            self.assertEqual((rt / "current").resolve(), rel1.resolve())
            self.assertEqual(pin_file.read_text(encoding="utf-8"), pin_text_v1)

    def test_register_only_bootstrap_with_operator_marker(self) -> None:
        sha1 = "1" * 40
        host = socket.gethostname().split(".")[0]
        with tempfile.TemporaryDirectory(prefix="p3-cd-reg-") as tmp:
            base = Path(tmp)
            src = base / "src"
            rt = base / "runtime"
            pin_file = base / "mac-pins.env"
            marker_file = base / "state" / ".qop28-maintenance"

            _build_source_tree(src, host)
            _setup_runtime_root(rt, pin_file, marker_file)

            # Populate live root identically to what HA has after JP-33 deploys
            host_cfg = cd_release._load_host_config(rt)
            for row in json.loads((src / "deploy" / "vm-runtime-manifest.json").read_text(encoding="utf-8"))["files"]:
                rel = row["path"]
                dst = rt / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(str(src / rel), str(dst))
            shutil.copy2(str(src / "deploy" / "runtime-external-inputs.json"), str(rt / "deploy" / "runtime-external-inputs.json"))
            rendered_contract = cd_release._render_drive_contract(
                (src / "deploy" / "drive-candidate-runtime.production.json").read_bytes(),
                rt,
                host_cfg,
            )
            (rt / "deploy" / "drive-candidate-runtime.production.json").write_bytes(rendered_contract)
            m_doc = json.loads((src / "deploy" / "vm-runtime-manifest.json").read_text(encoding="utf-8"))
            for row in m_doc["files"]:
                row["sha256"] = _sha256_bytes((rt / row["path"]).read_bytes())
            m_bytes = (json.dumps(m_doc, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
            (rt / "deploy" / "vm-runtime-manifest.json").write_bytes(m_bytes)
            pin_bytes, pin_mode, _ = cd_release._prepare_manifest_pin_update(pin_file, _sha256_bytes(m_bytes))
            pin_file.write_bytes(pin_bytes)
            os.chmod(str(pin_file), pin_mode)

            # Operator places maintenance marker BEFORE bootstrap-baseline
            marker_file.parent.mkdir(parents=True, exist_ok=True)
            marker_file.write_bytes(b"operator-maintenance\n")

            res = cd_release.cmd_bootstrap_baseline(src, rt, sha1, sync_live=False)
            self.assertTrue(res["ok"])
            self.assertFalse(res["sync_live"])
            self.assertEqual((rt / "current").resolve(), (rt / "releases" / sha1).resolve())
            # Operator's marker MUST still exist untouched!
            self.assertEqual(marker_file.read_bytes(), b"operator-maintenance\n")
            marker_file.unlink()
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha1, rt / "current")["ok"])

    def test_failure_injection_at_every_activate_step_and_recovery(self) -> None:
        sha1 = "a" * 40
        sha2_base = "2" * 39
        host = socket.gethostname().split(".")[0]
        with tempfile.TemporaryDirectory(prefix="p3-cd-fail-") as tmp:
            base = Path(tmp)
            src1 = base / "src1"
            src2 = base / "src2"
            rt = base / "runtime"
            pin_file = base / "mac-pins.env"
            marker_file = base / "state" / ".qop28-maintenance"

            _build_source_tree(src1, host, include_old_helper=True)
            _build_source_tree(src2, host, bump_comment="v2", add_new_helper=True)
            _, preserved_files = _setup_runtime_root(rt, pin_file, marker_file)

            cd_release.cmd_bootstrap_baseline(src1, rt, sha1, sync_live=True)
            pin_text_v1 = pin_file.read_text(encoding="utf-8")
            rel1 = rt / "releases" / sha1

            for idx, fail_step in enumerate(("code", "manifest", "pin", "current")):
                sha2 = f"{idx}{sha2_base}"
                rel2 = rt / "releases" / sha2
                cd_release.cmd_prepare(src2, rt, rel2, sha2)

                with self.assertRaises(cd_release.ReleaseError) as ctx:
                    cd_release.cmd_activate(
                        rt,
                        rel2,
                        rt / "current",
                        prev_sha=sha1,
                        _inject_fail_step=fail_step,
                    )
                self.assertEqual(ctx.exception.code, "INJECTED_FAILURE")

                # Rule 4: .qop28-maintenance MUST remain up on mid-switch failure so lanes pause!
                self.assertTrue(marker_file.is_file(), f"marker must remain after fail at {fail_step}")
                journal, _ = cd_release._load_latest_journal(rt)
                self.assertIsNotNone(journal)
                self.assertEqual(journal["state"], "FAILED")
                self.assertEqual(journal["failed_step"], fail_step)

                # New preflight refuses while incomplete/marker present
                with self.assertRaises(cd_release.ReleaseError) as ctx_pre:
                    cd_release.cmd_preflight(src2, rt, prev_sha=sha1)
                self.assertEqual(ctx_pre.exception.code, "MAINTENANCE_MARKER_ALREADY_PRESENT")

                # Corrupt v2 release dir to prove rollback does NOT touch v2 at all
                (rel2 / "deploy" / "vm-runtime-manifest.json").write_text("{corrupt", encoding="utf-8")

                rb = cd_release.cmd_rollback(rt, rel1, rt / "current")
                self.assertTrue(rb["ok"])
                self.assertTrue(rb["used_journal"])
                self.assertFalse(marker_file.exists(), f"marker should clear after clean rollback ({fail_step})")
                self.assertEqual((rt / "current").resolve(), rel1.resolve())
                self.assertEqual(pin_file.read_text(encoding="utf-8"), pin_text_v1)
                self.assertTrue((rt / "podcast" / "tools" / "cd4-old-helper.sh").is_file())
                self.assertEqual(stat.S_IMODE((rt / "podcast" / "tools" / "cd4-old-helper.sh").stat().st_mode), 0o755)
                self.assertFalse((rt / "podcast" / "tools" / "cd4-added-helper.mjs").exists())
                for rel, content in preserved_files.items():
                    self.assertEqual((rt / rel).read_bytes(), content)
                self.assertTrue(cd_release.cmd_healthcheck(rt, sha1, rt / "current")["ok"])

    def test_preexisting_marker_locks_lane_busy_drift_and_healthcheck_failures(self) -> None:
        sha1 = "a" * 40
        sha2 = "b" * 40
        sha_gcp = "e" * 40
        host = socket.gethostname().split(".")[0]
        with tempfile.TemporaryDirectory(prefix="p3-cd-guards-") as tmp:
            base = Path(tmp)
            src1 = base / "src1"
            src2 = base / "src2"
            src_gcp = base / "src_gcp"
            rt = base / "runtime"
            pin_file = base / "mac-pins.env"
            marker_file = base / "state" / ".qop28-maintenance"

            _build_source_tree(src1, host)
            _build_source_tree(src2, host, bump_comment="v2")
            _build_source_tree(src_gcp, host, patch_drive_tick=False)
            _setup_runtime_root(rt, pin_file, marker_file)

            cd_release.cmd_bootstrap_baseline(src1, rt, sha1, sync_live=True)
            rel1 = rt / "releases" / sha1
            rel2 = rt / "releases" / sha2
            cd_release.cmd_prepare(src2, rt, rel2, sha2)

            # 1. Pre-existing operator marker: refuse AND never remove!
            marker_file.parent.mkdir(parents=True, exist_ok=True)
            marker_file.write_bytes(b"manual-operator-hold\n")
            with self.assertRaises(cd_release.ReleaseError) as ctx_pre_m:
                cd_release.cmd_preflight(src2, rt, prev_sha=sha1)
            self.assertEqual(ctx_pre_m.exception.code, "MAINTENANCE_MARKER_ALREADY_PRESENT")
            with self.assertRaises(cd_release.ReleaseError) as ctx_act_m:
                cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
            self.assertEqual(ctx_act_m.exception.code, "MAINTENANCE_MARKER_ALREADY_PRESENT")
            self.assertEqual(marker_file.read_bytes(), b"manual-operator-hold\n")
            marker_file.unlink()

            # 2. Running lane probe: refuse and remove our own marker
            with self.assertRaises(cd_release.ReleaseError) as ctx_lane:
                cd_release.cmd_activate(
                    rt,
                    rel2,
                    rt / "current",
                    prev_sha=sha1,
                    launchd_probe=lambda: ["local.jcv.podcast.postclose"],
                )
            self.assertEqual(ctx_lane.exception.code, "LANES_STILL_RUNNING")
            self.assertFalse(marker_file.exists())

            # 3. Runtime lock held: refuse before mutation and remove our own marker
            prod_lock = rt / "podcast" / ".tmp" / "post-close" / "producer.lock"
            prod_lock.parent.mkdir(parents=True, exist_ok=True)
            lock_fd = os.open(str(prod_lock), os.O_CREAT | os.O_RDWR, 0o600)
            fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                with self.assertRaises(cd_release.ReleaseError) as ctx_lock:
                    cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
                self.assertEqual(ctx_lock.exception.code, "RUNTIME_LOCK_BUSY")
                self.assertFalse(marker_file.exists())
            finally:
                fcntl.flock(lock_fd, fcntl.LOCK_UN)
                os.close(lock_fd)

            # 4. Live drift fails preflight, activate, and healthcheck
            live_trig = rt / "podcast" / "tools" / "post-close-trigger.sh"
            orig_trig = live_trig.read_bytes()
            live_trig.write_bytes(orig_trig + b"\n# live overlay\n")
            with self.assertRaises(cd_release.ReleaseError) as ctx_pre_d:
                cd_release.cmd_preflight(src2, rt, prev_sha=sha1)
            self.assertEqual(ctx_pre_d.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            with self.assertRaises(cd_release.ReleaseError) as ctx_act_d:
                cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
            self.assertEqual(ctx_act_d.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            self.assertFalse(marker_file.exists())
            with self.assertRaises(cd_release.ReleaseError) as ctx_hc_d:
                cd_release.cmd_healthcheck(rt, sha1, rt / "current")
            self.assertEqual(ctx_hc_d.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            live_trig.write_bytes(orig_trig)

            # 5. M4: unpatched GCP run-drive-receive-tick.py fails healthcheck
            rel_gcp = rt / "releases" / sha_gcp
            cd_release.cmd_prepare(src_gcp, rt, rel_gcp, sha_gcp)
            cd_release.cmd_activate(rt, rel_gcp, rt / "current", prev_sha=sha1)
            with self.assertRaises(cd_release.ReleaseError) as ctx_dr:
                cd_release.cmd_healthcheck(rt, sha_gcp, rt / "current")
            self.assertEqual(ctx_dr.exception.code, "DRIVE_RECEIVE_VERIFY_FAILED")
            cd_release.cmd_rollback(rt, rel1, rt / "current")

            # 6. M4 Timeout JSON output check via CLI with slow node wrapper
            slow_node = base / "slow-node.sh"
            slow_node.write_text("#!/bin/sh\nsleep 3\n", encoding="utf-8")
            os.chmod(str(slow_node), 0o755)
            to_proc = subprocess.run(
                [
                    sys.executable,
                    str(RELEASE_PY),
                    "healthcheck",
                    "--runtime-root",
                    str(rt),
                    "--expected-sha",
                    sha1,
                    "--link",
                    str(rt / "current"),
                    "--node-bin",
                    str(slow_node),
                    "--timeout-sec",
                    "1",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(to_proc.returncode, 1)
            err_json = json.loads(to_proc.stderr.strip())
            self.assertFalse(err_json["ok"])
            self.assertEqual(err_json["code"], "LANE_VERIFY_TIMEOUT")

            # 7. External pin mismatch fails preflight
            pin_file.write_text(
                "OTHER_HOST_KEY=keep-me-untouched\n"
                f"PODCAST_VM_CONFIG_SHA256={'a' * 64}\n"
                f"PODCAST_VM_MANIFEST_SHA256={'f' * 64}\n",
                encoding="utf-8",
            )
            with self.assertRaises(cd_release.ReleaseError) as ctx_pin:
                cd_release.cmd_preflight(src2, rt, prev_sha=sha1)
            self.assertEqual(ctx_pin.exception.code, "EXTERNAL_PIN_MISMATCH")


if __name__ == "__main__":
    unittest.main()
