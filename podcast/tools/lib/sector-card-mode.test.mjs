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
test('註解、別的節點、多處宣告或別集集號都不算', () => {
  for (const [label, html] of [
    ['stray node only', '<div data-verdict-mode="editorial"></div>'],
    ['comment plus data root', `<!-- data-verdict-mode="editorial" -->${root('data')}`],
    ['two roots', `${root('episode-verdict')}${root('data')}`],
    ['other episode', root('episode-verdict', 'EP61')],
    ['empty', ''],
  ]) assert.equal(sectorCardMode(html, 'EP62').mode, null, label)
})

test('EP62 起正式模式只認綁已採用稿的本集定調；EP61 另認 editorial', () => {
  assert.deepEqual(formalSectorModes(61), ['episode-verdict', 'editorial'])
  assert.deepEqual(formalSectorModes(62), ['episode-verdict'])
})
