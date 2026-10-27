// Development-only EP64 R4 R3 rebuild; default copy is the current reviewed correction. Preserved prior inputs, published cards and recording remain read-only.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateWeeklyTaiwanWatchCalendar, serializeJson, hashText } from './lib/weekly-taiwan-watch.mjs'
import { prepareEventReviewRender } from './prepare-event-review-render.mjs'

export function validatePublicationChronology(posts) {
  const post = posts.find(p => p.shortcode === 'DebiJCVlNHe')
  if (post?.published_at_taipei !== '2026-10-13(Tue) 17:54:21 +0800') throw Error('EP62 event publication differs')
  return { public_url: post.url, published_at: '2026-10-13T17:54:21+08:00', original_observation_start: '2026-10-12', original_observation_end: '2026-10-13', material_eligible_for_prepublication_verification: false, guidance_and_close_observed_after_publication: true }
}
function pinnedRead(root, name, expected) {
  const raw = fs.readFileSync(path.join(root, name))
  if (hashText(raw) !== expected) throw Error('preserved input drift: ' + name)
  return raw
}
export function prepareEp64EventReviewedRepair(reviewRoot, outRoot) {
  const root = fs.realpathSync(reviewRoot), out = path.resolve(outRoot)
  if (!(path.dirname(out) === root && /^cards-r4-events(?:-[A-Za-z0-9-]+)?$/u.test(path.basename(out))) && out !== path.join(root, 'cards-r4-events/r3/formal-cli')) throw Error('R4 output must be an explicit new event review directory')
  const prior = path.join(root, 'cards-parallel-b/runtime/source')
  const priorRecipe = JSON.parse(fs.readFileSync(path.join(root, 'cards-parallel-b/event-recipe-r3.json')))
  const preserved = Object.fromEntries(Object.entries(priorRecipe.inputs).map(([name, sha]) => [name, pinnedRead(prior, name, sha)]))
  const feed = JSON.parse(preserved['calendar-feed.json']), editorial = JSON.parse(preserved['editorial.json'])
  if (editorial.review.status !== 'pending') throw Error('R4 repair requires pending source')
  const beforeFeed = structuredClone(feed), beforeEditorial = structuredClone(editorial)
  const chronology = validatePublicationChronology(JSON.parse(fs.readFileSync(path.join(root, 'cards-parallel-a/evidence/public-posts.json'))))
  const owner = fs.readFileSync(path.join(root, 'ep62-owner-confirm.md'), 'utf8')
  if (!owner.includes('沒有 2026-10-12(Mon) 開盤前的其他公開版本')) throw Error('owner publication boundary absent')
  const receipt = JSON.parse(fs.readFileSync(path.join(root, 'integrate-sources/source-manifest.json'))).find(s => s.source_id === 'tsmc-1008-news')
  const endpointRaw = pinnedRead(root, 'integrate-sources/network/tsmc-1008-news.raw', receipt.sha256)
  if (!endpointRaw.toString().includes('收2550元') || !endpointRaw.toString().includes('2026-10-08')) throw Error('10/08 same-day news anchors absent')
  feed.sources.push({ source_id: 'tsmc-1008-news', kind: 'news', authority_id: null, publisher: 'MoneyDJ', citation_label: 'MoneyDJ', title: '2026-10-08(Thu)台視授權MoneyDJ盤後：台積電收2550元', url: receipt.url, published_or_updated_at: '2026-10-08', retrieved_at: '2026-10-17T00:42:32+08:00', raw_sha256: receipt.sha256, retrieval_status: 'fetched', retrieval_note: null })
  const material = feed.candidates.find(e => e.event_id === 'tw-ccl-trust-check-20261012')
  material.title = '材料兩日檢查的事後回看'
  const guidance = feed.candidates.find(e => e.event_id === 'tw-tsmc-conference-20261015')
  guidance.evidence_groups = [{ claim_id: 'tsmc-guidance', source_ids: ['tsmc-6k-3q26', 'udn-q4-20261015'] }]
  const close = feed.candidates.find(e => e.event_id === 'tw-tsmc-close-check-20261016')
  close.evidence_groups[0].source_ids.push('tsmc-1008-news')
  const selected = new Set(feed.candidates.flatMap(e => e.evidence_groups.flatMap(g => g.source_ids)))
  feed.sources = feed.sources.filter(s => selected.has(s.source_id))
  // Verify actual raw bytes and value anchors before building the new candidate.
  const rawById = new Map(feed.sources.map(s => [s.source_id, s.source_id === 'tsmc-1008-news' ? endpointRaw : pinnedRead(root, 'cards-parallel-b/source-archive/' + s.raw_sha256 + '.raw', s.raw_sha256)]))
  for (const [id, anchors] of [['tsmc-6k-3q26', ['$46.72 billion', 'US$52.3 billion', 'US$54.3 billion']], ['udn-q4-20261015', ['467.2', '523', '543', '65-67%', '2026-10-15']]]) {
    if (!anchors.every(a => rawById.get(id).toString().includes(a))) throw Error('guidance / Q3 baseline anchors absent: ' + id)
  }
  editorial.authored_from = 'EP62 IG DebiJCVlNHe 2026-10-13(Tue)17:54:21+0800公開原件及本人發布聲明；材料10/12–13只作事後回看，台積電10/15法說與10/16收盤為公開後追蹤。價格與指引逐頁綁官方及同日新聞；主持人判斷回讀已錄EP64原稿，不改原call或錄音事實。'
  editorial.slots[1].details[0].label = '前季基準'
  const feedRaw = serializeJson(feed), calendar = generateWeeklyTaiwanWatchCalendar(feed, feedRaw), calendarRaw = serializeJson(calendar)
  editorial.calendar_sha256 = hashText(calendarRaw)
  const recipe = structuredClone(priorRecipe)
  const overrides = {
    'cover.headline': '台積電指引看增，\n新錢仍先留現金',
    'cover.question': '第四季營收指引高於第三季，價格未回前週；高倍數股票仍等外資買盤與股價一起轉強。',
    'slots.tw-ccl-trust-check-20261012.headline': '材料先讓位',
    'slots.tw-ccl-trust-check-20261012.watch': 'EP62於2026-10-13(Tue)17:54盤後公開。',
    'slots.tw-ccl-trust-check-20261012.detail-individual': '十月十二至十三日，不計為事前驗證。',
    'slots.tw-ccl-trust-check-20261012.detail-judgment': '材料排到低倍數組裝之後。',
    'slots.tw-ccl-trust-check-20261012.detail-checkpoint': '2026-10-19(Mon)至2026-10-23(Fri)，等外資停止賣超再談材料。',
    'slots.tw-tsmc-conference-20261015.headline': '台積電第四季，\n營收展望再墊高',
    'slots.tw-tsmc-conference-20261015.watch': '第四季營收指引下緣，高於第三季實績。',
    'slots.tw-tsmc-conference-20261015.detail-judgment': '需求看指引，不看單週股價。',
    'slots.tw-tsmc-conference-20261015.detail-checkpoint': '下一次公司說明，續查2027年先進封裝擴產。',
    'slots.tw-tsmc-close-check-20261016.detail-price-gate': '維持現金第一，不動。',
  }
  recipe.copy_replacements = recipe.copy_replacements.filter(c => c.field !== 'slots.tw-tsmc-conference-20261015.detail-price')
  for (const c of recipe.copy_replacements) if (overrides[c.field]) { c.after = overrides[c.field]; c.reason = 'R4公開時序補正、逐頁來源歸屬與重複資訊刪修；不更動原公開call或已錄事實。' }
  recipe.copy_replacements.push({ field: 'slots.tw-tsmc-conference-20261015.detail-baseline', before: '法說隔天收2,420元。', after: '第三季美元營收467.2億。', reason: '刪除③價格內容；第三季基準由③自己的SEC與經濟日報雙證。' })
  recipe.copy_replacements.push(
    { field: 'cover.kicker', before: '材料投信、台積電法說、法說後收盤', after: '材料、台積電法說、法說後收盤', reason: 'R2刪除未刊投信內容的孤兒標籤。' },
    { field: 'slots.tw-ccl-trust-check-20261012.details.0.label', before: '個別差距', after: '檢查窗', reason: 'R2只標檢查時序，不帶回缺證同業差距。' },
    { field: 'slots.tw-tsmc-close-check-20261016.details.0.label', before: '價格這關', after: '若只到一個', reason: 'R3明標單條件分支為若，維持三列，不聲稱已達一條。' },
  )
  recipe.windows = [{ event_id: 'tw-tsmc-close-check-20261016', date_window_label: '法說後收盤', price_window_source_ids: ['twse-close-2026-10-08', 'twse-close-2026-10-16'] }]
  const source = path.join(out, 'source'), output = path.join(out, 'runtime/ep64/上週大小事開獎')
  const inputBodies = { 'calendar-feed.json': feedRaw, 'calendar.json': calendarRaw, 'editorial.json': serializeJson(editorial) }
  recipe.inputs = Object.fromEntries(Object.entries(inputBodies).map(([n, b]) => [n, hashText(b)]))
  const provenance = ['ep62-owner-confirm.md', 'cards-parallel-a/evidence/public-posts.json', 'cards-parallel-a/evidence/ig-embed.raw', 'cards-parallel-a/public-images/DebiJCVlNHe/02.jpg', 'taiwan-watch/candidate-runtime/podcast/ep64/每週台股大小事/raw/ep64-broadcast-script.md'].map(name => ({ path: name, sha256: hashText(fs.readFileSync(path.join(root, name))) }))
  const products = { ...Object.fromEntries(Object.entries(inputBodies).map(([n,b]) => ['source/'+n,b])), 'event-recipe-r4.json': serializeJson(recipe), 'source-amendment.json': serializeJson({ original_inputs: priorRecipe.inputs, chronology, provenance, before_feed: beforeFeed, after_feed: feed, before_editorial: beforeEditorial, after_editorial: editorial, review_unchanged: editorial.review, recording_unchanged: true }) }
  for (const [name, body] of Object.entries(products)) {
    const file = path.join(out, name)
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') !== body) throw Error('refuse changed R4 output: ' + name)
  }
  for (const [name, body] of Object.entries(products)) { const file=path.join(out,name);fs.mkdirSync(path.dirname(file),{recursive:true});if(!fs.existsSync(file))fs.writeFileSync(file,body,{flag:'wx'}) }
  for (const s of feed.sources) { const file=path.join(source,'raw',s.raw_sha256+'.json');fs.mkdirSync(path.dirname(file),{recursive:true});if(fs.existsSync(file)&&hashText(fs.readFileSync(file))!==s.raw_sha256)throw Error('R4 raw conflict');if(!fs.existsSync(file))fs.writeFileSync(file,rawById.get(s.source_id),{flag:'wx'}) }
  prepareEventReviewRender(source, output, recipe)
  return { output, recipe, chronology }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { const root=process.argv[2]??process.cwd(); console.log(prepareEp64EventReviewedRepair(root,process.argv[3]??path.join(root,'cards-r4-events/r3/formal-cli')).output) }
  catch(error) { console.error(error.message);process.exit(1) }
}
