import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { eventReviewFixture } from './lib/weekly-taiwan-watch.fixture.mjs'
import { hashText } from './lib/weekly-taiwan-watch.mjs'
import { prepareEventReviewRender } from './prepare-event-review-render.mjs'
function fixture() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'event-copy-'))
  const source = path.join(tmp, 'source'); fs.mkdirSync(source)
  const input = eventReviewFixture('EP64')
  const recipe = { episode: 'EP64', inputs: {}, windows: [], copy_replacements: [{
    field: 'cover.question', before: input.editorial.cover.question,
    after: '股價還沒有跟上這次指引，本週新錢先留現金。', reason: '只陳述已核子主張；不把缺證的複合前提判成成立',
  }] }
  for (const [name, body] of [['calendar-feed.json', input.feedRaw], ['calendar.json', input.calendarRaw], ['editorial.json', input.editorialRaw]]) {
    fs.writeFileSync(path.join(source, name), body); recipe.inputs[name] = hashText(body)
  }
  return { tmp, source, input, recipe }
}
test('scoped copy correction removes an unsupported conclusion without changing originals or review status', () => {
  const f = fixture()
  try {
    const out = path.join(f.tmp, 'out')
    const data = prepareEventReviewRender(f.source, out, f.recipe)
    assert.equal(data.cover.question, f.recipe.copy_replacements[0].after)
    assert.equal(fs.readFileSync(path.join(f.source, 'editorial.json'), 'utf8'), f.input.editorialRaw)
    const editorial = JSON.parse(fs.readFileSync(path.join(out, 'editorial.json')))
    assert.deepEqual(editorial.review, f.input.editorial.review)
    const receipt = JSON.parse(fs.readFileSync(path.join(out, 'prepare-receipt.json')))
    assert.equal(receipt.existing_editorial_text_preserved, false)
    assert.deepEqual(receipt.editorial_text_changes, f.recipe.copy_replacements)
  } finally { fs.rmSync(f.tmp, { recursive: true, force: true }) }
})
test('copy recipe cannot alter review approval, source binding, missing fields, or a mismatched original', () => {
  for (const mutate of [
    r => { r.copy_replacements[0].field = 'review.status' },
    r => { r.copy_replacements[0].field = 'calendar_sha256' },
    r => { r.copy_replacements[0].field = 'slots.missing.watch' },
    r => { r.copy_replacements[0].before += '不存在的舊字' },
    r => { r.copy_replacements[0].after = '' },
    r => { r.copy_replacements[0].reason = '' },
    r => { r.copy_replacements.push(structuredClone(r.copy_replacements[0])) },
  ]) {
    const f = fixture()
    try {
      mutate(f.recipe)
      const out = path.join(f.tmp, 'blocked')
      assert.throws(() => prepareEventReviewRender(f.source, out, f.recipe), /copy replacement/u)
      assert.equal(fs.existsSync(out), false)
    } finally { fs.rmSync(f.tmp, { recursive: true, force: true }) }
  }
})
test('output alias cannot write into the preserved source tree', () => {
  const f = fixture()
  try {
    f.recipe.copy_replacements = []
    const alias = path.join(f.tmp, 'alias')
    fs.symlinkSync(f.source, alias, 'dir')
    assert.throws(() => prepareEventReviewRender(f.source, path.join(alias, 'nested'), f.recipe), /不可寫入原件目錄/u)
    assert.equal(fs.existsSync(path.join(f.source, 'nested')), false)
  } finally { fs.rmSync(f.tmp, { recursive: true, force: true }) }
})
