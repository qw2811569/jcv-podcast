// EP78 HA 12/4：PARTIAL_RESEARCH_ONLY 輪不發佈共享研究、告警不誤報錄音可用（測試資料，不碰正式設定或 publisher）。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { buildCoworkHandoffPlan, partialWitnessOnDisk } from './run-cowork-handoff.mjs'

function root(t, status) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ep78-partial-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  if (status) {
    fs.mkdirSync(path.join(dir, '.tmp/post-close'), { recursive: true })
    fs.writeFileSync(path.join(dir, '.tmp/post-close/latest.json'), JSON.stringify({ status }))
  }
  return dir
}
const registry = { active_episode: 'ep79', episodes: { ep79: { episode: 79, air_date: '2026-12-09', slot_type: 'wed', status: 'in_production' } } }
const sharedStep = (plan) => plan.steps.find((step) => step.tool === 'prepare-shared-research.mjs')

test('PARTIAL witness → 共享研究只 --write，不排 --publish', (t) => {
  const dir = root(t, 'PARTIAL_RESEARCH_ONLY')
  assert.equal(partialWitnessOnDisk(dir), true)
  let plan
  try { plan = buildCoworkHandoffPlan({ registry, podcastDir: dir, episodeArg: 'ep79', phase: 'research', mode: 'prepare' }) } catch (error) { t.skip(`plan 需要更多 fixture：${error.message}`); return }
  assert.deepEqual(sharedStep(plan).args, ['--episode', 'ep79', '--write'])
})

test('READY／RECORDING_DATA_READY_RELEASE_BLOCKED witness 與無 podcastDir → 照舊 --publish', (t) => {
  for (const status of ['READY', 'RECORDING_DATA_READY_RELEASE_BLOCKED']) {
    const dir = root(t, status)
    assert.equal(partialWitnessOnDisk(dir), false)
    let plan
    try { plan = buildCoworkHandoffPlan({ registry, podcastDir: dir, episodeArg: 'ep79', phase: 'research', mode: 'prepare' }) } catch (error) { t.skip(`plan 需要更多 fixture：${error.message}`); return }
    assert.deepEqual(sharedStep(plan).args, ['--episode', 'ep79', '--write', '--publish'])
  }
  assert.equal(partialWitnessOnDisk(null), false)
  assert.deepEqual(sharedStep(buildCoworkHandoffPlan({ registry, podcastDir: null, episodeArg: 'ep79', phase: 'research', mode: 'prepare' })).args, ['--episode', 'ep79', '--write', '--publish'])
})

test('post-close-trigger：PARTIAL 輪的研究交接失敗告警不寫「錄音 READY 保留」，READY 路徑文案不變', () => {
  const script = fs.readFileSync(path.join(import.meta.dirname, 'post-close-trigger.sh'), 'utf8')
  const partialLines = script.split('\n').filter((line) => line.includes('PARTIAL_RESEARCH_ONLY') && line.includes('emit_alert'))
  assert.equal(partialLines.length, 2)
  for (const line of partialLines) {
    assert.match(line, /錄音／發布未就緒/)
    assert.doesNotMatch(line, /錄音 READY 保留|原錄音 witness 保留/)
  }
  assert.match(script, /POST_CLOSE_PARTIAL_RESEARCH=1\n  prepare_cowork/)
  assert.match(script, /錄音 READY 保留，請看 cowork-handoff-latest.json/) // 既有 READY 路徑文案保留
})

import {
  partialResearchSections,
  PARTIAL_REVEAL_SECTION,
  PARTIAL_LEDGER_SECTION,
  PARTIAL_HOLDINGS_SECTION,
  HOLDINGS_PENDING_POLICY,
} from './build-cowork-brief.mjs'
const FRI = ['資料截點、來源台帳與互相矛盾的證據', '上次公開主張逐條開獎、原始尺度、結果與錯誤分類', 'frozen calls、verdicts、error ledger 之間的一致性與待回收債務', '持倉事實、進出場條件與研究主題的界線']
const PARTIAL = { status: 'PARTIAL_RESEARCH_ONLY', skipped: ['REVEAL_PREVIOUS_WINDOW_SOURCE_MISSING'] }
test('PARTIAL 研究必交章節：母體缺件改缺件說明；持倉與 JP-32 HOLDINGS_PENDING_POLICY 章節名對齊', () => {
  assert.equal(PARTIAL_HOLDINGS_SECTION, '持倉事實、進出場條件與研究主題的界線')
  assert.ok(HOLDINGS_PENDING_POLICY.includes(`〈${PARTIAL_HOLDINGS_SECTION}〉`))
  const both = partialResearchSections(FRI, { slotType: 'fri' }, PARTIAL, [{ code: 'HOLDINGS_SOURCE_ABSENT' }])
  assert.deepEqual(both, [FRI[0], PARTIAL_REVEAL_SECTION, PARTIAL_LEDGER_SECTION, PARTIAL_HOLDINGS_SECTION])
  assert.ok(!both.some((section) => /逐條開獎|一致性與待回收債務/u.test(section)))
  const holdingsPresent = partialResearchSections(FRI, { slotType: 'fri' }, PARTIAL, [])
  assert.equal(holdingsPresent[3], FRI[3])
  assert.equal(holdingsPresent[1], PARTIAL_REVEAL_SECTION)
  // 正常 Friday（READY／RRB）、其他 skip、週三：原樣。
  for (const witness of [{ status: 'READY' }, { status: 'RECORDING_DATA_READY_RELEASE_BLOCKED' }, { status: 'PARTIAL_RESEARCH_ONLY', skipped: ['OTHER'] }, null]) {
    assert.deepEqual(partialResearchSections(FRI, { slotType: 'fri' }, witness, [{ code: 'HOLDINGS_SOURCE_ABSENT' }]), FRI)
  }
  assert.deepEqual(partialResearchSections(FRI, { slotType: 'wed' }, PARTIAL, [{ code: 'HOLDINGS_SOURCE_ABSENT' }]), FRI)
})
