#!/usr/bin/env python3
"""Real private backup I/O budget tests; approval fixture explicitly synthetic."""
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import resource
import sys
import unittest

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('streaming_transaction_fixture',HERE/'test_native_transaction.py')
fixture=importlib.util.module_from_spec(spec);sys.modules[spec.name]=fixture;spec.loader.exec_module(fixture)

class StreamingBackupTests(unittest.TestCase):
    def case(self,size,upper):
        case=fixture.Tests();case.setUp()
        self.addCleanup(case.tearDown)
        def close_custody():
            if hasattr(case.b,'close_originals'):
                case.b.close_originals();return
            for fd in set(case.b._original_fds.values()):
                try:os.close(fd)
                except OSError:pass
        self.addCleanup(close_custody)
        path=case.repo/'large-private.bin';digest=hashlib.sha256()
        with open(path,'wb',buffering=0) as stream:
            for _ in range(size//(1024*1024)):
                block=os.urandom(1024*1024);stream.write(block);digest.update(block)
        row=case.b._path_row(path)
        case.cap.private_catalog['repo:large-private.bin']=row
        case.cap.snapshot['dirty']['status']['large-private.bin']='??'
        case.cap.snapshot['dirty']['entries']['large-private.bin']=copy.deepcopy(row)
        case.cap.snapshot['dirty']['untracked'].append('large-private.bin')
        case.cap.receipt.update(entries=len(case.cap.private_catalog),
            snapshotSha256=fixture.Guard._digest(case.cap.snapshot),
            catalogSha256=fixture.Guard._digest({'catalog':case.cap.private_catalog,**case.cap.private_observations}))
        case.plan.backup_upper_bytes=upper;case.plan.lease_token='private-streaming-fixture'
        case.plan.before=copy.deepcopy(case.cap.snapshot)
        case.phase=case.b._phase_from_capture(case.cap,0)
        case.tx=case.b.begin(case.plan,case.cap,{'apply':object()},boundary=case.boundary)
        case.lease=case.b.checked_lease(case.tx,case.plan,case.uid,case.gid,'a'*64)
        case.run_step('guard-acquire')
        return case,path,digest.hexdigest()

    def test_constant_memory_archive_and_streamed_complete_readback(self):
        case,path,digest=self.case(64*1024**2,128*1024**2)
        before=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        result=case.run_step('prepare-backup')
        after=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        self.assertEqual(result['status'],'DONE')
        self.assertLess(after-before,24*1024,'backup accumulated a large member in memory')
        proof=json.loads((case.b._txdir(case.tx['id'])/'backup-proof.json').read_bytes())
        self.assertTrue(proof['readback'])
        self.assertLessEqual(proof['bytes'],128*1024**2)
        self.assertEqual(case.b._path_row(path)['sha256'],digest)
        original=case.b._original_fds[(case.tx['id'],'repo:large-private.bin')]
        self.assertEqual((os.fstat(original).st_dev,os.fstat(original).st_ino),
                         (path.stat().st_dev,path.stat().st_ino))

    def test_expanded_bound_refuses_without_exceeding_disk_budget_or_marker(self):
        upper=2*1024**2;case,path,digest=self.case(4*1024**2,upper)
        with self.assertRaisesRegex(fixture.Refused,'BACKUP_BOUND_EXCEEDED'):
            case.run_step('prepare-backup')
        archive=case.b._txdir(case.tx['id'])/'backup.tar.gz'
        if archive.exists():self.assertLessEqual(archive.stat().st_size,upper)
        self.assertEqual(case.b._path_row(path)['sha256'],digest)
        self.assertFalse(Path(case.config['markerPath']).exists())

if __name__=='__main__':unittest.main(verbosity=2)
