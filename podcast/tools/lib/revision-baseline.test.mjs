import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { baselineWitnessIssue, roundSnapshotSha256, reviewScopeSha256, reviewEchoInstruction } from './revision-baseline.mjs'
import { signedDeliveryReview } from './delivery-review-signature.mjs'

const sha = value => crypto.createHash('sha256').update(value).digest('hex')
const digest = value => sha(JSON.stringify(value))
const ep = 'ep62'
const dir = `data/delivery-jobs/${ep}/round-1`

function baseline({ echo = 'same', reviews } = {}) {
  const snapshot = {
    [`${dir}/snapshot/broadcast-script.md`]: sha('baseline script'),
    [`${dir}/snapshot/research-pack.md`]: sha('pack'),
    [`${dir}/snapshot/title-and-description.md`]: sha('title'),
  }
  const issues = ['第一段數字錯誤']
  const files = new Map()
  const witness = { verdict: 'REJECT', issues, ...(echo === 'same' ? { snapshot_sha256: digest(snapshot) } : echo ? { snapshot_sha256: echo } : {}) }
  files.set(`${dir}/reviews/claude-review-1.md`, Buffer.from('memo'))
  files.set(`${dir}/reviews/codex-review-1.json`, Buffer.from(JSON.stringify(witness)))
  const archived = reviews ?? Object.fromEntries([...files].map(([file, bytes]) => [file, sha(bytes)]))
  const entry = { round: 1, attempt: 1, dir, snapshot, verdict: 'REJECT', issues, archived_reviews: archived }
  entry.record_sha256 = digest(entry)
  return { entry, files, read: relative => files.get(relative) ?? null }
}
const reseal = entry => { const { record_sha256, ...rest } = entry; return { ...rest, record_sha256: digest(rest) } }

test('退稿原文照抄了被退版本的快照指紋，基準成立', () => {
  const { entry, read } = baseline()
  assert.equal(roundSnapshotSha256(entry.snapshot), digest(entry.snapshot))
  assert.equal(baselineWitnessIssue({ ep, entry, read }), null)
})

test('退稿原文沒寫或寫錯快照指紋：缺版本錨定', () => {
  for (const echo of [null, 'f'.repeat(64)]) {
    const { entry, read } = baseline({ echo })
    assert.match(baselineWitnessIssue({ ep, entry, read }), /版本錨定/u, String(echo))
  }
})

// Codex final4: keep the genuine rejection, swap the baseline snapshots and recompute every hash.
test('保留真退稿原文、換掉基準快照並重算紀錄 SHA，仍對不上原文裡的指紋', () => {
  const { entry, read } = baseline()
  const swapped = reseal({ ...entry, snapshot: { ...entry.snapshot, [`${dir}/snapshot/broadcast-script.md`]: sha('adopted script') } })
  assert.match(baselineWitnessIssue({ ep, entry: swapped, read }), /版本錨定/u)
})

// Pi final4: one valid witness must not carry an extra entry with a wrong SHA or from another round.
test('每份封存審查原文都要在該輪 reviews/ 且 SHA 相符；混入一份壞項目就不認', () => {
  const { entry, files, read } = baseline()
  const cases = {
    'wrong sha': { ...entry.archived_reviews, [`${dir}/reviews/claude-review-1.md`]: 'a'.repeat(64) },
    'other round': { ...entry.archived_reviews, [`data/delivery-jobs/${ep}/round-0/reviews/codex-review-1.json`]: sha(files.get(`${dir}/reviews/codex-review-1.json`)) },
    'unknown name': { ...entry.archived_reviews, [`${dir}/reviews/forged.json`]: sha('x') },
    'missing file': { ...entry.archived_reviews, [`${dir}/reviews/claude-final-1.json`]: sha('absent') },
  }
  for (const [label, archived] of Object.entries(cases)) {
    assert.match(baselineWitnessIssue({ ep, entry: reseal({ ...entry, archived_reviews: archived }), read }), /審查原文/u, label)
  }
})

test('基準紀錄自身：SHA、目錄、退稿判定與 issues 都要成立', () => {
  const { entry, read } = baseline()
  assert.match(baselineWitnessIssue({ ep, entry: { ...entry, record_sha256: 'b'.repeat(64) }, read }), /基準/u)
  assert.match(baselineWitnessIssue({ ep, entry: reseal({ ...entry, dir: `data/delivery-jobs/${ep}/round-9` }), read }), /基準/u)
  assert.match(baselineWitnessIssue({ ep, entry: reseal({ ...entry, verdict: 'ACCEPT' }), read }), /基準/u)
  assert.match(baselineWitnessIssue({ ep, entry: reseal({ ...entry, issues: ['自填退稿理由'] }), read }), /版本錨定|退稿/u)
  assert.match(baselineWitnessIssue({ ep, entry: reseal({ ...entry, archived_reviews: {} }), read }), /退稿/u)
  assert.match(baselineWitnessIssue({ ep, entry: null, read }), /基準/u)
})

test('送審指示帶出同一個快照指紋與審查範圍指紋，模型照抄即可', () => {
  const { entry } = baseline()
  const scope = { mode: 'diff', baseline_round: 1, diff: `data/delivery-jobs/${ep}/round-2/revision-diff.md`, diff_sha256: 'd'.repeat(64), facts: ['12%'] }
  const text = reviewEchoInstruction(entry.snapshot, scope)
  assert.equal(reviewScopeSha256(scope), digest(scope))
  assert.match(text, new RegExp(`"snapshot_sha256":"${digest(entry.snapshot)}"`, 'u'))
  assert.match(text, new RegExp(`"review_scope_sha256":"${digest(scope)}"`, 'u'))
})

// Codex final5: a diff review relabelled as full must not survive; the signers name the scope they read.
test('EP62 起簽收原文要照抄審查範圍指紋；改標範圍就不認；EP61 以前不追溯', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-scope-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const subject = 'e'.repeat(64), scope = { mode: 'diff', baseline_round: 1, facts: [] }
  const write = (name, extra) => { const file = path.join(dir, name); fs.writeFileSync(file, JSON.stringify({ verdict: 'ACCEPT', subject_sha256: subject, issues: [], reason: 'x'.repeat(40), ...extra })); return file }
  const bare = write('bare.json', {}), echoed = write('echoed.json', { review_scope_sha256: digest(scope) })
  // EP59+ also needs the voice ledger; EP58 isolates the scope rule from it, EP62 is exercised end to end in delivery tests.
  assert.equal(signedDeliveryReview(bare, subject, 'ep58', null, null, scope), true, '舊集不追溯')
  const sinceScope = (file, s) => signedDeliveryReview(file, subject, 'ep58', null, null, s, { scopeEchoSince: 58 })
  assert.equal(sinceScope(echoed, scope), true)
  assert.equal(sinceScope(bare, scope), false, '沒照抄範圍指紋')
  assert.equal(sinceScope(echoed, { mode: 'full', reason: 'full review' }), false, '範圍被改標成 full')
  assert.equal(sinceScope(echoed, null), false, '缺範圍')
})
