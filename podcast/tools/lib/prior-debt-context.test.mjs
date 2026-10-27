import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { preparePriorDebt } from '../prepare-prior-debt.mjs'
import { authorContext } from './podcast-author-context.mjs'
import { inspectFridayFixedUnits } from './friday-fixed-units.mjs'

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const repoPodcast = path.resolve(import.meta.dirname, '../..')

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prior-context-'))
  fs.cpSync(path.join(repoPodcast, 'review/ep66-recording-2026-10-23'), path.join(root, 'review/ep66-recording-2026-10-23'), { recursive: true })
  fs.mkdirSync(path.join(root, 'ep66/cowork'), { recursive: true })
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep66', episodes: {
    ep64: { episode: 64, air_date: '2026-10-16', slot_type: 'fri', status: 'published' },
    ep66: { episode: 66, air_date: '2026-10-23', slot_type: 'fri', status: 'in_production' },
  } }))
  const made = preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'research', write: true })
  const bytes = fs.readFileSync(path.join(root, made.path))
  const required = [{ role: 'previous_review_context_generated', path: made.path, bytes: bytes.length, sha256: sha(bytes) }]
  const brief = { episode: 'ep66', phase: 'writing', required_inputs: required }
  fs.writeFileSync(path.join(root, 'ep66/cowork/brief.writing.json'), JSON.stringify(brief))
  return root
}

test('author context exposes typed, bound prior-review index', () => {
  const root = fixture()
  const context = authorContext(root, 'ep66', 'writing')
  assert.equal(context.prior_review_index.evidence_kind, 'contextual_historical_source_review')
  assert.deepEqual(context.prior_review_index.calls.map(call => call.name), ['台表科', '勤誠', '弘塑', '達發', '至上'])
  assert.ok(context.prior_review_index.cash)
  assert.ok(context.prior_review_index.calls.every(call => call.window && call.unresolved.includes('actual')))
})

test('shared Friday consumer reports each omitted bound name and passes complete literal coverage', () => {
  const root = fixture()
  const contract = { slotType: 'fri', episode: 66, episodeArg: 'ep66', registry: { air_date: '2026-10-23' }, type: { segment_roles: [
    { n: 1, heading_lint_any_of: ['大盤週報'] }, { n: 2, heading_lint_any_of: ['開獎'] }, { n: 3, heading_lint_any_of: ['持倉'] },
  ] } }
  const base = `## 大盤週報\n下週法說週一，營收週二，除權息沒有，美國 CPI 週三。\n## 開獎\n誰先表態，目前沒有股票入榜。\n## 持倉\n沒有動作。`
  const provided = { priorFriday: 'ep64', events: [], previews: [], biaotai: { episode_contract: { episode: 'ep66' }, market_calendar: { selection_slot_date: '2026-10-23' }, main_ranking: [], expressed_ranking: [], flow_out_ranking: [], divergence_ranking: [] } }
  const missing = inspectFridayFixedUnits({ script: base, contract, podcastDir: root, inputs: provided })
  assert.match(missing.issues.join('\n'), /台表科.*勤誠.*弘塑.*達發.*至上/u)
  const complete = inspectFridayFixedUnits({ script: base.replace('誰先表態', '台表科、勤誠、弘塑、達發、至上逐筆回顧。誰先表態'), contract, podcastDir: root, inputs: provided })
  assert.ok(!complete.issues.some(issue => issue.includes('漏開獎')))
})
