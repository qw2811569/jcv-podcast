"""Full A+B caller; real private Git/FS/flock, external services are spies."""
import copy
import gzip
import json
import os
from pathlib import Path
import unittest
import caller
import journal_delta as j
import world

H=Path(__file__).resolve().parent
class Combined(unittest.TestCase):
    def setUp(self):
        self.w=w=world.world();self.addCleanup(w.temp.cleanup)
        old=w.journal
        journal=j.PhaseJournal(old.policy,w.initial,read_capture=old.read,binding=old.binding,
            barrier=old.barrier,budgets=w.budget,payloads=old.payloads,
            index_plans=old.index_plans,stage_deltas=old.stage_deltas)
        w.journal=journal;w.backend.journal=journal;w.backend.capture_seam=journal
        self.lease=caller.ContextLease(caller.OwnedLease(w.f.repo/'podcast'))
        self.bindings=[]
        expected={'round':'R18','runAllowed':True,'target':w.target,
            'manifest':w.backend.p.manifest_sha,'sourceSubject':'a'*64,'evidence':'SYNTHETIC'}
        def release(binding):
            self.bindings.append(copy.deepcopy(binding));return binding==expected
        self.c=caller.Caller(w.backend,collector=w.f,journal=journal,lease=self.lease,
            release_check=release,source_subject='a'*64)
        self.addCleanup(self.cleanup_lease);self.addCleanup(self.record)
    def cleanup_lease(self):
        if self.lease.snapshot()['checked']:self.lease.release()
        elif self.lease.owned.lease is not None:self.lease.owned._close_owned()
    def record(self):
        w=self.w
        with gzip.open(H/('combined-'+self._testMethodName+'.json.gz'),'xb') as f:
            raw=json.dumps({'evidence':'SYNTHETIC','initial':vars(w.initial),
                'reads':[vars(x) for x in w.reads],'expected':vars(w.journal.expected),
                'events':w.journal.events,'commands':w.calls,'bindings':self.bindings,
                'result':getattr(self,'result',None),'leaseTruth':self.lease.snapshot()},sort_keys=True).encode()
            f.write(raw)
    def foreign_preserved(self):
        w=self.w
        self.assertEqual(w.git('show',':dirty'),b'staged ORIGINAL\n')
        self.assertEqual((w.f.repo/'dirty').read_bytes(),b'unstaged ORIGINAL\n')
        self.assertEqual((w.f.repo/'podcast/ep65/private-original').read_bytes(),b'ignored ORIGINAL')
    def test_forward_with_add_delete_and_checked_release(self):
        w=self.w;self.result=r=self.c.execute()
        self.assertEqual(r['status'],'SYNTHETIC_OWN_CHANGES_VERIFIED',r)
        self.assertEqual(r['leaseState'],'RELEASED');self.assertFalse(r['formal'])
        self.assertEqual((w.f.repo/'newfile').read_bytes(),b'newfile TARGET\n')
        self.assertFalse((w.f.repo/'obsolete').exists())
        self.assertEqual(w.git('rev-parse','HEAD').strip(),w.target.encode())
        self.assertEqual((w.f.repo/'.git/index').read_bytes(),w.newindex)
        self.assertEqual(len([x for x in w.calls if x[0]=='node']),11)
        for lane in world.paths.a.OLD_LANES:self.assertEqual(w.timers[lane],w.beforetimers[lane])
        self.foreign_preserved()
        self.assertTrue(self.bindings);self.assertTrue(all(v['round']=='R18' for v in self.bindings))
        self.assertFalse(w.journal.expected.snapshot['coverage']['allLocksAndLeases'])
    def test_verify_failure_complete_add_delete_rollback_then_release(self):
        w=self.w;w.fail=True;self.result=r=self.c.execute()
        self.assertEqual(r['status'],'FAILED_OWN_CHANGES_ROLLED_BACK',r)
        self.assertEqual(r['leaseState'],'RELEASED')
        self.assertEqual(r['primaryError'],'VERIFY_ONLY_FAILED_recording-preflight')
        self.assertIn('rollback-tree',r['actions']);self.assertIn('rollback-head',r['actions'])
        self.assertEqual(w.git('rev-parse','HEAD').strip(),w.old.encode())
        self.assertEqual((w.f.repo/'obsolete').read_bytes(),b'obsolete ORIGINAL\n')
        self.assertFalse((w.f.repo/'newfile').exists())
        self.assertEqual((w.f.repo/'.git/index').read_bytes(),w.original_index)
        self.assertEqual(w.config.read_bytes(),w.rawconfig);self.assertEqual(w.pin.read_bytes(),w.rawpin)
        self.assertEqual(w.timers,w.beforetimers);self.foreign_preserved()
    def test_foreign_stage_retained_and_lease_truthfully_held(self):
        w=self.w;original=w.backend.runner;foreign=[]
        def inject(args,*,cwd):
            value=original(args,cwd=cwd)
            if args==world.paths.a.argv('ff',target=w.target):
                (w.f.repo/'dirty').write_bytes(b'FOREIGN STAGED MID-TRANSACTION\n')
                w.git('add','dirty');foreign.append((w.f.repo/'.git/index').read_bytes())
            return value
        w.backend.runner=inject
        self.result=r=self.c.execute()
        self.assertEqual(r['status'],'HELD_REQUIRES_OWNER',r)
        self.assertEqual(r['leaseState'],'HELD');self.assertTrue(foreign)
        self.assertEqual((w.f.repo/'.git/index').read_bytes(),foreign[0])
        self.assertEqual(w.git('show',':dirty'),b'FOREIGN STAGED MID-TRANSACTION\n')
        self.assertFalse(any('rollback' in x for x in r['actions']))
        self.assertFalse(any(x[0]=='node' for x in w.calls))

if __name__=='__main__':unittest.main(verbosity=2)
