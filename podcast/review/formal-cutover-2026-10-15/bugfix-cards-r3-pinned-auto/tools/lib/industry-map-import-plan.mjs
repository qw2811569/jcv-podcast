// IMAP import-plan v1: pure planning only; the caller owns all I/O and byte verification.
const TRADE_DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u
const RELEASE_ID = /^[0-9]{8}-[0-9]{4}-[0-9a-f]{8}$/u
const HEX64 = /^[0-9a-f]{64}$/u
const STATUSES = ['ok', 'stale', 'unknown', 'failed']
const FETCH_ERRORS = ['unauthorized', 'forbidden', 'timeout', 'http', 'redirect', 'login-html', 'network']
const CHECKS = ['shaMatch', 'schemaValid', 'coverageComplete', 'requiredScenariosPresent']

function invalid(field) {
  throw new TypeError(`IMAP_IMPORT_PLAN_INVALID ${field}`)
}

function record(value, field) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid(field)
}

function boolean(value, field) {
  if (typeof value !== 'boolean') invalid(field)
}

function pattern(value, expression, length, field) {
  // Checking the length also excludes a trailing newline accepted by RegExp's $ anchor.
  if (typeof value !== 'string' || value.length !== length || !expression.test(value)) invalid(field)
}

function orderingReference(value, field) {
  record(value, field)
  // v1 specifies date format, not calendar/market-day validity; do not read a clock.
  pattern(value.marketTradeDate, TRADE_DATE, 10, `${field}.marketTradeDate`)
  pattern(value.releaseId, RELEASE_ID, 22, `${field}.releaseId`)
}

function versionReference(value, field) {
  orderingReference(value, field)
  pattern(value.packetSha256, HEX64, 64, `${field}.packetSha256`)
}

function validateInput(input) {
  record(input, 'input')
  if (!['prefetch', 'freeze'].includes(input.mode)) invalid('mode')

  record(input.episode, 'episode')
  if (typeof input.episode.id !== 'string') invalid('episode.id')
  boolean(input.episode.consumed, 'episode.consumed')
  if (input.episode.frozen !== null) versionReference(input.episode.frozen, 'episode.frozen')

  record(input.expected, 'expected')
  pattern(input.expected.marketTradeDate, TRADE_DATE, 10, 'expected.marketTradeDate')
  if (input.expected.judgmentSha256 !== null) {
    pattern(input.expected.judgmentSha256, HEX64, 64, 'expected.judgmentSha256')
  }
  if (input.latest !== null) versionReference(input.latest, 'latest')

  if (input.candidate !== null) {
    const candidate = input.candidate
    versionReference(candidate, 'candidate')
    pattern(candidate.judgmentSha256, HEX64, 64, 'candidate.judgmentSha256')
    if (!STATUSES.includes(candidate.status)) invalid('candidate.status')
    boolean(candidate.cached, 'candidate.cached')
    record(candidate.checks, 'candidate.checks')
    for (const field of CHECKS) boolean(candidate.checks[field], `candidate.checks.${field}`)
  }
  if (input.fetchError !== null && !FETCH_ERRORS.includes(input.fetchError)) invalid('fetchError')
  if (input.candidate !== null && input.fetchError !== null) invalid('candidate+fetchError')
}

function candidateFailure(candidate, expected) {
  // Contract §4.4: first failure wins, including date checks before judgment/coverage.
  if (candidate.status !== 'ok') return `status-${candidate.status}`
  if (!candidate.checks.shaMatch) return 'sha-mismatch'
  if (!candidate.checks.schemaValid) return 'schema-invalid'
  if (candidate.marketTradeDate > expected.marketTradeDate) return 'future-trade-date'
  if (candidate.marketTradeDate < expected.marketTradeDate) return 'stale-trade-date'
  if (expected.judgmentSha256 !== null && candidate.judgmentSha256 !== expected.judgmentSha256) {
    return 'judgment-mismatch'
  }
  if (!candidate.checks.coverageComplete) return 'coverage-incomplete'
  if (!candidate.checks.requiredScenariosPresent) return 'scenarios-missing'
  return null
}

function candidateReference(candidate) {
  return {
    releaseId: candidate.releaseId,
    packetSha256: candidate.packetSha256,
    marketTradeDate: candidate.marketTradeDate,
  }
}

function result(action, freeze, writeVersion, updateLatest, report, reason) {
  return {
    action,
    freeze: freeze === null ? null : { ...freeze },
    writeVersion,
    updateLatest,
    report,
    reason,
  }
}

/** Compare trade date first, then YYYYMMDD-HHMM; commit suffixes never break a tie. */
export function isNewer(a, b) {
  orderingReference(a, 'a')
  orderingReference(b, 'b')
  if (a.marketTradeDate !== b.marketTradeDate) return a.marketTradeDate > b.marketTradeDate
  return a.releaseId.slice(0, 13) > b.releaseId.slice(0, 13)
}

/** Return the next import plan without changing the input or performing any I/O. */
export function planImport(input) {
  // Validate the entire input before applying business-rule precedence.
  validateInput(input)
  const { mode, episode, expected, latest, candidate, fetchError } = input
  const frozen = episode.frozen
  const badReport = mode === 'prefetch' ? 'delayed' : 'blocked'

  // 1. A consumed episode always wins, even over fetch errors or unqualified candidates.
  if (episode.consumed) {
    if (frozen === null) {
      return result('reject', null, false, false, 'blocked', 'consumed-without-frozen')
    }
    if (candidate !== null && candidate.packetSha256 === frozen.packetSha256 && candidate.cached === false) {
      return result('reuse-frozen', frozen, true, false, 'ready', 'repair-frozen-version')
    }
    return result('reuse-frozen', frozen, false, false, 'ready', 'consumed')
  }

  // 2. A download failure must not fall through to the no-candidate/ready path.
  if (fetchError !== null) {
    return result('keep-previous', frozen, false, false, badReport, `fetch-${fetchError}`)
  }

  // 3. No candidate: only freeze mode with an existing copy may report ready.
  if (candidate === null) {
    if (mode === 'freeze' && frozen !== null) {
      return result('reuse-frozen', frozen, false, false, 'ready', 'no-candidate')
    }
    return result('keep-previous', frozen, false, false, badReport, 'no-candidate')
  }

  // 4. Reject the first qualification failure without writing anything.
  const failure = candidateFailure(candidate, expected)
  if (failure !== null) return result('reject', frozen, false, false, badReport, failure)

  // 5. Qualified candidates may be cached, but latest must never move backwards.
  const writeVersion = !candidate.cached
  const updateLatest = latest === null || isNewer(candidate, latest)
  if (mode === 'prefetch') {
    return result('cache-only', frozen, writeVersion, updateLatest, 'preview-only', 'prefetched')
  }
  if (frozen !== null && frozen.packetSha256 === candidate.packetSha256) {
    return result('reuse-frozen', frozen, writeVersion, updateLatest, 'ready', 'already-frozen')
  }
  return result('freeze-new', candidateReference(candidate), writeVersion, updateLatest, 'ready', 'frozen')
}
