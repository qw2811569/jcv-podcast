import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import Ajv from 'ajv'
import { chromium } from 'playwright'
import { conceptAnchorsForSvg, deriveChainHotspots } from './visual-geometry.mjs'
import { assertWithdrawPolicy, approvedExitSurfaceCopy, assertExitSurfaceCopy } from './tests/withdraw-policy.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.join(root, 'data')
const chainsDir = path.join(dataDir, 'chains')
const researchDir = path.join(root, 'research', 'monthly-revenue-cohort')
const publicResearchFiles = [
  'README.md',
  'public-conclusions.md',
  'run-manifest.json',
  'run.mjs',
  'spec.json',
  'summary.json',
  'verify.mjs',
].map((name) => path.join(researchDir, name))
const qaDir = path.join(root, 'qa')
const qaManifestPath = path.join(qaDir, 'manifest.json')
const updateQaManifest = process.env.UPDATE_QA_MANIFEST === '1'
const verifyGeometryOnly = process.env.VERIFY_GEOMETRY_ONLY === '1'
const rasterContentThresholds = Object.freeze({
  sampleSize: 64,
  paper: [210, 179, 157],
  paperDistance: 28,
  minimumInkRatio: .08,
  minimumLuminanceRange: 36,
  minimumLuminanceStdDev: 10,
  minimumToneBins: 4,
})
const readJSON = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const overview = readJSON(path.join(dataDir, 'overview.json'))
overview.valuation_lesson = readJSON(path.join(dataDir, 'valuation.json'))
const schema = readJSON(path.join(dataDir, 'chain.schema.json'))
const palette = new Set(['#17161C', '#5C3B2B', '#B46240', '#6A6C72', '#D2B39D'])
const checkpointMonths = new Set(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02'])
const hardCheckpointMonths = new Map([
  ['ai-server:2317', '2026-11'],
  ['ai-server:2382', '2026-11'],
  ['ai-server:6669', '2026-11'],
  ['hbm:MU', '2026-09'],
  ['heavy-electrical:1519', '2026-11'],
  ['heavy-electrical:1513', '2026-11'],
  ['heavy-electrical:1503', '2026-11'],
  ['pcb-ccl:2383', '2026-11'],
  ['pcb-ccl:6274', '2026-11'],
  ['pcb-ccl:6213', '2026-11'],
])
const cssNamedColors = new Set(`
  aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood
  cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray
  darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen
  darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue
  firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew
  hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
  lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray
  lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid
  mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream
  mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen
  paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown
  royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow
  springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen
`.trim().split(/\s+/))

function fail(message) {
  throw new Error(message)
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

function listFiles(target) {
  const stat = fs.statSync(target)
  if (stat.isFile()) return [target]
  return fs.readdirSync(target, { withFileTypes: true })
    .flatMap((entry) => listFiles(path.join(target, entry.name)))
}

function hashEntries(files) {
  const entries = files
    .map((file) => ({ path: path.relative(root, file), sha256: sha256File(file) }))
    .sort((a, b) => a.path.localeCompare(b.path, 'en'))
  const treeSha256 = crypto.createHash('sha256')
    .update(entries.map((entry) => `${entry.sha256}  ${entry.path}\n`).join(''))
    .digest('hex')
  return { treeSha256, entries }
}

function qaSourceState() {
  const roots = [
    'index.html',
    'course-plan.md',
    'worksheets.md',
    'DESIGN.md',
    'build-data.mjs',
    'visual-geometry.mjs',
    'verify.mjs',
    'verify-trade-numberline.mjs',
    'verify-wave-timeline.mjs',
    'verify-course-teaching.mjs',
    'verify-valuation.mjs',
    'research/valuation-rulers',
    'tests',
    'assets',
    'data',
    'sources/source-packet.generated.md',
    ...publicResearchFiles.map((file) => path.relative(root, file)),
  ].map((relative) => path.join(root, relative))
  return hashEntries(roots.flatMap(listFiles))
}

function qaScreenshotState() {
  const names = [
    'classroom.png',
    'desktop-competition.png',
    'desktop-panel.png',
    'desktop-top.png',
    'desktop-warm.png',
    'desktop.png',
    'mobile-competition.png',
    'mobile-panel.png',
    'mobile.png',
    'tablet.png',
    'visual-main-desktop.png',
    'visual-main-mobile.png',
    'visual-ai-server-desktop.png',
    'visual-ai-server-mobile.png',
    'visual-advanced-packaging-desktop.png',
    'visual-advanced-packaging-mobile.png',
    'visual-hbm-desktop.png',
    'visual-hbm-mobile.png',
    'visual-pcb-ccl-desktop.png',
    'visual-pcb-ccl-mobile.png',
    'visual-heavy-electrical-desktop.png',
    'visual-heavy-electrical-mobile.png',
    'visual-two-nanometer-desktop.png',
    'visual-two-nanometer-mobile.png',
  ]
  const files = names.map((name) => path.join(qaDir, name))
  for (const file of files) assert.ok(fs.existsSync(file), `QA screenshot missing: ${path.basename(file)}`)
  return hashEntries(files)
}

function readQaManifest() {
  if (!fs.existsSync(qaManifestPath)) return null
  return readJSON(qaManifestPath)
}

function validateQaManifestPreflight() {
  const existing = readQaManifest()
  if (updateQaManifest) return existing
  assert.ok(existing, 'qa/manifest.json missing; run UPDATE_QA_MANIFEST=1 node verify.mjs once, then rerun normally')
  const source = qaSourceState()
  assert.equal(existing.source_tree_sha256, source.treeSha256, 'QA source tree changed after its screenshots; refresh with UPDATE_QA_MANIFEST=1 node verify.mjs, then rerun normally')
  assert.deepEqual(existing.source_files, source.entries, 'QA source manifest entries drift')
  return existing
}

function finalizeQaManifest(existing) {
  const source = qaSourceState()
  const screenshots = qaScreenshotState()
  const manifest = {
    schema_version: 1,
    source_tree_sha256: source.treeSha256,
    screenshot_tree_sha256: screenshots.treeSha256,
    source_files: source.entries,
    screenshots: screenshots.entries,
  }
  if (updateQaManifest) {
    const temporary = `${qaManifestPath}.${process.pid}.tmp`
    fs.writeFileSync(temporary, `${JSON.stringify(manifest, null, 2)}\n`)
    fs.renameSync(temporary, qaManifestPath)
  } else {
    assert.deepEqual(manifest, existing, 'QA screenshots or source bytes differ from qa/manifest.json')
  }
  return manifest
}

function validateISODate(value, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(`${label}: date must be YYYY-MM-DD`)
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) fail(`${label}: invalid date ${value}`)
}

function validatePaletteFiles() {
  const files = [
    path.join(root, 'index.html'),
    path.join(root, 'assets', 'industry-map.css'),
    path.join(root, 'assets', 'wave-timeline.css'),
    path.join(root, 'assets', 'industry-map.js'),
    path.join(root, 'assets', 'industry-data.generated.js'),
    path.join(dataDir, 'overview.json'),
    ...fs.readdirSync(chainsDir).filter((name) => name.endsWith('.json')).map((name) => path.join(chainsDir, name)),
    ...fs.readdirSync(path.join(root, 'assets', 'visuals')).filter((name) => name.endsWith('.svg')).map((name) => path.join(root, 'assets', 'visuals', name)),
  ]
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8')
    const colors = [...source.matchAll(/(?<!&)#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![0-9a-f])/gi)]
    for (const match of colors) {
      const color = match[0]
      assert.equal(color.length, 7, `${path.relative(root, file)}: use a six-digit locked palette token, received ${color}`)
      const researchPaper = ['wave-timeline.css', 'industry-map.css'].includes(path.basename(file)) && color.toUpperCase() === '#F7F5F2'
      assert.ok(palette.has(color.toUpperCase()) || researchPaper, `${path.relative(root, file)}: color ${color} is outside the locked palette (research desks may use neutral paper)`)
    }
    assert.doesNotMatch(source, /\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|light-dark)\s*\(/i, `${path.relative(root, file)}: functional colors bypass the locked palette`)

    const colorDeclarations = source.matchAll(/(?:^|[;{])\s*[-\w]+\s*:\s*([^;{}]+)/gim)
    for (const declaration of colorDeclarations) {
      const bareTokens = declaration[1].match(/(?<![-\w])[a-z]+(?![-\w])/gi) ?? []
      const named = bareTokens.find((token) => cssNamedColors.has(token.toLowerCase()))
      assert.equal(named, undefined, `${path.relative(root, file)}: named color ${named} bypasses the locked palette`)
    }
    if (file.endsWith('.svg')) {
      assert.doesNotMatch(source, /<(?:text|foreignObject|image)\b/i, `${path.relative(root, file)}: SVG must remain label-free and self-contained`)
      assert.match(source, /viewBox="0 0 800 800"/, `${path.relative(root, file)}: SVG viewBox drift`)
      for (const arrow of source.matchAll(/<path\b([^>]*\bmarker-end\s*=\s*["'][^"']+["'][^>]*)>/gi)) {
        assert.match(arrow[1], /\bdata-flow\s*=\s*["'][^"']+["']/i, `${path.relative(root, file)}: every arrow needs data-flow`)
        assert.match(arrow[1], /\bdata-from\s*=\s*["'][^"']+["']/i, `${path.relative(root, file)}: every arrow needs data-from`)
        assert.match(arrow[1], /\bdata-to\s*=\s*["'][^"']+["']/i, `${path.relative(root, file)}: every arrow needs data-to`)
      }
      for (const attribute of source.matchAll(/\b(?:fill|stroke|stop-color|flood-color|lighting-color)\s*=\s*["']([^"']+)["']/gi)) {
        const named = attribute[1].match(/[a-z]+/gi)?.find((token) => cssNamedColors.has(token.toLowerCase()))
        assert.equal(named, undefined, `${path.relative(root, file)}: SVG attribute color ${named} bypasses the locked palette`)
      }
    }
  }
}

function hasCycle(nodes, edges) {
  const next = new Map(nodes.map((node) => [node.id, []]))
  const indegree = new Map(nodes.map((node) => [node.id, 0]))
  for (const edge of edges) {
    next.get(edge.from).push(edge.to)
    indegree.set(edge.to, indegree.get(edge.to) + 1)
  }
  const queue = [...indegree].filter(([, count]) => count === 0).map(([id]) => id)
  let visited = 0
  while (queue.length) {
    const id = queue.shift()
    visited += 1
    for (const target of next.get(id)) {
      indegree.set(target, indegree.get(target) - 1)
      if (indegree.get(target) === 0) queue.push(target)
    }
  }
  return visited !== nodes.length
}

function isWeaklyConnected(nodes, edges) {
  if (!nodes.length) return false
  const neighbors = new Map(nodes.map((node) => [node.id, new Set()]))
  for (const edge of edges) {
    neighbors.get(edge.from).add(edge.to)
    neighbors.get(edge.to).add(edge.from)
  }
  const seen = new Set([nodes[0].id])
  const queue = [nodes[0].id]
  while (queue.length) {
    const id = queue.shift()
    for (const next of neighbors.get(id)) {
      if (seen.has(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return seen.size === nodes.length
}

function hasEdge(edges, from, to, edgeKind) {
  return edges.some((edge) => edge.from === from && edge.to === to && edge.edge_kind === edgeKind)
}

function validateCourseMaterials() {
  const shared = path.resolve(root, '../../lecture/新手投資講座/分享教材')
  const observer = fs.readFileSync(path.join(shared, 'market-observer.html'), 'utf8')
  const afterClass = fs.readFileSync(path.join(shared, 'after-class.html'), 'utf8')
  const hub = fs.readFileSync(path.join(shared, 'course-hub.html'), 'utf8')
  const lessonSource = fs.readFileSync(path.resolve(shared, '../課堂主稿.json'), 'utf8')
  const lessonBuilder = fs.readFileSync(path.resolve(shared, '../build-course-materials.mjs'), 'utf8')
  const versionStart = observer.indexOf('id="version-delta"')
  assert.ok(versionStart >= 0, 'observer version section missing')
  const versionDelta = observer.slice(versionStart, observer.indexOf('</section>', versionStart))
  assert.match(versionDelta, /同一把尺，名單為什麼變了？/, 'observer must explain score revisions')
  assert.match(versionDelta, /聯茂[\s\S]*?66[\s\S]*?76[\s\S]*?估值 \+4 分 · Q4 催化 \+6 分/, 'observer must show the computed 聯茂 revision')
  assert.match(versionDelta, /智邦[\s\S]*?56[\s\S]*?42[\s\S]*?Q4 催化 -14 分/, 'observer must show the computed 智邦 revision')
  assert.match(versionDelta, /南亞[\s\S]*?10[\s\S]*?66[\s\S]*?轉 \+20 分 · 缺 \+8 分 · 漲 \+14 分 · Q4 催化 \+14 分/, 'observer must explain every 南亞 score change')
  assert.match(afterClass, /id="version-note"[\s\S]*?9\/16 收盤計分[\s\S]*?9\/18 估值試算[\s\S]*?南亞補進轉機與缺貨及漲價的原件[\s\S]*?第四季事件重新審核/, 'after-class entry must distinguish classroom and observer versions')
  assert.doesNotMatch(afterClass, /此頁不含後續追加研究/, 'after-class must not describe the current observer as an old snapshot')
  assert.doesNotMatch(afterClass, /最新優先|最新評分|目前優先/, 'historical classroom ranking must not be called current')
  const staleRanking = /(?:目前|現在|現行|最新|正式)[^。？！\n]{0,100}(?:聯茂\s*66\s*分|智邦\s*56\s*分|四個優先方向|研究總分54分|優先名單中並列第3|研究優先是)/
  const plainRankingText = value => value.replace(/<[^>]*>/g, '')
  assert.doesNotMatch(plainRankingText(afterClass), staleRanking, 'historical classroom ranking must carry its 9/16 date')
  assert.match(hub, /href="market-observer.html"[^>]*><div class="tag">08 · 全市場產業地圖/, 'hub direction-score card must open the updated observer')
  assert.doesNotMatch(hub, /最新優先|智邦56分/, 'hub must not duplicate a frozen ranking as the latest')
  assert.doesNotMatch(lessonSource, /此頁不含後續追加研究|最新優先|最新評分|目前優先/, 'lesson source must not regenerate stale ranking labels')
  assert.doesNotMatch(plainRankingText(lessonSource), staleRanking, 'lesson source must not regenerate an undated current ranking')
  assert.match(lessonBuilder, /const versionNote=.*id="version-note"/, 'lesson builder must generate the version note')
  const coursePlan = fs.readFileSync(path.join(root, 'course-plan.md'), 'utf8')
  const worksheets = fs.readFileSync(path.join(root, 'worksheets.md'), 'utf8')
  const courseModules = coursePlan.split(/^## 模組/m).slice(1)
  const worksheetModules = worksheets.split(/^## 模組/m).slice(1)
  assert.equal(courseModules.length, 6, 'course plan must contain six modules')
  assert.equal(worksheetModules.length, 6, 'worksheets must contain six modules')
  assert.match(coursePlan, /教師備課與每月延伸素材/, 'six chains must be positioned as extension material')
  const lecture = coursePlan.split(/^## 90 分鐘主時程/m)[1]?.split(/^## /m)[0]
  assert.ok(lecture, '90-minute primary lecture schedule missing')
  const ranges = [...lecture.matchAll(/^\| (\d+)–(\d+) \|/gm)].map((match) => [Number(match[1]), Number(match[2])])
  assert.equal(ranges.length, 9, 'nine segments including Q&A and closing')
  assert.deepEqual(ranges[0], [0,15], 'approved 15-minute game')
  assert.deepEqual(ranges.at(-1), [85,90], 'protect five-minute closing')
  ranges.forEach(([start,end],i)=>{ assert.ok(end>start); assert.equal(start,i ? ranges[i-1][1] : 0, 'contiguous schedule') })
  assert.equal(ranges.reduce((sum, [start, end]) => sum + end - start, 0), 90, 'lecture includes teaching, demo, Q&A and conversion within 90 minutes')
  for (const [index, module] of courseModules.entries()) {
    assert.doesNotMatch(module, /\*\*時間：55 分鐘\*\*/, `extension ${index + 1}: old primary class duration must not return`)
    assert.match(module, /學習目標/, `extension ${index + 1}: keep learning objectives`)
    assert.match(module, /課堂練習|可抽用的練習素材/, `extension ${index + 1}: keep deep exercise`)
  }

  for (const [index, module] of worksheetModules.entries()) {
    assert.match(module, /教學假設，非真實公司/, `worksheet module ${index + 1}: hypothetical-data warning`)
    assert.match(module, /### 解題示範/, `worksheet module ${index + 1}: worked example`)
    assert.match(module, /### 可遷移練習/, `worksheet module ${index + 1}: transfer exercise`)
  }
  for (const label of ['直接採購／付款', '實物流', '規格回推', '終端需求']) {
    assert.ok(coursePlan.includes(label), `course plan: missing Chinese relation label ${label}`)
    assert.ok(worksheets.includes(label), `worksheets: missing Chinese relation label ${label}`)
  }
  assert.match(coursePlan, /E1｜可確認[\s\S]*E4｜錯誤跳躍/, 'course plan: evidence ladder E1-E4')
  assert.match(worksheets, /同一筆錢只記一次/, 'worksheets: count-once exercise in Chinese')

  for (const [label, material] of [['course plan', coursePlan], ['worksheets', worksheets]]) {
    assert.match(
      material,
      /85,178[\s\S]*82,937[\s\S]*78,413/,
      `${label}: full-period 5D/20D/60D eligibility denominators`,
    )
    assert.match(
      material,
      /13,438[\s\S]*12,377[\s\S]*11,208/,
      `${label}: checkpoint-year-2025+ holdout effect denominators`,
    )
    assert.match(
      material,
      /(?:不是|非)[^\n。]{0,24}效果分母/u,
      `${label}: full-period eligibility must be labelled as not the effect denominator`,
    )
    assert.match(
      material,
      /效果只[^\n。]{0,80}(?:checkpoint year >= 2025|2025\+)[^\n。]{0,24}holdout/iu,
      `${label}: published effects must be limited to the 2025+ holdout`,
    )
  }
}

function validatePackagedResources() {
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  const packagedResources = [
    'course-plan.md',
    'worksheets.md',
    'sources/source-packet.generated.md',
    'DESIGN.md',
    'research/monthly-revenue-cohort/README.md',
  ]
  for (const resource of packagedResources) {
    assert.ok(fs.existsSync(path.join(root, resource)), `packaged resource missing: ${resource}`)
    assert.match(index, new RegExp(`href=["']${resource.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`), `index must link packaged resource: ${resource}`)
  }
  assert.doesNotMatch(index, /href=["']\.\.\//, 'index must not link outside the immutable release directory')
}

function assertExactKeys(value, expected, label) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), `${label}: must be an object`)
  assert.deepEqual(Object.keys(value).sort(), [...expected].sort(), `${label}: contract keys drift`)
}

function assertNonEmptyString(value, label) {
  assert.equal(typeof value, 'string', `${label}: must be a string`)
  assert.ok(value.trim().length > 0, `${label}: must not be empty`)
}

function validateYearMonth(value, label) {
  assert.match(value, /^\d{4}-(?:0[1-9]|1[0-2])$/, `${label}: month must be YYYY-MM`)
}

function validateReceiptCalendar(chainIds) {
  const calendar = overview.receipt_calendar
  assertExactKeys(calendar, ['as_of', 'title', 'scope', 'horizon', 'activation_gate', 'source_ids', 'months', 'sources'], 'receipt_calendar')
  assert.equal(calendar.as_of, overview.as_of, 'receipt calendar cutoff must match overview')
  assertNonEmptyString(calendar.title, 'receipt_calendar.title')
  assertNonEmptyString(calendar.scope, 'receipt_calendar.scope')
  assert.match(calendar.title, /月份不是買點.*收據.*截止表/, 'receipt calendar must state that a month is not a buy point')
  assert.match(calendar.scope, /每條鏈每個月.*代表性 checkpoint.*並非完整事件清單/su, 'receipt calendar scope must disclose its one-representative-checkpoint selection rule')
  assert.match(calendar.scope, /(?:MOPS|月營收)[\s\S]*IR|IR[\s\S]*(?:MOPS|月營收)/u, 'receipt calendar scope must keep ongoing MOPS/monthly-revenue and IR tracking visible')

  assertExactKeys(calendar.horizon, ['start', 'end'], 'receipt_calendar.horizon')
  validateYearMonth(calendar.horizon.start, 'receipt_calendar.horizon.start')
  validateYearMonth(calendar.horizon.end, 'receipt_calendar.horizon.end')
  assert.deepEqual(calendar.horizon, { start: '2026-08', end: '2027-02' }, 'receipt calendar horizon drift')

  const gate = calendar.activation_gate
  assertExactKeys(gate, ['status', 'label', 'rule', 'unavailable_policy', 'method_note'], 'receipt_calendar.activation_gate')
  assert.equal(gate.status, 'not-evaluated', 'activation gate cannot imply live market data was evaluated')
  for (const key of ['label', 'rule', 'unavailable_policy', 'method_note']) assertNonEmptyString(gate[key], `receipt_calendar.activation_gate.${key}`)
  assert.match(gate.rule, /20 日均線/, 'activation gate: price trend rule')
  assert.match(gate.rule, /相對 0050 報酬大於 0/, 'activation gate: fixed benchmark rule')
  assert.match(gate.rule, /近 5 日成交值中位數高於此前 20 日中位數/, 'activation gate: fixed turnover rule')
  assert.match(gate.rule, /同一產業層至少 2 檔且超過半數/, 'activation gate: same-layer breadth rule')
  assert.match(gate.rule, /外資或投信近 5 日淨買超為正/, 'activation gate: positioning rule')
  assert.match(gate.unavailable_policy, /缺漏.*尚未啟動/, 'activation gate: missing data must fail closed')
  assert.match(gate.method_note, /事件後第一個完整交易日/, 'activation gate: untimed events must wait for the next complete session')

  const calendarSources = new Map()
  for (const source of calendar.sources) {
    assertExactKeys(source, ['id', 'organization', 'title', 'url', 'published_on', 'accessed_on', 'tier'], `receipt_calendar.source.${source.id ?? 'unknown'}`)
    assertNonEmptyString(source.id, 'receipt_calendar.source.id')
    assert.ok(!calendarSources.has(source.id), `receipt calendar: duplicate source ${source.id}`)
    calendarSources.set(source.id, source)
    assertNonEmptyString(source.organization, `receipt_calendar.${source.id}.organization`)
    assertNonEmptyString(source.title, `receipt_calendar.${source.id}.title`)
    assert.match(source.url, /^https:\/\//, `receipt_calendar.${source.id}: source must use https`)
    assert.ok(['authority', 'primary'].includes(source.tier), `receipt_calendar.${source.id}: only official or first-party sources are allowed`)
    validateISODate(source.accessed_on, `receipt_calendar.${source.id}.accessed_on`)
    assert.ok(source.accessed_on <= overview.as_of, `receipt_calendar.${source.id}: accessed after cutoff`)
    if (source.published_on) {
      validateISODate(source.published_on, `receipt_calendar.${source.id}.published_on`)
      assert.ok(source.published_on <= source.accessed_on, `receipt_calendar.${source.id}: publication after access`)
    }
  }
  assert.equal(calendarSources.size, 20, 'receipt calendar must retain the twenty audited official sources')
  assert.equal(new Set(calendar.source_ids).size, calendar.source_ids.length, 'receipt calendar source_ids must be unique')
  assert.deepEqual([...calendar.source_ids].sort(), [...calendarSources.keys()].sort(), 'receipt calendar source registry drift')

  const confirmedDueDates = new Map([
    ['tsmc-financial-calendar-20260902', new Set(['2026-09-10', '2026-10-08', '2026-11-10', '2026-12-10', '2027-01-08'])],
    ['broadcom-q3fy26-date', new Set(['2026-09-02'])],
    ['micron-q4fy26-date', new Set(['2026-09-30'])],
    ['ocp-apac-2026', new Set(['2026-08-11'])],
    ['semicon-taiwan-2026', new Set(['2026-08-31', '2026-09-02'])],
    ['ocp-global-2026', new Set(['2026-10-12'])],
    ['sc26-program', new Set(['2026-11-15'])],
    ['ces-2027-dates', new Set(['2027-01-06'])],
    ['ocp-diw-2027', new Set(['2027-02-03'])],
    ['dgpa-2027-calendar', new Set(['2027-02-04'])],
    ['nvidia-q2fy27-release', new Set(['2026-08-26'])],
  ])
  const expectedMonths = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']
  const expectedRoles = ['partially-settled', 'live-checkpoint', 'future-window', 'future-window', 'future-window', 'future-window', 'future-window']
  assert.deepEqual(calendar.months.map((month) => month.month), expectedMonths, 'receipt calendar months must be continuous and ordered')
  assert.deepEqual(calendar.months.map((month) => month.role), expectedRoles, 'receipt calendar roles must follow the 2026-09-02 cutoff')
  assert.match(calendar.months[0].label, /部分結清/, '2026-08 is only partially settled at the cutoff')

  const expectedMonthKeys = ['month', 'label', 'role', 'market_is_pricing', 'why_now', 'entries']
  const expectedEntryKeys = ['chain_id', 'title', 'certainty', 'cadence', 'ladder_stage', 'due_on', 'due_rule', 'receipt', 'upgrade_if', 'withdraw_if', 'consistent_with_chain_wave', 'divergence_reason', 'why_this_month', 'source_ids', 'no_receipt_reason']
  const allowedCertainties = new Set(['confirmed-event', 'rule-window', 'undetermined'])
  const allowedCadences = new Set(['monthly', 'quarterly', 'project-milestone', 'annual-event', 'annual-backlog'])
  const ladderStages = new Set(overview.validation_ladder.map((item) => item.stage))
  const usedSourceIds = new Set()
  const operationalCopy = [gate.rule, gate.unavailable_policy, gate.method_note]

  for (const [monthIndex, month] of calendar.months.entries()) {
    assertExactKeys(month, expectedMonthKeys, `receipt_calendar.months.${monthIndex}`)
    validateYearMonth(month.month, `receipt_calendar.months.${monthIndex}.month`)
    for (const key of ['label', 'market_is_pricing', 'why_now']) assertNonEmptyString(month[key], `receipt_calendar.${month.month}.${key}`)
    assert.equal(month.entries.length, chainIds.size, `receipt_calendar.${month.month}: exactly one entry per chain`)
    assert.deepEqual([...month.entries.map((entry) => entry.chain_id)].sort(), [...chainIds].sort(), `receipt_calendar.${month.month}: every chain must appear exactly once`)
    operationalCopy.push(month.market_is_pricing, month.why_now)

    for (const [entryIndex, entry] of month.entries.entries()) {
      const label = `receipt_calendar.${month.month}.entries.${entryIndex}`
      assertExactKeys(entry, expectedEntryKeys, label)
      assert.ok(chainIds.has(entry.chain_id), `${label}: unknown chain_id=${entry.chain_id}`)
      assertNonEmptyString(entry.title, `${label}.title`)
      assertNonEmptyString(entry.why_this_month, `${label}.why_this_month`)
      assert.ok(allowedCertainties.has(entry.certainty), `${label}: unknown certainty=${entry.certainty}`)
      assert.ok(allowedCadences.has(entry.cadence), `${label}: unknown cadence=${entry.cadence}`)
      assert.equal(typeof entry.consistent_with_chain_wave, 'boolean', `${label}: consistent_with_chain_wave must be boolean`)
      assert.ok(Array.isArray(entry.source_ids), `${label}: source_ids must be an array`)
      assert.equal(new Set(entry.source_ids).size, entry.source_ids.length, `${label}: duplicate source_ids`)
      for (const sourceId of entry.source_ids) {
        assert.ok(calendarSources.has(sourceId), `${label}: missing calendar source ${sourceId}`)
        usedSourceIds.add(sourceId)
      }

      const isNoReceipt = entry.no_receipt_reason !== null
      if (isNoReceipt) {
        assertNonEmptyString(entry.no_receipt_reason, `${label}.no_receipt_reason`)
        assert.equal(entry.certainty, 'undetermined', `${label}: no-receipt entry must be undetermined`)
        for (const key of ['ladder_stage', 'due_on', 'due_rule', 'receipt', 'upgrade_if', 'withdraw_if']) assert.equal(entry[key], null, `${label}.${key}: no-receipt placeholder cannot invent a receipt`)
        assert.deepEqual(entry.source_ids, [], `${label}: no-receipt placeholder cannot cite an unrelated event`)
      } else {
        assert.equal(entry.no_receipt_reason, null, `${label}.no_receipt_reason`)
        assert.ok(ladderStages.has(entry.ladder_stage), `${label}: ladder_stage must resolve to validation_ladder`)
        for (const key of ['receipt', 'upgrade_if', 'withdraw_if']) assertNonEmptyString(entry[key], `${label}.${key}`)
        assert.match(entry.upgrade_if, /^僅用於升級研究：/, `${label}: receipt can only upgrade research, not instruct a trade`)
        assertWithdrawPolicy(entry.withdraw_if, label)
        if (entry.certainty === 'confirmed-event') {
          validateISODate(entry.due_on, `${label}.due_on`)
          assert.equal(entry.due_on.slice(0, 7), month.month, `${label}: confirmed due date must fall inside its month`)
          assert.equal(entry.due_rule, null, `${label}: confirmed event must not carry a fallback due rule`)
          assert.ok(entry.source_ids.length > 0, `${label}: confirmed date requires an official source`)
          assert.ok(
            entry.source_ids.some((sourceId) => confirmedDueDates.get(sourceId)?.has(entry.due_on)),
            `${label}: no cited official source supports confirmed due_on=${entry.due_on}`,
          )
        } else {
          assert.equal(entry.due_on, null, `${label}: only confirmed-event may carry due_on`)
          assertNonEmptyString(entry.due_rule, `${label}.due_rule`)
        }
        if (month.role === 'future-window') assertNonEmptyString(entry.withdraw_if, `${label}: future receipt requires withdraw_if`)
      }

      if (entry.consistent_with_chain_wave) assert.equal(entry.divergence_reason, null, `${label}: consistent entry must not invent a divergence`)
      else assertNonEmptyString(entry.divergence_reason, `${label}: divergence reason is required`)
      operationalCopy.push(
        entry.receipt,
        entry.upgrade_if,
        entry.withdraw_if,
        entry.divergence_reason,
        entry.why_this_month,
        entry.no_receipt_reason,
        entry.due_rule,
      )
    }
  }

  const entryByKey = new Map(calendar.months.flatMap((month) => month.entries.map((entry) => [`${month.month}:${entry.chain_id}`, entry])))
  const requireEntry = (month, chainId) => {
    const entry = entryByKey.get(`${month}:${chainId}`)
    assert.ok(entry, `receipt calendar: missing ${month}:${chainId}`)
    return entry
  }

  const broadcom = requireEntry('2026-09', 'ai-server')
  assert.equal(broadcom.certainty, 'confirmed-event', 'Broadcom FY2026 Q3 must remain a confirmed event')
  assert.equal(broadcom.due_on, '2026-09-02', 'Broadcom FY2026 Q3 official US date')
  assert.equal(broadcom.consistent_with_chain_wave, false, 'Broadcom is a cross-market proxy, not a Taiwan ODM chain receipt')
  assert.deepEqual(broadcom.source_ids, ['broadcom-q3fy26-date'], 'Broadcom date must retain its first-party source')
  assert.match(`${broadcom.title} ${broadcom.why_this_month}`, /美股盤後|after.{0,8}close/iu, 'Broadcom checkpoint must disclose after-close timing')
  assert.match(broadcom.why_this_month, /2026-09-02\(Wed\)[\s\S]*2026-09-03\(Thu\) 05:00/u, 'Broadcom checkpoint must show both complete US and Taiwan timestamps')
  assert.match(broadcom.why_this_month, /不是 2026-09-02\(Wed\) 台股盤中可讀訊號/u, 'Broadcom checkpoint must not be presented as a same-session Taiwan signal')

  const heavyAugust = requireEntry('2026-08', 'heavy-electrical')
  const heavyFebruary = requireEntry('2027-02', 'heavy-electrical')
  for (const [label, entry] of [['2026-08 heavy electrical', heavyAugust], ['2027-02 heavy electrical', heavyFebruary]]) {
    assert.equal(entry.certainty, 'rule-window', `${label}: monthly disclosure is a rule window`)
    assert.equal(entry.cadence, 'monthly', `${label}: cadence`)
    assert.equal(entry.ladder_stage, 2, `${label}: company-level receipt stage`)
    assert.equal(entry.due_on, null, `${label}: individual MOPS date is not pre-announced`)
    assert.equal(entry.consistent_with_chain_wave, true, `${label}: this is a chain-level monthly receipt`)
    assert.equal(entry.no_receipt_reason, null, `${label}: must not regress to a blank placeholder`)
  }
  assert.deepEqual(heavyAugust.source_ids, ['fsc-reporting-rule'], '2026-08 heavy electrical source boundary')
  assert.deepEqual(heavyFebruary.source_ids, ['fsc-reporting-rule', 'dgpa-2027-calendar'], '2027-02 heavy electrical reporting and holiday sources')
  assert.match(heavyFebruary.why_this_month, /須等 3 月合併一至二月/u, '2027-02 heavy electrical must defer the Lunar-New-Year-noisy trend judgment')

  const hbmOctober = requireEntry('2026-10', 'hbm')
  const hbmJanuary = requireEntry('2027-01', 'hbm')
  const expectedHbmWindows = [
    ['2026-10 HBM', hbmOctober, ['skhynix-q3-2023-window', 'skhynix-q3-2024-window', 'skhynix-q3-2025-window', 'samsung-ir-events-20260902', 'samsung-earnings-20260902']],
    ['2027-01 HBM', hbmJanuary, ['skhynix-q4-2023-window', 'skhynix-q4-2024-window', 'skhynix-q4-2025-window', 'samsung-ir-events-20260902', 'samsung-earnings-20260902']],
  ]
  for (const [label, entry, expectedSources] of expectedHbmWindows) {
    assert.equal(entry.certainty, 'rule-window', `${label}: historical cadence is only a rule window`)
    assert.equal(entry.cadence, 'quarterly', `${label}: cadence`)
    assert.equal(entry.ladder_stage, 3, `${label}: financial receipt stage`)
    assert.equal(entry.due_on, null, `${label}: no unannounced exact date`)
    assert.equal(entry.consistent_with_chain_wave, true, `${label}: supplier financials are a chain-level receipt`)
    assert.deepEqual(entry.source_ids, expectedSources, `${label}: exact first-party cadence evidence`)
    assert.match(entry.due_rule, /公司慣例窗口.*不是法定期限或官方已公告日期/su, `${label}: must not imply an official or legal due date`)
    assert.match(entry.why_this_month, /截至 2026 年 9 月 2 日確切日期仍未公告/u, `${label}: as-of uncertainty must stay visible`)
  }

  for (const month of ['2026-11', '2026-12', '2027-02']) {
    const entry = requireEntry(month, 'hbm')
    assert.equal(entry.certainty, 'undetermined', `${month} HBM: blank remains undetermined`)
    assertNonEmptyString(entry.no_receipt_reason, `${month} HBM: blank reason`)
    assert.deepEqual(entry.source_ids, [], `${month} HBM: blank cannot borrow cadence sources`)
    assert.match(`${entry.title} ${entry.why_this_month} ${entry.no_receipt_reason}`, /不另排|避免重複|不得在兩個月重複計算/u, `${month} HBM: blank must explain non-duplication`)
  }
  assert.match(`${requireEntry('2026-11', 'hbm').why_this_month} ${requireEntry('2027-02', 'hbm').why_this_month}`, /撤銷[\s\S]*移到[\s\S]*撤銷[\s\S]*移到/u, 'HBM cadence windows must move, rather than duplicate, if official dates shift month')

  assert.deepEqual([...usedSourceIds].sort(), [...calendarSources.keys()].sort(), 'receipt calendar: every registered source must support at least one entry')
  const prohibitedAdvice = /買點|必漲|保證|一定會|目標價|建議買進|逢低/u
  for (const [index, value] of operationalCopy.filter((item) => typeof item === 'string').entries()) {
    assert.doesNotMatch(value, prohibitedAdvice, `receipt calendar operational copy ${index}: must not become a trading instruction`)
    assert.doesNotMatch(value, /本月只有|本月沒有(?:任何|到期)?收據/u, `receipt calendar operational copy ${index}: must not claim the representative checkpoint is an exhaustive event list`)
  }
  const calendarRenderer = fs.readFileSync(path.join(root, 'assets', 'industry-map.js'), 'utf8')
  assert.doesNotMatch(calendarRenderer, /本月只有|本月沒有(?:任何|到期)?收據/u, 'calendar renderer must not generate an exhaustive chain-month claim')

  const research = overview.research_status
  assertExactKeys(research, ['status', 'title', 'public_conclusion', 'study', 'horizons', 'counter_evidence', 'limits', 'data_sources', 'reviewed_by', 'reviewed_on'], 'research_status')
  assert.equal(research.status, 'descriptive-only', 'historical study may be published only as a descriptive stress test')
  assertExactKeys(research.study, ['study_id', 'as_of', 'method_status', 'thesis_status', 'universe', 'benchmark', 'sample_window', 'method', 'spec_sha256', 'summary_sha256', 'manifest_sha256', 'artifact_href'], 'research_status.study')
  assert.equal(research.study.study_id, 'tw-full-market-monthly-revenue-wave-stress-test-v2', 'public study id drift')
  assert.equal(research.study.method_status, 'GO-DESCRIPTIVE-ONLY', 'method status must not become strategy approval')
  assert.equal(research.study.thesis_status, 'NOT-EVALUATED-AS-BINARY-TRADING-THESIS', 'binary trading thesis must remain unevaluated')
  assert.equal(research.study.benchmark, 'TaiwanStockTotalReturnIndex / TAIEX', 'research benchmark drift')
  assert.equal(research.study.sample_window, '樣本營收期自 2023-01 起；5／20／60 sessions 的完整路徑最晚分別到 2026-07／2026-06／2026-04。2026-08 至 2027-02 是前瞻重驗排程，不是歷史命中月份。', 'research history/forward-calendar boundary drift')
  assert.equal(research.study.artifact_href, 'research/monthly-revenue-cohort/README.md', 'public research route drift')
  assert.match(research.study.method, /2025\+.*holdout|holdout.*2025\+/iu, 'research method must label the published effects as checkpoint-year-2025+ holdout')
  validateISODate(research.study.as_of, 'research_status.study.as_of')
  assert.ok(research.study.as_of < overview.as_of, 'research data cutoff must precede the page review cutoff')
  const researchSpec = readJSON(path.join(researchDir, 'spec.json'))
  const researchSummary = readJSON(path.join(researchDir, 'summary.json'))
  const researchManifest = readJSON(path.join(researchDir, 'run-manifest.json'))
  assert.equal(researchSpec.study_id, research.study.study_id, 'public study id must match frozen spec')
  assert.equal(researchSummary.study_id, research.study.study_id, 'public study id must match summary')
  assert.equal(researchSummary.status.method_status, research.study.method_status, 'public method status must match summary')
  assert.equal(researchSummary.status.thesis_status, research.study.thesis_status, 'public thesis status must match summary')
  assert.equal(research.study.spec_sha256, sha256File(path.join(researchDir, 'spec.json')), 'public spec hash mismatch')
  assert.equal(research.study.summary_sha256, sha256File(path.join(researchDir, 'summary.json')), 'public summary hash mismatch')
  assert.equal(research.study.manifest_sha256, sha256File(path.join(researchDir, 'run-manifest.json')), 'public manifest hash mismatch')
  assert.equal(researchManifest.spec_sha256, research.study.spec_sha256, 'manifest spec hash mismatch')
  assert.deepEqual(research.horizons.map((item) => item.sessions), [5, 20, 60], 'research horizons must show every predeclared window')
  const oneMonthHoldout = researchSummary.receipt_increment.revenue_yoy_acceleration_1m_positive.holdout.taiex_total_return
  const threeMonthHoldout = researchSummary.receipt_increment.revenue_yoy_acceleration_3m_ma_positive.holdout.taiex_total_return
  for (const horizon of research.horizons) {
    assertExactKeys(horizon, ['sessions', 'n_dates', 'n_obs', 'unique_stocks', 'holdout_n_obs', 'one_month', 'three_month'], `research_status.horizon.${horizon.sessions}`)
    assertExactKeys(horizon.one_month, ['paired_difference_pp', 'positive_date_rate_pct', 'paired_dates'], `research_status.horizon.${horizon.sessions}.one_month`)
    assertExactKeys(horizon.three_month, ['paired_difference_pp', 'positive_date_rate_pct', 'paired_dates'], `research_status.horizon.${horizon.sessions}.three_month`)
    const key = String(horizon.sessions)
    const sample = researchSummary.sample.horizon_counts[key]
    assert.ok(Number.isSafeInteger(horizon.holdout_n_obs) && horizon.holdout_n_obs > 0, `${key}D holdout observation count must be a positive integer`)
    assert.equal(horizon.n_dates, sample.unique_checkpoint_dates, `${key}D checkpoint count must match summary`)
    assert.equal(horizon.n_obs, sample.eligible, `${key}D observation count must match summary`)
    assert.equal(horizon.unique_stocks, sample.unique_eligible_stocks, `${key}D stock count must match summary`)
    const oneMonthHoldoutNObs = oneMonthHoldout[key].n_obs_receipt_positive + oneMonthHoldout[key].n_obs_receipt_nonpositive
    const threeMonthHoldoutNObs = threeMonthHoldout[key].n_obs_receipt_positive + threeMonthHoldout[key].n_obs_receipt_nonpositive
    assert.equal(oneMonthHoldoutNObs, threeMonthHoldoutNObs, `${key}D holdout stock-month denominator must agree across the co-primary 1M and 3M receipt definitions`)
    assert.equal(horizon.holdout_n_obs, oneMonthHoldoutNObs, `${key}D published holdout observation count must match positive + nonpositive summary cells`)
    assert.equal(horizon.one_month.paired_difference_pp, oneMonthHoldout[key].paired_date_median_difference_pct, `${key}D 1M paired difference drift`)
    assert.equal(horizon.one_month.positive_date_rate_pct, oneMonthHoldout[key].paired_date_positive_rate_pct, `${key}D 1M positive-date rate drift`)
    assert.equal(horizon.one_month.paired_dates, oneMonthHoldout[key].n_dates, `${key}D 1M paired-date count drift`)
    assert.equal(horizon.three_month.paired_difference_pp, threeMonthHoldout[key].paired_date_median_difference_pct, `${key}D 3M paired difference drift`)
    assert.equal(horizon.three_month.positive_date_rate_pct, threeMonthHoldout[key].paired_date_positive_rate_pct, `${key}D 3M positive-date rate drift`)
    assert.equal(horizon.three_month.paired_dates, threeMonthHoldout[key].n_dates, `${key}D 3M paired-date count drift`)
  }
  assert.equal(research.counter_evidence.length, 3, 'research status must show positive-difference counter-evidence and the superseded v1')
  assert.equal(research.limits.length, 3, 'research status must retain three public method limits')
  assert.deepEqual(research.data_sources.map((item) => item.dataset), ['TaiwanStockMonthRevenue', 'TaiwanStockPriceAdj', 'TaiwanStockTotalReturnIndex / TAIEX'], 'public datasets drift')
  for (const [index, source] of research.data_sources.entries()) {
    assertExactKeys(source, ['dataset', 'url'], `research_status.data_sources.${index}`)
    assert.match(source.url, /^https:\/\//, `research_status.data_sources.${index}: official documentation must use https`)
  }
  assert.ok(
    [['Codex'], ['Codex', 'Claude']].some((allowed) => JSON.stringify(research.reviewed_by) === JSON.stringify(allowed)),
    'research_status.reviewed_by must be exactly ["Codex"] while review is pending or ["Codex","Claude"] after named sign-off',
  )
  validateISODate(research.reviewed_on, 'research_status.reviewed_on')
  assert.equal(research.reviewed_on, overview.as_of, 'research review date must match the overview cutoff')
  assert.match(research.public_conclusion, /2025\+.*holdout|holdout.*2025\+/iu, 'public conclusion must label the published effects as checkpoint-year-2025+ holdout')
  assert.match(research.public_conclusion, /只檢查台股公司層月營收 checkpoint/u, 'research conclusion must state its narrow timing scope')
  assert.match(research.public_conclusion, /不驗證產業歸因.*展會或季報 timing.*不替跨市場 HBM.*2026-08 至 2027-02.*先後序背書/su, 'research conclusion must not imply validation of the whole receipt clock')
  assert.match(research.public_conclusion, /小幅方向差/, 'research status must describe the limited positive paired difference')
  assert.match(research.public_conclusion, /20 日.*未優於.*中位數/, 'research status must show the negative cross-sectional counter-evidence')
  assert.match(research.public_conclusion, /不能單獨授權進場或加碼/, 'research status must reject a trading authorization')
  assert.match(research.counter_evidence[0], /-0\.1764%.*47\.4%/, '1M counter-evidence drift')
  assert.match(research.counter_evidence[1], /-0\.0419%.*47\.4%/, '3M counter-evidence drift')
  assert.match(research.counter_evidence[2], /v1.*60-session.*否決/s, 'superseded v1 must remain visible as method-failure evidence')
  assert.doesNotMatch(JSON.stringify(research), /歷史證明|發布後會漲|可直接執行|策略通過/u, 'descriptive study must not become a causal or executable return claim')
  assert.equal(Object.hasOwn(overview, 'history_stress_test'), false, 'historical study must remain inside the reviewed research_status contract')
}

function validateData() {
  validateISODate(overview.as_of, 'overview.as_of')
  assert.equal(overview.as_of, '2026-09-02', 'overview cutoff drift')
  assert.equal(overview.schema_version, 1, 'overview schema_version')
  assert.equal(overview.chain_files.length, 6, 'exactly six chain files')
  assert.deepEqual(Object.keys(overview.edge_legend).sort(), ['demand', 'physical', 'purchase', 'specification'])
  assert.ok(overview.market_breadth, 'market breadth module is required')
  validateISODate(overview.market_breadth.as_of, 'overview.market_breadth.as_of')
  assert.equal(overview.market_breadth.as_of, overview.as_of, 'market breadth cutoff must match overview')
  assert.equal(overview.market_breadth.filter_steps.length, 5, 'market breadth must retain five research gates')
  assert.equal(overview.market_breadth.rivers.length, 6, 'market breadth must retain six non-chip or mixed budget rivers')
  assert.deepEqual(
    overview.market_breadth.rivers.map((river) => river.id),
    ['grid', 'chemicals', 'defense', 'robotics', 'shipping', 'biomed'],
    'market breadth river order drift',
  )
  const breadthSources = new Map()
  for (const source of overview.market_breadth.sources) {
    assert.ok(!breadthSources.has(source.id), `market breadth: duplicate source ${source.id}`)
    breadthSources.set(source.id, source)
    assert.match(source.url, /^https:\/\//, `market breadth.${source.id}: source must use https`)
    validateISODate(source.accessed_on, `market breadth.${source.id}.accessed_on`)
    if (source.published_on) validateISODate(source.published_on, `market breadth.${source.id}.published_on`)
  }
  const breadthUsedSourceIds = new Set(overview.market_breadth.market_signal_source_ids)
  for (const river of overview.market_breadth.rivers) {
    for (const sourceId of river.source_ids) breadthUsedSourceIds.add(sourceId)
  }
  for (const sourceId of breadthUsedSourceIds) assert.ok(breadthSources.has(sourceId), `market breadth: missing source ${sourceId}`)
  for (const sourceId of breadthSources.keys()) assert.ok(breadthUsedSourceIds.has(sourceId), `market breadth: unused source ${sourceId}`)

  const schemaForAjv6 = structuredClone(schema)
  delete schemaForAjv6.$schema
  const ajv = new Ajv({ allErrors: true, strict: false, validateFormats: false })
  const validate = ajv.compile(schemaForAjv6)
  const chains = overview.chain_files.map((filename) => {
    const file = path.join(chainsDir, filename)
    assert.ok(fs.existsSync(file), `missing ${filename}`)
    const chain = readJSON(file)
    if (!validate(chain)) fail(`${filename}: schema failed\n${ajv.errorsText(validate.errors, { separator: '\n' })}`)
    assert.equal(`${chain.id}.json`, filename, `${filename}: id must match filename`)
    return chain
  })

  assert.deepEqual(chains.map((chain) => chain.series_order), [1, 2, 3, 4, 5, 6], 'course order must be 1..6')
  assert.equal(chains[0].id, 'ai-server', 'course must begin with the whole AI server system')
  const chainIds = new Set(chains.map((chain) => chain.id))
  const renderAssets = new Set()
  validateReceiptCalendar(chainIds)
  const calendarChainMonths = new Set(
    overview.receipt_calendar.months.flatMap((month) => month.entries.map((entry) => `${entry.chain_id}:${month.month}`)),
  )

  assert.deepEqual(
    overview.price_framework.fundamental_drivers.map((driver) => driver.id),
    ['volume', 'price', 'mix', 'share', 'utilization', 'policy-capex'],
    'fundamental engines must preserve the signed six-engine framework',
  )
  assert.deepEqual(
    overview.price_framework.price_layer.map((driver) => driver.id),
    ['expectation-gap', 'valuation', 'positioning'],
    'price layer must remain separate from fundamentals',
  )
  assert.match(overview.price_framework.receipt_bridge, /財報.*收據/, 'financials must be labelled as receipts')

  for (const edge of overview.global_edges) {
    assert.ok(chainIds.has(edge.from), `global edge missing from=${edge.from}`)
    assert.ok(chainIds.has(edge.to), `global edge missing to=${edge.to}`)
    assert.ok(overview.edge_legend[edge.edge_kind], `unknown global edge_kind=${edge.edge_kind}`)
  }

  for (const chain of chains) {
    validateISODate(chain.as_of, `${chain.id}.as_of`)
    assert.ok(chain.as_of <= overview.as_of, `${chain.id}: as_of after overview cutoff`)
    assert.ok(palette.has(chain.theme.accent.toUpperCase()), `${chain.id}: accent outside locked palette`)
    assert.equal(chain.theme.accent.toUpperCase(), '#B46240', `${chain.id}: chain accent must use the common Maui signal`)
    const sources = new Map()
    for (const source of chain.sources) {
      assert.ok(!sources.has(source.id), `${chain.id}: duplicate source ${source.id}`)
      sources.set(source.id, source)
      assert.ok(/^https:\/\//.test(source.url), `${chain.id}.${source.id}: source must use https`)
      validateISODate(source.accessed_on, `${chain.id}.${source.id}.accessed_on`)
      assert.ok(source.accessed_on <= overview.as_of, `${chain.id}.${source.id}: accessed after cutoff`)
      if (source.published_on) {
        validateISODate(source.published_on, `${chain.id}.${source.id}.published_on`)
        assert.ok(source.published_on <= source.accessed_on, `${chain.id}.${source.id}: publication after access`)
      }
    }

    const citedGroups = [
      ...chain.current_claims.map((item) => [`claim:${item.id}`, item.source_ids]),
      ...chain.competition.members.map((item) => [`competition:${item.ticker}`, item.source_ids]),
      ...chain.examples.map((item) => [`example:${item.name}`, item.source_ids]),
      ['teaching', chain.teaching.source_ids],
    ]
    for (const [label, ids] of citedGroups) {
      for (const id of ids) assert.ok(sources.has(id), `${chain.id}.${label}: missing source ${id}`)
    }
    const usedSourceIds = new Set(citedGroups.flatMap(([, ids]) => ids))
    for (const sourceId of sources.keys()) assert.ok(usedSourceIds.has(sourceId), `${chain.id}: unused source ${sourceId}`)

    assert.notEqual(
      chain.teaching.economics.buyer.trim(),
      chain.teaching.economics.end_demand.trim(),
      `${chain.id}: direct payer and end demand must not be copied as the same answer`,
    )

    assert.deepEqual(chain.competition.members.map((member) => member.order), [1, 2, 3], `${chain.id}: competition order must be 1..3`)
    assert.equal(new Set(chain.competition.members.map((member) => member.ticker)).size, 3, `${chain.id}: competition tickers must be unique`)
    assert.match(chain.competition.ranking_rule, /不是|不代表|不等於|不可/, `${chain.id}: competition board must disclaim return or market-share ranking`)
    if (chain.competition.mode === 'role-map') assert.equal(chain.competition.display_order, 'seat', `${chain.id}: a cross-layer role map cannot display rank numbers`)

    const nodeIds = new Set()
    for (const node of chain.flow.nodes) {
      assert.ok(!nodeIds.has(node.id), `${chain.id}: duplicate node ${node.id}`)
      nodeIds.add(node.id)
    }
    for (const member of chain.competition.members) {
      const memberKey = `${chain.id}:${member.ticker}`
      for (const nodeId of member.node_ids) {
        assert.ok(nodeIds.has(nodeId), `${memberKey}: competition member references missing node ${nodeId}`)
      }
      const expectedCheckpointMonth = hardCheckpointMonths.get(memberKey) ?? null
      assert.equal(
        member.next_checkpoint_month,
        expectedCheckpointMonth,
        `${memberKey}: checkpoint month must follow the audited company-to-wave mapping`,
      )
      if (member.next_checkpoint_month === null) {
        assert.match(
          member.next_checkpoint_label,
          /日期待官方 IR|期間窗/,
          `${memberKey}: an unbound checkpoint must disclose either the pending IR date or an explicit period window`,
        )
      } else {
        assert.ok(checkpointMonths.has(member.next_checkpoint_month), `${memberKey}: checkpoint month falls outside the seven-month course clock`)
        assert.ok(
          calendarChainMonths.has(`${chain.id}:${member.next_checkpoint_month}`),
          `${memberKey}: checkpoint month has no matching chain receipt-calendar cell`,
        )
      }
    }
    assert.ok(chain.visual, `${chain.id}: visual explainer is required`)
    const visualAsset = path.join(root, chain.visual.asset)
    assert.ok(fs.existsSync(visualAsset), `${chain.id}: missing visual asset ${chain.visual.asset}`)
    const renderAsset = path.join(root, chain.visual.render_asset)
    assert.ok(fs.existsSync(renderAsset), `${chain.id}: missing rendered visual ${chain.visual.render_asset}`)
    assert.equal(path.parse(chain.visual.asset).name, path.parse(chain.visual.render_asset).name, `${chain.id}: render asset must share the geometry SVG basename`)
    assert.match(path.extname(chain.visual.render_asset), /^\.(?:png|webp)$/i, `${chain.id}: render asset must be PNG or WebP`)
    assert.ok(!renderAssets.has(chain.visual.render_asset), `${chain.id}: duplicate render asset ${chain.visual.render_asset}`)
    renderAssets.add(chain.visual.render_asset)
    const svgSource = fs.readFileSync(visualAsset, 'utf8')
    const conceptAnchors = conceptAnchorsForSvg(svgSource, chain.id)
    const derivedLayers = deriveChainHotspots(root, chain)
    const visualLayerIds = new Set()
    for (const [index, layer] of chain.visual.layers.entries()) {
      assert.ok(!visualLayerIds.has(layer.id), `${chain.id}: duplicate visual layer ${layer.id}`)
      visualLayerIds.add(layer.id)
      assert.ok(conceptAnchors.has(layer.id), `${chain.id}.${layer.id}: missing visual geometry anchor`)
      const drift = Math.hypot(
        layer.hotspot.x - derivedLayers[index].hotspot.x,
        layer.hotspot.y - derivedLayers[index].hotspot.y,
      )
      assert.ok(drift <= 2, `${chain.id}.${layer.id}: hotspot drift ${drift.toFixed(2)} percentage points exceeds 2; regenerate from SVG geometry`)
      for (const nodeId of layer.node_ids) assert.ok(nodeIds.has(nodeId), `${chain.id}.${layer.id}: visual layer references missing node ${nodeId}`)
    }
    if (chain.id === 'pcb-ccl') {
      const nodeClaims = chain.visual.layers.flatMap((layer) => layer.node_ids)
      assert.deepEqual(
        [...nodeClaims].sort(),
        [...nodeIds].sort(),
        'pcb-ccl: six visual layers must claim the six flow nodes exactly once; do not double-count the IC-substrate layer',
      )
      const layerSubjects = chain.visual.layers.map((layer) => layer.label.split(/[：／]/u)[0].trim())
      assert.equal(
        new Set(layerSubjects).size,
        layerSubjects.length,
        'pcb-ccl: visual layer subjects must remain distinct; the IC-substrate process and chip-package endpoint cannot share a label',
      )
      for (const [subjectIndex, subject] of layerSubjects.entries()) {
        for (const [labelIndex, layer] of chain.visual.layers.entries()) {
          if (subjectIndex === labelIndex) continue
          assert.equal(
            layer.label.includes(subject),
            false,
            `pcb-ccl: visual layer subject "${subject}" cannot be reused inside another layer label "${layer.label}"`,
          )
        }
      }
    }
    for (const edge of chain.flow.edges) {
      assert.ok(nodeIds.has(edge.from), `${chain.id}: dangling from ${edge.from}`)
      assert.ok(nodeIds.has(edge.to), `${chain.id}: dangling to ${edge.to}`)
      assert.notEqual(edge.from, edge.to, `${chain.id}: self edge ${edge.from}`)
      assert.ok(overview.edge_legend[edge.edge_kind], `${chain.id}: unknown edge_kind ${edge.edge_kind}`)
    }
    assert.equal(hasCycle(chain.flow.nodes, chain.flow.edges), false, `${chain.id}: flow must be a DAG`)
    assert.equal(isWeaklyConnected(chain.flow.nodes, chain.flow.edges), true, `${chain.id}: every flow node must connect to the teaching graph`)

    for (const claim of chain.current_claims) {
      validateISODate(claim.as_of, `${chain.id}.${claim.id}.as_of`)
      assert.ok(claim.as_of <= overview.as_of, `${chain.id}.${claim.id}: claim after cutoff`)
      assert.equal(claim.kind === 'fact', claim.status === 'verified', `${chain.id}.${claim.id}: fact/status mismatch`)
      if (/\bFY\d{4}\b/.test(claim.text)) assert.match(claim.text, /日曆/, `${chain.id}.${claim.id}: fiscal year must include calendar-period translation`)
      if (claim.kind === 'fact') {
        const cited = claim.source_ids.map((id) => sources.get(id))
        const published = cited.filter((source) => source.published_on)
        if (published.length) {
          assert.ok(published.some((source) => source.published_on === claim.as_of), `${chain.id}.${claim.id}: fact as_of must match a cited publication date`)
        } else {
          assert.ok(cited.some((source) => source.accessed_on === claim.as_of), `${chain.id}.${claim.id}: undated fact as_of must match source access date`)
        }
      }
    }
  }

  const criticalSourceMetadata = {
    'nvidia-q2fy27-release': { title: 'NVIDIA Announces Financial Results for Second Quarter Fiscal 2027', publishedOn: '2026-08-26' },
    'tsmc-symposium-2026': { title: 'TSMC Debuts A13 Technology at 2026 North America Technology Symposium', publishedOn: '2026-04-23' },
    'micron-q3fy26-release': { title: 'Micron Technology, Inc. Reports Record Results for the Third Quarter of Fiscal 2026', publishedOn: '2026-06-24' },
    'micron-q3fy26': { title: 'Fiscal Q3 2026 Prepared Remarks', publishedOn: '2026-06-24', url: 'https://s25.q4cdn.com/621799436/files/doc_financials/2026/q3/Q3-FY26-Prepared-Remarks.pdf' },
    'nittobo-ir-2025': { title: 'Integrated Report 2025', publishedOn: '2025-09-30' },
    'daja-annual-2025': { title: '114 年年報', publishedOn: '2026-06-16', url: 'https://www.yhmco.com.tw/investor/shareholder/115/114-annual-report.pdf' },
  }
  for (const chain of chains) {
    for (const source of chain.sources) {
      const expected = criticalSourceMetadata[source.id]
      if (!expected) continue
      assert.equal(source.title, expected.title, `${source.id}: audited title drift`)
      assert.equal(source.published_on, expected.publishedOn, `${source.id}: audited publication date drift`)
      if (expected.url) assert.equal(source.url, expected.url, `${source.id}: audited URL drift`)
    }
  }

  const requireChainEdge = (chainId, from, to, edgeKind) => {
    const chain = chains.find((item) => item.id === chainId)
    assert.ok(hasEdge(chain.flow.edges, from, to, edgeKind), `${chainId}: required ${edgeKind} edge ${from}->${to}`)
  }
  requireChainEdge('ai-server', 'cloud-buyer', 'accelerator-platform', 'purchase')
  requireChainEdge('ai-server', 'accelerator-platform', 'odm-jdm', 'physical')
  requireChainEdge('advanced-packaging', 'compute-dies', 'cowos-path', 'physical')
  requireChainEdge('advanced-packaging', 'soic-path', 'cowos-path', 'physical')
  requireChainEdge('advanced-packaging', 'soic-path', 'package-platform', 'physical')
  requireChainEdge('hbm', 'tsv-stack', 'hbm-test', 'physical')
  requireChainEdge('heavy-electrical', 'substation', 'data-center-load', 'physical')
  assert.ok(hasEdge(overview.global_edges, 'pcb-ccl', 'advanced-packaging', 'physical'), 'global graph: IC substrate must enter advanced packaging')

  const n2 = chains.find((chain) => chain.id === 'two-nanometer')
  assert.match(n2.visual.title, /2\s*nm.*節點名/i, 'N2 visual title must state that 2nm is a node name')
  assert.match(n2.visual.caption, /2\s*nm.*製程節點名稱/i, 'N2 visual caption must state that 2nm is a process-node name')
  assert.match(n2.visual.caption, /不是.*(?:零件|線寬|尺寸).*2\s*奈米/i, 'N2 visual caption must reject the literal two-nanometer-width reading')
  const competitionByChain = new Map(chains.map((chain) => [chain.id, chain.competition]))
  assert.deepEqual(competitionByChain.get('ai-server').members.map((member) => member.ticker), ['2317', '2382', '6669'], 'AI server: three platform anchors drift')
  assert.equal(competitionByChain.get('advanced-packaging').mode, 'role-map', 'advanced packaging: foundry and OSAT must remain a role map')
  assert.deepEqual(competitionByChain.get('hbm').members.map((member) => member.ticker), ['000660.KS', 'MU', '005930.KS'], 'HBM: only direct global suppliers belong in the competitive set')
  assert.equal(competitionByChain.get('hbm').mode, 'peer-set', 'HBM: direct suppliers must remain a peer set')
  assert.deepEqual(competitionByChain.get('pcb-ccl').members.map((member) => member.ticker), ['2383', '6274', '6213'], 'PCB/CCL: Taiwan CCL research set drift')
  assert.equal(competitionByChain.get('heavy-electrical').mode, 'role-map', 'heavy electrical: cross-category companies must not become a total-market ranking')
  assert.deepEqual(competitionByChain.get('two-nanometer').members.map((member) => member.ticker), ['2330', '005930.KS', 'INTC'], 'N2: compare direct foundry platforms, not ecosystem suppliers')
  assert.deepEqual(chains.filter((chain) => chain.competition.display_order === 'rank').map((chain) => chain.id), ['pcb-ccl'], 'only the selected CCL revenue set has a common ranked metric')
  assert.equal(competitionByChain.get('ai-server').members.find((member) => member.ticker === '2382').receipt_stage, 'qualification', 'Quanta: company sales cannot become an AI-server shipment receipt')
  assert.equal(competitionByChain.get('two-nanometer').members.find((member) => member.ticker === '005930.KS').receipt_stage, 'qualification', 'Samsung 2nm engagements are not orders or capacity receipts')
  assert.deepEqual(
    competitionByChain.get('ai-server').members.map((member) => member.next_checkpoint_month),
    ['2026-11', '2026-11', '2026-11'],
    'AI server: Taiwan Q3 receipts must map to the November statutory window',
  )
  assert.deepEqual(
    competitionByChain.get('pcb-ccl').members.map((member) => member.next_checkpoint_month),
    ['2026-11', '2026-11', '2026-11'],
    'PCB/CCL: Taiwan Q3 receipts must map to the November statutory window',
  )
  assert.deepEqual(
    competitionByChain.get('heavy-electrical').members.map((member) => member.next_checkpoint_month),
    ['2026-11', '2026-11', '2026-11'],
    'heavy electrical: Taiwan Q3 receipts must map to the November statutory window',
  )
  const micronCheckpoint = competitionByChain.get('hbm').members.find((member) => member.ticker === 'MU')
  assert.equal(micronCheckpoint.next_checkpoint_month, '2026-09', 'Micron: official FY2026 Q4 earnings must map to September')
  assert.match(micronCheckpoint.next_checkpoint_label, /2026-09-30.*官方財報/, 'Micron: retain the official FY2026 Q4 earnings date')
  const receiptBasisStage = {
    qualification: 'qualification',
    'orders-capacity': 'orders-capacity',
    'product-shipment': 'shipments-revenue',
    'topic-revenue': 'shipments-revenue',
    'company-revenue': 'shipments-revenue',
    'topic-profit-cash': 'profit-cash',
    'company-profit-cash': 'profit-cash',
  }
  for (const chain of chains) {
    if (chain.competition.display_order === 'rank') {
      assert.ok(chain.competition.ranking_metric, `${chain.id}: ranked set requires a metric`)
      validateISODate(chain.competition.ranking_metric.period_end, `${chain.id}.competition.ranking_metric.period_end`)
      assert.ok(chain.competition.ranking_metric.period_end <= overview.as_of, `${chain.id}: ranking period exceeds cutoff`)
      const values = chain.competition.members.map((member) => member.ranking_value)
      assert.ok(values.every(Number.isFinite), `${chain.id}: every ranked member requires a numeric value`)
      const expected = [...values].sort((left, right) => chain.competition.ranking_metric.direction === 'desc' ? right - left : left - right)
      assert.deepEqual(values, expected, `${chain.id}: member order must be calculated from the common metric`)
    } else {
      assert.equal(chain.competition.ranking_metric, undefined, `${chain.id}: research seats must not carry a ranking metric`)
      assert.ok(chain.competition.members.every((member) => member.ranking_value === undefined), `${chain.id}: research seats must not carry ranking values`)
    }
    for (const member of chain.competition.members) {
      assert.equal(member.receipt_stage, receiptBasisStage[member.receipt_basis], `${chain.id}.${member.ticker}: receipt basis/stage mismatch`)
      if (member.receipt_basis === 'product-shipment') {
        assert.match(member.receipt_subject, /產品級|平台級/, `${chain.id}.${member.ticker}: product shipment needs a product/platform subject`)
        assert.match(member.receipt_subject, /出貨|量產|放量|shipment/i, `${chain.id}.${member.ticker}: product shipment needs an actual shipment or production receipt`)
      }
      if (member.receipt_basis === 'topic-revenue') {
        assert.match(member.receipt_subject, /營收|revenue/i, `${chain.id}.${member.ticker}: topic revenue needs identifiable revenue language`)
        assert.doesNotMatch(member.receipt_subject, /未拆.{0,12}(?:營收|revenue)|(?:營收|revenue).{0,12}未拆/i, `${chain.id}.${member.ticker}: unsegmented revenue cannot be labelled topic revenue`)
      }
      if (member.receipt_basis === 'company-revenue' || member.receipt_basis === 'company-profit-cash') {
        assert.match(member.receipt_subject, /公司級/, `${chain.id}.${member.ticker}: company-level basis must name its scope`)
      }
    }
    const publicCompetitionCopy = JSON.stringify(chain.competition)
    assert.doesNotMatch(publicCompetitionCopy, /必漲|一定會漲|穩賺|不賠|保證(?:獲利|報酬)|翻倍|飆股|下一波就是|必然接棒|才買|現在押|下一棒|接棒|閉著眼睛買|(?:回檔|逢低).{0,8}(?:買|接)|(?:買進|加碼|上車|梭哈)(?:時機|機會)?|行情才剛起漲|資格／預期波|訂單／產能波|出貨／營收波|獲利／現金波/, `${chain.id}: competition copy must not turn evidence stages into trading instructions`)
  }
  assert.deepEqual(competitionByChain.get('pcb-ccl').members.map((member) => member.ranking_value), [47275, 14301, 11530], 'PCB/CCL: audited 2026Q2 revenue values drift')
  const daja = n2.examples.find((item) => item.ticker === '2221')
  assert.equal(daja.evidence_state, 'mapping-pending', '大甲 N2 mapping must stay pending')
  assert.match(daja.caveat, /未證明特定 N2 訂單/, '大甲 caveat must state the missing N2 evidence')
  assert.match(n2.teaching.glossary.find((item) => item.term === 'N2').dont_confuse, /氮氣/, 'N2 nitrogen ambiguity must be explicit')
  assert.doesNotMatch(daja.role, /閥件/, '大甲 role must not add an unaudited valve product')
  assert.match(daja.role, /映射待驗/, '大甲 role must visibly retain the pending N2 mapping')
  assert.doesNotMatch(daja.role, /已確認|直接受惠|取得.*(?:N2|2 ?奈米)|(?:N2|2 ?奈米).*訂單/, '大甲 role must not assert a verified N2 order or direct benefit')
  const dajaExamples = chains.flatMap((chain) => chain.examples.filter((item) => item.ticker === '2221'))
  assert.ok(dajaExamples.length >= 1, '大甲 mapping example must remain present')
  for (const example of dajaExamples) {
    assert.equal(example.evidence_state, 'mapping-pending', '大甲 must remain mapping-pending in every chain')
    assert.deepEqual(example.source_ids, ['daja-annual-2025'], '大甲 mapping must cite its audited annual report')
  }

  const aiServer = chains.find((chain) => chain.id === 'ai-server')
  const wistron = aiServer.examples.find((item) => item.ticker === '3231')
  assert.deepEqual(wistron.source_ids, ['wistron-1h26'], 'Wistron financial example must cite Wistron, not a merely existing source')
  const hbm = chains.find((chain) => chain.id === 'hbm')
  const micron = hbm.examples.find((item) => item.ticker === 'MU')
  assert.deepEqual(micron.source_ids, ['micron-q3fy26'], 'Micron example must cite Micron, not another HBM supplier')

  return chains
}

function assertFinalReviewSignoff() {
  assert.deepEqual(
    overview.research_status.reviewed_by,
    ['Codex', 'Claude'],
    'FINAL_REVIEW_PENDING: current-byte data and browser QA completed, but release requires exact named sign-off ["Codex","Claude"]',
  )
}

function verifyBundle(overviewData, chains) {
  const packetPath = path.resolve(root, '../data/shared-research/latest.json')
  const packet = fs.existsSync(packetPath) ? JSON.parse(fs.readFileSync(packetPath, 'utf8')) : null
  const shared_research = packet ? {
    status: 'READ', source_sha: packet.source_sha, as_of: packet.as_of,
    record_ids: packet.records.filter(record => ['company_research', 'industry_research', 'reference'].includes(record.kind)).map(record => record.id),
  } : { status: 'MISSING', source_sha: null, record_ids: [] }
  const serialized = JSON.stringify({ overview: overviewData, chains, shared_research })
  const expected = crypto.createHash('sha256').update(serialized).digest('hex')
  const bundle = fs.readFileSync(path.join(root, 'assets', 'industry-data.generated.js'), 'utf8')
  assert.ok(bundle.includes(`data_sha256=${expected}`), 'generated bundle is stale; run build-data.mjs before verify.mjs')
  const sourcePacket = fs.readFileSync(path.join(root, 'sources', 'source-packet.generated.md'), 'utf8')
  assert.ok(sourcePacket.includes(`data_sha256=${expected}`), 'generated source packet is stale; run build-data.mjs before verify.mjs')
  return expected
}

async function assertNoPageOverflow(page, label) {
  const state = await page.evaluate(() => ({
    viewport: window.innerWidth,
    html: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }))
  assert.ok(state.html <= state.viewport + 1, `${label}: html horizontal overflow ${JSON.stringify(state)}`)
  assert.ok(state.body <= state.viewport + 1, `${label}: body horizontal overflow ${JSON.stringify(state)}`)
}

async function assertReceiptScopeConsistency(page, label) {
  const contradictions = await page.locator('.competition-card').evaluateAll((cards) => cards.flatMap((card) => {
    const stageLabel = card.querySelector('.receipt-rail')?.getAttribute('aria-label') ?? ''
    const basisRow = [...card.querySelectorAll('dl > div')]
      .find((row) => row.querySelector('dt')?.textContent.trim() === '已確認到哪一步')
    const basisLabel = basisRow?.querySelector('dd')?.textContent.trim() ?? ''
    if (!stageLabel.includes('題材') || !basisLabel.includes('未單獨拆分')) return []
    return [{ ticker: card.querySelector('header code')?.textContent.trim(), stageLabel, basisLabel }]
  }))
  assert.deepEqual(contradictions, [], `${label}: stage label must not claim topic scope when the receipt basis says the topic is unsegmented`)
}

async function assertImagesReady(page, label) {
  try {
    await page.waitForFunction(
      () => [...document.images].every((img) => img.complete && img.naturalWidth > 0),
      null,
      { timeout: 10000 },
    )
  } catch {
    const broken = await page.locator('img').evaluateAll((images) => images
      .filter((img) => !img.complete || img.naturalWidth <= 0)
      .map((img) => ({ src: img.getAttribute('src'), complete: img.complete, naturalWidth: img.naturalWidth })))
    assert.deepEqual(broken, [], `${label}: screenshots require every image to be decoded`)
  }
}

async function assertRenderedSvgGeometry(browser, chainData) {
  const page = await browser.newPage({ viewport: { width: 800, height: 800 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  try {
    for (const chain of chainData) {
      const assetPath = path.join(root, chain.visual.asset)
      await page.goto(pathToFileURL(assetPath).href, { waitUntil: 'load' })
      const audit = await page.evaluate((chainId) => {
        const svg = document.documentElement
        if (svg.localName.toLowerCase() !== 'svg') return { error: `root element is ${svg.localName}, not svg` }
        const rootMatrix = svg.getScreenCTM()
        if (!rootMatrix) return { error: 'root SVG has no screen CTM' }
        const inverseRootMatrix = rootMatrix.inverse()
        const viewBox = svg.viewBox.baseVal
        const toRootPoint = (element, x, y) => {
          const elementMatrix = element.getScreenCTM()
          if (!elementMatrix) return null
          const point = svg.createSVGPoint()
          point.x = x
          point.y = y
          return point.matrixTransform(elementMatrix).matrixTransform(inverseRootMatrix)
        }
        const concepts = [...svg.querySelectorAll('[data-concept]')].map((element) => {
          const box = element.getBBox()
          const corners = [
            toRootPoint(element, box.x, box.y),
            toRootPoint(element, box.x + box.width, box.y),
            toRootPoint(element, box.x, box.y + box.height),
            toRootPoint(element, box.x + box.width, box.y + box.height),
          ]
          if (corners.some((point) => !point)) return { id: element.getAttribute('data-concept'), error: 'concept has no screen CTM' }
          const xs = corners.map((point) => point.x)
          const ys = corners.map((point) => point.y)
          const left = Math.min(...xs)
          const right = Math.max(...xs)
          const top = Math.min(...ys)
          const bottom = Math.max(...ys)
          const style = getComputedStyle(element)
          const fillVisible = style.fill !== 'none' && Number.parseFloat(style.fillOpacity) > 0
          const strokeVisible = style.stroke !== 'none' && Number.parseFloat(style.strokeOpacity) > 0 && Number.parseFloat(style.strokeWidth) > 0
          return {
            id: element.getAttribute('data-concept'),
            tag: element.localName.toLowerCase(),
            visible: element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
            painted: fillVisible || strokeVisible,
            left,
            right,
            top,
            bottom,
            width: right - left,
            height: bottom - top,
            hotspot: {
              x: Number((((left + right) / 2 - viewBox.x) / viewBox.width * 100).toFixed(2)),
              y: Number((((top + bottom) / 2 - viewBox.y) / viewBox.height * 100).toFixed(2)),
            },
          }
        })
        const semantic = {}
        if (chainId === 'ai-server') {
          const matches = [...svg.querySelectorAll('#cooling-cdu')]
          const element = matches[0] ?? null
          semantic.cooling = {
            count: matches.length,
            symbol: element?.getAttribute('data-symbol') ?? null,
            circles: element?.querySelectorAll('circle').length ?? null,
            directChildren: element ? [...element.children].map((child) => {
              const id = child.getAttribute('id')
              return `${child.localName.toLowerCase()}${id ? `#${id}` : ''}`
            }) : [],
            pumpRects: element?.querySelectorAll(':scope > #cooling-pump-pair > rect').length ?? null,
            radiatorPaths: element?.querySelectorAll(':scope > #cooling-radiator-fins > path').length ?? null,
            pathData: element ? [...element.querySelectorAll('path')].map((pathElement) => pathElement.getAttribute('d') ?? '') : [],
          }
        }
        if (chainId === 'two-nanometer') {
          const matches = [...svg.querySelectorAll('#euv-tool')]
          const element = matches[0] ?? null
          const featureNames = element
            ? [...element.querySelectorAll('[data-feature]')].map((feature) => feature.getAttribute('data-feature')).sort()
            : []
          const featureElement = (name) => element?.querySelector(`[data-feature="${name}"]`) ?? null
          const feature = (name) => {
            const featureMatches = element ? [...element.querySelectorAll(`[data-feature="${name}"]`)] : []
            const featureElement = featureMatches[0] ?? null
            return {
              count: featureMatches.length,
              tag: featureElement?.localName.toLowerCase() ?? null,
              pathData: featureElement?.getAttribute('d') ?? null,
            }
          }
          const parseReflectedRoute = (ray) => {
            if (!ray) return null
            const number = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?'
            const match = ray.getAttribute('d')?.match(new RegExp(`^M(${number}) (${number})H(${number})L(${number}) (${number})$`))
            if (!match) return null
            const [, startX, startY, contactX, targetX, targetY] = match.map(Number)
            return {
              start: { x: startX, y: startY },
              contact: { x: contactX, y: startY },
              target: { x: targetX, y: targetY },
              contactAt: Math.abs(contactX - startX),
            }
          }
          const distanceToPath = (point, pathElement) => {
            if (!point || !pathElement || typeof pathElement.getTotalLength !== 'function') return null
            const length = pathElement.getTotalLength()
            const steps = Math.max(1, Math.ceil(length * 32))
            let distance = Number.POSITIVE_INFINITY
            for (let index = 0; index <= steps; index += 1) {
              const candidate = pathElement.getPointAtLength(length * index / steps)
              distance = Math.min(distance, Math.hypot(point.x - candidate.x, point.y - candidate.y))
            }
            return distance
          }
          const turnDegrees = (ray, at) => {
            if (!ray || !Number.isFinite(at)) return null
            const length = ray.getTotalLength()
            const arm = Math.min(8, at * .75, (length - at) * .75)
            if (arm < 1) return null
            const before = ray.getPointAtLength(at - arm)
            const contact = ray.getPointAtLength(at)
            const after = ray.getPointAtLength(at + arm)
            const incoming = { x: contact.x - before.x, y: contact.y - before.y }
            const outgoing = { x: after.x - contact.x, y: after.y - contact.y }
            const denominator = Math.hypot(incoming.x, incoming.y) * Math.hypot(outgoing.x, outgoing.y)
            if (denominator <= 0) return null
            const cosine = Math.max(-1, Math.min(1, (incoming.x * outgoing.x + incoming.y * outgoing.y) / denominator))
            return Math.acos(cosine) * 180 / Math.PI
          }
          const distanceToBox = (point, box) => {
            if (!point || !box) return null
            const dx = Math.max(box.x - point.x, 0, point.x - box.x - box.width)
            const dy = Math.max(box.y - point.y, 0, point.y - box.y - box.height)
            return Math.hypot(dx, dy)
          }
          const countInsideMirrorAfterContact = (ray, mirror, route) => {
            if (!ray || !mirror || !route || typeof mirror.isPointInFill !== 'function') return null
            const length = ray.getTotalLength()
            const start = Math.min(length, route.contactAt + .25)
            const samples = Math.max(1, Math.ceil((length - start) * 8))
            let inside = 0
            for (let index = 0; index <= samples; index += 1) {
              const point = ray.getPointAtLength(start + (length - start) * index / samples)
              if (mirror.isPointInFill(new DOMPoint(point.x, point.y))) inside += 1
            }
            return inside
          }
          const rayElement = featureElement('euv-reflected-ray')
          const primaryMirrorElement = featureElement('primary-mirror')
          const targetElement = featureElement('euv-wafer-target')
          const reflectedRoute = parseReflectedRoute(rayElement)
          const primaryContact = reflectedRoute
            ? { distance: distanceToPath(reflectedRoute.contact, primaryMirrorElement), rayAt: reflectedRoute.contactAt }
            : null
          const rayLength = rayElement?.getTotalLength() ?? null
          const terminalPoint = Number.isFinite(rayLength) ? rayElement.getPointAtLength(rayLength) : null
          const terminalBefore = Number.isFinite(rayLength) ? rayElement.getPointAtLength(Math.max(0, rayLength - 4)) : null
          const targetBox = targetElement?.getBBox() ?? null
          const rayStrokeWidth = Number.parseFloat(rayElement ? getComputedStyle(rayElement).strokeWidth : '') || 0
          const targetStrokeWidth = Number.parseFloat(targetElement ? getComputedStyle(targetElement).strokeWidth : '') || 0
          const reflectedInsideMirrorSamples = countInsideMirrorAfterContact(rayElement, primaryMirrorElement, reflectedRoute)
          const mutationInsideSamples = (pathData) => {
            if (!rayElement || !primaryMirrorElement) return null
            const mutation = rayElement.cloneNode(false)
            mutation.removeAttribute('data-feature')
            mutation.setAttribute('d', pathData)
            mutation.setAttribute('visibility', 'hidden')
            element.appendChild(mutation)
            const mutationRoute = parseReflectedRoute(mutation)
            const samples = countInsideMirrorAfterContact(mutation, primaryMirrorElement, mutationRoute)
            mutation.remove()
            return samples
          }
          const penetrationMutationSamples = mutationInsideSamples('M414 56H630L660 128')
          const grazingMutationSamples = mutationInsideSamples('M414 56H630L634 128')
          semantic.euv = {
            count: matches.length,
            symbol: element?.getAttribute('data-symbol') ?? null,
            circles: element?.querySelectorAll('circle').length ?? null,
            slashPrimitives: element?.querySelectorAll('line, polyline, polygon').length ?? null,
            unlabelledShapes: element
              ? [...element.querySelectorAll('path, rect, ellipse, line, polyline, polygon')]
                .filter((shape) => !shape.hasAttribute('data-feature') && !shape.hasAttribute('data-concept')).length
              : null,
            featureNames,
            primaryMirror: feature('primary-mirror'),
            reflectedRay: feature('euv-reflected-ray'),
            route: {
              strokeDasharray: rayElement ? getComputedStyle(rayElement).strokeDasharray : null,
              primaryContact,
              reflectionTurnDegrees: turnDegrees(rayElement, primaryContact?.rayAt),
              reflectedInsideMirrorSamples,
              penetrationMutationSamples,
              grazingMutationSamples,
              terminalDelta: terminalPoint && terminalBefore
                ? { x: terminalPoint.x - terminalBefore.x, y: terminalPoint.y - terminalBefore.y }
                : null,
              targetDistance: distanceToBox(terminalPoint, targetBox),
              targetTolerance: (rayStrokeWidth + targetStrokeWidth) / 2 + .25,
            },
          }
        }
        if (chainId === 'heavy-electrical') {
          const topology = (selector) => {
            const matches = [...svg.querySelectorAll(selector)]
            const element = matches[0] ?? null
            const feature = (featureElement) => ({
              name: featureElement.getAttribute('data-feature'),
              tag: featureElement.localName.toLowerCase(),
            })
            const sortFeatures = (features) => features.sort((left, right) => left.name.localeCompare(right.name, 'en'))
            return {
              count: matches.length,
              symbol: element?.getAttribute('data-symbol') ?? null,
              directFeatures: element ? sortFeatures([...element.children].filter((child) => child.hasAttribute('data-feature')).map(feature)) : [],
              allFeatures: element ? sortFeatures([...element.querySelectorAll('[data-feature]')].map(feature)) : [],
              directConcepts: element ? [...element.children]
                .filter((child) => child.hasAttribute('data-concept'))
                .map((child) => ({ id: child.getAttribute('data-concept'), tag: child.localName.toLowerCase() })) : [],
            }
          }
          semantic.heavy = {
            switchgear: topology('#switchgear-block'),
            upsPdu: topology('#ups-pdu-block'),
          }
        }
        if (chainId === 'advanced-packaging') {
          const featureNames = [...svg.querySelectorAll('[data-feature]')]
            .map((feature) => feature.getAttribute('data-feature'))
            .sort()
          const feature = (name) => {
            const matches = [...svg.querySelectorAll(`[data-feature="${name}"]`)]
            const element = matches[0] ?? null
            const box = element?.getBBox()
            return {
              count: matches.length,
              visible: element?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ?? false,
              tag: element?.localName.toLowerCase() ?? null,
              pathData: element?.getAttribute('d') ?? null,
              box: box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null,
              height: box?.height ?? null,
            }
          }
          const soicBranch = svg.querySelector('#soic-branch')
          semantic.packaging = {
            featureNames,
            topComputeDie: feature('top-compute-die'),
            topHbmStack: feature('top-hbm-stack'),
            cowosComputeDie: feature('cowos-compute-die'),
            cowosHbmStack: feature('cowos-hbm-stack'),
            soicUpperDie: feature('soic-upper-die'),
            soicLowerDie: feature('soic-lower-die'),
            soicDirectInterface: feature('soic-direct-interface'),
            soicCopperJoints: feature('soic-copper-joints'),
            soicCircleCount: soicBranch?.querySelectorAll('circle').length ?? null,
          }
        }
        return {
          viewBox: { x: viewBox.x, y: viewBox.y, width: viewBox.width, height: viewBox.height },
          concepts,
          semantic,
        }
      }, chain.id)

      assert.equal(audit.error, undefined, `${chain.id}: rendered SVG geometry error: ${audit.error}`)
      assert.deepEqual(audit.viewBox, { x: 0, y: 0, width: 800, height: 800 }, `${chain.id}: rendered SVG viewBox drift`)
      const expectedIds = chain.visual.layers.map((layer) => layer.id).sort()
      const actualIds = audit.concepts.map((concept) => concept.id).sort()
      assert.deepEqual(actualIds, expectedIds, `${chain.id}: rendered data-concept IDs must exactly match visual layers`)
      const renderedById = new Map(audit.concepts.map((concept) => [concept.id, concept]))
      const derivedById = new Map(deriveChainHotspots(root, chain).map((layer) => [layer.id, layer.hotspot]))
      for (const layer of chain.visual.layers) {
        const rendered = renderedById.get(layer.id)
        assert.equal(rendered.error, undefined, `${chain.id}.${layer.id}: rendered SVG geometry error: ${rendered.error}`)
        assert.ok(['rect', 'circle', 'ellipse'].includes(rendered.tag), `${chain.id}.${layer.id}: rendered anchor must be rect, circle, or ellipse`)
        assert.equal(rendered.visible, true, `${chain.id}.${layer.id}: rendered anchor must be visible`)
        assert.equal(rendered.painted, true, `${chain.id}.${layer.id}: rendered anchor must have visible fill or stroke paint`)
        assert.ok(Math.min(rendered.width, rendered.height) >= 60, `${chain.id}.${layer.id}: rendered anchor minimum side ${Math.min(rendered.width, rendered.height).toFixed(2)} is below 60 viewBox units`)
        assert.ok(rendered.left >= 0 && rendered.top >= 0 && rendered.right <= 800 && rendered.bottom <= 800, `${chain.id}.${layer.id}: rendered anchor leaves the 800x800 viewBox`)
        const derived = derivedById.get(layer.id)
        const drift = Math.hypot(rendered.hotspot.x - derived.x, rendered.hotspot.y - derived.y)
        assert.ok(drift <= 2, `${chain.id}.${layer.id}: rendered SVG center drift ${drift.toFixed(2)} percentage points exceeds 2; browser geometry disagrees with deterministic derivation`)
      }
      if (chain.id === 'ai-server') {
        const cooling = audit.semantic.cooling
        assert.equal(cooling.count, 1, 'ai-server: SVG must contain exactly one #cooling-cdu semantic group')
        assert.equal(cooling.symbol, 'liquid-cooling-pump', 'ai-server: #cooling-cdu must declare data-symbol="liquid-cooling-pump"')
        assert.equal(cooling.circles, 0, 'ai-server: #cooling-cdu must not use the legacy circle cooling motif')
        assert.deepEqual(
          cooling.directChildren,
          ['rect', 'g#cooling-pump-pair', 'path', 'g#cooling-radiator-fins'],
          'ai-server: #cooling-cdu child topology drifted; legacy plus/circle decoration is forbidden',
        )
        assert.equal(cooling.pumpRects, 2, 'ai-server: #cooling-cdu must render a visible dual-pump pair')
        assert.equal(cooling.radiatorPaths, 1, 'ai-server: #cooling-cdu must render one radiator-fin path')
        for (const pathData of cooling.pathData) {
          const hasHorizontal = /[Hh]/.test(pathData)
          const hasVertical = /[Vv]/.test(pathData)
          assert.equal(hasHorizontal && hasVertical, false, `ai-server: #cooling-cdu must not contain a legacy plus path (${pathData})`)
        }
      }
      if (chain.id === 'two-nanometer') {
        const euv = audit.semantic.euv
        const expectedFeatures = ['equipment-frame', 'euv-direction-arrows', 'euv-reflected-ray', 'euv-source', 'euv-source-waves', 'euv-wafer-dies', 'euv-wafer-target', 'primary-mirror']
        assert.equal(euv.count, 1, 'two-nanometer: SVG must contain exactly one #euv-tool semantic group')
        assert.equal(euv.symbol, 'euv-reflective-optics', 'two-nanometer: #euv-tool must declare data-symbol="euv-reflective-optics"')
        assert.equal(euv.circles, 0, 'two-nanometer: #euv-tool must not use the legacy circle motif')
        assert.equal(euv.slashPrimitives, 0, 'two-nanometer: #euv-tool must not contain line/polyline/polygon X or slash primitives')
        assert.equal(euv.unlabelledShapes, 0, 'two-nanometer: #euv-tool contains unlabelled geometry; legacy X/slash decoration is forbidden')
        assert.deepEqual(euv.featureNames, expectedFeatures, 'two-nanometer: #euv-tool reflective-optics feature contract drifted')
        const mirror = euv.primaryMirror
        assert.equal(mirror.count, 1, 'two-nanometer: #euv-tool requires exactly one enlarged representative primary-mirror')
        assert.ok(['ellipse', 'path'].includes(mirror.tag), 'two-nanometer: primary-mirror must use an ellipse or curved path')
        if (mirror.tag === 'path') {
          assert.match(mirror.pathData, /[QqCcAa]/, 'two-nanometer: primary-mirror must be curved reflective optics, not a slash')
          assert.doesNotMatch(mirror.pathData, /[Ll]/, 'two-nanometer: primary-mirror must not use legacy straight-slash geometry')
        }
        const ray = euv.reflectedRay
        assert.equal(ray.count, 1, 'two-nanometer: #euv-tool requires exactly one euv-reflected-ray')
        assert.equal(ray.tag, 'path', 'two-nanometer: euv-reflected-ray must be a path')
        assert.equal(ray.pathData.match(/[Mm]/g)?.length ?? 0, 1, 'two-nanometer: euv-reflected-ray must be one continuous route, not an X')
        assert.match(ray.pathData, /[Hh]/, 'two-nanometer: euv-reflected-ray must include the source-to-mirror segment')
        const route = euv.route
        assert.equal(route.strokeDasharray, 'none', 'two-nanometer: euv-reflected-ray must remain solid, never dashed')
        assert.ok(route.primaryContact && route.primaryContact.distance <= .35, `two-nanometer: continuous ray must contact the representative primary-mirror, distance=${route.primaryContact?.distance}`)
        assert.ok(route.reflectionTurnDegrees >= 30, `two-nanometer: ray direction must change at least 30 degrees at the primary-mirror, got ${route.reflectionTurnDegrees}`)
        assert.equal(route.reflectedInsideMirrorSamples, 0, `two-nanometer: reflected segment must leave the mirror into open vacuum without crossing its filled body, insideSamples=${route.reflectedInsideMirrorSamples}`)
        assert.ok(route.penetrationMutationSamples > 0, `two-nanometer: penetration mutation must prove the mirror-overlap gate turns red, insideSamples=${route.penetrationMutationSamples}`)
        assert.ok(route.grazingMutationSamples > 0, `two-nanometer: grazing penetration mutation must prove the exact-node mirror-overlap gate turns red, insideSamples=${route.grazingMutationSamples}`)
        assert.ok(route.terminalDelta && route.terminalDelta.x < 0 && route.terminalDelta.y > 0 && Math.abs(route.terminalDelta.x) <= route.terminalDelta.y * 1.25, `two-nanometer: ray terminal segment must travel down-left into the in-chamber target, delta=${JSON.stringify(route.terminalDelta)}`)
        assert.ok(route.targetDistance <= route.targetTolerance, `two-nanometer: ray endpoint misses rendered wafer target, distance=${route.targetDistance} tolerance=${route.targetTolerance}`)
      }
      if (chain.id === 'heavy-electrical') {
        const heavy = audit.semantic.heavy
        const assertTopology = (label, actual, symbol, expectedFeatures, concept) => {
          assert.equal(actual.count, 1, `heavy-electrical: SVG must contain exactly one ${label} semantic group`)
          assert.equal(actual.symbol, symbol, `heavy-electrical: ${label} must declare data-symbol="${symbol}"`)
          assert.deepEqual(actual.directFeatures, expectedFeatures, `heavy-electrical: ${label} direct data-feature topology drifted`)
          assert.deepEqual(actual.allFeatures, expectedFeatures, `heavy-electrical: ${label} must not hide required data-feature nodes in nested or foreign topology`)
          assert.deepEqual(actual.directConcepts, [{ id: concept, tag: 'rect' }], `heavy-electrical: ${label} must own the ${concept} rect anchor directly`)
        }
        assertTopology('#switchgear-block', heavy.switchgear, 'switchgear-breaker', [
          { name: 'knife-switch', tag: 'path' },
          { name: 'switchgear-busbars', tag: 'path' },
          { name: 'switchgear-feeders', tag: 'path' },
        ], 'distribution')
        assertTopology('#ups-pdu-block', heavy.upsPdu, 'ups-pdu-battery-ac', [
          { name: 'ac-wave', tag: 'path' },
          { name: 'battery-bolt', tag: 'path' },
          { name: 'pdu-outlets', tag: 'path' },
          { name: 'pdu-strip', tag: 'rect' },
          { name: 'ups-battery', tag: 'rect' },
        ], 'power-conditioning')
      }
      if (chain.id === 'advanced-packaging') {
        const packaging = audit.semantic.packaging
        const expectedFeatures = ['cowos-compute-die', 'cowos-hbm-stack', 'soic-copper-joints', 'soic-direct-interface', 'soic-lower-die', 'soic-upper-die', 'top-compute-die', 'top-hbm-stack']
        assert.deepEqual(packaging.featureNames, expectedFeatures, 'advanced-packaging: rendered data-feature IDs must exactly match HBM/compute pairs and bumpless SoIC interface')
        for (const [label, computeDie, hbmStack] of [
          ['top', packaging.topComputeDie, packaging.topHbmStack],
          ['cowos', packaging.cowosComputeDie, packaging.cowosHbmStack],
        ]) {
          assert.equal(computeDie.count, 1, `advanced-packaging: ${label} compute die data-feature must be unique`)
          assert.equal(hbmStack.count, 1, `advanced-packaging: ${label} HBM stack data-feature must be unique`)
          assert.equal(computeDie.visible, true, `advanced-packaging: ${label} compute die must be rendered and visible`)
          assert.equal(hbmStack.visible, true, `advanced-packaging: ${label} HBM stack must be rendered and visible`)
          assert.ok(computeDie.height > 0 && hbmStack.height > 0, `advanced-packaging: ${label} feature getBBox heights must be positive`)
          const ratio = hbmStack.height / computeDie.height
          assert.ok(ratio >= 1.3, `advanced-packaging: ${label} rendered HBM/compute getBBox height ratio ${ratio.toFixed(3)} is below 1.3`)
        }
        assert.equal(packaging.soicCircleCount, 0, 'advanced-packaging: #soic-branch must not contain legacy micro-bump circles')
        for (const [label, feature] of [
          ['upper die', packaging.soicUpperDie],
          ['lower die', packaging.soicLowerDie],
          ['direct interface', packaging.soicDirectInterface],
          ['copper joints', packaging.soicCopperJoints],
        ]) {
          assert.equal(feature.count, 1, `advanced-packaging: SoIC ${label} must be unique`)
          assert.equal(feature.visible, true, `advanced-packaging: SoIC ${label} must be rendered and visible`)
        }
        const interfaceY = packaging.soicDirectInterface.box.y
        assert.equal(packaging.soicUpperDie.box.y + packaging.soicUpperDie.box.height, interfaceY, 'advanced-packaging: upper die must touch the direct-bond interface with zero standoff')
        assert.equal(packaging.soicLowerDie.box.y, interfaceY, 'advanced-packaging: lower die must touch the same direct-bond interface with zero standoff')
        assert.ok(packaging.soicCopperJoints.box.y < interfaceY && packaging.soicCopperJoints.box.y + packaging.soicCopperJoints.box.height > interfaceY, 'advanced-packaging: copper joints must straddle the shared interface')
        assert.equal(packaging.soicCopperJoints.pathData.match(/[Mm]/g)?.length ?? 0, 5, 'advanced-packaging: SoIC inset must contain exactly five direct copper joints')
      }
    }
  } finally {
    await page.close()
  }
}

async function assertRenderedMarkerOcclusion(browser, chainData) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  try {
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href, { waitUntil: 'load' })
    await page.waitForSelector('.chain-panel .object-stage')
    await page.evaluate(() => document.fonts.ready)
    const expectedLayers = new Map(chainData.map((chain) => [chain.id, chain.visual.layers.map((layer) => layer.id).sort()]))
    for (const chain of chainData) {
      await page.locator(`.chain-tab[data-chain-id="${chain.id}"]`).click()
      await page.waitForFunction((id) => document.querySelector('.chain-panel')?.getAttribute('aria-labelledby') === `tab-${id}`, chain.id)
      await page.locator('.object-stage img').evaluate((image) => image.decode())
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const stage = page.locator('.object-stage')
      assert.equal(await stage.locator(':scope > img').getAttribute('src'), chain.visual.render_asset, `mobile.${chain.id}: marker-occlusion witness must use the declared render_asset`)
      const screenshot = await stage.screenshot()
      const markers = await stage.evaluate((element) => {
        const stageBox = element.getBoundingClientRect()
        const number = (value) => Number.parseFloat(value) || 0
        return [...element.querySelectorAll('.object-hotspots button')].map((button) => {
          const buttonBox = button.getBoundingClientRect()
          const buttonStyle = getComputedStyle(button)
          const markerStyle = getComputedStyle(button, '::before')
          const contentWidth = buttonBox.width
            - number(buttonStyle.paddingLeft) - number(buttonStyle.paddingRight)
            - number(buttonStyle.borderLeftWidth) - number(buttonStyle.borderRightWidth)
          const contentHeight = buttonBox.height
            - number(buttonStyle.paddingTop) - number(buttonStyle.paddingBottom)
            - number(buttonStyle.borderTopWidth) - number(buttonStyle.borderBottomWidth)
          const markerBorderWidth = number(markerStyle.width)
            + (markerStyle.boxSizing === 'border-box' ? 0 : number(markerStyle.borderLeftWidth) + number(markerStyle.borderRightWidth))
          const markerBorderHeight = number(markerStyle.height)
            + (markerStyle.boxSizing === 'border-box' ? 0 : number(markerStyle.borderTopWidth) + number(markerStyle.borderBottomWidth))
          const shadow = markerStyle.boxShadow.match(/(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px/)
          const shadowSpread = Math.max(0, number(shadow?.[4]))
          return {
            layer: button.dataset.objectLayer,
            x: buttonBox.left + buttonBox.width / 2 - stageBox.left,
            y: buttonBox.top + buttonBox.height / 2 - stageBox.top,
            radius: Math.max(
              Math.min(contentWidth, contentHeight) / 2,
              Math.min(markerBorderWidth, markerBorderHeight) / 2 + shadowSpread,
            ),
          }
        })
      })
      const audit = await page.evaluate(async ({ source, markers: markerData }) => {
        const image = new Image()
        image.src = source
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) return { error: '2D canvas context unavailable' }
        context.drawImage(image, 0, 0)
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
        const luminanceAt = (x, y) => {
          const column = Math.max(0, Math.min(canvas.width - 1, Math.round(x)))
          const row = Math.max(0, Math.min(canvas.height - 1, Math.round(y)))
          const index = (row * canvas.width + column) * 4
          return .2126 * pixels[index] + .7152 * pixels[index + 1] + .0722 * pixels[index + 2]
        }
        const raySupport = (marker, angle) => {
          const radians = angle * Math.PI / 180
          const direction = { x: Math.cos(radians), y: Math.sin(radians) }
          const perpendicular = { x: -direction.y, y: direction.x }
          const sideSupport = (sign) => {
            let supported = 0
            let samples = 0
            for (let offset = marker.radius + 4; offset <= marker.radius + 13; offset += 1) {
              const x = marker.x + direction.x * offset * sign
              const y = marker.y + direction.y * offset * sign
              if (x < 4 || y < 4 || x >= canvas.width - 4 || y >= canvas.height - 4) continue
              const center = luminanceAt(x, y)
              const left = luminanceAt(x + perpendicular.x * 3, y + perpendicular.y * 3)
              const right = luminanceAt(x - perpendicular.x * 3, y - perpendicular.y * 3)
              if (Math.abs(center - (left + right) / 2) >= 30) supported += 1
              samples += 1
            }
            return samples ? supported / samples : 0
          }
          const forward = sideSupport(1)
          const backward = sideSupport(-1)
          return { angle, forward, backward, present: forward >= .7 && backward >= .7 }
        }
        const markersWithAxes = markerData.map((marker) => {
          const axes = [0, 45, 90, 135].map((angle) => raySupport(marker, angle))
          const present = new Map(axes.map((axis) => [axis.angle, axis.present]))
          let motif = null
          if (present.get(0) && present.get(90)) motif = 'high-contrast-plus'
          if (present.get(45) && present.get(135)) motif = 'high-contrast-x'
          return { layer: marker.layer, motif, axes }
        })
        return {
          error: null,
          image: { width: canvas.width, height: canvas.height },
          layers: markersWithAxes.map((marker) => marker.layer).sort(),
          violations: markersWithAxes.filter((marker) => marker.motif),
        }
      }, { source: `data:image/png;base64,${screenshot.toString('base64')}`, markers })
      assert.equal(audit.error, null, `mobile.${chain.id}: rendered WebP marker-occlusion pixel audit failed: ${audit.error}`)
      assert.ok(Math.abs(audit.image.width - 320) <= 1 && Math.abs(audit.image.height - 320) <= 1, `mobile.${chain.id}: marker-occlusion calibration requires a 320x320 rendered screenshot, got ${JSON.stringify(audit.image)}`)
      assert.deepEqual(audit.layers, expectedLayers.get(chain.id), `mobile.${chain.id}: rendered marker-occlusion layers must exactly match visual layers`)
      assert.deepEqual(
        audit.violations,
        [],
        `mobile.${chain.id}: actual WebP plus marker creates an obvious high-contrast plus/X motif; evidence ${JSON.stringify(audit.violations)}`,
      )
    }
  } finally {
    await page.close()
  }
}

async function assertRenderedSvgClearances(browser) {
  const page = await browser.newPage({ viewport: { width: 800, height: 800 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  try {
    await page.goto(pathToFileURL(path.join(root, 'assets/visuals/ai-infrastructure-system-map.svg')).href, { waitUntil: 'load' })
    const system = await page.evaluate(() => {
      const element = (selector) => {
        const match = document.querySelector(selector)
        if (!match) throw new Error(`missing ${selector}`)
        return match
      }
      const strokeWidth = (match) => Number.parseFloat(getComputedStyle(match).strokeWidth) || 0
      const transformerShell = element('[data-feature="transformer-shell"]')
      const transformerCoil = element('[data-feature="transformer-right-coil"]')
      const rackShell = element('[data-feature="main-rack"]')
      const rackRails = element('[data-feature="rack-inner-rails"]')
      const transformerHandoff = element('[data-feature="transformer-power-handoff"]')
      const finalHandoff = element('[data-feature="final-power-handoff"]')
      const transformerBox = transformerShell.getBBox()
      const coilBox = transformerCoil.getBBox()
      const rackBox = rackShell.getBBox()
      const railsBox = rackRails.getBBox()
      return {
        transformerInnerGap: transformerBox.x + transformerBox.width - strokeWidth(transformerShell) / 2
          - (coilBox.x + coilBox.width + strokeWidth(transformerCoil) / 2),
        rackLeftInnerGap: railsBox.x - strokeWidth(rackRails) / 2
          - (rackBox.x + strokeWidth(rackShell) / 2),
        transformerHandoffLength: transformerHandoff.getTotalLength(),
        finalHandoffLength: finalHandoff.getTotalLength(),
        transformerDash: getComputedStyle(transformerHandoff).strokeDasharray,
        finalDash: getComputedStyle(finalHandoff).strokeDasharray,
      }
    })
    assert.ok(system.transformerInnerGap >= 7.5, `main-system: transformer right coil needs >=7.5 viewBox units of inner clearance, got ${system.transformerInnerGap}`)
    assert.ok(system.rackLeftInnerGap >= 7.5, `main-system: rack left rail needs >=7.5 viewBox units of inner clearance, got ${system.rackLeftInnerGap}`)
    assert.ok(system.transformerHandoffLength >= 38, `main-system: transformer power handoff is too short to show dash, gap and arrow (${system.transformerHandoffLength})`)
    assert.ok(system.finalHandoffLength >= 38, `main-system: final power handoff is too short to show dash, gap and arrow (${system.finalHandoffLength})`)
    assert.notEqual(system.transformerDash, 'none', 'main-system: transformer power handoff must remain dashed')
    assert.notEqual(system.finalDash, 'none', 'main-system: final power handoff must remain dashed')

    await page.goto(pathToFileURL(path.join(root, 'assets/visuals/ai-server.svg')).href, { waitUntil: 'load' })
    const cooling = await page.evaluate(() => {
      const fins = document.querySelector('#cooling-radiator-fins path')
      const route = document.querySelector('[data-feature="external-cooling-route"]')
      if (!fins || !route) throw new Error('missing AI cooling clearance geometry')
      const finsBox = fins.getBBox()
      const finsStroke = Number.parseFloat(getComputedStyle(fins).strokeWidth) || 0
      const routeStroke = Number.parseFloat(getComputedStyle(route).strokeWidth) || 0
      const riserStart = route.getPointAtLength(0)
      return {
        finToRiserGap: riserStart.x - routeStroke / 2 - (finsBox.x + finsBox.width + finsStroke / 2),
        declaredLength: Number(route.getAttribute('data-route-length')),
        renderedLength: route.getTotalLength(),
      }
    })
    assert.ok(cooling.finToRiserGap >= 7.5, `ai-server: radiator fins need >=7.5 viewBox units from the external riser at 320px, got ${cooling.finToRiserGap}`)
    assert.ok(Number.isFinite(cooling.declaredLength), 'ai-server: external cooling route needs numeric data-route-length metadata')
    assert.ok(Math.abs(cooling.renderedLength - cooling.declaredLength) <= .1, `ai-server: external cooling route metadata ${cooling.declaredLength} disagrees with rendered length ${cooling.renderedLength}`)
  } finally {
    await page.close()
  }
}

async function verifyRenderedSvgGeometryOnly(chainData) {
  const browser = await chromium.launch({ headless: true, args: ['--allow-file-access-from-files'], ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? {executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH} : {}) })
  try {
    await assertRenderedSvgGeometry(browser, chainData)
    await assertRenderedMarkerOcclusion(browser, chainData)
    await assertRenderedSvgClearances(browser)
  } finally {
    await browser.close()
  }
}

async function assertVisibleWebpContent(image, label) {
  const audit = await image.evaluate(async (element, thresholds) => {
    try {
      await element.decode()
      if (!element.currentSrc.toLowerCase().endsWith('.webp')) {
        return { error: `expected visible WebP, got ${element.currentSrc}` }
      }
      if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
        return { error: 'rendered WebP is not visible' }
      }

      const canvas = document.createElement('canvas')
      canvas.width = thresholds.sampleSize
      canvas.height = thresholds.sampleSize
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return { error: '2D canvas context unavailable' }
      context.fillStyle = `rgb(${thresholds.paper.join(' ')})`
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.drawImage(element, 0, 0, canvas.width, canvas.height)

      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      const paperLuminance = .2126 * thresholds.paper[0] + .7152 * thresholds.paper[1] + .0722 * thresholds.paper[2]
      const paperDistanceSquared = thresholds.paperDistance ** 2
      const toneBins = new Set()
      let inkPixels = 0
      let minimumLuminance = 255
      let maximumLuminance = 0
      let luminanceSum = 0
      let luminanceSquareSum = 0
      for (let index = 0; index < pixels.length; index += 4) {
        const red = pixels[index]
        const green = pixels[index + 1]
        const blue = pixels[index + 2]
        const luminance = .2126 * red + .7152 * green + .0722 * blue
        const distanceSquared = (red - thresholds.paper[0]) ** 2
          + (green - thresholds.paper[1]) ** 2
          + (blue - thresholds.paper[2]) ** 2
        if (distanceSquared >= paperDistanceSquared && luminance <= paperLuminance - 18) inkPixels += 1
        minimumLuminance = Math.min(minimumLuminance, luminance)
        maximumLuminance = Math.max(maximumLuminance, luminance)
        luminanceSum += luminance
        luminanceSquareSum += luminance ** 2
        toneBins.add(Math.min(15, Math.floor(luminance / 16)))
      }
      const sampleCount = canvas.width * canvas.height
      const meanLuminance = luminanceSum / sampleCount
      return {
        error: null,
        inkRatio: inkPixels / sampleCount,
        luminanceRange: maximumLuminance - minimumLuminance,
        luminanceStdDev: Math.sqrt(Math.max(0, luminanceSquareSum / sampleCount - meanLuminance ** 2)),
        toneBins: toneBins.size,
      }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  }, rasterContentThresholds)
  assert.equal(audit.error, null, `${label}: rendered WebP content audit failed: ${audit.error}`)
  assert.ok(audit.inkRatio >= rasterContentThresholds.minimumInkRatio, `${label}: rendered WebP has too little non-paper ink (${(audit.inkRatio * 100).toFixed(2)}%)`)
  assert.ok(audit.luminanceRange >= rasterContentThresholds.minimumLuminanceRange, `${label}: rendered WebP luminance range ${audit.luminanceRange.toFixed(2)} is too flat`)
  assert.ok(audit.luminanceStdDev >= rasterContentThresholds.minimumLuminanceStdDev, `${label}: rendered WebP luminance deviation ${audit.luminanceStdDev.toFixed(2)} is too low`)
  assert.ok(audit.toneBins >= rasterContentThresholds.minimumToneBins, `${label}: rendered WebP uses only ${audit.toneBins} sampled tone bins`)
}

async function assertScreenshotHasContent(page, screenshot, label) {
  const audit = await page.evaluate(async ({ source, thresholds }) => {
    try {
      const image = new Image()
      image.src = source
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = thresholds.sampleSize
      canvas.height = thresholds.sampleSize
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return { error: '2D canvas context unavailable' }
      context.fillStyle = `rgb(${thresholds.paper.join(' ')})`
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, 0, canvas.width, canvas.height)

      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      const paperLuminance = .2126 * thresholds.paper[0] + .7152 * thresholds.paper[1] + .0722 * thresholds.paper[2]
      const paperDistanceSquared = thresholds.paperDistance ** 2
      const toneBins = new Set()
      let inkPixels = 0
      let minimumLuminance = 255
      let maximumLuminance = 0
      let luminanceSum = 0
      let luminanceSquareSum = 0
      for (let index = 0; index < pixels.length; index += 4) {
        const red = pixels[index]
        const green = pixels[index + 1]
        const blue = pixels[index + 2]
        const luminance = .2126 * red + .7152 * green + .0722 * blue
        const distanceSquared = (red - thresholds.paper[0]) ** 2
          + (green - thresholds.paper[1]) ** 2
          + (blue - thresholds.paper[2]) ** 2
        if (distanceSquared >= paperDistanceSquared && luminance <= paperLuminance - 18) inkPixels += 1
        minimumLuminance = Math.min(minimumLuminance, luminance)
        maximumLuminance = Math.max(maximumLuminance, luminance)
        luminanceSum += luminance
        luminanceSquareSum += luminance ** 2
        toneBins.add(Math.min(15, Math.floor(luminance / 16)))
      }
      const sampleCount = canvas.width * canvas.height
      const meanLuminance = luminanceSum / sampleCount
      return {
        error: null,
        inkRatio: inkPixels / sampleCount,
        luminanceRange: maximumLuminance - minimumLuminance,
        luminanceStdDev: Math.sqrt(Math.max(0, luminanceSquareSum / sampleCount - meanLuminance ** 2)),
        toneBins: toneBins.size,
      }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  }, {
    source: `data:image/png;base64,${screenshot.toString('base64')}`,
    thresholds: rasterContentThresholds,
  })
  assert.equal(audit.error, null, `${label}: QA screenshot pixel audit failed: ${audit.error}`)
  assert.ok(audit.inkRatio >= rasterContentThresholds.minimumInkRatio, `${label}: QA screenshot has too little non-paper ink (${(audit.inkRatio * 100).toFixed(2)}%)`)
  assert.ok(audit.luminanceRange >= rasterContentThresholds.minimumLuminanceRange, `${label}: QA screenshot luminance range ${audit.luminanceRange.toFixed(2)} is too flat`)
  assert.ok(audit.luminanceStdDev >= rasterContentThresholds.minimumLuminanceStdDev, `${label}: QA screenshot luminance deviation ${audit.luminanceStdDev.toFixed(2)} is too low`)
  assert.ok(audit.toneBins >= rasterContentThresholds.minimumToneBins, `${label}: QA screenshot uses only ${audit.toneBins} sampled tone bins`)
}

async function waitForTwoPaintFrames(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

async function captureLocatorScreenshot(page, locator, label, options) {
  const scrollPosition = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }))
  await locator.scrollIntoViewIfNeeded()
  await waitForTwoPaintFrames(page)
  const screenshot = await locator.screenshot(options)
  await page.evaluate(({ x, y }) => window.scrollTo(x, y), scrollPosition)
  await waitForTwoPaintFrames(page)
  await assertScreenshotHasContent(page, screenshot, label)
  return screenshot
}

async function assertMainIllustrationContract(page, label) {
  const image = page.locator('.system-portrait img')
  await assertVisibleWebpContent(image, `${label}.main`)
  const audit = await image.evaluate((element) => {
    return {
      width: element.naturalWidth,
      height: element.naturalHeight,
      src: element.getAttribute('src'),
      geometry: element.dataset.geometryAsset,
      renderedWidth: element.getBoundingClientRect().width,
      renderedHeight: element.getBoundingClientRect().height,
    }
  })
  assert.equal(audit.width, audit.height, 'main rendered illustration must remain square')
  assert.ok(audit.width >= 800, `main rendered illustration must remain at least 800px, got ${audit.width}`)
  assert.equal(audit.src, 'assets/visuals/ai-infrastructure-system-map.webp', 'main illustration must use the reviewed linework WebP')
  assert.equal(audit.geometry, 'assets/visuals/ai-infrastructure-system-map.svg', 'main illustration must retain its geometry SVG oracle')
  assert.ok(audit.renderedWidth >= 320 && audit.renderedHeight >= 320, `main rendered illustration is too small ${JSON.stringify(audit)}`)
  assert.ok(Math.abs(audit.renderedWidth - audit.renderedHeight) <= 1, `main rendered illustration must remain square ${JSON.stringify(audit)}`)
  await captureLocatorScreenshot(
    page,
    page.locator('.system-portrait'),
    `visual-main-${label}`,
    { path: path.join(qaDir, `visual-main-${label}.png`) },
  )
}

async function assertRenderedAssetContract(page, chainData, label) {
  const renderedSources = new Set()
  for (const chain of chainData) {
    await page.locator(`.chain-tab[data-chain-id="${chain.id}"]`).click()
    await page.waitForFunction((id) => document.querySelector('.chain-panel')?.getAttribute('aria-labelledby') === `tab-${id}`, chain.id)
    const image = page.locator('.object-stage > img')
    await assertVisibleWebpContent(image, `${label}.${chain.id}`)
    const audit = await page.locator('.object-stage').evaluate((stage) => {
      const picture = stage.querySelector(':scope > img')
      const stageBox = stage.getBoundingClientRect()
      const imageBox = picture.getBoundingClientRect()
      return {
        source: picture.getAttribute('src'),
        geometry: picture.dataset.geometryAsset,
        naturalWidth: picture.naturalWidth,
        naturalHeight: picture.naturalHeight,
        stage: { left: stageBox.left, top: stageBox.top, right: stageBox.right, bottom: stageBox.bottom },
        image: { left: imageBox.left, top: imageBox.top, right: imageBox.right, bottom: imageBox.bottom },
      }
    })
    assert.equal(audit.source, chain.visual.render_asset, `${label}.${chain.id}: displayed image must match render_asset`)
    assert.equal(audit.geometry, chain.visual.asset, `${label}.${chain.id}: displayed image must retain the geometry SVG oracle`)
    assert.equal(audit.naturalWidth, audit.naturalHeight, `${label}.${chain.id}: rendered image must remain square`)
    assert.ok(audit.naturalWidth >= 800, `${label}.${chain.id}: rendered image must remain at least 800px`)
    for (const edge of ['left', 'top', 'right', 'bottom']) {
      assert.ok(Math.abs(audit.stage[edge] - audit.image[edge]) <= 1, `${label}.${chain.id}: image ${edge} must align with the square stage`)
    }
    assert.ok(!renderedSources.has(audit.source), `${label}.${chain.id}: render source must be unique`)
    renderedSources.add(audit.source)

    const hotspotButtons = page.locator('.object-hotspots [data-object-layer]')
    assert.equal(await hotspotButtons.count(), chain.visual.layers.length, `${label}.${chain.id}: hotspot count must match visual layers`)
    for (const layer of chain.visual.layers) {
      const hotspot = page.locator(`.object-hotspots [data-object-layer="${layer.id}"]`)
      assert.equal(await hotspot.count(), 1, `${label}.${chain.id}.${layer.id}: hotspot must be unique`)
      await hotspot.click()
      assert.match(await page.locator('.object-detail').innerText(), new RegExp(layer.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `${label}.${chain.id}.${layer.id}: hotspot must update its detail`)
    }
    await captureLocatorScreenshot(
      page,
      page.locator('.object-stage'),
      `visual-${chain.id}-${label}`,
      { path: path.join(qaDir, `visual-${chain.id}-${label}.png`) },
    )
  }
  assert.equal(renderedSources.size, chainData.length, `${label}: every chain must use a distinct rendered image`)
 }

async function assertFirstFoldPalette(page, browser, label) {
  const heroRailDisplay = await page.locator('.hero').evaluate((hero) => getComputedStyle(hero, '::after').display)
  if (label === 'desktop') assert.notEqual(heroRailDisplay, 'none', 'desktop: Hero right rail must be rendered')
  if (label === 'mobile') assert.equal(heroRailDisplay, 'none', 'mobile: Hero right rail must be disabled')
  await waitForTwoPaintFrames(page)
  const screenshot = await page.screenshot({ fullPage: false })
  const auditPage = await browser.newPage()
  try {
    const ratios = await auditPage.evaluate(async (src) => {
      const image = new Image()
      image.src = src
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.drawImage(image, 0, 0)
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      const colors = [[23, 22, 28], [92, 59, 43], [180, 98, 64], [106, 108, 114], [210, 179, 157]]
      const counts = [0, 0, 0, 0, 0]
      for (let index = 0; index < pixels.length; index += 4) {
        let nearestIndex = 0
        let nearestDistance = Number.POSITIVE_INFINITY
        for (const [colorIndex, color] of colors.entries()) {
          const distance = (pixels[index] - color[0]) ** 2
            + (pixels[index + 1] - color[1]) ** 2
            + (pixels[index + 2] - color[2]) ** 2
          if (distance < nearestDistance) {
            nearestDistance = distance
            nearestIndex = colorIndex
          }
        }
        counts[nearestIndex] += 1
      }
      const total = canvas.width * canvas.height
      return counts.map((count) => count / total)
    }, `data:image/png;base64,${screenshot.toString('base64')}`)
    const milkToast = ratios[4]
    const [minimumMilkToast, maximumMilkToast] = label === 'desktop' ? [.23, .26] : [.18, .30]
    assert.ok(
      milkToast >= minimumMilkToast && milkToast <= maximumMilkToast,
      `${label}: first-fold Milk Toast ratio ${(milkToast * 100).toFixed(2)}% must stay within ${(minimumMilkToast * 100).toFixed(0)}–${(maximumMilkToast * 100).toFixed(0)}%`,
    )
    assert.ok(ratios[0] >= .50, `${label}: first fold must remain an Eigengrau-led field, received ${(ratios[0] * 100).toFixed(2)}%`)
  } finally {
    await auditPage.close()
  }
}

async function assertMobileObjectGeometry(page) {
  const chainIds = await page.locator('.chain-tab').evaluateAll((tabs) => tabs.map((tab) => tab.dataset.chainId))
  for (const chainId of chainIds) {
    await page.locator(`.chain-tab[data-chain-id="${chainId}"]`).click()
    await page.waitForFunction((id) => document.querySelector('.chain-panel')?.getAttribute('aria-labelledby') === `tab-${id}`, chainId)
    await page.locator('.object-stage img').evaluate((image) => image.decode())
    const audit = await page.locator('.object-stage').evaluate((stage) => {
      const stageBox = stage.getBoundingClientRect()
      const imageBox = stage.querySelector(':scope > img').getBoundingClientRect()
      const caption = stage.parentElement.querySelector('figcaption')
      const buttons = [...stage.querySelectorAll('.object-hotspots button')].map((button) => {
        const box = button.getBoundingClientRect()
        const marker = getComputedStyle(button, '::before')
        return {
          left: box.left,
          top: box.top,
          right: box.right,
          bottom: box.bottom,
          centerX: box.left + box.width / 2,
          centerY: box.top + box.height / 2,
          width: box.width,
          height: box.height,
          markerWidth: parseFloat(marker.width) + 2 * parseFloat(marker.borderLeftWidth),
          markerHeight: parseFloat(marker.height) + 2 * parseFloat(marker.borderTopWidth),
        }
      })
      return {
        stage: { left: stageBox.left, top: stageBox.top, right: stageBox.right, bottom: stageBox.bottom, width: stageBox.width, height: stageBox.height },
        image: { left: imageBox.left, top: imageBox.top, right: imageBox.right, bottom: imageBox.bottom },
        captionSize: parseFloat(getComputedStyle(caption).fontSize),
        buttons,
      }
    })
    assert.ok(audit.stage.width >= 320 && audit.stage.height >= 320, `mobile.${chainId}: object stage must render at least 320x320, got ${JSON.stringify(audit.stage)}`)
    for (const edge of ['left', 'top', 'right', 'bottom']) {
      assert.ok(Math.abs(audit.stage[edge] - audit.image[edge]) <= 1, `mobile.${chainId}: image ${edge} must align with stage`)
    }
    assert.ok(audit.captionSize >= 13, `mobile.${chainId}: illustration caption must remain at least 13px`)
    for (const [index, button] of audit.buttons.entries()) {
      assert.ok(button.width >= 44 && button.height >= 44, `mobile.${chainId}.${index}: hotspot hitbox must remain at least 44x44`)
      assert.ok(button.markerWidth <= 28 && button.markerHeight <= 28, `mobile.${chainId}.${index}: visible hotspot marker must remain at most 28x28`)
      assert.ok(button.left >= audit.stage.left, `mobile.${chainId}.${index}: hotspot hitbox left edge leaves the stage`)
      assert.ok(button.top >= audit.stage.top, `mobile.${chainId}.${index}: hotspot hitbox top edge leaves the stage`)
      assert.ok(button.right <= audit.stage.right, `mobile.${chainId}.${index}: hotspot hitbox right edge leaves the stage`)
      assert.ok(button.bottom <= audit.stage.bottom, `mobile.${chainId}.${index}: hotspot hitbox bottom edge leaves the stage`)
    }
    for (let left = 0; left < audit.buttons.length; left += 1) {
      for (let right = left + 1; right < audit.buttons.length; right += 1) {
        const distance = Math.hypot(
          audit.buttons[left].centerX - audit.buttons[right].centerX,
          audit.buttons[left].centerY - audit.buttons[right].centerY,
        )
        assert.ok(distance >= 48, `mobile.${chainId}: hotspot centers ${left + 1}/${right + 1} are only ${distance.toFixed(2)}px apart`)
      }
    }
  }
}

async function captureScreenshot(page, label, options) {
  await page.evaluate(() => document.fonts.ready)
  await assertImagesReady(page, label)
  await waitForTwoPaintFrames(page)
  const screenshot = await page.screenshot(options)
  await assertScreenshotHasContent(page, screenshot, label)
}

async function waitForTheme(page, theme, brandColor) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(
    ({ expectedTheme, expectedColor }) => document.documentElement.dataset.theme === expectedTheme
      && getComputedStyle(document.querySelector('.brand')).color === expectedColor
      && getComputedStyle(document.querySelector('.brand > span')).color === expectedColor,
    { expectedTheme: theme, expectedColor: brandColor },
  )
}

async function assertTextContrast(page, label) {
  const audit = await page.evaluate(() => {
    const colorCanvas = document.createElement('canvas')
    colorCanvas.width = 1
    colorCanvas.height = 1
    const colorContext = colorCanvas.getContext('2d', { willReadFrequently: true })
    const colorCache = new Map()
    const parseColor = (value) => {
      if (!colorContext) return null
      if (colorCache.has(value)) return colorCache.get(value)
      colorContext.clearRect(0, 0, 1, 1)
      colorContext.fillStyle = 'rgba(0, 0, 0, 0)'
      colorContext.fillStyle = value
      colorContext.fillRect(0, 0, 1, 1)
      const [red, green, blue, alpha] = colorContext.getImageData(0, 0, 1, 1).data
      const parsed = [red, green, blue, alpha / 255]
      colorCache.set(value, parsed)
      return parsed
    }
    const composite = (top, bottom) => {
      const alpha = top[3] + bottom[3] * (1 - top[3])
      if (alpha === 0) return [0, 0, 0, 0]
      return [
        (top[0] * top[3] + bottom[0] * bottom[3] * (1 - top[3])) / alpha,
        (top[1] * top[3] + bottom[1] * bottom[3] * (1 - top[3])) / alpha,
        (top[2] * top[3] + bottom[2] * bottom[3] * (1 - top[3])) / alpha,
        alpha,
      ]
    }
    const backgroundFor = (element) => {
      let background = [0, 0, 0, 0]
      let cursor = element
      while (cursor) {
        const layer = parseColor(getComputedStyle(cursor).backgroundColor)
        if (!layer) return null
        background = composite(background, layer)
        if (background[3] >= .999) return background
        cursor = cursor.parentElement
      }
      return composite(background, [255, 255, 255, 1])
    }
    const luminance = (color) => {
      const channels = color.slice(0, 3).map((channel) => {
        const normalized = channel / 255
        return normalized <= .04045 ? normalized / 12.92 : ((normalized + .055) / 1.055) ** 2.4
      })
      return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2]
    }
    const ratioFor = (foreground, background) => {
      const visibleForeground = composite(foreground, background)
      const light = Math.max(luminance(visibleForeground), luminance(background))
      const dark = Math.min(luminance(visibleForeground), luminance(background))
      return (light + .05) / (dark + .05)
    }
    const ownDescriptor = (element) => {
      const id = element.id ? `#${element.id}` : ''
      const classes = [...element.classList].slice(0, 3).map((name) => `.${name}`).join('')
      return `${element.tagName.toLowerCase()}${id}${classes}`
    }
    const descriptor = (element) => element.parentElement
      ? `${ownDescriptor(element.parentElement)} > ${ownDescriptor(element)}`
      : ownDescriptor(element)

    const failures = []
    let audited = 0
    for (const element of document.body.querySelectorAll('*')) {
      if (element.closest('[aria-hidden="true"]')) continue
      if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue
      if (! [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) continue
      const style = getComputedStyle(element)
      const foreground = parseColor(style.color)
      const background = backgroundFor(element)
      if (!foreground || !background) {
        failures.push({ selector: descriptor(element), text: element.textContent.trim().slice(0, 50), parse: { color: style.color, background: style.backgroundColor } })
        continue
      }
      audited += 1
      const fontSize = Number.parseFloat(style.fontSize)
      const fontWeight = Number.parseInt(style.fontWeight, 10) || 400
      const threshold = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700) ? 3 : 4.5
      const ratio = ratioFor(foreground, background)
      if (ratio + .01 < threshold) failures.push({
        selector: descriptor(element),
        text: element.textContent.trim().replace(/\s+/g, ' ').slice(0, 70),
        ratio: Number(ratio.toFixed(2)),
        threshold,
        color: style.color,
        background: background.map((value, index) => index < 3 ? Math.round(value) : Number(value.toFixed(2))),
        fontSize,
        fontWeight,
      })
    }
    return { audited, failures }
  })
  const uniqueFailures = [...new Map(audit.failures.map((failure) => [
    [failure.selector, failure.ratio, failure.threshold, failure.color, failure.background, failure.fontSize, failure.fontWeight].join('|'),
    failure,
  ])).values()]
  assert.ok(audit.audited > 150, `${label}: full-page contrast sweep audited too few visible text nodes (${audit.audited})`)
  assert.equal(
    audit.failures.length,
    0,
    `${label}: ${audit.failures.length}/${audit.audited} visible text nodes fail computed WCAG AA (${uniqueFailures.length} unique styles)\n${JSON.stringify(uniqueFailures, null, 2)}`,
  )
}

async function assertMinimumTextContrast(page, selector, minimum, label) {
  const samples = await page.locator(selector).evaluateAll((elements) => {
    const parseColor = (value) => {
      if (value === 'transparent') return [0, 0, 0, 0]
      if (value.startsWith('color(')) {
        const values = value.match(/-?(?:\d+\.?\d*|\.\d+)/g)?.map(Number) ?? []
        if (values.length < 3) return null
        return [values[0] * 255, values[1] * 255, values[2] * 255, values[3] ?? 1]
      }
      const values = value.match(/-?(?:\d+\.?\d*|\.\d+)/g)?.map(Number) ?? []
      if (values.length < 3) return null
      return [values[0], values[1], values[2], values[3] ?? 1]
    }
    const composite = (top, bottom) => {
      const alpha = top[3] + bottom[3] * (1 - top[3])
      if (alpha === 0) return [0, 0, 0, 0]
      return [
        (top[0] * top[3] + bottom[0] * bottom[3] * (1 - top[3])) / alpha,
        (top[1] * top[3] + bottom[1] * bottom[3] * (1 - top[3])) / alpha,
        (top[2] * top[3] + bottom[2] * bottom[3] * (1 - top[3])) / alpha,
        alpha,
      ]
    }
    const backgroundFor = (element) => {
      let background = [0, 0, 0, 0]
      let cursor = element
      while (cursor) {
        const layer = parseColor(getComputedStyle(cursor).backgroundColor)
        if (!layer) return null
        background = composite(background, layer)
        if (background[3] >= .999) return background
        cursor = cursor.parentElement
      }
      return composite(background, [255, 255, 255, 1])
    }
    const luminance = (color) => {
      const channels = color.slice(0, 3).map((channel) => {
        const normalized = channel / 255
        return normalized <= .04045 ? normalized / 12.92 : ((normalized + .055) / 1.055) ** 2.4
      })
      return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2]
    }
    return elements.map((element) => {
      const foreground = parseColor(getComputedStyle(element).color)
      const background = backgroundFor(element)
      if (!foreground || !background) return { text: element.textContent.trim(), ratio: null }
      const visibleForeground = composite(foreground, background)
      const light = Math.max(luminance(visibleForeground), luminance(background))
      const dark = Math.min(luminance(visibleForeground), luminance(background))
      return { text: element.textContent.trim(), ratio: (light + .05) / (dark + .05) }
    })
  })
  assert.ok(samples.length > 0, `${label}: expected at least one rendered contrast sample`)
  for (const sample of samples) {
    assert.equal(typeof sample.ratio, 'number', `${label}: could not compute contrast for ${sample.text}`)
    assert.ok(sample.ratio + .01 >= minimum, `${label}: ${sample.text} contrast ${sample.ratio.toFixed(2)} is below ${minimum}:1`)
  }
}

async function verifyBrowser() {
  fs.mkdirSync(qaDir, { recursive: true })
  const browser = await chromium.launch({ headless: true, args: ['--allow-file-access-from-files'], ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? {executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH} : {}) })
  const url = pathToFileURL(path.join(root, 'index.html')).href
  const cases = [
    { name: 'desktop', width: 1440, height: 900, fullPage: true },
    { name: 'tablet', width: 768, height: 1024, fullPage: false },
    { name: 'mobile', width: 390, height: 844, fullPage: false },
  ]

  try {
    await assertRenderedSvgGeometry(browser, chains)
    await assertRenderedMarkerOcclusion(browser, chains)
    await assertRenderedSvgClearances(browser)
    for (const item of cases) {
      const page = await browser.newPage({ viewport: { width: item.width, height: item.height }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
      await page.goto(url, { waitUntil: 'load' })
      assertExitSurfaceCopy(await page.locator('#relayExitPolicy').innerText(), '#relayExitPolicy')
      await page.waitForSelector('.chain-panel .panel-head')
      await page.evaluate(() => document.fonts.ready)
      await assertImagesReady(page, `${item.name}-initial`)
      if (item.name === 'desktop' || item.name === 'mobile') await assertMainIllustrationContract(page, item.name)
      if (item.name === 'desktop' || item.name === 'mobile') await assertFirstFoldPalette(page, browser, item.name)
      assert.equal(await page.locator('.chain-tab').count(), 6, `${item.name}: chain tabs`)
      assert.ok(await page.locator('.learning-block li').count() >= 3, `${item.name}: learning objectives`)
      assert.ok(await page.locator('.clock-card').count() >= 5, `${item.name}: recognition clock`)
      assert.equal(await page.locator('#waveCalendarLibrary').getAttribute('open'), null, 'calendar is a reference appendix, not simultaneous holdings')
      assert.equal(await page.locator('#receiptCalendarPanel .calendar-entry:visible').count(), 0)
      await page.locator('#waveCalendarLibrary > summary').click()
      for (const selector of Object.keys(approvedExitSurfaceCopy)) assertExitSurfaceCopy(await page.locator(selector).innerText(), selector)
      assert.equal(await page.locator('#receiptMonthTabs .month-tab').count(), overview.receipt_calendar.months.length, `${item.name}: receipt calendar month tabs`)
      assert.deepEqual(
        await page.locator('#receiptMonthTabs .month-tab').evaluateAll((tabs) => tabs.map((tab) => tab.dataset.receiptMonth)),
        overview.receipt_calendar.months.map((month) => month.month),
        `${item.name}: receipt calendar month order`,
      )
      assert.equal(
        await page.locator('#receiptMonthTabs .month-tab[aria-selected="true"]').getAttribute('data-receipt-month'),
        '2026-09',
        `${item.name}: receipt calendar must open on the 2026-09 cutoff month`,
      )
      assert.equal(await page.locator('.calendar-scope-note').count(), 1, `${item.name}: calendar selection scope note`)
      assert.equal(
        await page.locator('#calendarScopeNote').innerText(),
        overview.receipt_calendar.scope,
        `${item.name}: rendered calendar scope must match the audited data contract`,
      )
      assert.match(
        await page.locator('.calendar-scope-note').innerText(),
        /每條鏈每個月只展示一張代表性 checkpoint.*並非完整事件清單.*(?:IR|事件)/su,
        `${item.name}: representative checkpoint selection rule must be visible`,
      )
      if (item.name === 'mobile') {
        const scrollHint = page.locator('.month-scroll-hint')
        assert.equal(await scrollHint.isVisible(), true, 'mobile: horizontal month-scroll hint must be visible')
        assert.match(await scrollHint.innerText(), /左右滑動.*其他月份/su, 'mobile: month-scroll hint wording')
        const monthStrip = await page.locator('#receiptMonthTabs').evaluate((element) => ({
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
          overflowX: getComputedStyle(element).overflowX,
        }))
        assert.ok(monthStrip.scrollWidth > monthStrip.clientWidth, `mobile: month tabs must actually overflow horizontally ${JSON.stringify(monthStrip)}`)
        assert.ok(['auto', 'scroll'].includes(monthStrip.overflowX), `mobile: month tabs need horizontal scrolling ${JSON.stringify(monthStrip)}`)
      }
      for (const month of overview.receipt_calendar.months) {
        const monthTab = page.locator(`#receiptMonthTabs .month-tab[data-receipt-month="${month.month}"]`)
        await monthTab.click()
        assert.equal(await monthTab.getAttribute('aria-selected'), 'true', `${item.name}.${month.month}: selected month aria state`)
        assert.equal(await page.locator('#receiptMonthTabs .month-tab[aria-selected="true"]').count(), 1, `${item.name}.${month.month}: one selected month`)
        assert.equal(await page.locator('#receiptCalendarPanel').getAttribute('aria-labelledby'), await monthTab.getAttribute('id'), `${item.name}.${month.month}: tabpanel ownership`)
        assert.equal(await page.locator('#receiptCalendarPanel .calendar-entry').count(), 6, `${item.name}.${month.month}: exactly six calendar cards`)
        assert.equal(month.entries.length, 6, `${item.name}.${month.month}: overview must define exactly six chain entries`)
        const expectedReceiptCards = month.entries
          .filter((entry) => entry.no_receipt_reason === null)
          .map((entry) => ({
            chainId: entry.chain_id,
            role: entry.consistent_with_chain_wave ? 'chain' : 'proxy',
          }))
        const renderedReceiptCards = await page.locator('#receiptCalendarPanel .calendar-entry:not(.is-empty)').evaluateAll((cards) => cards.map((card) => ({
          chainId: card.dataset.chainId,
          role: card.dataset.receiptRole,
        })))
        assert.deepEqual(renderedReceiptCards, expectedReceiptCards, `${item.name}.${month.month}: non-empty card receipt roles must match overview`)
        const expectedProxyCount = expectedReceiptCards.filter((entry) => entry.role === 'proxy').length
        const expectedChainCount = expectedReceiptCards.filter((entry) => entry.role === 'chain').length
        assert.equal(await page.locator('#receiptCalendarPanel .calendar-entry.is-proxy[data-receipt-role="proxy"]').count(), expectedProxyCount, `${item.name}.${month.month}: proxy card count`)
        assert.equal(await page.locator('#receiptCalendarPanel .calendar-entry.is-chain-receipt[data-receipt-role="chain"]').count(), expectedChainCount, `${item.name}.${month.month}: chain receipt card count`)
        if (expectedProxyCount > 0) {
          await assertMinimumTextContrast(
            page,
            '#receiptCalendarPanel .calendar-entry.is-proxy .receipt-role',
            4.5,
            `${item.name}.${month.month}: proxy badge WCAG AA`,
          )
        }
        assert.equal(
          await page.locator('#receiptCalendarPanel .calendar-entry.is-proxy').evaluateAll((cards) => cards.filter((card) => card.querySelectorAll('.proxy-boundary').length === 1).length),
          expectedProxyCount,
          `${item.name}.${month.month}: every proxy card must expose exactly one proxy boundary`,
        )
        const expectedStageZeroCount = month.entries.filter((entry) => entry.no_receipt_reason === null && entry.ladder_stage === 0).length
        const stageZeroDueLabels = await page.locator('#receiptCalendarPanel .calendar-entry[data-ladder-stage="0"] .entry-due b').allTextContents()
        assert.equal(stageZeroDueLabels.length, expectedStageZeroCount, `${item.name}.${month.month}: stage-zero due-label count`)
        assert.ok(stageZeroDueLabels.every((label) => label.trim() === '題材觀察日'), `${item.name}.${month.month}: every stage-zero due label must be 題材觀察日`)
        assert.equal(
          await page.locator('#receiptCalendarPanel .entry-stage').count(),
          month.entries.filter((entry) => entry.no_receipt_reason === null).length,
          `${item.name}.${month.month}: receipt ladder stages`,
        )
        assert.equal(
          await page.locator('#receiptCalendarPanel .history-coverage.is-covered').count(),
          month.entries.filter((entry) => entry.no_receipt_reason === null && entry.cadence === 'monthly').length,
          `${item.name}.${month.month}: monthly-revenue cards covered by the descriptive history study`,
        )
        assert.equal(
          await page.locator('#receiptCalendarPanel .history-coverage.is-outside').count(),
          month.entries.filter((entry) => entry.no_receipt_reason === null && entry.cadence !== 'monthly').length,
          `${item.name}.${month.month}: non-monthly cards outside the historical timing study`,
        )
        const historyCoverageCopy = await page.locator('#receiptCalendarPanel .history-coverage').allTextContents()
        assert.ok(historyCoverageCopy.every((text) => /(?:只支持描述性重驗|未納入本次月營收歷史壓測)/u.test(text)), `${item.name}.${month.month}: every receipt must disclose whether the historical study covers it`)
        assert.equal(
          await page.locator('#receiptCalendarPanel .calendar-entry footer a').count(),
          month.entries.reduce((count, entry) => count + entry.source_ids.length, 0),
          `${item.name}.${month.month}: official source links`,
        )
        assert.match(await page.locator('#receiptCalendarPanel').innerText(), new RegExp(month.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `${item.name}.${month.month}: month label`)
        assert.doesNotMatch(
          await page.locator('#receiptCalendarPanel').innerText(),
          /本月只有|本月沒有(?:任何|到期)?收據/u,
          `${item.name}.${month.month}: rendered calendar must not imply the representative checkpoint list is exhaustive`,
        )
      }
      assert.equal(await page.locator('#historyAuditBody .audit-horizons > article').count(), 3, `${item.name}: history audit must render three horizon cards`)
      assert.equal(await page.locator('#historyAuditBody .audit-counter > article').count(), 3, `${item.name}: history audit must render three counter-evidence cards`)
      assert.match(await page.locator('#historyAuditBody .audit-method').innerText(), /2025 年起.*後段驗證/isu, `${item.name}: method plate identifies the holdout split`)
      assert.equal(await page.locator('#historyAuditBody .audit-sample-window span').innerText(), overview.research_status.study.sample_window, `${item.name}: history sample period and forward-calendar boundary`)
      assert.match(await page.locator('#historyAuditBody .audit-verdict').innerText(), /2025\+.*holdout|holdout.*2025\+/isu, `${item.name}: public conclusion identifies the holdout split`)
      for (const [horizonIndex, horizon] of overview.research_status.horizons.entries()) {
        const card = page.locator('#historyAuditBody .audit-horizons > article').nth(horizonIndex)
        assert.equal(await card.locator('.audit-holdout-label').innerText(), '2025 年起驗證樣本', `${item.name}.${horizon.sessions}D: effect split label`)
        assert.match(
          await card.locator('.audit-holdout-sample').innerText(),
          new RegExp(`效果分母：${Number(horizon.holdout_n_obs).toLocaleString('en-US')} 筆.*股票－月份觀測`),
          `${item.name}.${horizon.sessions}D: holdout observation count`,
        )
        assert.match(
          await card.locator('.audit-paired-checkpoints').innerText(),
          new RegExp(`1M ${horizon.one_month.paired_dates}.*3M ${horizon.three_month.paired_dates}`, 's'),
          `${item.name}.${horizon.sessions}D: holdout paired-checkpoint counts`,
        )
        const fullSample = await card.locator('.audit-full-sample').innerText()
        assert.match(fullSample, /全期可用樣本（與上方效果分母分開）/u, `${item.name}.${horizon.sessions}D: full-period eligibility boundary`)
        assert.match(
          fullSample,
          new RegExp(`${horizon.n_dates} 個觀察日.*${Number(horizon.n_obs).toLocaleString('en-US')} 筆股票－月份觀測.*${Number(horizon.unique_stocks).toLocaleString('en-US')} 檔股票`, 's'),
          `${item.name}.${horizon.sessions}D: full-period eligibility counts`,
        )
      }
      const historySourceHrefs = await page.locator('#historyAuditBody .audit-source-links a').evaluateAll((links) => links.map((link) => link.getAttribute('href')))
      assert.deepEqual(
        historySourceHrefs,
        [...overview.research_status.data_sources.map((source) => source.url), overview.research_status.study.artifact_href],
        `${item.name}: history audit must expose three data-source links and one study artifact link`,
      )
      assert.match(await page.locator('#historyAuditBody').innerText(), /不能單獨授權進場或加碼/, `${item.name}: history audit must reject standalone entry or add authorization`)
      await page.locator('#waveCalendarLibrary > summary').click()
      assert.equal(await page.locator('.global-edge').count(), overview.global_edges.length, `${item.name}: global edges`)
      assert.equal(await page.locator('.breadth-gates article').count(), 5, `${item.name}: market breadth gates`)
      assert.equal(await page.locator('.river-card').count(), 6, `${item.name}: market breadth rivers`)
      assert.equal(await page.locator('.object-explainer').count(), 1, `${item.name}: object explainer`)
      assert.equal(await page.locator('.competition-card').count(), 3, `${item.name}: three-stock competition board`)
      assert.equal(await page.locator('.competition-order-note').count(), 3, `${item.name}: every stock card repeats its rank boundary`)
      assert.equal(await page.locator('.competition-card .receipt-rail').count(), 3, `${item.name}: receipt-stage rails`)
      assert.equal(await page.locator('.competition-card .receipt-rail .is-current').count(), 3, `${item.name}: one current receipt stage per stock`)
      assert.ok(await page.locator('.competition-card footer a').count() >= 3, `${item.name}: each stock card must expose first-party evidence`)
      assert.match(await page.locator('.comparison-boundary').innerText(), /比較邊界/)
      assert.ok((await page.locator('.comparison-boundary').innerText()).includes(chains[0].competition.ranking_rule), 'ranking boundary must match the canonical statement')
      assert.deepEqual(await page.locator('.competition-card > header i').allTextContents(), ['A', 'B', 'C'], `${item.name}: unranked AI-server cards must use research seats`)
      assert.match(await page.locator('.competition-card dl').first().innerText(), /資料說的是什麼/)
      assert.match(await page.locator('.competition-card dl').first().innerText(), /已確認到哪一步/)
      await assertReceiptScopeConsistency(page, `${item.name}.ai-server`)
      assert.match(await page.locator('.wave-board').innerText(), /追蹤哪門生意/)
      for (const [selector, minimum] of [['.receipt-rail span', 11], ['.competition-card dt', 11], ['.competition-card footer a', 11], ['.competition-card dd', 13]]) {
        const size = await page.locator(selector).first().evaluate((element) => parseFloat(getComputedStyle(element).fontSize))
        assert.ok(size >= minimum, `${item.name}: ${selector} too small ${size}px`)
      }
      assert.ok(await page.locator('.object-layer-list button').count() >= 4, `${item.name}: object layer controls`)
      if (item.name === 'desktop' || item.name === 'mobile') await assertRenderedAssetContract(page, chains, item.name)
      assert.equal(await page.locator('#fundamentalDriverButtons .driver-button').count(), 6, `${item.name}: six fundamental engines`)
      assert.equal(await page.locator('#priceLayerButtons .driver-button').count(), 3, `${item.name}: three price-layer variables`)
      assert.match(await page.locator('#receiptBridge').innerText(), /財報.*收據/)
      assert.equal(await page.locator('#chainPanel').getAttribute('aria-live'), null, `${item.name}: full panel must not be an aria-live region`)
      const countOnce = await page.locator('.count-once-rule').innerText()
      assert.match(countOnce, /CSP/)
      assert.match(countOnce, /只在終端需求層記一筆/)
      assert.match(countOnce, /IC 載板.*同一層.*只能記一次/s)
      assert.match(await page.locator('#heroAsOf').innerText(), /^六鏈教材截至 2026-09-02\(Wed\)$/)
      const observerUrl = 'https://34-80-207-76.sslip.io/invest-class/materials/market-observer.html'
      assert.equal(await page.locator('.primary-action').getAttribute('href'), observerUrl, `${item.name}: primary route must open the current full-market observer`)
      assert.equal(await page.locator('.site-header nav a').first().getAttribute('href'), observerUrl, `${item.name}: navigation must lead with the current observer`)
      const heroPlate = await page.locator('.hero-research-plate').innerText()
      assert.match(heroPlate, /20 個產業方向.*9\/18 收盤價.*9\/16 收盤計分.*2026-09-18\(Fri\)/s, `${item.name}: observer and classroom dates must be distinguished`)
      assert.doesNotMatch(heroPlate, /(?<![-/])\b[1-9]\d{3}\b(?![-/])|[0-9]+\s*分(?!鐘)/u, `${item.name}: stock tickers and scored rankings must not be duplicated in the hero`)
      assert.deepEqual(await page.locator('.site-header nav a').nth(3).innerText(), '9/16計分・簡報 ↗')
      assert.deepEqual(await page.locator('.site-header nav a').nth(4).innerText(), '9/16計分・課後 ↗')

      const paletteState = await page.evaluate(() => {
        const toHex = (value) => {
          const channels = value.match(/\d+(?:\.\d+)?/g)?.slice(0, 3).map(Number) ?? []
          return channels.length === 3 ? `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`.toUpperCase() : value
        }
        const sample = (selector) => {
          const style = getComputedStyle(document.querySelector(selector))
          return { color: toHex(style.color), background: toHex(style.backgroundColor) }
        }
        return {
          body: sample('body'),
          hero: sample('.hero-grid'),
          heroPlate: sample('.hero-research-plate'),
          answer: sample('.breadth-answer'),
          river: sample('.river-card'),
          panel: sample('.chain-panel'),
        }
      })
      assert.equal(paletteState.body.background, '#17161C', `${item.name}: continuous Eigengrau field`)
      assert.deepEqual(paletteState.hero, { color: '#D2B39D', background: '#17161C' }, `${item.name}: hero must use the continuous dark field`)
      assert.deepEqual(paletteState.heroPlate, { color: '#17161C', background: '#D2B39D' }, `${item.name}: hero reading copy must remain on a Milk Toast plate`)
      assert.deepEqual(paletteState.answer, { color: '#D2B39D', background: '#17161C' }, `${item.name}: breadth dark plate`)
      assert.deepEqual(paletteState.river, { color: '#17161C', background: '#D2B39D' }, `${item.name}: river reading plate`)
      assert.deepEqual(paletteState.panel, { color: '#D2B39D', background: '#17161C' }, `${item.name}: technical console palette`)
      await assertTextContrast(page, `${item.name}-dark`)

      const portraitWidths = await page.locator('.system-portrait').evaluate((figure) => ({
        figure: figure.getBoundingClientRect().width,
        image: figure.querySelector('img').getBoundingClientRect().width,
        figureBottom: figure.getBoundingClientRect().bottom,
        captionBottom: figure.querySelector('figcaption').getBoundingClientRect().bottom,
      }))
      assert.ok(portraitWidths.image <= portraitWidths.figure + 1, `${item.name}: system portrait must stay inside its figure`)
      assert.ok(Math.abs(portraitWidths.figureBottom - portraitWidths.captionBottom) <= 1, `${item.name}: system portrait must not stretch below its caption`)

      const secondObjectLayer = page.locator('.object-layer-list button').nth(1)
      const secondObjectLabel = await secondObjectLayer.locator('b').innerText()
      await secondObjectLayer.click()
      assert.match(await page.locator('.object-detail').innerText(), new RegExp(secondObjectLabel), `${item.name}: object layer detail updates`)
      assert.equal(await secondObjectLayer.getAttribute('aria-selected'), 'true', `${item.name}: object layer selected state`)

      if (item.name === 'mobile') {
        for (const selector of ['#themeToggle', '#classroomToggle', '.object-hotspots button']) {
          const box = await page.locator(selector).first().boundingBox()
          assert.ok(box.width >= 44 && box.height >= 44, `mobile: ${selector} must remain at least 44x44, got ${JSON.stringify(box)}`)
        }
        assert.ok((await page.locator('#themeToggle').getAttribute('aria-label'))?.length > 0, 'mobile: theme toggle accessible name')
        assert.ok((await page.locator('#classroomToggle').getAttribute('aria-label'))?.length > 0, 'mobile: classroom toggle accessible name')
        await assertMobileObjectGeometry(page)
      }

      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'auto' }))
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))

      await page.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'p', metaKey: true })))
      assert.equal(await page.locator('body').evaluate((body) => body.classList.contains('classroom-mode')), false, `${item.name}: Cmd+P must not toggle classroom mode`)

      if (item.name === 'desktop') {
        const boxes = {}
        for (const id of ['two-nanometer', 'hbm', 'pcb-ccl', 'advanced-packaging', 'ai-server', 'heavy-electrical']) {
          boxes[id] = await page.locator(`[data-topology="${id}"]`).boundingBox()
        }
        assert.ok(boxes['two-nanometer'].x < boxes['advanced-packaging'].x, 'desktop topology: N2 must sit upstream of packaging')
        assert.ok(boxes.hbm.x < boxes['advanced-packaging'].x, 'desktop topology: HBM must sit upstream of packaging')
        assert.ok(boxes['pcb-ccl'].x < boxes['advanced-packaging'].x, 'desktop topology: PCB/CCL must sit upstream of packaging')
        assert.ok(boxes['advanced-packaging'].x < boxes['ai-server'].x, 'desktop topology: packaging must sit upstream of AI server')
        assert.ok(boxes['ai-server'].x < boxes['heavy-electrical'].x, 'desktop topology: AI server demand must sit before grid load')
      }
      await assertNoPageOverflow(page, item.name)
      await captureScreenshot(page, item.name, { path: path.join(qaDir, `${item.name}.png`), fullPage: item.fullPage })
      if (item.name === 'desktop') await captureScreenshot(page, 'desktop-top', { path: path.join(qaDir, 'desktop-top.png'), fullPage: false })

      await page.locator('#themeToggle').click()
      await waitForTheme(page, 'light', 'rgb(23, 22, 28)')
      await assertTextContrast(page, `${item.name}-warm`)
      if (item.name === 'desktop') {
        const warmState = await page.evaluate(() => {
          const style = getComputedStyle(document.body)
          const sample = (selector) => {
            const target = getComputedStyle(document.querySelector(selector))
            return { color: target.color, background: target.backgroundColor }
          }
          return {
            theme: document.documentElement.dataset.theme,
            background: style.backgroundColor,
            meta: document.querySelector('meta[name="theme-color"]').content,
            river: sample('.river-card'),
            portrait: sample('.system-portrait'),
          }
        })
        assert.deepEqual(warmState, {
          theme: 'light',
          background: 'rgb(210, 179, 157)',
          meta: '#D2B39D',
          river: { color: 'rgb(210, 179, 157)', background: 'rgb(23, 22, 28)' },
          portrait: { color: 'rgb(210, 179, 157)', background: 'rgb(23, 22, 28)' },
        }, 'desktop: warm-paper theme palette')
        await assertNoPageOverflow(page, 'desktop-warm')
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'auto' }))
        await captureScreenshot(page, 'desktop-warm', { path: path.join(qaDir, 'desktop-warm.png'), fullPage: false })
      }
      await page.locator('#themeToggle').click()
      await waitForTheme(page, 'dark', 'rgb(210, 179, 157)')

      const sourceHrefs = await page.locator('.source-link').evaluateAll((links) => links.map((link) => link.href))
      assert.ok(sourceHrefs.length >= 2, `${item.name}: source links`)
      for (const href of sourceHrefs) assert.equal(new URL(href).protocol, 'https:', `${item.name}: source protocol`)

      const answer = page.locator('#exerciseAnswer')
      assert.equal(await answer.isHidden(), true, `${item.name}: answer initially hidden`)
      await page.locator('.reveal-answer').click()
      assert.equal(await answer.isVisible(), true, `${item.name}: answer reveal`)

      const firstTab = page.locator('.chain-tab').first()
      await firstTab.focus()
      await firstTab.press('ArrowRight')
      assert.equal(await page.locator('.chain-tab[aria-selected="true"]').getAttribute('data-chain-id'), 'advanced-packaging', `${item.name}: keyboard tab switch`)

      if (item.name === 'desktop' || item.name === 'mobile') {
        await page.evaluate(() => {
          document.activeElement?.blur()
          const target = document.querySelector('.chain-console')
          if (target) window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 74, behavior: 'auto' })
        })
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        await captureScreenshot(page, `${item.name}-panel`, { path: path.join(qaDir, `${item.name}-panel.png`), fullPage: false })
        await page.locator('.competition-block').scrollIntoViewIfNeeded()
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        await captureScreenshot(page, `${item.name}-competition`, { path: path.join(qaDir, `${item.name}-competition.png`), fullPage: false })
        if (item.name === 'desktop') {
          for (const chain of chains) {
            await page.locator(`.chain-tab[data-chain-id="${chain.id}"]`).click()
            await assertImagesReady(page, `desktop.${chain.id}`)
            assert.equal(await page.locator('.competition-card').count(), 3, `desktop.${chain.id}: competition cards`)
            assert.deepEqual(
              await page.locator('.competition-card code').allTextContents(),
              chain.competition.members.map((member) => member.ticker),
              `desktop.${chain.id}: competition ticker order`,
            )
            assert.deepEqual(
              await page.locator('.competition-card > header i').allTextContents(),
              chain.competition.display_order === 'rank' ? ['01', '02', '03'] : ['A', 'B', 'C'],
              `desktop.${chain.id}: rank numbers require a common metric`,
            )
            assert.equal(
              await page.locator('.competition-metric').count(),
              chain.competition.display_order === 'rank' ? 3 : 0,
              `desktop.${chain.id}: only ranked cards show numeric comparison values`,
            )
            assert.deepEqual(
              await page.locator('.competition-card').evaluateAll((cards) => cards.map((card) => card.dataset.nextCheckpointMonth)),
              chain.competition.members.map((member) => member.next_checkpoint_month ?? 'undated'),
              `desktop.${chain.id}: company checkpoint months must match chain JSON`,
            )
            const renderedCompanyWaveRows = await page.locator('.competition-card').evaluateAll((cards) => cards.map((card) => Object.fromEntries(
              [...card.querySelectorAll('dl > div')].map((row) => [
                row.querySelector('dt')?.innerText.trim(),
                row.querySelector('dd')?.innerText.trim().replace(/\s+/g, ' '),
              ]),
            )))
            for (const [memberIndex, member] of chain.competition.members.entries()) {
              const rows = renderedCompanyWaveRows[memberIndex]
              const nodeLabels = member.node_ids
                .map((nodeId) => chain.flow.nodes.find((node) => node.id === nodeId)?.label ?? nodeId)
                .join(' → ')
              const checkpointLabel = member.next_checkpoint_month
                ? `${member.next_checkpoint_month} · ${member.next_checkpoint_label}`
                : member.next_checkpoint_label
              assert.equal(rows['所在產業節點'], nodeLabels, `desktop.${chain.id}.${member.ticker}: industry-node bridge`)
              assert.ok(rows['下一個驗證窗口']?.startsWith(checkpointLabel), `desktop.${chain.id}.${member.ticker}: wave-month bridge`)
              assert.equal(rows['為何排在此窗口'], member.why_this_window, `desktop.${chain.id}.${member.ticker}: timing rationale bridge`)
            }
            await assertReceiptScopeConsistency(page, `desktop.${chain.id}`)
            await assertTextContrast(page, `desktop.${chain.id}`)
            await assertNoPageOverflow(page, `desktop.${chain.id}`)
          }
        }
      }
      await page.close()
    }

    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
    await page.goto(url, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    await assertImagesReady(page, 'classroom-dark-initial')
    await page.locator('#classroomToggle').click()
    const darkClassroomBackground = await page.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor)
    assert.equal(darkClassroomBackground, 'rgb(23, 22, 28)', 'dark theme classroom must use Eigengrau')
    await page.locator('#classroomExit').click()
    await page.locator('#themeToggle').click()
    await waitForTheme(page, 'light', 'rgb(23, 22, 28)')
    await page.locator('#classroomToggle').click()
    await page.waitForFunction(() => document.body.classList.contains('classroom-mode')
      && getComputedStyle(document.body).backgroundColor === 'rgb(23, 22, 28)')
    assert.equal(await page.locator('body').getAttribute('class'), 'classroom-mode', 'classroom mode class')
    assert.equal(await page.locator('#classroomBar').getAttribute('aria-hidden'), 'false', 'classroom toolbar visible')
    assert.match(await page.locator('#classroomTitle').innerText(), /^01｜AI 伺服器/)
    assert.equal(await page.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor), darkClassroomBackground, 'warm-paper theme must not leak into dark-room classroom mode')
    await page.locator('#classroomNext').click()
    assert.match(await page.locator('#classroomTitle').innerText(), /^02｜先進封裝/)
    for (const selector of ['.evidence-state', '.claim-meta', '.status-row span', '.block-label']) {
      const size = await page.locator(selector).first().evaluate((element) => parseFloat(getComputedStyle(element).fontSize))
      assert.ok(size >= 14, `classroom: ${selector} too small ${size}px`)
    }
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await assertNoPageOverflow(page, 'classroom')
    await assertTextContrast(page, 'classroom-from-warm')
    await captureScreenshot(page, 'classroom', { path: path.join(qaDir, 'classroom.png'), fullPage: false })
    await page.locator('#classroomExit').click()
    assert.equal(await page.locator('body').getAttribute('class'), '', 'classroom exit')
    await page.close()
  } finally {
    await browser.close()
  }
}

validateCourseMaterials()
validatePackagedResources()
validatePaletteFiles()
const chains = validateData()
if (verifyGeometryOnly) {
  await verifyRenderedSvgGeometryOnly(chains)
  console.log(`GEOMETRY_VERIFY_PASS chains=${chains.length} rendered_svg=true rendered_webp_marker_occlusion=true mobile_layout=skipped`)
} else {
  const sha256 = verifyBundle(overview, chains)
  const qaManifest = validateQaManifestPreflight()
  await verifyBrowser()
  const finalizedQaManifest = finalizeQaManifest(qaManifest)
  assertFinalReviewSignoff()
  console.log(`VERIFY_PASS chains=${chains.length} data_sha256=${sha256} source_tree_sha256=${finalizedQaManifest.source_tree_sha256} viewports=desktop,tablet,mobile,classroom`)
}
