import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fridaySourceBindingSha, cardMainlineIndexProjection } from './friday-source-bindings.mjs'
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
test('raw archive identity stays raw except the two fixed established projections', () => {
 const bytes=Buffer.from('{"value":3}')
 assert.equal(fridaySourceBindingSha({episode:'ep66',name:'ep66/original.json',bytes}),hash(bytes))
 assert.throws(()=>fridaySourceBindingSha({episode:'ep66',name:'ep66/original.json',bytes:null}),/RAW_REQUIRED/)
})
test('registry archive preserves target identity while later registration is excluded by the original adapter', () => {
 const old={active_episode:'ep66',episodes:{ep66:{slot_type:'fri',air_date:'2026-10-23',status:'in_production'}}}
 const digest=value=>fridaySourceBindingSha({episode:'ep66',name:'episode-registry.json',bytes:Buffer.from(JSON.stringify(value))})
 const before=digest(old)
 old.active_episode='ep67';old.episodes.ep67={air_date:'2026-10-28'}
 assert.equal(digest(old),before)
 old.episodes.ep66.air_date='2026-10-30';assert.notEqual(digest(old),before)
})
test('index archive uses the exact original logical bytes, not a hash or projection supplied by the proof', t => {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-source-binding-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 fs.writeFileSync(path.join(root,'episode-registry.json'),JSON.stringify({episodes:{ep66:{slot_type:'fri'}}}))
 const name='data/strategy-evaluation/research-mainline-shadow-index.json'
 const bytes=Buffer.from('{"entries":[],"reviews":[{"note":"after review"}]}')
 const expected=Buffer.from(JSON.stringify({entries:[],reviews:[]},null,2)+'\n')
 assert.deepEqual(cardMainlineIndexProjection(path.join(root,name),root,'ep66',bytes),expected)
 assert.equal(fridaySourceBindingSha({root,episode:'ep66',name,bytes}),hash(expected))
 assert.throws(()=>fridaySourceBindingSha({episode:'ep66',name,bytes}),/ROOT_REQUIRED/)
 assert.notEqual(hash(bytes),hash(expected))
})
