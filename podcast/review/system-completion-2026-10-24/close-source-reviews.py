#!/usr/bin/env python3
"""Root-only evidence audit; never modifies candidate source or prior reports."""
import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = Path(__file__).resolve().parent


def pin(path):
    data = path.read_bytes()
    return {"path": str(path), "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def inspect(item, base, hash_key="sha256"):
    path = Path(item["path"])
    if not path.is_absolute():
        path = base / path
    try:
        actual = pin(path)
        actual["exact"] = actual["bytes"] == item["bytes"] and actual["sha256"] == item[hash_key]
    except OSError as error:
        actual = {"path": str(path), "exact": False, "error": str(error)}
    return actual


assert subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip() == "f709ca7c283e6e49c60012bdeb39e01574895d62"
cases = [
    ("C11-pi-source-review", Path("/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r2-20261024"), "sourcePins", "sha256", "files"),
    ("C14-R4-pi-source-review", Path("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-row-retention-r4-20261024"), "sources", "sha256", "readReceipts"),
]
for dirname, candidate, sources_key, hash_key, evidence_key in cases:
    directory = EVIDENCE / dirname
    destination = directory / "root-decision.json"
    if destination.exists():
        raise SystemExit(f"refuse to overwrite root decision: {destination}")
    summary = json.loads((directory / "summary.json").read_text())
    envelope = json.loads((directory / "native-pi-envelope.json").read_text())
    manifest = json.loads((directory / "evidence-manifest.json").read_text())
    assert summary["verdict"] == "REJECT" and envelope.get("isError") is False
    if dirname.startswith("C14"):
        source_items = json.loads((directory / "source-after-pins.json").read_text())[sources_key]
    else:
        source_items = summary[sources_key]
    sources = [inspect(item, candidate, hash_key) for item in source_items]
    assert all(item["exact"] for item in sources)
    originals = [inspect(item, directory) for item in manifest[evidence_key]]
    if dirname.startswith("C14"):
        originals += [inspect(item, directory) for item in manifest["outputs"]]
    else:
        originals += [inspect(item, directory) for item in manifest["protectedInputPinLists"]]
    mismatches = [item for item in originals if not item["exact"]]
    result = {
        "at": datetime.now(timezone.utc).isoformat(),
        "decision": "REJECT_SOURCE_NOT_ADOPTED",
        "sourceAdopted": False,
        "nativeAccepted": False,
        "formalAccepted": False,
        "piTransport": {"completed": True, "isError": False, "signalSent": False},
        "candidate": str(candidate),
        "sourcePins": sources,
        "allSourcePinsExact": True,
        "originalManifestEntriesChecked": len(originals),
        "originalManifestMismatches": mismatches,
        "reportPins": [pin(directory / name) for name in ["report.md", "summary.json", "evidence-manifest.json", "native-pi-envelope.json"]],
        "repair": "fresh named narrow Cloud ticket on accepted f709 base; rejected delta only an explicit unaccepted starting point",
        "originalEvidenceOrAssertionsModified": False,
    }
    destination.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"case": dirname, "sourcePinsExact": len(sources), "evidenceEntries": len(originals), "mismatches": mismatches, "decision": result["decision"]}, ensure_ascii=False))
