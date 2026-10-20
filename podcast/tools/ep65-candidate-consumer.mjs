// EP65 explicit operator consumer; never dispatches author/models or writes Notion.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { adoptDelivery } from './run-podcast-delivery-job.mjs'
import { checkRecordingReady } from './check-recording-ready.mjs'
import { withProductionLock } from './lib/production-lock.mjs'
import { acquireGuard, releaseGuard } from './cowork-session-guard.mjs'
import { SUPPORT, COPIES } from './lib/delivery-proposal-files.mjs'

const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const stable = v => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v
export const planSha = v => sha(`${JSON.stringify(stable(v))}\n`)
const ensure = (v, code) => { if (!v) throw Error(code) }
const HASH = /^[a-f0-9]{64}$/u
const canonicalFiles = new Set([...SUPPORT, ...Object.keys(COPIES)].map(n => `ep65/${n}`))
const stagedFiles = new Set(['research-pack.md', 'broadcast-script.md', 'title-and-description.md'].map(n => `ep65/cowork/staged/${n}`))
function allowed(p) {
  return canonicalFiles.has(p) || stagedFiles.has(p) || p === 'ep65/cowork/review.md'
    || /^data\/delivery-jobs\/ep65\/[A-Za-z0-9._/-]+$/u.test(p)
}
function safe(root, rel) {
  ensure(typeof rel === 'string' && !path.isAbsolute(rel) && !rel.includes('\\') && !rel.includes('\0') && !rel.split('/').some(x => ['', '.', '..'].includes(x)), 'CONSUMER_UNSAFE_PATH')
  let p = path.resolve(root)
  let current = path.parse(p).root
  for (const part of p.slice(current.length).split(path.sep).concat(rel.split('/'))) {
    current = path.join(current, part)
    try { ensure(!fs.lstatSync(current).isSymbolicLink(), 'CONSUMER_SYMLINK') }
    catch (error) { if (error.code === 'ENOENT') break; throw error }
  }
  return path.join(p, rel)
}
function raw(root, rel, maxBytes = 16 * 1024 ** 2) {
  const p = safe(root, rel)
  if (!fs.existsSync(p)) return null
  const st = fs.lstatSync(p); ensure(st.isFile() && st.size <= maxBytes, 'CONSUMER_FILE_INVALID')
  return fs.readFileSync(p)
}
const fingerprint = (root, rel) => { const b = raw(root, rel); return b === null ? null : sha(b) }
function atomic(root, rel, value) {
  const p = safe(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 })
  const temp = `${p}.${crypto.randomUUID()}.tmp`
  fs.writeFileSync(temp, value, { flag: 'wx', mode: 0o600 }); fs.renameSync(temp, p)
}
const writeJson = (root, rel, v) => atomic(root, rel, `${JSON.stringify(stable(v))}\n`)
const CURRENT = 'data/ep65-flow/adoption-current.json'
function publishAdoption(root, receipt) {
  const result = { ...receipt, receiptSha: planSha(receipt) }
  writeJson(root, CURRENT, result)
  return result
}
function unrecorded(root) {
  const registry = JSON.parse(raw(root, 'episode-registry.json'))
  const ep = registry.episodes?.ep65
  ensure(ep?.air_date === '2026-10-21' && ep.slot_type === 'wed' && ['planned', 'in_production'].includes(ep.status), 'CONSUMER_REGISTRY_INVALID')
  for (const rel of ['ep65/recording-binding.json', 'ep65/cowork/recording-completed.json', 'ep65/cowork/inbox-transaction.json']) ensure(!fs.existsSync(safe(root, rel)), 'RECORDED_OR_INBOX_TRANSACTION_PROTECTED')
}
export function planCandidateAdoption({ root, workspace, files, subjectSha, packageSha, selectionSha }) {
  unrecorded(root)
  ensure([subjectSha, packageSha, selectionSha].every(x => HASH.test(x)), 'ADOPTION_SUBJECT_REQUIRED')
  ensure(fs.realpathSync(workspace).startsWith(`${fs.realpathSync(root)}/data/ep65-flow/sandboxes/`), 'ADOPTION_WORKSPACE_NOT_ISOLATED')
  ensure(Array.isArray(files) && files.length > 0 && files.length <= 1024 && new Set(files).size === files.length, 'ADOPTION_FILES_INVALID')
  let total = 0
  const rows = [...files].sort().map(p => {
    ensure(allowed(p), 'ADOPTION_PATH_NOT_IN_ALLOWLIST')
    const b = raw(workspace, p); ensure(b !== null, 'ADOPTION_SOURCE_MISSING'); total += b.length
    ensure(total <= 128 * 1024 ** 2, 'ADOPTION_TOTAL_TOO_LARGE')
    return { path: p, before: fingerprint(root, p), after: sha(b), bytes: b.length }
  })
  ensure(['ep65/draft.md', 'ep65/title-and-description.md'].every(p => rows.some(r => r.path === p)), 'ADOPTION_MANUSCRIPT_PAIR_REQUIRED')
  return { schema: 'ep65-candidate-adoption-plan/1', root: fs.realpathSync(root), workspace: fs.realpathSync(workspace), subjectSha, packageSha, selectionSha, registrySha: fingerprint(root, 'episode-registry.json'), files: rows }
}
function preflight(root, plan) {
  unrecorded(root)
  ensure(plan.schema === 'ep65-candidate-adoption-plan/1' && plan.root === fs.realpathSync(root) && fingerprint(root, 'episode-registry.json') === plan.registrySha, 'ADOPTION_PRECONDITION_REGISTRY')
  const rebuilt = planCandidateAdoption({ root, workspace: plan.workspace, files: plan.files.map(r => r.path), subjectSha: plan.subjectSha, packageSha: plan.packageSha, selectionSha: plan.selectionSha })
  ensure(planSha(plan) === planSha(rebuilt), 'ADOPTION_PRECONDITION_SHA_DRIFT')
}
function restore(root, plan, dir) {
  // All-or-none preflight: never overwrite a later owner's edit during recovery.
  for (const row of plan.files) ensure([row.before, row.after].includes(fingerprint(root, row.path)), 'ROLLBACK_DRIFT_OWNER_EDIT_PRESERVED')
  for (const row of plan.files) if (row.before !== null) {
    const b = raw(root, `${dir}/backup/${row.path}`); ensure(b !== null && sha(b) === row.before, 'ROLLBACK_BACKUP_SHA_DRIFT')
  }
  for (const row of plan.files) {
    if (row.before === null) { if (fs.existsSync(safe(root, row.path))) fs.unlinkSync(safe(root, row.path)) }
    else {
      const b = raw(root, `${dir}/backup/${row.path}`); ensure(b !== null && sha(b) === row.before, 'ROLLBACK_BACKUP_SHA_DRIFT')
      atomic(root, row.path, b)
    }
  }
}
export async function adoptCandidateTransaction({ root, plan, expectedPlanSha, authorize, check = checkRecordingReady }) {
  ensure(typeof authorize === 'function', 'OWNER_AND_CURRENT_GATES_AUTHORIZATION_REQUIRED')
  ensure(HASH.test(expectedPlanSha) && planSha(plan) === expectedPlanSha, 'ADOPTION_PLAN_SHA_MISMATCH')
  const outcome = await withProductionLock(root, async () => {
    authorize(); preflight(root, plan)
    const guard = acquireGuard({ podcastDirArg: root, episodeArg: 'ep65', actor: 'code' })
    const dir = `data/ep65-flow/adoptions/${crypto.randomUUID()}`
    let clean = false
    try {
      for (const row of plan.files) if (row.before !== null) atomic(root, `${dir}/backup/${row.path}`, raw(root, row.path))
      writeJson(root, `${dir}/plan.json`, plan)
      writeJson(root, `${dir}/journal.json`, { status: 'PREPARED', planSha: expectedPlanSha, guardTokenSha: sha(guard.token) })
      authorize(); preflight(root, plan)
      writeJson(root, CURRENT, { status: 'PREPARING', planSha: expectedPlanSha, subjectSha: plan.subjectSha, directory: dir })
      // Reuse the actual producer's adoption consumer: complete-set before/after SHA preflight and atomic writes.
      const episodeRows = plan.files.filter(r => canonicalFiles.has(r.path))
      const proposal = Object.fromEntries(episodeRows.map(r => [r.path.slice(5), { before: r.before, after: r.after, source: path.relative(root, path.join(plan.workspace, r.path)) }]))
      // Delivery evidence/staged originals must move in the same guarded transaction.
      for (const row of plan.files.filter(r => !canonicalFiles.has(r.path))) atomic(root, row.path, raw(plan.workspace, row.path))
      adoptDelivery(root, 'ep65', proposal)
      const gate = await check({ podcastDir: root, episodeArg: 'ep65' })
      if (gate.status !== 'READY' || gate.exitCode !== 0) {
        restore(root, plan, dir)
        const receipt = { schema: 'ep65-candidate-adoption/1', status: 'ROLLED_BACK', planSha: expectedPlanSha, subjectSha: plan.subjectSha, packageSha: plan.packageSha, selectionSha: plan.selectionSha, gate, directory: dir }
        writeJson(root, `${dir}/receipt.json`, receipt)
        const result = publishAdoption(root, receipt); clean = true; return result
      }
      authorize()
      for (const row of plan.files) ensure(fingerprint(root, row.path) === row.after, 'ADOPTION_POSTCHECK_DRIFT')
      const receipt = { schema: 'ep65-candidate-adoption/1', status: 'ADOPTED', planSha: expectedPlanSha, subjectSha: plan.subjectSha, packageSha: plan.packageSha, selectionSha: plan.selectionSha, gate, directory: dir }
      writeJson(root, `${dir}/receipt.json`, receipt)
      const result = publishAdoption(root, receipt); clean = true; return result
    } catch (error) {
      clean = false
      try {
        restore(root, plan, dir)
        const failure = { status: 'ROLLED_BACK', error: error.message, planSha: expectedPlanSha, subjectSha: plan.subjectSha, directory: dir }
        writeJson(root, `${dir}/failure.json`, failure); writeJson(root, CURRENT, failure); clean = true
      } catch (recovery) {
        const failure = { status: 'RECOVERY_REQUIRED', error: error.message, recovery: recovery.message, planSha: expectedPlanSha, subjectSha: plan.subjectSha, directory: dir }
        writeJson(root, `${dir}/failure.json`, failure); writeJson(root, CURRENT, failure)
      }
      throw error
    } finally {
      // A crash or failed recovery leaves the existing guard held. Never steal/remove someone else's guard.
      if (clean) releaseGuard({ podcastDirArg: root, episodeArg: 'ep65', token: guard.token })
    }
  })
  ensure(!outcome.busy, 'PRODUCTION_LOCK_BUSY'); return outcome.value
}
export async function rollbackCandidateAdoption({ root, receiptDirectory, expectedReceiptSha }) {
  ensure(/^data\/ep65-flow\/adoptions\/[a-f0-9-]+$/u.test(receiptDirectory), 'ROLLBACK_RECEIPT_PATH_INVALID')
  const receipt = JSON.parse(raw(root, `${receiptDirectory}/receipt.json`))
  ensure(receipt.status === 'ADOPTED' && planSha(receipt) === expectedReceiptSha, 'ROLLBACK_RECEIPT_SHA_MISMATCH')
  const plan = JSON.parse(raw(root, `${receiptDirectory}/plan.json`))
  ensure(planSha(plan) === receipt.planSha, 'ROLLBACK_PLAN_SHA_MISMATCH')
  const outcome = await withProductionLock(root, async () => {
    unrecorded(root)
    for (const row of plan.files) ensure(fingerprint(root, row.path) === row.after, 'ROLLBACK_DRIFT_OWNER_EDIT_PRESERVED')
    const current = JSON.parse(raw(root, CURRENT))
    ensure(current.status === 'ADOPTED' && current.receiptSha === expectedReceiptSha, 'ROLLBACK_NOT_CURRENT_ADOPTION')
    const guard = acquireGuard({ podcastDirArg: root, episodeArg: 'ep65', actor: 'code' })
    let clean = false
    try {
      // Revoke authority before changing bytes; a crash cannot leave an ADOPTED pointer.
      writeJson(root, CURRENT, { status: 'ROLLBACK_STARTED', previousReceiptSha: expectedReceiptSha, directory: receiptDirectory })
      const stateBytes = raw(root, 'data/ep65-flow/state.json')
      if (stateBytes !== null) {
        const state = JSON.parse(stateBytes)
        ensure(state.schema === 'ep65-flow-state/1' && state.packageSha === plan.packageSha, 'ROLLBACK_FLOW_STATE_INVALID')
        state.selection = null; state.proposals = {}
        for (const [key, entry] of Object.entries(state.replay ?? {})) if (entry.result?.selection || entry.result?.adoption) delete state.replay[key]
        writeJson(root, 'data/ep65-flow/state.json', state)
      }
      restore(root, plan, receiptDirectory)
      const result = { status: 'ROLLED_BACK', previousReceiptSha: expectedReceiptSha, directory: receiptDirectory }
      writeJson(root, `${receiptDirectory}/rollback.json`, result); writeJson(root, CURRENT, result); clean = true
      return result
    } catch (error) {
      writeJson(root, CURRENT, { status: 'RECOVERY_REQUIRED', previousReceiptSha: expectedReceiptSha, directory: receiptDirectory, error: error.message })
      throw error
    } finally { if (clean) releaseGuard({ podcastDirArg: root, episodeArg: 'ep65', token: guard.token }) }
  })
  ensure(!outcome.busy, 'PRODUCTION_LOCK_BUSY'); return outcome.value
}

// A T-1 intent is deliberately independent of any future package or candidate.
export function armEp65Comparison({ root, ownerReference, writerHostname }) {
  ensure(typeof ownerReference === 'string' && ownerReference.trim() && ownerReference.length <= 500, 'PREARM_OWNER_REFERENCE_REQUIRED')
  ensure(writerHostname === os.hostname(), 'PREARM_WRITER_HOST_MISMATCH')
  const intent = { schema: 'ep65-comparison-intent/1', episode: 'ep65', air_date: '2026-10-21', ownerReference, writerHostname, root: fs.realpathSync(root), purpose: 'HOLD_AUTOMATIC_DELIVERY_FOR_OWNER_COMPARISON' }
  const rel = 'data/ep65-flow/prearm.json'
  if (fs.existsSync(safe(root, rel))) ensure(planSha(JSON.parse(raw(root, rel))) === planSha(intent), 'PREARM_EXISTING_INTENT_PRESERVED')
  else {
    safe(root, rel); fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true, mode: 0o700 })
    fs.writeFileSync(path.join(root, rel), `${JSON.stringify(stable(intent))}\n`, { flag: 'wx', mode: 0o600 })
  }
  return { ok: true, status: 'EP65_COMPARISON_ARMED', intentSha: planSha(intent), frozenPackageCreated: false }
}
export function inspectEp65ComparisonIntent({ podcastDir, episode }) {
  if (episode !== 'ep65') return null
  const root = podcastDir
  const rel = 'data/ep65-flow/prearm.json'
  if (!fs.existsSync(safe(root, rel))) return null
  const base = { episode: 'ep65', model_calls: 0, read_only: true, recordingReady: false }
  try {
    // An observed recording marker wins even if the intent itself was damaged.
    for (const p of ['ep65/recording-binding.json', 'ep65/cowork/recording-completed.json']) if (fs.existsSync(safe(root, p))) return { ...base, status: 'RECORDED_PROTECTED', reason: 'EXISTING_RECORDING_STOP_PRECEDENCE' }
    const i = JSON.parse(raw(root, rel))
    ensure(i.schema === 'ep65-comparison-intent/1' && i.episode === 'ep65' && i.air_date === '2026-10-21' && i.root === fs.realpathSync(root) && i.writerHostname === os.hostname() && typeof i.ownerReference === 'string' && i.ownerReference.trim() && i.purpose === 'HOLD_AUTOMATIC_DELIVERY_FOR_OWNER_COMPARISON', 'PREARM_INTENT_INVALID')
    const config = raw(root, 'data/ep65-flow/config.json')
    return { ...base, status: 'WAITING_EP65_COMPARISON', intentSha: planSha(i), reason: config ? 'FLOW_OWNS_CANDIDATE_REVIEW_SELECTION_AND_ADOPTION' : 'FROZEN_PACKAGE_NOT_INITIALIZED', next_action: '保留正常author自審原件；由EP65同包比較入口取A/B、真gate及本人選稿；不自動消費A到正式頁。' }
  } catch (e) { return { ...base, status: 'EP65_COMPARISON_INTENT_BLOCKED', reason: e.message } }
}


export async function renderCandidateSectorPreview({ root, workspace, contentSha, symbols, authorize }) {
  ensure(typeof authorize === 'function' && HASH.test(contentSha), 'RENDER_AUTHORIZATION_REQUIRED')
  ensure(fs.realpathSync(workspace).startsWith(`${fs.realpathSync(root)}/data/ep65-flow/sandboxes/`), 'RENDER_ROOT_NOT_ISOLATED')
  authorize()
  const source = raw(workspace, 'ep65/sector-board.json'); ensure(source, 'RENDER_FROZEN_SECTOR_BOARD_MISSING')
  const board = JSON.parse(source)
  const displayed = [...(board.board?.strong_row_ids ?? []), ...(board.board?.weak_row_ids ?? [])]
  ensure(board.episode === 65 && Array.isArray(symbols) && symbols.length && new Set(symbols).size === symbols.length && symbols.every(x => displayed.includes(x)), 'RENDER_FOCUS_NOT_IN_FROZEN_DISPLAY')
  const runtimeRel = `data/ep65-flow/render-runtimes/${crypto.randomUUID()}`
  const runtime = path.join(root, runtimeRel)
  fs.mkdirSync(runtime, { recursive: true, mode: 0o700 })
  for (const rel of ['ep65/sector-board.json', 'ep65/audience-brief.json', 'ep65/card-verdict.json', 'ep65/draft.md']) {
    const b = raw(workspace, rel); if (b !== null) atomic(runtime, rel, b)
  }
  const codeFiles = ['gen-sector-card.mjs', 'lib/card-font-paths.mjs', 'lib/episode-artifacts.mjs', 'lib/sector-card-window.mjs']
  const pins = {}
  for (const file of codeFiles) {
    const b = raw(import.meta.dirname, file); ensure(b, 'RENDER_PRODUCER_MISSING')
    pins[file] = sha(b)
    const previous = raw(runtime, `tools/${file}`)
    ensure(previous === null || previous.equals(b), 'RENDER_PRODUCER_WORKSPACE_DRIFT')
    atomic(runtime, `tools/${file}`, b)
  }
  for (const font of ['NotoSansTC-VariableFont_wght.ttf', 'NotoSerifTC-VariableFont_wght.ttf', 'Gloock-Regular.ttf', 'IBMPlexMono-Regular.ttf', 'IBMPlexMono-Bold.ttf']) {
    const rel = `vendor/fonts/${font}`; const b = raw(path.resolve(import.meta.dirname, '..'), rel, 32 * 1024 ** 2); ensure(b, 'RENDER_FONT_MISSING')
    pins[rel] = sha(b); const previous = raw(runtime, rel, 32 * 1024 ** 2)
    ensure(previous === null || previous.equals(b), 'RENDER_FONT_WORKSPACE_DRIFT'); atomic(runtime, rel, b)
  }
  const dir = `data/ep65-flow/previews/${crypto.randomUUID()}`
  const output = path.join(root, dir, 'producer')
  const script = path.join(runtime, 'tools/gen-sector-card.mjs')
  const result = spawnSync(process.execPath, [script, '--episode', 'ep65', '--scan', path.join(runtime, 'ep65/sector-board.json'), '--out-dir', output], { cwd: runtime, shell: false, encoding: 'utf8', timeout: 120000, maxBuffer: 2 * 1024 ** 2 })
  atomic(root, `${dir}/producer.log`, `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}`)
  if (result.status !== 0 || result.error || result.signal) return { status: 'RENDER_BLOCKED', reason: 'EXISTING_SECTOR_PRODUCER_REJECTED', producerExit: result.status, directory: dir, recordingReady: false }
  authorize()
  ensure(raw(workspace, 'ep65/sector-board.json').equals(source), 'RENDER_SOURCE_DRIFT')
  for (const file of codeFiles) ensure(sha(raw(import.meta.dirname, file)) === pins[file] && sha(raw(runtime, `tools/${file}`)) === pins[file], 'RENDER_PRODUCER_CODE_DRIFT')
  const htmls = fs.readdirSync(output).filter(n => n.endsWith('.html'))
  ensure(htmls.length === 1, 'RENDER_OUTPUT_HTML_NOT_EXACT')
  const htmlPath = path.join(output, htmls[0]); raw(root, `${dir}/producer/${htmls[0]}`)
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
  let original, thumb, projection
  try {
    const context = await browser.newContext({ viewport: { width: 1200, height: 1400 }, deviceScaleFactor: 1 })
    await context.route(/^https?:/u, r => r.abort())
    const page = await context.newPage(); await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready)
    projection = await page.evaluate(selected => {
      const rows = () => [...document.querySelectorAll('.r[data-stock-id]')].map(r => ({ id: r.dataset.stockId, text: r.textContent, value: r.dataset.returnRaw, kind: r.dataset.kind }))
      const originalRows = rows()
      if (selected.some(x => !originalRows.some(r => r.id === x))) throw Error('FOCUS_ROW_NOT_RENDERED')
      for (const row of document.querySelectorAll('.r[data-stock-id]')) if (selected.includes(row.dataset.stockId)) row.style.boxShadow = 'inset 0 0 0 3px #9a6222'
      const card = document.querySelector('.card'); const label = document.createElement('div')
      label.textContent = '本人焦點預覽 · 原排名不變 · 未審'; label.style.cssText = 'position:absolute;bottom:3px;left:30px;font-size:16px;font-family:sans-serif;color:#6a4b28;z-index:30'; card.append(label)
      return { originalRows, finalRows: rows() }
    }, symbols)
    ensure(planSha(projection.originalRows) === planSha(projection.finalRows), 'RENDER_ORIGINAL_RANKS_CHANGED')
    const card = page.locator('.card'); const box = await card.boundingBox(); ensure(box?.width === 1080 && box?.height === 1080, 'RENDER_DIMENSIONS_INVALID')
    original = await card.screenshot({ animations: 'disabled' })
    await page.setViewportSize({ width: 240, height: 240 })
    await page.setContent(`<body style="margin:0"><img style="width:240px;height:240px" src="data:image/png;base64,${original.toString('base64')}">`)
    await page.locator('img').evaluate(img => img.decode()); thumb = await page.screenshot({ clip: { x: 0, y: 0, width: 240, height: 240 }, animations: 'disabled' })
  } finally { await browser.close() }
  authorize(); ensure(raw(workspace, 'ep65/sector-board.json').equals(source), 'RENDER_SOURCE_DRIFT')
  atomic(root, `${dir}/original.png`, original); atomic(root, `${dir}/thumb.png`, thumb)
  const proof = { schema: 'ep65-sector-focus-preview/1', inputContentSha: contentSha, focusSymbols: symbols, sourceSha: sha(source), producerExit: result.status, codePins: pins, runtime: runtimeRel, ...projection, originalSha: sha(original), thumbSha: sha(thumb), status: 'PREVIEW_UNREVIEWED' }
  writeJson(root, `${dir}/projection.json`, proof)
  return { status: 'PREVIEW_UNREVIEWED', directory: dir, focusSymbols: symbols, original: { bytes: original.length, sha256: sha(original) }, thumb: { bytes: thumb.length, sha256: sha(thumb) }, proofSha: planSha(proof), recordingReady: false }
}

// Wednesday scorecard keeps the existing producer, its return basis and layout QA.
// The caller prepares and authorizes the frozen candidate workspace; this returns
// a preview row for candidateContext, never a gate result or a formal card.
export async function renderCandidateWeeklyPreview({ root, workspace, contentSha, authorize, correctionSource = null }) {
  ensure(typeof authorize === 'function' && HASH.test(contentSha), 'RENDER_AUTHORIZATION_REQUIRED')
  ensure(fs.realpathSync(workspace).startsWith(`${fs.realpathSync(root)}/data/ep65-flow/sandboxes/`), 'RENDER_ROOT_NOT_ISOLATED')
  authorize()
  const sourceRel = 'ep65/weekly-scorecard-2026-10-20-data.json'
  const source = raw(workspace, sourceRel); ensure(source, 'RENDER_FROZEN_WEEKLY_SCORECARD_MISSING')
  const data = JSON.parse(source)
  ensure(data.episode === 'EP65' && data.window?.end === '2026-10-20', 'RENDER_WEEKLY_EPISODE_OR_WINDOW_INVALID')
  ensure(Array.isArray(data.rows) && data.rows.length > 0 && data.rows.every(r => /^\d{4,5}$/u.test(String(r.code))), 'RENDER_WEEKLY_ROWS_INVALID')
  const correctionRel = 'ep65/correction-display-decisions.json'
  const correction = raw(workspace, correctionRel)
  ensure(correctionSource === null
    ? correction === null
    : correctionSource.path === correctionRel && HASH.test(correctionSource.sha256 ?? '') && Number.isSafeInteger(correctionSource.bytes) && correction !== null && correction.length === correctionSource.bytes && sha(correction) === correctionSource.sha256, 'RENDER_CORRECTION_NOT_FROZEN')
  const sources = { [sourceRel]: source, [correctionRel]: correction }
  const runtimeRel = `data/ep65-flow/render-runtimes/${crypto.randomUUID()}`
  const runtime = path.join(root, runtimeRel)
  for (const [rel, b] of Object.entries(sources)) if (b !== null) atomic(runtime, rel, b)
  const codeFiles = ['gen-weekly-scorecard.mjs', 'lib/episode-artifacts.mjs', 'lib/scorecard-render.mjs', 'lib/scorecard-sources.mjs', 'lib/card-font-paths.mjs', 'lib/correction-display-decisions.mjs']
  const pins = {}
  for (const file of codeFiles) {
    const b = raw(import.meta.dirname, file); ensure(b, 'RENDER_PRODUCER_MISSING')
    pins[file] = sha(b); atomic(runtime, `tools/${file}`, b)
  }
  const fontRel = 'vendor/fonts/NotoSansTC-VariableFont_wght.ttf'
  const font = raw(path.resolve(import.meta.dirname, '..'), fontRel, 32 * 1024 ** 2); ensure(font, 'RENDER_FONT_MISSING')
  pins[fontRel] = sha(font); atomic(runtime, fontRel, font)
  const unchanged = () => {
    authorize()
    for (const [rel, b] of Object.entries(sources)) ensure(fingerprint(workspace, rel) === (b === null ? null : sha(b)), 'RENDER_SOURCE_DRIFT')
    for (const file of codeFiles) ensure(fingerprint(import.meta.dirname, file) === pins[file] && fingerprint(runtime, `tools/${file}`) === pins[file], 'RENDER_PRODUCER_CODE_DRIFT')
    ensure(sha(raw(runtime, fontRel, 32 * 1024 ** 2)) === pins[fontRel] && sha(raw(path.resolve(import.meta.dirname, '..'), fontRel, 32 * 1024 ** 2)) === pins[fontRel], 'RENDER_FONT_DRIFT')
  }
  const dir = `data/ep65-flow/previews/${crypto.randomUUID()}`
  const output = path.join(root, dir, 'producer')
  const env = { ...process.env }; delete env.PODCAST_CARD_FONT_ROOT
  const args = [path.join(runtime, 'tools/gen-weekly-scorecard.mjs'), '--episode', 'ep65', '--end', '2026-10-20', '--data-dir', path.join(runtime, 'ep65'), '--out-dir', output]
  const result = spawnSync(process.execPath, args, { cwd: runtime, env, shell: false, encoding: 'utf8', timeout: 120000, maxBuffer: 2 * 1024 ** 2 })
  atomic(root, `${dir}/producer.log`, `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}`)
  if (result.status !== 0 || result.error || result.signal) return { status: 'RENDER_BLOCKED', reason: 'EXISTING_WEEKLY_PRODUCER_REJECTED', producerExit: result.status, directory: dir, recordingReady: false }
  unchanged()
  const report = JSON.parse(result.stdout.slice(result.stdout.indexOf('{\n  "episode":')))
  ensure(report.episode === 'EP65' && report.check?.layer_overflow === 0 && report.check.footer_text_bottom_px <= report.check.bottom_safe_zone_top_px, 'RENDER_WEEKLY_QA_INVALID')
  const htmlName = 'EP65-每週對帳單-2026-10-20.html'
  const jpgName = 'EP65-每週對帳單-2026-10-20.jpg'
  ensure(fs.readdirSync(output).sort().join('\n') === [htmlName, jpgName].sort().join('\n'), 'RENDER_OUTPUT_NOT_EXACT')
  const html = raw(root, `${dir}/producer/${htmlName}`), jpg = raw(root, `${dir}/producer/${jpgName}`, 6 * 1024 ** 2)
  ensure(html && jpg && jpg[0] === 255 && jpg[1] === 216, 'RENDER_WEEKLY_OUTPUT_INVALID')
  const { chromium } = await import('playwright')
  const { playwrightLaunchOptions } = await import('./lib/episode-artifacts.mjs')
  const browser = await chromium.launch(playwrightLaunchOptions(chromium))
  let original, thumb, rows
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 })
    await page.route(/^https?:/u, r => r.abort())
    await page.goto(pathToFileURL(path.join(output, htmlName)).href, { waitUntil: 'load' })
    rows = await page.locator('.tr').evaluateAll(nodes => nodes.map(n => ({ code: n.dataset.code, cumulative: n.dataset.cum, weekly: n.dataset.week })))
    const expected = data.rows.map(r => ({ code: String(r.code), cumulative: r.cumulative.display_return_pct.toFixed(2), weekly: r.weekly.display_return_pct.toFixed(2) }))
    const sorted = rs => [...rs].sort((a, b) => a.code.localeCompare(b.code))
    ensure(planSha(sorted(rows)) === planSha(sorted(expected)), 'RENDER_WEEKLY_VALUES_CHANGED')
    // Convert the actual QA-approved JPEG, not a separate replacement layout.
    await page.setContent(`<body style="margin:0"><img src="data:image/jpeg;base64,${jpg.toString('base64')}"></body>`)
    const image = page.locator('img')
    const dimensions = await image.evaluate(async img => { await img.decode(); return [img.naturalWidth, img.naturalHeight] })
    ensure(dimensions[0] === 1080 && dimensions[1] === 1920, 'RENDER_DIMENSIONS_INVALID')
    original = await image.screenshot({ animations: 'disabled', type: 'png' })
    await image.evaluate(img => { img.style.width = '240px'; img.style.height = '427px' })
    thumb = await image.screenshot({ animations: 'disabled', type: 'png' })
  } finally { await browser.close() }
  unchanged()
  ensure(original.length <= 6 * 1024 ** 2 && thumb.length <= 6 * 1024 ** 2, 'RENDER_PREVIEW_TOO_LARGE')
  atomic(root, `${dir}/original.png`, original); atomic(root, `${dir}/thumb.png`, thumb)
  const proof = { schema: 'ep65-weekly-scorecard-preview/1', cardId: 'weekly-scorecard', inputContentSha: contentSha, sourceSha: sha(source), correctionSha: correction === null ? null : sha(correction), producerExit: result.status, codePins: pins, runtime: runtimeRel, rows, rendererCheck: report.check, producerHtmlSha: sha(html), producerJpgSha: sha(jpg), originalSha: sha(original), thumbSha: sha(thumb), status: 'PREVIEW_UNREVIEWED' }
  writeJson(root, `${dir}/projection.json`, proof)
  return { status: 'PREVIEW_UNREVIEWED', cardId: 'weekly-scorecard', directory: dir, original: { bytes: original.length, sha256: sha(original) }, thumb: { bytes: thumb.length, sha256: sha(thumb) }, proofSha: planSha(proof), recordingReady: false }
}
