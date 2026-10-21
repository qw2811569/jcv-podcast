#!/usr/bin/env python3
"""Unprivileged algorithms plus explicitly labelled private Linux-FS proofs."""
from __future__ import annotations
import copy, gzip, hashlib, importlib.util, json, os, pathlib, subprocess, tarfile, tempfile, types, unittest

HERE=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("native_transaction",HERE/"native_transaction.py")
m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

class Refused(RuntimeError): pass
class Capture:
    def __init__(self,snapshot,private_catalog=None,contract_gaps=None,receipt=None,private_observations=None):
        self.snapshot=snapshot; self.private_catalog=private_catalog or {}; self.contract_gaps=contract_gaps or []
        self.receipt=receipt or {}; self.private_observations=private_observations or {}
class Guard:
    @staticmethod
    def _capture(c): return {k:copy.deepcopy(getattr(c,k)) for k in ('snapshot','private_catalog','contract_gaps','receipt','private_observations')}
    @staticmethod
    def _digest(v): return hashlib.sha256(json.dumps(v,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    @staticmethod
    def _semantic(v): return json.dumps(v,sort_keys=True,separators=(',',':'))
LANES=('recording-preflight','postclose','biaotai-preview','recording-refresh','recording-deadline','mainline-deadline','author','cards','mainline-preflight','release','friday-cards-deadline')
OLD_LANES=LANES[:-1]; INSTALL_UNITS=('jcv-podcast-friday-cards-deadline.timer','jcv-podcast-biaotai-preview.timer','jcv-podcast-postclose.timer')
operator=types.SimpleNamespace(OLD_LANES=OLD_LANES,LANES=LANES,INSTALL_UNITS=INSTALL_UNITS,DEADLINE=LANES[-1])
contracts=types.SimpleNamespace(Refused=Refused,Capture=Capture,guard=Guard,operator=operator)

class Boundary:
    """Test double of the ROOT boundary: the backend's mandatory intent hook
    sees a root-declared row and verifies the durable sealed INTENT."""
    def __init__(self): self.calls=[]; self.rows=[]; self.backend=None; self.intents=[]
    def expect(self,*rows): self.rows=copy.deepcopy(list(rows))
    def check_intent(self,intent):
        if not self.rows: raise Refused('CLOSED_ACTION_SEQUENCE_INVALID')
        row=self.rows.pop(0); kind=row if type(row) is str else row.get('kind')
        if intent.get('kind')!=kind or intent.get('action')!=row: raise Refused('CLOSED_ACTION_SEQUENCE_INVALID')
        if Guard._digest({k:v for k,v in intent.items() if k!='intentSha256'})!=intent.get('intentSha256'):
            raise Refused('CLOSED_ACTION_SEQUENCE_INVALID')
        if self.backend.read_intent({'id':intent['transaction']},intent['sequence'],intent['intentSha256'])!=intent:
            raise Refused('SEALED_INTENT_BINDING_INVALID')
        self.intents.append(intent['kind'])
    def accept(self,tx,result):
        return result['expected'],result['phase']
    def check(self,e,p,permit,lease,stage,*,lease_mode):
        self.calls.append((stage,lease_mode))
        if lease_mode=='guard': lease.check(False)
        if lease_mode=='marker': lease.check(True)
        if lease_mode=='released' and lease.fd is not None: raise Refused('NOT_RELEASED')

class Tests(unittest.TestCase):
    def setUp(self):
        self.t=tempfile.TemporaryDirectory(); root=pathlib.Path(self.t.name); self.repo=root/'repo'; self.repo.mkdir()
        self.vault=root/'vault'; self.vault.mkdir(mode=0o700); (self.vault/'transactions').mkdir(mode=0o700); (self.repo/'data').mkdir()
        self.original=self.repo/'original.bin'; self.original.write_bytes(b'\x00original\xffbytes')
        self.target=root/'target-config'; self.target.write_bytes(b'approved replacement')
        self.empty=self.repo/'empty'; self.empty.mkdir(); self.link=self.repo/'link'; self.link.symlink_to('original.bin')
        self.producer=self.repo/'producer.lock'; self.producer.write_bytes(b'')
        git_env={'HOME':str(root),'PATH':'/usr/bin:/bin','LC_ALL':'C',
                 'GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null','GIT_OPTIONAL_LOCKS':'0'}
        for args in [('init','--quiet'),('add','original.bin','link','producer.lock'),
                     ('-c','user.name=Private Fixture','-c','user.email=fixture@invalid',
                      'commit','--quiet','-m','private before')]:
            subprocess.run(['/usr/bin/git','--no-optional-locks',*args],cwd=self.repo,
                           env=git_env,check=True,capture_output=True)
        self.original_index=(self.repo/'.git/index').read_bytes()
        self.uid=os.getuid() or 65534; self.gid=os.getgid() or 65534
        if os.getuid()==0:
            for owned in [self.repo, *self.repo.rglob('*')]:
                if not owned.is_symlink(): os.chown(owned,self.uid,self.gid)
            os.lchown(self.link,self.uid,self.gid)
        if os.getuid()==0:
            # Genuine root -> nonzero controlled child needs search permission on
            # TemporaryDirectory's otherwise 0700 private parent.
            os.chmod(root,0o755); os.chmod(self.repo,0o755)
        self.config={'vaultRoot':str(self.vault),'repo':str(self.repo),'home':str(root),'identity':{'name':'PRIVATE_FIXTURE'},
                     'owner':{'name':'fixture','uid':self.uid,'gid':self.gid},
                     'producer':{'path':str(self.producer),'bytes':0,'sha256':hashlib.sha256(b'').hexdigest()},
                     'markerPath':str(self.repo/'data/.production-tick.lock'),
                     'configPath':str(self.original),'pinFile':str(self.repo/'pins.json'),
                     'unitInstallDir':str(self.repo/'units')}
        self.release={'id':'PRIVATE-SYNTHETIC','source':{'head':'1'*40,'manifest':'2'*64,'pins':1,'exports':1,
                      'manifestRef':{'sha256':'2'*64}},
                      'targetConfigRef':{'path':str(self.target),'bytes':len(self.target.read_bytes()),
                          'sha256':hashlib.sha256(self.target.read_bytes()).hexdigest()},'_private':{}}
        self.b=m.NativeBackend(self.config,contracts,self.release,None)
        def row(path,typ='file'):
            st=os.lstat(path); r={'type':typ,'mode':st.st_mode&0o7777,'uid':st.st_uid,'gid':st.st_gid,'dev':st.st_dev,'ino':st.st_ino}
            if typ=='file':
                raw=path.read_bytes(); r.update(bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest())
            if typ=='symlink': r['target']=os.readlink(path)
            return r
        catalog={'repo:':row(self.repo,'directory'),'repo:data':row(self.repo/'data','directory'),
                 'repo:original.bin':row(self.original),'repo:empty':row(self.empty,'directory'),
                 'repo:link':row(self.link,'symlink'),'git:index':{**row(self.repo/'.git/index'),
                    'pathSha256':hashlib.sha256(str(self.repo/'.git/index').encode()).hexdigest()}}
        catalog['config']=copy.deepcopy(catalog['repo:original.bin'])
        # File/WAL fixture has no manager or reference-holder seam. Active
        # timer ownership is exercised by the full typed canonical fixture.
        pins={'manifest':'0'*64,'config':'3'*64}; timers={x:{'enabled':i%2==0,'active':False,'lastTrigger':'n/a'} for i,x in enumerate(LANES)}
        snapshot={'repo':{'head':'0'*40},'source':{'manifest':'0'*64,'pins':1,'exports':1,'liveCommittedExact':True,'closureExact':True,'observedIndexLiveExact':True,'sourceDigest':'4'*64},
                  'config':'3'*64,'pins':{'disk':pins,'loaded':{x:copy.deepcopy(pins) for x in LANES}},'units':{},'timers':timers,
                  'runtime':{'data':catalog['repo:data']},
                  'dirty':{'status':{},'entries':{},'untracked':[], 'ignoredCollisions':[],
                           'aliases':{},'indexSha':'0'*64,'trackedIndexSha':'0'*64,
                           'stagedDeltaSha':'0'*64,'unstagedDeltaSha':'0'*64},
                  'writers':{'proc':[],'cgroup':[],'gaps':[],'locks':[],'excludedOwnLease':None},'lease':None}
        receipt={'entries':len(catalog),'snapshotSha256':'','catalogSha256':'','contractGaps':[]}
        observations={'aliases':{},'unitProperties':{},'cgroups':{},'kernelLocks':[]}
        self.cap=Capture(snapshot,catalog,[],receipt,observations)
        receipt['snapshotSha256']=Guard._digest(snapshot); receipt['catalogSha256']=Guard._digest({'catalog':catalog,**observations})
        self.plan=types.SimpleNamespace(before=copy.deepcopy(snapshot),target='1'*40,lease_token='secret',backup_upper_bytes=1024*1024,
                 deadline_enabled=True,deadline_active=True,changed_paths=('x',))
        plan_doc=copy.deepcopy(vars(self.plan)); plan_doc['changed_paths']=list(plan_doc['changed_paths'])
        self.release['_private']['planBytes']=json.dumps({'release':self.release['id'],'plan':plan_doc},
            sort_keys=True,separators=(',',':')).encode()
        self.b.release['_private']['planBytes']=self.release['_private']['planBytes']
        self.phase=self.b._phase_from_capture(self.cap,0)
        self.boundary=Boundary(); self.boundary.backend=self.b
        self.tx=self.b.begin(self.plan,self.cap,{'apply':object()},boundary=self.boundary)
        self.lease=self.b.checked_lease(self.tx,self.plan,self.uid,self.gid,'a'*64)

    def tearDown(self):
        self.b.close_originals()
        if self.lease.fd is not None: os.close(self.lease.fd); self.lease.fd=None
        if self.lease.marker_fd is not None: os.close(self.lease.marker_fd); self.lease.marker_fd=None
        self.t.cleanup()

    def run_step(self,action):
        self.boundary.expect(action)
        r=self.b.step(self.tx,self.cap,self.phase,action,{'apply':object()},self.lease,self.boundary)
        # Root-style independent reconstruction exclusively through sealed accessor.
        for outcome in r['outcomes']:
            intent=self.b.read_intent(self.tx,outcome['sequence'],outcome['intentSha256'])
            self.cap,self.phase=self.b.predict(self.cap,self.phase,intent,outcome)
        self.assertEqual(Guard._capture(self.cap),Guard._capture(r['expected'])); self.assertEqual(self.phase,r['phase'])
        return r

    def test_01_guard_marker_release_close_and_replay(self):
        for action in ('guard-acquire','prepare-backup','marker-publish','marker-release','guard-close'):
            self.assertEqual(self.run_step(action)['status'],'DONE')
        self.assertEqual(self.boundary.calls,[('before:begin','none'),('before:guard-acquire','none'),('after:guard-acquire','guard'),
          ('before:prepare-backup','guard'),('after:prepare-backup','guard'),
          ('before:marker-publish','guard'),('after:marker-publish','marker'),('before:marker-release','marker'),
          ('after:marker-release','guard'),('before:guard-close','guard'),('after:guard-close','released')])

    def test_02_existing_marker_is_never_cleaned(self):
        marker=pathlib.Path(self.config['markerPath']); marker.write_text('999999\n')
        self.run_step('guard-acquire'); self.run_step('prepare-backup')
        with self.assertRaisesRegex(Refused,'PRODUCTION_MARKER_BUSY'): self.run_step('marker-publish')
        self.assertEqual(marker.read_text(),'999999\n')

    def test_03_original_flock_loss_refuses_without_reacquire(self):
        self.run_step('guard-acquire'); import fcntl; fcntl.flock(self.lease.fd,fcntl.LOCK_UN)
        with self.assertRaisesRegex(Refused,'LEASE_ORIGINAL_FD_LOST'): self.lease.check(False)

    def test_04_replaced_producer_inode_refuses(self):
        self.run_step('guard-acquire'); moved=self.producer.with_suffix('.old'); self.producer.rename(moved); self.producer.write_bytes(b'')
        if os.getuid()==0: os.chown(self.producer,self.uid,self.gid)
        with self.assertRaisesRegex(Refused,'LEASE_ORIGINAL_FD_LOST'): self.lease.check(False)

    def test_04b_changed_original_producer_source_refuses(self):
        self.run_step('guard-acquire'); self.producer.write_bytes(b'foreign')
        with self.assertRaisesRegex(Refused,'LEASE_ORIGINAL_FD_LOST'): self.lease.check(False)

    def test_05_busy_flock_is_bidirectional(self):
        code="import fcntl,os,sys,time; f=os.open(sys.argv[1],os.O_RDONLY); fcntl.flock(f,fcntl.LOCK_EX); print('ready',flush=True); time.sleep(5)"
        kwargs={}
        if os.getuid()==0: kwargs['preexec_fn']=lambda:(os.setgid(self.gid),os.setuid(self.uid))
        p=subprocess.Popen(['python3','-c',code,str(self.producer)],stdout=subprocess.PIPE,text=True,**kwargs)
        try:
            self.assertEqual(p.stdout.readline().strip(),'ready')
            with self.assertRaisesRegex(Refused,'PRODUCER_BUSY'): self.run_step('guard-acquire')
        finally:
            p.terminate(); p.wait(); p.stdout.close()

    def test_06_sealed_intent_missing_hash_order_refuse(self):
        i=self.b.intent(self.tx,self.cap,self.phase,'guard-acquire')
        with self.assertRaisesRegex(Refused,'SEALED_INTENT_INVALID'): self.b.read_intent(self.tx,i['sequence'],'0'*64)
        with self.assertRaisesRegex(Refused,'SEALED_INTENT_INVALID'): self.b.read_intent(self.tx,i['sequence']+1,i['intentSha256'])

    def test_07_wider_and_wrong_before_patch_refuse(self):
        i=self.b.intent(self.tx,self.cap,self.phase,'guard-acquire')
        o={'transaction':self.tx['id'],'sequence':i['sequence'],'intentSha256':i['intentSha256'],'beforeSubject':i['beforeSubject'],
           'effects':[{'field':'evil','path':'','before':None,'after':1}]}
        with self.assertRaisesRegex(Refused,'OUTCOME_EFFECT_SCOPE'): self.b.predict(self.cap,self.phase,i,o)
        o['effects']=copy.deepcopy(i['authority']['effects'])
        for effect in o['effects']: effect['after']=effect['before']
        o['effects'][0]['before']='wrong'
        with self.assertRaisesRegex(Refused,'OUTCOME_BEFORE_MISMATCH'): self.b.predict(self.cap,self.phase,i,o)
        o['effects']=copy.deepcopy(i['authority']['effects'])
        for effect in o['effects']: effect['after']=effect['before']
        o['effects'].append(copy.deepcopy(o['effects'][-1]))
        with self.assertRaisesRegex(Refused,'OUTCOME_EFFECT_SCOPE'): self.b.predict(self.cap,self.phase,i,o)

    def test_08_wal_tamper_and_partial_intent_hold(self):
        self.b.intent(self.tx,self.cap,self.phase,'guard-acquire')
        result=self.b.recover(self.tx,object(),self.lease,boundary=self.boundary)
        self.assertEqual(set(result),{'expected','phase','outcomes','status'})
        self.assertEqual(result['status'],'HELD_REQUIRES_OWNER')
        self.assertEqual(self.b._records(self.tx['id'])[-1]['before'],'AMBIGUOUS_INTENT')

    def test_09_standalone_restore_never_deletes_marker(self):
        marker=pathlib.Path(self.config['markerPath']); marker.write_text('1\n')
        with self.assertRaisesRegex(Refused,'STALE_MARKER_REQUIRES_OWNER'): self.b.restore_lease(self.tx['id'],self.uid,self.gid,'a'*64)
        self.assertTrue(marker.exists())

    def test_10_node_observes_native_marker_busy(self):
        self.run_step('guard-acquire'); self.run_step('prepare-backup'); self.run_step('marker-publish')
        node=pathlib.Path(self.repo/'check.mjs'); source=(HERE.parent.parent/'podcast/tools/lib/production-lock.mjs').as_uri()
        node.write_text(f"import {{withProductionLock}} from {source!r}; console.log(JSON.stringify(await withProductionLock({str(self.repo)!r},async()=>1)))")
        out=subprocess.run(['node',str(node)],text=True,capture_output=True,check=True)
        self.assertTrue(json.loads(out.stdout)['busy'])

    def test_11_node_marker_blocks_native_and_is_preserved(self):
        marker=pathlib.Path(self.config['markerPath']); marker.write_text(f'{os.getpid()}\n')
        self.run_step('guard-acquire'); self.run_step('prepare-backup')
        with self.assertRaisesRegex(Refused,'PRODUCTION_MARKER_BUSY'): self.run_step('marker-publish')
        self.assertTrue(marker.exists())

    def test_12_real_archive_contains_bytes_metadata_index_link_and_empty_dir(self):
        self.run_step('guard-acquire'); self.run_step('prepare-backup')
        archive=self.b._txdir(self.tx['id'])/'backup.tar.gz'
        with tarfile.open(archive,'r:gz') as t:
            members={x.name:x for x in t.getmembers()}
            manifest=json.load(t.extractfile('MANIFEST.json'))
            bykey={x['key']:n for n,x in enumerate(manifest['entries'])}
            self.assertEqual(t.extractfile(f"objects/{bykey['repo:original.bin']}").read(),b'\x00original\xffbytes')
            self.assertEqual(t.extractfile(f"objects/{bykey['git:index']}").read(),self.original_index)
            self.assertTrue(members[f"objects/{bykey['repo:empty']}"].isdir())
            self.assertTrue(members[f"objects/{bykey['repo:link']}"].issym())
            self.assertEqual(members[f"objects/{bykey['repo:link']}"].linkname,'original.bin')

    def test_13_no_marker_before_verified_backup_and_drift_rejected(self):
        self.run_step('guard-acquire')
        with self.assertRaisesRegex(Refused,'BACKUP_NOT_VERIFIED'): self.run_step('marker-publish')
        self.assertFalse(pathlib.Path(self.config['markerPath']).exists())
        self.original.write_bytes(b'foreign')
        with self.assertRaisesRegex(Refused,'BASELINE_DRIFT'): self.run_step('prepare-backup')

    def test_14_load_returns_exact_envelope_expected_and_phase(self):
        self.run_step('guard-acquire'); self.run_step('prepare-backup')
        loaded=m.NativeBackend.load_transaction(self.config,contracts,self.tx['id'])
        self.assertEqual(loaded['applyEnvelopeBytes'],self.release['_private']['planBytes'])
        self.assertEqual(Guard._capture(loaded['expected']),Guard._capture(self.cap))
        self.assertEqual(loaded['phase'],self.phase)

    def test_15_truncated_archive_is_not_a_valid_readback(self):
        self.run_step('guard-acquire'); self.run_step('prepare-backup')
        archive=self.b._txdir(self.tx['id'])/'backup.tar.gz'; raw=archive.read_bytes(); archive.write_bytes(raw[:len(raw)//2])
        with self.assertRaises((tarfile.TarError,EOFError,gzip.BadGzipFile,OSError)):
            with tarfile.open(archive,'r:gz') as t: list(t)

    def test_16_actions_are_derived_not_descriptor_controlled(self):
        self.release['actions']=[{'kind':'evil'}]
        self.plan.before['timers'][OLD_LANES[0]]['active']=True
        got=self.b.actions(self.plan)
        self.assertEqual(got[0],{'kind':'timer','lane':OLD_LANES[0],'enabled':True,'active':False})
        self.assertIn({'kind':'ff','target':'1'*40},got)
        self.assertEqual(got[-1],{'kind':'timer','lane':LANES[-1],'enabled':True,'active':True})
        self.assertNotIn({'kind':'evil'},got)

    def test_17_exact_action_rejects_extra_caller_key(self):
        with self.assertRaisesRegex(Refused,'ACTION_NOT_ALLOWED'):
            self.b.intent(self.tx,self.cap,self.phase,{'kind':'ff','target':'1'*40,'command':['sh']})

    def test_18_backup_corruption_blocks_marker_publication(self):
        self.run_step('guard-acquire'); self.run_step('prepare-backup')
        archive=self.b._txdir(self.tx['id'])/'backup.tar.gz'
        with archive.open('ab') as stream: stream.write(b'foreign')
        with self.assertRaisesRegex(Refused,'BACKUP_NOT_VERIFIED'): self.run_step('marker-publish')
        self.assertFalse(pathlib.Path(self.config['markerPath']).exists())

    def test_19_begin_collision_never_resumes_unverified_wal(self):
        with self.assertRaisesRegex(Refused,'TRANSACTION_COLLISION'):
            self.b.begin(self.plan,self.cap,{'apply':object()},boundary=self.boundary)

    def test_20_intent_seals_exact_effect_scope_and_before_values(self):
        intent=self.b.intent(self.tx,self.cap,self.phase,'guard-acquire')
        self.assertEqual([(x['field'],x['path']) for x in intent['authority']['effects']],
            [('lease',''),('snapshot','writers'),('private_observations','kernelLocks')])
        self.assertEqual(intent['authority']['desired']['producerPath'],str(self.producer))
        self.assertEqual(intent['authority']['leaseModeBefore'],'none')
        self.assertEqual(intent['authority']['leaseModeAfter'],'guard')

    def test_25_ignored_marker_refuses_before_publishing_or_sealing_intent(self):
        (self.repo/'.git/info/exclude').write_text('/data/.production-tick.lock\n')
        self.run_step('guard-acquire'); self.run_step('prepare-backup')
        before=len(self.b._records(self.tx['id']))
        with self.assertRaisesRegex(Refused,'MARKER_GIT_IGNORED'):
            self.run_step('marker-publish')
        self.assertFalse(pathlib.Path(self.config['markerPath']).exists())
        self.assertEqual(len(self.b._records(self.tx['id'])),before)

    def test_26_prepare_retains_original_regular_and_symlink_inodes(self):
        original_inode=os.lstat(self.original).st_ino
        link_inode=os.lstat(self.link).st_ino
        self.run_step('guard-acquire'); self.run_step('prepare-backup')
        custody=self.b._txdir(self.tx['id'])/'originals'
        manifest=json.loads((custody/'manifest.json').read_bytes())['entries']
        rows={x['key']:x for x in manifest}
        self.assertEqual(os.lstat(custody/rows['repo:original.bin']['vault']).st_ino,original_inode)
        self.assertEqual(os.lstat(custody/rows['repo:link']['vault']).st_ino,link_inode)
        self.assertIn((self.tx['id'],'repo:original.bin'),self.b._original_fds)

    def test_27_begin_is_registered_before_transaction_contents(self):
        registration=self.b._txdir(self.tx['id']).parent/(self.tx['id']+'.begin')
        row=json.loads(registration.read_bytes())
        self.assertEqual(row['state'],'BEGIN_INTENT')
        self.assertEqual(row['transaction'],self.tx['id'])

    def test_28_mutable_checkpoint_is_not_authority(self):
        self.run_step('guard-acquire')
        contract=self.b._txdir(self.tx['id'])/'contract.json'
        row=json.loads(contract.read_bytes()); row['expected']['snapshot']['repo']['head']='f'*40
        contract.write_bytes(json.dumps(row,separators=(',',':'),sort_keys=True).encode())
        with self.assertRaisesRegex(Refused,'TRANSACTION_CHECKPOINT_INVALID'):
            m.NativeBackend.load_transaction(self.config,contracts,self.tx['id'])

    def test_29_broken_symlink_marker_blocks_fresh_restore_lease(self):
        marker=pathlib.Path(self.config['markerPath']); marker.symlink_to('missing')
        with self.assertRaisesRegex(Refused,'STALE_MARKER_REQUIRES_OWNER'):
            self.b.restore_lease(self.tx['id'],self.uid,self.gid,'a'*64)

    def test_30_file_apply_commit_fresh_restore_reinstates_original_inode(self):
        original=(os.lstat(self.original).st_dev,os.lstat(self.original).st_ino,
                  hashlib.sha256(self.original.read_bytes()).hexdigest())
        for action in ('guard-acquire','prepare-backup','marker-publish',{'kind':'config'},
                       'commit-seal','marker-release','guard-close'):
            self.assertEqual(self.run_step(action)['status'],'DONE')
        self.assertNotEqual(os.lstat(self.original).st_ino,original[1])
        fresh=m.NativeBackend(self.config,contracts,self.release,None)
        lease=fresh.restore_lease(self.tx['id'],self.uid,self.gid,'b'*64)
        history=fresh._verified_history(self.tx['id'])
        config_outcome=next(x for x in history['outcomes'] if x['kind']=='config')
        # Root-declared fresh table for a file-only COMMITTED history.
        self.boundary.backend=fresh
        self.boundary.expect('guard-acquire',{'kind':'restore-step','originalSequence':config_outcome['sequence'],
                             'originalIntentSha256':config_outcome['intentSha256']},'guard-close')
        try:
            result=fresh.restore_owned(self.tx['id'],object(),lease,boundary=self.boundary)
            self.assertEqual(self.boundary.intents[-3:],['guard-acquire','restore-step','guard-close'])
            self.assertEqual(result['status'],'DONE')
            self.assertEqual((os.lstat(self.original).st_dev,os.lstat(self.original).st_ino,
                hashlib.sha256(self.original.read_bytes()).hexdigest()),original)
            self.assertFalse(any(x.name.startswith('.restore-') for x in
                (fresh._txdir(self.tx['id'])/'originals').iterdir()))
        finally:
            if lease.fd is not None: os.close(lease.fd); lease.fd=None

    def test_21_forged_guard_proof_is_rejected(self):
        intent=self.b.intent(self.tx,self.cap,self.phase,'guard-acquire')
        lease_value={'state':'guard','transaction':self.tx['id'],'nonceSha256':'0'*64,
                     'pid':1,'startTicks':1,'bootId':'x','sourceSubject':'a'*64,
                     'producer':{'path':'/forged'},'marker':None}
        outcome={'schema':'friday-native-outcome/v1','transaction':self.tx['id'],
                 'sequence':intent['sequence'],'intentSha256':intent['intentSha256'],
                 'kind':'guard-acquire','beforeSubject':intent['beforeSubject'],
                 'effects':[{'field':'lease','path':'','before':None,'after':lease_value},
                            {'field':'snapshot','path':'writers','before':copy.deepcopy(self.cap.snapshot['writers']),'after':copy.deepcopy(self.cap.snapshot['writers'])},
                            {'field':'private_observations','path':'kernelLocks','before':[],'after':[]}],
                 'proof':{'producer':{'path':'/different'}},'status':'DONE'}
        with self.assertRaisesRegex(Refused,'OUTCOME_PROOF_INVALID'):
            self.b.predict(self.cap,self.phase,intent,outcome)

    def test_22_private_catalog_colon_key_is_atomic(self):
        self.cap.snapshot['filesystem']=self.repo.stat().st_dev
        after={
            'type':'file','mode':0o600,'uid':self.uid,'gid':self.gid,'dev':self.cap.snapshot['filesystem'],'ino':2,
            'bytes':1,'sha256':hashlib.sha256(b'x').hexdigest()}
        before={**after,'ino':3,'sha256':hashlib.sha256(b'y').hexdigest()}
        action={'kind':'unit','name':'jcv-podcast-friday-cards-deadline.timer'}
        # Exercise the projector with the configured absolute unit key.
        self.config['unitInstallDir']='/tmp/a'; self.b.config['unitInstallDir']='/tmp/a'
        key='unit:/tmp/a/'+action['name']; self.cap.private_catalog[key]=before
        self.cap.snapshot['units']={key:before}
        self.b.release['unitRefs']={action['name']:{'sha256':after['sha256'],'bytes':1}}
        intent=self.b.intent(self.tx,self.cap,self.phase,action)
        proof={'schema':'friday-native-unit-file/v1','creates':False,
               'file':{'path':'/tmp/a/'+action['name'],'after':after,'bytesSha256':after['sha256']}}
        outcome={'schema':'friday-native-outcome/v1','transaction':self.tx['id'],
                 'sequence':intent['sequence'],'intentSha256':intent['intentSha256'],
                 'kind':'unit','beforeSubject':intent['beforeSubject'],
                 'effects':[{'field':'private_catalog','path':key,'before':before,'after':after},
                            {'field':'snapshot','path':'units','before':{key:before},'after':{key:after}}],
                 'proof':proof,'status':'DONE'}
        projected,_=self.b.predict(self.cap,self.phase,intent,outcome)
        self.assertEqual(projected.private_catalog[key],after)

    def test_combined_timer_change_refuses_before_either_manager_call(self):
        lane=OLD_LANES[0]
        self.cap.snapshot['timers'][lane].update(enabled=False,active=False)
        def unexpected(*args,**kwargs):
            self.fail('combined request reached a native manager helper')
        helper=types.SimpleNamespace(run_unit_file_change=unexpected,run_timer_job=unexpected)
        self.b.contracts=types.SimpleNamespace(**vars(contracts),native_systemd=helper)
        with self.assertRaisesRegex(Refused,'TIMER_COMBINED_MUTATION_UNSUPPORTED'):
            self.b._timer(self.cap,{'kind':'timer','lane':lane,'enabled':True,'active':True})

    def test_23_timer_helper_receives_full_unit_properties(self):
        # The job is SYNTHETIC; the real twelve-field pure consumer is used.
        spec=importlib.util.spec_from_file_location('transaction_systemd_fixture',HERE/'native_systemd.py')
        systemd=importlib.util.module_from_spec(spec);spec.loader.exec_module(systemd)
        raw=(HERE/'native_systemd.py').read_bytes();source=hashlib.sha256(raw).hexdigest()
        lane=OLD_LANES[0];unit='jcv-podcast-'+lane+'.timer'
        props={key:'' for key in systemd.PROPS}
        props.update(LoadState='loaded',ActiveState='inactive',SubState='dead',UnitFileState='enabled',
                     Result='success',FragmentPath='/private/'+unit,InvocationID='1'*32)
        self.cap.private_observations['unitProperties'][unit]=props
        self.cap.snapshot['timers'][lane].update(active=False,lastTrigger='')
        after={**props,'ActiveState':'active','SubState':'waiting','InvocationID':'2'*32}
        def job(owner,home,operation,got_unit,before,**kwargs):
            self.assertEqual((operation,got_unit,before),('StartUnit',unit,props))
            self.assertIn('deadline_monotonic',kwargs)
            return {'schema':'friday-native-systemd-job/v1','operation':operation,'unit':unit,
                    'jobPath':'/org/freedesktop/systemd1/job/1','jobId':1,'result':'done',
                    'properties':after,'pid':os.getpid(),'startTicks':1,'sourceSha256':source,'foreignJobs':[]}
        helper=types.SimpleNamespace(PROPS=systemd.PROPS,_source_bytes=lambda:raw,
            run_timer_job=job,project_timer_activation=systemd.project_timer_activation)
        self.b.contracts=types.SimpleNamespace(**vars(contracts),native_systemd=helper)
        effects,proof=self.b._timer(self.cap,{'kind':'timer','lane':lane,'enabled':True,'active':True})
        self.assertEqual(proof['activation']['properties'],after)
        observed=next(p['after'] for p in effects if p['field']=='private_observations')
        self.assertEqual(observed[unit],after)
        self.assertEqual(self.cap.private_observations['unitProperties'][unit],props)

if __name__=='__main__': unittest.main(verbosity=2)
