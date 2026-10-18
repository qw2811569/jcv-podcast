import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { writeFridayArchiveOnce } from './friday-signed-draft.mjs'
test('write-once archive keeps the exact original bytes and refuses drift or path aliases',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-signed-archive-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const raw=Buffer.from('SYNTHETIC original raw bytes\n')
 const ref=writeFridayArchiveOnce(root,'archive/source.json',raw)
 assert.deepEqual(writeFridayArchiveOnce(root,'archive/source.json',raw),ref)
 assert.throws(()=>writeFridayArchiveOnce(root,'archive/source.json',Buffer.from('changed')),/FRIDAY_ARCHIVE_/u)
 assert.ok(fs.readFileSync(path.join(root,'archive/source.json')).equals(raw))
 fs.symlinkSync(path.join(root,'archive'),path.join(root,'alias'))
 assert.throws(()=>writeFridayArchiveOnce(root,'alias/new.json',raw),/FRIDAY_ARCHIVE_/u)
 assert.throws(()=>writeFridayArchiveOnce(root,'../escape.json',raw),/FRIDAY_ARCHIVE_/u)
 fs.linkSync(path.join(root,'archive/source.json'),path.join(root,'archive/hard.json'))
 assert.throws(()=>writeFridayArchiveOnce(root,'archive/hard.json',raw),/FRIDAY_ARCHIVE_/u)
})

import { verifyDraftAcceptance } from '../prepare-friday-release.mjs'
test('a pinned future protocol cannot enter the V1 producer admission, including a missing mode receipt',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-v2-admission-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const dir=path.join(root,'data/research-card-jobs/ep66');fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(path.join(dir,'owner.json'),JSON.stringify({schema_version:'research-card-owner/v1',episode:'ep66',role:'friday_carousel',lane:'research-card'}))
 fs.writeFileSync(path.join(dir,'equivalence-mode.json'),JSON.stringify({schema_version:'friday-equivalence-mode/v1',episode:'ep66',evidence_mode:'deterministic-equivalence-v1',selected_at:'2026-10-23T10:30:00Z'}))
 const args={root,episodeArg:'ep66',paths:{card:path.join(root,'ep66/card-data.json')},acceptance:{schema_version:'friday-draft-acceptance-v1',episode:'ep66',lane:'research-card',role:'friday_carousel'}}
 assert.throws(()=>verifyDraftAcceptance(args),/V2.*不得降級/u)
 fs.unlinkSync(path.join(dir,'equivalence-mode.json')) // isolated missing-receipt fault, not a production lock
 fs.writeFileSync(path.join(dir,'latest.json'),JSON.stringify({review_protocol:'friday-single-draft/v2'}))
 assert.throws(()=>verifyDraftAcceptance(args),/V2.*不得降級/u)
})
