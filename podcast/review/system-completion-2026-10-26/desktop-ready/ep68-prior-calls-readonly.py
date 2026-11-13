import base64
import hashlib
import json
from pathlib import Path

root = Path("/home/chenkuichen/app/jcv-podcast/podcast/ep66")
result = {}
for name in ("published-calls.json", "frozen-calls.json", "forecast-contracts.json"):
    path = root / name
    if path.exists():
        raw = path.read_bytes()
        result[name] = {"sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw), "raw_base64": base64.b64encode(raw).decode()}
    else:
        result[name] = {"exists": False}
print(json.dumps({"root": str(root), "files": result, "writes": 0}, ensure_ascii=False))
