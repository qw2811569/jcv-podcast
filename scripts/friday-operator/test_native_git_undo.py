#!/usr/bin/env python3
"""Real private Git custody/FF reversal tests; host approval edges are synthetic."""
import hashlib
import importlib.util
import os
from pathlib import Path
import sys
import unittest
from unittest import mock

HERE=Path(__file__).resolve().parent
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path);mod=importlib.util.module_from_spec(spec)
    sys.modules[name]=mod;spec.loader.exec_module(mod);return mod
f=load('git_undo_fixture',HERE/'test_native_git_ff.py')
m=f.m

class GitUndo(unittest.TestCase):
    def setUp(self):
        self.case=f.RealGitFF();self.case.setUp();self.addCleanup(self.case.tearDown)
        self.b=self.case.backend;self.repo=self.case.repo;self.tx=self.case.tx
        self.before=self.case.cap;self.phase=self.case.phase

    def test_ff_restore_relinks_every_original_git_inode_and_preserves_foreign_files(self):
        paths={key:path for key,path in m._ff_git_paths(self.repo).items()
               if self.before.private_catalog[key].get('type')=='file'}
        original={key:(os.lstat(path).st_dev,os.lstat(path).st_ino,path.read_bytes())
                  for key,path in paths.items()}
        self.b._custody(self.tx,self.before.private_catalog)
        intent=self.b.intent(self.tx,self.before,self.phase,{'kind':'ff','target':self.case.target})
        outcome=self.b.mutate(self.tx,intent,None,None,self.before)
        after,after_phase=self.b.predict(self.before,self.phase,intent,outcome)
        foreign=self.repo/'unrelated-after-ff';foreign.write_bytes(b'foreign\n')
        restore={'kind':'restore-step','originalSequence':outcome['sequence'],
                 'originalIntentSha256':outcome['intentSha256']}
        self.b._restore_histories[self.tx['id']]={'baseline':self.before,'expected':after,
            'phase':after_phase,'outcomes':(outcome,), 'state':'COMMITTED'}
        restore_intent={'sequence':outcome['sequence']+1,'action':restore}
        effects,proof=self.b._restore_step(self.tx,restore_intent,after)
        self.assertTrue(proof['fileCAS'])
        for key,path in paths.items():
            dev,ino,raw=original[key]
            self.assertEqual((os.lstat(path).st_dev,os.lstat(path).st_ino,path.read_bytes()),(dev,ino,raw),key)
        self.assertEqual(foreign.read_bytes(),b'foreign\n')
        self.assertEqual(self.case.git('rev-parse','HEAD').stdout.decode().strip(),self.case.before)

    def test_foreign_same_byte_head_before_child_is_not_overwritten_by_cow(self):
        self.b._custody(self.tx,self.before.private_catalog)
        intent=self.b.intent(self.tx,self.before,self.phase,{'kind':'ff','target':self.case.target})
        head=m._ff_git_paths(self.repo)['git:HEAD'];original=head.read_bytes()
        real=self.b._run_ff_child;foreign={}
        def launch(declared):
            tmp=head.with_name('.foreign-before-child')
            tmp.write_bytes(original);os.chmod(tmp,self.before.private_catalog['git:HEAD']['mode'])
            os.chown(tmp,self.case.uid,self.case.gid);tmp.replace(head)
            foreign['inode']=head.stat().st_ino
            return real(declared)
        with mock.patch.object(self.b,'_run_ff_child',side_effect=launch):
            with self.assertRaisesRegex(f.Refused,'FF_CHILD_BEFORE_DRIFT|FF_METADATA_BEFORE_DRIFT|FF_BEFORE_CHILD_DRIFT'):
                self.b.mutate(self.tx,intent,None,None,self.before)
        self.assertEqual(head.stat().st_ino,foreign['inode'])
        self.assertEqual(head.read_bytes(),original)
        self.assertEqual(self.case.git('rev-parse','HEAD').stdout.decode().strip(),self.case.before)

    def test_same_byte_foreign_ref_inode_is_held_without_mutation(self):
        self.b._custody(self.tx,self.before.private_catalog)
        intent=self.b.intent(self.tx,self.before,self.phase,{'kind':'ff','target':self.case.target})
        outcome=self.b.mutate(self.tx,intent,None,None,self.before)
        after,after_phase=self.b.predict(self.before,self.phase,intent,outcome)
        ref=m._ff_git_paths(self.repo)['git:HEAD'];replacement=ref.with_name('.foreign-ref')
        replacement.write_bytes(ref.read_bytes());os.chown(replacement,self.case.uid,self.case.gid);replacement.replace(ref)
        held=(os.lstat(ref).st_ino,ref.read_bytes())
        self.b._restore_histories[self.tx['id']]={'baseline':self.before,'expected':after,
            'phase':after_phase,'outcomes':(outcome,), 'state':'COMMITTED'}
        action={'kind':'restore-step','originalSequence':outcome['sequence'],'originalIntentSha256':outcome['intentSha256']}
        with self.assertRaisesRegex(f.Refused,'FILE_AFTER_IMAGE_CAS'):
            self.b._restore_step(self.tx,{'sequence':outcome['sequence']+1,'action':action},after)
        self.assertEqual((os.lstat(ref).st_ino,ref.read_bytes()),held)

if __name__=='__main__':unittest.main(verbosity=2)
