#!/usr/bin/env python3
"""Sealed narrow deployment; no operation at import. Native entry refuses other hosts.
Based on sat-2f7dde62-r7's atomic files, inventory, observation and phase model.
No units/config/data installation, no service stop, no automatic retry or lock removal.
JP-105: a new attempt beside the kept p3-120da3cd-v9 (ROLLBACK_FAILED) history, closure decided at preflight.
"""
import sys
sys.dont_write_bytecode = True
import argparse, contextlib, datetime, errno, fcntl, hashlib, importlib.util, io, json, os
import grp, pathlib, pwd, re, shlex, socket, stat, subprocess, tarfile, time, urllib.request
P = pathlib.Path
HERE = P(__file__).resolve().parent
# JP-107: the shared deploy lock tools are sealed inside the package (shared-deploy-lock/); in the repo they live beside it.
SHARED = HERE/'shared-deploy-lock' if (HERE/'shared-deploy-lock').is_dir() else HERE.parent/'shared-deploy-lock'
SHARED_FILES = ('deploy-staged.mjs', 'reaper.py', 'lockcheck.py', 'fence.py')
# JP-107: the retained-entry id of this controller in the owner-anchored registry (recovery hints point at it).
CONTROLLER_ENTRY = 'jcv-podcast-v9r2-controller'
COMMON_LOCK_REL = 'podcast/data/.production-tick.lock'
ATTEMPT = 'p3-120da3cd-v9r2'
# JP-105: earlier attempts stay as history in deploy-backups. Never written, moved, unlocked or resumed here;
# each must still be in exactly this terminal state, its command lock is held (no create, no write) for every
# command and its whole tree must not change while this attempt runs.
# controller_sha256: the exact executable whose lock contract (<attempt>.command.lock in deploy-backups) was verified
# offline against this package (JP-105 drill); any copy of that attempt's package must be these exact bytes.
PRIOR_ATTEMPTS = {'p3-120da3cd-v9':{'status':'ROLLBACK_FAILED','seal_sha256':'88d2ddaca5438c8eb2050e0112f9d0d023191fd604e93b9aec2ce51d086db09e',
                                    'controller_sha256':'7eea225ad73eea24b2420b91262ca168565b0fd6746b1b22d98d343e8436f6f4'}}
POLICY = 'runtime-external-inputs.json'
# JP-105 r1: timer fields a release (or any) tick changes; compared between preflight and the moment before stopping.
TICK_KEYS = ('ActiveState','NextElapseUSecRealtime','LastTriggerUSec','TimersMonotonic','TimersCalendar')
# Forward actions run only inside one `session` process that holds every lock from backup to resume or rollback end.
SESSION_ACTIONS = ('backup','quiesce','install','verify','resume')
BASE = '2f7dde62532a54758a7dd4c31fc6d61fd06f42a7'
BASE_MANIFEST = 'ae2d1ed68d8f706e2bb7718d4e3a02616308adbceda356a03698acc73ccea8e4'
BASE_CONFIG = '5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5'
TARGET = '120da3cd7ae0771099fe41a37d108ab40c14403a'
TARGET_MANIFEST = '9914ccf31bfeb255fbc5e2d9f24411b2db1e68f0c0e15a255f2adfbd0adc3665'
# Exact entry counts per sealed manifest (BASE 465, TARGET 479); archive = TARGET files + manifest.
MANIFEST_COUNTS = {BASE_MANIFEST:465, TARGET_MANIFEST:479}
ARCHIVE_ENTRIES = 480
# Exactly TARGET manifest minus BASE manifest; sealed.
NEW_FILES = (
    'deploy/postrecord-drive.example.json',
    'deploy/systemd-user-formal/jcv-podcast-transcript-drive.service',
    'deploy/systemd-user-formal/jcv-podcast-transcript-drive.timer',
    'deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.service',
    'deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.timer',
    'podcast/tools/lib/feed-status.py',
    'podcast/tools/lib/transcript-drive-adapter.py',
    'podcast/tools/lib/twse-holiday-calendar.mjs',
    'podcast/tools/lib/twse-holiday-schedule/holidaySchedule-2026.json',
    'podcast/tools/prepare-tuesday-scorecard.mjs',
    'podcast/tools/run-postrecord-drive.py',
    'podcast/tools/run-tuesday-scorecard-notion.py',
    'podcast/tools/run-tuesday-scorecard-tick.py',
    'podcast/tools/sync-tuesday-scorecard-notion.mjs',
)
IDENTITY = {'instance/name':'jcv-dev','instance/id':'6713727124463636319','project/project-id':'jcv-dev-joyce-20260605'}
LANES = ['recording-preflight','postclose','release','biaotai-preview','mainline-deadline']
PINS = ['PODCAST_VM_MANIFEST_SHA256','PODCAST_VM_CONFIG_SHA256']
PHASES = {'BACKED_UP','DRAINING','DRAINED','INSTALLING','INSTALLED','VERIFIED','RESUMING','DEPLOYED_VERIFIED','ROLLBACK_DRAINING','ROLLBACK_READY','RESTORING','ROLLED_BACK','ROLLBACK_FAILED','STOPPED','RESUMING_UNCHANGED','RESUMED_UNCHANGED'}
PROPS = 'Id,LoadState,ActiveState,SubState,UnitFileState,FragmentPath,DropInPaths,MainPID,ControlPID,Triggers,NextElapseUSecRealtime,TimersCalendar,TimersMonotonic,LastTriggerUSec'


def need(value, reason):
    if not value: raise RuntimeError(reason)
def sha(raw): return hashlib.sha256(raw).hexdigest()
def digest(path): return sha(P(path).read_bytes())
def load(path): return json.loads(P(path).read_bytes())
def raw_json(v): return (json.dumps(v,ensure_ascii=False,indent=2)+'\n').encode()
def readable(path):
    """No content in receipts: test access and actually read even if access says no."""
    p=P(path);row={'path':str(p),'uid':None,'gid':None,'mode':None}
    try:
        st=p.stat();row.update(uid=st.st_uid,gid=st.st_gid,mode=oct(stat.S_IMODE(st.st_mode)))
        need(stat.S_ISREG(st.st_mode),'READ_REQUIRES_REGULAR_FILE')
        row['access_r_ok']=os.access(p,os.R_OK)
        try:
            with p.open('rb') as f:f.read(1)
            row['read_1_byte']=True
        except OSError as e:row.update(read_1_byte=False,error=str(e))
        row['readable']=row['access_r_ok'] and row['read_1_byte']
        if not row['readable']:row.setdefault('error','R_OK_DENIED')
    except (OSError,RuntimeError) as e:row.update(readable=False,error=str(e))
    return row

def link_row(path):
    """JP-70: a protected symlink is metadata only. record() keeps kind/target via lstat+readlink and never
    reads through it, so preflight must not follow it either (dir targets and loops are not reads)."""
    p=P(path);row={'path':str(p),'uid':None,'gid':None,'mode':None,'kind':'symlink','follow':False}
    try:
        st=p.lstat();need(stat.S_ISLNK(st.st_mode),'SYMLINK_REQUIRED')
        row.update(uid=st.st_uid,gid=st.st_gid,mode=oct(stat.S_IMODE(st.st_mode)),target=os.readlink(p),readable=True)
    except (OSError,RuntimeError) as e:row.update(readable=False,error=str(e))
    return row

def owner_text(uid,gid):
    try:user=pwd.getpwuid(uid).pw_name
    except KeyError:user=str(uid)
    try:group=grp.getgrgid(gid).gr_name
    except KeyError:group=str(gid)
    return user+':'+group
def nearest_dir(path):
    """Closest ancestor we can see: where a later mkdir(parents=True) needs write permission. Never raises:
    below a directory we may not enter, lexists is False and the answer is that directory itself."""
    p=P(path)
    while not os.path.lexists(p):p=p.parent
    return p
def writable_dir(path,phases,files):
    """JP-75: can this user really create and remove a file here, as atomic() and rollback unlink do?
    Reports only (no chown/chmod/sudo). The probe file never outlives this call."""
    p=P(path);probe=p/('.'+ATTEMPT+'.'+os.urandom(8).hex()+'.probe');made=False
    row={'path':str(p),'required':'dir_write','phases':phases,'files':files,'uid':None,'gid':None,'owner':None,'mode':None,
         'access_w_ok':False,'probe_create_remove':False,'writable':False}
    try:
        safe(p);st=p.stat();mode=stat.S_IMODE(st.st_mode)
        row.update(uid=st.st_uid,gid=st.st_gid,owner=owner_text(st.st_uid,st.st_gid),mode=oct(mode))
        need(stat.S_ISDIR(st.st_mode),'DIR_REQUIRED')
        # Advice for the owner, smallest form: this directory only, never -R.
        fix=[shlex.join(['sudo','chown',owner_text(os.geteuid(),os.getegid()),str(p)])] if st.st_uid!=os.geteuid() else []
        if mode&0o700!=0o700:fix.append(shlex.join(['chmod','u+rwx',str(p)]))
        row['access_w_ok']=os.access(p,os.R_OK|os.W_OK|os.X_OK)
        try:
            # Try for real even if access says no (as readable() does): the errno is the reason shown.
            try:
                fd=os.open(probe,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600);made=True
                try:os.write(fd,b'0');os.fsync(fd)
                finally:os.close(fd)
            finally:
                if made:os.unlink(probe);made=False
            fd=os.open(p,os.O_DIRECTORY)
            try:os.fsync(fd)
            finally:os.close(fd)
            row['probe_create_remove']=True;need(row['access_w_ok'],'W_OK_DENIED');row['writable']=True
        except (OSError,RuntimeError) as e:
            # Ownership or mode advice only for a permission refusal, never for a full disk or a read-only mount.
            denied=not isinstance(e,OSError) or e.errno in (errno.EACCES,errno.EPERM)
            row.update(error='DIR_NOT_WRITABLE '+row['owner']+' '+row['mode']+' '+(getattr(e,'strerror',None) or str(e)),fix=fix if denied else [])
            if made:row['leftover_probe']=str(probe)
    except (OSError,RuntimeError) as e:row['error']=str(e)
    return row

class PreflightBlocked(RuntimeError):
    def __init__(self,report):self.report=report;super().__init__('PREFLIGHT_READABILITY_BLOCKED')
def safe(path):
    p=P(path);need(p.is_absolute() and '..' not in p.parts and not p.is_symlink() and not any(x.is_symlink() for x in p.parents),'UNSAFE_PATH');return p

def atomic(path, raw, mode=0o600):
    p=safe(path);p.parent.mkdir(parents=True,exist_ok=True)
    temp=p.with_name(p.name+'.'+ATTEMPT+'.'+os.urandom(8).hex()+'.pending')
    with temp.open('xb') as f:
        os.fchmod(f.fileno(),mode);f.write(raw);f.flush();os.fsync(f.fileno())
    os.replace(temp,p)
    fd=os.open(p.parent,os.O_DIRECTORY)
    try: os.fsync(fd)
    finally: os.close(fd)

def record(path):
    p=P(path);safe(p.parent)
    if not p.exists() and not p.is_symlink(): return {'kind':'absent'}
    st=p.lstat();v={'mode':stat.S_IMODE(st.st_mode),'uid':st.st_uid,'gid':st.st_gid}
    if p.is_symlink(): return {**v,'kind':'link','target':os.readlink(p)}
    need(stat.S_ISREG(st.st_mode) and st.st_nlink==1,'REGULAR_SINGLE_LINK_REQUIRED')
    return {**v,'kind':'file','sha256':digest(p)}

def pins(text):
    result={}
    for key in PINS:
        vals=re.findall(r'(?<![A-Za-z0-9_])'+key+r'=([a-f0-9]{64})(?![a-f0-9])',text)
        need(len(vals)==1,'PIN_COUNT_'+key);result[key]=vals[0]
    return result

def checked_manifest(root, expected):
    p=safe(root/'deploy/vm-runtime-manifest.json');need(digest(p)==expected,'MANIFEST_SEAL_MISMATCH')
    m=load(p);need(m.get('schema')=='podcast-vm-runtime/v1' and len(m.get('files',[]))==MANIFEST_COUNTS.get(expected),'MANIFEST_COUNT_SCHEMA')
    paths=set()
    for row in m['files']:
        rel=row['path'];need(isinstance(rel,str) and not P(rel).is_absolute() and all(x not in ('','.','..') for x in rel.split('/')) and rel not in paths,'MANIFEST_PATH')
        paths.add(rel);q=safe(root/rel);need(q.is_file() and digest(q)==row['sha256'],'SOURCE_DRIFT '+rel)
    return m


def runtime_state_rows(root):
    """JP-105: exact runtime receipts the sealed policy names as host data. Accepted only absent, or a regular
    single-link file whose existing parents below the root are real directories. lstat only: never followed or read."""
    policy=load(HERE/POLICY);state=policy.get('runtime_state',{}).get('paths',{})
    need(set(state)<=set(policy.get('paths',[])),'POLICY_RUNTIME_STATE_NOT_MANAGED')
    rows=[]
    for rel in sorted(state):
        need(not P(rel).is_absolute() and all(x not in ('','.','..') for x in rel.split('/')),'POLICY_RUNTIME_STATE_PATH')
        p=P(root)/rel;row={'path':str(p),'kind':None}
        try:
            parent=P(root)
            for part in P(rel).parent.parts:
                parent=parent/part
                if not os.path.lexists(parent):break
                need(stat.S_ISDIR(parent.lstat().st_mode),'RUNTIME_STATE_PARENT_NOT_DIR '+str(parent))
            if not os.path.lexists(p):row['kind']='absent'
            else:
                st=p.lstat();row.update(mode=oct(stat.S_IMODE(st.st_mode)),uid=st.st_uid,gid=st.st_gid,nlink=st.st_nlink)
                row['kind']='file' if stat.S_ISREG(st.st_mode) else 'symlink' if stat.S_ISLNK(st.st_mode) else 'dir' if stat.S_ISDIR(st.st_mode) else 'other'
                need(row['kind']=='file','RUNTIME_STATE_NOT_REGULAR '+row['kind'])
                need(st.st_nlink==1,'RUNTIME_STATE_MULTI_LINK')
            row['ok']=True
        except (OSError,RuntimeError) as e:row.update(ok=False,error=str(e))
        rows.append(row)
    return rows

def tree_fingerprint(top):
    """JP-105: metadata and bytes of a kept attempt; symlinks recorded, never followed."""
    top=P(top);out={}
    for parent,dirs,files in os.walk(top,followlinks=False):
        for name in sorted(dirs+files):
            p=P(parent)/name;st=p.lstat();rel=str(p.relative_to(top))
            row={'mode':stat.S_IMODE(st.st_mode),'uid':st.st_uid,'gid':st.st_gid}
            if stat.S_ISLNK(st.st_mode):row.update(kind='link',target=os.readlink(p))
            elif stat.S_ISDIR(st.st_mode):row['kind']='dir'
            elif stat.S_ISREG(st.st_mode):row.update(kind='file',size=st.st_size,nlink=st.st_nlink,sha256=digest(p))
            else:row['kind']='other'
            out[rel]=row
    return out

def package_identity(attempt):
    """Expected (seal, controller.py) SHA256 for a package of this attempt; None when the attempt is not sealed here."""
    if attempt==ATTEMPT:return digest(HERE/'seal.json'),digest(HERE/'controller.py')
    want=PRIOR_ATTEMPTS.get(attempt)
    return (want['seal_sha256'],want['controller_sha256']) if want else None

def sealed_packages(b):
    """JP-105 r2: every controller package on the host's package locations and every copy kept in deploy-backups must
    be byte-identical (seal.json and the executable controller.py) to this package or a sealed prior package, i.e. an
    entrypoint whose lock contract is known and whose lock this process holds. Anything else is refused, not watched."""
    found=[]
    dirs={x.parent for top in b.package_roots() for x in P(top).glob('*/controller/controller.py')}
    dirs|={x.parent for top in b.package_roots() for x in P(top).glob('*/controller/seal.json')}
    dirs|={x.parent for x in b.backup.parent.glob('*/seal.json')}|{x.parent for x in b.backup.parent.glob('*/controller.py')}
    for d in sorted(dirs):
        seal,code=d/'seal.json',d/'controller.py'
        try:
            need(seal.is_file() and not seal.is_symlink() and code.is_file() and not code.is_symlink(),'missing')
            attempt=load(seal).get('attempt');want=package_identity(attempt)
            need(want is not None,'attempt')
            need((digest(seal),digest(code))==want,'bytes')
        except (OSError,ValueError,RuntimeError,AttributeError) as e:
            raise RuntimeError('CONTROLLER_PACKAGE_IDENTITY '+str(d)+' '+str(e))
        found.append([str(d),attempt])
    return found

class PeerLocks:
    """JP-105: a different attempt ID never means a different lock domain. Every other attempt's existing command lock
    is held (opened read-only: no create, no byte written) for as long as this object lives; acquire() is repeated at
    each recovery check so a lock file created later is taken too. Any other controller.py process or an unsealed
    controller package refuses."""
    def __init__(self,b):self.b=b;self.fds={}
    def acquire(self):
        d=self.b.backup.parent
        names=sorted(x for x in os.listdir(d) if x.endswith('.command.lock') and x!=ATTEMPT+'.command.lock')
        for prior in PRIOR_ATTEMPTS:need(prior+'.command.lock' in names,'PRIOR_LOCK_MISSING '+prior)
        for name in names:
            p=d/name;st=p.lstat();need(stat.S_ISREG(st.st_mode),'PEER_LOCK_TYPE '+name)
            if name in self.fds:
                need(os.fstat(self.fds[name]).st_ino==st.st_ino,'PEER_LOCK_CHANGED '+name);continue
            fd=os.open(p,os.O_RDONLY|os.O_NOFOLLOW)
            try:fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:os.close(fd);raise RuntimeError('PEER_ATTEMPT_LOCK_HELD '+name)
            self.fds[name]=fd
            need(os.fstat(fd).st_ino==st.st_ino==p.lstat().st_ino,'PEER_LOCK_CHANGED '+name)
        live=self.b.controllers();need(not live,'CONTROLLER_PROCESS_PRESENT '+' '.join(map(str,live)))
        sealed_packages(self.b)
        return names
    def close(self):
        for fd in self.fds.values():os.close(fd)
        self.fds={}

@contextlib.contextmanager
def peer_locks(b):
    holder=PeerLocks(b)
    try:holder.acquire();yield holder
    finally:holder.close()

def sealed_lockcheck():
    """JP-107: lockcheck.py executed only from bytes equal to this package's sealed artifact (seal.json in HERE);
    never imported from an unverified path, and refused outside a sealed package."""
    seal=load(HERE/'seal.json');rel='shared-deploy-lock/lockcheck.py'
    need(SHARED==HERE/'shared-deploy-lock' and rel in seal.get('artifacts',{}),'SEALED_LOCKCHECK_REQUIRED')
    fd=os.open(HERE/rel,os.O_RDONLY|os.O_NOFOLLOW)
    try:data=b''.join(iter(lambda:os.read(fd,1<<16),b''))
    finally:os.close(fd)
    need(sha(data)==seal['artifacts'][rel],'PACKAGE_DRIFT '+rel)
    mod=type(sys)('jp107_lockcheck');exec(compile(data,str(HERE/rel),'exec'),mod.__dict__);return mod

ANCHOR_DIR='/etc/jcv-podcast/jp107-anchor.d'

def anchor_approves(registry_sha,seal_sha):
    """JP-107 r3: the root-written trust anchor, checked by this file's own code before any other package file runs:
    every path component and the anchor file root-owned and not group/other writable, regular single link, read
    without following links; it must name exactly this registry digest and this seal.json digest."""
    path=P('/')
    for part in P(ANCHOR_DIR).parts[1:]:
        path=path/part;st=os.lstat(path)
        need(stat.S_ISDIR(st.st_mode) and st.st_uid==0 and not st.st_mode&0o022,'ANCHOR_DIR_NOT_ROOT_OWNED '+str(path))
    need(re.fullmatch('[0-9a-f]{64}',registry_sha) is not None,'REGISTRY_DIGEST_INVALID')
    f=P(ANCHOR_DIR)/(registry_sha+'.json')
    try:st=os.lstat(f)
    except FileNotFoundError:raise RuntimeError('REGISTRY_NOT_ANCHORED')
    need(stat.S_ISREG(st.st_mode) and st.st_uid==0 and not st.st_mode&0o022 and st.st_nlink==1,'ANCHOR_FILE_NOT_ROOT_OWNED')
    fd=os.open(f,os.O_RDONLY|os.O_NOFOLLOW)
    try:
        need((os.fstat(fd).st_dev,os.fstat(fd).st_ino)==(st.st_dev,st.st_ino),'ANCHOR_CHANGED');data=json.loads(os.read(fd,1<<16))
    finally:os.close(fd)
    need(data.get('schema')=='jp107-trust-anchor/v1' and data.get('registry_sha256')==registry_sha,'ANCHOR_CONTENT')
    need(data.get('controller_seal_sha256')==seal_sha,'ANCHOR_SEAL_MISMATCH')
    return data

def js_safe_integer(v):
    """Number.isSafeInteger() of the value JSON.parse would give the wrapper: bool is not a number; an integral
    float (1000.0) is; only |v| <= 2**53-1 is safe (JSON.parse turns larger integers into unsafe floats)."""
    if isinstance(v,bool) or not isinstance(v,(int,float)):return False
    if isinstance(v,float) and not v.is_integer():return False
    return abs(v)<=2**53-1

def root_owned_chain(path):
    cur=P('/')
    parts=P(os.path.realpath(path)).parts[1:]
    for i,part in enumerate(parts):
        cur=cur/part;st=os.lstat(cur);last=i==len(parts)-1
        ok=(stat.S_ISREG(st.st_mode) and st.st_nlink==1) if last else stat.S_ISDIR(st.st_mode)
        if not ok or st.st_uid!=0 or st.st_mode&0o022:return False
    return True

def anchored_registry(env=os.environ):
    """(realpath, digest, parsed) of the registry the wrapper ran, approved by the anchor for this package's seal."""
    registry=env.get('JCV_SHARED_DEPLOY_REGISTRY')
    need(bool(registry) and P(registry).is_absolute(),'REGISTRY_LOCATION_REQUIRED')
    real=os.path.realpath(registry);fd=os.open(real,os.O_RDONLY|os.O_NOFOLLOW)
    try:data=b''.join(iter(lambda:os.read(fd,1<<16),b''))
    finally:os.close(fd)
    anchor_approves(sha(data),digest(HERE/'seal.json'))
    return real,sha(data),json.loads(data)

def authorize(env=os.environ):
    """JP-107: before any write and before any other package file runs: (1) the root-written anchor approves the
    registry the wrapper ran together with this package's seal.json (checked by controller.py itself), (2) every
    sealed artifact matches, (3) only then lockcheck.py may run (from its verified bytes)."""
    real,registry_sha,_=anchored_registry(env)
    seal=load(HERE/'seal.json')
    for rel,h in seal['artifacts'].items():need(digest(safe(HERE/rel))==h,'PACKAGE_DRIFT '+rel)
    # JP-107 r6: the owner-approved install premise (11/28 23:5x): every component from / to each sealed file is
    # root-owned and not group/other writable.  Enforced before any write.
    for rel in ['seal.json',*seal['artifacts']]:need(root_owned_chain(HERE/rel),'PACKAGE_NOT_ROOT_OWNED_INSTALL '+rel)
    return {'registry':real,'registry_sha256':registry_sha,'controller_seal_sha256':digest(HERE/'seal.json'),
            'install_root_owned':all(root_owned_chain(HERE/rel) for rel in ['seal.json',*seal['artifacts']])}

def shared_lock(root):
    """JP-107: (proof, chain).  proof is lockcheck.held_by_ancestor for the sealed deploy-staged.mjs; chain is the
    set of our ancestors from the parent up to and including that holder (wrapper and reaper), empty otherwise.
    Only this verified chain is ever excluded from the process checks below."""
    # The holder must be the sealed wrapper running exactly this operation: anchored node, the anchored registry,
    # this controller's entry and this process's own arguments (JP-107 r3).  Without an anchored registry nothing
    # can be bound, so a present lock is never accepted as ours.
    # lockcheck.py itself only runs after the anchor approved this package's seal.
    try:real,registry_sha,reg=anchored_registry()
    except (RuntimeError,OSError,ValueError) as e:return {'status':'UNPROVEN','reason':'NOT_ANCHORED '+str(e)},frozenset()
    need(isinstance(reg.get('node'),str) and P(reg['node']).is_absolute(),'REGISTRY_NODE_REQUIRED')
    mod=sealed_lockcheck()
    entry=next((e for e in reg.get('retained',[]) if e.get('id')==CONTROLLER_ENTRY),None)
    if entry is None:return {'status':'UNPROVEN','reason':'CONTROLLER_ENTRY_NOT_IN_REGISTRY'},frozenset()
    need(re.fullmatch('[0-9a-f]{64}',str(reg.get('node_sha256',''))) is not None,'REGISTRY_NODE_SHA256_REQUIRED')
    seal=load(HERE/'seal.json')
    expect={'node':os.path.realpath(reg['node']),'node_sha256':reg['node_sha256'],'registry':real,'entries':{CONTROLLER_ENTRY},'args':sys.argv[1:],
            'allowed_args':entry.get('allowed_args',[[]]),'registry_sha256':registry_sha,'wrapper_sha256':seal['artifacts']['shared-deploy-lock/deploy-staged.mjs']}
    proof=mod.held_by_ancestor(str(root),os.path.realpath(SHARED/'deploy-staged.mjs'),expect)
    if proof['status']!='HELD_BY_ANCESTOR':return proof,frozenset()
    up=mod.ancestors();return proof,frozenset(up[:up.index(proof['holder_pid'])+1])

def controller_processes(exclude=frozenset()):
    """JP-105: every other python process running a controller.py (any package, any attempt).
    JP-107: except our own verified lock-holder chain (the reaper's argv names this controller.py)."""
    found=[]
    for p in P('/proc').iterdir():
        if not p.name.isdecimal() or int(p.name)==os.getpid() or int(p.name) in exclude:continue
        try:args=[v.decode(errors='replace') for v in (p/'cmdline').read_bytes().split(b'\0') if v]
        except (FileNotFoundError,ProcessLookupError):continue
        except PermissionError:raise RuntimeError('PROCESS_VISIBILITY_UNKNOWN')
        if args and P(args[0]).name.startswith('python') and any(P(v).name=='controller.py' for v in args[1:]):found.append(int(p.name))
    return sorted(found)

def holder_processes(exclude=frozenset()):
    # JP-107: our own verified lock-holder chain (deploy-staged.mjs matches the pattern) is not a holder;
    # its other descendants are only counted when they match on their own.
    rows={};anchors=set()
    pattern=r'(?:run-temporary-vm-lane\.mjs|podcast-recording-preflight\.mjs|podcast-biaotai-preview\.mjs|run-podcast-[\w-]+\.mjs|run-research-mainline[\w-]*\.mjs|(?:run-(?:postrecord-transcript|drive-receive-tick)|receive-drive-drafts|discover-drive-deliveries|voice-lexicon-candidates)\.py|(?:sync-(?:transcript-to-notion|staged-recording-notion)|postrecord-boundary|deploy-staged|build-transcript[\w-]*)\.mjs|transcribe\.py|post-close-trigger\.sh|podcast-[\w-]+-trigger\.sh)'
    for p in P('/proc').iterdir():
        if not p.name.isdecimal() or int(p.name)==os.getpid(): continue
        try:
            args=[v.decode(errors='replace') for v in (p/'cmdline').read_bytes().split(b'\0') if v]
            text=(p/'stat').read_text();parent=int(text[text.rindex(')')+2:].split()[1]);rows[int(p.name)]=parent
            if int(p.name) not in exclude and args and P(args[0]).name in ('node','python','python3','python3.12','bash','sh') and any(not re.search(r'\s',v) and re.fullmatch(pattern,P(v).name) for v in args[1:]):anchors.add(int(p.name))
        except (FileNotFoundError,ProcessLookupError): continue
        except PermissionError: raise RuntimeError('PROCESS_VISIBILITY_UNKNOWN')
    while True:
        children={pid for pid,parent in rows.items() if parent in anchors and pid not in exclude}
        if children<=anchors: return sorted(anchors)
        anchors|=children


class Native:
    def __init__(self):
        self.home=P('/home/chenkuichen');self.root=self.home/'app/jcv-podcast';self.conf=self.home/'.config/jcv-podcast';self.units=self.home/'.config/systemd/user'
        self.backup=self.home/'.local/state/jcv-podcast/deploy-backups'/ATTEMPT
        self.node=self.home/'.local/share/node-v24.13.1-linux-x64/bin/node'
        self.env={'HOME':str(self.home),'PATH':str(self.node.parent)+':/usr/bin:/bin','TZ':'Asia/Taipei','PYTHONDONTWRITEBYTECODE':'1','GIT_OPTIONAL_LOCKS':'0','XDG_RUNTIME_DIR':'/run/user/'+str(os.getuid()),'DBUS_SESSION_BUS_ADDRESS':'unix:path=/run/user/'+str(os.getuid())+'/bus','PODCAST_DISABLE_DESKTOP_ALERT':'1','PODCAST_DISABLE_TELEGRAM_ALERT':'1'}
    def run(self,args,env=None):
        r=subprocess.run(list(map(str,args)),cwd=self.root,env={**self.env,**(env or {})},capture_output=True,text=True,timeout=60)
        need(r.returncode==0,'COMMAND_FAILED '+P(str(args[0])).name+' exit='+str(r.returncode))
        return r.stdout
    def ctl(self,*args): return self.run(['systemctl','--user',*args])
    def guard(self):
        need(os.geteuid()!=0 and P.home()==self.home and socket.gethostname().split('.')[0]=='jcv-dev','FORMAL_USER_HOST_REQUIRED')
        identity={}
        for k in IDENTITY:
            req=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+k,headers={'Metadata-Flavor':'Google'})
            with urllib.request.urlopen(req,timeout=4) as f:identity[k]=f.read().decode()
        need(identity==IDENTITY,'FORMAL_IDENTITY_REQUIRED')
        shared=json.loads(self.run(['/usr/bin/python3','-B',self.home/'.config/jcv-development/shared-context.py','check']))
        need(shared['status']=='PASS','SHARED_CONTEXT_NOT_PASS');return {'identity':identity,'shared':shared}
    def snapshot(self):
        names=set()
        for cmd in [('list-unit-files','--no-legend','--plain','--no-pager','jcv-podcast*'),('list-units','--all','--no-legend','--plain','--no-pager','jcv-podcast*')]:
            for line in self.ctl(*cmd).splitlines():
                tokens=line.split();name=tokens[0] if tokens else ''
                if name=='●' and len(tokens)>1:name=tokens[1]
                if re.fullmatch(r'jcv-podcast[^\s]*\.(?:timer|service)',name):names.add(name)
        names|={'jcv-podcast@'+x+'.service' for x in LANES}|{'jcv-podcast-drive-receive.service'}
        result={}
        while names-result.keys():
            name=sorted(names-result.keys())[0]
            if '@.' in name: result[name]={'template':True};continue
            text=self.ctl('show',name,'--no-pager','--property='+PROPS)
            props=dict(line.split('=',1) for line in text.splitlines() if '=' in line)
            need(props.get('Id')==name and props.get('LoadState')=='loaded','UNIT_NOT_LOADED '+name)
            need(props.get('ActiveState') in ('active','inactive','failed','activating','deactivating','reloading'),'UNIT_STATE_UNKNOWN '+name)
            if name.endswith('.service'):
                for key in ('MainPID','ControlPID'):need(re.fullmatch(r'\d+',props.get(key,'')),'PID_UNKNOWN')
            names|=set(props.get('Triggers','').split());result[name]=props
        return result
    def effective(self, expected):
        for lane in LANES:
            name='jcv-podcast@'+lane+'.service'
            text=self.ctl('show',name,'--property=Environment','--value')
            need(pins(text)==expected,'EFFECTIVE_PINS '+lane)
            # Refuse any environment-file override of source/config pins in a lane.
            need(not self.ctl('show',name,'--property=EnvironmentFiles','--value').strip(),'LANE_ENVIRONMENT_FILE_UNREVIEWED')
        text=self.ctl('show','jcv-podcast-drive-receive.service','--property=Environment','--value')
        need(not any(k+'=' in text for k in PINS),'RECEIVER_ENV_OVERRIDE')
        value=self.ctl('show','jcv-podcast-drive-receive.service','--property=EnvironmentFiles','--value').strip()
        need(value==str(self.conf/'drive-receive-pins.env')+' (ignore_errors=no)','RECEIVER_ENV_FILE_CHANGED')
        return {'status':'PASS','lanes':LANES,'receiver_environment_file':'checked'}
    def shared_lock(self): return shared_lock(self.root)
    def authorize(self): return authorize()
    def lock(self):
        p=self.root/'podcast/data/.production-tick.lock'
        if not p.exists() and not p.is_symlink():return {'status':'ABSENT'}
        before=record(p);st=p.stat();raw=p.read_text().strip()
        if raw.startswith('{'):
            v=json.loads(raw);need(set(v)=={'pid'} and type(v['pid']) is int,'LOCK_PID_INVALID');raw=str(v['pid'])
        need(re.fullmatch('[1-9][0-9]*',raw),'LOCK_PID_INVALID')
        # JP-107: held for this command by our sealed deploy-staged.mjs ancestor (same pid and inode, proven from /proc).
        proof,_=self.shared_lock()
        if proof['status']=='HELD_BY_ANCESTOR' and proof['holder_pid']==int(raw) and proof['inode']==st.st_ino:
            need(record(p)==before and p.stat().st_ino==st.st_ino and p.stat().st_mtime_ns==st.st_mtime_ns,'LOCK_CHANGED')
            return {'status':'SELF_HELD','pid':int(raw),'inode':st.st_ino}
        code="import {lockHolderAlive} from "+json.dumps(str(self.root/'podcast/tools/lib/production-lock.mjs'))+";console.log(JSON.stringify({alive:lockHolderAlive("+json.dumps(raw)+",{lockMtimeMs:"+str(st.st_mtime_ns/1e6)+"})}))"
        alive=json.loads(self.run([self.node,'--input-type=module','-e',code]))['alive']
        need(record(p)==before and p.stat().st_ino==st.st_ino and p.stat().st_mtime_ns==st.st_mtime_ns,'LOCK_CHANGED')
        return {'status':'LIVE' if alive else 'DEAD_OR_REUSED','pid':int(raw),'inode':st.st_ino}
    def holders(self): return holder_processes(self.shared_lock()[1])
    def controllers(self): return controller_processes(self.shared_lock()[1])
    def package_roots(self): return [self.home/'.local/share']
    def jobs(self):return [x for x in self.ctl('list-jobs','--no-legend','--plain','--no-pager').splitlines() if 'jcv-podcast' in x]
    def now(self):
        from zoneinfo import ZoneInfo
        return datetime.datetime.now(ZoneInfo('Asia/Taipei'))
    def sleep(self,seconds):time.sleep(seconds)
    session_only=True
    def verify(self,expected):
        receipts={}
        for lane in LANES:
            text=self.run([self.node,'podcast/tools/run-temporary-vm-lane.mjs','--mode','production-vm','--verify-only',lane],expected)
            result=json.loads(text);need(result.get('ok') is True,'LANE_VERIFY_FAILED '+lane);receipts[lane]=result
        text=self.run(['/usr/bin/python3','-B','podcast/tools/run-drive-receive-tick.py','--runtime-contract',self.root/'deploy/drive-candidate-runtime.production.json','--verify-only'],expected)
        result=json.loads(text);need(result.get('status')=='VERIFIED_ONLY','RECEIVER_VERIFY_FAILED');receipts['receiver']=result
        return receipts


class Controller:
    def __init__(self,b):
        self.b=b;self.seal=load(HERE/'seal.json');self.s=None;self.write_rows=[];self.peers=None;self.recovery=False
        need(self.seal['attempt']==ATTEMPT and self.seal['target']==TARGET and self.seal.get('new_files')==list(NEW_FILES) and self.seal.get('prior_attempts')==PRIOR_ATTEMPTS,'SEAL_IDENTITY')
        for rel,h in self.seal['artifacts'].items():need(digest(safe(HERE/rel))==h,'PACKAGE_DRIFT '+rel)
        self.statefile=b.backup/'state.json'
        if self.statefile.exists():
            self.s=load(self.statefile)
            need(self.s.get('attempt')==ATTEMPT and self.s.get('seal_sha256')==digest(HERE/'seal.json'),'STATE_CONTRACT_UNKNOWN')
            need(self.s.get('status') in PHASES,'UNKNOWN_STATE_STOP')
    def phase(self,name):
        need(name in PHASES,'UNKNOWN_PHASE');self.s['status']=name;self.save()
    def save(self):
        self.s['updated_at']=datetime.datetime.now(datetime.timezone.utc).isoformat();atomic(self.statefile,raw_json(self.s))
    def public(self):
        out={k:self.s[k] for k in ('attempt','target','status','updated_at','error') if k in self.s}
        if self.s.get('peer_drift'):out['peer_drift']=len(self.s['peer_drift'])
        return out
    def exclusion(self):
        """JP-105 r1: prove again, now, that no other controller can run: all command locks held, no controller process, no unsealed package."""
        if self.peers:return self.peers.acquire()
        with peer_locks(self.b) as held:return held.acquire()
    def pin_paths(self):return [self.b.units/'jcv-podcast@.service.d/runtime-pin.conf',self.b.conf/'drive-receive-pins.env']
    def expected(self,manifest):return dict(zip(PINS,[manifest,digest(self.b.root/'.podcast-local.json')]))
    def head(self):return self.b.run(['git','-C',self.b.root,'rev-parse','HEAD']).strip()
    def unit_files(self):
        paths=set()
        for p in self.b.units.rglob('*'):
            if 'jcv-podcast' in str(p.relative_to(self.b.units)) and (p.is_file() or p.is_symlink()):paths.add(p)
        # Both presence and explicit absence for all shipped unit/enable paths.
        shipped={p.name for p in (self.b.root/'deploy/systemd-user-formal').glob('*')}
        # JP-59: sealed new templates count from preflight on, so install does not change the tracked set;
        # they stay recorded as absent under ~/.config/systemd/user (never copied or enabled).
        shipped|={P(rel).name for rel in NEW_FILES if rel.startswith('deploy/systemd-user-formal/')}
        for name in shipped:
            if P(name).suffix in ('.timer','.service'):
                paths|={self.b.units/name,self.b.units/'timers.target.wants'/name,self.b.units/'default.target.wants'/name}
        return paths
    def unit_contract(self,snap):
        return {n:{k:v.get(k,'') for k in ('template','Id','LoadState','UnitFileState','FragmentPath','DropInPaths','Triggers')} for n,v in snap.items()}
    def protected_paths(self):
        root=self.b.root/'podcast';paths={root/'episode-registry.json'}
        def denied(e):raise e  # Preserve filename for blocked uid/gid/mode diagnostics.
        for base in [root/'data',*root.glob('ep[0-9]*')]:
            if base.is_dir():
                for parent,dirs,files in os.walk(base,onerror=denied,followlinks=False):
                    # JP-107: the common lock is short-lived (a new holder pid/inode per wrapper run); its identity is
                    # proven per command (SELF_HELD), never compared, backed up or restored as protected data.
                    paths|={P(parent)/name for name in files if P(parent)/name!=self.b.root/COMMON_LOCK_REL}
                    paths|={P(parent)/name for name in dirs if (P(parent)/name).is_symlink()}
        return paths
    def protected(self):return {str(p):record(p) for p in sorted(self.protected_paths())}
    def peer_attempts(self):
        """JP-105: everything else in deploy-backups. Only sealed prior attempts (exact terminal state, seal, whole tree)
        and their command locks; every other entry - unknown attempt, other lock naming, unreadable state, stray file -
        stops. All refusals are listed together so the owner sees the whole set. Read only; compared again at every CAS."""
        d=self.b.backup.parent;out={};problems=[]
        for name in sorted(os.listdir(d)):
            if name in (ATTEMPT,ATTEMPT+'.command.lock') or name.startswith('.'+ATTEMPT+'.'):continue
            try:
                p=d/name;st=p.lstat()
                if name.endswith('.command.lock'):
                    need(name[:-len('.command.lock')] in PRIOR_ATTEMPTS,'UNSEALED_ATTEMPT_LOCK '+name)
                    need(stat.S_ISREG(st.st_mode),'PEER_LOCK_TYPE '+name)
                    out[name]={'kind':'lock','ino':st.st_ino,'size':st.st_size,'mode':stat.S_IMODE(st.st_mode),'uid':st.st_uid,'gid':st.st_gid};continue
                need(stat.S_ISDIR(st.st_mode),'UNKNOWN_DEPLOY_BACKUP_ENTRY '+name)
                # JP-105 r1: only sealed prior attempts; an unknown attempt has no proven lock discipline.
                need(name in PRIOR_ATTEMPTS,'UNSEALED_ATTEMPT_PRESENT '+name)
                statefile=p/'state.json';need(statefile.is_file() and not statefile.is_symlink(),'PEER_STATE_MISSING '+name)
                s=load(statefile);want=PRIOR_ATTEMPTS[name]
                need(s.get('attempt')==name and s.get('status')==want['status'] and s.get('seal_sha256')==want['seal_sha256'],'PRIOR_ATTEMPT_STATE '+name)
                out[name]={'kind':'prior','status':s['status'],'tree':tree_fingerprint(p)}
            except RuntimeError as e:problems.append(str(e))
            except OSError as e:problems.append('PEER_ENTRY_UNREADABLE '+name+' '+(e.strerror or str(e)))
        for prior in PRIOR_ATTEMPTS:
            if out.get(prior,{}).get('kind')!='prior' and not any(x.endswith(' '+prior) for x in problems):problems.append('PRIOR_ATTEMPT_MISSING '+prior)
        need(not problems,problems[0] if len(problems)==1 else 'PEER_ENTRIES_REFUSED '+' | '.join(problems))
        return out
    def baseline(self):
        prerequisites=self.b.guard();m=checked_manifest(self.b.root,BASE_MANIFEST)
        need(digest(self.b.root/'.podcast-local.json')==BASE_CONFIG,'BEFORE_CONFIG_DRIFT')
        release=load(self.b.conf/'release.json');need(release.get('release_sha')==BASE and release.get('manifest_sha256')==BASE_MANIFEST,'BEFORE_RELEASE_DRIFT')
        expected=self.expected(BASE_MANIFEST)
        for p in self.pin_paths():need(pins(safe(p).read_text())==expected,'BEFORE_PINS_DRIFT')
        cfg=load(self.b.root/'.podcast-local.json');need(cfg.get('recordingNotionWriter')=='claude-app','WRITER_CONFIG')
        snap=self.b.snapshot()
        # JP-107: every command runs under the shared deploy lock, so the only valid baseline is our own hold.
        # (the read-only status judges with no lock held: ABSENT; the locked command re-checks SELF_HELD)
        need(self.b.lock()['status'] in (('ABSENT','SELF_HELD') if getattr(self,'readonly',False) else ('SELF_HELD',)),'SHARED_DEPLOY_LOCK_NOT_SELF_HELD')
        self.b.effective(expected)
        # Capture all effective unit files too; never overwrite these on install.
        paths=self.unit_files()
        for props in snap.values():
            for x in [props.get('FragmentPath',''),*props.get('DropInPaths','').split()]:
                if x:paths.add(P(x))
        return {'status':'PREFLIGHT_READY','prerequisites':prerequisites,'head':self.head(),'units':snap,'unit_files':{str(p):record(p) for p in sorted(paths)},'manifest_sha256':BASE_MANIFEST,'config_sha256':expected[PINS[1]],'count':len(m['files'])}
    def package(self):
        data=(HERE/'runtime.tar.gz').read_bytes();need(sha(data)==self.seal['artifacts']['runtime.tar.gz'],'ARCHIVE_DRIFT')
        with tarfile.open(fileobj=io.BytesIO(data)) as t:
            members=t.getmembers();need(all(x.isfile() and not P(x.name).is_absolute() and all(z not in ('','.','..') for z in x.name.split('/')) for x in members),'ARCHIVE_PATH_TYPE')
            files={x.name:(t.extractfile(x).read(),x.mode) for x in members};need(len(files)==len(members)==ARCHIVE_ENTRIES,'ARCHIVE_COUNT')
        rel='deploy/vm-runtime-manifest.json';need(sha(files[rel][0])==self.seal['manifest_sha256'],'ARCHIVE_MANIFEST')
        m=json.loads(files[rel][0]);need(set(files)=={x['path'] for x in m['files']}|{rel},'ARCHIVE_MEMBERS')
        for row in m['files']:need(sha(files[row['path']][0])==row['sha256'],'ARCHIVE_FILE_HASH')
        need(set(NEW_FILES)<=set(files),'ARCHIVE_NEW_FILES')
        return files
    def new_paths(self,package):
        """JP-59: package minus the live before manifest must be exactly the sealed NEW_FILES."""
        before=load(self.b.root/'deploy/vm-runtime-manifest.json')
        diff=set(package)-{r['path'] for r in before['files']}-{'deploy/vm-runtime-manifest.json'}
        need(diff==set(NEW_FILES),'NEW_FILE_SET_MISMATCH');return {self.b.root/rel:package[rel] for rel in NEW_FILES}
    def creatable(self,p):
        """JP-59: a new file must not exist (no overwrite); parent is an existing writable non-symlink dir."""
        row={'path':str(p),'required':'create','uid':None,'gid':None,'mode':None}
        try:
            safe(p.parent);row['absent']=not p.exists() and not p.is_symlink()
            st=p.parent.stat();row.update(uid=st.st_uid,gid=st.st_gid,mode=oct(stat.S_IMODE(st.st_mode)))
            row['parent_dir']=stat.S_ISDIR(st.st_mode);row['parent_writable']=row['parent_dir'] and os.access(p.parent,os.W_OK|os.X_OK)
            row['readable']=row['absent'] and row['parent_writable']
            if not row['absent']:row['error']='NEW_FILE_ALREADY_EXISTS'
            elif not row['parent_writable']:row['error']='NEW_FILE_PARENT_NOT_WRITABLE'
        except (OSError,RuntimeError) as e:row.update(readable=False,error=str(e))
        return row
    def new_record(self,p,raw,mode):
        parent=p.parent.stat();gid=parent.st_gid if parent.st_mode&stat.S_ISGID else os.getegid()
        return {'mode':mode,'uid':os.geteuid(),'gid':gid,'kind':'file','sha256':sha(raw)}
    def write_dirs(self,package,new):
        """JP-75: every directory install() and rollback()/restore() write in. Rollback restores or removes exactly
        what install replaced or created, and both save state.json; same comparison as install, so nothing extra blocks."""
        def changed(p,raw):
            try:return p.read_bytes()!=raw
            except OSError:return True  # its own read row blocks; still check its directory
        dirs={}
        for p in [*(self.b.root/rel for rel,(raw,_) in package.items() if self.b.root/rel in new or changed(self.b.root/rel,raw)),*self.pin_paths(),self.b.conf/'release.json']:
            dirs.setdefault(p.parent,(['install','rollback'],[]))[1].append(p.name)
        dirs.setdefault(nearest_dir(self.b.backup.parent),(['backup','install','rollback'],[]))[1].append(str(self.statefile))
        return [writable_dir(p,phases,sorted(files)) for p,(phases,files) in sorted(dirs.items())]
    def backup_paths(self,pre):
        return {self.b.root/rel for rel in self.package()}|{self.b.root/'.podcast-local.json',self.b.conf/'release.json',*self.pin_paths()}|{P(x) for x in pre['unit_files']}
    def advisory_paths(self):
        return [self.b.root/rel for rel in ['podcast/.tmp/post-close/producer.lock','podcast/data/drive-receive.lock']]
    def open_advisory(self,path):
        # One open contract for preflight and every lock-using phase. No bytes written.
        return safe(path).open('r+')
    def read_inventory(self):
        """Union of before/target closure, protected data, snapshot and recovery reads."""
        rows={};dirs=[];gate={};state=[];extra=[];state_paths=set()
        def probe(p,follow=True):
            p=P(p);key=str(p)
            # JP-105 r1: the nine runtime receipts are lstat-checked first and never opened or followed here.
            if p in state_paths:return rows[key]['readable']
            if key not in rows:rows[key]=readable(p) if follow or not p.is_symlink() else link_row(p)
            elif follow and rows[key].get('kind')=='symlink' and 'followed' not in rows[key]:
                # JP-70: a later phase really reads through this link (closure): the target must be readable too.
                f=readable(p);rows[key]['followed']=f
                if not f['readable']:rows[key].update(readable=False,error=f.get('error'))
            return rows[key]['readable']
        def require_read(p):
            if not probe(p):raise PreflightBlocked(report())
        def report():
            blocked=[rows[k] for k in sorted(rows) if not rows[k]['readable']]+[x for x in dirs if not x['writable']]+extra
            return {'status':'PREFLIGHT_BLOCKED' if blocked else 'PREFLIGHT_READY',
                    'read_paths':[rows[k] for k in sorted(rows)],'write_dirs':dirs,'blocked_paths':blocked,
                    'closure_gate':gate,'runtime_state':state}
        fixed={HERE/'seal.json',*(HERE/x for x in self.seal['artifacts']),self.b.node,P('/usr/bin/python3'),self.b.root/'deploy/vm-runtime-manifest.json',self.b.root/'.podcast-local.json',self.b.conf/'release.json',*self.pin_paths()}
        for p in sorted(fixed):probe(p)
        if report()['blocked_paths']:raise PreflightBlocked(report())
        package=self.package();before=load(self.b.root/'deploy/vm-runtime-manifest.json')
        new=self.new_paths(package)
        for p in new:rows[str(p)]=self.creatable(p)
        dirs+=self.write_dirs(package,new);self.write_rows=dirs  # main keeps these if a later step fails another way
        # JP-75: an unwritable directory alone waits for the read checks below, so one run lists both kinds.
        if any(not x['readable'] for x in rows.values()):raise PreflightBlocked(report())
        # JP-105 r1: type gate before anything (protected walk, closure resolver) could read through one of them.
        state.extend(runtime_state_rows(self.b.root))
        for x in state:
            if x['ok']:state_paths.add(P(x['path']));rows[x['path']]={'path':x['path'],'kind':'runtime_state:'+x['kind'],'follow':False,'readable':True}
        extra.extend({'path':x['path'],'error':x['error'],'readable':False} for x in state if not x['ok'])
        if extra:raise PreflightBlocked(report())
        paths={self.b.root/r['path'] for r in before['files']}|{self.b.root/x for x in package if self.b.root/x not in new}
        unit_paths=self.unit_files();protected=self.protected_paths();paths|=protected|unit_paths
        for props in self.b.snapshot().values():
            paths|={P(x) for x in [props.get('FragmentPath',''),*props.get('DropInPaths','').split()] if x}
        paths|=set(self.advisory_paths())
        # JP-107: the common lock is not part of the read inventory (see protected_paths); SELF_HELD is checked instead.
        for p in sorted(paths):
            # Explicit absent unit/enable paths and links are snapshot metadata,
            # not byte reads. All existing regular targets are really opened.
            if not p.exists() and p in unit_paths:continue
            # JP-70: protected symlinks (also dir targets, loops, dangling) are recorded, not followed.
            probe(p,follow=p not in protected)
        for p in self.advisory_paths():
            row=rows[str(p)];row['required_open']='r+'
            if not row['readable']:continue
            try:
                with self.open_advisory(p) as f:f.read(1)
                row['required_open_ok']=True
            except (OSError,RuntimeError) as e:
                row.update(readable=False,required_open_ok=False,error=str(e))
        if report()['blocked_paths']:raise PreflightBlocked(report())
        spec=importlib.util.spec_from_file_location('preflight_closure',HERE/'closure.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
        for label,overrides,seeds in [('BASE',None,{r['path'] for r in before['files']}),('TARGET',package,set(package))]:
            result=mod.dependency_closure(self.b.root,seeds,policy_path=HERE/POLICY,source_overrides=overrides,on_read=require_read)
            for rel in result['files']+result['external']:
                p=self.b.root/rel
                if not P(rel).is_absolute() and p.is_file():probe(p)
            # JP-105: the same verdict verify/restore will reach on this live root, decided before anything stops.
            gate[label]={'missing':result['missing'],'unresolved_code':result['unresolved_code'],'unshipped':sorted(set(result['files'])-seeds)}
            extra.extend({'path':label+' '+k,'error':'CLOSURE_'+k.upper(),'items':v,'readable':False} for k,v in gate[label].items() if v)
        # Unchanged since the type gate (lstat again, still not followed).
        need(runtime_state_rows(self.b.root)==state,'RUNTIME_STATE_CHANGED_DURING_PREFLIGHT')
        if report()['blocked_paths']:raise PreflightBlocked(report())
        return report()
    def preflight(self):
        need(self.s is None,'ATTEMPT_EXISTS_READ_STATUS')
        reads=self.read_inventory();pre=self.baseline()
        pre['read_inventory']=reads;pre['protected']=self.protected();pre['peer_attempts']=self.peer_attempts()
        paths=sorted(self.backup_paths(pre))
        pre['generated_read_paths']=[str(self.statefile),str(self.b.backup/'inventory.json'),str(self.b.backup/'restore.tar.gz')]
        pre['generated_read_paths'] += [str(self.b.backup/'files'/str(i)) for i,p in enumerate(paths) if record(p)['kind']=='file']
        pre['generated_read_paths'] += [str(self.b.backup/x) for x in ['seal.json',*self.seal['artifacts']]]
        return pre
    def backup(self,pre):
        need(self.s is None and pre.get('status')=='PREFLIGHT_READY','PREFLIGHT_REQUIRED')
        current=self.preflight();need(current==pre,'PREFLIGHT_DRIFT')
        paths=self.backup_paths(current)
        need(not self.b.backup.exists(),'ATTEMPT_DIRECTORY_EXISTS');self.b.backup.mkdir(parents=True,mode=0o700);(self.b.backup/'files').mkdir(mode=0o700)
        entries={}
        for i,p in enumerate(sorted(paths)):
            row=record(p)
            if row['kind']=='file':
                name=str(i);atomic(self.b.backup/'files'/name,p.read_bytes());row['blob']=name
                need(digest(self.b.backup/'files'/name)==row['sha256'],'BACKUP_DRIFT')
            entries[str(p)]=row
        atomic(self.b.backup/'inventory.json',raw_json(entries))
        with tarfile.open(self.b.backup/'restore.tar.gz','w:gz') as t:
            t.add(self.b.backup/'inventory.json',arcname='inventory.json');t.add(self.b.backup/'files',arcname='files')
        with (self.b.backup/'restore.tar.gz').open('rb') as archive:os.fsync(archive.fileno())
        with tarfile.open(self.b.backup/'restore.tar.gz') as t:
            for row in entries.values():
                if row.get('blob'):need(sha(t.extractfile('files/'+row['blob']).read())==row['sha256'],'ARCHIVE_BACKUP_CORRUPT')
        # Copy the exact reviewed tools next to the backup for recovery; secrets stay local.
        for name in ['seal.json',*self.seal['artifacts']]:
            atomic(self.b.backup/name,(HERE/name).read_bytes())
        self.s={'attempt':ATTEMPT,'target':TARGET,'seal_sha256':digest(HERE/'seal.json'),'status':'BACKED_UP','before':current,'entries':entries,'inventory_sha256':digest(self.b.backup/'inventory.json'),'archive_sha256':digest(self.b.backup/'restore.tar.gz'),'active_timers':[n for n,v in current['units'].items() if n.endswith('.timer') and v.get('ActiveState')=='active'],'install_started':False,'planned':{},'checks':{}}
        self.save();return self.public()
    def entry(self,row):return {k:v for k,v in row.items() if k!='blob'}
    def cas(self,installed=False):
        need(digest(self.b.backup/'inventory.json')==self.s['inventory_sha256'] and load(self.b.backup/'inventory.json')==self.s['entries'],'INVENTORY_DRIFT')
        need(digest(self.b.backup/'restore.tar.gz')==self.s['archive_sha256'],'BACKUP_ARCHIVE_DRIFT')
        for name,row in self.s['entries'].items():
            allowed=[self.entry(row)]
            if installed and name in self.s['planned']:allowed.append(self.s['planned'][name]['record'])
            need(record(name) in allowed,'EXTERNAL_DRIFT '+name)
            if 'blob' in row:need(digest(self.b.backup/'files'/row['blob'])==row['sha256'],'BACKUP_BLOB_DRIFT')
        self.exclusion()  # JP-105 r2: locks, processes and package identities again at every CAS
        self.peer_check()
        need(self.head()==self.s['before']['head'],'GIT_HEAD_CHANGED')
        now=self.b.snapshot();need(self.unit_contract(now)==self.unit_contract(self.s['before']['units']),'UNIT_CONTRACT_CHANGED')
        need(self.unit_files()=={P(x) for x in self.s['before']['unit_files'] if P(x).is_relative_to(self.b.units)},'UNIT_PATH_SET_CHANGED')
    def peer_check(self):
        """JP-105 r2: only one thing may differ and still let a return to BASE (restore, resume-unchanged, status) go on:
        the contents of a sealed prior attempt whose own lock this process still holds (same inode). Any refused entry
        (unknown dir, other lock naming, stray file) or a changed/missing lock stops exactly as in forward phases.
        Forward phases refuse every difference. Tree, unit and protected drift are checked by the CAS around it."""
        now=self.peer_attempts()  # raises for every unknown entry, in every phase
        before=self.s['before']['peer_attempts']
        if now==before:return
        changed=sorted(k for k in set(before)|set(now) if now.get(k)!=before.get(k))
        need(self.recovery,'PEER_ATTEMPT_DRIFT')
        need(all(k in PRIOR_ATTEMPTS and before.get(k,{}).get('kind')==now.get(k,{}).get('kind')=='prior' for k in changed),'PEER_DRIFT_NOT_PRIOR_CONTENT '+' '.join(changed))
        held=self.exclusion()
        need(all(k+'.command.lock' in held for k in changed),'PEER_DRIFT_LOCK_NOT_HELD')
        row={'reason':'PEER_ATTEMPT_DRIFT','changed':changed}
        log=self.s.setdefault('peer_drift',[])
        if not log or {k:log[-1].get(k) for k in row}!=row:log.append({**row,'status':self.s['status'],'at':datetime.datetime.now(datetime.timezone.utc).isoformat()})
    def pre_quiesce(self):
        """JP-105 r1: the last check before any timer stops: no tick since the preflight receipt (also covers the backup
        writing time after its own drift check), no queued job, nothing running."""
        need(self.s['status']=='BACKED_UP','PHASE_QUIESCE');snap=self.b.snapshot()
        for n,v in self.s['before']['units'].items():
            if n.endswith('.timer'):need(all(snap.get(n,{}).get(k)==v.get(k) for k in TICK_KEYS),'TIMER_TICK_SINCE_PREFLIGHT '+n)
        jobs=self.b.jobs();need(not jobs,'JOBS_QUEUED '+str(len(jobs)))
        obs=self.observation();need(obs['idle'],'BUSY_BEFORE_QUIESCE')
        return {'jobs':0,'idle':True}
    def stopped(self):
        snap=self.b.snapshot();need(all(v.get('ActiveState')=='inactive' for n,v in snap.items() if n.endswith('.timer')),'TIMER_NOT_STOPPED')
    def observation(self):
        snap=self.b.snapshot();busy=[]
        for n,v in snap.items():
            if n.endswith('.service') and not v.get('template'):
                if v.get('ActiveState') in ('active','activating','deactivating','reloading') or any(int(v.get(k,'0')) for k in ('MainPID','ControlPID')):busy.append(n)
        # JP-107: ABSENT now means our lock disappeared -> stop; idle only while we hold it ourselves.
        # JP-107 r3: the read-only status (no wrapper, writes nothing) judges idleness with the lock ABSENT; the
        # resume-unchanged it points to re-checks everything under the wrapper's SELF_HELD before any write.
        idle_lock=('ABSENT','SELF_HELD') if getattr(self,'readonly',False) else ('SELF_HELD',)
        lock=self.b.lock();need(lock['status'] in idle_lock+('LIVE',),'UNKNOWN_OR_DEAD_LOCK_STOP')
        holders=self.b.holders();return {'idle':not busy and not holders and lock['status'] in idle_lock,'services':busy,'holders':holders,'lock':lock}
    @contextlib.contextmanager
    def advisory(self):
        files=[]
        try:
            for path in self.advisory_paths():
                p=safe(path);need(p.is_file(),'ADVISORY_LOCK_MISSING')
                f=self.open_advisory(p);files.append(f);st=os.fstat(f.fileno());need(stat.S_ISREG(st.st_mode) and st.st_nlink==1,'ADVISORY_LOCK_TYPE')
                fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB);need(p.stat().st_ino==st.st_ino,'ADVISORY_INODE_CHANGED')
            yield
            for f in files:need(P(f.name).stat().st_ino==os.fstat(f.fileno()).st_ino,'ADVISORY_INODE_CHANGED')
        finally:
            for f in files:f.close()
    def quiesce(self,gate=None,clock_gate=None):
        need(self.s['status']=='BACKED_UP','PHASE_QUIESCE');self.cas()
        # JP-105 r2: deadline, rollback reserve, ticks, jobs and idle again after the CAS hashing, right before the stop.
        if gate:self.s['quiesce_gate']=gate()
        # JP-105 r5: DRAINING with stop_intent is only the intent; stop_sent is recorded after the stop call returned and the
        # timers read back inactive. Only stop_sent means "timers really stopped" (the session's automatic rollback needs it).
        def withdraw(e):
            # Nothing was stopped: take the intent back to BACKED_UP, best effort; if even that write fails the disk keeps
            # DRAINING + stop_intent without stop_sent, which status reports as stop_unconfirmed and nothing acts on.
            self.s.pop('drain_started',None);self.s.pop('stop_intent',None)
            self.s['quiesce_withdrawn']={'reason':str(e),'at':datetime.datetime.now(datetime.timezone.utc).isoformat()}
            self.s['status']='BACKED_UP'
            try:self.save()
            except Exception as e2:self.s['quiesce_withdrawn']['write_error']=str(e2)
        self.s['drain_started']=time.time();self.s['stop_intent']=True;self.s.pop('stop_sent',None)
        try:self.phase('DRAINING')
        except Exception as e:withdraw(e);raise  # the intent write failed or was not confirmed: never stop on it
        # JP-105 r4: DRAINING is durable before any stop, so the clock is judged once more after that write.
        if clock_gate:
            try:self.s['quiesce_clock_after_write']=clock_gate()
            except RuntimeError as e:withdraw(e);raise
        if self.s['active_timers']:self.b.ctl('stop',*self.s['active_timers'])
        self.stopped();self.s['stop_sent']=True;self.save()
        return self.public()
    def observe(self):
        need(self.s['status'] in ('DRAINING','ROLLBACK_DRAINING'),'PHASE_OBSERVE');self.stopped();obs=self.observation();self.s['observation']=obs
        if obs['idle']:self.phase('ROLLBACK_READY' if self.s['status']=='ROLLBACK_DRAINING' else 'DRAINED')
        elif time.time()-self.s['drain_started']>=1800:
            need(not self.s['install_started'],'ROLLBACK_DRAIN_TIMEOUT_HOLD')
            self.cas();self.s['error']='DRAIN_TIMEOUT_SOURCE_UNTOUCHED';self.phase('STOPPED')
            if self.s['active_timers']:self.b.ctl('start',*self.s['active_timers'])
        else:self.save()
        return self.public()
    def install(self):
        need(self.s['status']=='DRAINED' and not self.s['install_started'],'INSTALL_ONCE_ONLY')
        self.s['install_attempted']=True;self.save()
        with self.advisory():
            self.stopped();need(self.observation()['idle'],'NOT_DRAINED');self.cas();self.baseline()
            self.s['protected']=self.protected();planned={};package=self.package()
            # Rewrite only changed bytes; the archive still contains the complete 465-file closure.
            new=self.new_paths(package)
            for rel,(raw,mode) in package.items():
                p=self.b.root/rel
                if p in new:
                    row=self.creatable(p);need(row['readable'],'NEW_FILE_NOT_CREATABLE '+str(p)+' '+row.get('error',''))
                    planned[str(p)]=(raw,stat.S_IMODE(mode));continue
                if p.read_bytes()!=raw:planned[str(p)]=(raw,stat.S_IMODE(p.stat().st_mode))
            expected=self.expected(self.seal['manifest_sha256'])
            for p in self.pin_paths():
                text=p.read_text();need(pins(text)==self.expected(BASE_MANIFEST),'PIN_BEFORE_DRIFT')
                for key,value in expected.items():text=re.sub(key+r'=[a-f0-9]{64}',key+'='+value,text)
                need(pins(text)==expected,'PIN_REWRITE');planned[str(p)]=(text.encode(),stat.S_IMODE(p.stat().st_mode))
            p=self.b.conf/'release.json';v=load(p);v.update(release_sha=TARGET,manifest_sha256=expected[PINS[0]],backup=str(self.b.backup),attempt=ATTEMPT)
            planned[str(p)]=(raw_json(v),stat.S_IMODE(p.stat().st_mode))
            self.s['planned']={name:{'record':self.new_record(P(name),raw,mode) if P(name) in new else {**record(name),'sha256':sha(raw)},'bytes_sha256':sha(raw)} for name,(raw,mode) in planned.items()}
            self.s['new_files']=sorted(str(p) for p in new)
            self.s['install_started']=True;self.phase('INSTALLING')
            for name,(raw,mode) in planned.items():atomic(name,raw,mode)
            for p in new:need(record(p)==self.s['planned'][str(p)]['record'],'NEW_FILE_WRITE_MISMATCH '+str(p))
            self.b.ctl('daemon-reload');self.phase('INSTALLED')
        return self.public()
    def structural(self,restored=False):
        expected=self.expected(BASE_MANIFEST if restored else self.seal['manifest_sha256'])
        checked_manifest(self.b.root,expected[PINS[0]])
        need(digest(self.b.root/'.podcast-local.json')==BASE_CONFIG,'CONFIG_CHANGED')
        need(load(self.b.conf/'release.json').get('release_sha')==(BASE if restored else TARGET),'RELEASE_CHANGED')
        self.cas(installed=not restored)
        for p in self.pin_paths():need(pins(p.read_text())==expected,'PIN_READBACK')
        self.b.effective(expected)
        need(self.protected()==self.s['protected'],'PROTECTED_DATA_CHANGED')
        if not restored:
            for name,row in self.s['planned'].items():need(record(name)==row['record'],'INSTALL_INCOMPLETE')
        return expected
    def closure(self,action):
        spec=importlib.util.spec_from_file_location('sealed_closure',HERE/'closure.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
        m=load(self.b.root/'deploy/vm-runtime-manifest.json');paths={r['path'] for r in m['files']}
        # Always inspect the real root. A previously sealed graph cannot hide present external data.
        result=mod.dependency_closure(self.b.root,paths,policy_path=HERE/POLICY)
        result['unshipped']=sorted(set(result['files'])-paths)
        bad=[x for x in runtime_state_rows(self.b.root) if not x['ok']]
        self.s['closure_observation']={k:result[k] for k in ('missing','unresolved_code','unshipped')}
        # JP-105: one entry per action; a later rollback never overwrites what verify saw.
        self.s.setdefault('closure_observations',[]).append({'action':action,'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),**self.s['closure_observation'],'runtime_state_blocked':bad})
        self.save()
        need(not any(result[k] for k in ('missing','unresolved_code','unshipped')),'FORMAL_CLOSURE_FAILED')
        need(not bad,'RUNTIME_STATE_TYPE')
        return {'status':'PASS','files':len(paths),'external_count':len(result['external'])}
    def verify(self):
        need(self.s['status']=='INSTALLED','PHASE_VERIFY')
        with self.advisory():
            self.stopped();need(self.observation()['idle'],'VERIFY_BUSY');expected=self.structural()
            self.s['checks']={'closure':self.closure('verify'),'verify_only':self.b.verify(expected)}
            self.structural();self.stopped();self.phase('VERIFIED')
        return self.public()
    def resume_timers(self,restored=False,unchanged=False):
        self.stopped();self.s['resume_started_at']=time.time();self.save()
        if self.s['active_timers']:self.b.ctl('start',*self.s['active_timers'])
        snap=self.b.snapshot();before=self.s['before']['units']
        need(self.unit_contract(snap)==self.unit_contract(before),'UNIT_CONTRACT_CHANGED_AFTER_RESUME')
        for n,v in before.items():
            if not n.endswith('.timer'):continue
            after=snap[n];need(after.get('ActiveState')==v.get('ActiveState') and after.get('UnitFileState')==v.get('UnitFileState'),'TIMER_RESTORE_FAILED '+n)
            if n in self.s['active_timers']:
                need(after.get('NextElapseUSecRealtime') not in ('','n/a',None) or bool(after.get('TimersMonotonic')),'TIMER_NEXT_MISSING '+n)
                # A crossed calendar window is unknown and must not silently change NEXT.
                if v.get('TimersCalendar'):need(after.get('NextElapseUSecRealtime')==v.get('NextElapseUSecRealtime'),'CALENDAR_NEXT_CHANGED '+n)
        self.s['timer_readback']=snap;self.phase('RESUMED_UNCHANGED' if unchanged else 'ROLLED_BACK' if restored else 'DEPLOYED_VERIFIED')
    def safe_resume(self,restored=False,unchanged=False):
        try:self.resume_timers(restored=restored,unchanged=unchanged)
        except Exception:
            if self.s['active_timers']:self.b.ctl('stop',*self.s['active_timers'])
            # JP-77: a failed resume-unchanged must not turn the terminal ROLLBACK_FAILED back into a state rollback accepts.
            self.phase('ROLLBACK_FAILED' if restored or self.s.get('resume_unchanged_from')=='ROLLBACK_FAILED' else 'STOPPED')
            raise
    def pending_files(self):
        """JP-77: temp files atomic() may have left: every directory it writes in, and every other directory we back up.
        Any *.pending counts, whoever made it. A directory we cannot list raises, so the caller refuses."""
        dirs={P(x).parent for x in [*self.s['entries'],*self.s['planned']]}|{self.b.backup,self.b.backup/'files'};left=[]
        for d in sorted(dirs):
            with contextlib.suppress(FileNotFoundError):left+=[str(d/x) for x in os.listdir(d) if x.endswith('.pending')]
        return sorted(left)
    def all_base(self):
        """JP-77: install_started does not mean the tree differs now (2026-11-24 ended with every file BASE, all timers held).
        Proof per planned path: an old file is its BASE backup (bytes, mode, owner), a new file is absent, no temp file is left."""
        planned=self.s.get('planned') or {};new=set(self.s.get('new_files') or [])
        need(new=={str(self.b.root/rel) for rel in NEW_FILES} and new<set(planned),'UNCHANGED_PLAN_UNKNOWN')
        for name in sorted(planned):
            row=self.s['entries'].get(name,{});now=record(name)
            if name in new:need(row.get('kind')=='absent' and now['kind']=='absent','UNCHANGED_NEW_FILE_PRESENT '+name)
            else:need(row.get('kind')=='file' and now==self.entry(row) and digest(self.b.backup/'files'/row['blob'])==row['sha256'],'UNCHANGED_FILE_NOT_BASE '+name)
        left=self.pending_files();need(not left,'UNCHANGED_PENDING_LEFT '+' '.join(left))
        return {'old_files_equal_base':len(planned)-len(new),'new_files_absent':len(new),'pending_files':0}
    def unchanged(self):
        need(not self.s.get('resume_unchanged_started'),'UNCHANGED_RESUME_ONCE_ONLY')
        started=self.s.get('install_started') is True;proof=None
        # JP-77: a started install qualifies only if that very run failed while writing (marked in main), never a completed one.
        need((self.s['status'] in ('INSTALLING','ROLLBACK_FAILED') and self.s.get('install_failed_after_start') is True) if started else
             (self.s['status'] in ('DRAINED','STOPPED') and self.s.get('install_failed_before_write') is True),'UNCHANGED_INSTALL_FAILURE_REQUIRED')
        need(started or (self.s.get('install_started') is False and not self.s.get('planned')),'UNCHANGED_REQUIRES_NO_INSTALL_WRITES')
        # JP-105 r2: a session records its install failure as exactly 'session:install'; nothing else is added.
        need(any(x.get('action') in ('install','session:install') for x in self.s.get('error_history',[])),'UNCHANGED_INSTALL_ERROR_REQUIRED')
        # JP-77: rollback already started these timers once and stopped them again: that stays held for the owner.
        need(not started or not self.s.get('resume_started_at'),'UNCHANGED_TIMER_START_ALREADY_TRIED')
        self.stopped();need(self.observation()['idle'],'UNCHANGED_BUSY')
        if started:proof=self.all_base()
        self.cas();self.baseline()
        now=self.protected();need(now==self.s['before']['protected'] and (not started or now==self.s['protected']),'UNCHANGED_PROTECTED_DRIFT')
        timers=[n for n,v in self.s['before']['units'].items() if n.endswith('.timer') and v.get('ActiveState')=='active']
        need(self.s['active_timers']==timers,'UNCHANGED_TIMER_SET_DRIFT')
        return proof
    def resume_command(self,registry):
        """JP-107 r4: a runnable resume-unchanged command, only from an anchored registry whose controller entry
        allows a vector ending in resume-unchanged (the exact vector the wrapper will accept); else None + reason."""
        if registry is None:return None,'NO_REGISTRY_GIVEN (status --arg <owner-anchored registry>)'
        try:real,_,reg=anchored_registry({'JCV_SHARED_DEPLOY_REGISTRY':str(registry)})
        except (RuntimeError,OSError,ValueError) as e:return None,'REGISTRY_NOT_ANCHORED '+str(e)
        entry=next((e for e in reg.get('retained',[]) if e.get('id')==CONTROLLER_ENTRY),None)
        vec=next((v for v in (entry or {}).get('allowed_args',[]) if v and v[-1]=='resume-unchanged'),None)
        if not (entry and vec):return None,'NO_ALLOWED_RESUME_UNCHANGED_FOR_'+CONTROLLER_ENTRY
        # Every field the wrapper requires when it loads the registry (deploy-staged.mjs loadRegistry): a missing
        # one means the wrapper refuses before the lock, so the hint is not runnable.
        hexok=lambda v:re.fullmatch('[0-9a-f]{64}',str(v or '')) is not None
        absok=lambda v:isinstance(v,str) and P(v).is_absolute()
        required={'schema':reg.get('schema')=='jp107-shared-deploy-lock-registry/v2','runtime_root':absok(reg.get('runtime_root')),
                  'package_dir':absok(reg.get('package_dir')),'python':absok(reg.get('python')),'node':absok(reg.get('node')),
                  'node_sha256':hexok(reg.get('node_sha256')),'lock_owner_uid':js_safe_integer(reg.get('lock_owner_uid')),
                  'production_lock_module_sha256':hexok(reg.get('production_lock_module_sha256')),'retained':isinstance(reg.get('retained'),list)}
        missing=sorted(k for k,ok in required.items() if not ok)
        if missing:return None,'REGISTRY_INCOMPLETE_FOR_WRAPPER '+','.join(missing)
        # The wrapper only runs from the registry's package_dir: the hint is runnable only when that is this package.
        # Same rule as the wrapper: the registry's own value must already be the physical path, and be this package.
        pdir=reg.get('package_dir')
        if not isinstance(pdir,str) or not P(pdir).is_absolute() or os.path.realpath(pdir)!=pdir:
            return None,'REGISTRY_PACKAGE_DIR_NOT_PHYSICAL '+str(pdir)
        if pdir!=os.path.realpath(HERE):
            return None,'REGISTRY_PACKAGE_DIR_IS_NOT_THIS_PACKAGE '+pdir
        return [reg['node'],str(P(reg['package_dir'])/'shared-deploy-lock/deploy-staged.mjs'),'--registry',real,'--entry',CONTROLLER_ENTRY,'--',*vec],None
    def status(self,registry=None):
        self.recovery=True;self.readonly=True
        result=self.public();result['install_started']=self.s['install_started']
        if self.s['status']=='DRAINING' and self.s.get('stop_intent') and not self.s.get('stop_sent'):result['stop_unconfirmed']=True
        try:
            with self.advisory():proof=self.unchanged()
            cmd,why=self.resume_command(registry)
            extra={'proof':proof,'verify_first':bool(self.s.get('restore_wrote'))} if proof else {}
            # Conditions met is not enough: allowed only with a runnable, anchored, lock-protected command.
            result['resume_unchanged']=({'allowed':True,**extra,'command':shlex.join(cmd),'argv':cmd,
                'judged':'read-only, without the shared lock; resume-unchanged re-checks under the wrapper before any write'}
                if cmd else {'allowed':False,'conditions_met':True,**extra,'reason':why})
        except Exception as e:result['resume_unchanged']={'allowed':False,'reason':str(e)}
        return result
    def resume_unchanged(self):
        self.recovery=True
        with self.advisory():
            proof=self.unchanged()
            if self.s.get('restore_wrote'):
                # JP-77: rollback put files back or failed at its barrier, so that barrier still holds: no timer start before every entrypoint verifies.
                expected=self.structural(restored=True);self.s['rollback_checks']={'closure':self.closure('resume-unchanged'),'verify_only':self.b.verify(expected)}
                proof=self.unchanged()
            else:self.s['unchanged_checks']={'closure':self.closure('resume-unchanged')}  # JP-105 r1: closure and receipt types before any start
            if proof:self.s['unchanged_proof']=proof
            self.s['resume_unchanged_from']=self.s['status'];self.s['resume_unchanged_started']=True;self.s['unchanged_verified_at']=time.time();self.phase('RESUMING_UNCHANGED')
        # Release producer locks before timers can fire; no source write or retry.
        self.safe_resume(unchanged=True);return {**self.public(),**({'proof':proof} if proof else {})}
    def resume(self):
        need(self.s['status']=='VERIFIED','VERIFY_BEFORE_RESUME')
        with self.advisory():
            self.stopped();need(self.observation()['idle'],'RESUME_BUSY');self.structural()
            # JP-105 r1: .tmp/.cache receipts are outside the protected snapshot; closure and types again right before start.
            self.s['resume_checks']={'closure':self.closure('resume')};self.structural();self.phase('RESUMING')
        # Locks must be released before starting timers, which may fire immediately.
        self.safe_resume();return self.public()
    def rollback(self):
        need(self.s['status'] in {'BACKED_UP','DRAINING','DRAINED','INSTALLING','INSTALLED','VERIFIED','RESUMING','DEPLOYED_VERIFIED','STOPPED'},'PHASE_ROLLBACK_STOP')
        # JP-105 r3: unknown entries and exclusion are judged before the phase changes or any timer stops.
        self.recovery=True;self.exclusion();self.peer_check()
        self.s['drain_started']=time.time();self.phase('ROLLBACK_DRAINING')
        snap=self.b.snapshot();active=[n for n,v in snap.items() if n.endswith('.timer') and v.get('ActiveState')=='active']
        need(set(active)<=set(self.s['active_timers']),'UNEXPECTED_ACTIVE_TIMER')
        if active:self.b.ctl('stop',*active)
        self.observe()
        if self.s['status']=='ROLLBACK_READY':return self.restore()
        return self.public()
    def created_unchanged(self,name):
        """JP-59: True if our created file is present with package bytes, False if absent; otherwise stop and keep it."""
        p=safe(name)
        if not p.exists() and not p.is_symlink():return False
        need(not p.is_symlink() and p.is_file() and digest(p)==self.s['planned'][name]['bytes_sha256'],'NEW_FILE_CHANGED_KEPT '+name)
        return True
    def restore_wrote(self):
        """JP-77: saved before rollback changes a path, or when it reaches its barrier: a later resume-unchanged must pass that barrier too."""
        if not self.s.get('restore_wrote'):self.s['restore_wrote']=True;self.save()
    def restore(self):
        need(self.s['status']=='ROLLBACK_READY','PHASE_RESTORE');self.recovery=True
        with self.advisory():
            self.stopped();need(self.observation()['idle'],'RESTORE_BUSY')
            for name in self.s.get('new_files',[]):self.created_unchanged(name)
            self.cas(installed=True)
            if self.s.get('protected'):need(self.protected()==self.s['protected'],'RESTORE_PROTECTED_DRIFT')
            else:self.s['protected']=self.protected()
            self.phase('RESTORING')
            for name in self.s['planned']:
                row=self.s['entries'][name]
                if name in self.s.get('new_files',[]):
                    need(row['kind']=='absent','RESTORE_SCOPE_INVALID')
                    if self.created_unchanged(name):
                        self.restore_wrote();os.unlink(name);fd=os.open(P(name).parent,os.O_DIRECTORY)
                        try:os.fsync(fd)
                        finally:os.close(fd)
                    continue
                need(row['kind']=='file','RESTORE_SCOPE_INVALID')
                if record(name)!=self.entry(row):self.restore_wrote()
                atomic(name,(self.b.backup/'files'/row['blob']).read_bytes(),row['mode'])
            self.restore_wrote()
            self.b.ctl('daemon-reload');self.cas();expected=self.structural(restored=True)
            # Critical barrier: no timer start before all restored entrypoints verify.
            self.s['rollback_checks']={'closure':self.closure('restore'),'verify_only':self.b.verify(expected)}
            self.structural(restored=True);self.stopped();self.s['restore_verified_at']=time.time();self.save()
        self.safe_resume(restored=True);return self.public()
    def record_error(self,action,e,began,label=None):
        """Same bookkeeping for a CLI action and a session step; always called while this process holds every lock."""
        if action=='install' and self.s['status']=='DRAINED' and self.s.get('install_attempted') and self.s.get('install_started') is False:
            self.s['install_failed_before_write']=True
        # JP-77: only the process that itself went DRAINED -> INSTALLING and then failed; a refused second install never counts.
        if action=='install' and began=='DRAINED' and self.s['status']=='INSTALLING':self.s['install_failed_after_start']=True
        self.s.setdefault('error_history',[]).append({'action':label or action,'reason':str(e),'at':datetime.datetime.now(datetime.timezone.utc).isoformat()})
        self.s['error']=str(e)
        # JP-77: a refused resume-unchanged never ends a rollback that can still continue (observe/restore).
        if self.s['status'] in ('RESTORING','ROLLBACK_READY','ROLLBACK_DRAINING') and action!='resume-unchanged':self.phase('ROLLBACK_FAILED')
        else:self.save()
    def seconds_to(self,hhmmss):
        need(isinstance(hhmmss,str) and re.fullmatch(r'([01][0-9]|2[0-3])[0-5][0-9][0-5][0-9]',hhmmss),'GATE_TIME_FORMAT')
        now=self.b.now();at=now.replace(hour=int(hhmmss[:2]),minute=int(hhmmss[2:4]),second=int(hhmmss[4:]),microsecond=0)
        return (at-now).total_seconds()
    def session(self,pre,gates):
        """JP-105 r1: backup -> resume in one process that keeps every command lock (this attempt's and all prior ones)
        from start to end, including error bookkeeping and the single rollback. Time gates are hard: past quiesce_by, or
        less than rollback_reserve seconds before window_end, nothing stops. After timers stop, any failure runs the
        one bounded rollback; a refused or unfinished rollback stays as is for the owner."""
        need(self.s is None,'ATTEMPT_EXISTS_READ_STATUS')
        order=[gates.get(k) for k in ('quiesce_by','install_by','resume_by','window_end')]
        need(all(isinstance(x,str) for x in order) and order==sorted(order),'GATE_ORDER')
        reserve=gates.get('rollback_reserve');need(isinstance(reserve,int) and reserve>=60,'ROLLBACK_RESERVE_INVALID')
        steps=[];step=None;began=None
        def run(name,fn):
            nonlocal step,began
            step=name;began=self.s['status'] if self.s else None;t=time.time();fn()
            steps.append({'step':name,'seconds':round(time.time()-t,2),'status':self.s['status'],'at':self.b.now().isoformat()})
        def before(gate,name):need(self.seconds_to(gates[gate])>0,name+'_DEADLINE_PASSED')
        run('backup',lambda:self.backup(pre));self.s['session']={'gates':gates,'steps':steps};self.save()
        try:
            step='pre_quiesce';before('quiesce_by','QUIESCE');need(self.seconds_to(gates['window_end'])>=reserve,'ROLLBACK_RESERVE_SHORT')
            self.s['session']['pre_quiesce']=self.pre_quiesce()
            def clock_gate():
                before('quiesce_by','QUIESCE');left=self.seconds_to(gates['window_end']);need(left>=reserve,'ROLLBACK_RESERVE_SHORT')
                return {'seconds_to_window_end':round(left,1)}
            def gate():
                # JP-105 r3: the systemd/process queries first, the clock last.
                checks=self.pre_quiesce();return {**checks,**clock_gate()}
            run('quiesce',lambda:self.quiesce(gate,clock_gate))
            while self.s['status']=='DRAINING':
                before('install_by','DRAIN');self.b.sleep(2);run('observe',self.observe)
            need(self.s['status']=='DRAINED','DRAIN_STATE '+self.s['status'])
            step='install';before('install_by','INSTALL');run('install',self.install)
            run('verify',self.verify)
            step='resume';before('resume_by','RESUME');run('resume',self.resume)
        except Exception as e:
            self.record_error(step,e,began,label='session:'+str(step))
            # JP-105 r5: automatic rollback only after this process stopped the timers and read them back (stop_sent).
            # Intent without confirmation (write failed, stop call failed) is left as is for the owner: no rollback can
            # spend the stop budget on its behalf.
            if not self.s.get('stop_sent'):return {**self.public(),'steps':steps,**({'stop_unconfirmed':True} if self.s.get('stop_intent') else {})}
            try:
                run('rollback',self.rollback)
                while self.s['status']=='ROLLBACK_DRAINING' and self.seconds_to(gates['window_end'])>0:self.b.sleep(2);run('observe',self.observe)
                if self.s['status']=='ROLLBACK_READY':run('restore',self.restore)
            except Exception as e2:self.record_error('rollback',e2,began,label='session:rollback')
        self.s['session']['steps']=steps;self.save()
        return {**self.public(),'steps':steps}


def main(argv=None, *, backend=None):
    p=argparse.ArgumentParser();p.add_argument('action',choices=['preflight','session','backup','quiesce','observe','install','verify','resume','resume-unchanged','rollback','restore','status']);p.add_argument('--arg',type=P)
    for gate in ('quiesce-by','install-by','resume-by','window-end'):p.add_argument('--'+gate)
    p.add_argument('--rollback-reserve',type=int);a=p.parse_args(argv)
    b=backend if backend is not None else Native();c=began=None;result=None
    try:
        b.guard()
        if a.action=='status':
            # JP-107: status is read only: no directory, no command lock file, no state or error record is created.
            # It reads only an existing attempt under the existing command lock (opened read-only) and peer locks.
            lockfile=b.backup.parent/(ATTEMPT+'.command.lock')
            need(b.backup.parent.is_dir(),'NO_ATTEMPT')
            with peer_locks(b) as peers:
                need(lockfile.is_file() and not lockfile.is_symlink(),'NO_ATTEMPT')
                fd=os.open(lockfile,os.O_RDONLY|os.O_NOFOLLOW)
                try:
                    fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
                    c=Controller(b);c.peers=peers;need(c.s is not None,'NO_ATTEMPT');result=c.status(a.arg)
                finally:os.close(fd)
            print(json.dumps(result,ensure_ascii=False,indent=2));return 0
        # JP-107: every other command runs only with the sealed package intact, a root-written trust anchor for the
        # registry and this seal, and the common production lock held by the sealed deploy-staged.mjs ancestor;
        # refused before any directory, lock file or state is written.
        b.authorize()
        proof=b.shared_lock()[0];need(proof['status']=='HELD_BY_ANCESTOR',' '.join(['SHARED_DEPLOY_LOCK_NOT_HELD',proof['status'],*([proof['reason']] if proof.get('reason') else [])]))
        # One command at a time without creating a lock inside business data.
        b.backup.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
        with (b.backup.parent/(ATTEMPT+'.command.lock')).open('a') as lock:
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            # JP-105: other attempts' locks are held before this attempt's state is even read, and until after any state write.
            with peer_locks(b) as peers:
                try:
                    c=Controller(b);c.peers=peers;began=c.s['status'] if c.s else None
                    # JP-105 r1: forward steps only inside one session process (locks never released between them).
                    if getattr(b,'session_only',True):
                        need(a.action not in SESSION_ACTIONS and not (a.action=='observe' and (not c.s or c.s['status']!='ROLLBACK_DRAINING')),'SESSION_REQUIRED')
                    # Explicit rollback owns a separate continuation path; an earlier
                    # install/verify/resume error remains evidence, not a retry permit.
                    recovery_action=bool(c.s and (
                        (a.action=='observe' and c.s['status']=='ROLLBACK_DRAINING') or
                        (a.action=='restore' and c.s['status']=='ROLLBACK_READY')))
                    need(not c.s or not c.s.get('error') or a.action in ('status','rollback','resume-unchanged') or recovery_action,'ERROR_REQUIRES_REVIEW_NO_RETRY')
                    if a.action=='status':need(c.s is not None,'NO_ATTEMPT');result=c.status()
                    elif a.action=='backup':need(a.arg is not None,'PREFLIGHT_RECEIPT_REQUIRED');result=c.backup(load(a.arg))
                    elif a.action=='session':
                        need(a.arg is not None,'PREFLIGHT_RECEIPT_REQUIRED')
                        result=c.session(load(a.arg),{'quiesce_by':a.quiesce_by,'install_by':a.install_by,'resume_by':a.resume_by,'window_end':a.window_end,'rollback_reserve':a.rollback_reserve})
                    elif a.action=='resume-unchanged':need(c.s is not None,'NO_ATTEMPT');result=c.resume_unchanged()
                    else:result=getattr(c,a.action)()
                except Exception as e:
                    # Never auto-retry/restore/start timers following an unknown or interrupted state.
                    # JP-105 r1: error state is written here, while every lock is still held.
                    if c and c.s:c.record_error(a.action,e,began)
                    raise
        print(json.dumps(result,ensure_ascii=False,indent=2))
        if a.action=='session' and result.get('status')!='DEPLOYED_VERIFIED':return 2
    except Exception as e:
        if a.action=='preflight':
            result=e.report if isinstance(e,PreflightBlocked) else {'status':'PREFLIGHT_BLOCKED','reason':str(e),'blocked_paths':[readable(e.filename)] if isinstance(e,OSError) and e.filename else []}
            # JP-75: a dir already found unwritable is never dropped because something else failed after it.
            if c and not isinstance(e,PreflightBlocked):
                result['write_dirs']=c.write_rows;result['blocked_paths']+=[x for x in c.write_rows if not x['writable']]
            # JP-75: refused before the controller could start (state dir or its command lock): name the directory too.
            # A failed diagnosis must not replace the real reason above.
            if c is None and isinstance(e,OSError) and isinstance(e.filename,str):
                with contextlib.suppress(OSError,RuntimeError):
                    if P(e.filename).is_relative_to(b.backup.parent) or b.backup.parent.is_relative_to(e.filename):
                        row=writable_dir(nearest_dir(b.backup.parent),['backup','install','rollback'],[str(b.backup/'state.json')])
                        if not row['writable']:result['blocked_paths'].append(row)
            print(json.dumps({**result,'attempt':ATTEMPT},ensure_ascii=False));return 2
        print(json.dumps({'status':'STOPPED','reason':str(e),'attempt':ATTEMPT},ensure_ascii=False));return 2
    return 0
if __name__=='__main__':sys.exit(main())
