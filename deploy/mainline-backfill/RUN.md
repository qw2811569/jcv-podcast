# 研究主線補結算複本演練

從任務 worktree 根目錄執行。限 mac-mini 上另複製的快照，禁止把演練產物搬回原始快照或正式根。主控裁示允許四項複本模擬，分別為兩組回顧的測試雙簽、EP74 借用全年日曆、EP82 委派及 EP84 建集。測試簽章沒有審閱效力。見到任何錯誤即停，保留 log 與複本，勿覆寫、清鎖或重跑半成品。

## 原件與寫入方式

補鎖只服務研究主線的 CASH 結算，不能當成事前預測或公開發行證明。普通圖卡工具仍要求各自的公開契約，不能用此鎖代替。重跑結算時仍會重新驗證 registry、發行檔及其日曆，漂移即停。寫入者遇到 `.process-settlement-lock` 不搶鎖，需人工確認無活躍程序後才可處理殘鎖。既有第 9 週已結案，第 5–8 週及第 9–12 週回顧按順序補登。欠回顧只提醒，不擋選股。漏發工具與週排程共用同一條規則，欠結算或欠簽只列 `warnings`，已登記的回顧未通過完整檢查才擋。選股持鎖時只可預覽回顧，工作結束後重新核對帳本再登記。若出現 `MAINLINE_WRITER_ACTIVE`，核對提示中 `owner.json` 的 PID、啟動時間及排程回執。程序已停但鎖仍在，或查不到持有人時，保留現場交主控處理，不自行清鎖。依本次裁示只對指定六週直接呼叫既有漏發工具，不增刪歷史路由。工具與 job 都從首週起每七天算一週，無須改週序。勿執行會觸發寫入或通知的 deadline CLI。

補帳窗口的終點必須是當週五的最後完整交易日，遇到 `market-closure.mjs` 已登記的休市日就擋下，先請主控裁示。唯一例外是 EP66 的鎖與 EP64 的結算，工具只認這兩份既有正式檔的路徑與 SHA。

補帳文件寫「取得時間」時，一律附 log 或收據出處，寫明路徑與行號或欄位。查不到就寫「取得時間不明」，不得用檔案修改時間（mtime）代替。補帳工具若自動產出取得時間欄位，同樣適用。

若有真實回顧，應使用已審定的 review JSON、兩份各自的 memo、互審檔及雙簽 signoff。四個檔案各有獨立路徑與 SHA，命名、時間及欄位見 `validateResearchMainlineReview`、`validateResearchMainlineSignoff`。兩位審閱者分別填寫 `reviewers.codex` 與 `reviewers.claude`，對應 `review_evidence_refs.codex_memo` 與 `claude_memo`。使用審閱時保存的 index SHA。舊 SHA 遭拒時重新核對，不能直接取新 SHA 重送。

各 CLI 只讀取自身上層的 podcast 目錄，預設預覽，`--write` 才寫入。例如在已裝入同版工具及真實原件的獨立複本內，以下是單次回顧的用法，不屬於下方模擬步驟。

```sh
node tools/record-research-mainline-review.mjs "$REVIEW_PATH" --index-sha256 "$REVIEWED_INDEX_SHA"
node tools/record-research-mainline-review.mjs "$REVIEW_PATH" --index-sha256 "$REVIEWED_INDEX_SHA" --write
```

## 複本重播

以下區塊在同一個 Bash shell 依序執行。用本分支的模組和明確的複本根目錄，避開快照內舊版 CLI。先把 `SNAP` 設成指定唯讀快照的絕對路徑。每次使用新的複本，保留原始檔案。

```bash
set -euo pipefail
umask 077
test -d "${SNAP:?}/podcast"
mkdir -p .tmp
test ! -e .tmp/replay
test ! -L .tmp/replay
cp -cR "$SNAP" .tmp/replay
exec > >(tee -a .tmp/replay.log) 2>&1
```

### 補鎖及結算

```bash
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { backfillDefinitionLock } from './podcast/tools/backfill-definition-lock.mjs'
import { settleResearchMainline } from './podcast/tools/settle-research-mainline.mjs'
const podcastDir = '.tmp/replay/podcast'
for (const revealEpisode of ['ep66', 'ep68']) {
  // EP64 只認既有正式檔的 bytes，演練沿用該檔的 settled_at。
  const now = revealEpisode === 'ep66' ? '2026-12-20T01:53:24.013Z' : new Date()
  const opts = { podcastDir, revealEpisode, write: true, now }
  const lock = backfillDefinitionLock(opts)
  const result = settleResearchMainline(opts)
  assert.equal(result.written, true)
  assert.equal(result.settlement.status, 'CLOSED_CASH')
  assert.equal(result.settlement.price_evidence_ref, null)
  console.log(revealEpisode, lock.backfill.ruling_id, result.episode, result.settlement.status, 'price_evidence_ref=null')
}
JS
```

### 按週追加

先比對兩份同年度 TWSE 原件，完全相同才以原始 bytes 補足複本內 EP74 缺少的全年休市表。此項模擬不代表 11/20 當時取得過該檔。取得時間依上述規則寫出處。正式寫入前由主控另核 EP74 日曆，缺件須列出並停下。每週檢查只剩已過期限，再寫 MISSED 並回讀。正式工具拒收簽章聲明或摘要含 SIMULATION 的回顧。下方先驗證拒寫且 index 未變，再用預覽列建立複本測試資料，保留所有模擬標記。這段不代表已登錄正式回顧。

```bash
node --input-type=module <<'JS'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { recordResearchMainlineReview } from './podcast/tools/record-research-mainline-review.mjs'
import { recordMissedIssuance } from './podcast/tools/record-research-mainline-missed.mjs'
import { inspectResearchMainlineJob } from './podcast/tools/lib/research-mainline-job.mjs'
import { checkResearchMainlineStrategyState } from './podcast/tools/check-research-mainline-strategy.mjs'
import { CANONICAL_RESEARCH_MAINLINE_INDEX as INDEX, researchMainlineSha256Bytes as sha,
  parseResearchMainlineTradingCalendar, RESEARCH_MAINLINE_REVIEW_CONTRACT,
  RESEARCH_MAINLINE_SIGNOFF_CONTRACT } from './podcast/tools/lib/research-mainline-strategy.mjs'
const podcastDir = '.tmp/replay/podcast'
assert.equal(fs.realpathSync(podcastDir), process.cwd() + '/' + podcastDir)
const read = rel => fs.readFileSync(podcastDir + '/' + rel)
const create = (rel, body) => {
  fs.writeFileSync(podcastDir + '/' + rel, body, { flag: 'wx' })
  return { path: rel, sha256: sha(body) }
}

// 僅在隔離複本製作測試輸入。正式簽核須另取兩位審閱者的原件。
function fixture(index, end) {
  const note = 'SIMULATION ONLY — no human or model approval'
  const range = { start_sequence: end - 3, end_sequence: end }
  const suffix = [end - 3, end].map(n => String(n).padStart(4, '0')).join('-') + '-2026-12-18'
  const dir = 'data/strategy-evaluation'
  const evidence = (role, body = role + ' ' + note, ext = 'md') =>
    create(`${dir}/reviews/research-mainline-${role}-${suffix}.${ext}`, body)
  const reviewer = { correctness: 10, regression_safety: 10, coverage: 10, decision: 'LGTM', statement: note }
  const signoff = { contract_version: RESEARCH_MAINLINE_SIGNOFF_CONTRACT, strategy_id: index.strategy_id,
    range, reviewers: { codex: reviewer, claude: reviewer } }
  const refs = index.entries.filter(e => e.sequence > end - 4 && e.sequence <= end).map(e => e.settlement_ref)
  const statuses = refs.map(ref => JSON.parse(read(ref.path)).status)
  const review = {
    contract_version: RESEARCH_MAINLINE_REVIEW_CONTRACT, strategy_id: index.strategy_id,
    reviewed_at: new Date().toISOString(), range: { ...range, settled_weekly_count: 4 },
    policy_ref: index.active_policy_ref, settlement_refs: refs,
    review_evidence_refs: { codex_memo: evidence('codex'), claude_memo: evidence('claude'),
      mutual_review: evidence('mutual'), signoff: evidence('signoff', JSON.stringify(signoff), 'json') },
    metrics: { cohorts_closed_positions: 0, cohorts_closed_cash: statuses.filter(s => s === 'CLOSED_CASH').length,
      cohorts_missed_issuance: statuses.filter(s => s === 'MISSED_ISSUANCE').length,
      cohorts_void_calendar: 0, cohorts_void_source: 0, stock_calls: 0, large_hits: 0, hits: 0, ties: 0,
      misses: 0, win_rate_pct: null, win_rate_basis: 'all_stock_calls_in_denominator_including_ties', summary: note },
    decision: { action: 'KEEP', rationale: note, next_policy_ref: null, effective_from: null, retroactive: false },
  }
  return create(`${dir}/research-mainline-review-${suffix}.json`, JSON.stringify(review)).path
}

function review(end) {
  const raw = read(INDEX)
  const reviewPath = fixture(JSON.parse(raw), end)
  const opts = { podcastDir, reviewPath, indexSha256: sha(raw) }
  assert.throws(() => recordResearchMainlineReview({ ...opts, write: true }), /SIMULATION/)
  assert.deepEqual(read(INDEX), raw)
  const row = recordResearchMainlineReview(opts)
  // Test fixture only. No override flag exists on the writer.
  const file = podcastDir + '/' + INDEX
  assert.equal(fs.realpathSync(file), process.cwd() + '/.tmp/replay/podcast/' + INDEX)
  const simulated = JSON.parse(raw)
  simulated.reviews.push(row)
  assert.deepEqual(read(INDEX), raw)
  fs.writeFileSync(file, JSON.stringify(simulated, null, 2) + '\n')
  console.log('SIMULATION review', row.start_sequence, row.end_sequence, 'write refused, fixture only')
}

const annual = read('ep72/research-mainline-trading-calendar-2026-11-13.json')
assert.deepEqual(annual, read('ep76/research-mainline-trading-calendar-2026-11-27.json'))
assert.deepEqual(parseResearchMainlineTradingCalendar(annual).years, [2026])
create('ep74/research-mainline-trading-calendar-2026-11-20.json', annual)
console.log('SIMULATION EP74 annual TWSE calendar matches EP72 and EP76', sha(annual))
review(8)
for (const episode of ['ep70', 'ep72', 'ep74', 'ep76', 'ep78', 'ep80']) {
  const job = inspectResearchMainlineJob({ podcastDir, episode })
  assert.deepEqual(job.blockers.map(b => b.code), ['DEADLINE_PASSED'])
  const result = recordMissedIssuance({ podcastDir, episode, reason: 'OWNER-20261218-ABG', write: true })
  assert.equal(result.status, 'MISSED_ISSUANCE')
  assert.equal(checkResearchMainlineStrategyState(podcastDir, episode).target_terminal_status, result.status)
  console.log(episode, job.sequence, result.status, 'SEQUENCE_BLOCKED=false')
  if (episode === 'ep74') review(12)
}
JS
```

### EP84 預檢

先跑兩集 `--reveal`，再保留未模擬路由與建集時的結果。再於複本宣告測試路由，模擬 EP84 已建集並啟用。此處 `recordingNotionWriter` 只選擇路由。`declareFridayReleaseRoute` 僅讀取複本設定、registry 與當集檔案，以 create-only 在複本寫入路由 JSON。預檢直接呼叫唯讀的 `inspectResearchMainlinePreflight`。這兩個呼叫都不會寫 Notion、發通知或啟動外部工作。固定在 12/25 台北 15:00，已進入該週五、尚未到 16:30，預期 `ep84 NOT_DUE`。先前週次若缺回顧或尚未結算，檢查 warnings 列出的區間與原因。已登記原件驗證失敗或逾期未登記仍須攔下。此結果不能證明正式雙簽、EP82 真實委派、EP84 已建集或當日發行成功。

```bash
node --input-type=module <<'JS'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { declareFridayReleaseRoute } from './podcast/tools/lib/friday-release-route.mjs'
import { inspectResearchMainlinePreflight } from './podcast/tools/lib/research-mainline-preflight.mjs'
import { checkResearchMainlineStrategyState, main as checkMain } from './podcast/tools/check-research-mainline-strategy.mjs'
const podcastDir = '.tmp/replay/podcast'
assert.equal(fs.realpathSync(podcastDir), process.cwd() + '/' + podcastDir)
for (const ep of ['ep66', 'ep68']) {
  assert.equal(checkMain(['--reveal', ep], { podcastDir }), 0)
}
const checked = checkResearchMainlineStrategyState(podcastDir, 'ep80')
assert.equal(checked.reviews, 3)
console.log('CHECK ep80', JSON.stringify(checked.completed_review_groups))
const now = new Date('2026-12-25T15:00:00+08:00')
const before = inspectResearchMainlinePreflight({ podcastDir, now })
console.log('UNSIMULATED', before.episode, before.status, before.error)
const file = podcastDir + '/episode-registry.json'
const registry = JSON.parse(fs.readFileSync(file))
assert.equal(registry.active_episode, 'ep82')
assert.equal(registry.episodes.ep84, undefined)
fs.writeFileSync('.tmp/replay/.podcast-local.json', '{"recordingNotionWriter":"claude-app"}', { flag: 'wx' })
declareFridayReleaseRoute({ podcastDir, now: new Date('2026-12-18T16:30:00+08:00') })
registry.active_episode = 'ep84'
registry.episodes.ep84 = { episode: 84, air_date: '2026-12-25', slot_type: 'fri' }
fs.mkdirSync(podcastDir + '/ep84')
fs.writeFileSync(file, JSON.stringify(registry))
const after = inspectResearchMainlinePreflight({ podcastDir, now })
console.log('SIMULATION ep82 delegated, ep84 active', now.toISOString(), after.episode, after.status)
assert.equal(after.episode, 'ep84')
assert.ok(['READY', 'NOT_DUE'].includes(after.status), after.error)
JS
```
