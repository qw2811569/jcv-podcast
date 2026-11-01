#!/usr/bin/env node
// Mechanical-only successor to the timer's debt/freeze patrol. No model,
// freeze, publication, or settlement writes. Caller owns production lock.
import fs from 'node:fs'
import path from 'node:path'
import { loadEpisodeContract } from './lib/episode-contract.mjs'
import { inspectCardSets, runCardJob } from './run-podcast-card-job.mjs'
import { verifyOwnerRuledCard } from './lib/owner-ruled-card.mjs'
import { APP_ROUTE, readFridayReleaseRoute, appRawReceipts, regularBytes } from './lib/friday-release-route.mjs'
import { classifyLaneResult, notifyLaneResult } from './lib/production-notify.mjs'

export async function inspectAppCardLedger({ podcastDir, episode, now = new Date() }) {
  const contract = loadEpisodeContract({ podcastDir, episodeArg: episode })
  const file = path.join(podcastDir, episode, 'published-calls.json')
  const snapshot = fs.existsSync(file) ? JSON.parse(regularBytes(podcastDir, `${episode}/published-calls.json`)) : null
  const route = contract.slotType === 'fri' ? readFridayReleaseRoute({ podcastDir, episode, required: false }) : null
  if (snapshot?.source !== 'owner-ruled-card' && route?.route !== APP_ROUTE) {
    // Preserve exact legacy verification and its historical debt; --check has
    // no production/model branch. The old manufacturing entry is never used.
    return runCardJob({ podcastDir, episodeArg: episode, now, check: true })
  }
  const sets = inspectCardSets(podcastDir, contract)
  const result = { episode, air_date: contract.registry.air_date, slot_type: contract.slotType,
    expected_roles: sets.map(s => s.role), sets, model_calls: 0, status: 'REVIEW_REQUIRED',
    scope: 'inventory_and_ledger_only; not card QA, delivery or publication acceptance' }
  if (route?.route === APP_ROUTE) {
    try { result.raw_receipts = appRawReceipts({ podcastDir, episode }) }
    catch (error) { result.error = error.message; result.status = 'RELEASE_BLOCKED' }
  }
  if (snapshot?.source === 'owner-ruled-card') {
    // Reuse the original normal verifier, including history, source SHA,
    // recorded/contract branching, canonical contracts and prior result pins.
    verifyOwnerRuledCard(podcastDir, [episode, '--source', 'owner-ruled-card'])
    result.ledger = { status: 'VERIFIED', source: snapshot.source, verdict_source: snapshot.verdict_source,
      settled: fs.existsSync(path.join(podcastDir, episode, 'owner-ruled-result.json')) }
    result.next_action = '入帳原件已驗；各系列 HTML／PNG、雙審與實際交付仍依原 owner 驗收。'
  } else {
    result.ledger = { status: 'MISSING' }
    result.error = 'Claude app 原卡尚未沿 R075 入帳；不得補造 legacy issuance／freeze。'
  }
  return result
}
export async function auditAppCardLedgers({ podcastDir, now = new Date(), notify = notifyLaneResult,
  inspect = inspectAppCardLedger } = {}) {
  const registry = JSON.parse(regularBytes(podcastDir, 'episode-registry.json'))
  const active = Number(String(registry.active_episode).slice(2))
  if (!Number.isSafeInteger(active) || !registry.episodes?.[registry.active_episode]) throw Error('CARD_AUDIT_REGISTRY_INVALID')
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const results = []
  for (const episode of Object.keys(registry.episodes).filter(ep => /^ep[1-9]\d*$/u.test(ep)
    && Number(ep.slice(2)) >= 55 && Number(ep.slice(2)) <= active
    && registry.episodes[ep].status !== 'cancelled' && registry.episodes[ep].air_date <= today)
    .sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)))) {
    let result
    try { result = await inspect({ podcastDir, episode, now }) }
    catch (error) { result = { episode, status: 'RELEASE_BLOCKED', error: error.message } }
    results.push(result)
    if (classifyLaneResult('cards', result)) await notify({ podcastDir, lane: 'cards', result, episodeHint: episode })
  }
  return { status: 'AUDITED', model_calls: 0, results }
}
