#!/usr/bin/env node
// Package the frozen Friday roster; never infer calls from pixels or later results.
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { confirmedDualMarketClosure } from './lib/market-closure.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const fail = message => { throw Error(message) }
function date(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(String(value))
    || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) fail('INVALID_DATE')
  return value
}
const labelled = value => `${date(value)}(${new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))})`
function safePath(relative, episode) {
  if (typeof relative !== 'string' || !relative.startsWith(`${episode}/`) || relative.includes('\\')
    || relative.split('/').some(part => !part || part === '.' || part === '..')) fail('UNSAFE_SOURCE_PATH')
  return relative
}
function validCardZip(file) {
  // Python 3 is already a P3 runtime dependency (the card renderer creates ZIPs
  // through zipfile too). Validate with its public API instead of an undeclared
  // OS unzip executable; missing Python, bad CRC or malformed output fail closed.
  const checked = spawnSync('python3', ['-c', `import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    # Open each ZipInfo, not its name: duplicate names must not hide an
    # earlier corrupt entry (ZipFile.testzip resolves duplicates by name).
    for member in archive.infolist():
        with archive.open(member) as body:
            while body.read(1024 * 1024): pass
    print(json.dumps(archive.namelist(), ensure_ascii=False))
`, file], { encoding: 'utf8', timeout: 30000, maxBuffer: 1024 * 1024 })
  if (checked.status !== 0) return false
  let names
  try { names = JSON.parse(checked.stdout) } catch { return false }
  if (!Array.isArray(names) || names.some(name => typeof name !== 'string')) return false
  return names.some(name => /\.png$/iu.test(name))
    && names.every(name => !name.startsWith('/') && !name.includes('\\')
      && !name.split('/').some(part => part === '.' || part === '..'))
}

export function exportScorecardSource({ podcastDir, episodeArg, zipPath, out, now = new Date() }) {
  if (!/^ep[1-9]\d*$/u.test(String(episodeArg))) fail('INVALID_EPISODE')
  const root = fs.realpathSync(podcastDir)
  const target = path.resolve(out)
  if (fs.existsSync(target)) fail('OUTPUT_EXISTS')
  const read = relative => {
    const file = path.join(root, relative)
    if (!fs.existsSync(file) || fs.lstatSync(file).isSymbolicLink() || !fs.lstatSync(file).isFile()) fail(`MISSING_CANONICAL: ${relative}`)
    if (!fs.realpathSync(file).startsWith(root + path.sep)) fail('SOURCE_ESCAPE')
    return fs.readFileSync(file)
  }
  const registryRaw = read('episode-registry.json')
  const registry = JSON.parse(registryRaw)
  const entry = registry.episodes?.[episodeArg]
  if (!entry || entry.slot_type !== 'fri' || !['in_production', 'published'].includes(entry.status)) fail('FRIDAY_REGISTRY_REQUIRED')
  const air = date(entry.air_date)
  if (new Date(`${air}T00:00:00Z`).getUTCDay() !== 5) fail('FRIDAY_DATE_REQUIRED')
  const ep = episodeArg.toUpperCase()
  const originals = ['published-calls.json', 'frozen-calls.json', 'forecast-contracts.json', 'biaotai-scan.json']
    .map(name => ({ path: `${episodeArg}/${name}`, raw: read(`${episodeArg}/${name}`) }))
  const [published, frozen, forecast, scan] = originals.map(row => JSON.parse(row.raw))
  if ([published, frozen, forecast, scan].some(value => value.episode !== ep)) fail('CANONICAL_EPISODE_MISMATCH')
  if (forecast.parent_population !== 'published-calls.json' || published.forecast_role_policy !== 'quadrants-v2') fail('FORECAST_POLICY_MISMATCH')
  const window = { start: date(published.window?.start), end: date(published.window?.end) }
  if (window.start <= air || window.start > window.end || forecast.window?.start !== window.start
    || forecast.window?.end !== window.end) fail('FORECAST_WINDOW_MISMATCH')
  if (!Array.isArray(published.calls) || !Array.isArray(frozen.calls) || !Array.isArray(forecast.contracts)
    || !Array.isArray(scan.evidence)) fail('CANONICAL_ROSTER_MISSING')
  const scored = published.calls.filter(call => call.scored === true)
  if (!scored.length || published.calls.some(call => typeof call.scored !== 'boolean')) fail('SCORED_ROSTER_MISSING')
  const ids = scored.map(call => call.call_id)
  if (new Set(ids).size !== ids.length || JSON.stringify(frozen.calls.map(call => call.call_id)) !== JSON.stringify(ids)
    || JSON.stringify(forecast.contracts.map(call => call.call_id)) !== JSON.stringify(ids)
    || frozen.calls.some(call => call.window?.start !== window.start || call.window?.end !== window.end)) fail('CANONICAL_ROSTER_MISMATCH')
  const markets = new Map()
  for (const row of scan.evidence) {
    if (markets.has(row.stock_id)) fail('DUPLICATE_MARKET_EVIDENCE')
    markets.set(row.stock_id, row.market)
  }
  scored.forEach((call, index) => {
    if (!/^[1-9]\d{3}$/u.test(call.code) || call.call_id !== `${ep}-${call.code}`
      || frozen.calls[index].code !== call.code || !['上市', '上櫃'].includes(markets.get(call.code))
      || typeof call.slot !== 'string' || !call.slot.trim()
      || typeof call.source_status !== 'string' || !call.source_status.trim()) fail(`CALL_SOURCE_INCOMPLETE: ${call.call_id}`)
  })
  const cardPath = safePath(published.card_source, episodeArg)
  const cardRaw = read(cardPath)
  if (sha(cardRaw) !== published.card_html_sha256) fail('CARD_HTML_SHA_MISMATCH')
  const zip = path.resolve(zipPath)
  if (!fs.existsSync(zip) || fs.lstatSync(zip).isSymbolicLink() || !fs.lstatSync(zip).isFile()) fail('CARD_ZIP_MISSING')
  const zipRaw = fs.readFileSync(zip)
  if (path.extname(zip).toLowerCase() !== '.zip' || zipRaw.length < 22
    || zipRaw.subarray(0, 2).toString() !== 'PK' || !validCardZip(zip)) fail('CARD_ZIP_INVALID')
  const baseline = confirmedDualMarketClosure(air)?.last_complete_session ?? air
  const sources = [
    { path: 'episode-registry.json', raw: registryRaw, install: false },
    ...originals.map(row => ({ ...row, install: true })),
    { path: cardPath, raw: cardRaw, install: true },
    { path: `${episodeArg}/card-package.zip`, raw: zipRaw, install: false },
  ]
  const files = sources.map(row => ({ source_path: row.path, package_path: `sources/${row.path}`,
    bytes: row.raw.length, sha256: sha(row.raw), install: row.install }))
  const manifest = {
    schema: 'podcast-scorecard-source/v1', episode: ep, air_date: air, air_date_label: labelled(air),
    forecast_window: window, forecast_window_labels: { start: labelled(window.start), end: labelled(window.end) },
    rest_day_baseline: baseline, rest_day_baseline_label: labelled(baseline),
    publication_state: published.published_at ? 'DECLARED_UNVERIFIED' : 'UNPROVEN',
    captured_at: now.toISOString(),
    source_zip: { filename: path.basename(zip), sha256: sha(zipRaw), bytes: zipRaw.length }, files,
  }
  const staging = `${target}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`
  try {
    for (const row of sources) {
      const destination = path.join(staging, 'sources', row.path)
      fs.mkdirSync(path.dirname(destination), { recursive: true })
      fs.writeFileSync(destination, row.raw, { flag: 'wx' })
    }
    fs.writeFileSync(path.join(staging, 'scorecard-source.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
    fs.renameSync(staging, target)
  } finally {
    if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true })
  }
  return { status: 'EXPORTED', episode: ep, manifest: path.join(target, 'scorecard-source.json'), calls: scored.length }
}

export function verifyScorecardSource({ packageDir, formalPodcastDir }) {
  const folder = fs.realpathSync(packageDir)
  const formal = fs.realpathSync(formalPodcastDir)
  const manifestPath = path.join(folder, 'scorecard-source.json')
  if (fs.lstatSync(manifestPath).isSymbolicLink()) fail('PACKAGE_MANIFEST_INVALID')
  const manifest = JSON.parse(fs.readFileSync(manifestPath))
  if (manifest.schema !== 'podcast-scorecard-source/v1' || !/^EP[1-9]\d*$/u.test(manifest.episode)
    || !Array.isArray(manifest.files) || Object.hasOwn(manifest, 'calls')) fail('PACKAGE_MANIFEST_INVALID')
  const ep = manifest.episode.toLowerCase()
  const expected = new Set(['episode-registry.json', `${ep}/published-calls.json`, `${ep}/frozen-calls.json`,
    `${ep}/forecast-contracts.json`, `${ep}/biaotai-scan.json`, `${ep}/card-package.zip`])
  const rows = new Map()
  const toInstall = []
  for (const row of manifest.files) {
    const relative = row.source_path
    if (typeof relative !== 'string' || (!relative.startsWith(`${ep}/`) && relative !== 'episode-registry.json')
      || relative.split('/').some(part => !part || part === '.' || part === '..')
      || row.package_path !== `sources/${relative}` || rows.has(relative)) fail('PACKAGE_MANIFEST_PATH_INVALID')
    const source = path.join(folder, row.package_path)
    if (!fs.existsSync(source) || fs.lstatSync(source).isSymbolicLink() || !fs.lstatSync(source).isFile()
      || !fs.realpathSync(source).startsWith(folder + path.sep)) fail('PACKAGE_SOURCE_INVALID')
    const raw = fs.readFileSync(source)
    if (raw.length !== row.bytes || sha(raw) !== row.sha256) fail('PACKAGE_SHA_DRIFT')
    rows.set(relative, { row, raw })
    if (row.install) {
      const destination = path.join(formal, relative)
      let parent = path.dirname(destination)
      while (parent !== formal) {
        if (fs.lstatSync(parent, { throwIfNoEntry: false })?.isSymbolicLink()) fail('FORMAL_SOURCE_ESCAPE')
        parent = path.dirname(parent)
      }
      if (fs.existsSync(destination)) {
        if (fs.lstatSync(destination).isSymbolicLink() || !fs.lstatSync(destination).isFile()
          || sha(fs.readFileSync(destination)) !== row.sha256) fail('FORMAL_SOURCE_CONFLICT')
      } else toInstall.push(relative)
    }
  }
  const published = JSON.parse(rows.get(`${ep}/published-calls.json`)?.raw ?? 'null')
  if (!published || published.episode !== manifest.episode || !rows.has(published.card_source)
    || manifest.air_date !== date(manifest.air_date) || published.window?.start !== manifest.forecast_window?.start
    || published.window?.end !== manifest.forecast_window?.end) fail('PACKAGE_ROSTER_MISMATCH')
  const registry = JSON.parse(rows.get('episode-registry.json')?.raw ?? 'null')
  const entry = registry?.episodes?.[ep]
  if (entry?.air_date !== manifest.air_date || entry?.slot_type !== 'fri'
    || !['in_production', 'published'].includes(entry?.status)) fail('PACKAGE_REGISTRY_MISMATCH')
  if (manifest.publication_state !== (published.published_at ? 'DECLARED_UNVERIFIED' : 'UNPROVEN'))
    fail('PACKAGE_PUBLICATION_MISMATCH')
  expected.add(published.card_source)
  if (rows.size !== expected.size || [...expected].some(relative => !rows.has(relative))) fail('PACKAGE_FILE_SET_MISMATCH')
  const installable = new Set([`${ep}/published-calls.json`, `${ep}/frozen-calls.json`,
    `${ep}/forecast-contracts.json`, `${ep}/biaotai-scan.json`, published.card_source])
  if (manifest.files.some(row => row.install !== installable.has(row.source_path))) fail('PACKAGE_INSTALL_SCOPE_MISMATCH')
  if (manifest.air_date_label !== labelled(manifest.air_date)
    || manifest.forecast_window_labels?.start !== labelled(manifest.forecast_window.start)
    || manifest.forecast_window_labels?.end !== labelled(manifest.forecast_window.end)
    || manifest.rest_day_baseline !== (confirmedDualMarketClosure(manifest.air_date)?.last_complete_session ?? manifest.air_date)
    || manifest.rest_day_baseline_label !== labelled(manifest.rest_day_baseline)
    || manifest.forecast_window.start <= manifest.air_date) fail('PACKAGE_CALENDAR_MISMATCH')
  if (sha(rows.get(published.card_source).raw) !== published.card_html_sha256) fail('PACKAGE_CARD_SHA_MISMATCH')
  const scored = published.calls?.filter(call => call.scored === true)
  const frozen = JSON.parse(rows.get(`${ep}/frozen-calls.json`).raw)
  const forecast = JSON.parse(rows.get(`${ep}/forecast-contracts.json`).raw)
  const scan = JSON.parse(rows.get(`${ep}/biaotai-scan.json`).raw)
  const markets = new Map(scan.evidence?.map(row => [row.stock_id, row.market]))
  if (!Array.isArray(scored) || !scored.length || markets.size !== scan.evidence?.length
    || [...markets.values()].some(market => !['上市', '上櫃'].includes(market))
    || JSON.stringify(frozen.calls?.map(row => row.call_id)) !== JSON.stringify(scored.map(row => row.call_id))
    || JSON.stringify(forecast.contracts?.map(row => row.call_id)) !== JSON.stringify(scored.map(row => row.call_id))
    || scored.some((call, index) => call.call_id !== `${manifest.episode}-${call.code}`
      || frozen.calls[index].code !== call.code || !['上市', '上櫃'].includes(markets.get(call.code))
      || typeof call.slot !== 'string' || !call.slot.trim()
      || typeof call.source_status !== 'string' || !call.source_status.trim())) fail('PACKAGE_ROSTER_MISMATCH')
  const zip = rows.get(`${ep}/card-package.zip`)
  if (zip.row.sha256 !== manifest.source_zip?.sha256 || zip.row.bytes !== manifest.source_zip?.bytes
    || !manifest.source_zip?.filename?.endsWith('.zip')) fail('PACKAGE_ZIP_MISMATCH')
  if (!validCardZip(path.join(folder, zip.row.package_path))) fail('PACKAGE_ZIP_INVALID')
  return { status: 'VERIFIED_FOR_CONTROLLED_INSTALL', episode: manifest.episode, to_install: toInstall }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [episodeArg, zipPath, out] = process.argv.slice(2)
  if (!episodeArg || !zipPath || !out) {
    console.error('Usage: node podcast/tools/export-scorecard-source.mjs ep<N> <card.zip> <output-dir> | --verify <package-dir> <formal-podcast-dir>')
    process.exit(2)
  }
  try {
    const result = episodeArg === '--verify'
      ? verifyScorecardSource({ packageDir: zipPath, formalPodcastDir: out })
      : exportScorecardSource({ podcastDir: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), episodeArg, zipPath, out })
    console.log(JSON.stringify(result))
  } catch (error) {
    console.error(`BLOCKED_SCORECARD_SOURCE: ${error.message}`)
    process.exitCode = 2
  }
}
