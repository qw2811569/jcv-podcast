import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { isNewer, planImport } from './industry-map-import-plan.mjs'

const fixtures = JSON.parse(readFileSync(
  new URL('../fixtures/industry-map-import-plan-cases.json', import.meta.url), 'utf8',
))
const FETCH_ERRORS = ['unauthorized', 'forbidden', 'timeout', 'http', 'redirect', 'login-html', 'network']
const STATUSES = ['ok', 'stale', 'unknown', 'failed']
const CHECKS = ['shaMatch', 'schemaValid', 'coverageComplete', 'requiredScenariosPresent']
const clone = value => structuredClone(value)
const versionRef = value => ({
  releaseId: value.releaseId,
  packetSha256: value.packetSha256,
  marketTradeDate: value.marketTradeDate,
})

function fixture(id) {
  const found = fixtures.cases.find(entry => entry.id === id)
  assert.ok(found, `missing fixture ${id}`)
  return found
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child)
    Object.freeze(value)
  }
  return value
}

function validInput() {
  return clone(fixture('wed-freeze-new').input)
}

function setField(input, path, value) {
  const parts = path.split('.')
  const field = parts.pop()
  let parent = input
  for (const part of parts) parent = parent[part]
  parent[field] = value
}

for (const entry of fixtures.cases) {
  test(`planImport fixture: ${entry.id}`, () => {
    const input = deepFreeze(clone(entry.input))
    const before = clone(input)
    assert.deepEqual(planImport(input), entry.expected)
    assert.deepEqual(input, before, 'must not mutate the input')
  })
}

for (const entry of fixtures.invalid) {
  test(`planImport invalid fixture: ${entry.id}`, () => {
    const input = clone(entry.input)
    const before = clone(input)
    assert.throws(() => planImport(input))
    assert.deepEqual(input, before, 'must not mutate invalid input either')
  })
}

for (const [index, [a, b, expected]] of fixtures.isNewer.entries()) {
  test(`isNewer fixture: ${index + 1}`, () => {
    const args = deepFreeze(clone([a, b]))
    const before = clone(args)
    assert.equal(isNewer(...args), expected)
    assert.deepEqual(args, before)
  })
}

test('mutable inputs remain unchanged, and output freeze is not an input reference', () => {
  for (const entry of fixtures.cases) {
    const input = clone(entry.input)
    const before = clone(input)
    const plan = planImport(input)
    assert.deepEqual(input, before, entry.id)
    if (plan.freeze !== null) {
      assert.notStrictEqual(plan.freeze, input.episode.frozen, entry.id)
      assert.notStrictEqual(plan.freeze, input.candidate, entry.id)
      plan.freeze.packetSha256 = 'f'.repeat(64)
      assert.deepEqual(input, before, `output mutation must not affect ${entry.id}`)
    }
  }
})

test('isNewer needs only date/releaseId, prioritizes trade date, and ignores commit ties', () => {
  const newerTrade = { marketTradeDate: '2026-10-14', releaseId: '20261013-0000-aaaaaaaa' }
  const olderTrade = { marketTradeDate: '2026-10-13', releaseId: '20261015-2359-ffffffff' }
  const before = clone([newerTrade, olderTrade])
  assert.equal(isNewer(newerTrade, olderTrade), true)
  assert.equal(isNewer(olderTrade, newerTrade), false)
  assert.deepEqual([newerTrade, olderTrade], before)

  const a = { marketTradeDate: '2026-10-14', releaseId: '20261014-1830-00000000' }
  const b = { ...a, releaseId: '20261014-1830-ffffffff' }
  assert.equal(isNewer(a, b), false)
  assert.equal(isNewer(b, a), false)
  assert.equal(isNewer(a, a), false)
  assert.equal(isNewer({ ...a, releaseId: '20261014-1831-00000000' }, b), true)
})

test('input validation precedes consumed-episode reuse and checks all typed fields', () => {
  const invalidFields = [
    ['mode', undefined],
    ['episode', null],
    ['episode', []],
    ['episode.id', 63],
    ['episode.consumed', 'true'],
    ['episode.consumed', 1],
    ['episode.frozen', undefined],
    ['episode.frozen.marketTradeDate', '2026/10/14'],
    ['episode.frozen.releaseId', '20261014-1830-ABCDEF01'],
    ['episode.frozen.packetSha256', 'a'.repeat(63)],
    ['expected', undefined],
    ['expected.marketTradeDate', '2026-10-14\n'],
    ['expected.marketTradeDate', 20261014],
    ['expected.judgmentSha256', 'D'.repeat(64)],
    ['expected.judgmentSha256', undefined],
    ['latest', undefined],
    ['latest.marketTradeDate', '2026-1-14'],
    ['latest.releaseId', '20261014-1830-aaaaaaaa\n'],
    ['latest.packetSha256', null],
    ['candidate', undefined],
    ['candidate.marketTradeDate', '2026-10-14\n'],
    ['candidate.releaseId', '20261014-183-aaaaaaaa'],
    ['candidate.packetSha256', 'a'.repeat(64) + '\n'],
    ['candidate.judgmentSha256', 'not-a-hash'],
    ['candidate.status', undefined],
    ['candidate.status', 'green'],
    ['candidate.cached', 'false'],
    ['candidate.cached', undefined],
    ['candidate.checks', null],
    ['candidate.checks', []],
    ...CHECKS.flatMap(field => [
      [`candidate.checks.${field}`, 1],
      [`candidate.checks.${field}`, undefined],
    ]),
    ['fetchError', undefined],
    ['fetchError', 'dns'],
    ['fetchError', 'timeout'], // candidate and error cannot both be non-null
  ]
  for (const [field, value] of invalidFields) {
    const input = validInput()
    input.episode.consumed = true
    input.episode.frozen = versionRef(input.candidate)
    setField(input, field, value)
    const before = clone(input)
    assert.throws(() => planImport(input), TypeError, field)
    assert.deepEqual(input, before, field)
  }
  for (const input of [null, undefined, [], true, 'input']) {
    assert.throws(() => planImport(input), TypeError)
  }
  for (const bad of [
    null,
    {},
    { marketTradeDate: '2026/10/14', releaseId: '20261014-1830-aaaaaaaa' },
    { marketTradeDate: '2026-10-14', releaseId: '20261014-1830-AAAAAAAA' },
  ]) {
    const good = versionRef(validInput().candidate)
    assert.throws(() => isNewer(bad, good), TypeError)
    assert.throws(() => isNewer(good, bad), TypeError)
  }
})

test('every fetch-error/mode/consumed/frozen combination follows rule precedence', () => {
  for (const mode of ['prefetch', 'freeze']) {
    for (const consumed of [false, true]) {
      for (const hasFrozen of [false, true]) {
        for (const fetchError of FETCH_ERRORS) {
          const input = validInput()
          input.mode = mode
          input.episode.consumed = consumed
          input.episode.frozen = hasFrozen ? versionRef(input.candidate) : null
          input.candidate = null
          input.fetchError = fetchError
          const frozen = clone(input.episode.frozen)
          const label = `${mode}/${consumed}/${hasFrozen}/${fetchError}`
          const expected = consumed
            ? {
                action: hasFrozen ? 'reuse-frozen' : 'reject',
                freeze: frozen,
                writeVersion: false,
                updateLatest: false,
                report: hasFrozen ? 'ready' : 'blocked',
                reason: hasFrozen ? 'consumed' : 'consumed-without-frozen',
              }
            : {
                action: 'keep-previous',
                freeze: frozen,
                writeVersion: false,
                updateLatest: false,
                report: mode === 'prefetch' ? 'delayed' : 'blocked',
                reason: `fetch-${fetchError}`,
              }
          assert.deepEqual(planImport(deepFreeze(input)), expected, label)
        }
      }
    }
  }
})

test('no-candidate matrix preserves frozen; unconsumed prefetch is never ready', () => {
  for (const mode of ['prefetch', 'freeze']) {
    for (const consumed of [false, true]) {
      for (const hasFrozen of [false, true]) {
        const input = validInput()
        input.mode = mode
        input.episode.consumed = consumed
        input.episode.frozen = hasFrozen ? versionRef(input.candidate) : null
        input.candidate = null
        const ready = hasFrozen && (consumed || mode === 'freeze')
        assert.deepEqual(planImport(input), {
          action: consumed && !hasFrozen ? 'reject' : ready ? 'reuse-frozen' : 'keep-previous',
          freeze: input.episode.frozen,
          writeVersion: false,
          updateLatest: false,
          report: ready ? 'ready' : consumed || mode === 'freeze' ? 'blocked' : 'delayed',
          reason: consumed ? hasFrozen ? 'consumed' : 'consumed-without-frozen' : 'no-candidate',
        }, `${mode}/${consumed}/${hasFrozen}`)
      }
    }
  }
})

test('consumed repair depends only on matching SHA and cached=false, not qualification', () => {
  for (const mode of ['prefetch', 'freeze']) {
    for (const sameSha of [false, true]) {
      for (const cached of [false, true]) {
        const input = clone(fixture('consumed-repairs-missing-version').input)
        input.mode = mode
        input.candidate.cached = cached
        input.candidate.packetSha256 = sameSha ? input.episode.frozen.packetSha256 : 'f'.repeat(64)
        input.candidate.releaseId = '20261015-0000-ffffffff'
        input.candidate.marketTradeDate = '2026-10-15'
        input.candidate.status = 'failed'
        input.expected.judgmentSha256 = 'e'.repeat(64)
        for (const check of CHECKS) input.candidate.checks[check] = false
        const repairs = sameSha && !cached
        assert.deepEqual(planImport(deepFreeze(input)), {
          action: 'reuse-frozen',
          freeze: input.episode.frozen,
          writeVersion: repairs,
          updateLatest: false,
          report: 'ready',
          reason: repairs ? 'repair-frozen-version' : 'consumed',
        }, `${mode}/${sameSha}/${cached}`)
      }
    }
  }
})

test('qualification failures use the first reason, including simultaneous defects', () => {
  const failures = [
    ['status-failed', input => { input.candidate.status = 'failed' }],
    ['sha-mismatch', input => { input.candidate.checks.shaMatch = false }],
    ['schema-invalid', input => { input.candidate.checks.schemaValid = false }],
    ['future-trade-date', input => { input.candidate.marketTradeDate = '2026-10-15' }],
    ['stale-trade-date', input => { input.candidate.marketTradeDate = '2026-10-13' }],
    ['judgment-mismatch', input => { input.expected.judgmentSha256 = 'e'.repeat(64) }],
    ['coverage-incomplete', input => { input.candidate.checks.coverageComplete = false }],
    ['scenarios-missing', input => { input.candidate.checks.requiredScenariosPresent = false }],
  ]
  for (const mode of ['prefetch', 'freeze']) {
    for (const [index, [reason, earlier]] of failures.entries()) {
      for (const [laterReason, later] of failures.slice(index)) {
        // One date cannot simultaneously be both before and after expected.
        if (reason === 'future-trade-date' && laterReason === 'stale-trade-date') continue
        const input = validInput()
        input.mode = mode
        input.episode.frozen = versionRef(input.candidate)
        later(input)
        earlier(input)
        assert.deepEqual(planImport(deepFreeze(input)), {
          action: 'reject',
          freeze: input.episode.frozen,
          writeVersion: false,
          updateLatest: false,
          report: mode === 'prefetch' ? 'delayed' : 'blocked',
          reason,
        }, `${mode}/${reason}/${laterReason}`)
      }
    }
  }
})

test('already-frozen retains the original metadata but may still write and update latest', () => {
  for (const cached of [false, true]) {
    const input = validInput()
    input.candidate.cached = cached
    input.episode.frozen = { ...input.latest, packetSha256: input.candidate.packetSha256 }
    assert.deepEqual(planImport(input), {
      action: 'reuse-frozen',
      freeze: input.episode.frozen,
      writeVersion: !cached,
      updateLatest: true,
      report: 'ready',
      reason: 'already-frozen',
    })
  }
})

test('a qualified freeze may be new for the episode without replacing a newer latest', () => {
  const input = validInput()
  input.latest = {
    releaseId: '20261015-0000-ffffffff',
    packetSha256: 'f'.repeat(64),
    marketTradeDate: '2026-10-15',
  }
  assert.deepEqual(planImport(input), {
    action: 'freeze-new',
    freeze: versionRef(input.candidate),
    writeVersion: true,
    updateLatest: false,
    report: 'ready',
    reason: 'frozen',
  })
})

// Fixed-seed xorshift32: no wall clock, external data, or Math.random.
function seeded(seed) {
  let state = seed >>> 0
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return state >>> 0
  }
}

function* mutations(seed) {
  const next = seeded(seed)
  const pick = values => values[next() % values.length]
  const candidates = fixtures.cases.map(entry => entry.input.candidate).filter(value => value !== null)
  const references = fixtures.cases.flatMap(({ input }) => [
    input.episode.frozen, input.latest, input.candidate,
  ]).filter(value => value !== null).map(versionRef)
  const dates = [...new Set([
    ...fixtures.cases.map(entry => entry.input.expected.marketTradeDate),
    ...candidates.map(candidate => candidate.marketTradeDate),
    '2026-10-15',
  ])]

  for (const entry of fixtures.cases) {
    // Cartesian product: 2 modes × 2 consumed states × 2 frozen states × 4 sources.
    for (let variant = 0; variant < 32; variant++) {
      const input = clone(entry.input)
      input.mode = variant & 1 ? 'prefetch' : 'freeze'
      input.episode.consumed = Boolean(variant & 2)
      input.episode.frozen = variant & 4 ? clone(entry.input.episode.frozen ?? pick(references)) : null
      input.latest = next() % 3 === 0 ? null : clone(pick(references))
      input.fetchError = null
      const source = variant >>> 3
      if (source === 2 || source === 3) {
        input.candidate = null
        if (source === 3) input.fetchError = pick(FETCH_ERRORS)
      } else {
        const candidate = clone(entry.input.candidate ?? pick(candidates))
        candidate.cached = Boolean(next() & 1)
        candidate.status = pick(STATUSES)
        candidate.marketTradeDate = pick(dates)
        candidate.releaseId = pick(candidates).releaseId
        candidate.packetSha256 = pick(references).packetSha256
        for (const check of CHECKS) candidate.checks[check] = next() % 4 !== 0
        input.expected.judgmentSha256 = pick([null, candidate.judgmentSha256, 'e'.repeat(64)])
        if (source === 1) {
          if (input.episode.frozen !== null) candidate.packetSha256 = input.episode.frozen.packetSha256
          candidate.cached = false
        }
        input.candidate = candidate
      }
      yield { label: `${entry.id}/variant-${variant}`, input }
    }
  }
}

test('fixed-seed fixture mutations: at least 200 actual checks of each safety property', () => {
  const counts = { total: 0, consumedFrozen: 0, fetchError: 0, prefetchUnconsumed: 0, rejected: 0 }
  for (const { label, input } of mutations(0x1a4c2026)) {
    const before = clone(input)
    const plan = planImport(deepFreeze(input))
    counts.total++
    assert.deepEqual(input, before, `${label}: immutable input`)
    if (input.episode.consumed && input.episode.frozen !== null) {
      counts.consumedFrozen++
      assert.deepEqual(plan.freeze, input.episode.frozen, `${label}: consumed freeze never changes`)
    }
    if (input.fetchError !== null) {
      counts.fetchError++
      assert.equal(plan.updateLatest, false, `${label}: fetch error cannot advance latest`)
    }
    if (input.mode === 'prefetch' && input.episode.consumed === false) {
      counts.prefetchUnconsumed++
      assert.notEqual(plan.report, 'ready', `${label}: prefetch is not ready`)
    }
    if (plan.action === 'reject') {
      counts.rejected++
      assert.equal(plan.writeVersion, false, `${label}: rejection cannot write a version`)
      assert.equal(plan.updateLatest, false, `${label}: rejection cannot advance latest`)
    }
  }
  assert.equal(counts.total, fixtures.cases.length * 32)
  for (const [property, count] of Object.entries(counts)) {
    assert.ok(count >= 200, `${property}: only ${count} checks (must not pass vacuously)`)
  }
})
