"""Remove only this P3 window's ephemeral public key using metadata CAS."""
import base64
import datetime
import hashlib
import json
from pathlib import Path
import re
import subprocess
import time
import urllib.request
import uuid

OUT = Path(__file__).resolve().parent
events = [json.loads(line) for line in (OUT / "staging-m1-direct-window-events.jsonl").read_text().splitlines()]
ssh = next(row for row in events if row["label"] == "read-only-ssh")
matches = re.findall(r"SHA256:([A-Za-z0-9+/]+) ", ssh["stdout"])
assert len(matches) == 1
own_fingerprint = matches[0]
token = subprocess.run(["gcloud", "auth", "print-access-token", "--account=joyce.lee@cctech-support.com"], check=True, capture_output=True, text=True).stdout.strip()
url = "https://compute.googleapis.com/compute/v1/projects/jcv-code-dev-20261005/zones/asia-east1-b/instances/jcv-staging"

def request(address, value=None):
    assert address.startswith("https://compute.googleapis.com/compute/v1/projects/jcv-code-dev-20261005/") or address.startswith("https://www.googleapis.com/compute/v1/projects/jcv-code-dev-20261005/")
    body = None if value is None else json.dumps(value).encode()
    req = urllib.request.Request(address, data=body, headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as response:
        return json.load(response)

def is_own(line):
    match = re.search(r"(?:ssh-rsa|ssh-ed25519|ecdsa-sha2-\S+)\s+([A-Za-z0-9+/=]+)", line)
    if not match:
        return False
    digest = base64.b64encode(hashlib.sha256(base64.b64decode(match[1])).digest()).decode().rstrip("=")
    return digest == own_fingerprint

before = request(url)
assert before["id"] == "3948745368206475401" and before["status"] == "TERMINATED"
items = before["metadata"]["items"]
ssh_rows = [row for row in items if row["key"] == "ssh-keys"]
assert len(ssh_rows) == 1
original_lines = ssh_rows[0]["value"].splitlines(keepends=True)
removed = [line for line in original_lines if is_own(line)]
assert len(removed) == 1
kept = [line for line in original_lines if not is_own(line)]
new_items = [dict(row, value="".join(kept)) if row["key"] == "ssh-keys" else row.copy() for row in items]
operation = request(url + "/setMetadata?requestId=" + str(uuid.uuid4()), {"fingerprint": before["metadata"]["fingerprint"], "items": new_items})
deadline = time.monotonic() + 50
while operation["status"] != "DONE" and time.monotonic() < deadline:
    time.sleep(1)
    operation = request(operation["selfLink"])
assert operation["status"] == "DONE" and not operation.get("error")
after = request(url)
assert after["id"] == before["id"] and after["status"] == "TERMINATED"
after_items = after["metadata"]["items"]
after_ssh = next(row["value"] for row in after_items if row["key"] == "ssh-keys")
assert after_ssh == "".join(kept) and not any(is_own(line) for line in after_ssh.splitlines())
non_ssh = lambda rows: {row["key"]: row["value"] for row in rows if row["key"] != "ssh-keys"}
assert non_ssh(items) == non_ssh(after_items)
ephemeral = Path(re.search(r"Your identification has been saved in (.+)", ssh["stdout"])[1]).parent
assert str(ephemeral).startswith("/dev/shm/p3-staging-m1-key-") and not ephemeral.exists()
receipt = {"at": datetime.datetime.now(datetime.timezone.utc).isoformat(), "instanceId": after["id"], "status": after["status"], "ownPublicKeyFingerprint": own_fingerprint, "removedPublicKeyLines": len(removed), "operationDone": True, "ownKeyAbsent": True, "allOtherSSHLinesPreserved": True, "allOtherMetadataPreserved": True, "ephemeralLocalKeyDirectoryRemoved": True, "otherMetadataSha256": hashlib.sha256(json.dumps(non_ssh(after_items), sort_keys=True).encode()).hexdigest()}
(OUT / "staging-m1-direct-key-cleanup.json").write_text(json.dumps(receipt, indent=2) + "\n")
(OUT / "staging-m1-direct-final-terminated.json").write_text(json.dumps({"at": receipt["at"], "id": after["id"], "name": after["name"], "status": after["status"]}, indent=2) + "\n")
print(json.dumps(receipt))
