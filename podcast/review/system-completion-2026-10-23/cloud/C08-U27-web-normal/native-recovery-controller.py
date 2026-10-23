#!/usr/bin/env python3
"""Root-authorized exact-base C08 recovery; no Git stage/commit/push or tests.

Requires an already-fetched actual native Claude commit. Default is inspect-only;
--apply writes only the six owned source paths plus new finite owner evidence.
The complete native diff and immutable recovery receipt are retained first.
"""
import argparse
import datetime
import hashlib
import json
import os
import pathlib
import subprocess


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("native_commit")
    parser.add_argument("native_ref")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    root = pathlib.Path(__file__).resolve().parents[5]
    report_relative = pathlib.PurePosixPath(
        "podcast/review/system-completion-2026-10-23/cloud/C08-U27-web-normal"
    )
    report_root = root / str(report_relative)
    manifest = json.loads((report_root / "actual-dispatch-manifest.json").read_text())
    base = manifest["accepted_full_base"]
    owned = {
        row["path"]: row
        for row in manifest["source_pin_manifest"]
        if row["role"].startswith("owned")
    }
    if len(owned) != 6:
        raise SystemExit("OWNERSHIP_MANIFEST_INVALID")

    def git(*argv):
        return subprocess.check_output(["git", *argv], cwd=root)

    commit = git("rev-parse", "--verify", args.native_commit + "^{commit}").decode().strip()
    if len(commit) != 40 or git("merge-base", base, commit).decode().strip() != base:
        raise SystemExit("NATIVE_COMMIT_NOT_DESCENDED_FROM_ACCEPTED_BASE")
    raw_names = git("diff", "--name-only", "-z", base, commit)
    paths = [p.decode() for p in raw_names.split(b"\0") if p]
    extra = [
        p for p in paths
        if p not in owned and not p.startswith(str(report_relative) + "/")
    ]
    if extra:
        raise SystemExit("OUT_OF_OWNERSHIP: " + json.dumps(extra))
    if not any(p in owned for p in paths):
        raise SystemExit("EMPTY_CODE_DELIVERY_NOT_IMPLEMENTATION")
    files = []
    bodies = {}
    for path in paths:
        pure = pathlib.PurePosixPath(path)
        if pure.is_absolute() or ".." in pure.parts:
            raise SystemExit("INVALID_PATH " + path)
        listing = git("ls-tree", commit, "--", path).decode().strip()
        if not listing:
            raise SystemExit("DELETION_NOT_ALLOWED " + path)
        mode = listing.split()[0]
        if mode not in ("100644", "100755"):
            raise SystemExit("NON_REGULAR_DELIVERY " + path)
        raw = git("show", commit + ":" + path)
        bodies[path] = raw
        files.append({
            "path": path, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
            "git_mode": mode,
        })
    before = []
    for path, pin in owned.items():
        target = root / path
        if target.is_symlink():
            raise SystemExit("LOCAL_SOURCE_SYMLINK " + path)
        if pin["state"] == "absent":
            if target.exists():
                raise SystemExit("NEW_LOCAL_SOURCE_ALREADY_EXISTS " + path)
            before.append({"path": path, "absent": True})
        else:
            raw = target.read_bytes()
            if len(raw) != pin["bytes"] or hashlib.sha256(raw).hexdigest() != pin["sha256"]:
                raise SystemExit("LOCAL_OWNED_BEFORE_PIN_CHANGED " + path)
            before.append({"path": path, "bytes": len(raw), "sha256": pin["sha256"]})
    for path in paths:
        if path in owned:
            continue
        target = root / path
        if target.is_symlink():
            raise SystemExit("LOCAL_EVIDENCE_SYMLINK " + path)
        if target.exists() and target.read_bytes() != bodies[path]:
            raise SystemExit("LOCAL_EVIDENCE_CONFLICT " + path)
    existing_bytes = sum(p.stat().st_size for p in report_root.rglob("*") if p.is_file())
    owner_new_bytes = sum(
        len(raw) for path, raw in bodies.items()
        if path not in owned and not (root / path).exists()
    )
    full_diff = git("diff", "--binary", "--full-index", "--no-ext-diff", base, commit)
    diff_path = report_root / "native-full.diff"
    receipt_path = report_root / (
        "native-root-recovery.json" if args.apply else "native-root-inspection.json"
    )
    if receipt_path.exists():
        raise SystemExit("RECOVERY_OUTPUT_ALREADY_EXISTS")
    if diff_path.exists() and diff_path.read_bytes() != full_diff:
        raise SystemExit("EXISTING_NATIVE_DIFF_CONFLICT")
    receipt = {
        "schema": "p3-c08-native-exact-source-recovery/v1",
        "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "ticket": manifest["ticket"], "native_session": "session_01WMUanK3mCk1bCHnEzaNASp",
        "base": base, "native_ref": args.native_ref, "native_commit": commit,
        "status": "APPLIED_NOT_ACCEPTED" if args.apply else "INSPECTED_NOT_APPLIED",
        "all_changed_paths": paths, "files": files, "before_pins": before,
        "full_diff": {"path": "native-full.diff", "bytes": len(full_diff),
                      "sha256": hashlib.sha256(full_diff).hexdigest()},
        "original_evidence_preserved": True, "independent_pi": "REQUIRED_NOT_YET_PERFORMED",
        "git_stage_commit_push": False, "tests_or_models_run": False,
        "formal": False, "native_web_connected": False,
        "completion_mode": "Actual native Git branch/commit and owner evidence, not unavailable session-stream readback",
    }
    receipt_bytes = (json.dumps(receipt, ensure_ascii=False, indent=2) + "\n").encode()
    projected = existing_bytes + owner_new_bytes + (
        0 if diff_path.exists() else len(full_diff)
    ) + len(receipt_bytes)
    if projected > 1048576:
        raise SystemExit("EVIDENCE_CAP_EXCEEDED: " + str(projected))
    if args.apply:
        for path, raw in bodies.items():
            target = root / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
            mode = next(x["git_mode"] for x in files if x["path"] == path)
            if mode == "100755":
                os.chmod(target, 0o755)
    if not diff_path.exists():
        diff_path.write_bytes(full_diff)
    receipt_path.write_bytes(receipt_bytes)
    print(json.dumps({"status": receipt["status"], "native_commit": commit,
                      "changed_paths": len(paths), "source_paths": sum(p in owned for p in paths),
                      "projected_report_bytes": projected, "receipt": str(receipt_path)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
