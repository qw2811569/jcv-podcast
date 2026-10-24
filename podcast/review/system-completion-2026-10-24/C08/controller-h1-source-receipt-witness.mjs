// Bounded H1 witness, same lifecycle as original driver. No source/checker/runner edits.
// Distinguish optional author source receipts from omitted receipts: both are legal
// at admission and must resume the exact same reserved raw3 against historical context.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
const repo = process.argv[2]
const url = file => pathToFileURL(path.join(repo, 'podcast/tools', file)).href
const ws = await import(url('lib/podcast-web-session.mjs'))
const { genuineEpisode, authorRaw3 } = await import(url('lib/podcast-web-session.test.mjs'))
const { buildCoworkBrief, writeCoworkBrief } = await import(url('build-cowork-brief.mjs'))
const { checkCoworkBrief } = await import(url('check-cowork-brief.mjs'))
const { mergeReviewMarkdown } = await import(url('run-podcast-inbox-job.mjs'))
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const cleanups = []
const t = { after: fn => cleanups.push(fn) }
const tmp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c08-h1-receipt-')); cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true })); return dir }
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')
function tree(root) {
  const out = {}
  function visit(dir) { for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name)
    if (fs.statSync(file).isDirectory()) visit(file)
    else out[path.relative(root, file)] = sha(fs.readFileSync(file))
  } }
  visit(root); return out
}
const rows = []
try {
  for (const explicitSources of [false, true]) {
    const f = genuineEpisode(t, 'wed')
    for (const args of [['init','-q'],['remote','add','origin','https://github.com/qw2811569/jcv-podcast.git']]) {
      const child = spawnSync('git', ['-C',path.dirname(f.root),...args], { encoding: 'utf8' })
      assert.equal(child.status, 0, child.stderr)
    }
    const provision = ws.provisionWebNormalAuthority({ podcastDir: f.root, approvedBy: 'LOCAL SYNTHETIC H1 witness', approvedAt: '2026-09-01T00:00:00Z' })
    assert.equal(provision.status, 'AUTHORITY_PROVISIONED')
    const outputs = [tmp(),tmp()]
    const base = { enabled: true, podcastDir: f.root, now: f.now }
    const packet = ws.exportWebNormalPacket({ ...base, outputRoot: outputs[0] })
    assert.equal(packet.status, 'PACKET_STAGED')
    assert.equal(ws.exportWebNormalPacket({ ...base, outputRoot: outputs[1] }).packet_id, packet.packet_id)
    const researchPath = path.join(f.root,f.ep,'cowork/staged/research-pack.md')
    const briefPath = path.join(f.root,f.ep,'cowork/brief.writing.json')
    const reviewPath = path.join(f.root,f.ep,'cowork/review.md')
    const oldResearch = fs.readFileSync(researchPath), oldBrief = fs.readFileSync(briefPath)
    const initial = authorRaw3(f)
    const sources = { research: {sha256:sha(oldResearch)}, script: {sha256:sha(initial['broadcast-script.md'])}, title: {sha256:sha(initial['title-and-description.md'])} }
    const raw = explicitSources ? authorRaw3(f, { review: { sources } }) : initial
    const work = tmp(), childFile = path.join(work,'consumer.mjs')
    fs.writeFileSync(childFile, `import { stageWebNormalRaw3 } from ${JSON.stringify(url('lib/podcast-web-session.mjs'))};
const a=JSON.parse(process.argv[2]); const kill=a.kill; delete a.kill;
const r=stageWebNormalRaw3({...a,now:new Date(a.now),faults:at=>{if(kill&&at==='reserved')process.kill(process.pid,'SIGKILL')}});
process.stdout.write(JSON.stringify(r));`)
    const childCall = extra => {
      const args = { ...base, now: f.now.toISOString(), outputRoot: outputs[1], packetId: packet.packet_id, raw3: raw, ...extra }
      const argv = [childFile,JSON.stringify(args)]
      const result = spawnSync(process.execPath,argv,{encoding:'utf8'})
      return { argv:[process.execPath,...argv], exit:result.status, signal:result.signal, stdout:result.stdout, stderr:result.stderr }
    }
    const killed = childCall({outputRoot:outputs[0],kill:true,requestId:'h1-original-winner'})
    assert.equal(killed.signal,'SIGKILL',killed.stderr)
    const sub = ws.normalSubject({episode:f.ep,airDate:f.entry.air_date,slotType:f.slot})
    const dir = path.join(provision.root,f.ep,'normal-lineage',sub.id)
    const reservationPath = path.join(dir,'reservations/r0.json')
    const rb = fs.readFileSync(reservationPath), reservation = JSON.parse(rb)
    const contextPath = path.join(dir,'contexts',reservation.context_digest+'.json')
    const cb = fs.readFileSync(contextPath), context = JSON.parse(cb)
    const blobPath = path.join(dir,'blobs',context.writing_brief.sha256)
    assert.ok(fs.readFileSync(blobPath).equals(oldBrief))
    assert.equal(reservation.raw3_digest,ws.raw3Digest(Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,Buffer.from(v)]))))
    assert.equal(sha(cb),reservation.context_digest)
    const protectedBefore = tree(provision.root)
    const journalPath = path.join(dir, 'journal.jsonl')
    const journalBefore = fs.readFileSync(journalPath)
    fs.appendFileSync(researchPath,'\n晚到合法研究：不可改寫 winner 歷史。\n')
    const brief = buildCoworkBrief({podcastDir:f.root,episodeArg:f.ep,phase:'writing'})
    writeCoworkBrief({podcastDir:f.root,brief})
    assert.equal(checkCoworkBrief({podcastDir:f.root,episodeArg:f.ep,phase:'writing'}).ok,true)
    fs.writeFileSync(reviewPath,'# 晚到 review，不是 winner merge base\n')
    const currentBytes = [researchPath,briefPath,reviewPath].map(p=>sha(fs.readFileSync(p)))
    const newPacket = ws.exportWebNormalPacket({...base,outputRoot:outputs[1]})
    assert.equal(newPacket.status,'PACKET_STAGED')
    assert.notEqual(newPacket.packet_id,packet.packet_id)
    assert.equal(ws.inspectWebNormalSource(base).status,'SOURCE_READY')
    const resumed = childCall({requestId:'h1-new-process-resumer'})
    assert.equal(resumed.exit,0,resumed.stderr)
    const result = JSON.parse(resumed.stdout)
    const protectedAfter = tree(provision.root)
    const journalRelative = path.relative(provision.root, journalPath)
    const historicalPreserved = Object.entries(protectedBefore).filter(([p]) => p !== journalRelative).every(([p,h])=>protectedAfter[p]===h)
    const journalAfter = fs.readFileSync(journalPath)
    assert.ok(journalAfter.subarray(0, journalBefore.length).equals(journalBefore), 'journal must preserve exact historical prefix')
    const appendedEntries = journalAfter.subarray(journalBefore.length).toString().trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
    assert.ok(appendedEntries.every(row => ['RESUMED_COMPLETE','NOOP_SAME_INTENT'].includes(row.event)), JSON.stringify(appendedEntries))
    assert.equal(historicalPreserved,true)
    assert.ok(fs.readFileSync(reservationPath).equals(rb))
    assert.ok(fs.readFileSync(contextPath).equals(cb))
    assert.deepEqual([researchPath,briefPath,reviewPath].map(p=>sha(fs.readFileSync(p))),currentBytes)
    const lineArgs = {podcastDir:f.root,episode:f.ep,airDate:f.entry.air_date,slotType:f.slot}
    const read = ws.readNormalLineage(lineArgs), plan = ws.planCanonicalCutover(lineArgs)
    let derivedExact = null
    if(result.status==='CANDIDATE_STAGED_FOR_REVIEW') {
      assert.equal(result.resumed,true); assert.equal(result.budget_consumed,false)
      const completed = ws.completeSelfReview({reviewText:raw['candidate-review.md'],episode:f.ep,research:oldResearch.toString(),script:raw['broadcast-script.md'],title:raw['title-and-description.md']})
      const expectedEnvelope = {schema_version:'podcast-inbox/v1',request_id:reservation.reserving_request_id,episode:f.ep,air_date:f.entry.air_date,phase:'writing',brief_sha256:context.writing_brief.sha256,prior_adopted:{...context.prior_adopted},files:{'broadcast-script.md':raw['broadcast-script.md'],'title-and-description.md':raw['title-and-description.md']},self_review:completed.selfReview,review_append:completed.reviewAppend}
      const actualEnvelope = JSON.parse(fs.readFileSync(path.join(dir,'revisions/r0/derived/envelope.json')))
      // Schema is the real inbox contract, not a guessed string.
      const { INBOX_SCHEMA_VERSION } = await import(url('run-podcast-inbox-job.mjs'))
      expectedEnvelope.schema_version=INBOX_SCHEMA_VERSION
      assert.deepEqual(actualEnvelope,expectedEnvelope)
      const mergeBase = context.merge_base.absent ? '' : fs.readFileSync(path.join(dir,'blobs',context.merge_base.sha256),'utf8')
      const expectedMerged = mergeReviewMarkdown({existing:mergeBase,episode:f.ep,selfReview:completed.selfReview,reviewAppend:completed.reviewAppend,requestId:`web-normal-${sub.id.slice(0,12)}-r0`,observedAt:reservation.observed_at})
      assert.ok(fs.readFileSync(path.join(dir,'revisions/r0/derived/envelope.json')).equals(json(expectedEnvelope)))
      assert.equal(fs.readFileSync(path.join(dir,'revisions/r0/derived/review.merged.md'),'utf8'),expectedMerged)
      assert.equal(actualEnvelope.self_review.sources.research.sha256,sha(oldResearch))
      derivedExact=true
    }
    assert.deepEqual(fs.readdirSync(path.join(dir,'reservations')),['r0.json'])
    rows.push({journal_prefix_preserved:true,journal_appended_events:appendedEntries.map(row=>row.event),case:explicitSources?'H1_valid_explicit_historical_source_receipts':'H1_omitted_source_receipts_control',current_source:'SOURCE_READY',writing_checker:true,killed,resumed,result:result.status,errors:result.errors??[],historical_packet:packet.packet_id,current_packet:newPacket.packet_id,reservation_sha256:sha(rb),context_sha256:sha(cb),historical_brief_sha256:sha(oldBrief),current_brief_sha256:currentBytes[1],raw3_digest:reservation.raw3_digest,request:reservation.reserving_request_id,parent:reservation.parent_digest,reservation_and_context_and_blobs_preserved:historicalPreserved,current_sources_preserved:true,single_r0:true,completed:read.completed,shared_cap:plan.shared_cap,derived_exact:derivedExact,budget_consumed:result.budget_consumed??null})
  }
  const failed=rows.filter(r=>r.result!=='CANDIDATE_STAGED_FOR_REVIEW')
  console.log(JSON.stringify({node:process.version,fixtures:'LOCAL SYNTHETIC',rows,failed_cases:failed.length},null,2))
  process.exitCode=failed.length?1:0
} finally {for(const fn of cleanups.reverse())fn()}
