#!/usr/bin/env node
// No copied source classifier, paid model launcher or synthetic release receipt.
// Each scope must be inspected and produced by the existing card worker.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { loadEpisodeContract } from './lib/episode-contract.mjs'
import { FRIDAY_CARD_ROLES, FRIDAY_RETRY_MS, FRIDAY_REVIEW_POLICY, fridayCardsWindow,
  fridayTimeLabel, fridayIso, fridayCardReviewInstructions, scopeView } from './lib/friday-cards-policy.mjs'
const DEFAULT_ROOT = path.resolve(import.meta.dirname, '..')
function safePath(root, relative) {
  let current = root
  if (fs.lstatSync(root).isSymbolicLink()) throw Error('FRIDAY_ROOT_SYMLINK')
  for (const part of relative.split('/')) {
    if (!part || part === '.' || part === '..') throw Error('FRIDAY_STATE_PATH')
    current = path.join(current, part)
    try { if (fs.lstatSync(current).isSymbolicLink()) throw Error('FRIDAY_STATE_SYMLINK') }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  return current
}
function readState(root, ep) {
  const file = safePath(root, `data/friday-card-jobs/${ep}/latest.json`)
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (value.schema_version !== 'friday-cards-job/v1' || value.episode !== ep || !value.last_attempt_at || typeof value.last_attempt_at !== 'object') throw Error('FRIDAY_STATE_INVALID')
    for (const [role, at] of Object.entries(value.last_attempt_at)) {
      if (!FRIDAY_CARD_ROLES.includes(role) || !Number.isFinite(Date.parse(at))) throw Error('FRIDAY_STATE_INVALID')
    }
    return value
  } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}
function persist(root, ep, value) {
  const file = safePath(root, `data/friday-card-jobs/${ep}/latest.json`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
  fs.renameSync(temp, file)
}
function claim(root, ep) {
  const file = safePath(root, `data/friday-card-jobs/${ep}/worker.lock`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const fd = fs.openSync(file, fs.constants.O_CREAT | fs.constants.O_RDWR | fs.constants.O_NOFOLLOW, 0o600)
  const mac = process.platform === 'darwin'
  const result = spawnSync(mac ? '/usr/bin/lockf' : '/usr/bin/flock', mac ? ['-s', '-t', '0', '9'] : ['-n', '9'], {
    stdio: ['ignore','ignore','ignore','ignore','ignore','ignore','ignore','ignore','ignore',fd],
  })
  if (result.status === 0) return () => fs.closeSync(fd)
  fs.closeSync(fd)
  if (result.status === (mac ? 75 : 1)) return null
  throw Error('FRIDAY_LOCK_FAILED')
}
async function existingWorker() {
  const core = await import('./run-podcast-card-job.mjs')
  if (typeof core.inspectFridayCardScope === 'function' && typeof core.runFridayCardScope === 'function') {
    return { inspect: core.inspectFridayCardScope, run: core.runFridayCardScope }
  }
  // A real read-only diagnostic remains useful while the core owner integrates
  // the hook. Never substitute a full-episode production call for a scope call.
  return { inspect: async options => {
    const result = await core.runCardJob({ ...options, check: true })
    return { role: options.role, status: 'HOOK_REQUIRED', formal: false, verified: false,
      reason: result.research_lane?.status ?? result.status, step: 'scope-hook', owner: 'engineering-owner',
      missing: ['run-podcast-card-job.mjs 尚未提供固定 scope consumer／producer API'] }
  }, run: null }
}
export async function runFridayCardsJob({ podcastDir = DEFAULT_ROOT, workspaceRoot = null, episodeArg = 'auto',
  now = null, check = false, worker = null, clock = null } = {}) {
  clock ??= now ? () => now : () => new Date()
  now ??= clock()
  const root = path.resolve(podcastDir)
  const contract = loadEpisodeContract({ podcastDir: root, episodeArg })
  const ep = contract.episodeArg
  if (contract.slotType !== 'fri') return { schema_version:'friday-cards-job/v1', episode:ep, air_date:contract.registry.air_date,
    status:'NOT_APPLICABLE', formal:false, groups:[], observed_at:fridayIso(now), observed_label:fridayTimeLabel(now), next_retry_at:null }
  const window = fridayCardsWindow({ airDate: contract.registry.air_date, now })
  const base = { schema_version:'friday-cards-job/v1', episode:ep, air_date:contract.registry.air_date,
    observed_at:fridayIso(now), observed_label:fridayTimeLabel(now), deadline:window.deadline, deadline_label:window.deadline_label,
    formal:false, groups:[], next_retry_at:null, last_attempt_at:{} }
  if (['NOT_DUE','NOT_APPLICABLE'].includes(window.status)) return {...base,status:window.status}
  worker ??= await existingWorker()
  if (typeof worker.inspect !== 'function') throw Error('FRIDAY_SCOPE_INSPECT_REQUIRED')
  const inspect = async role => {
    try { return scopeView(role, await worker.inspect({podcastDir:root,workspaceRoot,episodeArg:ep,role,now,check:true})) }
    catch { return scopeView(role, {friday_scope_api:'friday-card-scope/v1',role,status:'INSPECTION_ERROR',missing:['既有 scope checker 失敗；保留原件，由 owner 查 source/exit/log'],step:'source-verification',owner:'card-owner'}) }
  }
  let groups = []
  for (const role of FRIDAY_CARD_ROLES) groups.push(await inspect(role))
  let prior = readState(root, ep)
  const result = {...base,groups,last_attempt_at:{...prior?.last_attempt_at}}
  const summarize = () => {
    const observedNow = clock()
    const currentWindow = fridayCardsWindow({airDate:contract.registry.air_date,now:observedNow})
    result.observed_at=fridayIso(observedNow)
    result.observed_label=fridayTimeLabel(observedNow)
    result.next_retry_at=null
    delete result.next_retry_label
    result.formal = result.groups.length === 3 && result.groups.every(g=>g.formal&&g.verified)
    result.status = result.formal ? 'CARDS_VERIFIED' : currentWindow.canProduce ? 'WAITING_CARD_INPUT' : 'DEADLINE_MISSED'
    // Only the current verified research scope carries mainline semantics.
    // Never inherit it from persisted retry state or a companion's receipt.
    delete result.process_settlement
    const carousel = result.groups.find(g=>g.role==='friday_carousel'&&g.formal&&g.verified)
    if (carousel?.process_settlement) result.process_settlement = carousel.process_settlement
    if (!result.formal && currentWindow.canProduce) {
      const due = result.groups.filter(g=>!g.formal).map(g=>Date.parse(result.last_attempt_at[g.role] ?? result.observed_at) + FRIDAY_RETRY_MS)
      const retry = new Date(Math.min(new Date(window.deadline).getTime(), Math.max(observedNow.getTime(), Math.min(...due))))
      result.next_retry_at = fridayIso(retry)
      result.next_retry_label = fridayTimeLabel(retry)
    }
    return result
  }
  if (check || !window.canProduce || groups.every(g=>g.formal) || typeof worker.run !== 'function') return summarize()
  const release = claim(root, ep)
  if (!release) return {...summarize(),status:'WORKER_BUSY'}
  try {
    // Another process may have completed a tick between inspection and claim.
    prior = readState(root, ep)
    result.last_attempt_at = {...prior?.last_attempt_at}
    // The grouped companion continuation imports the completed research scope.
    for (const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review']) {
      const dispatchNow = clock()
      if (!fridayCardsWindow({airDate:contract.registry.air_date,now:dispatchNow}).canProduce) break
      const current = await inspect(role)
      result.groups = result.groups.map(g=>g.role===role?current:g)
      if (current.formal || ['HOOK_REQUIRED','INSPECTION_ERROR','WORKER_BUSY','PROCESS_WAITING','RUNNING'].includes(current.status)) continue
      const last = Date.parse(result.last_attempt_at[role])
      if (Number.isFinite(last) && dispatchNow.getTime()-last < FRIDAY_RETRY_MS) continue
      result.last_attempt_at[role] = fridayIso(dispatchNow)
      persist(root, ep, {...summarize(),active_role:role})
      let produced
      try {
        produced = scopeView(role, await worker.run({podcastDir:root,workspaceRoot,episodeArg:ep,role,now:dispatchNow,clock,
          reviewPolicy:FRIDAY_REVIEW_POLICY,reviewInstructions:fridayCardReviewInstructions(role)}))
      } catch { produced = scopeView(role,{friday_scope_api:'friday-card-scope/v1',role,status:'WORKER_ERROR',missing:['scope producer 失敗；保留來源及模型原 log/exit，由該組 owner 處理'],step:'card-worker',owner:'card-owner'}) }
      // Production success alone does not authorize completion: inspect exact
      // current files, canonical state and attestation again after the worker.
      if (produced.formal) produced = await inspect(role)
      result.groups = result.groups.map(g=>g.role===role?produced:g)
      persist(root, ep, summarize())
    }
    // A later producer can change shared metadata. Re-read every scope after
    // all dispatches so an earlier success cannot survive as a stale summary.
    const finalGroups = []
    for (const role of FRIDAY_CARD_ROLES) {
      const fresh = await inspect(role), previous = result.groups.find(group=>group.role===role)
      // Preserve the producer's concrete failure when both views are blocked.
      finalGroups.push(previous.formal || fresh.formal ? fresh : previous)
    }
    result.groups = finalGroups
    const final = summarize()
    persist(root, ep, final)
    return final
  } finally { release() }
}
const direct = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (direct) {
  try {
    const args=process.argv.slice(2),options={}
    for(let i=0;i<args.length;i++) {
      if(args[i]==='--check'&&!options.check) options.check=true
      else if(args[i]==='--episode'&&!options.episodeArg&&/^ep[1-9]\d*$/u.test(args[i+1]??'')) options.episodeArg=args[++i]
      else throw Error('用法：run-friday-cards-job.mjs [--check] [--episode epN]')
    }
    const result=await runFridayCardsJob(options)
    console.log(JSON.stringify(result))
    if(!options.check&&!['CARDS_VERIFIED','NOT_DUE','NOT_APPLICABLE'].includes(result.status)) process.exitCode=4
  } catch(error) { console.error(error.message);process.exitCode=2 }
}
