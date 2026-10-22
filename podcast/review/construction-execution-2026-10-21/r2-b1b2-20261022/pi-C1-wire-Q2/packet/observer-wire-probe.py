"""Read-only real sealed observer route; keep full-native acceptance separate."""
import importlib.util,pwd,os,json,hashlib
from pathlib import Path
path=Path("/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022/scripts/friday-operator/native_systemd.py")
s=importlib.util.spec_from_file_location("native_observer_wire",path);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
raw=path.read_bytes();m._VERIFIED_BUNDLE={"native_systemd.py":raw};o=pwd.getpwuid(int(os.environ["SUDO_UID"]))
r={"tier":"actual root-owner sealed observer dispatch; read-only native bus; no full-native acceptance","sourceSha256":hashlib.sha256(raw).hexdigest(),"names":[],"noManagerMutationRequested":True}
try:
 v=m.observe_owner_units({"name":o.pw_name,"uid":o.pw_uid,"gid":o.pw_gid},o.pw_dir,[],timeout_sec=5)
 r.update(proofReturned=True,schema=v["schema"],childPid=v["pid"],calls=v["calls"])
except m.Refused as e:r.update(proofReturned=False,refusal=str(e))
r["sourceStable"]=hashlib.sha256(path.read_bytes()).hexdigest()==r["sourceSha256"]
r["wireReachedObserver"]=r.get("proofReturned",False) or r.get("refusal")=="UNIT_NOT_LOADED"
print(json.dumps(r))
