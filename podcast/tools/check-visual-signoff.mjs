#!/usr/bin/env node
import { createRequire } from 'node:module'
import { researchRoleFromArgs, restrictResearchPopulation, researchCardReceiptPath } from './lib/research-card-lane.mjs'
import { fridayArtifactFileForPath } from './lib/friday-copy-amendment.mjs'
// check-visual-signoff.mjs — 人眼看過的 receipt（R33 §C3）
//
// 為什麼機械 gate 不夠：有些東西驗不了——bar 寬度比例「看起來」對不對、
// kicker 文案「像不像韭菜之聲會講的話」、同系列卡滑過去故事連不連貫、
// 是不是「靜帳」那個感覺（#F4EEE1/#F0501C、數字是主角）。
//
// 但「必須人眼看」不等於「靠人記得看」。receipt 把它變成可查的狀態：
// 簽核綁在**當時那幾張 PNG 的 sha256** 上，PNG 重 render 後舊簽核自動失效。
//
// 用法：
//   node tools/check-visual-signoff.mjs ep42                     # 驗
//   node tools/check-visual-signoff.mjs ep42 --sign 奎叔 --scope 循環融資 [--note "..."]   # 簽
//
// ⚠ --scope 是 2026-08-01 補的，因為舊版一簽就把 ep<N>/ 底下**所有** PNG 收進同一個簽名。
// 實際踩到：用戶只說「循環融資七張核准」，一簽卻把另外兩個系列 30 張一起蓋章，
// 其中 26 張的前一版簽核人是 `Claude`、note 是 null（純自簽）——等於把自簽洗成本人簽。
// 現在一次只能簽一個系列，沒被任何 scope 涵蓋的圖一律 FAIL。
import { hasFridayCopy, resolveFridayCopy, amendedVisualReceipt } from './lib/friday-copy-amendment.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

import { inspectCardOutputApplicability } from './lib/card-output-applicability.mjs'

const podcastDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const epArg = process.argv[2]
if (!epArg) { console.error('用法：node tools/check-visual-signoff.mjs ep42 [--sign <人>]'); process.exit(2) }
const epDir = path.join(podcastDir, epArg)
let researchRole
try { researchRole = researchRoleFromArgs(podcastDir, epArg) }
catch (error) { console.error(error.message); process.exit(1) }
if (!fs.existsSync(epDir)) { console.error(`找不到 ${epArg}/`); process.exit(2) }
const arg = (n) => { const i = process.argv.indexOf(n); return i !== -1 ? process.argv[i + 1] : null }
const signBy = arg('--sign')
const scope = arg('--scope')
const receiptPath = researchCardReceiptPath(podcastDir, epArg, researchRole, 'visual-signoff.json')

try { if (!researchRole?.lifecycle && hasFridayCopy(podcastDir, epArg)) resolveFridayCopy({ podcastDir, episodeArg: epArg }) }
catch (error) { console.error(error.message); process.exit(1) }
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(fridayArtifactFileForPath(f))).digest('hex')
let population
try {
  population = inspectCardOutputApplicability(epDir, { receiptNames: ['visual-signoff.json'] })
  population = restrictResearchPopulation(population, researchRole)
} catch (error) {
  console.error(`REFUSE: card artifact discovery 失敗：${error.message}`)
  process.exit(2)
}
if (population.errors.length) {
  for (const error of population.errors) console.error(`❌ ${error}`)
  console.error('FAIL: 無法判定視覺簽核是否適用')
  process.exit(1)
}
const pngs = population.imageFiles.map(({ rel, abs }) => ({ rel, sha256: sha(abs) }))
if (!pngs.length) {
  if (population.signals.length) {
    console.error(`❌ ${epArg} 的 rendered card population 是 0，但獨立適用性證據非空：`)
    for (const signal of population.signals) console.error(`   ${signal}`)
    console.error('FAIL: 應存在的卡圖已缺失；空 image 集合不能自行證明「視覺簽核不適用」')
    process.exit(1)
  }
  console.log(`${epArg} 沒有卡圖 — 視覺簽核不適用`)
  process.exit(0)
}

if (signBy) {
  if (!scope) {
    console.error('❌ 必須帶 --scope <系列目錄名>。一次簽一個系列，不准一次蓋整集。')
    console.error(`   可簽的系列：${[...new Set(pngs.map((p) => p.rel.includes('/') ? p.rel.split('/')[0] : '.'))].join('、')}`)
    process.exit(2)
  }
  const inScope = pngs.filter((p) => (p.rel.includes('/') ? p.rel.split('/')[0] : '.') === scope)
  if (!inScope.length) { console.error(`❌ ${scope}/ 底下沒有卡圖`); process.exit(2) }

  const prior = fs.existsSync(receiptPath) ? JSON.parse(fs.readFileSync(fridayArtifactFileForPath(receiptPath), 'utf8')) : {}
  const reviews = (prior.reviews ?? []).filter((r) => r.scope !== scope)
  reviews.push({
    scope,
    reviewed_by: signBy,
    reviewed_at: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium' }).format(new Date()),
    note: arg('--note') ?? null,
    pngs: inScope,
  })
  reviews.sort((a, b) => a.scope.localeCompare(b.scope))
  const receipt = {
    _purpose: '人眼看過的憑證。綁在當時那幾張 PNG 的 sha256 上——重 render 後這份自動失效，不是靠人記得重看。',
    _scope_rule: '一次簽一個系列。沒被任何 scope 涵蓋的卡圖＝沒人看過，一律 FAIL；不得用「簽了整集」代替「看了那個系列」。',
    _what_human_checks: prior._what_human_checks ?? [
      'bar 寬度比例看起來對不對（機械只驗數值，驗不了視覺平衡）',
      'kicker 文案像不像韭菜之聲會講的話',
      '同系列卡滑過去敘事連不連貫',
      '品牌感：#F4EEE1/#F0501C、數字是主角',
    ],
    episode: epArg.toUpperCase(),
    reviews,
  }
  fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`)
  console.log(`SIGNED: ${epArg.toUpperCase()} / ${scope} — ${inScope.length} 張，簽核人 ${signBy}`)
  const covered = new Set(reviews.flatMap((r) => r.pngs.map((x) => x.rel)))
  const rest = pngs.filter((p) => !covered.has(p.rel))
  if (rest.length) console.warn(`⚠ 還有 ${rest.length} 張沒有任何簽核：${[...new Set(rest.map((p) => p.rel.split('/')[0]))].join('、')}`)
  process.exit(0)
}

console.log(`=== 視覺簽核（${epArg.toUpperCase()}）===\n`)
if (!fs.existsSync(receiptPath)) {
  console.error(`❌ 沒有 visual-signoff.json — ${pngs.length} 張卡圖沒有人眼看過的紀錄`)
  console.error('   機械 gate 驗不了視覺平衡、文案聲音、跨卡敘事、品牌感。')
  console.error(`   看完後簽：node tools/check-visual-signoff.mjs ${epArg} --sign <你的名字>`)
  process.exit(1)
}
let r = JSON.parse(fs.readFileSync(fridayArtifactFileForPath(receiptPath), 'utf8'))
try { if (!researchRole?.lifecycle && hasFridayCopy(podcastDir, epArg)) r = amendedVisualReceipt(podcastDir, epArg, r) }
catch (error) { console.error(error.message); process.exit(1) }
let fail = 0

// 舊格式（單一 reviewed_by + 平坦 pngs）＝一簽蓋整集，已廢止
if (!r.reviews) {
  console.error(`❌ 舊格式 receipt（reviewed_by=${r.reviewed_by ?? '空'}）— 一個簽名蓋整集，無法分辨哪個系列真的被看過`)
  console.error(`   逐系列重簽：node tools/check-visual-signoff.mjs ${epArg} --sign <你的名字> --scope <系列>`)
  process.exit(1)
}

const now = new Map(pngs.map((p) => [p.rel, p.sha256]))
const covered = new Map()
let carouselMechanicalModule=null
if(r.reviews?.some(rev=>Object.hasOwn(rev,'mechanical_transition'))){
  try{carouselMechanicalModule=await import('./lib/friday-mechanical-release.mjs')}
  catch(error){console.error(`REFUSE: carousel mechanical reader load: ${error.message}`);process.exit(1)}
}
// Do not treat a typed marker or a combined reviewed_by string as two people.
// Rebuild from the exact two original 1080/240 findings and signed image bytes.
function companionMechanicalVisualErrors(rev) {
  try {
    if(!['weekly_taiwan_watch','weekly_event_review'].includes(researchRole?.role))throw Error('fixed companion role required')
    const {expectedFridayCompanionHumanReceipts}=createRequire(import.meta.url)('./lib/friday-companion-human-receipts.mjs')
    const expected=expectedFridayCompanionHumanReceipts({podcastDir,episode:epArg,role:researchRole.role}).visual.reviews[0]
    return isDeepStrictEqual(rev,expected)?[]:['companion mechanical visual differs from the original pair']
  }catch(error){return [`companion mechanical visual: ${error.message}`]}
}
function carouselMechanicalVisualErrors(rev) {
  try {
    const {expectedFridayCarouselHumanReceipts}=carouselMechanicalModule
    const expected=expectedFridayCarouselHumanReceipts({root:podcastDir,episodeArg:epArg}).visual.reviews[0]
    return isDeepStrictEqual(rev,expected)?[]:['carousel mechanical visual differs from original pair']
  }catch(error){return [`carousel mechanical visual: ${error.message}`]}
}
for (const rev of r.reviews) {
  if (researchRole && rev.scope !== researchRole.scope) continue
  if(Object.hasOwn(rev,'mechanical_transition')){
    const errors=rev.mechanical_transition?.schema_version==='friday-companion-human-materialization/v1'?companionMechanicalVisualErrors(rev):carouselMechanicalVisualErrors(rev)
    if(errors.length){for(const error of errors)console.error(`❌ ${error}`);fail+=errors.length;continue}
  }
  if (!rev.reviewed_by) { console.error(`❌ ${rev.scope}: reviewed_by 是空的 — 沒有人負責就不是簽核`); fail += 1; continue }
  for (const p of rev.pngs) covered.set(p.rel, { sha: p.sha256, by: rev.reviewed_by, at: rev.reviewed_at, scope: rev.scope })
}

const changed = [...now].filter(([rel, s2]) => covered.has(rel) && covered.get(rel).sha !== s2)
const uncovered = [...now.keys()].filter((rel) => !covered.has(rel))
const removed = [...covered.keys()].filter((rel) => !now.has(rel))

for (const rev of r.reviews) {
  const n = rev.pngs.filter((p) => now.has(p.rel)).length
  console.log(`  ${rev.scope}：${n} 張 · ${rev.reviewed_by} · ${rev.reviewed_at}`)
}
console.log('')

if (changed.length) {
  console.error(`❌ ${changed.length} 張卡圖在簽核後重 render 過：`)
  for (const [rel] of changed) console.error(`   ${rel}`)
  console.error('   舊簽核不適用於新圖 — 重看後重簽該系列')
  fail += 1
}
if (uncovered.length) {
  const series = [...new Set(uncovered.map((rel) => rel.includes('/') ? rel.split('/')[0] : '.'))]
  console.error(`❌ ${uncovered.length} 張卡圖沒有任何人看過（系列：${series.join('、')}）`)
  console.error(`   逐系列簽：node tools/check-visual-signoff.mjs ${epArg} --sign <你的名字> --scope <系列>`)
  fail += 1
}
if (removed.length) {
  console.error(`❌ 簽核裡有 ${removed.length} 張圖已不存在：`)
  for (const rel of removed) console.error(`   ${rel}`)
  fail += 1
}

if (fail) { console.error(`\nFAIL: 視覺簽核不完整`); process.exit(1) }
console.log(`✅ ${pngs.length} 張卡圖全部有具名簽核且未再變動`)
console.log('\nPASS: 視覺簽核有效')
