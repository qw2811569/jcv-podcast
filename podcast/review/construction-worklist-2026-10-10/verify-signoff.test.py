#!/usr/bin/env python3
"""僅用合成收據測試，不讀現行裁示或改原包。"""
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


cases = ["valid", "revise", "p2", "blocker", "duplicate", "wrong_sha",
         "missing_reviewer", "missing_artifact", "subject_drift", "artifact_drift",
         "provider_error", "result_mismatch", "codex_log_mismatch", "signoff_missing_sha"]
for optimized in (False, True):
    for case in cases:
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            shutil.copyfile(Path(__file__).with_name("verify-signoff.py"), root / "verify-signoff.py")
            (root / "WORKLIST.md").write_text("Synthetic subject\n")
            subject = sha(root / "WORKLIST.md")
            text = f"SUBJECT_SHA256={subject}\nVERDICT=ACCEPT\nBLOCKERS=0\nP2=0\n"
            reviews = {role: f"{role}.md" for role in ("claude", "codex", "pi")}
            for name in reviews.values():
                (root / name).write_text(text)
            signoff = subject + "\n5c2446e232dd3c7496317b197d97602ad968c0aab111b4df2bae0aee1e2aa55a\n"
            (root / "SIGNOFF.md").write_text("Synthetic signoff\n" if case == "signoff_missing_sha" else signoff)
            for name in ("claude.log", "codex.log"):
                (root / name).write_text("Synthetic launch\n")
            output = {"is_error": False, "subtype": "success", "result": text}
            if case == "provider_error":
                output["is_error"] = True
            if case == "result_mismatch":
                output["result"] = "different"
            (root / "claude.json").write_text(json.dumps(output))
            target = root / "codex.md"
            replacements = {"revise": ("ACCEPT", "REVISE"), "p2": ("P2=0", "P2=1"),
                            "blocker": ("BLOCKERS=0", "BLOCKERS=1"), "wrong_sha": (subject, "0" * 64)}
            if case in replacements:
                target.write_text(text.replace(*replacements[case]))
            if case == "duplicate":
                target.write_text(text + "VERDICT=ACCEPT\n")
            (root / "codex.log").write_text("wrong final" if case == "codex_log_mismatch" else target.read_text())
            manifest = {"subject_file": "WORKLIST.md", "subject_sha256": subject,
                        "reviews": reviews, "claude_json": "claude.json",
                        "launch_logs": ["claude.log", "codex.log"], "codex_log": "codex.log", "artifacts": []}
            if case == "missing_reviewer":
                del reviews["pi"]
            manifest["artifacts"] = [{"path": p.name, "sha256": sha(p)}
                                     for p in root.iterdir() if p.name != "WORKLIST.md"]
            if case == "missing_artifact":
                manifest["artifacts"] = []
            (root / "signoff-manifest.json").write_text(json.dumps(manifest))
            if case == "subject_drift":
                (root / "WORKLIST.md").write_text("drift")
            if case == "artifact_drift":
                (root / "SIGNOFF.md").write_text("drift")
            command = [sys.executable] + (["-O"] if optimized else []) + [str(root / "verify-signoff.py")]
            result = subprocess.run(command, capture_output=True, text=True)
            expected = 0 if case == "valid" else 1
            check(result.returncode == expected, f"{case}: {result.stdout} {result.stderr}")
            check(json.loads(result.stdout)["status"] == ("PASS" if expected == 0 else "FAIL"), case)
print(json.dumps({"status": "PASS", "synthetic_cases": len(cases) * 2,
                  "modes": ["normal", "-O"]}))
