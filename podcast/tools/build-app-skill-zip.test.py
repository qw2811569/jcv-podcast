"""Production-shaped 16 method fixtures; local synthetic receipts, never native EP65."""
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest
import zipfile

P = Path(__file__).parent

def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    result = importlib.util.module_from_spec(spec); spec.loader.exec_module(result)
    return result

builder = module('builder', P/'build-app-skill-zip.py')
intake = module('intake', P/'ep65-app-intake.py')
fixture = module('fixture', P/'ep65-package-proof.test.py')
TEMPLATE = P.parent/'review/claude-app-skills-pilot-2026-10-16/app-trial-ep65/skill-source/jcv-ep65-app-writer'
EXTRA = ['card-format-system.md', 'review/error-ledger.jsonl', 'handoff-gate.md',
         'decisions/owner-rulings.jsonl', 'ep63/ep63-逐字稿.md']

class FrozenSkill(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup)
        self.root = Path(temp.name); self.template = self.root/TEMPLATE.name
        shutil.copytree(TEMPLATE, self.template)
        refs = json.loads((self.template/'references/source-manifest.json').read_bytes())
        self.methods = {r['source_path']:(self.template/r['reference_path']).read_bytes()
                        for r in refs['reference_method_map']}
        # Same identities as archived formal16 probe, values explicitly synthetic.
        self.methods.update({name:('SYNTHETIC frozen method '+name+'\r\n').encode() for name in EXTRA})
        # Canonical/template differs outside the PR9 section: frozen bytes must win.
        self.methods['editorial-method.md'] += b'\nSYNTHETIC FROZEN ONLY, NOT CANONICAL LATEST\r\n'
        self.package = self.root/'package'; self.output = self.root/'skill.zip'
        self.seal()

    def seal(self):
        self.manifest, self.pin = fixture.build_run(self.package, methods=self.methods)

    def build(self):
        return builder.build(self.template, self.output, package_dir=self.package, package_sha=self.pin)

    def proof(self):
        return intake.verify_skill_methods(self.package,self.pin,self.output,intake.digest(self.output.read_bytes()))

    def test_formal16_same_package_snapshots_all_exact(self):
        self.assertEqual(len(self.methods),16)
        self.build()
        try: proof = self.proof()
        except ValueError as error: self.fail('formal16 builder still omits frozen methods: '+str(error))
        self.assertEqual(len(proof['compared']),16)
        self.assertEqual(proof['package_only'],[])
        with zipfile.ZipFile(self.output) as archive:
            refs=json.loads(archive.read(intake.SKILL+'/references/source-manifest.json'))
            mapping={r['source_path']:r['reference_path'] for r in refs['reference_method_map']}
            for source,value in self.methods.items():
                self.assertEqual(archive.read(intake.SKILL+'/'+mapping[source]),value)
            skill=archive.read(intake.SKILL+'/SKILL.md').decode()
            self.assertNotIn('只比較實際重疊',skill)
            self.assertIn('revision=1',skill)
            self.assertIn('規則只引用該節，不另訂詞表或次數門檻。',skill)
            self.assertIn('cowork-self-review',skill)
            self.assertEqual(refs['frozen_package']['manifest_sha256'],self.pin)
            self.assertEqual(refs['skill_version'],'0.5.0-ep65')
            self.assertEqual(archive.read(intake.SKILL+'/'+intake.DELIVERY_REFERENCE),
                             (TEMPLATE/intake.DELIVERY_REFERENCE).read_bytes())

    def test_template_method_absent_from_freeze_rejected_before_output(self):
        del self.methods['short-video-tagging.md']
        self.seal()
        with self.assertRaisesRegex(ValueError, 'SKILL_METHOD_NOT_IN_FREEZE:short-video-tagging.md'):
            self.build()
        self.assertFalse(self.output.exists())

    def test_rebuilt_zip_deterministic_and_existing_delivery_never_overwritten(self):
        self.build(); before=self.output.read_bytes()
        with self.assertRaises(FileExistsError):self.build()
        self.assertEqual(self.output.read_bytes(),before)
        self.output=self.root/'second.zip';self.build()
        self.assertEqual(self.output.read_bytes(),before)

    def test_snapshot_drift_rejected_before_output(self):
        row=json.loads((self.package/'sources/ep65/cowork/method-snapshots/manifest.json').read_bytes())['inputs'][0]
        (self.package/'sources'/row['snapshot_path']).write_bytes(b'corrupt')
        with self.assertRaisesRegex(ValueError,'DRIFT'):self.build()
        self.assertFalse(self.output.exists())

    def test_preview_and_missing_proof_rejected_before_output(self):
        (self.package/'final.json').unlink()
        with self.assertRaises(ValueError):self.build()
        self.assertFalse(self.output.exists())

    def test_wrong_package_pin_rejected_before_output(self):
        self.pin='0'*64
        with self.assertRaisesRegex(ValueError,'PACKAGE_SHA_MISMATCH'):self.build()
        self.assertFalse(self.output.exists())

    def test_pr9_rule_drift_in_frozen_snapshot_rejected_without_rewriting_it(self):
        self.methods['editorial-method.md']=self.methods['editorial-method.md'].replace('每個事件或核心論點只有一處'.encode(),'每個事件可重播'.encode())
        self.seal()
        with self.assertRaisesRegex(ValueError,'PR9'):self.build()
        self.assertFalse(self.output.exists())

    def test_nested_same_basename_gets_distinct_exact_references(self):
        self.methods.update({'a/method.md':b'first\n','b/method.md':b'second\n'});self.seal();self.build()
        self.assertEqual(len(self.proof()['compared']),18)

    def test_no_canonical_fallback_when_snapshot_missing(self):
        row=json.loads((self.package/'sources/ep65/cowork/method-snapshots/manifest.json').read_bytes())['inputs'][-1]
        (self.package/'sources'/row['snapshot_path']).unlink()
        with self.assertRaises(ValueError):self.build()
        self.assertFalse(self.output.exists())

    def test_new_skill_cannot_be_used_with_other_resealed_package(self):
        self.build()
        doc=json.loads((self.package/'native.json').read_bytes());doc['fixture_note']='SYNTHETIC different package'
        self.manifest,self.pin=fixture.seal_run(self.package,doc)
        with self.assertRaisesRegex(ValueError,'SKILL_PACKAGE'):self.proof()

    def test_missing_or_malformed_new_version_package_binding_rejected(self):
        self.build()
        with zipfile.ZipFile(self.output) as archive:
            blobs={n:archive.read(n) for n in archive.namelist()}
        name=intake.SKILL+'/references/source-manifest.json'
        base=json.loads(blobs[name])
        for bad in [None, {}, {**base['frozen_package'],'method_count':True},
                    {**base['frozen_package'],'method_manifest_sha256':'invalid'}]:
            with self.subTest(binding=bad):
                value={**base,'frozen_package':bad}
                candidate=self.root/'bad.zip'
                with zipfile.ZipFile(candidate,'w') as archive:
                    for path,content in blobs.items():
                        archive.writestr(path,intake.canonical(value) if path==name else content)
                with self.assertRaisesRegex(ValueError,'SKILL_PACKAGE_BINDING_INVALID'):
                    intake.verify_skill(candidate,intake.digest(candidate.read_bytes()))

    def test_frozen_skill_preserves_original_receive_and_once_revision(self):
        self.build()
        t=module('intake_test',P/'ep65-app-intake.test.py')
        case=t.Intake();case.setUp();self.addCleanup(case.doCleanups)
        case.package=self.package;case.package_sha=self.pin;case.skill=self.output
        case.skill_sha=intake.digest(self.output.read_bytes())
        case.sm.update(package_sha256=self.pin,skill_zip_sha256=case.skill_sha);case.update_submission()
        (case.sub/'submission.json').unlink()
        intake.prepare_submission(self.package,self.pin,self.output,case.skill_sha,case.sub,0,None,
                                  'https://claude.ai/chat/synthetic-test-only','unknown',
                                  '2026-10-18T01:00:00+08:00',case.validator_root)
        first=case.receive();self.assertEqual(first['status'],'RECEIVED_UNREVIEWED')
        self.assertEqual(len(first['method_proof']['compared']),16)
        case.sm.update(revision=1,parent_subject_sha256=first['subject_sha256']);case.update_submission()
        self.assertEqual(case.receive()['status'],'RECEIVED_UNREVIEWED')
        case.sm.update(revision=2);case.update_submission()
        with self.assertRaisesRegex(ValueError,'REVISION_LIMIT'):case.receive()

if __name__=='__main__':unittest.main()
