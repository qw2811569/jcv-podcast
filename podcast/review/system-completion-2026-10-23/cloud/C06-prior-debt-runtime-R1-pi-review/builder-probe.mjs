import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'
const candidate = '/home/chenkuichen/app/jcv-podcast.worktrees/p3-c06-prior-debt-r1-review-20261023'
const tools = `${candidate}/podcast/tools`
const load = p => import(pathToFileURL(`${tools}/${p}`))
const { buildCoworkBrief, writeCoworkBrief } = await load('build-cowork-brief.mjs')
const { checkCoworkBrief } = await load('check-cowork-brief.mjs')
const { checkEditorialIntake } = await load('check-editorial-intake.mjs')
const { preparePriorDebt, renderPriorDebt } = await load('prepare-prior-debt.mjs')
const text = fs.readFileSync(`${tools}/build-cowork-brief.test.mjs`, 'utf8')
// Reuse only existing fixture constructors, never the test callbacks or a mocked
// implementation of producer/builder/checker. No imports of a test suite.
const names = ['writeText', 'writeJson', 'sha256File', 'writePostCloseWitness', 'makePodcastRoot', 'baseDocs', 'sourceReceipt', 'writeEditorialIntakePreclose', 'writeEditorialIntakePostclose', 'makeFriFixture']
const functions = names.map(name => {
  const start = text.indexOf(`function ${name}(`)
  assert.ok(start >= 0)
  return text.slice(start, text.indexOf('\n}\n', start) + 2)
}).join('\n')
const methods = ['cowork-workflow.md','production-guideline.md','ep-planning-checklist.md','EPISODE-PLAYBOOK.md','card-format-system.md','short-video-tagging.md','handoff-gate.md'].map(p => ['',p])
const voice = ['voice-lexicon-奎叔.md','pre-write-transcript-review.md'].map(p => ['',p])
const makeFixture = new Function('fs','os','path','crypto','assert','EPISODE_TYPES','METHOD_CANONICAL_FILES','VOICE_CALIBRATION_FILES','checkEditorialIntake', `${functions}\nreturn makeFriFixture`)(fs,os,path,crypto,assert,`${tools}/episode-types.json`,methods,voice,checkEditorialIntake)
let cleanup
const fixture = makeFixture({ after: f => { cleanup = f } })
const root = fixture.root
const put = (p,v) => { fs.mkdirSync(path.dirname(`${root}/${p}`),{recursive:true}); fs.writeFileSync(`${root}/${p}`, typeof v === 'string' ? v : JSON.stringify(v)) }
try {
  const registry = JSON.parse(fs.readFileSync(`${root}/episode-registry.json`))
  registry.episodes.ep50 = { episode: 50, air_date: '2026-08-28', weekday:'fri', slot_type:'fri', status:'published', previous_published_episode:'ep49', exception:null }
  put('episode-registry.json',registry)
  const calls = ['甲公司','乙公司','丙公司','丁公司','戊公司'].map((name,i) => ({call_id:`EP50-${3374+i}`,name,group:name,code:String(3374+i),scored:true,contract_profile:'q2',direction:'two_stage_no_chase',window:{start:'2026-08-31',end:'2026-09-04'}}))
  put('ep50/published-calls.json',{episode:'EP50',calls})
  put('ep50/frozen-calls.json',{episode:'EP50',calls})
  put('ep50/forecast-contracts.json',{episode:'EP50',parent_population:'published-calls.json',contracts:calls.map(c => ({...c,stance:'原提醒：不要追高'})),profile_snapshots:{q2:{direction:'two_stage_no_chase'}}})
  put('ep52/verdicts.computed.json',{episode:'ep52',parent_population:'ep50/published-calls.json',source_contracts:'ep50/forecast-contracts.json',results:calls.map(c => ({call_id:c.call_id,issuance_profile:'q2',profile:'q2'}))})
  const made = preparePriorDebt({podcastDir:root,episodeArg:'ep52',write:true})
  const opts = { podcastDir:root, episodeArg:'ep52',phase:'research',dailyAnalysis:fixture.daily,priorDebtRef:made.path }
  const before = buildCoworkBrief(opts); writeCoworkBrief({podcastDir:root,brief:before})
  const baseline = checkCoworkBrief(opts)
  console.log('BASELINE',JSON.stringify({root,forecastExists:fs.existsSync(`${root}/ep52/forecast-contracts.json`),calls:made.value.calls.length,check:baseline}))
  assert.equal(baseline.ok,true)
  made.value.calls.pop(); put(made.path,renderPriorDebt(made.value))
  // Let the real builder create a fresh brief, not a manually edited receipt.
  try {
  const changed = buildCoworkBrief(opts); writeCoworkBrief({podcastDir:root,brief:changed})
  const checked = checkCoworkBrief(opts)
  console.log('DELETED_CALL_REBUILT',JSON.stringify({check:checked,generated:changed.required_inputs.find(r=>r.role==='previous_review_context_generated')}))
  assert.equal(checked.ok,false,'checker must reject projection deletion despite freshly rebuilt receipts')
  } catch (error) {
    if (!/PRIOR_DEBT_BLOCKED generated projection semantic drift/u.test(error.message)) throw error
    console.log(`EARLY_REJECTION builder ${error.message}`)
  }
} finally { cleanup?.() }
