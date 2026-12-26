import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { formalSectorModes, sectorCardMode } from './sector-card-mode.mjs'

const podcastDir = path.resolve(import.meta.dirname, '../..')
const root = (mode, episode = 'EP62', cls = 'card') =>
  `<div class="${cls}" id="card" data-role="sector_board" data-verdict-mode="${mode}" data-episode="${episode}" data-source-sha256="x">`
const page = body => `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><style>.card{width:1080px}</style></head><body>${body}</body></html>`

test('只從 gen-sector-card 寫出的卡片根節點讀定調模式', () => {
  assert.deepEqual(sectorCardMode(page(`${root('episode-verdict')}<span><b>x</b><i>y</i></span></div>`), 'EP62'), { mode: 'episode-verdict', issue: null })
  assert.equal(sectorCardMode(page(`${root('presentation', 'EP62', 'card editorial')}</div>`), 'EP62').mode, 'presentation')
})

test('EP61 族群榜原件可讀出 episode-verdict 定調模式', (t) => {
  const ep61Html = path.join(podcastDir, 'ep61/本週族群榜/EP61-本週族群榜-2026-10-07.html')
  if (!fs.existsSync(ep61Html)) {
    return t.skip('EP61 族群榜 HTML 不在公開庫')
  }
  assert.equal(sectorCardMode(fs.readFileSync(ep61Html, 'utf8'), 'EP61').mode, 'episode-verdict')
})

test('旁放節點、多處宣告或別集集號都不算', () => {
  for (const [label, html] of [
    ['stray node only', page('<div data-verdict-mode="editorial"></div>')],
    ['two roots', page(`${root('episode-verdict')}</div>${root('data')}</div>`)],
    ['other episode', page(`${root('episode-verdict', 'EP61')}</div>`)],
    ['empty', ''],
  ]) assert.equal(sectorCardMode(html, 'EP62').mode, null, label)
})

test('EP62 起正式模式只認綁已採用稿的本集定調；EP61 另認 editorial', () => {
  assert.deepEqual(formalSectorModes(61), ['episode-verdict', 'editorial'])
  assert.deepEqual(formalSectorModes(62), ['episode-verdict'])
})

// Codex／Pi R061b–R061d reviews: every lenient tokenizer rule left another way to hide a fake root
// (comments, script/template/plaintext bodies, false end tags, end-tag attributes, NBSP or vertical-tab
// "whitespace", unfinished tags). The gate now accepts only the renderer's literal output grammar; any
// deviation is not a formal card, whatever a browser would make of it.
test('不是 renderer 原樣寫法的 HTML 一律不算正式卡', () => {
  const fake = root('episode-verdict')
  for (const [label, html] of [
    ['comment only', page(`<!-- ${fake}</div> -->`)],
    ['comment plus real data root', page(`<!-- ${fake}</div> -->${root('data')}</div>`)],
    ['script string', page(`<script>const s = '${fake}</div>'</script>`)],
    ['script with false end', page(`<script>x</scriptx>${fake}</div></script>`)],
    ['plaintext', page(`<plaintext>${fake}</div>`)],
    ['nested template', page(`<template><template></template>${fake}</div></template>`)],
    ['style with false end', `<style>x</stylex>${fake}</div></style>`],
    ['style end with NBSP', `<style>x</style\u00a0>${fake}</div></style>`],
    ['style end with vertical tab', `<style>x</style\u000b>${fake}</div></style>`],
    ['NBSP-separated fake root', page(fake.replaceAll(' ', '\u00a0'))],
    ['end tag attributes', page(`<span></span title='>' ${fake}>`)],
    ['svg wrapper', page(`<svg>${fake}</div></svg>`)],
    ['inside another attribute value', page(`<span title='${fake}</div>'>x</span>${root('data')}</div>`)],
    ['spaced attribute', page('<div class="card" id="card" data-role="sector_board" data-verdict-mode = "episode-verdict" data-episode="EP62"></div>')],
    ['unfinished root', fake.slice(0, -1)],
    ['unfinished root with open quote', `${fake.slice(0, -1)} title="`],
    ['duplicate attribute', page('<div class="card" id="card" data-role="sector_board" data-verdict-mode="episode-verdict" data-verdict-mode="data" data-episode="EP62"></div>')],
    // Pi R061e review: HTML splits classes on ASCII whitespace only; NBSP／VT keep one token, not class "card".
    ['class with NBSP', page(`${root('episode-verdict', 'EP62', 'card\u00a0editorial')}</div>`)],
    ['class with vertical tab', page(`${root('episode-verdict', 'EP62', 'card\u000beditorial')}</div>`)],
    ['class with extra space', page(`${root('episode-verdict', 'EP62', 'card  editorial')}</div>`)],
  ]) assert.equal(sectorCardMode(html, 'EP62').mode, null, label)
})
