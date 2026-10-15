#!/usr/bin/env python3
"""核對本列表同版簽收；不證明施工、部署或自然服務完成。"""
import hashlib
import json
import re
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify(root):
    manifest = json.loads((root / "signoff-manifest.json").read_text())
    sha = digest(root / "WORKLIST.md")
    require(sha == manifest["subject_sha256"], "subject drift")
    require(manifest["subject_file"] == "WORKLIST.md", "wrong subject")
    artifacts = manifest["artifacts"]
    require(len({a["path"] for a in artifacts}) == len(artifacts), "duplicate artifact")
    paths = {a["path"] for a in artifacts}
    reviews = manifest["reviews"]
    require(set(reviews) == {"claude", "codex", "pi"}, "missing reviewer")
    required = {"SIGNOFF.md", "verify-signoff.py", manifest["claude_json"]}
    required.update(reviews.values())
    required.update(manifest["launch_logs"])
    required.add(manifest["codex_log"])
    require(len(manifest["launch_logs"]) >= 2, "missing launch logs")
    require(required <= paths, "missing required artifact")
    for item in artifacts:
        path = (root / item["path"]).resolve()
        require(path.is_relative_to(root.resolve()), "artifact outside package")
        require(digest(path) == item["sha256"], f"artifact drift: {item['path']}")
    for role, filename in reviews.items():
        text = (root / filename).read_text()
        expected = {"SUBJECT_SHA256": sha, "VERDICT": "ACCEPT", "BLOCKERS": "0", "P2": "0"}
        for key, value in expected.items():
            found = re.findall(rf"^{key}=(.*)$", text, re.MULTILINE)
            require(found == [value], f"{role}: invalid {key}")
    output = json.loads((root / manifest["claude_json"]).read_text())
    require(output.get("is_error") is False, "Claude provider error")
    require(output.get("subtype") == "success", "Claude provider not successful")
    require(output["result"] == (root / reviews["claude"]).read_text(), "Claude result mismatch")
    codex_text = (root / reviews["codex"]).read_text().strip()
    require((root / manifest["codex_log"]).read_text().strip().endswith(codex_text), "Codex final output mismatch")
    signoff = (root / "SIGNOFF.md").read_text()
    require(sha in signoff, "signoff missing subject SHA")
    require("5c2446e232dd3c7496317b197d97602ad968c0aab111b4df2bae0aee1e2aa55a" in signoff,
            "signoff missing sealed R4 SHA")
    return {"status": "PASS", "subject_sha256": sha, "same_byte_accepts": 3,
            "independent_model_sides": 2, "scope": "worklist and dispute procedure only; no implementation authorization"}


if __name__ == "__main__":
    try:
        print(json.dumps(verify(Path(__file__).resolve().parent), ensure_ascii=False, indent=2))
    except (ValueError, OSError, KeyError, TypeError) as error:
        print(json.dumps({"status": "FAIL", "error": str(error)}, ensure_ascii=False))
        raise SystemExit(1)
