import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

export const COMPUTE_VERDICTS_FIXTURE_FILES = [
  'tools/compute-verdicts.mjs',
  'tools/lib/historical-verdict-rulers.mjs',
  'tools/init-reveal-adjudication.mjs',
  'tools/lib/friday-copy-amendment.mjs',
  'tools/lib/friday-release-markers.mjs',
  'tools/lib/ep62-reselection.mjs',
  'tools/lib/ep62-copy-cleanup.mjs',
  'tools/lib/friday-copy-cleanup-text.mjs',
  'tools/lib/ep62-promotion-state.mjs',
  'tools/lib/disclosure-stock-name.mjs',
  'tools/preflight-new-call.mjs',
  'tools/lib/biaotai-seat-policy.mjs',
  'tools/lib/q1-sector-confirmation.mjs',
  'tools/lib/strategy-governance.mjs',
  'tools/lib/workspace-roots.mjs',

  // 門檻與原子文法的唯一定義；compute-verdicts 匯入它，fixture 少了它整支跑不起來
  'tools/lib/threshold-grammar.mjs',
  'tools/lib/strict-number.mjs',
  'tools/lib/hit-rate.mjs',
  'data/official-empty-means-zero-fields.json',
  'tools/lib/evaluation-plan.mjs',
  'tools/lib/q4-return-band.mjs',
  'tools/lib/research-mainline-strategy.mjs',
  'tools/lib/research-mainline-lineage.mjs',
  'tools/lib/research-mainline-settlement-profile.mjs',
  'tools/lib/research-mainline-price-evidence.mjs',
  'tools/lib/reveal-daily-contract.mjs',
  'tools/lib/market-fetch.mjs',
  'tools/lib/tpex-corporate-actions.mjs',
  'tools/lib/shared-rules.mjs',
  'tools/lib/shared-rules.json',
  'tools/lib/calendar-date.mjs',
  'tools/lib/emergency-closures.mjs',
  'tools/lib/emergency-closures.json',
  'tools/lib/sha256.mjs',
  'tools/lib/official-vm-transport.mjs',
  'tools/lib/postclose-step-result.mjs',
  'tools/lib/input-tolerance.mjs',
  'tools/lib/telegram-transport.mjs',
  'tools/lib/friday-release-route.mjs',
  'tools/collect-reveal-scan.mjs',
  'ep44/forecast-contracts.json',
  'ep44/published-calls.json',
  'ep44/下週族群風向/EP44-下週族群風向.html',
  'ep46/definition-lock.json',
  'ep46/forecast-contracts.json',
  'ep46/reveal-scan-contract.json',
  'ep46/scoring-population.json',
  // evaluation_order 宣告了 invalidation，那一步要吃窗內逐日收盤。
  // 少了這一份，fixture 會全數落到 data_pending——那正是 runner 現在該有的行為
  // （2026-08-21 前它是靜默跳過），所以 fixture 必須把契約宣告要的資料備齊。
  'ep46/reveal-daily.json',
]

export function copyComputeVerdictsFixture(sourcePodcastDir, files = COMPUTE_VERDICTS_FIXTURE_FILES) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'compute-verdicts-')))
  const fixturePodcastDir = path.join(root, 'podcast')
  for (const rel of files) {
    const dest = path.join(fixturePodcastDir, rel)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(path.join(sourcePodcastDir, rel), dest)
  }
  return { root, podcastDir: fixturePodcastDir }
}

// 用 Node 的 ESM parser 走全部靜態 import／re-export，不用 regex 猜多行語法；
// 只讀依賴、不 evaluate 模組，不會觸發行情抓取。動態 import 不在此檢查範圍。
export function inspectFixtureImports(root, entries = COMPUTE_VERDICTS_FIXTURE_FILES.filter(file => file.endsWith('.mjs'))) {
  return spawnSync(process.execPath, ['--experimental-vm-modules', '--input-type=module', '-e', `
    import fs from 'node:fs'
    import path from 'node:path'
    import { SourceTextModule } from 'node:vm'
    import { isBuiltin } from 'node:module'
    const [root, entries] = process.argv.slice(1)
    const visited = new Set()
    function visit(file) {
      if (visited.has(file)) return
      visited.add(file)
      const parsed = new SourceTextModule(fs.readFileSync(file, 'utf8'), { identifier: file })
      for (const specifier of parsed.dependencySpecifiers) {
        if (isBuiltin(specifier)) continue
        if (!specifier.startsWith('.')) throw new Error('未處理的依賴：' + specifier)
        const target = path.resolve(path.dirname(file), specifier)
        const relative = path.relative(root, target)
        if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('依賴超出 fixture：' + specifier)
        if (!target.endsWith('.mjs')) {
          if (!fs.existsSync(target)) throw new Error('缺少非 mjs 依賴：' + relative)
          continue
        }
        visit(target)
      }
    }
    for (const entry of JSON.parse(entries)) visit(path.join(root, entry))
    console.log(JSON.stringify([...visited].map(file => path.relative(root, file)).sort()))
  `, root, JSON.stringify(entries)], {
    encoding: 'utf8', timeout: 10000,
  })
}
