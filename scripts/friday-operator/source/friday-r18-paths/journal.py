"""SYNTHETIC phase comparator. No transaction/backup/lock/release engine.

Budgets are trusted caller inputs, prepared BEFORE operations. Unsupported Git
index/HEAD transitions refuse rather than infer a baseline from fresh capture.
"""
from __future__ import annotations
import copy
import hashlib
import os
from pathlib import Path
import stat
import struct
import sys

R = Path(__file__).resolve().parent.parent
sys.path.insert(0,str(R/'friday-r15-bridge'))
import capture_guard as g

class Refused(RuntimeError): pass

def need(ok, reason):
    if not ok: raise Refused(reason)

def seal(cap):
    cap.receipt['snapshotSha256']=g._digest(cap.snapshot)
    cap.receipt['catalogSha256']=g._digest({'catalog':cap.private_catalog,**cap.private_observations})

def index_entries(raw):
    need(type(raw) is bytes and raw[:4]==b'DIRC' and len(raw)>32 and hashlib.sha1(raw[:-20]).digest()==raw[-20:],'INDEX_BYTES_INVALID')
    version,count=struct.unpack('!II',raw[4:12]);need(version==2,'INDEX_VERSION_UNSUPPORTED')
    offset=12;rows=[]
    for _ in range(count):
        start=offset;need(offset+62<len(raw)-20,'INDEX_BYTES_INVALID')
        mode=struct.unpack('!I',raw[offset+24:offset+28])[0];oid=raw[offset+40:offset+60].hex();flags=struct.unpack('!H',raw[offset+60:offset+62])[0]
        end=raw.index(b'\0',offset+62);name=raw[offset+62:end].decode();need(flags&0x3000==0,'UNMERGED_INDEX')
        rows.append(f'{mode:o} {oid} 0\t{name}\0');offset=start+((end-start+1+7)//8)*8
    return ''.join(rows)

class PhaseJournal:
    def __init__(self, policy, expected, *, read_capture, binding, barrier, budgets=(), payloads=None, index_plans=None, stage_deltas=None):
        need(callable(read_capture) and callable(barrier),'PHASE_SUPPLIER_REQUIRED')
        self.policy=copy.deepcopy(policy); self.expected=copy.deepcopy(expected)
        self.read=read_capture; self.barrier=barrier; self.binding=copy.deepcopy(binding)
        self.budgets=iter(copy.deepcopy(tuple(budgets))); self.pending=None; self.events=[]
        g._validate(g._capture(self.expected))
        need(self.expected.receipt['evidence']=='SYNTHETIC','PHASE_NATIVE_LOCKED')
        need(self.expected.receipt['policySha256']==policy.expected_sha256,'PHASE_POLICY_BINDING')
        self.payloads=copy.deepcopy(payloads or {})
        self.index_plans=copy.deepcopy(index_plans or {})
        self.stage_deltas=copy.deepcopy(stage_deltas or {})
        self._payload_pin=self._payload_digest()
        self._expected_pin=g._digest(g._capture(self.expected))
        self._policy_pin=g._digest(self.policy.document)

    def _payload_digest(self):
        return g._digest({'stageDeltas':self.stage_deltas,'files':{label:{path:hashlib.sha256(raw).hexdigest() for path,raw in files.items()} for label,files in self.payloads.items()},'index':{k:hashlib.sha256(v).hexdigest() for k,v in self.index_plans.items()}})

    def restore_barrier(self):
        authorization=self.barrier()
        need(type(authorization) is dict and set(authorization)=={'round','runAllowed','leaseHeld','state'} and
             authorization['round']=='R16' and authorization['runAllowed'] is True and
             authorization['leaseHeld'] is True and authorization['state']=='OWNED',
             'PHASE_AUTHORIZATION_LOST')

    def _unchanged(self):
        need(self._payload_digest()==self._payload_pin,'PHASE_PAYLOAD_MUTATED')
        need(g._digest(g._capture(self.expected))==self._expected_pin and
             g._digest(self.policy.document)==self._policy_pin==self.policy.expected_sha256,
             'PHASE_BUDGET_MUTATED')

    def __call__(self):
        self.restore_barrier(); self._unchanged()
        guard=g.CaptureGuard(lambda:self.read(self.policy),self.expected,binding=self.binding)
        value=guard()
        self.restore_barrier()
        return value

    def before_operation(self,label,predicted,*,policy=None,expected=None,intents=None):
        self.restore_barrier(); self._unchanged()
        need(self.pending is None,'PHASE_ALREADY_PENDING')
        if policy is None:
            try: budget=self.budgets(label,copy.deepcopy(predicted)) if callable(self.budgets) else next(self.budgets)
            except StopIteration: raise Refused('PHASE_BUDGET_REQUIRED') from None
            need(set(budget)=={'label','policy','expected','intents'} and budget['label']==label,'PHASE_ORDER_MISMATCH')
            policy,expected,intents=(budget[k] for k in ('policy','expected','intents'))
        policy=copy.deepcopy(policy); expected=copy.deepcopy(expected); intents=copy.deepcopy(intents)
        g._validate(g._capture(expected))
        need(g._digest(policy.document)==policy.expected_sha256 and
             expected.receipt['policySha256']==policy.expected_sha256 and
             policy.document.get('phase',{}).get('name')==label,'PHASE_POLICY_BINDING')
        need(type(intents) is list, 'PHASE_EXPLICIT_WRITE_SET_REQUIRED')
        write_set={}
        repo=Path(policy.document['repo'])
        for intent in intents:
            need(type(intent) is dict and set(intent)=={'path','catalogKey','row'},'INTENT_SCOPE')
            path=Path(intent['path']); key=intent['catalogKey']; row=intent['row']
            need(path.is_absolute() and path.resolve()==path and key not in write_set,'INTENT_PATH_SCOPE')
            allowed = (key=='git:index' and path==repo/'.git/index') or (
                key=='repo:'+str(path.relative_to(repo)) if repo in path.parents else key=='unit:'+str(path))
            need(allowed,'INTENT_PATH_SCOPE')
            allowed_paths={repo/policy.document['config'],Path(policy.document['pinFile']),repo/'.git/index',*(repo/x for x in policy.document['changedPaths']),*(Path(policy.document['pinFile']).parent/('jcv-podcast-'+x+'.timer') for x in ('friday-cards-deadline','biaotai-preview','postclose'))}
            need(path in allowed_paths,'INTENT_PATH_SCOPE')
            if row is not None:
                raw=self.index_plans.get(label) if key=='git:index' else self.payloads.get(label,{}).get(str(path))
                need(type(raw) is bytes and len(raw)==row['bytes'] and hashlib.sha256(raw).hexdigest()==row['sha256'],'INTENT_PAYLOAD_MISMATCH')
                if key=='git:index':need(index_entries(raw)==predicted['index'],'INDEX_TREE_PREDICTION_MISMATCH')
                if path==Path(policy.document['pinFile']):
                    pairs=dict(line.removeprefix('Environment=').split('=',1) for line in raw.decode().splitlines() if line.startswith('Environment=PODCAST_VM_'))
                    need(pairs=={'PODCAST_VM_CONFIG_SHA256':policy.document['phase']['disk']['config'],'PODCAST_VM_MANIFEST_SHA256':policy.document['phase']['disk']['manifest']},'INTENT_POLICY_MISMATCH')
            old=self.expected.private_catalog.get(key)
            new=expected.private_catalog.get(key)
            if row is None:
                need(old is not None and new is None,'INTENT_REMOVE_SCOPE')
            else:
                need(set(row)=={'type','mode','uid','gid','bytes','sha256'} and row['type']=='file','INTENT_REGULAR_FILE_REQUIRED')
                need(new is not None and {k:v for k,v in new.items() if k not in ('dev','ino','pathSha256')}==row,'INTENT_EXPECTED_MISMATCH')
                if old: need(all(old[k]==row[k] for k in ('type','mode','uid','gid')),'INTENT_METADATA_CHANGE_FORBIDDEN')
                if key.startswith('unit:') or path==repo/policy.document['config']:
                    need(predicted.get('files',{}).get(str(path))==row,'INTENT_ADAPTER_PREDICTION_MISMATCH')
                elif key.startswith('repo:'):
                    need(predicted.get('code',{}).get(key[5:])==row,'INTENT_ADAPTER_PREDICTION_MISMATCH')
            write_set[key]=intent
        oldcat=self.expected.private_catalog; newcat=expected.private_catalog
        need(set(oldcat)^set(newcat) <= set(write_set),'PHASE_CATALOG_SCOPE_DRIFT')
        need(all(newcat.get(k)==v for k,v in oldcat.items() if k not in write_set),'PHASE_FOREIGN_EXPECTED_DRIFT')
        # Full expected is independently projected before this call; foreign fields
        # remain exact. Only the original Backend's declared own scope may move.
        old=self.expected.snapshot; new=expected.snapshot
        for field in set(policy.document)-{'head','source','manifestSha256','phase'}:
            need(policy.document[field]==self.policy.document[field],'PHASE_POLICY_SCOPE_DRIFT')
        for rel,h in self.policy.document['source'].items():
            if rel not in policy.document['changedPaths']:need(policy.document['source'].get(rel)==h,'PHASE_FOREIGN_SOURCE_DRIFT')
        source=copy.deepcopy(old['source']);source.update(manifest=policy.document['manifestSha256'],pins=len(policy.document['source']),exports=policy.document['exports'],sourceDigest=g._digest(policy.document['source']))
        need(source==new['source'],'PHASE_SOURCE_PREDICTION_MISMATCH')
        for field in ('untracked','ignoredCollisions','aliases'):
            need(old['dirty'][field]==new['dirty'][field],'PHASE_FOREIGN_STATUS_DRIFT')
        if 'git:index' in write_set:
            need(new['dirty']['indexSha']==write_set['git:index']['row']['sha256'] and new['dirty']['trackedIndexSha']==hashlib.sha256(predicted['index'].encode()).hexdigest(),'PHASE_INDEX_PREDICTION_MISMATCH')
        else:
            need(old['dirty']['indexSha']==new['dirty']['indexSha'] and old['dirty']['trackedIndexSha']==new['dirty']['trackedIndexSha'],'PHASE_INDEX_SCOPE')
        for key in set(old)-{'repo','source','config','pins','dirty','units','timers','freeBytes'}:
            need(old[key]==new[key],'PHASE_FOREIGN_EXPECTED_DRIFT')
        need(dict(old['repo'],head=predicted['head'])==new['repo'],'PHASE_HEAD_PREDICTION_MISMATCH')
        need(new['repo']['head']==policy.document['head'],'PHASE_POLICY_BINDING')
        need(new['units']=={k:v for k,v in newcat.items() if k.startswith('unit:')},'PHASE_UNIT_MIRROR_DRIFT')
        if label!='daemon-reload':
            need(old['pins']['loaded']==new['pins']['loaded'],'PHASE_LOADED_EARLY')
        if 'unit:'+policy.document['pinFile'] not in write_set:
            need(old['pins']['disk']==new['pins']['disk'],'PHASE_DISK_EARLY')
        if 'repo:'+policy.document['config'] not in write_set:
            need(old['config']==new['config'],'PHASE_CONFIG_EARLY')
        for lane,timer in new['timers'].items():
            own=predicted['timers'][lane]
            need(timer=={'enabled':own['UnitFileState']=='enabled','active':own['ActiveState']=='active','lastTrigger':own['LastTriggerUSec']},'PHASE_TIMER_PREDICTION_MISMATCH')
        need(set(new['timers'])=={k for k,v in predicted['timers'].items() if v['LoadState']!='not-found'},'PHASE_TIMER_SCOPE')
        obs_old=self.expected.private_observations; obs_new=expected.private_observations
        need(all(obs_old[k]==obs_new[k] for k in obs_old if k!='unitProperties'),'PHASE_FOREIGN_EXPECTED_DRIFT')
        need(set(obs_old['unitProperties'])==set(obs_new['unitProperties']),'PHASE_UNIT_SCOPE')
        for name,props in obs_old['unitProperties'].items():
            want=copy.deepcopy(props)
            if name.startswith('jcv-podcast-') and name.endswith('.timer'):
                lane=name[len('jcv-podcast-'):-len('.timer')]
                if lane in predicted['timers']:
                    row=predicted['timers'][lane]
                    want.update(row)
                    if row['ActiveState']!=props['ActiveState']: want['SubState']='waiting' if row['ActiveState']=='active' else 'dead'
            need(obs_new['unitProperties'][name]==want,'PHASE_UNIT_MIRROR_DRIFT')
        need([v for v in self.expected.contract_gaps if v!='deadline:ABSENT']==[v for v in expected.contract_gaps if v!='deadline:ABSENT'] and ('deadline:ABSENT' in expected.contract_gaps)==(predicted['timers']['friday-cards-deadline']['LoadState']=='not-found'),'PHASE_GAPS_CHANGED')
        phase=policy.document['phase']
        need(new['config']==phase['configSha256'] and new['pins']['disk']==phase['disk'] and
             all(v==phase['loaded'] for v in new['pins']['loaded'].values()),'PHASE_POLICY_BINDING')
        for key,intent in write_set.items():
            row=intent['row']
            if key=='repo:'+policy.document['config']: need(row is not None and row['sha256']==phase['configSha256'],'INTENT_POLICY_MISMATCH')
            if key=='unit:'+policy.document['pinFile']:
                need(row is not None and row['sha256']==policy.document.get('pinIntentSha256',row['sha256']),'INTENT_POLICY_MISMATCH')
        # Dirty status may change only exact own paths; every unrelated row and
        # delta stays compared, including ignored descendants and staged bytes.
        ownrels={k[5:] for k in write_set if k.startswith('repo:')}
        # A HEAD-only rollback changes porcelain for declared tree paths even
        # when the worktree and index already match baseline (including absence).
        # Earlier catalog/index checks still require no unbudgeted writes.
        if label=='rollback-head' and old['repo']['head']!=new['repo']['head'] and not write_set:
            ownrels.update(policy.document['changedPaths'])
        for part in ('status','entries'):
            before=old['dirty'][part]; after=new['dirty'][part]
            need({k:v for k,v in before.items() if k not in ownrels}=={k:v for k,v in after.items() if k not in ownrels},'PHASE_FOREIGN_STATUS_DRIFT')
        need(new['dirty']['stagedDeltaSha']==self.stage_deltas.get(label,old['dirty']['stagedDeltaSha']) and old['dirty']['unstagedDeltaSha']==new['dirty']['unstagedDeltaSha'],'PHASE_FOREIGN_DELTA_DRIFT')
        self.pending={'label':label,'intents':write_set,'bound':set(),'verified':False}
        self.policy=policy; self.expected=expected
        self._policy_pin=g._digest(policy.document); self._expected_pin=g._digest(g._capture(expected))
        self.events.append({'label':label,'status':'INTENT_BUDGETED','evidence':'SYNTHETIC'})

    def verified_fd(self,label,path,fd):
        self.restore_barrier(); self._unchanged()
        pending=self.pending
        need(pending is not None and pending['label']==label,'PHASE_ORDER_MISMATCH')
        candidates=[(k,v) for k,v in pending['intents'].items() if v['path']==str(path)]
        need(len(candidates)==1,'INTENT_PATH_SCOPE')
        key,intent=candidates[0]; need(key not in pending['bound'],'INTENT_ALREADY_BOUND')
        before=os.fstat(fd); h=hashlib.sha256(); os.lseek(fd,0,os.SEEK_SET)
        while True:
            block=os.read(fd,1024**2)
            if not block: break
            h.update(block)
        after=os.fstat(fd); link=os.stat(path,follow_symlinks=False)
        sig=lambda s:(s.st_dev,s.st_ino,s.st_mode,s.st_uid,s.st_gid,s.st_size,s.st_mtime_ns,s.st_ctime_ns)
        row={'type':'file','mode':stat.S_IMODE(before.st_mode),'uid':before.st_uid,'gid':before.st_gid,
             'bytes':before.st_size,'sha256':h.hexdigest()}
        need(stat.S_ISREG(before.st_mode) and sig(before)==sig(after)==sig(link) and row==intent['row'],'INTENT_FD_MISMATCH')
        locations=[self.expected.private_catalog[key]]
        if key.startswith('repo:'): locations.extend([self.expected.snapshot['dirty']['entries'][key[5:]]] if key[5:] in self.expected.snapshot['dirty']['entries'] else [])
        if key.startswith('unit:'): locations.append(self.expected.snapshot['units'][key])
        for target in locations: target.update(dev=before.st_dev,ino=before.st_ino)
        pending['bound'].add(key); seal(self.expected)
        self._expected_pin=g._digest(g._capture(self.expected))
        self.events.append({'label':label,'status':'OWN_FD_BOUND','evidence':'SYNTHETIC'})

    def verified_removed(self,label,path):
        need(self.pending is not None and self.pending['label']==label,'PHASE_ORDER_MISMATCH')
        matches=[k for k,v in self.pending['intents'].items() if v['path']==str(path) and v['row'] is None]
        need(len(matches)==1 and not Path(path).exists() and not Path(path).is_symlink(),'INTENT_REMOVE_MISMATCH')
        self.pending['bound'].add(matches[0])

    def index_bytes(self,label):
        return self.index_plans[label]

    def after_operation(self,label):
        self.restore_barrier(); self._unchanged()
        need(self.pending is not None and self.pending['label']==label,'PHASE_ORDER_MISMATCH')
        need(self.pending['bound']==set(self.pending['intents']),'PHASE_UNBOUND_WRITE')
        self()  # A whole fresh original-collector Capture, never a field subset.
        self.pending['verified']=True

    def committed(self,label):
        self.restore_barrier(); self._unchanged()
        need(self.pending is not None and self.pending['label']==label and self.pending['verified'],'PHASE_NOT_VERIFIED')
        self.events.append({'label':label,'status':'COMMITTED','evidence':'SYNTHETIC'})
        self.pending=None
