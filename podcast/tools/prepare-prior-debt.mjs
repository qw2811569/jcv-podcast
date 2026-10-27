#!/usr/bin/env node

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { resolvePriorFriday } from './lib/previous-friday.mjs'

export const PRIOR_DEBT_SCHEMA = 'prior-debt/v1'
const ROOT = path.resolve(import.meta.dirname, '..')
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const fail = message => { throw Error(`PRIOR_DEBT_BLOCKED ${message}`) }

function regular(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.split(/[\\/]/u).includes('..')) fail(`unsafe path ${relative}`)
  let current = path.resolve(root)
  for (const part of relative.split('/')) {
    current = path.join(current, part)
    let stat
    try { stat = fs.lstatSync(current) } catch (error) { fail(`missing ${relative}: ${error.message}`) }
    if (stat.isSymbolicLink()) fail(`symlink ${relative}`)
  }
  if (!fs.statSync(current).isFile()) fail(`not regular file ${relative}`)
  const rel = path.relative(fs.realpathSync(root), fs.realpathSync(current))
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) fail(`outside root ${relative}`)
  return current
}

function bytesAt(root, relative, expected = null) {
  const bytes = fs.readFileSync(regular(root, relative))
  const receipt = { path: relative, bytes: bytes.length, sha256: sha(bytes) }
  if (expected && (expected.exists !== true || expected.bytes !== receipt.bytes || expected.sha256 !== receipt.sha256)) fail(`manifest/source drift ${relative}`)
  return { bytes, receipt }
}

function jsonAt(root, relative, expected = null) {
  const got = bytesAt(root, relative, expected)
  try { return { value: JSON.parse(got.bytes), receipt: got.receipt } } catch (error) { fail(`invalid JSON ${relative}: ${error.message}`) }
}

function registryContract(root, episode) {
  const registry = jsonAt(root, 'episode-registry.json').value
  const entry = registry.episodes?.[episode]
  if (!entry || entry.slot_type !== 'fri' || !/^\d{4}-\d{2}-\d{2}$/u.test(entry.air_date ?? '')) fail(`target must be registry Friday ${episode}`)
  const resolution = resolvePriorFriday(registry.episodes, { episode: entry.episode, airDate: entry.air_date })
  if (resolution.ambiguous) fail(`ambiguous parent Friday ${JSON.stringify(resolution.ambiguous)}`)
  if (!resolution.prior?.episodeArg) fail(`missing parent Friday for ${episode}`)
  return { entry, parent: resolution.prior.episodeArg }
}

function canonicalSources(root, parent) {
  const names = ['published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']
  if (!names.every(name => fs.existsSync(path.join(root, parent, name)))) return null
  return { level: 'canonical_parent_bytes', manifest: null, sources: names.map(name => ({ relative: `${parent}/${name}` })) }
}

function packetSources(root, episode, airDate, parent) {
  const manifestRelative = `review/${episode}-recording-${airDate}/packet/source-manifest.json`
  if (!fs.existsSync(path.join(root, manifestRelative))) return null
  const manifestRead = jsonAt(root, manifestRelative)
  const manifest = manifestRead.value
  if (manifest.episode !== episode || manifest.air_date !== airDate || !Array.isArray(manifest.files)) fail('packet manifest target identity mismatch')
  const names = ['published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']
  const rows = names.map(name => {
    const originPath = `${parent}/${name}`
    const matches = manifest.files.filter(row => row?.origin && row.path === originPath)
    if (matches.length !== 1) fail(`packet manifest must declare exactly one ${originPath}`)
    const row = matches[0]
    const expectedPacket = `review/${episode}-recording-${airDate}/packet/sources/${row.origin}/${row.path}`
    if (![expectedPacket, `podcast/${expectedPacket}`].includes(row.packet_path) || row.origin.includes('/') || row.origin.includes('..')) fail(`packet path mismatch ${originPath}`)
    return { relative: expectedPacket, expected: row }
  })
  return { level: 'contextual_historical_source_review', manifest: { ...manifestRead.receipt, role: 'prior_source_manifest' }, sources: rows }
}

function validateIdentity(parent, published, frozen, contracts) {
  const upper = parent.toUpperCase()
  if (published.episode !== upper || frozen.episode !== upper || contracts.episode !== upper) fail('parent source episode mismatch')
  if (!Array.isArray(published.calls) || !Array.isArray(frozen.calls) || !Array.isArray(contracts.contracts)) fail('parent call arrays missing')
  const ids = rows => rows.map(row => row?.call_id)
  for (const [label, rows] of [['published', published.calls], ['frozen', frozen.calls], ['contracts', contracts.contracts]]) {
    const values = ids(rows)
    if (values.some(id => typeof id !== 'string' || !id)) fail(`${label} has invalid call_id`)
    if (new Set(values).size !== values.length) fail(`${label} has duplicate call_id`)
  }
  const expected = ids(frozen.calls)
  for (const [label, actual] of [['published', ids(published.calls)], ['contracts', ids(contracts.contracts)]]) {
    if (actual.length !== expected.length || expected.some(id => !actual.includes(id))) fail(`${label} call population differs from frozen calls`)
  }
}

function readSelected(root, episode, selected, { allowPopulationDifference = false } = {}) {
  const { parent } = registryContract(root, episode)
  const read = selected.sources.map(source => jsonAt(root, source.relative, source.expected))
  const [published, frozen, contracts] = read.map(item => item.value)
  if (allowPopulationDifference) {
    const upper = parent.toUpperCase()
    if (published.episode !== upper || frozen.episode !== upper || contracts.episode !== upper) fail('parent source episode mismatch')
    if (!Array.isArray(published.calls) || !Array.isArray(frozen.calls) || !Array.isArray(contracts.contracts)) fail('parent call arrays missing')
    for (const [label, rows] of [['published', published.calls], ['frozen', frozen.calls], ['contracts', contracts.contracts]]) {
      const ids = rows.map(row => row?.call_id)
      if (ids.some(id => typeof id !== 'string' || !id)) fail(`${label} has invalid call_id`)
      if (new Set(ids).size !== ids.length) fail(`${label} has duplicate call_id`)
    }
  } else {
    validateIdentity(parent, published, frozen, contracts)
  }
  return { parent, read, published, frozen, contracts }
}

const populations = ({ published, frozen, contracts }) => ({
  published: published.calls.map(row => row.call_id).sort(),
  frozen: frozen.calls.map(row => row.call_id).sort(),
  contracts: contracts.contracts.map(row => row.call_id).sort(),
})

function projectSelected(root, episode, selected) {
  const { entry, parent } = registryContract(root, episode)
  const { read, published, frozen, contracts } = readSelected(root, episode, selected)
  const publishedById = new Map(published.calls.map(row => [row.call_id, row]))
  const contractById = new Map(contracts.contracts.map(row => [row.call_id, row]))
  const calls = frozen.calls.map(row => {
    const pub = publishedById.get(row.call_id), contract = contractById.get(row.call_id)
    return {
      call_id: row.call_id, code: row.code, name: pub.name ?? row.group, original_name: row.group,
      direction: row.direction, original_claim: contract.stance, contract_profile: row.contract_profile,
      window: row.window, source_status: row.source_status ?? pub.source_status ?? null,
      publication_evidence: { published_at: published.published_at ?? null, published_urls: published.published_urls ?? [], published_versions: published.published_versions ?? [], card_source: published.card_source ?? null },
      unresolved: ['actual', 'exact_public_proof', 'formal_settlement', ...(contracts.benchmark ? [] : ['benchmark'])],
    }
  })
  const issuanceRef = frozen.q1_research_issuance?.issuance_ref ?? frozen.hybrid_selection_authority?.q1?.issuance_ref ?? null
  let cash = null
  const sourceReceipts = read.map((item, index) => ({ ...item.receipt, role: `prior_${['published_calls', 'frozen_calls', 'forecast_contracts'][index]}` }))
  if (issuanceRef) {
    let issuanceRelative = issuanceRef.path
    let expected = null
    if (selected.manifest) {
      const manifest = jsonAt(root, selected.manifest.path).value
      const row = manifest.files.find(item => item.path === issuanceRef.path)
      if (!row) fail(`packet manifest missing CASH issuance ${issuanceRef.path}`)
      issuanceRelative = `review/${episode}-recording-${entry.air_date}/packet/sources/${row.origin}/${row.path}`
      if (![issuanceRelative, `podcast/${issuanceRelative}`].includes(row.packet_path)) fail('CASH packet path mismatch')
      expected = row
    }
    const issuance = jsonAt(root, issuanceRelative, expected)
    if (issuance.receipt.sha256 !== issuanceRef.sha256) fail('CASH issuance SHA mismatch')
    sourceReceipts.push({ ...issuance.receipt, role: 'prior_research_issuance' })
    cash = { state: issuance.value.state ?? issuance.value.selection_state ?? frozen.q1_research_issuance?.research_mainline_status ?? 'CASH', source_path: issuanceRelative, source_sha256: issuance.receipt.sha256 }
  }
  if (selected.manifest) sourceReceipts.unshift(selected.manifest)
  const projected = {
    schema_version: PRIOR_DEBT_SCHEMA, episode, air_date: entry.air_date, parent_friday: parent,
    evidence_kind: 'contextual_historical_source_review', source_level: selected.level,
    source_receipts: sourceReceipts, calls, cash,
    gaps: ['optional actual transcript/proof is not bound', 'exact public proof is unresolved', 'formal settlement and any hit rate are not asserted'],
    assertions: { actual: null, ready: false, hit_rate: null, formal_population_changed: false },
  }
  if (selected.comparison) {
    const compared = readSelected(root, episode, selected.comparison, { allowPopulationDifference: true })
    const historicalPopulation = populations({ published, frozen, contracts })
    const canonicalPopulation = populations(compared)
    const canonicalInternallyConsistent = JSON.stringify(canonicalPopulation.published) === JSON.stringify(canonicalPopulation.frozen) && JSON.stringify(canonicalPopulation.frozen) === JSON.stringify(canonicalPopulation.contracts)
    const reason = canonicalInternallyConsistent
      ? `canonical formal population differs from reviewed historical packet (${canonicalPopulation.frozen.length} vs ${historicalPopulation.frozen.length}); formal population was not changed`
      : 'canonical disclosure/population differs from reviewed historical packet; formal population was not changed'
    projected.source_receipts.push(...compared.read.map((item, index) => ({ ...item.receipt, role: `comparison_canonical_${['published_calls', 'frozen_calls', 'forecast_contracts'][index]}` })))
    projected.version_comparison = {
      historical: { source_level: selected.level, populations: historicalPopulation },
      canonical: { source_level: selected.comparison.level, populations: canonicalPopulation },
      reason,
    }
    projected.gaps.push(reason)
  }
  return projected
}

function projection(root, episode) {
  const { entry, parent } = registryContract(root, episode)
  const canonical = canonicalSources(root, parent)
  const packet = packetSources(root, episode, entry.air_date, parent)
  if (!canonical && !packet) fail(`no canonical or declared packet sources for ${parent}`)
  // A reviewed packet is a historical obligation, not a substitute formal
  // population.  Prefer canonical only when it carries the same population;
  // an empty/disclosure-only later version must not erase packet call IDs.
  if (packet) {
    const historical = projectSelected(root, episode, packet)
    if (!canonical) return historical
    const current = readSelected(root, episode, canonical, { allowPopulationDifference: true })
    const currentPopulation = populations(current)
    const historicalIds = historical.calls.map(row => row.call_id).sort()
    const canonicalConsistent = Object.values(currentPopulation).every(ids => JSON.stringify(ids) === JSON.stringify(currentPopulation.frozen))
    if (canonicalConsistent && JSON.stringify(currentPopulation.frozen) === JSON.stringify(historicalIds)) return projectSelected(root, episode, canonical)
    return projectSelected(root, episode, { ...packet, comparison: canonical })
  }
  return projectSelected(root, episode, canonical)
}

export function renderPriorDebt(value) {
  const summary = value.calls.map(call => `- ${call.call_id}｜${call.code} ${call.name}｜${call.direction}｜${call.window.start}～${call.window.end}｜待驗：${call.unresolved.join('、')}`).join('\n')
  return `# 前集欠帳（機械投影）\n\n證據層級：\`${value.evidence_kind}\`。這不是 actual、公開卡面、正式結算、命中率或 READY 宣告。\n\n${summary}\n\n- CASH：${value.cash ? `${value.cash.state}（與股票 calls 分帳）` : '原 research issuance 未提供 CASH 記錄'}\n- gaps：${value.gaps.join('；')}\n\n\`\`\`prior-debt/v1\n${JSON.stringify(value, null, 2)}\n\`\`\`\n`
}

export function readBoundPriorDebt(root, input) {
  const bytes = fs.readFileSync(regular(root, input.path))
  if (input.bytes !== bytes.length || input.sha256 !== sha(bytes)) fail(`generated document drift ${input.path}`)
  const text = bytes.toString('utf8'), match = /```prior-debt\/v1\n([\s\S]*?)\n```/u.exec(text)
  if (!match) fail('generated document has no named prior-debt/v1 fence')
  let value
  try { value = JSON.parse(match[1]) } catch (error) { fail(`generated document JSON invalid: ${error.message}`) }
  if (value.schema_version !== PRIOR_DEBT_SCHEMA || value.episode !== input.episode || value.air_date !== input.air_date || value.evidence_kind !== 'contextual_historical_source_review') fail('generated document identity mismatch')
  if (!Array.isArray(value.calls) || !value.calls.length || new Set(value.calls.map(call => call.call_id)).size !== value.calls.length) fail('generated call population invalid')
  const receipts = value.source_receipts
  if (!Array.isArray(receipts)) fail('generated source receipts missing')
  const roles = ['prior_published_calls', 'prior_frozen_calls', 'prior_forecast_contracts']
  if (roles.some(role => receipts.filter(row => row.role === role).length !== 1)) fail('generated source receipt roles incomplete')
  for (const receipt of receipts) bytesAt(root, receipt.path, { ...receipt, exists: true })
  const { parent } = registryContract(root, input.episode)
  if (value.parent_friday !== parent) fail('generated parent Friday identity mismatch')
  const byRole = role => receipts.find(row => row.role === role)
  const manifest = receipts.find(row => row.role === 'prior_source_manifest') ?? null
  const selected = {
    level: value.source_level,
    manifest,
    sources: roles.map(role => ({ relative: byRole(role).path, expected: { ...byRole(role), exists: true } })),
  }
  if (value.version_comparison) {
    const comparisonRoles = ['comparison_canonical_published_calls', 'comparison_canonical_frozen_calls', 'comparison_canonical_forecast_contracts']
    if (comparisonRoles.some(role => receipts.filter(row => row.role === role).length !== 1)) fail('generated comparison source receipt roles incomplete')
    selected.comparison = {
      level: value.version_comparison.canonical?.source_level,
      sources: comparisonRoles.map(role => ({ relative: byRole(role).path, expected: { ...byRole(role), exists: true } })),
    }
  }
  const expected = projectSelected(root, input.episode, selected)
  if (JSON.stringify(value) !== JSON.stringify(expected)) fail('generated projection semantic drift')
  return value
}

export function preparePriorDebt({ podcastDir = ROOT, episodeArg = 'auto', phase = 'research', write = false } = {}) {
  const root = path.resolve(podcastDir)
  const registry = jsonAt(root, 'episode-registry.json').value
  const episode = episodeArg === 'auto' ? registry.active_episode : episodeArg
  if (!['research', 'writing'].includes(phase)) fail('phase must be research or writing')
  const { entry } = registryContract(root, episode)
  const relative = `review/${episode}-recording-${entry.air_date}/prior-debt.generated.md`
  const target = path.join(root, relative)
  if (fs.existsSync(target)) {
    const current = fs.readFileSync(regular(root, relative), 'utf8')
    const input = { path: relative, bytes: Buffer.byteLength(current), sha256: sha(current), episode, air_date: entry.air_date }
    const bound = readBoundPriorDebt(root, input)
    // Writing consumes the research-bound version.  It must never reselect
    // ambient canonical/actual files which arrived after the research brief.
    if (phase === 'writing') return { status: 'UNCHANGED', episode, path: relative, bytes: input.bytes, sha256: input.sha256, value: bound }
    const expected = projection(root, episode)
    const rendered = renderPriorDebt(expected)
    if (current !== rendered) fail(`existing generated content/source differs ${relative}`)
    return { status: 'UNCHANGED', episode, path: relative, bytes: input.bytes, sha256: input.sha256, value: expected }
  }
  if (phase === 'writing') fail(`writing cannot create missing research projection ${relative}`)
  const expected = projection(root, episode)
  const rendered = renderPriorDebt(expected)
  if (!write) return { status: 'WOULD_WRITE', episode, path: relative, value: expected }
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const manual = path.join(path.dirname(target), 'prior-debt.md')
  const manualBefore = fs.existsSync(manual) ? sha(fs.readFileSync(manual)) : null
  fs.writeFileSync(target, rendered)
  if ((fs.existsSync(manual) ? sha(fs.readFileSync(manual)) : null) !== manualBefore) fail('manual prior-debt.md changed')
  return { status: 'WRITTEN', episode, path: relative, bytes: Buffer.byteLength(rendered), sha256: sha(rendered), value: expected }
}

function cli(argv) {
  const options = { episodeArg: 'auto', phase: 'research', podcastDir: ROOT, write: false }
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token === '--write') options.write = true
    else if (['--episode', '--phase', '--podcast-dir'].includes(token)) options[token === '--episode' ? 'episodeArg' : token === '--podcast-dir' ? 'podcastDir' : 'phase'] = argv[++i]
    else fail(`unknown argument ${token}`)
  }
  const result = preparePriorDebt(options)
  console.log(`PRIOR_DEBT_${result.status} ${result.episode} ${result.path} calls=${result.value.calls.length}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { cli(process.argv.slice(2)) } catch (error) { console.error(error.message); process.exitCode = 1 }
}
