#!/usr/bin/env python3
"""Private real-Git tests for the native fast-forward primitive.

The Capture/approval objects below are explicitly synthetic host/manager edges;
Git itself, its index, commits, owner drop and working-tree transition are real.
"""
import copy, hashlib, importlib.util, json, os, pathlib, pwd, stat, subprocess, tempfile, types, unittest

HERE=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('native_transaction',HERE/'native_transaction.py')
m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
# Explicit frozen verified-bytes fixture for the root bootstrap edge.  This is
# test scaffolding only; it is not production custody or D1 evidence.
m._VERIFIED_BUNDLE={"native_transaction.py":(HERE/'native_transaction.py').read_bytes()}

class Refused(Exception): pass
class Capture:
    def __init__(self,snapshot,private_catalog,contract_gaps,receipt,private_observations):
        self.snapshot=snapshot; self.private_catalog=private_catalog; self.contract_gaps=contract_gaps
        self.receipt=receipt; self.private_observations=private_observations
class Guard:
    @staticmethod
    def _capture(c): return {k:copy.deepcopy(getattr(c,k)) for k in ('snapshot','private_catalog','contract_gaps','receipt','private_observations')}
    @staticmethod
    def _digest(v): return hashlib.sha256(json.dumps(v,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    @staticmethod
    def _semantic(v): return json.dumps(v,sort_keys=True,separators=(',',':'))
contracts=types.SimpleNamespace(Refused=Refused,Capture=Capture,guard=Guard,
    operator=types.SimpleNamespace(LANES=(),OLD_LANES=(),INSTALL_UNITS=(),DEADLINE='deadline'))

def file_row(path):
    st=os.lstat(path); raw=path.read_bytes()
    return {'type':'file','mode':stat.S_IMODE(st.st_mode),'uid':st.st_uid,'gid':st.st_gid,
            'dev':st.st_dev,'ino':st.st_ino,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
def dir_row(path):
    st=os.lstat(path); return {'type':'directory','mode':stat.S_IMODE(st.st_mode),'uid':st.st_uid,
            'gid':st.st_gid,'dev':st.st_dev,'ino':st.st_ino}

class RealGitFF(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); root=pathlib.Path(self.tmp.name); os.chmod(root,0o755)
        self.repo=root/'repo'; self.repo.mkdir(); self.vault=root/'vault'; self.vault.mkdir()
        account=pwd.getpwnam('nobody') if os.geteuid()==0 else pwd.getpwuid(os.getuid())
        self.uid=account.pw_uid;self.gid=account.pw_gid
        def git(*args,check=True):
            return subprocess.run(['/usr/bin/git',*args],cwd=self.repo,check=check,
                stdout=subprocess.PIPE,stderr=subprocess.PIPE,
                env={'PATH':'/usr/bin:/bin','HOME':str(root),'LC_ALL':'C'},
                preexec_fn=(lambda:(os.setgroups([]),os.setgid(self.gid),os.setuid(self.uid))) if os.geteuid()==0 else None)
        self.git=git
        os.chown(self.repo,self.uid,self.gid)
        git('init','-q'); git('config','user.name','Fixture'); git('config','user.email','fixture@example.invalid')
        (self.repo/'.gitignore').write_text('ignored\n'); (self.repo/'change').write_text('old\n')
        (self.repo/'delete').write_text('delete\n'); (self.repo/'keep').write_text('clean\n')
        (self.repo/'deploy').mkdir(); manifest={'files':[{'path':'change','sha256':hashlib.sha256(b'old\n').hexdigest(),'bytes':4}]}
        # The target manifest pins the target version of change.
        (self.repo/'deploy/vm-runtime-manifest.json').write_text(json.dumps(manifest,sort_keys=True,separators=(',',':')))
        for p in self.repo.rglob('*'):
            if '.git' not in p.parts: os.chown(p,self.uid,self.gid)
        git('add','.'); git('commit','-qm','before'); self.before=git('rev-parse','HEAD').stdout.decode().strip()
        (self.repo/'change').write_text('new\n'); (self.repo/'delete').unlink(); (self.repo/'nested').mkdir(); (self.repo/'nested/add').write_text('add\n')
        manifest['files'][0]['sha256']=hashlib.sha256(b'new\n').hexdigest()
        (self.repo/'deploy/vm-runtime-manifest.json').write_text(json.dumps(manifest,sort_keys=True,separators=(',',':')))
        (self.repo/'added-link').symlink_to('keep');os.lchown(self.repo/'added-link',self.uid,self.gid)
        for p in (self.repo/'change',self.repo/'nested',self.repo/'nested/add'): os.chown(p,self.uid,self.gid)
        git('add','.'); git('commit','-qm','target'); self.target=git('rev-parse','HEAD').stdout.decode().strip()
        # Exercise the supported closed layout with a nested symbolic branch.
        # Packed-only active refs are deliberately refused because creating a
        # missing parent is outside the physical-parent restore policy.
        git('checkout','-qb','team/topic',self.before)
        # Foreign state that FF must preserve.
        (self.repo/'keep').write_text('foreign dirty\n'); (self.repo/'untracked').write_text('u'); (self.repo/'ignored').write_text('i')
        for p in (self.repo/'keep',self.repo/'untracked',self.repo/'ignored'): os.chown(p,self.uid,self.gid)
        rawtree=git('ls-tree','-rz','-r','--full-tree',self.target).stdout; rows=[]
        for field in rawtree.split(b'\0'):
            if not field: continue
            meta,name=field.split(b'\t',1); mode,typ,blob=meta.decode().split(); path=name.decode()
            raw=git('cat-file','blob',blob).stdout
            rows.append({'path':path,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'mode':mode,'type':typ,'blob':blob})
        manifest_path=self.vault/'manifest.json'; manifest_raw=git('show',self.target+':deploy/vm-runtime-manifest.json').stdout
        manifest_path.write_bytes(manifest_raw); os.chmod(manifest_path,0o644)
        tree=git('rev-parse',self.target+'^{tree}').stdout.decode().strip()
        source={'head':self.target,'tree':tree,'artifactRef':{'path':str(self.vault/'artifact'),'bytes':0,'sha256':'0'*64},
          'manifestRef':{'path':str(manifest_path),'bytes':len(manifest_raw),'sha256':hashlib.sha256(manifest_raw).hexdigest()},
          'pins':1,'exports':len(rows),'rows':rows,'nativeRows':rows,
          'sourceManifestRef':{'path':str(self.vault/'source.json'),'bytes':0,'sha256':'0'*64}}
        self.release={'id':'PRIVATE-SYNTHETIC','source':source}
        index=self.repo/'.git/index'; tracked=git('ls-files','-z','--stage').stdout
        status={}; catalog={'repo:':dir_row(self.repo),'git:index':{**file_row(index),'pathSha256':hashlib.sha256(str(index).encode()).hexdigest()}}
        for key,path in m._ff_git_paths(self.repo).items():
            if key!='git:index': catalog[key]=file_row(path) if path.exists() else {'type':'ABSENT'}
        gitdir=self.repo/'.git'; parents={gitdir}
        for path in m._ff_git_paths(self.repo).values():
            parent=path.parent
            while parent != gitdir.parent:
                parents.add(parent)
                if parent==gitdir:break
                parent=parent.parent
        for path in parents:
            catalog['git-parent:'+str(path.relative_to(gitdir))]=dir_row(path)
        for p in self.repo.rglob('*'):
            if '.git' in p.parts: continue
            rel=str(p.relative_to(self.repo)); catalog['repo:'+rel]=dir_row(p) if p.is_dir() else file_row(p)
        dirty={'status':status,'entries':{},'untracked':['untracked'],'ignoredCollisions':['ignored'],'aliases':{},
          'indexSha':hashlib.sha256(index.read_bytes()).hexdigest(),'trackedIndexSha':hashlib.sha256(tracked).hexdigest(),
          'stagedDeltaSha':hashlib.sha256(b'').hexdigest(),'unstagedDeltaSha':'f'*64}
        summary={'manifest':'0'*64,'pins':1,'exports':4,'liveCommittedExact':True,'closureExact':True,
                 'observedIndexLiveExact':True,'sourceDigest':'1'*64}
        snapshot={'repo':{'head':self.before},'source':summary,'dirty':dirty,'runtime':{},'lease':None,
                  'config':'2'*64,'pins':{'disk':{},'loaded':{}},'units':{},'timers':{},'writers':{}}
        receipt={'snapshotSha256':'','catalogSha256':'','entries':len(catalog),'contractGaps':[]}
        observations={'kernelLocks':[],'aliases':{},'unitProperties':{},'cgroups':{}}
        self.cap=Capture(snapshot,catalog,[],receipt,observations)
        receipt['snapshotSha256']=Guard._digest(snapshot); receipt['catalogSha256']=Guard._digest({'catalog':catalog,**observations})
        self.config={'repo':str(self.repo),'home':str(root),'owner':{'name':'nobody','uid':self.uid,'gid':self.gid},
                     'producer':{'path':str(self.repo/'producer')},'markerPath':str(self.repo/'marker'),'vaultRoot':str(self.vault)}
        self.config['owner']['name']=account.pw_name
        self.backend=m.NativeBackend(self.config,contracts,self.release,None)
        self.phase=self.backend._phase_from_capture(self.cap,0)
        self.tx={'id':'a'*64,'planDigest':'b'*64,'baselineSubject':'c'*64}; (self.vault/'transactions'/self.tx['id']).mkdir(parents=True)
        self.backend._leases[self.tx['id']]=types.SimpleNamespace(source='d'*64)
        (self.vault/'transactions'/self.tx['id']/'wal.jsonl').write_bytes(b'')
        plan={'target':self.target}; (self.vault/'transactions'/self.tx['id']/'contract.json').write_text(json.dumps({'plan':plan}))
        self.backend.actions=lambda plan:[{'kind':'ff','target':self.target}]
        # This fixture builds the transaction without begin(); record the same
        # immutable original catalog begin() freezes for pure projection.
        self.backend._original_catalogs[self.tx['id']]=copy.deepcopy(self.cap.private_catalog)

    def tearDown(self): self.tmp.cleanup()

    def test_real_ff_projects_complete_owned_delta_and_preserves_foreign_state(self):
        intent=self.backend.intent(self.tx,self.cap,self.phase,{'kind':'ff','target':self.target})
        self.assertNotIn('manifest',self.release['source'])
        outcome=self.backend.mutate(self.tx,intent,None,None,self.cap)
        sealed=self.backend.read_intent(self.tx,outcome['sequence'],outcome['intentSha256'])
        self.assertEqual(sealed,intent)
        projected,phase=self.backend.predict(self.cap,self.phase,sealed,outcome)
        self.assertEqual(projected.snapshot['repo']['head'],self.target)
        self.assertEqual(phase['source']['summary'],outcome['proof']['sourceSummary'])
        self.assertEqual((self.repo/'keep').read_text(),'foreign dirty\n')
        self.assertEqual((self.repo/'untracked').read_text(),'u'); self.assertEqual((self.repo/'ignored').read_text(),'i')
        self.assertFalse((self.repo/'delete').exists()); self.assertEqual((self.repo/'nested/add').read_text(),'add\n')
        self.assertEqual(outcome['proof']['rawIndex']['afterSha256'],hashlib.sha256((self.repo/'.git/index').read_bytes()).hexdigest())

    def test_packed_only_nested_active_branch_is_refused_before_mutation(self):
        sentinel=self.repo.parent/'outside-sentinel';sentinel.write_bytes(b'outside\n')
        identity=(sentinel.stat().st_ino,sentinel.read_bytes())
        self.git('pack-refs','--all')
        with self.assertRaisesRegex(Refused,'FF_GIT_METADATA_BEFORE_DRIFT|FF_GIT_METADATA_INCOMPLETE'):
            self.backend.intent(self.tx,self.cap,self.phase,{'kind':'ff','target':self.target})
        self.assertEqual((sentinel.stat().st_ino,sentinel.read_bytes()),identity)
        self.assertEqual(self.git('rev-parse','HEAD').stdout.decode().strip(),self.before)

    def test_independent_witness_rejects_coordinated_valid_index_cache_and_identity_forgery(self):
        intent=self.backend.intent(self.tx,self.cap,self.phase,{'kind':'ff','target':self.target})
        outcome=self.backend.mutate(self.tx,intent,None,None,self.cap)
        for field,value in [('pid',outcome['proof']['child']['pid']+1),
                            ('startTicks',outcome['proof']['child']['startTicks']+1),
                            ('sourceSha256','e'*64)]:
            forged=copy.deepcopy(outcome);forged['proof']['child'][field]=value
            with self.subTest(field=field),self.assertRaisesRegex(Refused,'FF_CHILD_WITNESS_MISMATCH'):
                self.backend.predict(self.cap,self.phase,intent,forged)
        forged=copy.deepcopy(outcome);p=forged['proof'];child=p['child']
        raw=bytearray.fromhex(child['rawIndexHex']);raw[12]^=1
        raw[-20:]=hashlib.sha1(raw[:-20]).digest();digest=hashlib.sha256(raw).hexdigest()
        child['rawIndexHex']=raw.hex();structure=m._index_structure(bytes(raw))
        child['rawIndexStructure']=structure;p['rawIndex']['structure']=structure
        p['rawIndex']['afterSha256']=digest;p['rawIndex']['after']['sha256']=digest
        p['catalogAfter']['git:index']['sha256']=digest;child['catalogAfter']['git:index']['sha256']=digest
        for effect in forged['effects']:
            if (effect['field'],effect['path'])==('private_catalog','git:index'):effect['after']['sha256']=digest
            if (effect['field'],effect['path'])==('snapshot','dirty'):effect['after']['indexSha']=digest
        with self.assertRaisesRegex(Refused,'FF_CHILD_WITNESS_MISMATCH'):
            self.backend.predict(self.cap,self.phase,intent,forged)
        self.backend.predict(self.cap,self.phase,intent,outcome)

    def test_manifest_and_forged_projection_refuse_before_child_or_in_predictor(self):
        bad=copy.deepcopy(self.release); bad['source']['manifestRef']['sha256']='9'*64
        backend=m.NativeBackend(self.config,contracts,bad,None); backend.actions=self.backend.actions
        backend._leases[self.tx['id']]=types.SimpleNamespace(source='d'*64)
        with self.assertRaisesRegex(Refused,'FF_MANIFEST_REF_INVALID'):
            backend.intent(self.tx,self.cap,self.phase,{'kind':'ff','target':self.target})
        self.assertEqual(self.git('rev-parse','HEAD').stdout.decode().strip(),self.before)
        intent=self.backend.intent(self.tx,self.cap,self.phase,{'kind':'ff','target':self.target})
        outcome=self.backend.mutate(self.tx,intent,None,None,self.cap)
        outcome['proof']['targetRows']={}
        with self.assertRaisesRegex(Refused,'OUTCOME_PROOF_INVALID'):
            self.backend.predict(self.cap,self.phase,intent,outcome)

    def test_foreign_file_written_after_git_child_is_not_adopted(self):
        intent=self.backend.intent(self.tx,self.cap,self.phase,{'kind':'ff','target':self.target})
        self.backend._ff_after_child_test_hook=lambda:(self.repo/'nested/add').write_text('FOREIGN LATER CONTENT\n')
        with self.assertRaisesRegex(Refused,'FF_AFTER_CHILD_DRIFT'):
            self.backend.mutate(self.tx,intent,None,None,self.cap)
        self.assertEqual((self.repo/'nested/add').read_text(),'FOREIGN LATER CONTENT\n')

    def test_foreign_chmod_after_sealed_child_is_not_adopted(self):
        intent=self.backend.intent(self.tx,self.cap,self.phase,{'kind':'ff','target':self.target})
        self.backend._ff_after_child_test_hook=lambda:os.chmod(self.repo/'nested/add',0o666)
        with self.assertRaisesRegex(Refused,'FF_AFTER_CHILD_DRIFT'):
            self.backend.mutate(self.tx,intent,None,None,self.cap)
        self.assertEqual(stat.S_IMODE((self.repo/'nested/add').stat().st_mode),0o666)

    def test_foreign_index_flags_after_sealed_child_are_not_adopted(self):
        intent=self.backend.intent(self.tx,self.cap,self.phase,{'kind':'ff','target':self.target})
        self.backend._ff_after_child_test_hook=lambda:self.git('update-index','--assume-unchanged','nested/add')
        with self.assertRaisesRegex(Refused,'FF_AFTER_CHILD_DRIFT'):
            self.backend.mutate(self.tx,intent,None,None,self.cap)
        self.assertIn(b'h nested/add',self.git('ls-files','-v','--','nested/add').stdout)

    def test_predictor_rejects_matching_forged_catalog_and_effect(self):
        intent=self.backend.intent(self.tx,self.cap,self.phase,{'kind':'ff','target':self.target})
        outcome=self.backend.mutate(self.tx,intent,None,None,self.cap)
        key='repo:nested/add'
        outcome['proof']['catalogAfter'][key]['sha256']='9'*64
        next(p for p in outcome['effects'] if p['field']=='private_catalog' and p['path']==key)['after']['sha256']='9'*64
        with self.assertRaisesRegex(Refused,'FF_AFTER_ARTIFACT_DRIFT|FF_CHILD_WITNESS_MISMATCH'):
            self.backend.predict(self.cap,self.phase,intent,outcome)

    def test_predictor_rejects_forged_child_source_pid_and_raw_flags(self):
        intent=self.backend.intent(self.tx,self.cap,self.phase,{'kind':'ff','target':self.target})
        outcome=self.backend.mutate(self.tx,intent,None,None,self.cap)
        forged=copy.deepcopy(outcome); forged['proof']['child']['pid']=0
        forged['proof']['child']['sourceSha256']='0'*64
        with self.assertRaisesRegex(Refused,'FF_CHILD_WITNESS_MISMATCH'):
            self.backend.predict(self.cap,self.phase,intent,forged)
        forged=copy.deepcopy(outcome)
        raw=bytearray.fromhex(forged['proof']['child']['rawIndexHex'])
        flags=int.from_bytes(raw[72:74],'big')|0x8000; raw[72:74]=flags.to_bytes(2,'big')
        raw[-20:]=hashlib.sha1(raw[:-20]).digest()
        forged['proof']['child']['rawIndexHex']=raw.hex()
        forged['proof']['rawIndex']['afterSha256']=hashlib.sha256(raw).hexdigest()
        with self.assertRaisesRegex(Refused,'FF_CHILD_WITNESS_MISMATCH'):
            self.backend.predict(self.cap,self.phase,intent,forged)

if __name__=='__main__': unittest.main(verbosity=2)
