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
        fixture_spec=importlib.util.spec_from_file_location('proof_fixture',TOOL.with_name('ep65-package-proof.test.py'))
        self.fixture=importlib.util.module_from_spec(fixture_spec);fixture_spec.loader.exec_module(self.fixture)
        self.pm,self.package_sha=self.fixture.build_run(self.package, methods={'editorial-method.md':'主體＋論點＋本段新增資訊；機械 PASS 不等於內容 ACCEPT。'.encode()})
        self.update_package()
        self.skill = self.root / 'skill.zip'
        rule = '主體＋論點＋本段新增資訊；機械 PASS 不等於內容 ACCEPT。'.encode()
        refs = dict(schema='jcv-skill-references/1', skill_id='jcv-ep65-app-writer', skill_version='0.3.0-ep65',
                    files=[dict(path='references/editorial-method.md', source_repo_path='podcast/editorial-method.md', bytes=len(rule), sha256=sha(rule))], reference_method_map=[dict(source_path='editorial-method.md', reference_path='references/editorial-method.md')])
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
        for name, value in [('broadcast-script.md', '# EP.65｜測試\n\n## 第一段｜大盤週報\n僅測試。\n\n## 第二段｜追蹤清單\n僅測試。\n\n## 第三段｜持倉動作\n僅測試。\n'),
                            ('title-and-description.md', '# 測試標題\n'), ('candidate-review.md', '# 測試自審\n')]:
            b=value.encode(); (self.sub/name).write_bytes(b)
            self.sm['files'].append(dict(path=name, bytes=len(b), sha256=sha(b)))
        self.update_submission()
        self.out = self.root/'received'
        self.validator_root=Path(__file__).resolve().parents[1]
        if not (self.validator_root/'tools/lib/recording-draft-segments.mjs').exists():
            self.validator_root=Path('/home/chenkuichen/app/jcv-podcast.worktrees/ep65-flow/podcast')

    def test_v05_rejects_skill_only_from_direct_zip(self):
        # Build a valid full bundle, then bind its unchanged references to a
        # smaller valid freeze. This exercises intake without calling builder.
        spec=importlib.util.spec_from_file_location('builder_fixture',TOOL.with_name('build-app-skill-zip.test.py'))
        t=importlib.util.module_from_spec(spec);spec.loader.exec_module(t)
        case=t.FrozenSkill();case.setUp();self.addCleanup(case.doCleanups)
        case.build()
        del case.methods['short-video-tagging.md'];case.seal()
        with zipfile.ZipFile(case.output) as archive:
            blobs={name:archive.read(name) for name in archive.namelist()}
        name=m.SKILL+'/references/source-manifest.json'
        refs=json.loads(blobs[name])
        method_path='ep65/cowork/method-snapshots/manifest.json'
        entry=next(row for row in case.manifest['files'] if row['path']==method_path)
        refs['frozen_package'].update(manifest_sha256=case.pin,
            method_manifest_sha256=entry['sha256'],method_count=len(case.methods))
        blobs[name]=raw(refs)
        candidate=self.root/'skill-only.zip'
        with zipfile.ZipFile(candidate,'w') as archive:
            for path,value in blobs.items():archive.writestr(path,value)
        with self.assertRaisesRegex(ValueError,'SKILL_METHOD_NOT_IN_FREEZE:short-video-tagging.md'):
            m.verify_skill_methods(case.package,case.pin,candidate,sha(candidate.read_bytes()))

    def update_package(self):
        (self.package/'manifest.json').write_bytes(raw(self.pm)); self.package_sha=sha(raw(self.pm))

    def update_submission(self):
        (self.sub/'submission.json').write_bytes(raw(self.sm))

    def receive(self):
        return m.receive(self.package, self.package_sha, self.skill, self.skill_sha, self.sub, self.out,self.validator_root)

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
        self.pm['blockers']=['missing_future_data']; self.update_package(); self.sm['package_sha256']=self.package_sha; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'FROZEN'): self.receive()

    def test_dry_run_package_never_consumed(self):
        self.pm['dry_run']=True; self.update_package(); self.sm['package_sha256']=self.package_sha; self.update_submission()
        with self.assertRaisesRegex(ValueError,'FROZEN'): self.receive()

    def test_source_drift_rejected(self):
        (self.package/'sources/ep65/cowork/staged/research-pack.md').write_bytes(b'changed')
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
        native=json.loads((self.package/'native.json').read_bytes());native['note']='another package';self.pm,self.package_sha=self.fixture.seal_run(self.package,native); self.update_package(); self.sm['package_sha256']=self.package_sha; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'LINEAGE'): self.receive()

    def test_revision_requires_initial_and_exact_parent(self):
        self.sm['revision']=1; self.sm['parent_subject_sha256']='a'*64; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'LINEAGE'): self.receive()
        self.sm['revision']=0; self.sm['parent_subject_sha256']=None; self.update_submission(); self.receive()
        self.sm['revision']=1; self.sm['parent_subject_sha256']='a'*64; self.update_submission()
        with self.assertRaisesRegex(ValueError, 'LINEAGE'): self.receive()

    def test_package_must_remain_same_for_revision(self):
        first=self.receive(); native=json.loads((self.package/'native.json').read_bytes());native['note']='new';self.pm,self.package_sha=self.fixture.seal_run(self.package,native); self.update_package()
        self.sm.update(revision=1, parent_subject_sha256=first['subject_sha256'], package_sha256=self.package_sha); self.update_submission()
        with self.assertRaisesRegex(ValueError, 'LINEAGE'): self.receive()

    def test_symlinks_and_traversal_rejected(self):
        (self.package/'sources/ep65/cowork/staged/research-pack.md').unlink(); (self.package/'sources/ep65/cowork/staged/research-pack.md').symlink_to(self.sub/'candidate-review.md')
        with self.assertRaisesRegex(ValueError, 'SYMLINK'): self.receive()
        (self.package/'sources/ep65/cowork/staged/research-pack.md').unlink(); (self.package/'sources/ep65/cowork/staged/research-pack.md').write_bytes(b'SYNTHETIC_TEST_ONLY\n')
        self.pm['files'][0]['path']='../outside'; self.update_package(); self.sm['package_sha256']=self.package_sha; self.update_submission()
        with self.assertRaises(ValueError): self.receive()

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
        result=self.receive(); self.assertEqual(result['package_sha256'],self.package_sha)
        self.assertEqual(len(result['method_proof']['compared']),1)

    def test_native_manifest_self_assertion_and_missing_sidecars_rejected(self):
        (self.package/'native.json').unlink()
        with self.assertRaises(ValueError): self.receive()

    def frozen_coverage_fixture(self, omit=False, skill_only=False):
        # Independent frozen inputs are declared before constructing the Skill.
        methods = {'editorial-method.md': '主體＋論點＋本段新增資訊；機械 PASS 不等於內容 ACCEPT。'.encode(),
                   'coverage-method.md': b'Independent frozen coverage requirement\n'}
        if not skill_only:
            self.pm,self.package_sha=self.fixture.build_run(self.package,methods=methods)
        with zipfile.ZipFile(self.skill) as z:
            blobs={name:z.read(name) for name in z.namelist()}
        prefix='jcv-ep65-app-writer/'
        refs=json.loads(blobs[prefix+'references/source-manifest.json'])
        name='references/coverage-method.md'; value=methods['coverage-method.md']
        blobs[prefix+name]=value
        refs['files'].append(dict(path=name,source_repo_path='podcast/coverage-method.md',bytes=len(value),sha256=sha(value)))
        refs['reference_method_map'].append(dict(source_path='coverage-method.md',reference_path=name))
        blobs[prefix+'SKILL.md']+=b'[Coverage](references/coverage-method.md)\n'
        if omit:
            del blobs[prefix+name]
            refs['files']=[row for row in refs['files'] if row['path']!=name]
            refs['reference_method_map']=[row for row in refs['reference_method_map'] if row['reference_path']!=name]
            blobs[prefix+'SKILL.md']=blobs[prefix+'SKILL.md'].replace(b'[Coverage](references/coverage-method.md)\n',b'')
        blobs[prefix+'references/source-manifest.json']=raw(refs)
        with zipfile.ZipFile(self.skill,'w') as z:
            for name,value in blobs.items():z.writestr(name,value)
        self.skill_sha=sha(self.skill.read_bytes())
        self.sm.update(package_sha256=self.package_sha,skill_zip_sha256=self.skill_sha)
        self.update_submission()
        m.verify_package(self.package,self.package_sha)
        m.verify_skill(self.skill,self.skill_sha)

    def test_receive_rejects_removed_frozen_reference_before_output(self):
        self.frozen_coverage_fixture(omit=True)
        original={p.relative_to(self.root):p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        with self.assertRaisesRegex(ValueError,'SKILL_METHOD_MISSING:coverage-method.md'):
            self.receive()
        self.assertFalse(self.out.exists())
        self.assertEqual(original,{p.relative_to(self.root):p.read_bytes() for p in self.root.rglob('*') if p.is_file()})

    def test_prepare_rejects_removed_frozen_reference_before_submission(self):
        self.frozen_coverage_fixture(omit=True)
        (self.sub/'submission.json').unlink()
        original={p.relative_to(self.root):p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        with self.assertRaisesRegex(ValueError,'SKILL_METHOD_MISSING:coverage-method.md'):
            m.prepare_submission(self.package,self.package_sha,self.skill,self.skill_sha,self.sub,0,None,
                'https://claude.ai/chat/synthetic-test-only','unknown','2026-10-18T01:00:00+08:00',self.validator_root)
        self.assertFalse((self.sub/'submission.json').exists())
        self.assertEqual(original,{p.relative_to(self.root):p.read_bytes() for p in self.root.rglob('*') if p.is_file()})

    def test_independent_frozen_methods_covered_in_both_callers(self):
        self.frozen_coverage_fixture()
        original=self.skill.read_bytes()
        (self.sub/'submission.json').unlink()
        m.prepare_submission(self.package,self.package_sha,self.skill,self.skill_sha,self.sub,0,None,
            'https://claude.ai/chat/synthetic-test-only','unknown','2026-10-18T01:00:00+08:00',self.validator_root)
        result=self.receive()
        self.assertEqual({r['source_path'] for r in result['method_proof']['compared']},
                         {'editorial-method.md','coverage-method.md'})
        self.assertEqual(result['method_proof']['package_only'],[])
        self.assertEqual(self.skill.read_bytes(),original)

    def test_extra_skill_only_method_remains_allowed(self):
        self.frozen_coverage_fixture(skill_only=True)
        result=self.receive()
        self.assertEqual(result['method_proof']['skill_only'],['coverage-method.md'])
        self.assertEqual(result['method_proof']['package_only'],[])

    def test_methods_overlap_drift_rejected(self):
        # A fully rehashed native chain with a changed overlapping method must still fail.
        other=self.root/'other-package';self.pm,self.package_sha=self.fixture.build_run(other,methods={'editorial-method.md':b'different method'})
        self.package=other;self.sm['package_sha256']=self.package_sha;self.update_submission()
        with self.assertRaisesRegex(ValueError,'SKILL_METHOD_DRIFT'):self.receive()

    def test_true_validator_rejects_old_skill_format_fence_and_wrong_order(self):
        for script in ['# EP65 測試\n# 第一段\n# 第二段\n# 第三段\n',
                       '# EP.65｜測試\n```\n## 大盤週報\n## 追蹤清單\n## 持倉\n```\n',
                       '# EP.65｜測試\n## 持倉\n## 追蹤清單\n## 大盤週報\n']:
            with self.assertRaisesRegex(ValueError,'CANONICAL'):m.validate_script(script,self.validator_root)

    def test_legacy_package_cannot_bypass_native(self):
        self.pm=dict(schema='jcv-ep65-data-package/1',episode='ep65',air_date='2026-10-21',status='FROZEN',consumable=True,gaps=[],files=[])
        self.update_package();self.sm['package_sha256']=self.package_sha;self.update_submission()
        with self.assertRaisesRegex(ValueError,'SCHEMA'):self.receive()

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
             'https://claude.ai/chat/synthetic-test-only','unknown','2026-10-18T01:00:00+08:00',self.validator_root)
        self.assertEqual(meta['files'],sorted(self.sm['files'],key=lambda row:row['path']))
        self.assertEqual(self.receive()['status'],'RECEIVED_UNREVIEWED')
        with self.assertRaisesRegex(ValueError,'FILES'): m.prepare_submission(self.package,self.package_sha,self.skill,self.skill_sha,self.sub,0,None,
             'https://claude.ai/chat/synthetic-test-only','unknown','2026-10-18T01:00:00+08:00',self.validator_root)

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

    def real_skill(self, mutate=None):
        original=Path(__file__).resolve().parents[1]/'review/claude-app-skills-pilot-2026-10-16/app-trial-ep65/jcv-ep65-app-writer.zip'
        with zipfile.ZipFile(original) as z: blobs={n:z.read(n) for n in z.namelist()}
        prefix='jcv-ep65-app-writer/'
        manifest=json.loads(blobs[prefix+'references/source-manifest.json'])
        if mutate:mutate(manifest)
        blobs[prefix+'references/source-manifest.json']=raw(manifest)
        with zipfile.ZipFile(self.skill,'w') as z:
            for name,b in blobs.items():z.writestr(name,b)
        return m.verify_skill(self.skill,sha(self.skill.read_bytes()))

    def test_real_04_skill_is_accepted_by_actual_intake(self):
        result=self.real_skill()
        self.assertEqual(result['version'],'0.4.0-ep65');self.assertEqual(result['references'],12)

    def test_real_04_receive_matches_frozen_methods_and_preserves_originals(self):
        self.real_skill()
        with zipfile.ZipFile(self.skill) as z:
            prefix='jcv-ep65-app-writer/'
            refs=json.loads(z.read(prefix+'references/source-manifest.json'))
            methods={row['source_path']:z.read(prefix+row['reference_path']) for row in refs['reference_method_map']}
        self.pm,self.package_sha=self.fixture.build_run(self.package,methods=methods)
        self.skill_sha=sha(self.skill.read_bytes());self.sm.update(package_sha256=self.package_sha,skill_zip_sha256=self.skill_sha)
        self.update_submission();result=self.receive()
        self.assertEqual(result['skill']['version'],'0.4.0-ep65')
        self.assertEqual(len(result['method_proof']['compared']),11)
        self.assertEqual((Path(result['directory'])/'candidate-review.md').read_bytes(),(self.sub/'candidate-review.md').read_bytes())

    def test_04_contract_cannot_hide_missing_frozen_method_mapping(self):
        with self.assertRaisesRegex(ValueError,'SKILL_METHOD_MAP_INVALID'):
            self.real_skill(lambda x:x['reference_method_map'].pop(0))

    def test_04_contract_source_identity_cannot_be_an_arbitrary_unmapped_method(self):
        def alter(x):
            row=next(r for r in x['files'] if r['path']=='references/app-self-review-contract.md')
            row['source_repo_path']='podcast/editorial-method.md'
        with self.assertRaisesRegex(ValueError,'SKILL_METHOD_MAP_INVALID'):self.real_skill(alter)

    def test_unknown_future_skill_version_not_silently_accepted(self):
        with self.assertRaisesRegex(ValueError,'SKILL_MANIFEST_INVALID'):
            self.real_skill(lambda x:x.update(skill_version='0.6.0-ep65'))

    def test_receipt_corruption_not_silently_repaired(self):
        first=self.receive(); target=Path(first['directory'])/'broadcast-script.md'; target.chmod(0o644); target.write_bytes(b'corrupt')
        with self.assertRaisesRegex(ValueError,'DRIFT'): self.receive()

    def test_json_duplicate_keys_rejected(self):
        b=(self.sub/'submission.json').read_bytes().replace(b'"revision":0',b'"revision":0,"revision":1')
        (self.sub/'submission.json').write_bytes(b)
        with self.assertRaisesRegex(ValueError,'DUPLICATE_KEY'): self.receive()

if __name__=='__main__': unittest.main()
