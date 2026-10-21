"""Fail-closed native file transaction boundary.

Production trust (issuer keys, expected source subject and release approval) is
constructor-only.  The command line cannot select a trust root or executor.
"""
from __future__ import annotations
from dataclasses import dataclass, asdict
import fcntl, hashlib, hmac, json, os, stat, subprocess, time
from pathlib import Path

SCHEMA="friday-native/v1"
SOURCE_MANIFEST=Path(__file__).with_name("NATIVE-SOURCE.json")

class Refused(RuntimeError): pass
def need(value, reason):
    if not value: raise Refused(reason)
def digest(value): return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(",",":"),ensure_ascii=True).encode()).hexdigest()
def file_row(path):
    try: s=path.lstat()
    except FileNotFoundError:return None
    need(stat.S_ISREG(s.st_mode) and not path.is_symlink(),"UNSAFE_PATH")
    raw=path.read_bytes()
    return {"sha256":hashlib.sha256(raw).hexdigest(),"bytes":len(raw),"mode":stat.S_IMODE(s.st_mode),"uid":s.st_uid,"gid":s.st_gid}

@dataclass(frozen=True)
class Permit:
    schema:str; source:str; tree:str; plan:str; ci:str; release:str
    issued:int; expires:int; signatures:dict

@dataclass(frozen=True)
class Capture:
    schema:str; subject:str; head:str; tree:str; index:str; tracked:list
    dirty:list; untracked:list; ignored:list; ancestors:list; runtime:dict
    config:dict; units:dict; timers:dict; owner:dict; modes:dict; lock:dict
    source:dict

class TrustedIssuer:
    """Fixed dual-verifier. Keys are provisioned by root/Pi, never read from a plan."""
    def __init__(self, keys, *, clock=time.time):
        need(set(keys)=={"root","pi"} and all(isinstance(v,bytes) and len(v)>=32 for v in keys.values()),"TRUST_ROOT_REQUIRED")
        self._keys=dict(keys); self._clock=clock
    def issue(self, binding, ttl=300):
        now=int(self._clock()); body={"schema":SCHEMA,**binding,"issued":now,"expires":now+ttl}
        sig={n:hmac.new(k,digest(body).encode(),hashlib.sha256).hexdigest() for n,k in self._keys.items()}
        return Permit(**body,signatures=sig)
    def verify(self, permit, binding):
        need(isinstance(permit,Permit),"PERMIT_TYPE")
        body=asdict(permit); sig=body.pop("signatures")
        need(all(body.get(k)==v for k,v in {"schema":SCHEMA,**binding}.items()),"PERMIT_BINDING")
        now=int(self._clock()); need(body["issued"]<=now<=body["expires"] and body["expires"]-body["issued"]<=300,"PERMIT_EXPIRED")
        need(set(sig)==set(self._keys) and all(hmac.compare_digest(sig[n],hmac.new(k,digest(body).encode(),hashlib.sha256).hexdigest()) for n,k in self._keys.items()),"DUAL_SIGNATURE_REQUIRED")

class NativeSession:
    def __init__(self, root, *, issuer, source_subject, ci_subject, release, owner_uid=None, clock=time.time):
        self.root=Path(root).absolute(); need(self.root.resolve()==self.root and (self.root/".git").is_dir(),"ROOT_REQUIRED")
        self.issuer=issuer; self.source_subject=source_subject; self.ci_subject=ci_subject; self.release=release
        self.owner_uid=os.getuid() if owner_uid is None else owner_uid; self.clock=clock
        self._lease=None; self._capture=None; self._transactions={}
        self._verify_source()
    def _git(self,*args):
        env={k:v for k,v in os.environ.items() if not k.startswith("GIT_")}; env.update(GIT_CONFIG_NOSYSTEM="1",GIT_CONFIG_GLOBAL=os.devnull,GIT_CONFIG_SYSTEM=os.devnull,GIT_TERMINAL_PROMPT="0")
        cp=subprocess.run(("/usr/bin/git","--git-dir="+str(self.root/".git"),"--work-tree="+str(self.root),"-c","core.hooksPath=/dev/null","-c","filter.lfs.required=false",*args),cwd=self.root,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=False)
        need(cp.returncode==0,"GIT_READ_FAILED"); return cp.stdout
    def _verify_source(self):
        doc=json.loads(SOURCE_MANIFEST.read_text()); need(doc["schema"]=="friday-native-source/v1","SOURCE_SCHEMA")
        for row in doc["files"]:
            p=Path(__file__).parent/row["path"]; raw=p.read_bytes(); need(len(raw)==row["bytes"] and hashlib.sha256(raw).hexdigest()==row["sha256"],"SOURCE_DRIFT")
        need(doc["sourceManifestSha256"]==hashlib.sha256((Path(__file__).parent/"SOURCE.json").read_bytes()).hexdigest() and doc["sourceFiles"]==28,"SOURCE_PIN_DRIFT")
    def _safe(self, rel):
        need(isinstance(rel,str) and rel and not rel.startswith("/") and ".." not in Path(rel).parts,"UNSAFE_PATH")
        p=self.root/rel; need(p.resolve().is_relative_to(self.root) and not any(x.is_symlink() for x in [p,*list(p.parents)[:len(p.parents)-len(self.root.parents)]]),"UNSAFE_PATH"); return p
    def _binding(self,plan):
        return {"source":self.source_subject,"tree":self._git("rev-parse","HEAD^{tree}").decode().strip(),"plan":digest(plan),"ci":self.ci_subject,"release":self.release}
    def authorize(self, request):
        need(isinstance(request,dict) and set(request)=={"plan","permit"},"REQUEST_SCHEMA")
        binding=self._binding(request["plan"]); self.issuer.verify(request["permit"],binding); return request["permit"]
    def _lease_check(self):
        need(self._lease is not None,"LEASE_NOT_HELD")
        try: fcntl.flock(self._lease,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except OSError: raise Refused("LEASE_LOST")
    def capture_full(self):
        self._verify_source(); head=self._git("rev-parse","HEAD").decode().strip(); tree=self._git("rev-parse","HEAD^{tree}").decode().strip()
        index=hashlib.sha256((self.root/".git/index").read_bytes()).hexdigest()
        tracked=self._git("ls-files","-z").decode().split("\0")[:-1]
        status=self._git("status","--porcelain=v1","-z","--untracked-files=all").decode().split("\0")[:-1]
        ignored=self._git("ls-files","--others","--ignored","--exclude-standard","-z").decode().split("\0")[:-1]
        untracked=[x[3:] for x in status if x.startswith("?? ")]
        ancestors=[{"path":str(p),"uid":p.stat().st_uid,"gid":p.stat().st_gid,"mode":stat.S_IMODE(p.stat().st_mode)} for p in [self.root,*self.root.parents]]
        config={x:file_row(self.root/x) for x in ("deploy/vm-runtime-manifest.json","package.json")}
        runtime={x:file_row(self.root/x) for x in ("data/.production-tick.lock",)}
        source={"subject":self.source_subject,"manifest":hashlib.sha256(SOURCE_MANIFEST.read_bytes()).hexdigest()}
        cap=Capture(SCHEMA,digest({"head":head,"tree":tree,"index":index,"status":status,"ignored":ignored,"config":config,"runtime":runtime,"source":source}),head,tree,index,tracked,status,untracked,ignored,ancestors,runtime,config,{}, {},{"uid":os.getuid(),"euid":os.geteuid(),"targetUid":self.owner_uid},{x:file_row(self.root/x) for x in tracked},{"held":self._lease is not None},source)
        return cap,cap.subject
    def _acquire(self):
        p=self.root/".git/friday-native.lock"; self._lease=os.open(p,os.O_RDWR|os.O_CREAT|os.O_CLOEXEC|os.O_NOFOLLOW,0o600); fcntl.flock(self._lease,fcntl.LOCK_EX|fcntl.LOCK_NB)
    def _owner_child(self, op, tx):
        """Make each filesystem change in a kernel child with a fixed uid."""
        need(os.geteuid()==0,"ROOT_PARENT_REQUIRED")
        read_fd,write_fd=os.pipe(); pid=os.fork()
        if pid==0:
            try:
                os.close(read_fd)
                if self.owner_uid!=0:
                    os.setgroups([]); os.setgid(self.owner_uid); os.setuid(self.owner_uid)
                need(os.geteuid()==self.owner_uid,"OWNER_CHILD_REQUIRED")
                p=self._safe(op["path"])
                if "content" in op:
                    raw=op["content"].encode(); p.parent.mkdir(parents=True,exist_ok=True); tmp=p.with_name("."+p.name+"."+tx); tmp.write_bytes(raw); os.chmod(tmp,op["mode"]); os.replace(tmp,p)
                else: need(op["delete"] is True,"OP_SCHEMA"); p.unlink(missing_ok=True)
                os.write(write_fd,b"OK")
            except BaseException as error: os.write(write_fd,("ERR:"+str(error)).encode()[:4096])
            finally: os.close(write_fd); os._exit(0)
        os.close(write_fd); message=os.read(read_fd,4096); os.close(read_fd); _,status=os.waitpid(pid,0)
        need(os.WIFEXITED(status) and message==b"OK","OWNER_CHILD_FAILED:"+message.decode(errors="replace"))
    def execute(self, request):
        permit=self.authorize(request); plan=request["plan"]; need(set(plan)=={"operations"},"PLAN_SCHEMA")
        self._acquire(); before,_=self.capture_full(); self._capture=before; self._lease_check()
        records=[]; tx=digest({"permit":asdict(permit),"pid":os.getpid(),"time":int(self.clock())})
        try:
            for op in plan["operations"]:
                need(set(op) in ({"path","content","mode"},{"path","delete"}),"OP_SCHEMA"); p=self._safe(op["path"]); old=None if not p.exists() else p.read_bytes(); oldrow=file_row(p)
                self._owner_child(op,tx)
                records.append({"path":op["path"],"old":None if old is None else old.hex(),"oldrow":oldrow,"newrow":file_row(p)})
                self._lease_check(); now,_=self.capture_full(); need(now.head==before.head and now.index==before.index and now.source==before.source,"PHASE_BARRIER_DRIFT")
            transaction={"records":records,"subject":before.subject}
            journal=self.root/".git"/("friday-native-"+tx+".json")
            encoded=json.dumps(transaction,sort_keys=True,separators=(",",":")).encode()
            need(journal.parent.stat().st_dev==self.root.stat().st_dev and len(encoded)<16*1024*1024,"BACKUP_CAPACITY")
            fd=os.open(journal,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_CLOEXEC|os.O_NOFOLLOW,0o600)
            try: os.write(fd,encoded); os.fsync(fd)
            finally: os.close(fd)
            need(journal.read_bytes()==encoded,"BACKUP_READBACK")
            self._transactions[tx]=transaction; return {"status":"COMMITTED","transaction":tx,"subject":before.subject}
        except BaseException:
            self._rollback(records); raise
        finally:
            if self._lease is not None: os.close(self._lease); self._lease=None
    def _rollback(self,records):
        for rec in reversed(records):
            p=self._safe(rec["path"]); need(file_row(p)==rec["newrow"],"ROLLBACK_CAS_REFUSED")
            if rec["old"] is None:p.unlink(missing_ok=True)
            else:
                tmp=p.with_name("."+p.name+".restore"); tmp.write_bytes(bytes.fromhex(rec["old"])); os.chmod(tmp,rec["oldrow"]["mode"]); os.replace(tmp,p)
    def restore(self, transaction_ref):
        need(isinstance(transaction_ref,str) and len(transaction_ref)==64 and all(c in "0123456789abcdef" for c in transaction_ref),"TRANSACTION_UNKNOWN")
        journal=self.root/".git"/("friday-native-"+transaction_ref+".json")
        if transaction_ref not in self._transactions:
            need(file_row(journal) is not None and journal.stat().st_uid==0 and stat.S_IMODE(journal.stat().st_mode)==0o600,"TRANSACTION_UNKNOWN")
            self._transactions[transaction_ref]=json.loads(journal.read_text())
        self._acquire()
        try:self._lease_check(); self._rollback(self._transactions[transaction_ref]["records"]); del self._transactions[transaction_ref]; journal.unlink(); return {"status":"RESTORED","transaction":transaction_ref}
        finally:os.close(self._lease);self._lease=None
