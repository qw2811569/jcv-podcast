#!/usr/bin/env python3
"""Real private Git/FD/inventory with canonical contracts; host approvals synthetic."""
import copy
import hashlib
import importlib.util
import json
import os
import re
from pathlib import Path
import sys
import unittest

HERE=Path(__file__).resolve().parent

def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec);sys.modules[name]=module;spec.loader.exec_module(module)
    return module

git_fixture=load('canonical_ff_git_fixture',HERE/'test_native_git_ff.py')
approval_fixture=load('canonical_ff_host_fixture',HERE/'test_native_adapter.py')
capture=load('canonical_ff_capture',HERE/'native_capture.py')
n=approval_fixture.n
contracts=n._contracts()

class CanonicalFF(unittest.TestCase):
    def setUp(self):
        self.fixture=git_fixture.RealGitFF()
        self.fixture.setUp()
        self.addCleanup(self.fixture.tearDown)
        self.repo=self.fixture.repo;self.backend=self.fixture.backend
        self.backend.contracts=contracts;self.backend.Refused=contracts.Refused
        self.config=self.backend.config
        self.fixture.git('remote','add','origin',n._operator.ORIGIN)
        self.config['origin']=n._operator.ORIGIN
        runtime=self.repo/'podcast/data';runtime.mkdir(parents=True)
        self.producer=self.repo/'producer';self.producer.write_bytes(b'')
        (runtime/'foreign-state.json').write_text('{"keep":true}\n')
        protected={}
        for index in range(6):
            path=self.repo/f'protected-{index}';path.write_bytes(b'private protected\n')
            protected[path.name]=hashlib.sha256(path.read_bytes()).hexdigest()
        for path in [self.repo/'podcast',runtime,self.producer,runtime/'foreign-state.json',
                     *(self.repo/name for name in protected)]:
            os.chown(path,self.fixture.uid,self.fixture.gid)
        self.config['producer'].update(bytes=0,sha256=hashlib.sha256(b'').hexdigest())
        self.config['markerPath']=str(runtime/'.production-tick.lock')
        self.lease=git_fixture.m._Lease(self.backend,self.fixture.tx['id'],'private-marker-token',
                                       self.fixture.uid,self.fixture.gid,'d'*64)
        self.lease.acquire_guard();self.lease.publish()
        self.addCleanup(self.close_lease)
        self.backend._leases[self.fixture.tx['id']]=self.lease
        _,_,_,template=approval_fixture.RootBindingTests().approved()
        template.snapshot['repo'].update(root=str(self.repo),uid=self.fixture.uid)
        template.snapshot['protected']=protected
        template.snapshot['units']={'unit:'+str(self.repo/'private-user-unit.timer'):{'type':'ABSENT'}}
        template.receipt['target']=self.fixture.target
        template.receipt['policySha256']=contracts.guard._digest(self.config)
        self.cap=self.actual(template,None)
        self.backend._original_catalogs[self.fixture.tx['id']]=copy.deepcopy(self.cap.private_catalog)
        self.phase=self.backend._phase_from_capture(self.cap,0)
        capture._validate_phase(self.phase,self.backend.release['id'],contracts)
        self.assertTrue(self.cap.snapshot['source']['liveCommittedExact'])

    def close_lease(self):
        if self.lease.marker_fd is not None:self.lease.release_marker()
        if self.lease.fd is not None:self.lease.close_guard()

    def git(self,*args):
        return capture._RealReader(self.config,contracts,self.backend.release)._git(*args)

    def actual(self,template,phase):
        cap=copy.deepcopy(template)
        catalog={'repo:'+key:value for key,value in contracts.collector.inventory(self.repo,exclude=('.git',)).items()}
        index=self.repo/'.git/index'
        catalog['git:index']={**contracts.collector.inventory(index)[''],
            'pathSha256':hashlib.sha256(str(index).encode()).hexdigest()}
        for key,path in git_fixture.m._ff_git_paths(self.repo).items():
            if key!='git:index':
                catalog[key]=contracts.collector.inventory(path)[''] if path.exists() else {'type':'ABSENT'}
        gitdir=self.repo/'.git'; parents={gitdir}
        for path in git_fixture.m._ff_git_paths(self.repo).values():
            parent=path.parent
            while parent != gitdir.parent:
                parents.add(parent)
                if parent==gitdir:break
                parent=parent.parent
        for path in parents:
            catalog['git-parent:'+str(path.relative_to(gitdir))]=contracts.collector.inventory(path)['']
        status=contracts.collector.parse_status(self.git('status','--porcelain=v1','-z','--untracked-files=all','--ignored=matching'))
        expanded=set(status)
        for path in tuple(status):
            expanded.update(str(Path(*Path(path).parts[:i])) for i in range(1,len(Path(path).parts)))
        dirty={'status':status,'entries':{key:catalog.get('repo:'+key,{'type':'ABSENT'}) for key in sorted(expanded)},
            'indexSha':hashlib.sha256(index.read_bytes()).hexdigest(),
            'trackedIndexSha':hashlib.sha256(self.git('ls-files','-z','--stage')).hexdigest(),
            'untracked':[p for p in self.git('ls-files','--others','--exclude-standard','-z').decode().split('\0') if p],
            'ignoredCollisions':[p for p in self.git('ls-files','--others','--ignored','--exclude-standard','-z').decode().split('\0') if p],
            'aliases':{k[5:]:v for k,v in catalog.items() if k.startswith('repo:') and v['type']=='symlink'},
            'stagedDeltaSha':hashlib.sha256(self.git('diff-index','--cached','-p','--binary','--no-ext-diff','HEAD','--')).hexdigest(),
            'unstagedDeltaSha':hashlib.sha256(self.git('diff-files','-p','--binary','--no-ext-diff','--')).hexdigest()}
        head=self.git('rev-parse','HEAD').decode().strip()
        raw=(self.repo/'deploy/vm-runtime-manifest.json').read_bytes();manifest=json.loads(raw)
        pins={row['path']:row['sha256'] for row in manifest['files']}
        summary={'manifest':hashlib.sha256(raw).hexdigest(),'pins':len(pins),
            'exports':len([p for p in self.git('ls-tree','-rz','-r','--full-tree','HEAD').split(b'\0') if p]),
            'sourceDigest':contracts.guard._digest(pins),
            'liveCommittedExact':True,'closureExact':True,'observedIndexLiveExact':True}
        check_phase={'source':{'head':head,'summary':summary}} if phase is None else phase
        reader=capture._RealReader(self.config,contracts,self.backend.release)
        reader._begin_index_witness()
        source,_=reader._current_source(catalog,head,check_phase)
        reader._check_index_witness()
        cap.private_catalog=catalog
        cap.snapshot.update(dirty=dirty,source=source,lease=self.backend._lease_value(self.lease,'marker'),
            runtime={key[5:]:row for key,row in catalog.items() if key.startswith('repo:') and
                     (key[5:].startswith(('podcast/data/','podcast/.tmp/','.tmp/')) or
                      re.match(r'^podcast/ep[^/]*(/|$)',key[5:]))},
            filesystem=self.repo.stat().st_dev)
        cap.snapshot['repo']['head']=head
        cap.snapshot['writers']={'proc':[self.lease._process_row()],'cgroup':[],'gaps':[],
            'locks':['producer'],'excludedOwnLease':copy.deepcopy(cap.snapshot['lease'])}
        cap.private_observations['kernelLocks']=[self.lease._kernel_lock()]
        cap.private_observations['aliases']={k:v for k,v in catalog.items() if v.get('type')=='symlink'}
        cap.receipt.update(entries=len(catalog),snapshotSha256=contracts.guard._digest(cap.snapshot),
            catalogSha256=contracts.guard._digest({'catalog':catalog,**cap.private_observations}))
        contracts.guard._capture(cap)
        return cap

    def test_sealed_ff_replay_matches_independent_complete_canonical_private_capture(self):
        intent=self.backend.intent(self.fixture.tx,self.cap,self.phase,{'kind':'ff','target':self.fixture.target})
        outcome=self.backend.mutate(self.fixture.tx,intent,self.lease,None,self.cap)
        sealed=self.backend.read_intent(self.fixture.tx,outcome['sequence'],outcome['intentSha256'])
        projected,phase=self.backend.predict(self.cap,self.phase,sealed,outcome)
        capture._validate_phase(phase,self.backend.release['id'],contracts)
        actual=self.actual(self.cap,phase)
        self.assertEqual(contracts.guard._semantic(contracts.guard._capture(projected)),
                         contracts.guard._semantic(contracts.guard._capture(actual)))
        self.assertTrue(actual.snapshot['source']['liveCommittedExact'])
        self.lease.check(True)

    def test_same_bytes_foreign_index_inode_refuses_before_sealing(self):
        index=self.repo/'.git/index';fd=os.open(index,os.O_RDONLY)
        self.addCleanup(os.close,fd)
        replacement=index.with_name('foreign-index');replacement.write_bytes(index.read_bytes())
        os.chown(replacement,self.fixture.uid,self.fixture.gid);replacement.replace(index)
        wal=self.fixture.vault/'transactions'/self.fixture.tx['id']/'wal.jsonl'
        before=wal.read_bytes()
        with self.assertRaisesRegex(contracts.Refused,'FF_INDEX_BEFORE_DRIFT'):
            self.backend.intent(self.fixture.tx,self.cap,self.phase,{'kind':'ff','target':self.fixture.target})
        self.assertEqual(wal.read_bytes(),before)
        self.assertEqual(self.git('rev-parse','HEAD').decode().strip(),self.fixture.before)

    def test_predictor_cannot_adopt_foreign_dirty_state(self):
        intent=self.backend.intent(self.fixture.tx,self.cap,self.phase,{'kind':'ff','target':self.fixture.target})
        outcome=self.backend.mutate(self.fixture.tx,intent,self.lease,None,self.cap)
        dirty=next(p for p in outcome['effects'] if p['field']=='snapshot' and p['path']=='dirty')
        dirty['after']['untracked'].append('FOREIGN_NEW_PATH')
        with self.assertRaisesRegex(contracts.Refused,'OUTCOME_PROOF_INVALID'):
            self.backend.predict(self.cap,self.phase,intent,outcome)

if __name__=='__main__':unittest.main(verbosity=2)
