#!/usr/bin/env node
// Development-only export of received originals through the existing card-kit.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { renderCardKit } from './build-card-kit.mjs'
import { checkCardKit } from './check-card-kit.mjs'
import { GENERIC_QA_FN, evaluateGeneric } from './lib/card-qa-base.mjs'
import { playwrightLaunchOptions } from './lib/episode-artifacts.mjs'
import { seriesProfileFromName, seriesHtmlFilename, seriesCardFilename } from './lib/weekly-taiwan-watch.mjs'
import { SHARED_RULES } from './lib/shared-rules.mjs'

const kit = fileURLToPath(new URL('../card-kit/', import.meta.url))
const repo = fileURLToPath(new URL('../../', import.meta.url))
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const insist = (condition, message) => { if (!condition) throw Error(message) }
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
function safePath(value) {
  const absolute = path.resolve(value)
  for (let current = absolute; ; current = path.dirname(current)) {
    insist(!fs.existsSync(current) || !fs.lstatSync(current).isSymbolicLink(), 'UNSAFE_SYMLINK')
    // existsSync returns false for a dangling symlink.
    try { insist(!fs.lstatSync(current).isSymbolicLink(), 'UNSAFE_SYMLINK') } catch (error) { if (error.code !== 'ENOENT') throw error }
    if (path.dirname(current) === current) break
  }
  return absolute
}
function regularBytes(file) {
  safePath(file)
  insist(fs.statSync(file).isFile() && fs.statSync(file).size <= 4 * 1024 * 1024, 'INPUT_NOT_BOUNDED_FILE')
  return fs.readFileSync(file)
}

export function readCardReceipt(receiptPath) {
  const receiptFile = safePath(receiptPath), raw = regularBytes(receiptFile), receipt = JSON.parse(raw)
  insist(receipt.schema === SHARED_RULES.versions.drive_card_receive && receipt.complete === true, 'CARD_RECEIPT_NOT_COMPLETE')
  insist(/^ep[1-9]\d*$/u.test(receipt.episode) && Number.isSafeInteger(receipt.revision) && receipt.revision >= 0, 'CARD_RECEIPT_IDENTITY')
  insist(Array.isArray(receipt.files) && receipt.files.length === 2
    && new Set(receipt.files.map(row => row.name)).size === 2
    && new Set(receipt.files.map(row => row.driveId)).size === 2, 'CARD_RECEIPT_FILES')
  const inputs = [], originals = {}
  for (const name of ['README.md', 'card-data.json']) {
    const row = receipt.files.find(row => row.name === name)
    insist(row && /^[A-Za-z0-9_-]+$/u.test(row.driveId) && /^[a-f0-9]{64}$/u.test(row.sha256), 'CARD_RECEIPT_FILES')
    const file = path.join(path.dirname(receiptFile), name)
    insist(row.path === file, 'CARD_RECEIPT_PATH_MISMATCH')
    const bytes = regularBytes(file)
    insist(bytes.length === row.bytes && sha(bytes) === row.sha256, 'CARD_ORIGINAL_SHA_MISMATCH')
    originals[name] = bytes
    inputs.push({ name, driveId: row.driveId, bytes: bytes.length, sha256: row.sha256 })
  }
  const data = JSON.parse(originals['card-data.json'])
  insist(data.episode === receipt.episode.toUpperCase(), 'CARD_DATA_EPISODE_MISMATCH')
  return { receipt, inputs, data, originals, receipt_sha256: sha(raw), directory: path.dirname(receiptFile) }
}

// PNG and thumbnail are decoded from the same screenshot; never recapture at 240.
const pngProbe = async base64 => {
  const image = new Image()
  image.src = 'data:image/png;base64,' + base64
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  const colors = new Map()
  for (let i = 0; i < pixels.length; i += 4) {
    const key = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]
    colors.set(key, (colors.get(key) ?? 0) + 1)
  }
  const small = document.createElement('canvas'); small.width = 240; small.height = 240
  const draw = small.getContext('2d'); draw.imageSmoothingEnabled = true; draw.imageSmoothingQuality = 'high'
  draw.drawImage(image, 0, 0, 240, 240)
  return { width: canvas.width, height: canvas.height, colors: colors.size,
    dominantShare: [...colors.values()].reduce((a, b) => Math.max(a, b), 0) / (pixels.length / 4),
    thumbnail: small.toDataURL('image/png').split(',')[1] }
}
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')

export function loadCardBaseline(series, indexPath = path.join(kit, 'cover-baselines.json')) {
  const indexRaw = regularBytes(indexPath), index = JSON.parse(indexRaw)
  insist(index.schema === 'card-kit-cover-baselines/v1' && Array.isArray(index.records), 'COVER_BASELINE_INDEX_INVALID')
  const records = index.records.filter(row => row.series === series && row.verified === true)
  insist(records.length > 0 && records.every(row => /^EP[1-9]\d*$/u.test(row.episode)), 'COVER_BASELINE_NOT_VERIFIED')
  records.sort((a, b) => Number(b.episode.slice(2)) - Number(a.episode.slice(2)))
  const selected = records[0]
  insist(records.filter(row => row.episode === selected.episode).length === 1, 'COVER_BASELINE_AMBIGUOUS')
  insist(typeof selected.file === 'string' && /^[A-Za-z0-9_-]+\.json$/u.test(selected.file), 'COVER_BASELINE_PATH_INVALID')
  const file = path.join(path.dirname(indexPath), selected.file), raw = regularBytes(file), previous = JSON.parse(raw)
  insist(sha(raw) === selected.sha256 && previous.episode === selected.episode && previous.series === series, 'COVER_BASELINE_SHA_OR_IDENTITY_MISMATCH')
  return { previous, record: selected, sourceFiles: [indexPath, file] }
}

export function hashRendererSources(extraFiles = []) {
  // Reuse the repository's import/file closure analyzer. This is a superset of
  // all local imports, including transitive imports and literal resources.
  const analyzer = path.join(repo, 'deploy/check-runtime-closure.py')
  const script = 'import importlib.util,json,pathlib,sys; root=pathlib.Path(sys.argv[1]); spec=importlib.util.spec_from_file_location("closure",sys.argv[2]); module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module); print(json.dumps(module.dependency_closure(root,["podcast/tools/render-received-cards.mjs"])))'
  const result = spawnSync('python3', ['-c', script, repo, analyzer], { encoding: 'utf8' })
  insist(result.status === 0, 'RENDERER_CLOSURE_ANALYSIS_FAILED')
  const closure = JSON.parse(result.stdout)
  insist(Array.isArray(closure.files) && closure.files.length > 0 && closure.missing.length === 0, 'RENDERER_IMPORT_MISSING')
  const paths = new Set([...closure.files.map(name => path.join(repo, name)), analyzer,
    path.join(repo, 'package.json'), path.join(repo, 'package-lock.json'), ...extraFiles,
    path.join(kit, 'card-data.schema.json'), path.join(kit, 'weekly-taiwan-watch.card-data.schema.json')])
  return { files: [...paths].sort().map(file => ({ name: path.relative(repo, file), sha256: sha(fs.readFileSync(safePath(file))) })),
    npm_and_external: closure.external, literal_data_references: closure.unresolved_code }
}

export async function renderReceivedCards({ receiptPath, outputDir, launch = () => chromium.launch(playwrightLaunchOptions(chromium)) }) {
  const source = readCardReceipt(receiptPath)
  const output = safePath(outputDir)
  insist(!fs.existsSync(output), 'OUTPUT_ALREADY_EXISTS')
  insist(!output.startsWith(source.directory + path.sep) && !source.directory.startsWith(output + path.sep)
    && output !== source.directory, 'OUTPUT_OVERLAPS_ORIGINALS')
  // One existing card-kit data object, or a lossless named envelope of them.
  const sets = Array.isArray(source.data.sets) ? source.data.sets : [source.data]
  insist(sets.every(data => data && typeof data.series === 'string'), 'CARD_DATA_UNSUPPORTED_REQUIRE_CARD_KIT_SCHEMA')
  insist(sets.length > 0 && sets.length <= 3 && new Set(sets.map(data => data.series)).size === sets.length, 'CARD_DATA_SETS_INVALID')
  const plans = sets.map(data => {
    insist(data.episode === source.receipt.episode.toUpperCase(), 'CARD_DATA_EPISODE_MISMATCH')
    const friday = data.series === '下週族群表態'
    const profile = friday ? { artifactName: '下週族群風向' } : seriesProfileFromName(data.series)
    const html = renderCardKit(data)
    const baseline = friday ? loadCardBaseline(data.series) : null
    const previous = baseline?.previous ?? { series: data.series }
    checkCardKit({ data, html, previous })
    return { data, html, profile, friday, baseline, htmlName: seriesHtmlFilename(data.episode, profile) }
  })
  const rendererClosure = hashRendererSources(plans.flatMap(plan => plan.baseline?.sourceFiles ?? []))
  fs.mkdirSync(path.dirname(output), { recursive: true })
  const stage = fs.mkdtempSync(path.join(path.dirname(output), '.received-cards-'))
  let browser
  try {
    const assets = fs.readdirSync(kit).filter(name => /\.(?:ttf|txt|cjs|js)$/u.test(name) || name === 'SOURCE.json')
    for (const name of assets) fs.copyFileSync(path.join(kit, name), path.join(stage, name))
    for (const [name, bytes] of Object.entries(source.originals)) fs.writeFileSync(path.join(stage, name), bytes, { flag: 'wx' })
    browser = await launch()
    const page = await browser.newPage({ viewport: { width: 1200, height: 1400 }, deviceScaleFactor: 1 })
    await page.route('**/*', route => {
      const url = route.request().url()
      return url.startsWith(pathToFileURL(stage + path.sep).href) || url.startsWith('data:') ? route.continue() : route.abort()
    })
    const qa = [], pictures = []
    for (const plan of plans) {
      const htmlFile = path.join(stage, plan.htmlName)
      fs.writeFileSync(htmlFile, plan.html, { flag: 'wx' })
      await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'networkidle' })
      const fonts = await page.evaluate(async () => {
        const families = ['Noto Serif TC', 'Noto Sans TC', 'Gloock', 'PlexMono', 'PlexMonoB']
        for (const family of families) for (const weight of [500, 700, 900]) await document.fonts.load(`${weight} 30px "${family}"`, document.body.innerText)
        await document.fonts.ready
        return Object.fromEntries(families.map(family => [family, [...document.fonts].some(face => face.family.replace(/["']/gu, '') === family && face.status === 'loaded')]))
      })
      insist(Object.values(fonts).every(Boolean), 'CARD_FONT_NOT_LOADED')
      insist(!(await page.locator('body').innerText()).includes('CARD_KIT_ERROR')
        && await page.locator('body').evaluate(n => getComputedStyle(n).visibility === 'visible'), 'CARD_KIT_NOT_VISIBLE')
      const measured = await page.evaluate(GENERIC_QA_FN)
      const errors = evaluateGeneric(measured, { expectSize: 1080, checkColorRhythm: true })
      insist(errors.length === 0, 'CARD_VISUAL_QA_FAILED: ' + errors.join('; '))
      const roles = await page.locator('.card').evaluateAll(nodes => nodes.map(node => node.dataset.role))
      const expected = plan.friday ? ['cover', 'opening', 'matrix', ...(plan.data.friday_carousel_variant === 'core4_plus_evidence' ? ['evidence'] : []), 'quadrants']
        : [plan.data.cover, ...plan.data.cards].map(card => card.role)
      insist(JSON.stringify(roles) === JSON.stringify(expected), 'CARD_ROLE_ORDER_MISMATCH')
      const fridayNames = { cover: '封面', opening: '上週開獎', matrix: '籌碼矩陣', evidence: '證據', quadrants: '排行' }
      for (const [index, role] of roles.entries()) {
        insist(/^[a-z0-9-]+$/u.test(role), 'CARD_ROLE_INVALID')
        const name = seriesCardFilename(plan.data.episode, index + 1, plan.friday ? fridayNames[role] : role, plan.profile)
        const raw = await page.locator('.card').nth(index).screenshot({ animations: 'disabled' })
        const info = await page.evaluate(pngProbe, raw.toString('base64'))
        insist(info.width === 1080 && info.height === 1080 && info.colors >= 64 && info.dominantShare < 0.97, 'CARD_PNG_EMPTY_OR_WRONG_SIZE')
        const thumbnail = name.replace(/\.png$/u, '-240.png')
        fs.writeFileSync(path.join(stage, name), raw, { flag: 'wx' })
        fs.writeFileSync(path.join(stage, thumbnail), Buffer.from(info.thumbnail, 'base64'), { flag: 'wx' })
        pictures.push({ name, thumbnail, role, series: plan.data.series, sha256: sha(raw) })
      }
      qa.push({ series: plan.data.series, fonts, roles, errors, width: 1080, height: 1080 })
    }
    insist(new Set(pictures.map(row => row.sha256)).size === pictures.length, 'DUPLICATE_CARD_SCREENSHOT')
    fs.writeFileSync(path.join(stage, 'index.html'), '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>圖卡候選總覽</title><style>body{background:#f4eee1;color:#23201b;font-family:sans-serif}main{display:flex;flex-wrap:wrap;gap:16px}figure{margin:0;width:240px}img{width:240px;height:240px;max-width:100%}figcaption{overflow-wrap:anywhere}</style><h1>'
      + esc(source.receipt.episode) + ' r' + source.receipt.revision + ' 圖卡候選</h1><main>'
      + pictures.map(row => `<figure><a href="${esc(row.name)}"><img src="${esc(row.thumbnail)}" alt="${esc(row.series + ' ' + row.role)}"></a><figcaption>${esc(row.series + ' ' + row.role)}</figcaption></figure>`).join('') + '</main></html>', { flag: 'wx' })
    const files = () => fs.readdirSync(stage).sort().map(name => {
      const raw = fs.readFileSync(path.join(stage, name)); return { name, bytes: raw.length, sha256: sha(raw) }
    })
    insist(rendererClosure.files.every(row => sha(fs.readFileSync(path.join(repo, row.name))) === row.sha256), 'RENDERER_SOURCE_CHANGED_DURING_EXPORT')
    const batch = { schema: 'received-card-export/v1', episode: source.receipt.episode, revision: source.receipt.revision,
      source_receipt_sha256: source.receipt_sha256, inputs: source.inputs, rendererSources: rendererClosure.files,
      rendererDependencies: rendererClosure, cover_baselines: plans.flatMap(plan => plan.baseline ? [plan.baseline.record] : []),
      scope: 'DEVELOPMENT_REPRODUCTION_ONLY', formal: false, publication: 'NOT_PROVEN',
      at: new Date().toISOString(), browser: browser.version(), qa, pictures, files: files() }
    writeJson(path.join(stage, 'batch.json'), batch)
    const zipName = `${source.receipt.episode}-cards-r${source.receipt.revision}.zip`
    const zip = spawnSync('python3', ['-c', 'import pathlib,sys,zipfile; root=pathlib.Path(sys.argv[1]); names=sorted(p.name for p in root.iterdir()); archive=zipfile.ZipFile(root/sys.argv[2],"x",zipfile.ZIP_DEFLATED); [archive.write(root/n,n) for n in names]; archive.close()', stage, zipName], { encoding: 'utf8' })
    insist(zip.status === 0, 'ZIP_EXPORT_FAILED')
    const receipt = { ...batch, files: files(), archive: zipName }
    writeJson(path.join(stage, 'receipt.json'), receipt)
    fs.renameSync(stage, output)
    return { status: 'EXPORTED', path: output, receipt: path.join(output, 'receipt.json'), cards: pictures.length }
  } finally {
    try { if (browser) await browser.close() } finally { if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true, force: true }) }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { receipt: { type: 'string' }, out: { type: 'string' } } })
    insist(values.receipt && values.out, 'Require --receipt CARD-RECEIPT.json --out NEW-OUTPUT-DIRECTORY')
    console.log(JSON.stringify(await renderReceivedCards({ receiptPath: values.receipt, outputDir: values.out })))
  } catch (error) { console.error(error.message); process.exitCode = 2 }
}
