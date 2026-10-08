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
    ['inside another attribute value', `<span title='${fake}</div>'>x</span>${spaced}`, 'data'],
    ['inside template', `<template>${fake}</div></template>`, null],
    ['style text only', `<style>/* ${fake} */</style>`, null],
  ]) assert.equal(sectorCardMode(html, 'EP62').mode, mode, label)
  assert.equal(sectorCardMode(`<!-- data-verdict-mode="editorial" -->${root('data')}`, 'EP62').mode, 'data', '註解不改變真根節點的模式')
})

// Codex／Pi R061c review: false end tags, plaintext and nested templates still let a fake root through.
// The renderer only emits html/head/meta/style/body/div/span/b/i, so anything else is not its output.
test('只認 renderer 會產生的標籤；假結束標籤、結束標籤屬性、plaintext、巢狀 template 都不能藏假根', () => {
  const fake = root('episode-verdict')
  for (const [label, html, mode] of [
    ['script with false end', `<script>x</scriptx>${fake}</div></script>`, null],
    ['plaintext', `<plaintext>${fake}</div>`, null],
    ['nested template', `<template><template></template>${fake}</div></template>`, null],
    ['style with false end', `<style>x</stylex>${fake}</div></style>`, null],
    ['end tag attributes', `<span></span title='>' ${fake}>`, null],
    ['svg wrapper', `<svg>${fake}</div></svg>`, null],
    ['renderer tags only', `<!DOCTYPE html><html><head><meta charset="utf-8"><style>.card{}</style></head><body>${fake}<span><b>x</b><i>y</i></span></div></body></html>`, 'episode-verdict'],
  ]) assert.equal(sectorCardMode(html, 'EP62').mode, mode, label)
})
