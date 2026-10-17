#!/usr/bin/env node
// Rebuild card data in a separate review directory; the original feed/calendar/copy stay immutable.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseValueArgs, cardDateLabel } from './lib/episode-artifacts.mjs'
import { buildWeeklyTaiwanWatch, hashText, loadWeeklyTaiwanWatch, serializeJson } from './lib/weekly-taiwan-watch.mjs'
import { WEEKLY_EVENT_FONT_CONTRACT } from './lib/weekly-event-font-contract.mjs'

export function prepareEventReviewRender(sourceDir, outDir, recipe) {
  sourceDir = fs.realpathSync(sourceDir)
  outDir = path.resolve(outDir)
  const missing = []
  let ancestor = outDir
  while (!fs.existsSync(ancestor)) {
    missing.unshift(path.basename(ancestor))
    ancestor = path.dirname(ancestor)
  }
  outDir = path.join(fs.realpathSync(ancestor), ...missing)
  const relative = path.relative(sourceDir, outDir)
  if (!relative || (!relative.startsWith('..') && !path.isAbsolute(relative))) throw Error('不可寫入原件目錄')
  const input = loadWeeklyTaiwanWatch(sourceDir)
  if (input.editorial.episode !== recipe.episode) throw Error('recipe episode 不符')
  const original = {}
  for (const [file, expected] of Object.entries(recipe.inputs)) {
    if (!['calendar-feed.json', 'calendar.json', 'editorial.json'].includes(file)) throw Error('recipe input 檔名不合法')
    const body = fs.readFileSync(path.join(sourceDir, file), 'utf8')
    if (hashText(body) !== expected) throw Error(`原件 SHA 不符：${file}`)
    original[file] = body
  }
  if (Object.keys(original).length !== 3) throw Error('recipe 必須綁三份原件 SHA')
  // Only visible copy can be narrowed after source review; never replace evidence,
  // numeric data, or approval state. Exact old text is part of the pinned recipe.
  const changes = recipe.copy_replacements ?? []
  if (!Array.isArray(changes)) throw Error('copy replacement 必須是陣列')
  const changed = new Set()
  const changedTargets = new WeakMap()
  for (const change of changes) {
    let owner, key
    if (['cover.question', 'cover.headline', 'cover.kicker'].includes(change.field)) { owner = input.editorial.cover; key = change.field.split('.')[1] }
    else if (/^slots\.([A-Za-z0-9-]+)\.details\.([0-2])\.(label|text)$/u.test(change.field ?? '')) {
      const [, eventId, index, property] = /^slots\.([A-Za-z0-9-]+)\.details\.([0-2])\.(label|text)$/u.exec(change.field)
      const slot = input.editorial.slots.find(item => item.event_id === eventId)
      owner = slot?.details?.[Number(index)]; key = property
    } else {
      const match = /^slots\.([A-Za-z0-9-]+)\.(watch|headline|detail-judgment|detail-individual|detail-checkpoint|detail-price|detail-price-gate|detail-baseline)$/u.exec(change.field ?? '')
      const slot = match && input.editorial.slots.find(item => item.event_id === match[1])
      if (slot && ['watch', 'headline'].includes(match[2])) { owner = slot; key = match[2] }
      if (slot && match[2].startsWith('detail-')) {
        const labels = { 'detail-judgment': '目前判斷', 'detail-individual': '個別差距', 'detail-checkpoint': '下一個檢查', 'detail-price': '價格反應', 'detail-price-gate': '價格這關', 'detail-baseline': '前季基準' }
        owner = slot.details.find(item => item.label === labels[match[2]]); key = 'text'
      }
    }
    if (!owner || changed.has(change.field) || changedTargets.get(owner)?.has(key) || typeof change.before !== 'string'
      || owner[key] !== change.before || typeof change.after !== 'string' || !change.after.trim()
      || typeof change.reason !== 'string' || !change.reason.trim()) throw Error('copy replacement 原文或欄位不符')
    changed.add(change.field)
    const targets = changedTargets.get(owner) ?? new Set()
    targets.add(key); changedTargets.set(owner, targets)
    owner[key] = change.after
  }
  const dateEvidence = []
  for (const binding of recipe.windows) {
    const slot = input.editorial.slots.find((item) => item.event_id === binding.event_id)
    if (!slot) throw Error(`recipe event 不存在：${binding.event_id}`)
    for (const id of binding.price_window_source_ids) {
      const source = input.calendar.sources.find((item) => item.source_id === id)
      if (!source || !/^[a-f0-9]{64}$/u.test(source.raw_sha256)) throw Error(`價格窗來源缺原件 SHA：${id}`)
      const file = path.join(sourceDir, 'raw', `${source.raw_sha256}.json`)
      const body = fs.readFileSync(file, 'utf8')
      if (hashText(body) !== source.raw_sha256) throw Error(`價格窗原件 SHA 不符：${id}`)
      const raw = JSON.parse(body)
      // This recipe uses TWSE MI_INDEX observations, not retrieval timestamps.
      const date = source.published_or_updated_at
      cardDateLabel(date)
      if (raw.stat !== 'OK' || raw.date !== date.replaceAll('-', '') || raw.params?.date !== raw.date) throw Error(`價格窗原件日期不符：${id}`)
      dateEvidence.push({ source_id: id, date: cardDateLabel(date), sha256: source.raw_sha256 })
    }
    slot.date_window_label = binding.date_window_label
    slot.price_window_source_ids = [...binding.price_window_source_ids]
  }
  input.editorialRaw = serializeJson(input.editorial)
  const data = buildWeeklyTaiwanWatch(input)
  const products = {
    'calendar-feed.json': input.feedRaw,
    'calendar.json': input.calendarRaw,
    'editorial.json': input.editorialRaw,
    'card-data.json': serializeJson(data),
    'prepare-receipt.json': serializeJson({
      schema_version: 'event-review-render-recipe/v1', recipe, original_inputs: recipe.inputs,
      date_evidence: dateEvidence, review_status: input.editorial.review.status,
      font_contract: WEEKLY_EVENT_FONT_CONTRACT,
      existing_editorial_text_preserved: changes.length === 0,
      editorial_text_changes: changes,
    }),
  }
  // Validate all output conflicts before any write. Identical reruns are allowed.
  for (const [name, body] of Object.entries(products)) {
    const file = path.join(outDir, name)
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') !== body) throw Error(`拒絕覆寫不同產物：${file}`)
  }
  fs.mkdirSync(outDir, { recursive: true })
  for (const [name, body] of Object.entries(products)) {
    const file = path.join(outDir, name)
    if (!fs.existsSync(file)) fs.writeFileSync(file, body, { flag: 'wx' })
  }
  return data
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = parseValueArgs(process.argv.slice(2), ['--source-dir', '--out-dir', '--recipe'])
    if (!args['source-dir'] || !args['out-dir'] || !args.recipe) throw Error('需要 --source-dir --out-dir --recipe')
    const data = prepareEventReviewRender(args['source-dir'], args['out-dir'], JSON.parse(fs.readFileSync(args.recipe)))
    console.log(`PREPARED ${data.episode} ${data.cards.length + 1} cards; review pending status preserved`)
  } catch (error) { console.error(error.message); process.exit(1) }
}
