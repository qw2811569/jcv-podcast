import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { validatePopulationHitRate } from './check-scoring-population.mjs'
import { summarizeVerdictStrips } from './compute-verdicts.mjs'

const toolsDir = path.dirname(fileURLToPath(import.meta.url))
const podcastDir = path.resolve(toolsDir, '..')

// 這支 gate 在 2026-08-21 之前只驗 items 與 expected_strip 的計數，
// **對外真正印出去的 hit_rate_pct 沒有任何人讀**（實測改成 99.9 仍 PASS）。
// 下面兩支測試就是那顆補上的牙：先確認 baseline 綠，再變異一處讓它紅。
function fixtureFor(ep, alsoCopy = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-scoring-population-'))
  fs.mkdirSync(path.join(root, 'podcast/tools'), { recursive: true })
  fs.copyFileSync(path.join(toolsDir, 'check-scoring-population.mjs'), path.join(root, 'podcast/tools/check-scoring-population.mjs'))
  // Resolve the real checker import closure, including Friday publication overlays.
  fs.symlinkSync(path.join(toolsDir, 'lib'), path.join(root, 'podcast/tools/lib'))
  // card_evidence 指向上一集的實體卡檔、母體要反向核對上一集 published-calls，
  // 所以來源集也要整個抄過來——少抄就會量到「卡檔不存在」而不是我們要量的那條規則。
  for (const dirName of [ep, ...alsoCopy]) {
    fs.cpSync(path.join(podcastDir, dirName), path.join(root, 'podcast', dirName), { recursive: true })
  }
  return { root, target: path.join(root, 'podcast', ep, 'scoring-population.json') }
}

function run(target) {
  return spawnSync(process.execPath, [
    path.join(path.dirname(path.dirname(target)), 'tools/check-scoring-population.mjs'),
    target,
  ], { encoding: 'utf8' })
}

test('EP46 母體 baseline 通過', (t) => {
  const fixture = fixtureFor('ep46', ['ep44'])
  t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))
  const result = run(fixture.target)
  assert.equal(result.status, 0, result.stderr || result.stdout)
  assert.match(result.stdout, /PASS: 8 items verified/)
})

test('hit_rate_pct 與 items 重算不一致 → BLOCK', (t) => {
  const fixture = fixtureFor('ep46', ['ep44'])
  t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))

  const pop = JSON.parse(fs.readFileSync(fixture.target, 'utf8'))
  assert.equal(pop.hit_rate_pct, 60)
  pop.hit_rate_pct = 99.9   // items 一個字都不動
  fs.writeFileSync(fixture.target, `${JSON.stringify(pop, null, 2)}\n`)

  const result = run(fixture.target)
  assert.equal(result.status, 1, result.stdout)
  assert.match(result.stderr, /hit_rate_pct 宣告 99\.9，由 items 重算是 60/)
})

test('23 中 57 失準 → 獨立驗算接受 28.8、擋下產出端分母多一檔', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-scoring-population-2380-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'podcast/tools'), { recursive: true })
  fs.mkdirSync(path.join(root, 'podcast/ep97'), { recursive: true })
  fs.mkdirSync(path.join(root, 'podcast/ep99'), { recursive: true })
  fs.copyFileSync(path.join(toolsDir, 'check-scoring-population.mjs'), path.join(root, 'podcast/tools/check-scoring-population.mjs'))
  fs.symlinkSync(path.join(toolsDir, 'lib'), path.join(root, 'podcast/tools/lib'))

  const calls = Array.from({ length: 80 }, (_, idx) => {
    // 每個代號只能計分一次，用檢查器接受的英文字尾區分同一組假代號。
    const code = `${9999 - idx % 11}${'ABCDEFGH'[Math.floor(idx / 11)]}`
    const name = `假股${String(idx + 1).padStart(2, '0')}`
    return { code, name, scored: true }
  })
  const cardHtml = `<section data-role="quadrants">${calls.map((c) => `<div>${c.name} ${c.code}</div>`).join('\n')}</section>\n`
  fs.writeFileSync(path.join(root, 'podcast/ep97/card.html'), cardHtml)
  fs.writeFileSync(path.join(root, 'podcast/ep97/published-calls.json'), `${JSON.stringify({
    forecast_role_policy: 'quadrants-v2',
    published_versions: [{ proof: { type: 'url_verified' } }],
    calls,
  }, null, 2)}\n`)

  const pop = {
    episode: 'EP99',
    call_episode: 'EP97',
    forecast_role_policy: 'quadrants-v2',
    expected_strip: { 大中: 0, 中: 23, 失準: 57, 平手: 0 },
    hit_rate_pct: 28.8,
    items: calls.map((c, idx) => ({
      stock: `${c.name} ${c.code}`,
      verdict: idx < 23 ? '中' : '失準',
      card_evidence: 'ep97/card.html',
      case_status: 'closed',
    })),
  }
  const target = path.join(root, 'podcast/ep99/scoring-population.json')
  fs.writeFileSync(target, `${JSON.stringify(pop, null, 2)}\n`)
  const okRes = run(target)
  assert.equal(okRes.status, 0, okRes.stderr || okRes.stdout)
  assert.match(okRes.stdout, /PASS: 80 items verified/)

  // 只讓產出端多算一筆失準，送驗的 items 與 strip 都不動。
  pop.hit_rate_pct = summarizeVerdictStrips([...pop.items, { verdict: '失準' }]).hit_rate_pct
  assert.equal(pop.hit_rate_pct, 28.4)
  fs.writeFileSync(target, `${JSON.stringify(pop, null, 2)}\n`)
  const badRes = run(target)
  assert.equal(badRes.status, 1, badRes.stdout)
  assert.match(badRes.stderr, /hit_rate_pct 宣告 28\.4，由 items 重算是 28\.8/)
})

test('已判定 1 到 120 檔的所有中與失準組合都通過獨立驗算', () => {
  for (let decided = 1; decided <= 120; decided++) {
    for (let hit = 0; hit <= decided; hit++) {
      const items = Array.from({ length: decided }, (_, i) => ({ verdict: i < hit ? '中' : '失準' }))
      const { hit_rate_pct } = summarizeVerdictStrips(items)
      const counts = { 大中: 0, 中: hit, 失準: decided - hit, 平手: 0 }
      const { errors } = validatePopulationHitRate({ items, hit_rate_pct }, counts, podcastDir)
      assert.deepEqual(errors, [], `${hit} 中 ${decided - hit} 失準：${errors.join('、')}`)
    }
  }
})
