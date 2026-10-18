"""R13 test-only source composition; every generated review is SYNTHETIC."""
from copy import deepcopy
import hashlib
from pathlib import Path
import tempfile
import unittest
import release_gate as g
from test_release_gate_original import Fixture

def add_fixture(f):
    row=f.file('app',g.FIXTURE_PATH,b'// SYNTHETIC fixture dependency list\n')
    f.app.append(row);f.expected['app_sources']=deepcopy(f.app)
    subject=f.file('evidence','R13-subject.json',{
        'schema':'friday-r13-reviewed-defect-delta/v1',
        'scope':'F1_PATH_NORMALIZATION_AND_CI_FIXTURE_ONLY',
        'baseAppHead':g.FROZEN_R12_TARGET,'runAllowed':False,'deployAllowed':False,'formal':False,
        'files':[dict(row,path=g.REVIEWED_FIXTURE_PATH)]})
    report=f.file('evidence','R13-report.md',b'SYNTHETIC test-only source review\n')
    verdict=f.file('evidence','R13-verdict.json',{
        'scope':'F1_PATH_NORMALIZATION_AND_CI_FIXTURE_ONLY',
        'verdict':'SOURCE_ACCEPT_R13_F1_AND_CI_FIXTURE_DELTA',
        'subject_sha256':subject['sha256'],'report_sha256':report['sha256'],
        'report_path':report['path'],'runAllowed':False,'deployAllowed':False,'formal':False})
    launch=f.file('evidence','R13-launch.json',{'exit':0})
    part={'id':'R13','subject':subject,'report':report,'verdict':verdict,'launcher':launch,
        'base':g.FROZEN_R12_TARGET,'head':g.FROZEN_TARGET,
        'accepted_decision':'SOURCE_ACCEPT_R13_F1_AND_CI_FIXTURE_DELTA','final_paths':[g.FIXTURE_PATH]}
    f.expected['app_deltas'].append(part);f.expected['app_changed_paths'].append(g.FIXTURE_PATH)
    raw=(f.roots['app']/row['path']).read_bytes()
    blob=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()
    for name in ('head_tree','checkout_tree','local_tree'):
        ref=f.expected['ci'][name];tree=f.load(ref)
        tree['tree'].append({'path':row['path'],'mode':'100644','type':'blob','sha':blob});f.replace(ref,tree)
    f.seal()
    return part

class FixtureDelta(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(prefix='SYNTHETIC-r18-gate-')
        self.addCleanup(self.temp.cleanup);self.f=Fixture(Path(self.temp.name));self.part=add_fixture(self.f)

    def test_complete_composition_is_synthetic_and_never_deployable(self):
        f=self.f;v=g.verify_release(f.roots,f.expected,f.aggregate_ref,allow_synthetic=True)
        self.assertEqual(v['status'],'SYNTHETIC_PASS');self.assertFalse(v['deployAllowed'])

    def test_fixture_cannot_sign_another_source(self):
        self.part['final_paths']=['a.mjs'];self.f.seal()
        with self.assertRaisesRegex(g.GateBlocked,'R13_FIXTURE_SCOPE'):
            g.verify_release(self.f.roots,self.f.expected,self.f.aggregate_ref,allow_synthetic=True)

    def test_changed_original_absolute_path_refused(self):
        f=self.f;s=f.load(self.part['subject']);s['files'][0]['path']='/tmp/other/compute-verdicts.test.mjs'
        f.replace(self.part['subject'],s)
        v=f.load(self.part['verdict']);v['subject_sha256']=self.part['subject']['sha256'];f.replace(self.part['verdict'],v);f.seal()
        with self.assertRaisesRegex(g.GateBlocked,'R13_FIXTURE_FILES'):
            g.verify_release(f.roots,f.expected,f.aggregate_ref,allow_synthetic=True)

    def test_source_accept_cannot_become_release_permission(self):
        f=self.f;v=f.load(self.part['verdict']);v['runAllowed']=True;f.replace(self.part['verdict'],v);f.seal()
        with self.assertRaisesRegex(g.GateBlocked,'R13_NOT_RELEASE_AUTHORITY'):
            g.verify_release(f.roots,f.expected,f.aggregate_ref,allow_synthetic=True)

if __name__=='__main__':unittest.main(verbosity=2)
