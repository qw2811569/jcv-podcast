#!/usr/bin/env node
// Mechanical-only successor to the timer's debt/freeze patrol. No model,
// freeze, publication, or settlement writes. Only notices acquire a writer lock.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { loadEpisodeContract } from './lib/episode-contract.mjs'
import { inspectCardSets } from './run-podcast-card-job.mjs'
import { verifyOwnerRuledCard } from './lib/owner-ruled-card.mjs'
import { verifyFridayPublishedLedger } from './lib/friday-published-ledger.mjs'
import { APP_ROUTE, readFridayReleaseRoute, appRawReceipts, regularBytes, sha } from './lib/friday-release-route.mjs'
import { classifyLaneResult, notifyLaneResult } from './lib/production-notify.mjs'

// Follow the verifier's P3 imports, including re-exports and literal dynamic
// imports. Its three subprocess gates are explicit roots, not ESM imports.
export function verifierSourceFingerprint(toolsDir = import.meta.dirname) {
  const pending = ['lib/owner-ruled-card.mjs', 'lib/friday-published-ledger.mjs', 'compute-verdicts.mjs',
    'check-forecast-contracts.mjs', 'check-scoring-population.mjs']
  const pins = new Map()
  while (pending.length) {
    const name = pending.pop()
    if (pins.has(name)) continue
    const bytes = regularBytes(toolsDir, name)
    pins.set(name, sha(bytes))
    if (pins.size > 256) throw Error('CARD_AUDIT_VERIFIER_CAPACITY')
    for (const match of bytes.toString('utf8').matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["']([^"']+)["']/gu)) {
      if (match[1].startsWith('.')) pending.push(path.posix.normalize(path.posix.join(path.posix.dirname(name), match[1])))
    }
  }
  return sha(JSON.stringify([...pins].sort(([a], [b]) => a.localeCompare(b))))
}

function settledFingerprint(root, episode, snapshot, sourceFingerprint) {
  const names = new Set([`${episode}/published-calls.json`, `${episode}/owner-ruled-result.json`,
    'tools/biaotai-history.json', 'episode-registry.json'])
  for (const name of ['forecast-contracts.json', 'frozen-calls.json']) {
    if (fs.existsSync(path.join(root, episode, name))) names.add(`${episode}/${name}`)
  }
  const reveal = String(snapshot.reveal_episode).toLowerCase()
  for (const name of ['definition-lock.json', 'reveal-adjudication.json', 'reveal-scan-contract.json',
    'reveal-daily.json', 'verdicts.computed.json', 'scoring-population.json']) {
    if (fs.existsSync(path.join(root, reveal, name))) names.add(`${reveal}/${name}`)
  }
  const visit = relative => {
    for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const name = `${relative}/${entry.name}`
      if (entry.isSymbolicLink()) throw Error('CARD_AUDIT_SOURCE_SYMLINK')
      if (entry.isDirectory()) visit(name)
      else names.add(name)
      if (names.size > 4096) throw Error('CARD_AUDIT_SOURCE_CAPACITY')
    }
  }
  visit(`${episode}/owner-ruled-card`)
  const pins = [...names].sort().map(name => [name, sha(regularBytes(root, name))])
  // The deployed source package is verified by the existing launcher. Cache is
  // only an audit optimization; it never grants card QA or release authority.
  pins.push(['audit', sha(fs.readFileSync(new URL(import.meta.url)))],
    ['verifier_import_closure', sourceFingerprint()],
    ['runtime', process.env.PODCAST_VM_MANIFEST_SHA256 ?? 'OFFLINE_FIXTURE_ONLY'])
  return sha(JSON.stringify(pins))
}

function saveSettledCache(root, episode, fingerprint) {
  const relative = `data/app-card-audit/${episode}.settled.json`
  let current = root
  for (const part of relative.split('/')) {
    current = path.join(current, part)
    try { if (fs.lstatSync(current).isSymbolicLink()) throw Error('CARD_AUDIT_CACHE_SYMLINK') }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  fs.mkdirSync(path.dirname(current), { recursive: true })
  const temporary = `${current}.${randomUUID()}.tmp`
  try {
    fs.writeFileSync(temporary, JSON.stringify({ schema: 'app-card-audit-cache/v1', episode, fingerprint }) + '\n', { flag: 'wx' })
    fs.renameSync(temporary, current)
  } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary) }
}

function fridayPublishedEntry(root, episode) {
  if (!fs.existsSync(path.join(root, 'tools/biaotai-history.json'))) return null
  const rows = JSON.parse(regularBytes(root, 'tools/biaotai-history.json')).friday_published_results ?? []
  return rows.find(row => row?.episode === episode.toUpperCase()) ?? null
}

function fridayPublishedFingerprint(root, episode, entry, sourceFingerprint) {
  const names = new Set(['tools/biaotai-history.json', 'episode-registry.json'])
  const reveal = String(entry.reveal_episode).toLowerCase()
  if (fs.existsSync(path.join(root, reveal, 'scoring-population.json'))) names.add(`${reveal}/scoring-population.json`)
  const dir = path.join(root, episode, 'friday-published')
  if (fs.existsSync(dir)) {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (item.isSymbolicLink()) throw Error('CARD_AUDIT_SOURCE_SYMLINK')
      if (item.isFile()) names.add(`${episode}/friday-published/${item.name}`)
    }
  }
  const resultPath = path.join(dir, 'result.json')
  if (fs.existsSync(resultPath)) {
    for (const h of JSON.parse(regularBytes(root, `${episode}/friday-published/result.json`)).raw_sha256 ?? []) {
      const rel = `data/raw/${h}.json`
      if (fs.existsSync(path.join(root, rel))) names.add(rel)
    }
  }
  const pins = [...names].sort().map(name => [name, sha(regularBytes(root, name))])
  pins.push(['audit', sha(fs.readFileSync(new URL(import.meta.url)))],
    ['verifier_import_closure', sourceFingerprint()],
    ['runtime', process.env.PODCAST_VM_MANIFEST_SHA256 ?? 'OFFLINE_FIXTURE_ONLY'])
  return sha(JSON.stringify(pins))
}

export async function inspectAppCardLedger({ podcastDir, episode, now = new Date(), verify = verifyOwnerRuledCard,
  verifyFridayPublished = verifyFridayPublishedLedger, allowMissingFriday = false,
  sourceFingerprint = verifierSourceFingerprint }) {
  const contract = loadEpisodeContract({ podcastDir, episodeArg: episode })
  const file = path.join(podcastDir, episode, 'published-calls.json')
  const snapshot = fs.existsSync(file) ? JSON.parse(regularBytes(podcastDir, `${episode}/published-calls.json`)) : null
  const route = contract.slotType === 'fri' ? readFridayReleaseRoute({ podcastDir, episode, required: false }) : null
  const fridayEntry = contract.slotType === 'fri' ? fridayPublishedEntry(podcastDir, episode) : null
  if (snapshot?.source !== 'owner-ruled-card' && route?.route !== APP_ROUTE && !fridayEntry && !allowMissingFriday) {
    return { episode, status: 'NOT_APPLICABLE', model_calls: 0 }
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
    const settled = fs.existsSync(path.join(podcastDir, episode, 'owner-ruled-result.json'))
    const fingerprint = settled ? settledFingerprint(podcastDir, episode, snapshot, sourceFingerprint) : null
    let cached = false
    if (fingerprint) {
      try {
        const cache = JSON.parse(regularBytes(podcastDir, `data/app-card-audit/${episode}.settled.json`))
        cached = cache.schema === 'app-card-audit-cache/v1' && cache.episode === episode && cache.fingerprint === fingerprint
      } catch {}
    }
    if (!cached) {
      verify(podcastDir, [episode, '--source', 'owner-ruled-card'])
      if (fingerprint) {
        if (settledFingerprint(podcastDir, episode, snapshot, sourceFingerprint) !== fingerprint)
          throw Error('CARD_AUDIT_SOURCE_CHANGED_DURING_VERIFY')
        saveSettledCache(podcastDir, episode, fingerprint)
      }
    }
    result.ledger = { status: 'VERIFIED', source: snapshot.source, verdict_source: snapshot.verdict_source,
      settled, verification: cached ? 'CACHED_SETTLED_UNCHANGED' : 'CHECKED_NOW' }
    result.next_action = '入帳原件已驗；各系列 HTML／PNG、雙審與實際交付仍依原 owner 驗收。'
  } else if (fridayEntry) {
    const fingerprint = fridayPublishedFingerprint(podcastDir, episode, fridayEntry, sourceFingerprint)
    let cached = false
    try {
      const cache = JSON.parse(regularBytes(podcastDir, `data/app-card-audit/${episode}.settled.json`))
      cached = cache.schema === 'app-card-audit-cache/v1' && cache.episode === episode && cache.fingerprint === fingerprint
    } catch {}
    if (!cached) {
      verifyFridayPublished({ podcastDir, episode })
      if (fridayPublishedFingerprint(podcastDir, episode, fridayEntry, sourceFingerprint) !== fingerprint)
        throw Error('CARD_AUDIT_SOURCE_CHANGED_DURING_VERIFY')
      saveSettledCache(podcastDir, episode, fingerprint)
    }
    result.ledger = { status: 'VERIFIED', source: 'friday-published', verdict_source: 'friday-published',
      settled: true, verification: cached ? 'CACHED_SETTLED_UNCHANGED' : 'CHECKED_NOW' }
    result.next_action = '已發布貼文與官方收盤重算一致；本巡查不代製作或發布。'
  } else {
    result.ledger = { status: 'MISSING' }
    if (route?.route === APP_ROUTE) {
      result.error = 'Claude app 原卡尚未沿 R075 入帳；不得補造 legacy issuance／freeze。'
      result.next_action = 'Claude app 交原卡與 roster 後，Code 沿 R075 入帳；本巡查不代製作、QA 或交付。'
    } else {
      result.error = '沒有路線檔，也還沒入帳；不得補造 legacy issuance／freeze。'
      result.next_action = '發文後由寫稿端回交 cards/published/friday-published.json 自動核對入帳；本巡查不代製作、QA 或交付。'
    }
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
  const allDue = Object.keys(registry.episodes).filter(ep => /^ep[1-9]\d*$/u.test(ep)
    && Number(ep.slice(2)) >= 55 && Number(ep.slice(2)) <= active
    && registry.episodes[ep].status !== 'cancelled' && registry.episodes[ep].air_date <= today)
    .sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)))
  const originalWindow = new Set(allDue.filter(ep => Number(ep.slice(2)) >= Math.max(55, active - 1)))
  const recentFridays = new Set(allDue.filter(ep => Number(ep.slice(2)) >= 70
    && registry.episodes[ep].slot_type === 'fri'
    && (registry.episodes[ep].status === 'published' || registry.episodes[ep].air_date !== today)).slice(-2))
  for (const episode of [...new Set([...originalWindow, ...recentFridays])].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)))) {
    let result
    let wasOriginal = originalWindow.has(episode)
    try {
      const publishedPath = `${episode}/published-calls.json`
      const published = fs.existsSync(path.join(podcastDir, publishedPath))
        ? JSON.parse(regularBytes(podcastDir, publishedPath)) : null
      const route = registry.episodes[episode].slot_type === 'fri'
        ? readFridayReleaseRoute({ podcastDir, episode, registry, required: false }) : null
      wasOriginal = originalWindow.has(episode) && (published?.source === 'owner-ruled-card' || route?.route === APP_ROUTE)
      const fridayEntry = registry.episodes[episode].slot_type === 'fri' ? fridayPublishedEntry(podcastDir, episode) : null
      const isLegacy = (published?.source && published.source !== 'owner-ruled-card') || route?.route === 'legacy-mainline'
      if (!wasOriginal && (!recentFridays.has(episode) || isLegacy) && !fridayEntry) continue
      result = await inspect(wasOriginal ? { podcastDir, episode, now } : { podcastDir, episode, now, allowMissingFriday: true })
    }
    catch (error) { result = { episode, status: 'RELEASE_BLOCKED', error: error.message } }
    results.push(result)
    if (wasOriginal && classifyLaneResult('cards', result)) await notify({ podcastDir, lane: 'cards', result, episodeHint: episode })
  }
  return { status: 'AUDITED', model_calls: 0, results }
}
