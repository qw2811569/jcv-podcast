#!/usr/bin/env python3
"""B4 synthetic format/transport contract; never native app acceptance."""
import hashlib
import json
import io
from pathlib import Path
import re
import subprocess
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / 'podcast/review/claude-app-skills-pilot-2026-10-16/app-trial-ep65'
SKILL = APP / 'skill-source/jcv-ep65-app-writer'

class AppContract(unittest.TestCase):
    def test_documented_template_works_with_real_validator_and_supplier(self):
        contract = (SKILL / 'references/app-self-review-contract.md').read_text()
        template = re.findall(r'^```cowork-self-review\n(.*?)^```', contract, re.M | re.S)
        self.assertEqual(len(template), 1)
        value = json.loads(template[0])
        # Materialize the documented template from real synthetic source text.
        # Hashes are computed by Node from these strings, never fabricated pins.
        js = r'''
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import crypto from 'node:crypto'; import assert from 'node:assert/strict';
import {validateCoworkSelfReview as validate} from './podcast/tools/lib/cowork-editorial-review.mjs';
import {inspectCandidateSelfReview as inspect} from './podcast/tools/ep65-candidate-review.mjs';
const input=JSON.parse(fs.readFileSync(0,'utf8'));
const sources={research:'SYNTHETIC research\n',script:'SYNTHETIC 開場承諾。\n章節銜接。\n首次聽眾。\n固定責任。\n',title:'SYNTHETIC title\n'};
const hash=s=>crypto.createHash('sha256').update(s,'utf8').digest('hex');
const replacements={REVIEWED_AT:'2026-10-18T01:00:00Z',RESEARCH_SHA256:hash(sources.research),SCRIPT_SHA256:hash(sources.script),TITLE_SHA256:hash(sources.title),PROMISE_ANSWER:'SYNTHETIC 開場回答',PROMISE_ANCHOR:'開場承諾。',SEQUENCE_ANSWER:'SYNTHETIC 章節回答',SEQUENCE_ANCHOR:'章節銜接。',LISTENER_ANSWER:'SYNTHETIC 新客回答',LISTENER_ANCHOR:'首次聽眾。',DELIVERY_ANSWER:'SYNTHETIC 固定責任回答',DELIVERY_ANCHOR:'固定責任。',NEXT_CHECK:'SYNTHETIC 本輪無已採用教訓；下次核實實錄'};
const review=JSON.parse(JSON.stringify(input).replace(/\$\{([A-Z_0-9]+)\}/g,(_,k)=>{assert.ok(k in replacements,k);return replacements[k]}));
const now=new Date('2026-10-18T02:00:00Z');
assert.equal(validate({reviewText:'```cowork-self-review\n'+JSON.stringify(input)+'\n```',episode:'ep65',sources,now}).ok,false);
const fenced=v=>'```cowork-self-review\n'+JSON.stringify(v)+'\n```\n';
const check=(v,s=sources)=>validate({reviewText:fenced(v),episode:'ep65',sources:s,now});
assert.equal(check(review).ok,true,JSON.stringify(check(review)));
const applied=structuredClone(review);applied.lessons.applied=[{case_id:'SYNTHETIC-1',change:'合成調整',evidence:'開場承諾。'}];assert.equal(check(applied).ok,true);
const mutations=[v=>delete v.sources.title,v=>v.sources.script={sha256:hash('wrong')},v=>v.sources.research='wrong-type',v=>v.reviewed_at='2027-10-18T01:00:00Z',v=>v.reviewed_at='2026-02-30T01:00:00Z',v=>v.episode=65,v=>v.schema_version='wrong',v=>v.answers.promise.anchor='稿中沒有這句',v=>delete v.answers.sequence,v=>v.answers.listener.answer='',v=>v.lessons.applied=[{case_id:'SYNTHETIC-1'}],v=>v.lessons.next_check='',v=>v.blocking_findings=['SYNTHETIC unresolved']];
for(const mutate of mutations){const v=structuredClone(review);mutate(v);assert.equal(check(v).ok,false)}
assert.equal(check(review,{...sources,script:sources.script.replaceAll('\n','\r\n')}).ok,false);
assert.equal(validate({reviewText:fenced(review)+fenced(review),episode:'ep65',sources,now}).ok,false);
assert.equal(validate({reviewText:'四問 prose',episode:'ep65',sources,now}).ok,false);
const root=fs.mkdtempSync(path.join(os.tmpdir(),'ep65-b4-synthetic-'));
try {
 for(const [k,name] of [['research','research-pack.md'],['script','broadcast-script.md'],['title','title-and-description.md']]){const p=path.join(root,'ep65/cowork/staged',name);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,sources[k])}
 const file=path.join(root,'ep65/cowork/review.md');const originalReview=fenced(review);fs.writeFileSync(file,originalReview);
 const result=inspect({root,context:{arm:'B',originalReview},now});assert.equal(result.state,'CANDIDATE_SELF_REVIEW_SUPPLIED');assert.equal(fs.readFileSync(file,'utf8'),originalReview);
 const raw=JSON.stringify(review);fs.writeFileSync(file,raw);
 // The supplier now journals its transport projection against the validated
 // candidate context, as supplied by the real candidate-only caller.
 const context={arm:'B',ownerRoot:root,subjectSha:hash('SYNTHETIC subject'),packageSha:hash('SYNTHETIC package'),candidate:{relative:'candidates/B/r0-'+hash('SYNTHETIC subject')},originalReview:raw};
 assert.equal(inspect({root,context,now}).state,'CANDIDATE_SELF_REVIEW_SUPPLIED');assert.equal(fs.readFileSync(file,'utf8'),'```cowork-self-review\n'+raw+'\n```');
 const intent=JSON.parse(fs.readFileSync(path.join(root,'data/ep65-flow/review-producers/B-self-review.json'),'utf8'));assert.equal(intent.originalSha,hash(raw));assert.equal(intent.fencedSha,hash(fs.readFileSync(file,'utf8')));assert.equal(intent.subjectSha,context.subjectSha);
 assert.equal(inspect({root,context:{arm:'B',originalReview:'只有四問 prose'},now}).state,'CANDIDATE_SELF_REVIEW_BLOCKED');
} finally {fs.rmSync(root,{recursive:true,force:true})}
console.log('SYNTHETIC: documented template accepted; 16 validator negatives + supplier fenced/raw/prose verified; NOT native app');
'''
        out = subprocess.run(['node', '--input-type=module', '-e', js], cwd=ROOT, input=json.dumps(value), text=True, capture_output=True)
        self.assertEqual(out.returncode, 0, out.stdout + out.stderr)
        print(out.stdout.strip())

    def test_sealed_references_and_zip_readback(self):
        manifest = json.loads((SKILL / 'references/source-manifest.json').read_bytes())
        self.assertEqual(manifest['skill_version'], '0.4.0-ep65')
        text = (SKILL / 'SKILL.md').read_text()
        self.assertIn('(references/app-self-review-contract.md)', text)
        paths = {f['path'] for f in manifest['files']}
        self.assertEqual(paths, {p.relative_to(SKILL).as_posix() for p in (SKILL / 'references').iterdir() if p.name != 'source-manifest.json'})
        for f in manifest['files']:
            b = (SKILL / f['path']).read_bytes()
            self.assertEqual((len(b), hashlib.sha256(b).hexdigest()), (f['bytes'], f['sha256']))
        self.assertNotIn('app-self-review-contract.md', {m['source_path'] for m in manifest['reference_method_map']})
        rebuilt = io.BytesIO()
        with zipfile.ZipFile(rebuilt, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as out:
            for p in sorted(SKILL.rglob('*')):
                if p.is_file():
                    i = zipfile.ZipInfo('jcv-ep65-app-writer/' + p.relative_to(SKILL).as_posix(), date_time=(2026, 1, 1, 0, 0, 0))
                    i.create_system = 3
                    i.external_attr = 0o100644 << 16
                    i.compress_type = zipfile.ZIP_DEFLATED
                    out.writestr(i, p.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        self.assertEqual(rebuilt.getvalue(), (APP / 'jcv-ep65-app-writer.zip').read_bytes())
        with zipfile.ZipFile(APP / 'jcv-ep65-app-writer.zip') as z:
            expected = {f'jcv-ep65-app-writer/{p.relative_to(SKILL).as_posix()}': p.read_bytes() for p in SKILL.rglob('*') if p.is_file()}
            self.assertEqual(set(z.namelist()), set(expected))
            for name, data in expected.items():
                self.assertEqual(z.read(name), data)
                self.assertEqual(z.getinfo(name).date_time, (2026, 1, 1, 0, 0, 0))

if __name__ == '__main__':
    unittest.main(verbosity=2)
