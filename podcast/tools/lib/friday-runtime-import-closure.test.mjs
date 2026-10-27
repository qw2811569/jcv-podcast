import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
const root=path.resolve(import.meta.dirname,'../../..')
// Start at the installed lane entry and follow actual local ESM/require edges,
// including literal lazy imports. This is independent of manifest membership.
const imports=/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*|\brequire\s*\(\s*)['"](\.[^'"\n]+)['"]/gu
function closure(entries) {
 const pending=[...entries],seen=new Set()
 while(pending.length){
  const name=pending.pop();if(seen.has(name))continue
  assert.ok(!name.startsWith('../')&&!path.isAbsolute(name),name)
  seen.add(name)
  const source=fs.readFileSync(path.join(root,name),'utf8')
  for(const match of source.matchAll(imports)){
   const child=path.posix.normalize(path.posix.join(path.posix.dirname(name),match[1]))
   if(/\.(?:mjs|js|json)$/u.test(child))pending.push(child)
  }
 }
 return [...seen].sort()
}
const entries=['podcast/tools/run-temporary-vm-lane.mjs','podcast/tools/run-friday-cards-job.mjs','podcast/tools/run-podcast-card-job.mjs','podcast/tools/friday-cards-deadline.mjs']
test('installed Friday lane entry import closure is fully pinned, including equivalence',()=>{
 const names=closure(entries),manifest=JSON.parse(fs.readFileSync(path.join(root,'deploy/vm-runtime-manifest.json')))
 const pins=new Map(manifest.files.map(row=>[row.path,row.sha256]))
 assert.ok(names.includes('podcast/tools/lib/friday-release-equivalence.mjs'))
 assert.deepEqual(names.filter(name=>!pins.has(name)),[],'reachable runtime imports missing from manifest')
 for(const name of names)assert.equal(pins.get(name),crypto.createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex'),name)
 const incomplete=new Map(pins);incomplete.delete('podcast/tools/lib/friday-release-equivalence.mjs')
 assert.ok(names.some(name=>!incomplete.has(name)),'removing equivalence must fail closure coverage')
})

import {FRIDAY_RUNTIME_ENTRYPOINTS,FRIDAY_RUNTIME_CODE,FRIDAY_RUNTIME_SCHEMAS,FRIDAY_RUNTIME_FONTS,fridayRuntimeResourceNames} from './friday-runtime-resources.mjs'
test('fixed shared closure covers entry imports plus explicit schema/font resources with manifest raw pins',()=>{
 const runtime=fridayRuntimeResourceNames(),actual=closure(FRIDAY_RUNTIME_ENTRYPOINTS.map(name=>`podcast/${name}`))
 assert.deepEqual(actual.filter(name=>!runtime.includes(name.slice('podcast/'.length))),[],'new import must update fixed shared closure')
 assert.deepEqual(FRIDAY_RUNTIME_CODE.filter(name=>name.endsWith('.mjs')&&!actual.includes(`podcast/${name}`)),[],'no unrelated executable inventory')
 assert.equal(runtime.includes('tools/biaotai-history.json'),false)
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'deploy/vm-runtime-manifest.json'))),pins=new Map(manifest.files.map(row=>[row.path,row.sha256]))
 for(const name of runtime){
  const file=`podcast/${name}`
  assert.equal(pins.get(file),crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex'),file)
 }
 for(const name of ['tools/weekly-taiwan-watch.feed.schema.json','tools/weekly-taiwan-watch.calendar.schema.json','tools/weekly-taiwan-watch.editorial.schema.json','tools/weekly-taiwan-watch.card-data.schema.json','tools/cowork-brief.schema.json','tools/episode-types.json'])assert.ok(FRIDAY_RUNTIME_SCHEMAS.includes(name),name)
 for(const name of ['NotoSansTC-VariableFont_wght.ttf','NotoSerifTC-VariableFont_wght.ttf','Gloock-Regular.ttf','IBMPlexMono-Regular.ttf','IBMPlexMono-Bold.ttf'])assert.ok(FRIDAY_RUNTIME_FONTS.includes(`vendor/fonts/${name}`),name)
 for(const omitted of ['tools/lib/friday-release-equivalence.mjs','tools/weekly-taiwan-watch.feed.schema.json','vendor/fonts/IBMPlexMono-Regular.ttf']){
  const incomplete=new Map(pins);incomplete.delete(`podcast/${omitted}`)
  assert.ok(runtime.some(name=>!incomplete.has(`podcast/${name}`)),`removed ${omitted} must fail coverage`)
 }
})

import {spawnSync} from 'node:child_process'
test('native Node resolver confirms the installed entry module closure is pinned',()=>{
 const code=`import {registerHooks} from 'node:module';import {pathToFileURL,fileURLToPath} from 'node:url';
 const root=${JSON.stringify(root)},seen=new Set();
 const hook=registerHooks({resolve(specifier,context,next){const result=next(specifier,context);if(result.url.startsWith('file:')){const file=fileURLToPath(result.url);if(file.startsWith(root+'/podcast/tools/'))seen.add(file.slice(root.length+1));}return result;}});
 for(const entry of ${JSON.stringify(entries)})await import(pathToFileURL(root+'/'+entry).href);
 hook.deregister();process.stdout.write('NATIVE_CLOSURE='+JSON.stringify([...seen].sort())+'\\n');`
 const result=spawnSync(process.execPath,['--input-type=module','-e',code],{encoding:'utf8',timeout:30000})
 assert.equal(result.status,0,result.stderr)
 const names=JSON.parse(result.stdout.split('NATIVE_CLOSURE=').at(-1).trim())
 assert.ok(names.includes('podcast/tools/run-podcast-card-job.mjs'))
 const pins=new Map(JSON.parse(fs.readFileSync(path.join(root,'deploy/vm-runtime-manifest.json'))).files.map(row=>[row.path,row.sha256]))
 assert.deepEqual(names.filter(name=>!pins.has(name)),[])
 for(const name of names)assert.equal(pins.get(name),crypto.createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex'),name)
})

// render-weekly-taiwan-watch launches this gate as a child; ESM traversal alone
// cannot discover its data file. Both are fixed deployed inputs.
test('spawned humanizer gate and its actual patterns are pinned runtime resources',()=>{
 const renderer=fs.readFileSync(path.join(root,'podcast/tools/render-weekly-taiwan-watch.mjs'),'utf8')
 assert.match(renderer,/check-humanizer\.mjs/u)
 const gate=fs.readFileSync(path.join(root,'podcast/tools/check-humanizer.mjs'),'utf8')
 assert.match(gate,/lib\/humanizer-patterns\.json/u)
 assert.ok(FRIDAY_RUNTIME_ENTRYPOINTS.includes('tools/check-humanizer.mjs'))
 assert.ok(FRIDAY_RUNTIME_CODE.includes('tools/check-humanizer.mjs'))
 assert.ok(FRIDAY_RUNTIME_SCHEMAS.includes('tools/lib/humanizer-patterns.json'))
 const pins=new Map(JSON.parse(fs.readFileSync(path.join(root,'deploy/vm-runtime-manifest.json'))).files.map(row=>[row.path,row.sha256]))
 for(const rel of ['tools/check-humanizer.mjs','tools/lib/humanizer-patterns.json']){
  const name='podcast/'+rel
  assert.equal(pins.get(name),crypto.createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex'),name)
  const incomplete=new Map(pins);incomplete.delete(name)
  assert.ok(fridayRuntimeResourceNames().some(resource=>!incomplete.has('podcast/'+resource)))
 }
})

test('read-only ops entry and its actual imports are pinned alongside the Friday readers',()=>{
 const names=closure(['podcast/tools/podcast-ops-status.mjs'])
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'deploy/vm-runtime-manifest.json')))
 const pins=new Map(manifest.files.map(row=>[row.path,row.sha256]))
 assert.ok(names.includes('podcast/tools/lib/production-ops-projection.mjs'))
 assert.ok(names.includes('podcast/tools/lib/production-ops-evidence.mjs'))
 assert.ok(names.includes('podcast/tools/lib/friday-cards-policy.mjs'))
 assert.deepEqual(names.filter(name=>!pins.has(name)),[],'ops runtime imports missing from manifest')
 for(const name of names)assert.equal(pins.get(name),crypto.createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex'),name)
 for(const omitted of ['podcast/tools/podcast-ops-status.mjs','podcast/tools/lib/production-ops-projection.mjs','podcast/tools/lib/production-ops-evidence.mjs']){
  const incomplete=new Map(pins);incomplete.delete(omitted)
  assert.ok(names.some(name=>!incomplete.has(name)),`removed ${omitted} must fail ops coverage`)
 }
})
