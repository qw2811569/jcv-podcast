import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { isCarouselArtifactRel, detectEpisodeOutputs, expectedHandoffArtifacts } from './audience-tone-contract.mjs'
import { isCardHtmlRel, isCardImageRel, inspectCardOutputApplicability } from './card-output-applicability.mjs'
import { findEpisodeHtmlFiles } from './biaotai-disclosure.mjs'
import { discoverVoice05Artifacts } from './voice-05-contract.mjs'

const receipt = 'wrapup-r2-receipts/firstory-public-description.html'
function fixture(t) {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-classifiers-'))
 t.after(() => fs.rmSync(dir, {recursive:true,force:true}))
 const write = rel => { fs.mkdirSync(path.dirname(path.join(dir,rel)),{recursive:true});fs.writeFileSync(path.join(dir,rel),'<html>Firstory snapshot only</html>') }
 return {dir,write}
}
test('Firstory evidence is not a card in any population; handoff still fingerprints its original bytes', t => {
 const {dir,write}=fixture(t);write(receipt)
 fs.writeFileSync(path.join(dir,'draft.md'),'normal script')
 assert.equal(isCarouselArtifactRel(receipt),false)
 assert.equal(isCardHtmlRel(receipt),false)
 assert.equal(isCardImageRel(receipt.replace('.html','.PNG')),false)
 assert.equal(detectEpisodeOutputs(dir).includes('carousel'),false)
 const population=inspectCardOutputApplicability(dir)
 assert.deepEqual(population.htmlFiles,[])
 assert.deepEqual(population.imageFiles,[])
 assert.equal(population.applies,false)
 assert.deepEqual(findEpisodeHtmlFiles(dir),[])
 assert.equal(discoverVoice05Artifacts(dir).some(a=>a.rel===receipt),false)
 assert.ok(expectedHandoffArtifacts(dir).some(a=>a.rel===receipt))
})
for (const rel of ['card.html','fourth/card.HTM','fourth/card.PNG','fourth/card.JPG','fourth/card.jpeg','wrapup-r3-receipts/card.html','wrapup-r2-receipts-new/card.html','fourth/wrapup-r2-receipts/card.html']) {
 test(`undeclared real card remains visible: ${rel}`,t=>{
  const {dir,write}=fixture(t);write(rel)
  assert.equal(isCarouselArtifactRel(rel),true)
  assert.equal(detectEpisodeOutputs(dir).includes('carousel'),true)
  const p=inspectCardOutputApplicability(dir)
  assert.equal(p.htmlFiles.length+p.imageFiles.length,1)
  assert.equal(p.applies,true)
 })
}
test('declared publication cannot hide cards in the receipt namespace',t=>{
 const {dir,write}=fixture(t);write(receipt)
 for (const [name,value] of [['deliverables.json',{artifacts:{friday_carousel:receipt}}],['published-calls.json',{card_source:receipt}]])fs.writeFileSync(path.join(dir,name),JSON.stringify(value))
 const p=inspectCardOutputApplicability(dir)
 assert.equal(p.applies,true)
 assert.equal(p.errors.length,2)
})
test('symlink evidence still fails closed before card filtering',t=>{
 const {dir,write}=fixture(t);write(receipt)
 fs.symlinkSync(path.join(dir,receipt),path.join(dir,'wrapup-r2-receipts/linked.html'))
 assert.throws(()=>inspectCardOutputApplicability(dir),/symlink/)
 assert.throws(()=>detectEpisodeOutputs(dir),/symlink/)
})

test('real CLI process, QA, source and visual gates all exclude evidence-only episode', async t => {
 const {spawnSync} = await import('node:child_process')
 const {dir,write}=fixture(t)
 const tools=path.resolve(import.meta.dirname,'..')
 fs.cpSync(tools,path.join(dir,'tools'),{recursive:true,filter:file=>!file.endsWith('.test.mjs')})
 fs.symlinkSync(path.resolve(tools,'../../node_modules'),path.join(dir,'node_modules'))
 fs.mkdirSync(path.join(dir,'ep64/wrapup-r2-receipts'),{recursive:true})
 fs.writeFileSync(path.join(dir,'ep64',receipt),'<html>Firstory site layout is evidence only</html>')
 for(const tool of ['check-card-process','check-card-qa','check-card-source-alignment','check-visual-signoff']) {
  const r=spawnSync(process.execPath,[path.join(dir,'tools',`${tool}.mjs`),'ep64'],{encoding:'utf8',timeout:30000})
  assert.equal(r.status,0,`${tool}: ${r.stdout}${r.stderr}`)
  assert.match(r.stdout,/不適用/)
 }
})
