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

test('baseline copy can replace a retired price row while preserving exactly three detail rows', () => {
  const f = fixture()
  try {
    const slot = f.input.editorial.slots[0]
    slot.details[0].label = '前季基準'
    const body = JSON.stringify(f.input.editorial, null, 2) + '\n'
    fs.writeFileSync(path.join(f.source, 'editorial.json'), body)
    f.recipe.inputs['editorial.json'] = hashText(body)
    f.recipe.copy_replacements = [{ field: `slots.${slot.event_id}.detail-baseline`, before: slot.details[0].text, after: '前季美元營收，作為同口徑營收比較基準。', reason: '價格留給收盤頁，這頁保留營運基準。' }]
    const data = prepareEventReviewRender(f.source, path.join(f.tmp, 'out'), f.recipe)
    assert.equal(data.cards[0].details.length, 3)
    assert.equal(data.cards[0].details[0].label, '前季基準')
    assert.equal(data.cards[0].details[0].text, f.recipe.copy_replacements[0].after)
  } finally { fs.rmSync(f.tmp, { recursive: true, force: true }) }
})

test('pinned copy may rename a current detail label without changing evidence or approval', () => {
  const f = fixture()
  try {
    const slot = f.input.editorial.slots[0]
    f.recipe.copy_replacements = [{ field: `slots.${slot.event_id}.details.0.label`, before: slot.details[0].label, after: '檢查窗', reason: '標籤只描述本列時序，不帶回已刪的公司差距。' }]
    const data = prepareEventReviewRender(f.source, path.join(f.tmp, 'out'), f.recipe)
    assert.equal(data.cards[0].details[0].label, '檢查窗')
    assert.equal(data.cards[0].details[0].text, slot.details[0].text)
    assert.deepEqual(data.cards[0].evidence_claim_ids, slot.evidence_claim_ids)
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.tmp, 'out/editorial.json'))).review, f.input.editorial.review)
  } finally { fs.rmSync(f.tmp, { recursive: true, force: true }) }
})
test('detail copy fields reject fourth rows, non-copy properties and aliases targeting the same cell', () => {
  for (const field of ['details.3.label','details.0.evidence_claim_ids','details.0.review']) {
    const f=fixture()
    try {
      f.recipe.copy_replacements=[{field:`slots.${f.input.editorial.slots[0].event_id}.${field}`,before:'x',after:'y',reason:'invalid'}]
      assert.throws(()=>prepareEventReviewRender(f.source,path.join(f.tmp,'out'),f.recipe),/copy replacement/u)
    } finally {fs.rmSync(f.tmp,{recursive:true,force:true})}
  }
  const f=fixture()
  try {
    const slot=f.input.editorial.slots[0]
    slot.details[0].label='前季基準'
    const body=JSON.stringify(f.input.editorial,null,2)+'\n'
    fs.writeFileSync(path.join(f.source,'editorial.json'),body);f.recipe.inputs['editorial.json']=hashText(body)
    f.recipe.copy_replacements=[{field:`slots.${slot.event_id}.detail-baseline`,before:slot.details[0].text,after:'第一個修正',reason:'first'},
      {field:`slots.${slot.event_id}.details.0.text`,before:'第一個修正',after:'第二個修正',reason:'duplicate alias'}]
    assert.throws(()=>prepareEventReviewRender(f.source,path.join(f.tmp,'out'),f.recipe),/copy replacement/u)
  } finally {fs.rmSync(f.tmp,{recursive:true,force:true})}
})

test('five-character event headline is valid while four characters still fail before output', () => {
  for (const [headline, valid] of [['材料先讓位', true], ['材料讓位', false]]) {
    const f=fixture()
    try {
      const slot=f.input.editorial.slots[0]
      slot.headline='材料回到原來排序'
      const body=JSON.stringify(f.input.editorial,null,2)+'\n'
      fs.writeFileSync(path.join(f.source,'editorial.json'),body)
      f.recipe.inputs['editorial.json']=hashText(body)
      f.recipe.copy_replacements=[{field:`slots.${slot.event_id}.headline`,before:slot.headline,after:headline,reason:'有效主標不應為字數下限被迫填充。'}]
      const out=path.join(f.tmp,'out')
      if(valid) assert.equal(prepareEventReviewRender(f.source,out,f.recipe).cards[0].headline,headline)
      else {assert.throws(()=>prepareEventReviewRender(f.source,out,f.recipe),/headline must NOT have fewer than 5/u);assert.equal(fs.existsSync(out),false)}
    } finally {fs.rmSync(f.tmp,{recursive:true,force:true})}
  }
})
test('output card-data schema preserves the same five-character headline minimum', async () => {
  const {default:Ajv}=await import('ajv')
  const schema=JSON.parse(fs.readFileSync(new URL('./weekly-taiwan-watch.card-data.schema.json',import.meta.url)))
  const validate=new Ajv({allErrors:true,strict:false}).compile(schema)
  const f=fixture()
  try {
    const data=prepareEventReviewRender(f.source,path.join(f.tmp,'out'),f.recipe)
    data.cards[0].headline='材料先讓位';assert.equal(validate(data),true,JSON.stringify(validate.errors))
    data.cards[0].headline='材料讓位';assert.equal(validate(data),false)
    assert.ok(validate.errors.some(e=>e.instancePath==='/cards/0/headline'&&e.keyword==='minLength'))
  } finally {fs.rmSync(f.tmp,{recursive:true,force:true})}
})
