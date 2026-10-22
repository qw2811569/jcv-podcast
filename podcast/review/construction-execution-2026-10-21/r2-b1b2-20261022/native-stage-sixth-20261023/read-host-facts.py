"""Read actual Stage facts before installing native P3 acceptance inputs."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import pwd
import stat
import subprocess
import urllib.request


def observe(path):
    p = Path(path)
    if not os.path.lexists(p):
        return {"path": str(p), "exists": False}
    s = p.lstat()
    row = {"path": str(p), "exists": True, "mode": oct(stat.S_IMODE(s.st_mode)),
           "uid": s.st_uid, "gid": s.st_gid, "dev": s.st_dev, "ino": s.st_ino,
           "bytes": s.st_size, "type": "file" if stat.S_ISREG(s.st_mode) else
           "dir" if stat.S_ISDIR(s.st_mode) else "other"}
    if stat.S_ISREG(s.st_mode) and s.st_size <= 1048576:
        row["sha256"] = hashlib.sha256(p.read_bytes()).hexdigest()
    return row


def command(argv):
    r = subprocess.run(argv, capture_output=True, text=True, timeout=25)
    return {"argv": argv, "exit": r.returncode, "stdout": r.stdout, "stderr": r.stderr}


http = urllib.request.build_opener(urllib.request.ProxyHandler({}))
identity = {}
for field, path in [("instanceId", "instance/id"), ("name", "instance/name"),
                    ("project", "project/project-id")]:
    q = urllib.request.Request("http://169.254.169.254/computeMetadata/v1/" + path,
                               headers={"Metadata-Flavor": "Google"})
    with http.open(q, timeout=4) as r:
        identity[field] = r.read().decode()
assert identity == {"instanceId": "3948745368206475401", "name": "jcv-staging",
                    "project": "jcv-code-dev-20261005"}
owner = pwd.getpwnam("chenkuichen")
assert os.getuid() == owner.pw_uid > 0 and owner.pw_gid > 0
home = Path(owner.pw_dir)
repo = home / "app/jcv-podcast"
out = {"at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
       "identity": identity, "owner": {"name": owner.pw_name, "uid": owner.pw_uid,
                                          "gid": owner.pw_gid, "home": str(home)},
       "repo": observe(repo), "git": observe(repo / ".git"),
       "managerMutationsRequested": False, "productFilesChanged": False}
if repo.is_dir():
    out["physicalRepo"] = str(repo.resolve(strict=True))
    out["head"] = command(["git", "-C", str(repo), "rev-parse", "HEAD"])
    out["origin"] = command(["git", "-C", str(repo), "remote", "get-url", "origin"])
    out["targetObject"] = command(["git", "-C", str(repo), "cat-file", "-e",
                                    "ee1f967dab3a0c369d6616fac52178a30d437eaf^{commit}"])
    out["beforeRuntimeManifest"] = observe(repo / "deploy/vm-runtime-manifest.json")
    out["producerLock"] = observe(repo / "podcast/.tmp/post-close/producer.lock")
    out["marker"] = observe(repo / "podcast/data/.production-tick.lock")
out["rootAccess"] = command(["sudo", "-n", "id", "-u"])
helper = home / ".config/jcv-development/shared-context.py"
out["sharedHelper"] = observe(helper)
if helper.exists():
    out["sharedCheck"] = command(["python3", str(helper), "check"])
units = home / ".config/systemd/user"
out["unitDir"] = observe(units)
out["P3UnitFiles"] = [observe(p) for p in sorted(units.glob("jcv-podcast*"))]
out["bootstrap"] = observe("/etc/jcv-podcast/friday-bootstrap.json")
out["hostPolicy"] = observe("/etc/jcv-podcast/friday-host.json")
vfs = os.statvfs(repo if repo.exists() else home)
out["freeBytes"] = vfs.f_bavail * vfs.f_frsize
print(json.dumps(out))
