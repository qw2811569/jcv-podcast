// Controller verification only: independent disposable genuine-input fixture, no product edits.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { makeCalendarSourceBindingFixture } from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024/podcast/tools/testlib/calendar-source-binding-fixture.mjs'
import { prepareCalendarSourceBinding, readCalendarSourceBinding } from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024/podcast/tools/lib/calendar-source-binding.mjs'
const repo='/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024'
const f=makeCalendarSourceBindingFixture(repo)
const sha=b=>createHash('sha256').update(b).digest('hex')
const result={case:'K2-R1-CE01-resigned-invalid-purpose-fresh-reader',node:process.version,fixture_only:true,normal_initialized:false,next_reader_returned:false,controller_product_edits:false}
try {
  const made=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true})
  result.normal_initialized=made.status==='WRITTEN'
  readCalendarSourceBinding({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68',requiredRange:{from:'2026-11-02',through:'2026-11-06'}})
  result.normal_fresh_read_succeeded=true
  const file=path.join(f.root,made.descriptor.binding_ref.path)
  const b=JSON.parse(fs.readFileSync(file)); b.purpose='INVALID_PURPOSE'
  const bytes=Buffer.from(JSON.stringify(b,null,2)+'\n'); fs.writeFileSync(file,bytes)
  const ref={path:made.descriptor.binding_ref.path,bytes:bytes.length,sha256:sha(bytes)}
  for(const rel of ['data/calendar-source-bindings/ep68/intent.json','data/calendar-source-bindings/ep68/pin.json']) {
    const p=path.join(f.root,rel);const v=JSON.parse(fs.readFileSync(p));v.binding_ref=ref;fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n')
  }
  result.resigned_binding_ref=ref;result.invalid_purpose=b.purpose
  try { const returned=readCalendarSourceBinding({podcastDir:f.root,bindingRef:ref,episode:'ep68',requiredRange:{from:'2026-11-02',through:'2026-11-06'}});result.next_reader_returned=true;result.returned=returned }
  catch(error){result.error={name:error.name,code:error.code,message:error.message,critical:error.critical}}
  result.verdict=result.next_reader_returned?'RED_ACCEPTED_CLOSED_SCHEMA_INVALID_PURPOSE':'GREEN_CRITICAL_REJECTION'
  process.exitCode=result.next_reader_returned?1:0
} catch(error) {result.verdict='SETUP_FAILURE_NOT_PRODUCT_RED';result.setup_error={name:error.name,code:error.code,message:error.message};process.exitCode=2}
finally {f.cleanup();console.log(JSON.stringify(result,null,2))}
