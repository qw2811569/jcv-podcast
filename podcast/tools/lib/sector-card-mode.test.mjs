import assert from 'node:assert/strict'
import test from 'node:test'
import { formalSectorModes, sectorCardMode } from './sector-card-mode.mjs'

const root = (mode, episode = 'EP62', cls = 'card') =>
  `<div class="${cls}" id="card" data-role="sector_board" data-verdict-mode="${mode}" data-episode="${episode}" data-source-sha256="x">`

test('只從 gen-sector-card 寫出的卡片根節點讀定調模式', () => {
  assert.deepEqual(sectorCardMode(root('episode-verdict'), 'EP62'), { mode: 'episode-verdict', issue: null })
  assert.equal(sectorCardMode(root('presentation', 'EP62', 'card editorial'), 'EP62').mode, 'presentation')
})

// Codex／Pi R061 review: a comment or a stray node must not decide the formal mode.
test('旁放節點、多處宣告或別集集號都不算', () => {
  for (const [label, html] of [
    ['stray node only', '<div data-verdict-mode="editorial"></div>'],
    ['two roots', `${root('episode-verdict')}${root('data')}`],
    ['other episode', root('episode-verdict', 'EP61')],
    ['empty', ''],
  ]) assert.equal(sectorCardMode(html, 'EP62').mode, null, label)
})

test('EP62 起正式模式只認綁已採用稿的本集定調；EP61 另認 editorial', () => {
  assert.deepEqual(formalSectorModes(61), ['episode-verdict', 'editorial'])
  assert.deepEqual(formalSectorModes(62), ['episode-verdict'])
})

// Codex R061b review: text matching saw a full fake root inside a comment or a script string,
// and missed a real attribute written with spaces. Only real start tags count.
test('註解或 script 字串裡的完整假根節點不算；屬性有空白的真根節點照樣認得', () => {
  const fake = root('episode-verdict')
  const spaced = '<div class="card" id="card" data-role="sector_board" data-verdict-mode = "data" data-episode="EP62"></div>'
  for (const [label, html, mode] of [
    ['comment only', `<!-- ${fake}</div> -->`, null],
    ['comment plus spaced data root', `<!-- ${fake}</div> -->${spaced}`, 'data'],
    ['script string only', `<script>const s = '${fake}</div>'</script>`, null],
    ['spaced real root', spaced, 'data'],
    ['inside another attribute value', `<p title='${fake}</div>'>x</p>${spaced}`, 'data'],
    ['inside template', `<template>${fake}</div></template>`, null],
    ['style text only', `<style>/* ${fake} */</style>`, null],
  ]) assert.equal(sectorCardMode(html, 'EP62').mode, mode, label)
  assert.equal(sectorCardMode(`<!-- data-verdict-mode="editorial" -->${root('data')}`, 'EP62').mode, 'data', '註解不改變真根節點的模式')
})
