import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import * as h from './candidate-test-helpers.diagnostic.mjs'
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
// New, explicitly synthetic setup recreates the original Pi opaque 2x2 inputs.
// Existing helper functions and production/test assertions are not edited.
export function makeOpaqueScope(t,dir){
 const f=h.makeFixture(t,{episode:'ep52'})
 f.png=h.makeRealPng(2,2,[[40,90,140,255],[200,60,20,255],[30,160,70,255],[220,200,30,255]])
 fs.writeFileSync(path.join(f.cardDir,'card.png'),f.png)
 const publishedPath=path.join(f.epDir,'published-calls.json'),published=JSON.parse(fs.readFileSync(publishedPath))
 for(const a of published.assets){assert.equal(a.file,'card.png');a.sha256=sha(f.png);a.bytes=f.png.length}
 fs.writeFileSync(publishedPath,JSON.stringify(published,null,2)+'\n')
 h.writeScopeCards(f.cardDir,['cover','reveal','matrix'],f.png)
 h.writeStrictDeliverables(f,h.FIRST_SCOPE_ROLE)
 const record=f.run('--record');fs.writeFileSync(path.join(dir,'opaque-fixture-record.stdout'),record.stdout??'');fs.writeFileSync(path.join(dir,'opaque-fixture-record.stderr'),record.stderr??'');assert.equal(record.status,0,record.stdout+record.stderr)
 h.installRendererApprovalGates(f)
 const receiptPath=path.join(f.epDir,'card-render-receipt.json')
 return {fixture:f,receiptPath,beforeReceipt:fs.readFileSync(receiptPath)}
}
