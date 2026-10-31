#!/usr/bin/env node
// Convert the signed EP68 review candidate into isolated producer inputs.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { exportScorecardSource } from './export-scorecard-source.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const insist = (condition, message) => { if (!condition) throw Error(message) }
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const windowOf = value => ({ start: value?.start, end: value?.end })

export function exportEp68ReviewScorecard({ repoRoot, reviewDir, zipPath, out }) {
  const repo = fs.realpathSync(repoRoot)
  const review = fs.realpathSync(reviewDir)
  insist(review.startsWith(path.join(repo, 'podcast/review') + path.sep), 'REVIEW_PATH_INVALID')
  const read = relative => {
    const file = path.resolve(review, relative)
    insist(file.startsWith(review + path.sep) && fs.existsSync(file) && fs.lstatSync(file).isFile()
      && !fs.lstatSync(file).isSymbolicLink() && fs.realpathSync(file).startsWith(review + path.sep), `REVIEW_SOURCE_INVALID: ${relative}`)
    const raw = fs.readFileSync(file)
    return { raw, value: JSON.parse(raw), sha256: sha(raw) }
  }
  const published = read('calls/published-calls.json')
  const frozen = read('calls/frozen-calls.json')
  const scan = read('calls/scan-roster.json')
  const editorial = read('calls/editorial-order.json')
  const card = read('下週族群風向/card-data.json')
  const window = windowOf(published.value.window)
  insist([published, frozen, scan, editorial, card].every(item => item.value.episode === 'EP68'), 'REVIEW_EPISODE_MISMATCH')
  insist(published.value.publication_state === 'UNPUBLISHED_REVIEW_CANDIDATE'
    && published.value.published_at === null && published.value.issued_at === null
    && same(published.value.published_urls, []) && same(published.value.published_versions ?? [], []), 'UNPUBLISHED_REVIEW_CANDIDATE_REQUIRED')
  insist(published.value.forecast_role_policy === 'quadrants-v2' && window.start === '2026-11-02'
    && window.end === '2026-11-06' && same(window, windowOf(frozen.value.window))
    && same(window, windowOf(editorial.value.window)), 'REVIEW_WINDOW_MISMATCH')
  insist(scan.value.source_scan_sha256 === card.value.scan_sha256
    && frozen.value.roster_source?.path === 'calls/scan-roster.json'
    && frozen.value.roster_source?.sha256 === scan.sha256
    && frozen.value.roster_source?.source_scan_sha256 === scan.value.source_scan_sha256, 'REVIEW_SCAN_SHA_MISMATCH')
  insist(card.value.official_date_gate === 'PASS' || card.value.official_date_gate === undefined, 'REVIEW_OFFICIAL_DATE_BLOCKED')
  insist(scan.value.selected_prefix_preflight_gate === card.value.selected_prefix_preflight_gate
    || card.value.selected_prefix_preflight_gate === undefined, 'REVIEW_PREFLIGHT_MISMATCH')
  insist(Array.isArray(editorial.value.calls) && editorial.value.calls.length > 0
    && same(editorial.value.calls.map(row => row.group), card.value.editorial_order), 'REVIEW_EDITORIAL_ORDER_MISMATCH')
  const scriptRel = editorial.value.source?.split(' §')[0]
  insist(typeof scriptRel === 'string' && scriptRel.startsWith('podcast/review/') && !scriptRel.split('/').includes('..'), 'REVIEW_SCRIPT_PATH_INVALID')
  const scriptPath = path.join(repo, scriptRel)
  insist(fs.existsSync(scriptPath) && fs.lstatSync(scriptPath).isFile() && !fs.lstatSync(scriptPath).isSymbolicLink()
    && fs.realpathSync(scriptPath).startsWith(path.join(repo, 'podcast/review') + path.sep)
    && sha(fs.readFileSync(scriptPath)) === editorial.value.source_sha256, 'REVIEW_SCRIPT_SHA_MISMATCH')
  const htmlRel = published.value.card_source
  insist(htmlRel === `review/${path.relative(path.join(repo, 'podcast/review'), review)}/下週族群風向/EP68-下週族群風向.html`, 'REVIEW_CARD_PATH_INVALID')
  const html = path.join(repo, 'podcast', htmlRel)
  insist(fs.existsSync(html) && fs.lstatSync(html).isFile() && !fs.lstatSync(html).isSymbolicLink()
    && sha(fs.readFileSync(html)) === published.value.card_html_sha256, 'REVIEW_CARD_SHA_MISMATCH')
  const zip = path.resolve(zipPath)
  insist(fs.existsSync(zip) && fs.lstatSync(zip).isFile() && !fs.lstatSync(zip).isSymbolicLink(), 'REVIEW_ZIP_INVALID')
  const zipEntry = (relative, expectedSha) => {
    insist(typeof relative === 'string' && relative.startsWith('下週族群風向/')
      && !relative.split('/').some(part => !part || part === '.' || part === '..'), 'REVIEW_ZIP_ENTRY_INVALID')
    const extracted = spawnSync('unzip', ['-p', zip, relative], { timeout: 30000, maxBuffer: 32 * 1024 * 1024 })
    insist(extracted.status === 0 && sha(extracted.stdout) === expectedSha, 'REVIEW_ZIP_CARD_MISMATCH')
  }
  zipEntry('下週族群風向/EP68-下週族群風向.html', published.value.card_html_sha256)
  insist(Array.isArray(card.value.files) && card.value.files.length > 0, 'REVIEW_CARD_ASSETS_MISSING')
  for (const asset of card.value.files) {
    insist(Number.isSafeInteger(asset.bytes) && asset.bytes > 0 && /^[a-f0-9]{64}$/u.test(asset.sha256), 'REVIEW_CARD_ASSET_INVALID')
    const assetPath = path.resolve(review, asset.path)
    insist(assetPath.startsWith(review + path.sep) && fs.existsSync(assetPath)
      && fs.lstatSync(assetPath).isFile() && !fs.lstatSync(assetPath).isSymbolicLink(), 'REVIEW_CARD_ASSET_INVALID')
    const raw = fs.readFileSync(assetPath)
    insist(raw.length === asset.bytes && sha(raw) === asset.sha256, 'REVIEW_CARD_ASSET_SHA_MISMATCH')
    zipEntry(asset.path, asset.sha256)
  }
  const calls = published.value.calls
  insist(Array.isArray(calls) && calls.length > 0 && calls.every(row => row.scored === true)
    && same(calls.map(row => row.call_id), frozen.value.calls?.map(row => row.call_id))
    && same(calls.map(row => row.code), card.value.roster?.map(row => row.stock_id)), 'REVIEW_ROSTER_MISMATCH')
  const evidence = []
  for (let index = 0; index < calls.length; index++) {
    const call = calls[index]
    const row = frozen.value.calls[index]
    const cardRow = card.value.roster[index]
    const scanRow = scan.value[row.source_array]?.find(item => item.stock_id === call.code)
    insist(scanRow && call.call_id === `EP68-${call.code}` && row.code === call.code
      && same(window, windowOf(row.window)) && call.source_status === row.source_status
      && call.source_status === cardRow.status && call.source_status === scanRow.status
      && call.quadrant === row.quadrant && call.quadrant === cardRow.quadrant
      && call.quadrant === scanRow.quadrant && cardRow.market === scanRow.market
      && ['上市', '上櫃'].includes(scanRow.market), `REVIEW_CALL_MISMATCH: ${call.call_id}`)
    evidence.push({ stock_id: call.code, market: scanRow.market })
  }
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'ep68-scorecard-input-'))
  const podcastDir = path.join(staging, 'podcast')
  const write = (relative, value) => {
    const file = path.join(podcastDir, relative)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Buffer.isBuffer(value) ? value : `${JSON.stringify(value, null, 2)}\n`)
  }
  try {
    const provenance = { review_candidate: true, review_source_sha256: {
      published_calls: published.sha256, frozen_calls: frozen.sha256, scan_roster: scan.sha256,
      editorial_order: editorial.sha256, card_data: card.sha256, broadcast_script: editorial.value.source_sha256 } }
    write('episode-registry.json', { episodes: { ep68: { air_date: '2026-10-30', slot_type: 'fri', status: 'in_production' } }, ...provenance })
    write('ep68/published-calls.json', { ...published.value,
      card_source: 'ep68/下週族群風向/EP68-下週族群風向.html', ...provenance })
    write('ep68/frozen-calls.json', { ...frozen.value, status: 'REVIEW_CANDIDATE', ...provenance })
    write('ep68/forecast-contracts.json', { schema_version: 'forecast-contracts-v2', episode: 'EP68',
      parent_population: 'published-calls.json', window,
      contracts: frozen.value.calls.map(row => ({ call_id: row.call_id, contract_profile: row.contract_profile, stance: row.direction })), ...provenance })
    write('ep68/biaotai-scan.json', { episode: 'EP68', evidence, ...provenance })
    write('ep68/下週族群風向/EP68-下週族群風向.html', fs.readFileSync(html))
    return exportScorecardSource({ podcastDir, episodeArg: 'ep68', zipPath, out })
  } finally {
    fs.rmSync(staging, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [repoRoot, reviewDir, zipPath, out] = process.argv.slice(2)
  if (!repoRoot || !reviewDir || !zipPath || !out) {
    console.error('Usage: node export-ep68-review-scorecard.mjs <repo-root> <review-ep68-dir> <card-zip> <new-output-dir>')
    process.exit(2)
  }
  try { console.log(JSON.stringify(exportEp68ReviewScorecard({ repoRoot, reviewDir, zipPath, out }))) }
  catch (error) { console.error(`BLOCKED_EP68_SCORECARD_CANDIDATE: ${error.message}`); process.exitCode = 2 }
}
