import base64
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen

base = "http://metadata.google.internal/computeMetadata/v1/"
def metadata(key):
    with urlopen(Request(base + key, headers={"Metadata-Flavor": "Google"}), timeout=5) as response:
        return response.read().decode()

identity = {key: metadata(key) for key in ("instance/name", "instance/id", "project/project-id")}
assert identity["instance/name"] == "jcv-dev"
assert identity["project/project-id"] == "jcv-dev-joyce-20260605"
path = Path("/home/chenkuichen/app/jcv-podcast/podcast/episode-registry.json")
raw = path.read_bytes()
registry = json.loads(raw)
print(json.dumps({"identity": identity, "path": str(path), "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw), "ep68": registry.get("episodes", {}).get("ep68"), "raw_base64": base64.b64encode(raw).decode(), "writes": 0}, ensure_ascii=False))
