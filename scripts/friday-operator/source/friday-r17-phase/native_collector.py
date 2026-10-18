"""Read-only R14 capture library. No import I/O. No release authority.

Native root parent never drops privilege. Child-only credentials for closed argv
Git/systemd/shared readers. Every capture does root /proc + cgroup twice.
"""
from __future__ import annotations
from dataclasses import dataclass
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import shlex
import stat
import subprocess
import urllib.request

IDENTITY = {'name':'jcv-dev','project':'jcv-dev-joyce-20260605','instanceId':'6713727124463636319'}
ORIGIN = 'https://github.com/qw2811569/jcv-podcast.git'
TARGET = '34975bbb20804c9361b7a5755c6038eedb55b50c'
DEADLINE = 'friday-cards-deadline'
LANES = ('recording-preflight','postclose','biaotai-preview','recording-refresh','recording-deadline','mainline-deadline','author','cards','mainline-preflight','release',DEADLINE)
PROTECTED = {
 'podcast/data/author-jobs/ep64/latest.json':'0f30cfc040bc9725501dcda0183bb8b942e344ffe8d2eea51aaa2f5f237c4b8e',
 'podcast/ep64/cowork/author-transaction.json':'872d84ffb32aedeeab679a2fa265aa6bdfbd9dcb823a90184e29b336a90c4172',
 'podcast/ep64/cowork/staged/broadcast-script.md':'2f78bf2a84056c0a42b1c49cd5475abe232fa1e14af2c899c4097a2e9b9d690c',
 'podcast/data/ep64-card-rescue/reservation.json':'cb25d2732f97d68310a17e7102e524823a2483ba67f785af684c772dd480a52f',
 'podcast/ep64/recording-binding.json':'c4ee26f0d897cffb31d31c210482c9b15eb38d15b40f89ee8dba5ad0da05b1ad',
 'podcast/ep64/wrapup-r2-receipts/firstory-public-description.html':'df86d919e06b497497e03a1f07d08255cf953bffbc286a8d44d22324392ce89f'}
SNAPSHOT_KEYS = {'identity','shared','repo','source','config','pins','dirty','runtime','protected','units','timers','services','writers','lease','coverage','freeBytes','filesystem'}
COVERAGE = ('metadataFresh','sharedBothHosts','allDirtyStagedUnstagedUntrackedIgnoredCollisions','allAliases','allRuntime','allEpisodes','sixProtected','allInstalledUnitsAndDropins','rootProcFdCgroupFresh','allLocksAndLeases','allSourceLiveCommittedClosure','capacitySameFilesystem','deadlineAbsenceRecorded','allLoadedPins')
PROPS = ('LoadState','ActiveState','SubState','UnitFileState','MainPID','ControlGroup','FragmentPath','DropInPaths','InvocationID','Result','LastTriggerUSec','NextElapseUSecRealtime')
PIN_KEYS = {'manifest':'PODCAST_VM_MANIFEST_SHA256','config':'PODCAST_VM_CONFIG_SHA256'}

class Refused(RuntimeError): pass

def need(ok, code):
    if not ok: raise Refused(code)

def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=True,allow_nan=False).encode()).hexdigest()

def sha(raw): return hashlib.sha256(raw).hexdigest()

def relpath(p):
    need(isinstance(p,str) and p and not p.startswith('/') and all(x not in ('','.','..') for x in p.split('/')),'UNSAFE_PATH')
    return p

def safe_absolute(p):
    p=Path(p)
    need(p.is_absolute() and str(p)==os.path.normpath(str(p)) and '..' not in p.parts,'UNSAFE_ABSOLUTE_PATH')
    return p

def _sig(st):
    return (st.st_dev,st.st_ino,st.st_mode,st.st_uid,st.st_gid,st.st_size,st.st_mtime_ns,st.st_ctime_ns)

def _open_dir(path):
    path=safe_absolute(path); fd=os.open('/',os.O_RDONLY|os.O_DIRECTORY)
    try:
        for part in path.parts[1:]:
            new=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd)
            os.close(fd); fd=new
        return fd
    except BaseException:
        os.close(fd); raise

def inventory(root, exclude=()):
    """Real fd-relative recursive inventory; never follows a symlink leaf/parent."""
    rows={}
    def walk(parent,name,key):
        before=os.stat(name,dir_fd=parent,follow_symlinks=False)
        row={'mode':stat.S_IMODE(before.st_mode),'uid':before.st_uid,'gid':before.st_gid,'dev':before.st_dev,'ino':before.st_ino}
        if stat.S_ISLNK(before.st_mode):
            row.update(type='symlink',target=os.readlink(name,dir_fd=parent))
        elif stat.S_ISDIR(before.st_mode):
            fd=os.open(name,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=parent)
            try:
                need(_sig(os.fstat(fd))==_sig(before),'DIRECTORY_RACE')
                row['type']='directory'
                for child in sorted(os.listdir(fd)):
                    sub=key+'/'+child if key else child
                    if sub not in exclude: walk(fd,child,sub)
                need(_sig(os.fstat(fd))==_sig(before),'DIRECTORY_RACE')
            finally: os.close(fd)
        elif stat.S_ISREG(before.st_mode):
            fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=parent)
            try:
                need(_sig(os.fstat(fd))==_sig(before),'FILE_RACE')
                h=hashlib.sha256()
                while True:
                    block=os.read(fd,1024**2)
                    if not block: break
                    h.update(block)
                need(_sig(os.fstat(fd))==_sig(before),'FILE_RACE')
                row.update(type='file',bytes=before.st_size,sha256=h.hexdigest())
            finally: os.close(fd)
        else: raise Refused('SPECIAL_FILE_IN_SCOPE')
        need(_sig(os.stat(name,dir_fd=parent,follow_symlinks=False))==_sig(before),'ENTRY_RACE')
        rows[key]=row
    root=safe_absolute(root)
    try:
        parent=_open_dir(root.parent)
        try: walk(parent,root.name,'')
        finally: os.close(parent)
    except OSError as error: raise Refused('READ_GAP') from error
    return rows

def read_regular(path):
    path=safe_absolute(path)
    try:
        parent=_open_dir(path.parent)
        try:
            fd=os.open(path.name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=parent)
            try:
                before=os.fstat(fd); need(stat.S_ISREG(before.st_mode),'REGULAR_REQUIRED')
                chunks=[]
                while True:
                    chunk=os.read(fd,1024**2)
                    if not chunk: break
                    chunks.append(chunk)
                need(_sig(before)==_sig(os.fstat(fd)),'FILE_RACE')
                need(_sig(before)==_sig(os.stat(path.name,dir_fd=parent,follow_symlinks=False)),'FILE_RACE')
                return b''.join(chunks)
            finally: os.close(fd)
        finally: os.close(parent)
    except OSError as error: raise Refused('READ_GAP') from error

@dataclass(frozen=True)
class Policy:
    document: dict
    expected_sha256: str

@dataclass
class Capture:
    snapshot: dict
    private_catalog: dict
    contract_gaps: list
    receipt: dict
    private_observations: dict

class NativeBackend:
    native=True
    repo=Path('/home/chenkuichen/app/jcv-podcast')
    home=Path('/home/chenkuichen')
    proc=Path('/proc')
    cgroup=Path('/sys/fs/cgroup')
    unit_dirs=(Path('/home/chenkuichen/.config/systemd/user'),Path('/home/chenkuichen/.config/systemd/user.control'),
               Path('/home/chenkuichen/.local/share/systemd/user'),Path('/etc/systemd/user'),
               Path('/usr/local/lib/systemd/user'),Path('/usr/lib/systemd/user'),Path('/run/systemd/user'),
               Path('/run/user/1001/systemd/user'),Path('/run/user/1001/systemd/transient'),
               Path('/run/user/1001/systemd/generator'),Path('/run/user/1001/systemd/generator.early'),Path('/run/user/1001/systemd/generator.late'))
    expected_protected=PROTECTED

    def __init__(self):
        # Runtime uid discovery, never during import.
        owner=pwd.getpwnam('chenkuichen')
        self.unit_dirs=tuple(Path(str(p).replace('/run/user/1001/','/run/user/'+str(owner.pw_uid)+'/')) for p in self.unit_dirs)

    def identity(self):
        fields={'name':'instance/name','project':'project/project-id','instanceId':'instance/id'}
        result={}
        # Ignore proxy environment; this is only the link-local metadata endpoint.
        opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
        for key,suffix in fields.items():
            request=urllib.request.Request('http://169.254.169.254/computeMetadata/v1/'+suffix,headers={'Metadata-Flavor':'Google'})
            try:
                with opener.open(request,timeout=5) as response:
                    need(response.headers.get('Metadata-Flavor')=='Google','METADATA_RESPONSE_INVALID')
                    result[key]=response.read(4096).decode().strip()
            except (OSError,ValueError) as error: raise Refused('METADATA_UNAVAILABLE') from error
        return result

    def root_check(self): need(os.geteuid()==0,'ROOT_REQUIRED')
    def boundary(self, stage): pass

    def command(self, kind, *args):
        static={'git-head':('rev-parse','HEAD'),'git-origin':('remote','get-url','origin'),
                'git-status':('status','--porcelain=v1','-z','--untracked-files=all','--ignored=matching'),
                'git-index':('rev-parse','--git-path','index'),
                'git-staged':('diff','--cached','--binary','--no-ext-diff','--no-textconv','HEAD','--'),
                'git-unstaged':('diff','--binary','--no-ext-diff','--no-textconv','--'),
                'git-tracked':('ls-files','-z','--stage'),
                'git-tree':('ls-tree','-rz','--full-tree','HEAD'),
                'git-ignored':('ls-files','--others','--ignored','--exclude-standard','-z'),
                'git-untracked':('ls-files','--others','--exclude-standard','-z')}
        if kind in static:
            need(not args,'COMMAND_ARGUMENT_INVALID'); return ('/usr/bin/git','-c','core.fsmonitor=false','-c','diff.autoRefreshIndex=false',*static[kind])
        if kind=='git-ancestor':
            need(len(args)==1 and re.fullmatch('[a-f0-9]{40}',args[0]),'TARGET_INVALID')
            return ('/usr/bin/git','merge-base','--is-ancestor','HEAD',args[0])
        if kind=='git-blob':
            need(len(args)==1 and re.fullmatch('[a-f0-9]{40}',args[0]),'BLOB_INVALID')
            return ('/usr/bin/git','cat-file','blob',args[0])
        if kind in ('unit-list','unit-files'):
            need(not args,'COMMAND_ARGUMENT_INVALID')
            return ('/usr/bin/systemctl','--user','list-units' if kind=='unit-list' else 'list-unit-files','--all','--plain','--no-legend','--no-pager','jcv-podcast*')
        if kind in ('unit-show','unit-env'):
            need(len(args)==1 and re.fullmatch(r'jcv-podcast[-@A-Za-z0-9_.]+\.(service|timer)',args[0]),'UNIT_INVALID')
            keys=PROPS if kind=='unit-show' else ('Environment',)
            return ('/usr/bin/systemctl','--user','show',args[0],*[x for k in keys for x in ('-p',k)],*(() if kind=='unit-show' else ('--value',)))
        if kind=='shared':
            need(not args,'COMMAND_ARGUMENT_INVALID')
            return ('/usr/bin/python3','-B',str(self.home/'.config/jcv-development/shared-context.py'),'check')
        raise Refused('COMMAND_NOT_ALLOWED')

    def execute(self, argv, drop=True):
        # Enforce the closed set at the process boundary too, not just builder call sites.
        argv=tuple(argv)
        static=('git-head','git-origin','git-status','git-index','git-staged','git-unstaged','git-tracked','git-tree','git-ignored','git-untracked','unit-list','unit-files','shared')
        allowed=any(argv==self.command(k) for k in static)
        if len(argv)==5 and argv[:4]==('/usr/bin/git','merge-base','--is-ancestor','HEAD'):
            allowed=argv==self.command('git-ancestor',argv[4])
        if len(argv)==4 and argv[:3]==('/usr/bin/git','cat-file','blob'):
            allowed=argv==self.command('git-blob',argv[3])
        if len(argv)>4 and argv[:3]==('/usr/bin/systemctl','--user','show'):
            allowed=any(argv==self.command(k,argv[3]) for k in ('unit-show','unit-env'))
        need(allowed,'COMMAND_NOT_ALLOWED')
        kwargs={}
        env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','LC_ALL':'C.UTF-8','HOME':str(self.home),'GIT_OPTIONAL_LOCKS':'0','GIT_TERMINAL_PROMPT':'0','PYTHONDONTWRITEBYTECODE':'1'}
        if drop:
            owner=pwd.getpwnam('chenkuichen')
            env.update(USER=owner.pw_name,LOGNAME=owner.pw_name,XDG_RUNTIME_DIR=f'/run/user/{owner.pw_uid}',DBUS_SESSION_BUS_ADDRESS=f'unix:path=/run/user/{owner.pw_uid}/bus')
            kwargs.update(user=owner.pw_uid,group=owner.pw_gid,extra_groups=os.getgrouplist(owner.pw_name,owner.pw_gid))
        try:
            p=subprocess.run(argv,cwd=self.repo,env=env,shell=False,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=90,**kwargs)
        except (OSError,subprocess.SubprocessError) as error: raise Refused('COMMAND_READER_FAILED') from error
        need(p.returncode==0,'COMMAND_READER_FAILED')
        return p.stdout
    def run(self, kind, *args): return self.execute(self.command(kind,*args))


def proc_audit(b):
    found=[]
    try: processes=sorted(b.proc.iterdir(),key=lambda p:p.name)
    except OSError as error: raise Refused('PROC_PERMISSION_GAP') from error
    for p in processes:
        if not p.name.isdigit() or (type(b) is NativeBackend and int(p.name)==os.getpid()): continue
        try:
            start=(p/'stat').read_text().rsplit(')',1)[1].split()[19]
            argv=(p/'cmdline').read_bytes().split(b'\0')
            lane=any(b'/podcast/tools/' in a or a.startswith(b'podcast/tools/') for a in argv)
            cg=(p/'cgroup').read_text()
            writes=[]
            for fd in (p/'fd').iterdir():
                try:
                    target=os.readlink(fd)
                    flags=[x.split()[1] for x in (p/'fdinfo'/fd.name).read_text().splitlines() if x.startswith('flags:')]
                    need(len(flags)==1,'FD_FLAGS_MISSING')
                    if int(flags[0],8)&3 and (target==str(b.repo) or target.startswith(str(b.repo)+'/')):
                        writes.append(sha(target.encode()))
                except (FileNotFoundError,ProcessLookupError):
                    if not p.exists(): break
                    raise Refused('FD_RACE')
            end=(p/'stat').read_text().rsplit(')',1)[1].split()[19]
            need(start==end,'PID_REUSED')
            if lane or writes or 'jcv-podcast' in cg:
                found.append({'pid':int(p.name),'startTicks':start,'laneProcess':lane,'writePathShas':sorted(writes),'cgroupSha':sha(cg.encode())})
        except (FileNotFoundError,ProcessLookupError):
            if p.exists(): raise Refused('PROC_INCOMPLETE')
        except PermissionError as error: raise Refused('PROC_PERMISSION_GAP') from error
        except (ValueError,IndexError,OSError) as error: raise Refused('PROC_AUDIT_FAILED') from error
    return found


def cgroup_audit(b, groups):
    rows={}
    try:
        for parent,dirs,files in os.walk(b.cgroup,followlinks=False,onerror=lambda e:(_ for _ in ()).throw(e)):
            path=Path(parent); rel='/'+str(path.relative_to(b.cgroup))
            if 'jcv-podcast' not in rel and not any(rel==g or rel.startswith(g.rstrip('/')+'/') for g in groups): continue
            need('cgroup.procs' in files,'CGROUP_PROCS_MISSING')
            raw=(path/'cgroup.procs').read_text()
            rows[rel]=sorted(int(v) for v in raw.split())
    except (OSError,ValueError) as error: raise Refused('CGROUP_PERMISSION_OR_RACE') from error
    for g in groups:
        # A populated service must not claim an unobserved cgroup.
        need(g in rows,'CGROUP_UNOBSERVED')
    return rows


def kernel_lock_audit(b):
    # Fixture backend supplies a real file too; absence is not an empty lock table.
    try:
        rows=[]
        for line in (b.proc/'locks').read_text().splitlines():
            words=line.split()
            need(len(words)>=8,'KERNEL_LOCK_FORMAT')
            if words[1]=='->': words.pop(1)
            need(len(words)>=8 and re.fullmatch(r'[0-9a-fA-F]+:[0-9a-fA-F]+:[0-9]+',words[5]),'KERNEL_LOCK_FORMAT')
            rows.append({'type':words[1],'scope':words[2],'access':words[3], 'pid':int(words[4]),'inodeKey':words[5],'start':words[6],'end':words[7]})
        return sorted(rows,key=lambda x:json.dumps(x,sort_keys=True))
    except (OSError,ValueError) as error: raise Refused('KERNEL_LOCK_PERMISSION_GAP') from error


def parse_status(raw):
    fields=raw.decode('utf-8','surrogateescape').split('\0'); result={}; i=0
    while i<len(fields) and fields[i]:
        field=fields[i]; need(len(field)>=4 and field[2]==' ','STATUS_INVALID')
        code,path=field[:2],field[3:]; relpath(path.rstrip('/')); result[path.rstrip('/')]=code
        i+=1
        if 'R' in code or 'C' in code:
            need(i<len(fields) and fields[i],'STATUS_RENAME_INVALID'); relpath(fields[i]); result[fields[i]]=code; i+=1
    return result


def _unit_state(b):
    names={'jcv-podcast@.service','jcv-podcast-lane-health.service','jcv-podcast-lane-health.timer'}
    for lane in LANES: names.update(('jcv-podcast-'+lane+'.timer','jcv-podcast@'+lane+'.service'))
    for kind in ('unit-list','unit-files'):
        for line in b.run(kind).decode().splitlines():
            tokens=line.split()
            if tokens and tokens[0]=='●': tokens=tokens[1:]
            if tokens: names.add(tokens[0])
    props={}; loaded={}
    for name in sorted(names):
        d=dict(line.split('=',1) for line in b.run('unit-show',name).decode().splitlines() if '=' in line)
        need(set(PROPS)<=set(d),'UNIT_PROPERTIES_INCOMPLETE')
        props[name]={k:d[k] for k in PROPS}
        if d['LoadState']!='not-found':
            need(d['LoadState']=='loaded','UNIT_LOAD_UNSUPPORTED')
            tokens=shlex.split(b.run('unit-env',name).decode()); pins={}
            for label,key in PIN_KEYS.items():
                values=[x.split('=',1)[1] for x in tokens if x.startswith(key+'=')]
                if values:
                    need(len(values)==1 and re.fullmatch('[a-f0-9]{64}',values[0]),'LOADED_PIN_INVALID'); pins[label]=values[0]
            loaded[name]=pins
    return props,loaded


def _sample(b,d):
    b.root_check()
    processes=proc_audit(b)
    props,loaded=_unit_state(b)
    groups={x['ControlGroup'] for x in props.values() if x['ControlGroup']}
    for g in groups: need(g.startswith('/') and '..' not in g.split('/'),'CGROUP_PATH_INVALID')
    cgroups=cgroup_audit(b,groups)
    catalog={'repo:'+k:v for k,v in inventory(b.repo,exclude=('.git',)).items()}
    # Record every alias at the repo's entry directory plus exact reviewed aliases.
    alias_paths={Path(p) for p in d['aliases']}
    for child in b.repo.parent.iterdir():
        if child.is_symlink(): alias_paths.add(child)
    for path in sorted(alias_paths):
        safe_absolute(path)
        try:
            rows=inventory(path)
        except Refused:
            raise Refused('ALIAS_READ_GAP')
        need(set(rows)=={''} and rows['']['type']=='symlink','DECLARED_ALIAS_NOT_SYMLINK')
        catalog['alias:'+str(path)]=rows['']
    for unitdir in b.unit_dirs:
        if unitdir.exists() or unitdir.is_symlink():
            unit_rows=inventory(unitdir)
            need(unit_rows['']['type']=='directory','UNIT_ROOT_ALIAS')
            catalog.update({'unit:'+str(unitdir)+('/'+k if k else ''):v for k,v in unit_rows.items()})
        else: catalog['unit:'+str(unitdir)]={'type':'ABSENT'}
    for x in props.values():
        paths=([x['FragmentPath']] if x['FragmentPath'] else [])+shlex.split(x['DropInPaths'])
        for p in paths:
            path=safe_absolute(p)
            # Fragment symlinks may resolve only inside already inventoried unit dirs.
            need(any(path==u or u in path.parents for u in b.unit_dirs),'UNIT_FRAGMENT_OUTSIDE_SCOPE')
            need('unit:'+str(path) in catalog,'UNIT_FRAGMENT_UNOBSERVED')
    status=parse_status(b.run('git-status'))
    tracked=b.run('git-tracked')
    index_path=Path(b.run('git-index').decode().strip())
    if not index_path.is_absolute(): index_path=b.repo/index_path
    index=read_regular(index_path)
    index_meta=inventory(index_path)['']
    ignored=b.run('git-ignored').decode('utf-8','surrogateescape').split('\0')
    untracked=b.run('git-untracked').decode('utf-8','surrogateescape').split('\0')
    dirty={'status':status,'entries':{p:catalog.get('repo:'+p,{'type':'ABSENT'}) for p in status},
           'stagedDeltaSha':sha(b.run('git-staged')),'unstagedDeltaSha':sha(b.run('git-unstaged')),
           'indexSha':sha(index),'trackedIndexSha':sha(tracked),'untracked':[x for x in untracked if x],
           'ignoredCollisions':[x for x in ignored if x and any(x.rstrip('/')==p or p.startswith(x.rstrip('/')+'/') or x.startswith(p+'/') for p in d['changedPaths'])],
           'aliases':{k[5:]:v for k,v in catalog.items() if k.startswith('repo:') and v.get('type')=='symlink'}}
    # Porcelain collapses ignored directories; expand their complete catalog.
    for key,row in catalog.items():
        if key.startswith('repo:'):
            path=key[5:]
            if any(path.startswith(parent+'/') for parent in status):
                dirty['entries'][path]=row
    # Also inspect the index entry itself (metadata, link refusal); bytes stay local.
    catalog['git:index']=dict(index_meta,pathSha256=sha(str(index_path).encode()))
    source={}
    index_rows={}
    for field in tracked.decode('utf-8','surrogateescape').split('\0'):
        if not field: continue
        meta,path=field.split('\t',1); mode,oid,stage=meta.split()
        need(stage=='0' and path not in index_rows,'UNMERGED_INDEX'); index_rows[path]=(mode,oid)
    head_rows={}
    for field in b.run('git-tree').decode('utf-8','surrogateescape').split('\0'):
        if not field: continue
        meta,path=field.split('\t',1); mode,kind,oid=meta.split()
        head_rows[path]=(mode,kind,oid)
    blob_shas={}
    def blob_sha(oid):
        if oid not in blob_shas: blob_shas[oid]=sha(b.run('git-blob',oid))
        return blob_shas[oid]
    for path,expected in d['source'].items():
        need(path in head_rows and head_rows[path][1]=='blob' and blob_sha(head_rows[path][2])==expected,'SOURCE_HEAD_DRIFT')
        relpath(path); row=catalog.get('repo:'+path,{})
        need(row.get('type')=='file' and row.get('sha256')==expected,'SOURCE_LIVE_DRIFT')
        need(bool(row['mode'] & 0o111)==bool(int(head_rows[path][0],8)&0o111),'SOURCE_MODE_DRIFT')
        need(path in index_rows and blob_sha(index_rows[path][1])==expected,'SOURCE_COMMITTED_DRIFT')
        source[path]=row['sha256']
    head=b.run('git-head').decode().strip(); need(head==d['head'],'HEAD_DRIFT')
    origin=b.run('git-origin').decode().strip(); need(origin==ORIGIN,'ORIGIN_DRIFT')
    b.run('git-ancestor',d['target'])
    shared=json.loads(b.run('shared'))
    need(shared.get('status')=='PASS' and all(shared.get(k)==v for k,v in d['shared'].items()),'SHARED_DRIFT')
    manifest=read_regular(b.repo/d['manifest']); need(sha(manifest)==d['manifestSha256'],'MANIFEST_DRIFT')
    value=json.loads(manifest); pins=value.get('files'); need(isinstance(pins,list) and pins,'MANIFEST_FILES_INVALID')
    pinmap={x['path']:x['sha256'] for x in pins}
    need(len(pinmap)==len(pins) and pinmap==d['source'],'MANIFEST_SOURCE_SCOPE_MISMATCH')
    config=read_regular(b.repo/d['config'])
    pinraw=read_regular(Path(d['pinFile'])).decode(); disk={}
    for label,key in PIN_KEYS.items():
        found=re.findall(r'^Environment='+key+r'=([a-f0-9]{64})$',pinraw,re.M)
        need(len(found)==1,'DISK_PIN_INVALID'); disk[label]=found[0]
    if 'phase' in d:
        need(sha(config)==d['phase']['configSha256'],'PHASE_CONFIG_DRIFT')
        need(disk==d['phase']['disk'],'DISK_PIN_DRIFT')
    else:
        need(disk=={'manifest':sha(manifest),'config':sha(config)},'DISK_PIN_DRIFT')
    protected={}
    for path,expected in b.expected_protected.items():
        row=catalog.get('repo:'+path,{})
        need(row.get('type')=='file' and row.get('sha256')==expected,'PROTECTED_DRIFT'); protected[path]=expected
    timers={}; services={}; loaded_lanes={}; gaps=['sharedBothHosts:peer_not_live_observed','R13_TARGET_0e84_REQUIRES_SEPARATE_R14_REVIEW','source.exports:independently_declared_not_discovered']
    for lane in LANES:
        timer=props['jcv-podcast-'+lane+'.timer']; service=props['jcv-podcast@'+lane+'.service']
        if timer['LoadState']=='not-found':
            need(lane==DEADLINE,'ORIGINAL_TIMER_MISSING'); gaps.append('deadline:ABSENT')
        else:
            need(timer['UnitFileState'] in ('enabled','disabled') and timer['ActiveState'] in ('active','inactive'),'TIMER_STATE_UNSUPPORTED')
            timers[lane]={'enabled':timer['UnitFileState']=='enabled','active':timer['ActiveState']=='active','lastTrigger':timer['LastTriggerUSec']}
        services[lane]={'active':service['ActiveState'] not in ('inactive','failed'),'pid':int(service['MainPID'] or '0'),
                        'cgroupPids':sorted({p for g,ps in cgroups.items() if service['ControlGroup'] and (g==service['ControlGroup'] or g.startswith(service['ControlGroup']+'/')) for p in ps}),
                        'invocation':service['InvocationID'],'properties':service}
        lp=loaded.get('jcv-podcast@'+lane+'.service')
        if lp is not None:
            need(lp==(d['phase']['loaded'] if 'phase' in d else disk),'LOADED_PIN_DRIFT'); loaded_lanes[lane]=lp
    runtime={k[5:]:v for k,v in catalog.items() if k.startswith('repo:') and (k[5:].startswith(('podcast/data/','podcast/.tmp/','.tmp/')) or k[5:] in ('podcast/data','podcast/.tmp','.tmp') or re.match(r'^podcast/ep[^/]*(/|$)',k[5:]))}
    locks={k:v for k,v in runtime.items() if any('lock' in x.lower() or 'lease' in x.lower() for x in k.split('/'))}
    # Discover aliases in unit trees too. Never dereference external symlink targets.
    aliases={k:v for k,v in catalog.items() if v.get('type')=='symlink'}
    coverage={k:False for k in COVERAGE}
    for k in ('metadataFresh','allDirtyStagedUnstagedUntrackedIgnoredCollisions','allAliases','allRuntime','allEpisodes','sixProtected','allInstalledUnitsAndDropins','rootProcFdCgroupFresh','capacitySameFilesystem','deadlineAbsenceRecorded'): coverage[k]=True
    coverage['allLoadedPins']=set(loaded_lanes)==set(LANES)
    # Git index blobs are not HEAD-tree proof, and arbitrary lock discovery is not lease ownership proof.
    gaps.extend(['source:transitive_closure_and_export_count_require_independent_review','locks:ownership_and_flock_not_asserted','R13_services_extra_properties','R13_units_absolute_catalog_keys','R13_dirty_full_catalog_and_aliases'])
    fs=os.stat(b.repo).st_dev; free=os.statvfs(b.repo)
    result={'identity':dict(IDENTITY),'shared':{'check':'PASS',**d['shared']},
            'repo':{'head':head,'origin':origin,'root':str(b.repo),'uid':os.stat(b.repo).st_uid,'targetIsDescendant':True},
            'source':{'manifest':sha(manifest),'pins':len(pins),'exports':d['exports'],'liveCommittedExact':True,'closureExact':False,'observedIndexLiveExact':True,'sourceDigest':digest(source)},
            'config':sha(config),'pins':{'disk':disk,'loaded':loaded_lanes},'dirty':dirty,'runtime':runtime,'protected':protected,
            'units':{k:v for k,v in catalog.items() if k.startswith('unit:')},'timers':timers,'services':services,
            'writers':{'proc':processes,'cgroup':[{ 'groupSha':sha(g.encode()),'pids':p} for g,p in cgroups.items() if p], 'gaps':[], 'locks':list(locks),'excludedOwnLease':None},
            'lease':None,'coverage':coverage,'freeBytes':free.f_bavail*free.f_frsize,'filesystem':fs}
    # Kernel lock rows are metadata only. Never infer lease ownership from a filename.
    kernel_locks=kernel_lock_audit(b)
    private={'catalog':catalog,'aliases':aliases,'unitProperties':props,'cgroups':cgroups,'kernelLocks':kernel_locks}
    # Bracket the entire file/Git read with fresh root audits, not a cached start audit.
    b.root_check()
    end_props,end_loaded=_unit_state(b)
    end_proc=proc_audit(b)
    end_groups=cgroup_audit(b,groups)
    need(end_props==props and end_loaded==loaded and end_proc==processes and end_groups==cgroups and kernel_lock_audit(b)==kernel_locks,'CAPTURE_RACE')
    return result,private,gaps


def capture(policy: Policy, backend=None):
    need(isinstance(policy,Policy) and re.fullmatch('[a-f0-9]{64}',policy.expected_sha256 or '') and digest(policy.document)==policy.expected_sha256,'POLICY_PIN_MISMATCH')
    # Freeze policy from mutation by another caller during the sample.
    d=json.loads(json.dumps(policy.document))
    b=NativeBackend() if backend is None else backend
    native=backend is None
    identity=b.identity(); need(identity==IDENTITY,'WRONG_HOST')
    b.root_check()
    base_keys={'repo','home','head','target','shared','manifest','manifestSha256','source','exports','config','pinFile','changedPaths','aliases'}
    need(set(d) in (base_keys,base_keys|{'phase'}),'POLICY_SCOPE_INVALID')
    if 'phase' in d:
        # Transitional states are a synthetic-only candidate, never native authority.
        need(backend is not None and getattr(b,'native',True) is False,'PHASE_NATIVE_LOCKED')
        phase=d['phase']
        need(type(phase) is dict and set(phase)=={'name','configSha256','disk','loaded'},'PHASE_SCOPE_INVALID')
        need(type(phase['name']) is str and re.fullmatch('[A-Za-z0-9:._-]{1,160}',phase['name']) is not None,'PHASE_NAME_INVALID')
        need(type(phase['configSha256']) is str and re.fullmatch('[a-f0-9]{64}',phase['configSha256']) is not None,'PHASE_CONFIG_INVALID')
        for key in ('disk','loaded'):
            pins=phase[key]
            need(type(pins) is dict and set(pins)=={'config','manifest'} and all(type(v) is str and re.fullmatch('[a-f0-9]{64}',v) is not None for v in pins.values()),'PHASE_PINS_INVALID')
    need(str(b.repo)==d['repo'] and str(b.home)==d['home'],'ROOT_SCOPE_INVALID')
    safe_absolute(d['repo']); safe_absolute(d['home']); safe_absolute(d['pinFile'])
    for k in ('head','target'): need(re.fullmatch('[a-f0-9]{40}',d[k]) is not None,'POLICY_COMMIT_INVALID')
    for k in ('manifest','config'): relpath(d[k])
    need(isinstance(d['aliases'],list) and all(isinstance(p,str) for p in d['aliases']),'POLICY_ALIAS_INVALID')
    for p in d['aliases']: safe_absolute(p)
    need(isinstance(d['source'],dict) and d['source'] and isinstance(d['changedPaths'],list),'POLICY_SOURCE_REQUIRED')
    for path,h in d['source'].items(): relpath(path); need(re.fullmatch('[a-f0-9]{64}',h) is not None,'POLICY_SOURCE_SHA_INVALID')
    for p in d['changedPaths']: relpath(p)
    need(type(d['exports']) is int and d['exports']>0,'POLICY_EXPORTS_INVALID')
    first,private,gaps=_sample(b,d)
    b.boundary('after-first')
    second,again,gaps2=_sample(b,d)
    # Disk capacity may change independently; never claim it is stable or >= reserve.
    left=dict(first); right=dict(second); left.pop('freeBytes'); right.pop('freeBytes')
    need(left==right and private==again and gaps==gaps2,'CAPTURE_RACE')
    need(b.identity()==identity,'METADATA_RACE')
    b.root_check()
    stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d(%a) %H:%M:%S UTC')
    receipt={'schema':'friday-r14-collector/v1','evidence':'NATIVE_READ_ONLY_UNREVIEWED' if native else 'SYNTHETIC',
             'at':stamp,'policySha256':policy.expected_sha256,'snapshotSha256':digest(second),
             'catalogSha256':digest(again),'entries':len(again['catalog']),'contractGaps':gaps,
             'formal':False,'deployAllowed':False,'rootAuditSamples':4,'target':d['target']}
    observations={k:v for k,v in again.items() if k!='catalog'}
    return Capture(second,again['catalog'],gaps,receipt,observations)


def main(argv=None):
    parser=argparse.ArgumentParser(description='Read-only native inspect; independently pin policy outside file.')
    parser.add_argument('mode',choices=['inspect']); parser.add_argument('--policy',required=True); parser.add_argument('--policy-sha256',required=True)
    args=parser.parse_args(argv)
    try:
        # CLI checks identity BEFORE reading the local policy document.
        backend=NativeBackend(); need(backend.identity()==IDENTITY,'WRONG_HOST'); backend.root_check()
        policy=Policy(json.loads(read_regular(Path(args.policy))),args.policy_sha256)
        result=capture(policy)
        print(json.dumps(result.receipt,sort_keys=True)); return 0
    except Refused as error:
        print(json.dumps({'status':'REFUSED','reason':str(error),'formal':False,'deployAllowed':False})); return 2
    except (OSError,ValueError,KeyError,TypeError):
        print(json.dumps({'status':'REFUSED','reason':'INVALID_INPUT_OR_READ_GAP','formal':False,'deployAllowed':False})); return 2

if __name__=='__main__': raise SystemExit(main())
