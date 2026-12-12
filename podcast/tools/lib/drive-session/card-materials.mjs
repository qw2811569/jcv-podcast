// Formal-snapshot / pinned Git material planner plus a local-only packet writer. No network or model calls.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { parseArgs } from 'node:util'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { APP_ROUTE, validateRoute } from '../friday-release-route.mjs'
import { resolvePriorFriday } from '../previous-friday.mjs'

export const FONT_FAMILIES = [
  { name: 'Noto Serif TC', fonts: ['NotoSerifTC-VariableFont_wght.ttf'], license: 'NotoSerifTC-OFL.txt' },
  { name: 'Noto Sans TC', fonts: ['NotoSansTC-VariableFont_wght.ttf'], license: 'NotoSansTC-OFL.txt' },
  { name: 'Gloock', fonts: ['Gloock-Regular.ttf'], license: 'Gloock-OFL.txt' },
  { name: 'PlexMono / PlexMonoB', fonts: ['IBMPlexMono-Regular.ttf', 'IBMPlexMono-Bold.ttf'], license: 'IBMPlexMono-OFL.txt' },
]
export const MAC_LOCAL_SOURCE = 'mac-local/v1'
// Same fixed SSD formal clone as formal-reader.py MAC_FORMAL_CLONE/ROOT; no override.
export const MAC_FORMAL_RUNTIME = '/Volumes/JCV-Projects/runtime/jcv-podcast'
export const MAC_FORMAL_ROOT = MAC_FORMAL_RUNTIME + '/podcast'
// `formalRoot` exists for the import-API test harness only; no CLI or environment reaches it,
// and production callers (collector, prepare, cards) always use the fixed MAC_FORMAL_ROOT.
export function isFormalIdentity(identity, macOnly = false, { formalRoot = MAC_FORMAL_ROOT } = {}) {
  if (identity?.kind === MAC_LOCAL_SOURCE) {
    return typeof identity.host_uuid_sha256 === 'string' && /^[a-f0-9]{64}$/u.test(identity.host_uuid_sha256)
      && typeof identity.volume_uuid_sha256 === 'string' && /^[a-f0-9]{64}$/u.test(identity.volume_uuid_sha256)
      && identity.root === formalRoot
  }
  return !macOnly && identity?.kind === undefined
    && identity?.['instance/name'] === 'jcv-dev' && identity?.['project/project-id'] === 'jcv-dev-joyce-20260605'
}
// Mac outputs (snapshots, diagnostics, packets, cards) never land in a formal clone: the pinned
// SSD clone always, and the retired ~/app clone on the Mac. Checked before the first mkdir/write.
export function assertOutsideFormalRuntime(target) {
  const physical = value => {
    let parent = path.resolve(value)
    const absolute = parent
    while (!fs.existsSync(parent) && path.dirname(parent) !== parent) parent = path.dirname(parent)
    let real = parent
    try { real = fs.realpathSync(parent) } catch {}
    return path.resolve(real, path.relative(parent, absolute))
  }
  const out = physical(target)
  const roots = [MAC_FORMAL_RUNTIME, ...(process.platform === 'darwin' ? [path.join(os.userInfo().homedir, 'app/jcv-podcast')] : [])]
  for (const runtime of roots) {
    const root = physical(runtime)
    if (out === root || out.startsWith(root + path.sep)) throw Error('FORMAL_OUTPUT_INSIDE_RUNTIME')
  }
  return out
}
const SERIES = {
  wed: [
    { role: 'weekly_scorecard', directory: '每週對帳單', images: 1 },
    { role: 'sector_board', directory: '本週族群榜', images: 1 },
  ],
  fri: [
    { role: 'weekly_taiwan_watch', directory: '每週台股大小事', images: 4 },
    { role: 'weekly_event_review', directory: '上週大小事開獎', images: 4 },
    { role: 'friday_carousel', directory: '下週族群風向', images: 4 },
  ],
}
// Read immutable Git blobs only; never execute the renderers or use a dirty local template.
export const REPO_TEMPLATE_COMMIT = '2931452abbde90ee13b2c3ba5495e3eefca1402b'
const REPO_TEMPLATE_ENTRIES = {
  weekly_scorecard: 'tools/gen-weekly-scorecard.mjs',
  sector_board: 'tools/gen-sector-card.mjs',
  weekly_taiwan_watch: 'tools/lib/weekly-taiwan-watch-render.mjs',
  weekly_event_review: 'tools/lib/weekly-taiwan-watch-render.mjs',
  friday_carousel: 'tools/lib/friday-carousel-presentation.mjs',
}
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
function templateRaw(relative) {
  const pin = path.join(repoRoot, 'source-manifest.json')
  if (fs.existsSync(pin)) {
    if (fs.lstatSync(pin).isSymbolicLink()) throw Error('REPO_TEMPLATE_PIN_SYMLINK')
    const inventory = JSON.parse(fs.readFileSync(pin, 'utf8'))
    if (inventory.schema !== 'jcv-podcast-drive-feed-source/v1') throw Error('REPO_TEMPLATE_PIN_INVALID')
    const name = `repo-standard/${REPO_TEMPLATE_COMMIT}/${relative}`
    const rows = inventory.files?.filter(row => row.path === name) ?? []
    const target = path.join(repoRoot, name)
    for (let p = target; p !== repoRoot; p = path.dirname(p)) if (fs.lstatSync(p).isSymbolicLink()) throw Error('REPO_TEMPLATE_PIN_SYMLINK')
    const raw = fs.readFileSync(target)
    if (rows.length !== 1 || raw.length !== rows[0].bytes || sha(raw) !== rows[0].sha256) throw Error('REPO_TEMPLATE_PIN_DRIFT')
    return raw
  }
  return execFileSync('git', ['--no-replace-objects', 'show', `${REPO_TEMPLATE_COMMIT}:podcast/${relative}`], {
    cwd: repoRoot, maxBuffer: 8 * 1024 * 1024,
    env: { PATH: '/usr/bin:/bin', LANG: 'C', LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
  })
}
function repoStandard(role) {
  const files = new Map(), external = new Set()
  const visit = relative => {
    safeRelative(relative)
    if (!relative.startsWith('tools/') || !/\.(mjs|json)$/u.test(relative)) throw Error('REPO_TEMPLATE_DEPENDENCY_OUTSIDE_TOOLS')
    if (files.has(relative)) return
    const raw = templateRaw(relative)
    const row = { path: `repo-standard/${REPO_TEMPLATE_COMMIT}/${relative}`, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64'), kind: 'template',
      template_source: 'repo-standard', git_commit: REPO_TEMPLATE_COMMIT, git_path: 'podcast/' + relative }
    files.set(relative, row)
    for (const match of raw.toString('utf8').matchAll(/(?:from\s*|import\s*)['"]([^'"]+)['"]/gu)) {
      if (match[1].startsWith('.')) visit(path.posix.normalize(path.posix.join(path.posix.dirname(relative), match[1])))
      else external.add(match[1])
    }
    if (files.size > 150) throw Error('REPO_TEMPLATE_DEPENDENCY_CAPACITY')
  }
  visit(REPO_TEMPLATE_ENTRIES[role])
  return { files: [...files.values()], external: [...external].sort(), entry: `repo-standard/${REPO_TEMPLATE_COMMIT}/${REPO_TEMPLATE_ENTRIES[role]}` }
}
// Explicit slot authority inputs are required even when no presentation JSON references them.
export const SLOT_ORIGINALS = {
  wed: ['weekly-scorecard-delivery.json', 'sector-board.json'],
  fri: ['published-calls.json', 'frozen-calls.json', 'forecast-contracts.json',
    'selection-finalization.json', 'scoring-population.json', 'biaotai-scan.json',
    'reveal-scan-contract.json', 'reveal-daily.json', 'verdicts.computed.json',
    'event-forward-register.json', 'event-review-verdicts.json', 'research-mainline-shadow-settlement.json'],
}
// An extension is compared lower-cased (.Png is .png); the name, date and path are never changed.
export const extensionOf = relative => path.posix.extname(relative).toLowerCase()
// Presentation originals (.ppt/.pptx in any case) are never transported (C-P4-01). One rule for the
// packet (prepare-drive-session.mjs), the receipt plan (drive-batch-plan.mjs) and these card materials;
// formal-reader.py keeps the same list after its own path checks.
export const NOT_TRANSPORTED_EXTENSIONS = ['.ppt', '.pptx']
export const notTransportedOriginal = relative => NOT_TRANSPORTED_EXTENSIONS.includes(extensionOf(relative))
// The path with only its extension lower-cased: the key under which case variants are one original.
export const lowerExtension = relative => relative.slice(0, relative.length - path.posix.extname(relative).length) + extensionOf(relative)
// Of paths that differ only in the case of their extension, the lower-case one is the original; without
// it a single variant is accepted; two or more variants alone are ambiguous and none is taken.
export function caseAuthority(paths) {
  const groups = new Map()
  for (const relative of paths) {
    const key = lowerExtension(relative)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(relative)
  }
  const chosen = [], ambiguous = []
  for (const [key, members] of groups) {
    if (members.includes(key)) chosen.push(key)
    else if (members.length === 1) chosen.push(members[0])
    else ambiguous.push(key)
  }
  return { chosen, ambiguous }
}
const MIME = { '.mjs': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.json': 'application/json', '.md': 'text/markdown', '.csv': 'text/csv', '.txt': 'text/plain', '.ttf': 'font/ttf', '.woff2': 'font/woff2' }
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
function safeRelative(value) {
  if (typeof value !== 'string' || !value || /[\\\x00-\x1f]/u.test(value)
    || path.posix.isAbsolute(value) || value.split('/').some(part => !part || part === '.' || part === '..')) throw Error('UNSAFE_MATERIAL_PATH')
  return value
}
function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/u.test(value ?? '') && Number.isFinite(Date.parse(value + 'T00:00:00Z'))
    && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value
}
const dated = value => `${value}(${new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'))})`
function strings(value) {
  if (typeof value === 'string') return [value]
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings)
  return []
}

function previousWednesday(episodes, current) {
  const cutoff = current.air_date
  const candidates = Object.entries(episodes).map(([key, entry]) => ({ key, date: entry.air_date, slot: entry.slot_type, status: entry.status, number: entry.episode }))
    .filter(row => /^ep[1-9]\d*$/u.test(row.key) && row.slot === 'wed' && row.status !== 'cancelled'
      && row.number < current.episode && validDate(row.date) && row.date < cutoff)
    .sort((a, b) => a.date.localeCompare(b.date))
  const last = candidates.at(-1)
  if (last && candidates.filter(row => row.date === last.date).length > 1) throw Error('CARD_PREDECESSOR_AMBIGUOUS')
  return last?.key
}

export function planCardMaterials({ snapshot, episode = snapshot?.episode, slot, formalRoot = MAC_FORMAL_ROOT }) {
  if (!isFormalIdentity(snapshot?.identity, false, { formalRoot })) throw Error('FORMAL_CARD_SNAPSHOT_REQUIRED')
  if (!/^ep[1-9]\d*$/u.test(episode ?? '') || (snapshot.episode && snapshot.episode !== episode)) throw Error('CARD_EPISODE_MISMATCH')
  const originals = new Map()
  for (const row of snapshot.files ?? []) {
    safeRelative(row.path)
    if (typeof row.base64 !== 'string') throw Error('MATERIAL_RAW_BINDING_MISMATCH')
    const raw = Buffer.from(row.base64, 'base64')
    if (originals.has(row.path) || raw.toString('base64') !== row.base64 || raw.length !== row.bytes || sha(raw) !== row.sha256) throw Error('MATERIAL_RAW_BINDING_MISMATCH')
    originals.set(row.path, { ...row, raw })
  }
  // A fixed lower-case name also finds its one extension-case variant when the lower-case original is
  // absent (the reader never snapshots two of one group); parsing stays strict JSON.
  const named = name => {
    if (originals.has(name)) return name
    const variants = [...originals.keys()].filter(p => p !== name && lowerExtension(p) === name)
    return variants.length === 1 ? variants[0] : name
  }
  const json = name => originals.has(named(name)) ? JSON.parse(originals.get(named(name)).raw) : null
  const registry = json('episode-registry.json')
  if (!registry?.episodes) throw Error('CARD_REGISTRY_IDENTITY_INVALID')
  const current = registry.episodes[episode]
  if (current && ((current.episode !== undefined && current.episode !== Number(episode.slice(2))) || !SERIES[current.slot_type] || !validDate(current.air_date)
    || new Date(current.air_date + 'T00:00:00Z').getUTCDay() !== ({ wed: 3, fri: 5 })[current.slot_type])) throw Error('CARD_REGISTRY_IDENTITY_INVALID')
  if (current && slot !== undefined && slot !== current.slot_type) throw Error('CARD_SLOT_MISMATCH')
  slot = current?.slot_type ?? slot
  if (!SERIES[slot]) throw Error('CARD_SLOT_REQUIRED_FOR_UNREGISTERED_TARGET')
  // Only Wednesday uses its own lookup. Friday always uses the single authoritative resolver.
  let previous
  if (current?.episode !== undefined && slot === 'fri') {
    const result = resolvePriorFriday(registry.episodes, { airDate: current.air_date, episode: current.episode })
    if (result.ambiguous) throw Error('CARD_PREDECESSOR_AMBIGUOUS')
    previous = result.prior?.episodeArg
  } else if (current?.episode !== undefined) previous = previousWednesday(registry.episodes, current)
  const owner = ep => {
    const value = json(`${ep}/published-calls.json`)
    if (value?.source !== 'owner-ruled-card') return null
    if (value.episode !== ep.toUpperCase() || value.owner_ruling_id !== 'R075'
      || !['recorded', 'contract'].includes(value.verdict_source) || !value.source_refs?.length) throw Error('OWNER_CARD_SNAPSHOT_INVALID')
    const seen = new Set()
    for (const ref of value.source_refs) {
      safeRelative(ref.path)
      if (!ref.path.startsWith(`${ep}/owner-ruled-card/`) || ref.path.split('/').length !== 3
        || seen.has(ref.path) || !/^[a-f0-9]{64}$/u.test(ref.sha256 ?? '')) throw Error('OWNER_CARD_REFERENCE_INVALID')
      seen.add(ref.path)
      const row = originals.get(ref.path)
      if (row && (row.sha256 !== ref.sha256 || (ref.bytes !== undefined && row.bytes !== ref.bytes))) throw Error('CARD_REFERENCE_BINDING_MISMATCH: ' + ref.path)
    }
    if (!seen.has(value.card_source) || value.source_refs.find(r => r.path === value.card_source)?.sha256 !== value.card_sha256) throw Error('OWNER_CARD_PIN_INVALID')
    if (value.verdict_source === 'contract') for (const name of ['frozen-calls.json', 'forecast-contracts.json']) {
      const ref = value.source_refs.find(r => r.path === `${ep}/owner-ruled-card/${name}`)
      if (!ref) throw Error('OWNER_CONTRACT_PIN_MISSING')
      const row = originals.get(`${ep}/${name}`)
      if (row && row.sha256 !== ref.sha256) throw Error('OWNER_CONTRACT_PIN_MISMATCH')
    }
    return value
  }
  const app = ep => {
    const value = json(`${ep}/friday-release-route.json`)
    if (!value) return false
    validateRoute(value, { episode: ep, entry: registry.episodes[ep] })
    return value.route === APP_ROUTE
  }
  const fridayOriginals = ep => {
    const value = owner(ep), delegated = app(ep)
    let names = [...SLOT_ORIGINALS.fri]
    if (value || delegated) names = names.filter(name => !['selection-finalization.json', 'research-mainline-shadow-settlement.json', 'biaotai-scan.json'].includes(name))
    if (value?.verdict_source === 'recorded' || (delegated && !value)) names = names.filter(name => !['frozen-calls.json', 'forecast-contracts.json'].includes(name))
    if (delegated) names.push('friday-release-route.json', 'biaotai-raw-scan.json', 'biaotai-raw-scan.complete.json')
    return names
  }
  const gaps = [], selected = new Map(), requirements = [], resourceWarnings = [], referenceNotes = []
  const excludedPriorTemplates = new Set()
  const gap = message => { if (!gaps.includes(message)) gaps.push(message) }
  const take = (relative, kind, required = true) => {
    safeRelative(relative)
    if (notTransportedOriginal(relative)) {
      referenceNotes.push({ source: 'card-materials', path: relative, reason: 'NOT_TRANSPORTED: presentation original (C-P4-01)' })
      return false
    }
    if (excludedPriorTemplates.has(relative)) return false
    relative = named(relative)
    if (previous && relative.startsWith(previous + '/') && kind !== 'template') kind = 'prior_episode_reference'
    const row = originals.get(relative)
    if (!row?.bytes) { if (required) gap(relative + ': missing/empty original'); return false }
    if (!selected.has(relative)) selected.set(relative, { path: relative, bytes: row.bytes, sha256: row.sha256, base64: row.base64, kind, ...(row.readback ? { readback: row.readback } : {}) })
    return true
  }
  take('episode-registry.json', 'registry')
  if (!current) gap(`episode-registry.json: target ${episode} is not registered`)
  if (current && current.episode === undefined) gap(`episode-registry.json: target ${episode} missing episode number; predecessor not resolved`)
  if (!previous && current) gap('PREVIOUS_SAME_TYPE_MISSING: ' + slot)
  else if (previous && registry.episodes[previous].status !== 'published') gap('PREDECESSOR_NOT_PUBLISHED: ' + previous)
  const series = SERIES[slot].map(item => ({ ...item }))
  for (const ep of [previous, episode].filter(Boolean)) {
    const kind = ep === previous ? 'prior_episode_reference' : 'current'
    take(`${ep}/deliverables.json`, kind, ep === episode)
    const manifest = json(`${ep}/deliverables.json`)
    if (manifest && ((manifest.episode !== undefined && Number(String(manifest.episode).replace(/^ep/u, '')) !== Number(ep.slice(2)))
      || (manifest.slot !== undefined && manifest.slot !== slot))) throw Error('CARD_DELIVERABLES_IDENTITY_MISMATCH')
    for (const item of series) {
      let directory = item.directory
      const windowEnd = json(`${ep}/weekly-scorecard-delivery.json`)?.window?.end
      const declared = strings(manifest?.artifacts?.[item.role]).filter(p => ['.html', '.png', '.jpg', '.jpeg'].includes(extensionOf(p))).flatMap(p => {
        if (p.includes('{window_end}')) {
          if (!validDate(windowEnd)) { gap(`${ep}/weekly-scorecard-delivery.json: missing valid window.end for declared template`); return [] }
          p = p.replaceAll('{window_end}', windowEnd)
        }
        if (/[{}]/u.test(p)) { gap(`${ep}/deliverables.json: unresolved artifact placeholder`); return [] }
        return [p]
      })
      for (const relative of declared) safeRelative(relative)
      const aliases = item.role === 'weekly_event_review' ? [directory, '大小事後來呢'] : [directory]
      const declaredDirs = [...new Set(declared.map(p => p.split('/')[0]).filter(p => aliases.includes(p)))]
      if (declaredDirs.length > 1) throw Error('CARD_SERIES_DIRECTORY_AMBIGUOUS')
      if (declaredDirs.length) directory = declaredDirs[0]
      else if (!originals.has(`${ep}/${directory}/card-data.json`) && aliases.length > 1 && originals.has(`${ep}/${aliases[1]}/card-data.json`)) directory = aliases[1]
      const prefix = `${ep}/${directory}/`
      for (const relative of declared) {
        // A root image in a legacy manifest is a gap, never copied from an unrelated series.
        if (!relative.startsWith(directory + '/')) gap(`${ep}/${relative}: series path mismatch (${item.role})`)
        // Prior art is optional when an immutable repo renderer is supplied below.
      }
      const names = [...originals.keys()].filter(p => p.startsWith(prefix) && !p.slice(prefix.length).includes('/'))
      if (ep === previous) {
        const html = names.filter(p => extensionOf(p) === '.html' && path.posix.basename(p).startsWith(ep.toUpperCase() + '-'))
        const images = names.filter(p => ['.png', '.jpg', '.jpeg'].includes(extensionOf(p)) && path.posix.basename(p).startsWith(ep.toUpperCase() + '-') && !/(?:^|[-_])(?:240|thumb)(?:[-_.]|$)/u.test(path.posix.basename(p)))
        const available = [...html, ...images, ...declared.filter(p => p.startsWith(directory + '/')).map(p => `${ep}/${p}`)]
        const priorComplete = html.length === 1 && images.length >= item.images && available.every(p => originals.get(p)?.bytes)
        if (priorComplete) for (const p of available) take(p, 'template')
        if (priorComplete) requirements.push({ role: item.role, source_episode: ep, directory, html: html[0], images, template_source: 'previous-same-type' })
        else {
          for (const p of [...names.filter(p => ['.html', '.png', '.jpg', '.jpeg'].includes(extensionOf(p))), ...available]) excludedPriorTemplates.add(p)
          const standard = repoStandard(item.role)
          for (const row of standard.files) selected.set(row.path, row)
          requirements.push({ role: item.role, source_episode: ep, directory, html: null, images: [],
            template_source: 'repo-standard', template_format: 'renderer-source', git_commit: REPO_TEMPLATE_COMMIT,
            renderer_entry: standard.entry, renderer_files: standard.files.map(({ path, bytes, sha256, git_path }) => ({ path, bytes, sha256, git_path })),
            external_dependencies: standard.external, reason: 'previous same-type HTML/images unavailable; source only, no invented rendered image' })
        }
      }
      if (slot === 'fri') take(prefix + 'card-data.json', kind, ep === episode)
      // Preserve the series' producer originals, not just card-data's presentation fields.
      const producerOriginals = caseAuthority(names.filter(p => ['.json', '.csv'].includes(extensionOf(p))))
      for (const key of producerOriginals.ambiguous) gap(key + ': several extension-case variants, none taken')
      for (const p of producerOriginals.chosen) take(p, kind)
    }
  }
  if (!previous) for (const item of series) {
    const standard = repoStandard(item.role)
    for (const row of standard.files) selected.set(row.path, row)
    requirements.push({ role: item.role, source_episode: null, directory: item.directory, html: null, images: [],
      template_source: 'repo-standard', template_format: 'renderer-source', git_commit: REPO_TEMPLATE_COMMIT,
      renderer_entry: standard.entry, renderer_files: standard.files.map(({ path, bytes, sha256, git_path }) => ({ path, bytes, sha256, git_path })),
      external_dependencies: standard.external, reason: 'no registered predecessor available' })
  }
  // Current adopted/recorded wording is supplied as an original, never inferred from card text.
  take(`${episode}/recording-binding.json`, 'current')
  const wording = ['broadcast-script.md', 'draft.md'].filter(p => originals.has(named(`${episode}/${p}`)))
  for (const name of wording) take(`${episode}/${name}`, 'current')
  for (const name of slot === 'fri' ? fridayOriginals(episode) : SLOT_ORIGINALS[slot]) take(`${episode}/${name}`, 'current')
  if (slot === 'fri') {
    if (previous) for (const name of ['published-calls.json', 'event-forward-register.json',
      ...(owner(previous)?.verdict_source === 'recorded' ? [] : ['frozen-calls.json', 'forecast-contracts.json'])]) take(`${previous}/${name}`, 'prior_episode_reference', name !== 'event-forward-register.json' || !originals.has(`${previous}/每週台股大小事/card-data.json`))
    for (const ep of [episode, previous].filter(Boolean)) {
      const value = owner(ep)
      for (const ref of value?.source_refs ?? []) take(ref.path, ep === previous ? 'prior_episode_reference' : 'current')
      if (app(ep)) {
        const routeRef = originals.get(named(`${ep}/friday-release-route.json`))
        const scan = json(`${ep}/biaotai-raw-scan.json`)
        if (scan && (scan.schema !== 'biaotai-app-raw/v1' || scan.episode !== Number(ep.slice(2))
          || scan.authority !== 'raw_material_only' || scan.selection_slot_date !== registry.episodes[ep].air_date
          || scan.route_ref?.path !== routeRef.path || scan.route_ref.sha256 !== routeRef.sha256 || scan.route_ref.bytes !== routeRef.bytes
          || scan.validation?.official_date_gate !== 'PASS')) throw Error('FRIDAY_RAW_SCAN_BINDING_INVALID')
        const completion = json(`${ep}/biaotai-raw-scan.complete.json`)
        if (completion) {
          const matches = (ref, name) => { name = named(name); const row = originals.get(name); return row && ref?.path === name && ref.sha256 === row.sha256 && ref.bytes === row.bytes }
          if (completion.schema !== 'biaotai-app-raw-complete/v1' || completion.episode !== ep
            || !matches(completion.scan_ref, `${ep}/biaotai-raw-scan.json`)
            || !matches(completion.route_ref, `${ep}/friday-release-route.json`)
            || !matches(completion.calendar_ref, `${ep}/research-mainline-trading-calendar-${registry.episodes[ep].air_date}.json`)) throw Error('FRIDAY_RAW_COMPLETION_BINDING_INVALID')
        }
      }
    }
  } else {
    take('holdings-disclosure-ledger.json', 'current')
    const end = json(`${episode}/weekly-scorecard-delivery.json`)?.window?.end
    if (!validDate(end)) gap(`${episode}/weekly-scorecard-delivery.json: missing valid window.end`)
    else {
      // Same name, date and path; only the extension's case is free. A lower-case original is the
      // authority; without it one variant is taken; several variants alone are a gap, never a pick.
      const stem = `${episode}/weekly-scorecard-${end}-data`
      const resolve = ext => {
        const { chosen, ambiguous } = caseAuthority([...originals.keys()].filter(p => lowerExtension(p) === stem + ext))
        if (ambiguous.length) gap(`${stem}${ext}: several extension-case variants, none taken`)
        return chosen[0] ?? (ambiguous.length ? null : stem + ext)
      }
      const data = resolve('.json'), csv = resolve('.csv')
      if (!(data && take(data, 'current', false)) && !(csv && take(csv, 'current', false))) gap(`${episode}/weekly-scorecard-${end}-data.json|csv: missing original`)
    }
  }
  const catalog = json('vendor/fonts/SOURCE.json')
  const licensed = new Set()
  for (const family of FONT_FAMILIES) {
    const names = [...family.fonts, family.license]
    const valid = names.map(name => {
      const relative = 'vendor/fonts/' + name
      const row = originals.get(relative), pins = catalog?.files?.filter(p => p.file === name) ?? []
      if (!row?.bytes || pins.length !== 1 || pins[0].sha256 !== row.sha256) { gap(relative + ': missing or SOURCE.json SHA mismatch'); return false }
      return true
    }).every(Boolean)
    const licenseText = originals.get('vendor/fonts/' + family.license)?.raw.toString('utf8') ?? ''
    if (!valid || !/Copyright/iu.test(licenseText) || !/SIL OPEN FONT LICENSE\s+Version 1\.1/iu.test(licenseText)) {
      gap(family.name + ': OFL copyright/license not verified; family omitted'); continue
    }
    for (const name of names) { const p = 'vendor/fonts/' + name; take(p, 'font'); licensed.add(p) }
  }
  take('vendor/fonts/SOURCE.json', 'font')
  // Follow exact named P3 references only; never reach into another checkout or read a token.
  const allowed = relative => relative === 'holdings-disclosure-ledger.json' || [episode, previous].filter(Boolean).some(ep => relative.startsWith(ep + '/'))
  for (const row of selected.values()) {
    if (extensionOf(row.path) !== '.json' || row.kind === 'registry' || row.kind === 'font') continue
    const follow = value => {
      if (!value || typeof value !== 'object') return
      if (typeof value.path === 'string' && typeof value.sha256 === 'string') {
        let relative
        try { relative = safeRelative(value.path) } catch {
          referenceNotes.push({ source: row.path, path: value.path, reason: 'external workspace reference; not read' }); return
        }
        if (notTransportedOriginal(relative)) {
          referenceNotes.push({ source: row.path, path: relative, reason: 'NOT_TRANSPORTED: presentation original (C-P4-01)' })
        } else if (excludedPriorTemplates.has(relative)) {
          referenceNotes.push({ source: row.path, path: relative, reason: 'partial prior template omitted; repo-standard supplies this series' })
        } else if (allowed(relative)) {
          const ref = originals.get(relative)
          if (ref && (ref.sha256 !== value.sha256 || (value.bytes !== undefined && ref.bytes !== value.bytes))) throw Error('CARD_REFERENCE_BINDING_MISMATCH: ' + relative)
          take(relative, row.kind)
        } else {
          referenceNotes.push({ source: row.path, path: relative, reason: 'historical, policy or runtime reference outside selected card materials; not read' })
        }
      }
      for (const v of Object.values(value)) if (v && typeof v === 'object') follow(v)
    }
    follow(json(row.path))
    if (selected.size > 1000) throw Error('CARD_REFERENCE_CAPACITY')
  }
  for (const row of selected.values()) if (extensionOf(row.path) === '.html') {
    const html = originals.get(row.path).raw.toString('utf8')
    const resources = [
      ...[...html.matchAll(/url\(\s*['"]?([^)'"\s]+)['"]?\s*\)/giu)].map(match => match[1]),
      ...[...html.matchAll(/@import\s+['"]([^'"]+)['"]/giu)].map(match => match[1]),
    ]
    for (const tag of html.matchAll(/<(img|link)\b[^>]*>/giu)) {
      const attribute = tag[1].toLowerCase() === 'img' ? 'src' : 'href'
      const match = tag[0].match(new RegExp(`\\s${attribute}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'iu'))
      if (match) resources.push(match[1] ?? match[2] ?? match[3])
    }
    for (const url of new Set(resources)) {
      if (/^data:/iu.test(url)) continue
      if (/^(?:[a-z]+:|\/)/iu.test(url)) { resourceWarnings.push(`${row.path}: nonportable resource ${url.split('?')[0]}`); continue }
      const relative = path.posix.normalize(path.posix.join(path.posix.dirname(row.path), url))
      if (licensed.has(relative)) continue
      gap(`${row.path}: unresolved template resource ${relative}`)
    }
  }
  for (const item of snapshot.gaps ?? []) gap('snapshot: ' + item)
  for (const item of snapshot.card_gaps ?? []) gap('snapshot: ' + item)
  return { schema: 'drive-card-materials/v1', episode, slot, air_date: current ? dated(current.air_date) : null, target_registered: Boolean(current),
    previous_same_type: previous ?? null, snapshot_at_utc: snapshot.at_utc, registry_sha256: originals.get('episode-registry.json').sha256,
    complete: gaps.length === 0, scope: 'material inventory only; not content, visual-lock, formal scoring or publication acceptance',
    series, requirements, files: [...selected.values()].sort((a, b) => a.path.localeCompare(b.path, 'en')),
    gaps, resource_warnings: resourceWarnings, reference_notes: referenceNotes, writes: 0 }
}

export function buildCardMaterials({ snapshot, episode, slot, out, formalRoot = MAC_FORMAL_ROOT }) {
  if (typeof out !== 'string' || !out) throw Error('CARD_OUTPUT_REQUIRED')
  assertOutsideFormalRuntime(out)
  const plan = planCardMaterials({ snapshot, episode, slot, formalRoot })
  if (typeof out !== 'string' || !out) throw Error('CARD_OUTPUT_REQUIRED')
  if (fs.existsSync(out)) throw Error('CARD_OUTPUT_EXISTS_USE_NEW_ATTEMPT')
  fs.mkdirSync(out, { recursive: true, mode: 0o700 })
  const files = []
  for (const row of plan.files) {
    const relative = `card-materials/${plan.episode}/originals/${row.path}`
    const target = path.resolve(out, relative)
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
    fs.writeFileSync(target, Buffer.from(row.base64, 'base64'), { flag: 'wx', mode: 0o600 })
    files.push({ source: row.path, kind: row.kind, ...(row.template_source ? { template_source: row.template_source, git_commit: row.git_commit, git_path: row.git_path } : {}), local_path: target, folder_path: path.posix.dirname(relative),
      ...(row.readback ? { readback: row.readback } : {}), file_name: path.posix.basename(relative), mime_type: MIME[extensionOf(relative)] ?? 'application/octet-stream',
      bytes: row.bytes, sha256: row.sha256, operation: 'upload_or_reuse_exact', publish_last: false })
  }
  const { files: rawFiles, ...inventory } = plan
  const manifest = { ...inventory, local_writes: files.length, files }
  const manifestPath = path.resolve(out, `card-materials/${plan.episode}/originals/card-materials-manifest.json`)
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
  return { manifest: manifestPath, complete: plan.complete, gaps: plan.gaps, files: files.length, external_writes: 0 }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { snapshot: { type: 'string' }, episode: { type: 'string' }, slot: { type: 'string' }, out: { type: 'string' } } })
  if (!values.snapshot) throw Error('Require --snapshot SNAPSHOT.json [--episode epN] [--slot wed|fri] [--out NEW_LOCAL_DIRECTORY]')
  const snapshot = JSON.parse(fs.readFileSync(values.snapshot, 'utf8'))
  const options = { snapshot, episode: values.episode, slot: values.slot }
  const result = values.out ? buildCardMaterials({ ...options, out: values.out }) : planCardMaterials(options)
  if (!values.out) result.files = result.files.map(({ base64, ...row }) => row)
  console.log(JSON.stringify(result, null, 2))
  if (!result.complete) process.exitCode = 3
}
