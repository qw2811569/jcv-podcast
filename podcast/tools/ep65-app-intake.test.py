"""Synthetic local fixtures only; none is a Claude app draft or frozen EP65 data."""
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

TOOL = Path(__file__).with_name('ep65-app-intake.py')
spec = importlib.util.spec_from_file_location('intake', TOOL)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

def raw(obj):
    return (json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n').encode()

def sha(b):
    return hashlib.sha256(b).hexdigest()

class Intake(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.package = self.root / 'package'; self.package.mkdir()
        data = b'SYNTHETIC_TEST_ONLY\n'
        (self.package / 'research.txt').write_bytes(data)
        self.pm = dict(schema='jcv-ep65-data-package/1', episode='ep65', air_date='2026-10-21',
                       status='FROZEN', consumable=True, gaps=[], files=[dict(path='research.txt', bytes=len(data), sha256=sha(data))])
        self.update_package()
        self.skill = self.root / 'skill.zip'
        rule = '主體＋論點＋本段新增資訊；機械 PASS 不等於內容 ACCEPT。'.encode()
        refs = dict(schema='jcv-skill-references/1', skill_id='jcv-ep65-app-writer', skill_version='0.2.0-ep65',
                    files=[dict(path='references/editorial-method.md', bytes=len(rule), sha256=sha(rule))])
        with zipfile.ZipFile(self.skill, 'w') as z:
            z.writestr('jcv-ep65-app-writer/SKILL.md', '---\nname: jcv-ep65-app-writer\ndescription: 試驗 fixture\n---\n[規則](references/editorial-method.md)\n')
            z.writestr('jcv-ep65-app-writer/references/editorial-method.md', rule)
            z.writestr('jcv-ep65-app-writer/references/source-manifest.json', raw(refs))
        self.skill_sha = sha(self.skill.read_bytes())
        self.sub = self.root / 'submission'; self.sub.mkdir()
        self.sm = dict(schema='jcv-ep65-app-submission/1', episode='ep65', candidate='B', author_platform='Claude app',
                       package_sha256=self.package_sha, skill_zip_sha256=self.skill_sha, revision=0, parent_subject_sha256=None,
                       app_session_url='https://claude.ai/chat/synthetic-test-only', visible_model='unknown',
                       exported_at='2026-10-18T01:00:00+08:00', files=[])
        for name, value in [('broadcast-script.md', '# EP65 測試\n\n# 第一段\n僅測試。\n\n# 第二段\n僅測試。\n\n# 第三段\n僅測試。\n'),
                            ('title-and-description.md', '# 測試標題\n'), ('candidate-review.md', '# 測試自審\n')]:
            b=value.encode(); (self.sub/name).write_bytes(b)
            self.sm['files'].append(dict(path=name, bytes=len(b), sha256=sha(b)))
        self.update_submission()
        self.out = self.root/'received'

    def update_package(self):
        (self.package/'manifest.json').write_bytes(raw(self.pm)); self.package_sha=sha(raw(self.pm))

    def update_submission(self):
        (self.sub/'submission.json').write_bytes(raw(self.sm))

    def receive(self):
        return m.receive(self.package, self.package_sha, self.skill, self.skill_sha, self.sub, self.out)

    def test_preserve_exact_bytes_and_bind_manifest(self):
        result=self.receive(); receipt=json.loads((Path(result['directory'])/'manifest.json').read_bytes())
        self.assertEqual(receipt['package_sha256'], self.package_sha)
        self.assertFalse(receipt['recording_ready']); self.assertEqual(receipt['status'], 'RECEIVED_UNREVIEWED')
        self.assertEqual((Path(result['directory'])/'broadcast-script.md').read_bytes(), (self.sub/'broadcast-script.md').read_bytes())
        self.assertEqual((Path(result['directory'])/'submission.json').read_bytes(), (self.sub/'submission.json').read_bytes())
        identity={k:receipt[k] for k in ['episode','candidate','revision','package_sha256','skill_zip_sha256','parent_subject_sha256','files']}
        self.assertEqual(receipt['subject_sha256'], sha(raw(identity)))
        self.assertEqual(self.receive()['status'], 'NOOP')

    def test_wrong_episode_rejected(self):
        self.sm['episode']='ep64'; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'EPISODE'): self.receive()

    def test_wrong_package_rejected(self):
        self.sm['package_sha256']='0'*64; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'PACKAGE'): self.receive()

    def test_pinned_manifest_sha_rejected(self):
        self.package_sha='0'*64
        with self.assertRaisesRegex(ValueError, 'PACKAGE'): self.receive()

    def test_missing_or_preview_package_rejected(self):
        for status in ['PREVIEW', 'MISSING', 'BLOCKED']:
            with self.subTest(status=status):
                self.pm['status']=status; self.update_package(); self.sm['package_sha256']=self.package_sha; self.update_submission()
                with self.assertRaisesRegex(ValueError, 'FROZEN'): self.receive()

    def test_gaps_rejected(self):
        self.pm['gaps']=['missing_future_data']; self.update_package(); self.sm['package_sha256']=self.package_sha; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'FROZEN'): self.receive()

    def test_dry_run_package_never_consumed(self):
        self.pm['dry_run']=True; self.update_package(); self.sm['package_sha256']=self.package_sha; self.update_submission()
        with self.assertRaisesRegex(ValueError,'FROZEN'): self.receive()

    def test_source_drift_rejected(self):
        (self.package/'research.txt').write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError, 'DRIFT'): self.receive()

    def test_submission_drift_rejected(self):
        (self.sub/'broadcast-script.md').write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError, 'DRIFT'): self.receive()

    def test_one_revision_and_no_reset_on_package_change(self):
        first=self.receive(); self.sm['revision']=1; self.sm['parent_subject_sha256']=first['subject_sha256']; self.update_submission()
        second=self.receive(); self.assertNotEqual(first['subject_sha256'],second['subject_sha256'])
        self.sm['revision']=2; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'REVISION'): self.receive()
        self.sm['revision']=0; self.sm['parent_subject_sha256']=None
        self.pm['note']='another package'; self.update_package(); self.sm['package_sha256']=self.package_sha; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'LINEAGE'): self.receive()

    def test_revision_requires_initial_and_exact_parent(self):
        self.sm['revision']=1; self.sm['parent_subject_sha256']='a'*64; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'LINEAGE'): self.receive()
        self.sm['revision']=0; self.sm['parent_subject_sha256']=None; self.update_submission(); self.receive()
        self.sm['revision']=1; self.sm['parent_subject_sha256']='a'*64; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'LINEAGE'): self.receive()

    def test_package_must_remain_same_for_revision(self):
        first=self.receive(); self.pm['note']='new'; self.update_package()
        self.sm.update(revision=1, parent_subject_sha256=first['subject_sha256'], package_sha256=self.package_sha); self.update_submission()
        with self.assertRaisesRegex(ValueError, 'LINEAGE'): self.receive()

    def test_symlinks_and_traversal_rejected(self):
        (self.package/'research.txt').unlink(); (self.package/'research.txt').symlink_to(self.sub/'candidate-review.md')
        with self.assertRaisesRegex(ValueError, 'SYMLINK'): self.receive()
        (self.package/'research.txt').unlink(); (self.package/'research.txt').write_bytes(b'SYNTHETIC_TEST_ONLY\n')
        self.pm['files'][0]['path']='../outside'; self.update_package(); self.sm['package_sha256']=self.package_sha; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'PATH'): self.receive()

    def test_output_parent_traversal_rejected_before_writes(self):
        self.out=self.root/'ghost'/'..'/'received'
        with self.assertRaisesRegex(ValueError,'PATH'): self.receive()
        self.assertFalse((self.root/'ghost').exists())

    def test_unlisted_and_duplicate_files_rejected(self):
        (self.sub/'extra.md').write_text('unexpected')
        with self.assertRaisesRegex(ValueError, 'FILES'): self.receive()
        (self.sub/'extra.md').unlink(); self.sm['files'].append(self.sm['files'][0]); self.update_submission()
        with self.assertRaisesRegex(ValueError, 'FILES'): self.receive()

    def test_cli_not_app_and_invalid_dates_rejected(self):
        self.sm['author_platform']='Claude CLI'; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'PROVENANCE'): self.receive()
        self.sm['author_platform']='Claude app'; self.sm['exported_at']='2026-10-18'; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'TIME'): self.receive()

    def test_A_exact_export_adapter(self):
        source=self.package/'sources'; source.mkdir()
        (self.package/'research.txt').rename(source/'research.txt')
        self.pm=dict(schema_version='ep65-frozen-export/v1',episode='ep65',air_date='2026-10-21(Wed)',
                     frozen=True,status='FROZEN_EXACT_EXPORT',missing=[],blockers=[],files=self.pm['files'],
                     sourceIdentity={'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'},
                     shared={'status':'PASS'},checks={'research':{'exit_code':0},'writing':{'exit_code':0}},
                     native_transport={'exitCode':0,'closedObserved':True,'sourceSha256':'a'*64},exporter_sha256='a'*64)
        self.update_package(); self.sm['package_sha256']=self.package_sha; self.update_submission()
        result=self.receive(); self.assertEqual(result['package_sha256'],self.package_sha)

    def test_skill_reference_payload_drift(self):
        with zipfile.ZipFile(self.skill) as z: blobs={i.filename:z.read(i) for i in z.infolist()}
        blobs['jcv-ep65-app-writer/references/editorial-method.md']=b'changed'
        with zipfile.ZipFile(self.skill,'w') as z:
            for name,data in blobs.items():z.writestr(name,data)
        self.skill_sha=sha(self.skill.read_bytes()); self.sm['skill_zip_sha256']=self.skill_sha; self.update_submission()
        with self.assertRaisesRegex(ValueError,'SKILL_REFERENCE_DRIFT'): self.receive()

    def test_prepare_submission_from_originals(self):
        (self.sub/'submission.json').unlink()
        meta=m.prepare_submission(self.package,self.package_sha,self.skill,self.skill_sha,self.sub,0,None,
             'https://claude.ai/chat/synthetic-test-only','unknown','2026-10-18T01:00:00+08:00')
        self.assertEqual(meta['files'],sorted(self.sm['files'],key=lambda row:row['path']))
        self.assertEqual(self.receive()['status'],'RECEIVED_UNREVIEWED')
        with self.assertRaisesRegex(ValueError,'FILES'): m.prepare_submission(self.package,self.package_sha,self.skill,self.skill_sha,self.sub,0,None,
             'https://claude.ai/chat/synthetic-test-only','unknown','2026-10-18T01:00:00+08:00')

    def test_simultaneous_duplicate_intake_is_noop(self):
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(lambda _:self.receive(),range(2)))
        self.assertEqual(sorted(x['status'] for x in results),['NOOP','RECEIVED_UNREVIEWED'])
        self.assertEqual(len({x['subject_sha256'] for x in results}),1)

    def test_skill_zip_references_verified(self):
        proof=m.verify_skill(self.skill,self.skill_sha)
        self.assertEqual(proof['references'],1)
        with zipfile.ZipFile(self.skill,'a') as z: z.writestr('jcv-ep65-app-writer/references/evil.md','extra')
        self.skill_sha=sha(self.skill.read_bytes()); self.sm['skill_zip_sha256']=self.skill_sha; self.update_submission()
        with self.assertRaisesRegex(ValueError,'SKILL'): self.receive()

    def test_receipt_corruption_not_silently_repaired(self):
        first=self.receive(); target=Path(first['directory'])/'broadcast-script.md'; target.chmod(0o644); target.write_bytes(b'corrupt')
        with self.assertRaisesRegex(ValueError,'DRIFT'): self.receive()

    def test_json_duplicate_keys_rejected(self):
        b=(self.sub/'submission.json').read_bytes().replace(b'"revision":0',b'"revision":0,"revision":1')
        (self.sub/'submission.json').write_bytes(b)
        with self.assertRaisesRegex(ValueError,'DUPLICATE_KEY'): self.receive()

if __name__=='__main__': unittest.main()
