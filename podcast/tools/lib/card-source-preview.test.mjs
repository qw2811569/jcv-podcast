import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import test from 'node:test'
import { assertNotSourcePreview, sourcePreviewOmissions, eventSourcePreviewOmissions } from './card-source-preview.mjs'
import { validateDraftProjection } from '../prepare-friday-release.mjs'

const card = { episode: 'EP998', ranking: [{ code: '9991', foreign_lots: -4.5 }], score: { items: [] } }
const bytes = Buffer.from(JSON.stringify(card))
const manifest = () => ({ schema_version: 'card-source-preview/v1', episode: card.episode,
  card_sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  omissions: [{ field: 'ranking.9991.foreign_lots', value: -4.5, row_id: 'synthetic-row', reason: '缺同窗新聞雙證' }] })

test('source preview binds omissions to exact source bytes and exact values', () => {
  assert.deepEqual([...sourcePreviewOmissions(card, bytes, manifest())], ['ranking.9991.foreign_lots'])
  for (const change of [m => { m.card_sha256 = '0'.repeat(64) }, m => { m.omissions[0].value = 0 },
    m => { m.omissions[0].field = 'ranking.9991.status' }, m => { m.omissions[0].reason = '' },
    m => { m.omissions.push(m.omissions[0]) }, m => { m.episode = 'EP64' }]) {
    const m = manifest(); change(m)
    assert.throws(() => sourcePreviewOmissions(card, bytes, m), /source preview manifest/u)
  }
})

test('release validator rejects source preview before accepting a draft projection', () => {
  assert.doesNotThrow(() => assertNotSourcePreview('<html data-draft="true">'))
  assert.throws(() => validateDraftProjection({ html: '<html data-source-preview="true">' }), /不得升格/u)
})

test('event facts can only be withheld with an exact card and fact binding', () => {
  const card = { episode: 'EP998', cards: [{ event_id: 'synthetic-event', fact: '三家平均跌8.4%' }] }
  const bytes = Buffer.from(JSON.stringify(card))
  const m = { schema_version: 'card-source-preview/v1', episode: card.episode, card_sha256: crypto.createHash('sha256').update(bytes).digest('hex'), omissions: [{ field: 'cards.synthetic-event.fact', value: '三家平均跌8.4%', reason: '缺新聞', row_id: 'synthetic-row' }] }
  assert.deepEqual([...eventSourcePreviewOmissions(card, bytes, m)], ['synthetic-event'])
  m.omissions[0].value = '不同數字'
  assert.throws(() => eventSourcePreviewOmissions(card, bytes, m), /不符原件/u)
})

test('two absent episode fields cannot agree into a valid omission manifest', () => {
  const broken = { ...card }; delete broken.episode
  const bytes = Buffer.from(JSON.stringify(broken))
  const m = manifest(); delete m.episode
  m.card_sha256 = crypto.createHash('sha256').update(bytes).digest('hex')
  assert.throws(() => sourcePreviewOmissions(broken, bytes, m), /manifest/u)
})
