#!/usr/bin/env node

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

const triggerSource = path.join("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools", 'post-close-trigger.sh')
const plistSource = path.join("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools", 'com.jiucai.podcast.postclose.plist')
const activeEpisodeCheckSource = path.join("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools", 'check-active-episode-date.mjs')
const episodeContractSource = path.join("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools", 'lib', 'episode-contract.mjs')
const episodeTypesSource = path.join("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools", 'episode-types.json')
const handoffReceiptWriterSource = path.join("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools", 'lib', 'write-cowork-handoff-receipt.py')
const marketClosureSource = path.join("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools", 'lib', 'market-closure.mjs')
const closureWitnessSource = path.join("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools", 'lib', 'closure-witness.mjs')
const researchMainlineStrategySource = path.join("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools", 'lib', 'research-mainline-strategy.mjs')
const resolveMarketBaselineSource = path.join("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools", 'resolve-market-baseline.mjs')

// 建 fixture 目錄與跑 trigger 拆成兩步：週三補跑格（16:00／17:30）的整個論點就是
// 「同一棵樹、同一支腳本、不同時間再跑一次」，所以「跑」要能脫離「建」獨立呼叫。
// makeFixture 仍是原本的一次建、一次跑，既有測試零變動。
function setupFixtureDir(t, {
  today = '2026-08-26',
  conferences = [],
  postcloseCanonical = null,
  existingWitness = null,
  registryEntry = {},
  existingArtifacts = {},
  existingFiles = {},
  existingSymlinks = {},
  preclose = true,
} = {}) {
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'post-close-trigger-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  const toolsDir = path.join(podcastDir, 'tools')
  fs.mkdirSync(path.join(toolsDir, 'lib'), { recursive: true })
  fs.copyFileSync(triggerSource, path.join(toolsDir, 'post-close-trigger.sh'))
  fs.copyFileSync(activeEpisodeCheckSource, path.join(toolsDir, 'check-active-episode-date.mjs'))
  fs.copyFileSync(episodeContractSource, path.join(toolsDir, 'lib', 'episode-contract.mjs'))
  fs.copyFileSync(marketClosureSource, path.join(toolsDir, 'lib', 'market-closure.mjs'))
  fs.copyFileSync(closureWitnessSource, path.join(toolsDir, 'lib', 'closure-witness.mjs'))
  fs.copyFileSync(researchMainlineStrategySource, path.join(toolsDir, 'lib', 'research-mainline-strategy.mjs'))
  fs.copyFileSync(resolveMarketBaselineSource, path.join(toolsDir, 'resolve-market-baseline.mjs'))
  fs.copyFileSync(episodeTypesSource, path.join(toolsDir, 'episode-types.json'))
  fs.copyFileSync(handoffReceiptWriterSource, path.join(toolsDir, 'lib', 'write-cowork-handoff-receipt.py'))
  for (const name of ['ensure-production-episode.mjs', 'rollover-episode-registry.mjs', 'sync-published-registry.py']) {
    fs.copyFileSync(path.join("/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools", name), path.join(toolsDir, name))
  }
  fs.writeFileSync(path.join(toolsDir, 'run-slot.mjs'), '// fake runner path\n')
  fs.writeFileSync(path.join(toolsDir, 'strategy-evaluation-loop.mjs'), '// fake evaluator path\n')
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), `${JSON.stringify({
    schema_version: 1,
    active_episode: `ep${registryEntry.episode ?? 49}`,
    episodes: {
      [`ep${registryEntry.episode ?? 49}`]: {
        episode: 49,
        air_date: '2026-08-26',
        weekday: 'wed',
        slot_type: 'wed',
        previous_published_episode: 'ep48',
        status: 'in_production',
        exception: null,
        ...registryEntry,
      },
    },
  }, null, 2)}\n`)
  const episodeArg = `ep${registryEntry.episode ?? 49}`
  fs.mkdirSync(path.join(podcastDir, episodeArg), { recursive: true })
  const preclosePath = path.join(podcastDir, episodeArg, 'editorial-intake.preclose.json')
  let precloseBytesBefore = null
  if (preclose) {
    precloseBytesBefore = `${JSON.stringify({
      episode: episodeArg.toUpperCase(),
      air_date: `${today}(${registryEntry.weekday === 'fri' ? 'Fri' : 'Wed'})`,
      investor_conferences: conferences,
    }, null, 2)}\n`
    fs.writeFileSync(preclosePath, precloseBytesBefore)
  }
  for (const [name, body] of Object.entries(existingArtifacts)) {
    fs.writeFileSync(path.join(podcastDir, episodeArg, name), body)
  }
  // podcastDir-relative，含巢狀路徑（cowork/brief.research.json、cowork/staged/…）。
  for (const [relative, body] of Object.entries(existingFiles)) {
    const target = path.join(podcastDir, relative)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, body)
  }
  for (const [relative, linkTarget] of Object.entries(existingSymlinks)) {
    const target = path.join(podcastDir, relative)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.symlinkSync(linkTarget, target)
  }
  if (postcloseCanonical !== null) {
    fs.writeFileSync(
      path.join(podcastDir, episodeArg, 'editorial-intake.postclose-delta.json'),
      `${JSON.stringify(postcloseCanonical, null, 2)}\n`,
    )
  }
  const witnessPath = path.join(podcastDir, '.tmp', 'post-close', 'latest.json')
  let witnessBytesBefore = null
  if (existingWitness !== null) {
    fs.mkdirSync(path.dirname(witnessPath), { recursive: true })
    witnessBytesBefore = `${JSON.stringify(existingWitness, null, 2)}\n`
    fs.writeFileSync(witnessPath, witnessBytesBefore)
  }
  return { podcastDir, toolsDir, episodeArg, preclosePath, precloseBytesBefore, witnessPath, witnessBytesBefore }
}

function runTrigger(fixture, fakeNodeBody, {
  today = '2026-08-26',
  dow = '3',
  now = `${today}T17:30:00+08:00`,
  env = {},
  delegateBaseline = true,
} = {}) {
  const { podcastDir, toolsDir, preclosePath, witnessPath, precloseBytesBefore, witnessBytesBefore } = fixture
  const fakeNode = path.join(podcastDir, 'fake-node.sh')
  const realDelegates = delegateBaseline
    ? '*check-active-episode-date.mjs|*ensure-production-episode.mjs|*resolve-market-baseline.mjs'
    : '*check-active-episode-date.mjs|*ensure-production-episode.mjs'
  const delegatedBody = fakeNodeBody.replace(
    /^#!\/bin\/bash\n/,
    `#!/bin/bash\ncase "$1" in\n  ${realDelegates}) exec "${process.execPath}" "$@" ;;\nesac\n`,
  )
  fs.writeFileSync(fakeNode, delegatedBody, { mode: 0o755 })
  const child = spawnSync(
    '/bin/bash',
    [path.join(toolsDir, 'post-close-trigger.sh'), fakeNode],
    {
      cwd: podcastDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PODCAST_TEST_DOW: dow,
        PODCAST_TEST_TODAY: today,
        PODCAST_TEST_NOW: now,
        PODCAST_DISABLE_DESKTOP_ALERT: '1',
        ...env,
      },
    },
  )
  const witnessBytesAfter = fs.existsSync(witnessPath) ? fs.readFileSync(witnessPath, 'utf8') : null
  const witness = witnessBytesAfter === null ? null : JSON.parse(witnessBytesAfter)
  const alertsDir = path.join(podcastDir, '.tmp', 'post-close', 'alerts')
  const alerts = fs.existsSync(alertsDir) ? fs.readdirSync(alertsDir).filter((name) => name.endsWith('.json')) : []
  const preclosePathAfter = fs.existsSync(preclosePath) ? fs.readFileSync(preclosePath, 'utf8') : null
  const precloseReceiptPath = path.join(podcastDir, '.tmp', 'post-close', 'preclose-latest.json')
  const precloseReceipt = fs.existsSync(precloseReceiptPath)
    ? JSON.parse(fs.readFileSync(precloseReceiptPath, 'utf8'))
    : null
  const lines = (name) => {
    const file = path.join(podcastDir, name)
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n') : []
  }
  const read = (name) => {
    const file = path.join(podcastDir, name)
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
  }
  // log 檔名用的是真實日期（STAMP），不是 PODCAST_TEST_TODAY，所以不能寫死。
  const logDir = path.join(podcastDir, '.tmp', 'post-close')
  const logText = () => (fs.existsSync(logDir) ? fs.readdirSync(logDir) : [])
    .filter((name) => name.endsWith('.log'))
    .map((name) => fs.readFileSync(path.join(logDir, name), 'utf8'))
    .join('\n')
  return {
    podcastDir, child, witness, witnessBytesBefore, witnessBytesAfter, alerts,
    preclose: { bytesBefore: precloseBytesBefore, bytesAfter: preclosePathAfter, receipt: precloseReceipt },
    lines, read, logText,
  }
}


const OUT=path.join(process.cwd(),'podcast/review/system-completion-2026-10-24/C14-CI/controller-verify/f2-real-helper')
fs.mkdirSync(OUT,{recursive:true})
const digest=bytes=>bytes===null?null:crypto.createHash('sha256').update(bytes).digest('hex')
const oldShell=spawnSync('git',['show','9c1f29800005529832313c7e56298110eedaba7b:podcast/tools/post-close-trigger.sh'],{encoding:'utf8'}).stdout
const currentShell=fs.readFileSync(triggerSource,'utf8')
const fake=`#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
echo "$*" >> calls.log
if [[ "$*" == *check-post-close-witness.mjs* ]] && [ "\${PODCAST_FAULT_WITNESS_CHECK:-0}" = "1" ]; then exit 9; fi
exit 0
`
const rows=[]
for(const day of ['wed','fri'])for(const consumed of ['brief','staged'])for(const state of ['existing','missing','blocked'])for(const version of ['RED-seed','GREEN-candidate']){
 const cleanups=[],t={after:fn=>cleanups.push(fn)}
 const settings=day==='wed'?{today:'2026-09-09',dow:'3',now:'2026-09-09T15:01:00+08:00',registryEntry:{episode:53,air_date:'2026-09-09',weekday:'wed',slot_type:'wed',previous_published_episode:'ep52'}}:{today:'2026-09-11',dow:'5',now:'2026-09-11T15:30:00+08:00',registryEntry:{episode:54,air_date:'2026-09-11',weekday:'fri',slot_type:'fri',previous_published_episode:'ep53'}}
 const ep=`ep${settings.registryEntry.episode}`
 const rel=consumed==='brief'?`${ep}/cowork/brief.research.json`:`${ep}/cowork/staged/research-pack.md`
 const fixture=setupFixtureDir(t,{...settings,existingWitness:state==='missing'?null:{schema_version:'post-close-operational-witness/v1',status:state==='blocked'?'BLOCKED':'RECORDING_DATA_READY_RELEASE_BLOCKED',phase:'fixture-consumed',run_id:'retained-byte-subject'},existingFiles:{[rel]:consumed==='brief'?'{}\n':'# already consumed\n'}})
 fs.writeFileSync(path.join(fixture.toolsDir,'post-close-trigger.sh'),version==='RED-seed'?oldShell:currentShell)
 const closureFiles=['resolve-market-baseline.mjs','lib/market-closure.mjs','lib/closure-witness.mjs','lib/research-mainline-strategy.mjs']
 const closurePins=closureFiles.map(rel=>({path:rel,sha256:digest(fs.readFileSync(path.join(fixture.toolsDir,rel)))}))
 const helperPath=path.join(fixture.toolsDir,'resolve-market-baseline.mjs')
 const originalHelper=fs.readFileSync(helperPath,'utf8')
 const injected=originalHelper.replace('#!/usr/bin/env node\n',`#!/usr/bin/env node\nimport { appendFileSync as recordFault } from 'node:fs'\nrecordFault('baseline-helper-invoked', 'native-helper-called\\n')\nthrow new Error('C14_BOUNDED_REAL_BASELINE_HELPER_FAULT')\n`)
 assert.notEqual(injected,originalHelper)
 fs.writeFileSync(helperPath,injected)
 const probe=spawnSync(process.execPath,[helperPath,'2026-09-04'],{cwd:fixture.podcastDir,encoding:'utf8'})
 assert.notEqual(probe.status,0);assert.match(probe.stderr,/C14_BOUNDED_REAL_BASELINE_HELPER_FAULT/u)
 fs.rmSync(path.join(fixture.podcastDir,'baseline-helper-invoked'),{force:true})
 const result=runTrigger(fixture,fake,{...settings,env:{PODCAST_FAULT_WITNESS_CHECK:state==='blocked'?'1':'0'}})
 const id=`${day}-${consumed}-${state}-${version}`
 const calls=result.lines('calls.log').filter(Boolean),helperInvoked=fs.existsSync(path.join(fixture.podcastDir,'baseline-helper-invoked'))
 const forbidden=calls.filter(call=>/collect-|run-slot|run-cowork-handoff|launch-|strategy-evaluation-loop/u.test(call))
 const row={id,version,day,consumed,state,childExit:result.child.status,helperProbeExit:probe.status,helperInvoked,completeModuleClosure:closurePins,injectedHelperSha256:digest(injected),witnessBeforeSha256:digest(result.witnessBytesBefore),witnessAfterSha256:digest(result.witnessBytesAfter),preserved:result.witnessBytesBefore===result.witnessBytesAfter,calls,forbiddenProducerModelUpstreamCalls:forbidden}
 for(const [suffix,raw] of [['stdout',result.child.stdout],['stderr',result.child.stderr],['log',result.logText()],['helper-probe.stderr',probe.stderr],['witness-before',result.witnessBytesBefore],['witness-after',result.witnessBytesAfter]])if(raw!==null)fs.writeFileSync(path.join(OUT,`${id}.${suffix}`),raw)
 rows.push(row)
 assert.deepEqual(forbidden,[],id)
 if(version==='RED-seed'){assert.equal(helperInvoked,true,id);assert.equal(row.preserved,false,id)}else{assert.equal(helperInvoked,false,id);assert.equal(row.preserved,true,id)}
 cleanups.forEach(fn=>fn())
}
fs.writeFileSync(path.join(OUT,'receipt.json'),JSON.stringify({schema:'c14-real-helper-fault-red-green/v1',node:process.version,seedShellSha256:digest(oldShell),candidateShellSha256:digest(currentShell),runtimeFixtureSourceSha256:digest(fs.readFileSync(path.join(path.dirname(triggerSource),'post-close-trigger.test.mjs'))),rows},null,2)+'\n')
console.log(JSON.stringify({cases:rows.length,RED:rows.filter(r=>r.version==='RED-seed'&&!r.preserved&&r.helperInvoked).length,GREEN:rows.filter(r=>r.version==='GREEN-candidate'&&r.preserved&&!r.helperInvoked).length,forbiddenCalls:rows.reduce((a,r)=>a+r.forbiddenProducerModelUpstreamCalls.length,0)}))
