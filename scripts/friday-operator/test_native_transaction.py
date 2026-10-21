#!/usr/bin/env python3
"""Unprivileged algorithms plus explicitly labelled private Linux-FS proofs."""
from __future__ import annotations
import copy, hashlib, importlib.util, json, os, pathlib, subprocess, tempfile, types, unittest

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
contracts=types.SimpleNamespace(Refused=Refused,Capture=Capture,guard=Guard)

class Boundary:
    def __init__(self): self.calls=[]
    def check(self,e,p,permit,lease,stage,*,lease_mode):
        self.calls.append((stage,lease_mode))
        if lease_mode=='guard': lease.check(False)
        if lease_mode=='marker': lease.check(True)
        if lease_mode=='released' and lease.fd is not None: raise Refused('NOT_RELEASED')

class Tests(unittest.TestCase):
    def setUp(self):
        self.t=tempfile.TemporaryDirectory(); root=pathlib.Path(self.t.name); self.repo=root/'repo'; self.repo.mkdir()
        self.vault=root/'vault'; self.vault.mkdir(mode=0o700); (self.repo/'data').mkdir()
        self.producer=self.repo/'producer.lock'; self.producer.write_bytes(b'')
        self.uid=os.getuid() or 65534; self.gid=os.getgid() or 65534
        if os.getuid()==0: os.chown(self.producer,self.uid,self.gid); os.chown(self.repo/'data',self.uid,self.gid)
        if os.getuid()==0:
            # Genuine root -> nonzero controlled child needs search permission on
            # TemporaryDirectory's otherwise 0700 private parent.
            os.chmod(root,0o755); os.chmod(self.repo,0o755)
        self.config={'vaultRoot':str(self.vault),'repo':str(self.repo),'identity':{'name':'PRIVATE_FIXTURE'},
                     'producer':{'path':str(self.producer),'markerPath':str(self.repo/'data/.production-tick.lock'),
                                 'bytes':0,'sha256':hashlib.sha256(b'').hexdigest()}}
        self.release={'id':'PRIVATE-SYNTHETIC','backupUpperBytes':4096,'actions':[]}
        self.b=m.NativeBackend(self.config,contracts,self.release,None)
        self.plan=types.SimpleNamespace(lease_token='secret',backup_upper_bytes=4096)
        self.cap=Capture({'lease':None}); self.phase={'sequence':0,'expectedCaptureSubject':hashlib.sha256(Guard._semantic(Guard._capture(self.cap)).encode()).hexdigest()}
        self.boundary=Boundary(); self.tx=self.b.begin(self.plan,self.cap,{'apply':object()},boundary=self.boundary)
        self.lease=self.b.checked_lease(self.tx,self.plan,self.uid,self.gid,'a'*64)

    def tearDown(self):
        if self.lease.fd is not None: os.close(self.lease.fd); self.lease.fd=None
        if self.lease.marker_fd is not None: os.close(self.lease.marker_fd); self.lease.marker_fd=None
        self.t.cleanup()

    def run_step(self,action):
        r=self.b.step(self.tx,self.cap,self.phase,action,{'apply':object()},self.lease,self.boundary)
        # Root-style independent reconstruction exclusively through sealed accessor.
        for outcome in r['outcomes']:
            intent=self.b.read_intent(self.tx,outcome['sequence'],outcome['intentSha256'])
            self.cap,self.phase=self.b.predict(self.cap,self.phase,intent,outcome)
        self.assertEqual(Guard._capture(self.cap),Guard._capture(r['expected'])); self.assertEqual(self.phase,r['phase'])
        return r

    def test_01_guard_marker_release_close_and_replay(self):
        for action in ('guard-acquire','marker-publish','marker-release','guard-close'):
            self.assertEqual(self.run_step(action)['status'],'DONE')
        self.assertEqual(self.boundary.calls,[('before:guard-acquire','none'),('after:guard-acquire','guard'),
          ('before:marker-publish','guard'),('after:marker-publish','marker'),('before:marker-release','marker'),
          ('after:marker-release','guard'),('before:guard-close','guard'),('after:guard-close','released')])

    def test_02_existing_marker_is_never_cleaned(self):
        marker=pathlib.Path(self.config['producer']['markerPath']); marker.write_text('999999\n')
        self.run_step('guard-acquire')
        with self.assertRaisesRegex(Refused,'PRODUCTION_MARKER_BUSY'): self.run_step('marker-publish')
        self.assertEqual(marker.read_text(),'999999\n')

    def test_03_original_flock_loss_refuses_without_reacquire(self):
        self.run_step('guard-acquire'); import fcntl; fcntl.flock(self.lease.fd,fcntl.LOCK_UN)
        with self.assertRaisesRegex(Refused,'LEASE_ORIGINAL_FD_LOST'): self.lease.check(False)

    def test_04_replaced_producer_inode_refuses(self):
        self.run_step('guard-acquire'); moved=self.producer.with_suffix('.old'); self.producer.rename(moved); self.producer.write_bytes(b'')
        if os.getuid()==0: os.chown(self.producer,self.uid,self.gid)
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
        o['effects']=[{'field':'lease','path':'','before':'wrong','after':None}]
        with self.assertRaisesRegex(Refused,'OUTCOME_BEFORE_MISMATCH'): self.b.predict(self.cap,self.phase,i,o)

    def test_08_wal_tamper_and_partial_intent_hold(self):
        self.b.intent(self.tx,self.cap,self.phase,'guard-acquire')
        result=self.b.recover(self.tx,object(),self.lease,boundary=self.boundary)
        self.assertEqual(set(result),{'expected','phase','outcomes','status'})
        self.assertEqual(result['status'],'HELD_REQUIRES_OWNER')
        self.assertEqual(self.b._records(self.tx['id'])[-1]['before'],'AMBIGUOUS_INTENT')

    def test_09_standalone_restore_never_deletes_marker(self):
        marker=pathlib.Path(self.config['producer']['markerPath']); marker.write_text('1\n')
        with self.assertRaisesRegex(Refused,'STALE_MARKER_REQUIRES_OWNER'): self.b.restore_lease(self.tx['id'],self.uid,self.gid,'a'*64)
        self.assertTrue(marker.exists())

    def test_10_node_observes_native_marker_busy(self):
        self.run_step('guard-acquire'); self.run_step('marker-publish')
        node=pathlib.Path(self.repo/'check.mjs'); source=(HERE.parent.parent/'podcast/tools/lib/production-lock.mjs').as_uri()
        node.write_text(f"import {{withProductionLock}} from {source!r}; console.log(JSON.stringify(await withProductionLock({str(self.repo)!r},async()=>1)))")
        out=subprocess.run(['node',str(node)],text=True,capture_output=True,check=True)
        self.assertTrue(json.loads(out.stdout)['busy'])

    def test_11_node_marker_blocks_native_and_is_preserved(self):
        marker=pathlib.Path(self.config['producer']['markerPath']); marker.write_text(f'{os.getpid()}\n')
        self.run_step('guard-acquire')
        with self.assertRaisesRegex(Refused,'PRODUCTION_MARKER_BUSY'): self.run_step('marker-publish')
        self.assertTrue(marker.exists())

if __name__=='__main__': unittest.main(verbosity=2)
