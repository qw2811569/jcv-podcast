import assert from 'node:assert/strict'
import test from 'node:test'
import { finalizationGapIssue, RECORDED_FINALIZATION_GAPS } from './finalization-gap.mjs'

const approved = RECORDED_FINALIZATION_GAPS.ep60
const good = () => ({
  epArg: 'ep60',
  cardData: { episode: 'EP60', hybrid_selection_authority: { q2_q4: { finalization_ref: null, finalization_note: '10/02 公司基本資料已無法重抓' } } },
  cardDataSha256: approved.card_data_sha256,
  cardHtmlSha256: approved.card_html_sha256,
  cardSource: approved.card_source,
  pngSha256: { ...approved.png_sha256 },
  acceptance: { schema_version: 'finalization-gap-acceptance/v1', episode: 'EP60', owner_words: '允許：用 EP60 已發卡的名單補登記',
    card_data_sha256: approved.card_data_sha256, card_source: approved.card_source, published_png_sha256: { ...approved.png_sha256 } },
})

test('本人授權的 EP60 已發卡（HTML、card-data、四張 PNG 原 bytes）才接受定案缺口', () => {
  assert.equal(finalizationGapIssue(good()), null)
})

// Codex review of b5d3550: the first version accepted any episode, any card and any owner_words.
test('別集、別張卡、改過的 PNG 或卡路徑都不接受', () => {
  for (const [label, mutate] of [
    ['other episode dir', x => { x.epArg = 'ep62' }],
    ['other card-data', x => { x.cardDataSha256 = 'a'.repeat(64); x.acceptance.card_data_sha256 = 'a'.repeat(64) }],
    ['other html', x => { x.cardHtmlSha256 = 'b'.repeat(64) }],
    ['png changed', x => { x.pngSha256[Object.keys(x.pngSha256)[0]] = 'c'.repeat(64) }],
    ['acceptance png mismatch', x => { x.acceptance.published_png_sha256 = { 'wrong.png': 'd'.repeat(64) } }],
    ['acceptance card path', x => { x.acceptance.card_source = 'ep60/wrong.html' }],
    ['card claims a finalization', x => { x.cardData.hybrid_selection_authority.q2_q4.finalization_ref = { path: 'x', sha256: 'e'.repeat(64) } }],
    ['no owner words', x => { x.acceptance.owner_words = '' }],
  ]) {
    const input = good()
    mutate(input)
    assert.match(String(finalizationGapIssue(input)), /\S/u, label)
  }
})
