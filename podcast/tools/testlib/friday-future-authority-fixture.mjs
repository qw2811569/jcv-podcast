// Entirely synthetic market/research inputs. No model, human acceptance or
// publication is simulated here; production validators and Chrome run unchanged.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { researchFridayFixture } from './research-card-integration-fixture.mjs'
import { prepareSyntheticCardSources } from './research-card-model-fixture.mjs'

const SOURCE = path.resolve(import.meta.dirname, '../..')
const EPISODE = 'ep60'
const DAY = '2026-10-23'
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const addDays = (iso, days) => {
  const date = new Date(`${iso}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
const label = iso => `${iso}(${new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))})`
function filesBelow(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name)
    return entry.isDirectory() ? filesBelow(file) : entry.isFile() ? [file] : []
  })
}
// Only the disposable synthetic corpus is redated. Never call this on policy,
// amendment authority, profile sources, or the official annual calendar bytes.
function redated(value) {
  if (typeof value === 'string') return value.replace(/2026-\d{2}-\d{2}/gu, day => addDays(day, 21))
  if (Array.isArray(value)) return value.map(redated)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, v]) => [redated(key), redated(v)]))
  return value
}

export async function prepareFutureFridayCardFixture(t, { q1 = 'missed', priorFriday = false } = {}) {
  assert.ok(['missed', 'issued'].includes(q1), 'q1 must be missed or issued')
  // The inherited process-terminal fixture has no fake issuance/reviewer.
  // MISSED is authoritative only after the real Friday cutoff.
  const now = new Date(q1 === 'issued' ? `${DAY}T18:31:00+08:00` : `${addDays(DAY, 1)}T00:31:00+08:00`)
  // Future-only fixture clock; no authority validator is replaced. node:test
  // restores Date automatically when this disposable test context finishes.
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() })
  const f = researchFridayFixture(t), { root } = f
  const write = (relative, value) => {
    const file = path.join(root, relative)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : `${JSON.stringify(value, null, 2)}\n`)
  }
  const read = rel => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'))
  const ref = rel => ({ path: rel, sha256: sha(fs.readFileSync(path.join(root, rel))) })
  const input = redated(prepareSyntheticCardSources(root))
  const calendarSource = path.join(SOURCE, 'tools/fixtures/research-mainline/twse-holiday-schedule-2026.json')
  const calendarBytes = fs.readFileSync(calendarSource)
  const oldCalendar = path.join(root, 'ep60/research-mainline-trading-calendar-2026-10-02.json')
  const calendarRel = `ep60/research-mainline-trading-calendar-${DAY}.json`
  // Redate only fixture-owned synthetic artifacts, preserving canonical files.
  for (const file of filesBelow(root)) {
    const rel = path.relative(root, file)
    if (rel.startsWith('tools/') || rel.startsWith('data/strategy-evaluation/research-mainline-shadow-policy-')
      || /research-mainline-shadow-v\d+-amendment-authority/u.test(rel) || file === oldCalendar) continue
    const raw = fs.readFileSync(file, 'utf8')
    let value
    try { value = redated(JSON.parse(raw)) } catch { value = redated(raw) }
    const target = redated(rel)
    write(target, value)
    if (target !== rel) fs.unlinkSync(file)
  }
  fs.unlinkSync(oldCalendar)
  write(calendarRel, calendarBytes)
  assert.deepEqual(fs.readFileSync(path.join(root, calendarRel)), calendarBytes)

  // Copy the same working source epoch physically. Fonts must never be aliases.
  fs.cpSync(path.join(SOURCE, 'tools'), path.join(root, 'tools'), { recursive: true })
  for (const rel of ['data/stock-names.json', 'data/sector-taxonomy.json']) fs.copyFileSync(path.join(SOURCE, rel), path.join(root, rel))
  fs.cpSync(path.join(SOURCE, 'vendor/fonts'), path.join(root, 'vendor/fonts'), { recursive: true, dereference: true })
  fs.symlinkSync(path.resolve(SOURCE, '../node_modules'), path.join(root, 'node_modules'), 'dir')
  const moduleAt = name => import(pathToFileURL(path.join(root, 'tools', name)).href)
  const strategy = await moduleAt('lib/research-mainline-strategy.mjs')
  const { canonicalSha256 } = await moduleAt('preflight-new-call.mjs')
  const { dateLabel, writeSelectionValidationReport } = await moduleAt('selection-validation.mjs')
  const { loadResearchMainlinePolicyLineage, expectedResearchMainlinePolicyEntry } = await moduleAt('lib/research-mainline-lineage.mjs')
  const calendar = strategy.parseResearchMainlineTradingCalendar(calendarBytes)
  const sessionsBetween = (start, end) => {
    const result = []
    for (let day = start; day <= end; day = addDays(day, 1)) if (strategy.isResearchMainlineTradingDay(calendar, day)) result.push(day)
    return result
  }
  const previousSession = iso => {
    let day = addDays(iso, -1)
    while (!strategy.isResearchMainlineTradingDay(calendar, day)) day = addDays(day, -1)
    return day
  }
  // Reconstruct synthetic scans using the unmodified official calendar rather
  // than shifting either the holiday list or old session arrays.
  for (const directory of fs.readdirSync(root).filter(name => /^ep\d+$/u.test(name))) {
    const rel = `${directory}/biaotai-scan.json`
    if (!fs.existsSync(path.join(root, rel))) continue
    const scan = read(rel), end = scan.metadata.week_end.slice(0, 10), start = addDays(end, -4)
    const confirmedClosure = (await moduleAt('lib/market-closure.mjs')).confirmedDualMarketClosure(end)
    const marketAsOf = confirmedClosure?.last_complete_session ?? end
    const sessions = sessionsBetween(start, end).filter(date => date <= marketAsOf), baseline = previousSession(start)
    scan.metadata = { ...scan.metadata, week_start: dateLabel(start), week_end: dateLabel(end), price_start: dateLabel(baseline),
      market_as_of_date: marketAsOf, trading_days: sessions.map(dateLabel) }
    const payload = { contract_version: 'dual-market-session-calendar-v1', selection_slot_date: end, market_as_of_date: marketAsOf,
      observations: Array.from({ length: 5 }, (_, i) => { const date = addDays(start, i); return { date,
        status: date > marketAsOf || !strategy.isResearchMainlineTradingDay(calendar, date) ? 'CLOSED' : 'COMPLETE',
        twse_source_sha256: 'a'.repeat(64), tpex_source_sha256: 'b'.repeat(64) } }) }
    scan.market_calendar = { ...payload, snapshot_sha256: canonicalSha256(payload) }
    if (scan.selection_preflight) scan.selection_preflight.source_hashes.market_calendar = scan.market_calendar.snapshot_sha256
    write(rel, scan)
    write(`${directory}/reveal-scan-contract.json`, { meta: { resolved_end: sessions.at(-1), observation_window: { start: sessions[0], end: sessions.at(-1) }, price_window: { start: baseline, end: sessions.at(-1) } } })
  }
  const selectionPolicy = read((await moduleAt('selection-validation.mjs')).POLICY_PATH)
  for (let n = 40; n < 60; n += 2) {
    const rel = `ep${n}/published-calls.json`, calls = read(rel), outcome = read(`ep${n + 2}/biaotai-scan.json`)
    const historical = selectionPolicy.historical_source_episodes.includes(n)
    const reveal = read(`ep${n + 2}/reveal-scan-contract.json`).meta.observation_window
    calls.window = historical ? { start: outcome.metadata.week_start.slice(0, 10), end: outcome.metadata.week_end.slice(0, 10) } : reveal
    write(rel, calls)
  }
  const scan = read('ep60/biaotai-scan.json'), index = read('data/strategy-evaluation/research-mainline-shadow-index.json')
  const effective = expectedResearchMainlinePolicyEntry(loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: index.active_policy_ref }), { episode: EPISODE, selection_date: DAY })
  const execution = strategy.resolveResearchMainlineExecutionWindow({ selectionDate: DAY,
    entryTiming: effective.policy.cadence.execution_timing, exitRule: effective.policy.calendar_contract.exit_rule, calendar })
  if (q1 === 'issued') {
    // Use the same synthetic ledger seam as research-card-resume-fixture, but
    // assemble/commit through the standard producer, never hand-write issuance
    // or pretend the synthetic memos are live provider signatures. This is an
    // authority/card fixture, not a replay of model review or ledger bootstrap.
    const { jobPaths, loadDecisionInputs, buildIssuance, commitIssuance } = await moduleAt('lib/research-mainline-job.mjs')
    const { checkResearchMainlineStrategyState } = await moduleAt('check-research-mainline-strategy.mjs')
    const paths = jobPaths(EPISODE, DAY)
    const reason = 'SYNTHETIC策略比較：深挖甲尚無可驗下週獲利催化，同業乙預期已反映；兩者均不符合本窗口10%報酬條件，主動CASH。非MISSED、非真模型或本人決策。'
    for (const [rel, opinion] of [
      [paths.codex_memo, 'mock反證A：甲的催化尚未轉成可驗盈利，拒絕進場；下週核對公開數字。'],
      [paths.claude_memo, 'mock比較B：乙已有預期反映，與甲比較均不足10%窗口條件，選擇現金。'],
      [paths.mutual, 'mock決策比較：採上述兩項否決條件，主動CASH；本原件不包含任何實際模型簽名。'],
      [`ep60/research-mainline-thesis-${DAY}.md`, reason],
    ]) {
      write(rel, `# SYNTHETIC research input\n\n${opinion}\n測試定義的mock意見；沒有實際provider互審、nonce或內容接受。\n`)
    }
    write(paths.universe, {
      contract_version: 'research-mainline-candidate-universe-v1', strategy_id: 'research-mainline-shadow-v1', episode: EPISODE,
      selection_date: DAY, evidence_as_of: DAY, discovery_window: { start_date: addDays(DAY, 3), end_date: addDays(DAY, 7) },
      coverage: { channels: ['MOPS_WINDOW', 'SUPPLY_CHAIN_PEERS'], markets: ['TWSE', 'TPEx'], full_market_exhaustiveness_claimed: false,
        statement: 'SYNTHETIC test-defined MOPS and supply-chain comparison, no external data or actual research acceptance.' },
      candidates: [
        { stock_id: '3189', name: '合成甲', market: 'TPEx', origins: ['MOPS_WINDOW'], event_dates: [label(addDays(DAY, 5))],
          supply_chain_role: 'SYNTHETIC供應鏈', disposition: 'DEEP_DIVE', reason },
        { stock_id: '3037', name: '合成乙', market: 'TWSE', origins: ['SUPPLY_CHAIN_PEER'], event_dates: [],
          supply_chain_role: 'SYNTHETIC同業', disposition: 'PEER_COMPARISON', reason },
      ], deep_dive_stock_ids: ['3189'],
    })
    write(paths.proposal, { contract_version: 'research-mainline-decision-proposal-v0', strategy_id: 'research-mainline-shadow-v1',
      episode: EPISODE, selection_date: DAY, evidence_as_of: DAY,
      calls: [{ kind: 'CASH', reason, reentry_checkpoint: `${label(addDays(DAY, 5))} SYNTHETIC催化再驗證` }],
      source_refs: [{ role: 'MAINLINE', ...ref(`ep60/research-mainline-thesis-${DAY}.md`) }, { role: 'UNIVERSE', ...ref(paths.universe) }] })
    const entry = index.entries[0]
    index.entries = []
    write('data/strategy-evaluation/research-mainline-shadow-index.json', index)
    fs.unlinkSync(path.join(root, 'ep60/research-mainline-shadow-settlement.json'))
    const ctx = { root, paths, effective, calendar, window: execution, row: { air_date: DAY }, sequence: entry.sequence,
      v2: true, v3: true, indexRaw: fs.readFileSync(path.join(root, 'data/strategy-evaluation/research-mainline-shadow-index.json')) }
    const inputs = loadDecisionInputs(ctx)
    assert.equal(inputs.ok, true, JSON.stringify(inputs))
    const issuance = buildIssuance(ctx, inputs, { issuedAt: `${DAY}T18:31:00+08:00` })
    strategy.validateResearchMainlineIssuance(issuance, { policy: effective.policy, calendar })
    strategy.validateResearchMainlineCandidateUniverse(inputs.universe, { issuance })
    const issuanceRaw = Buffer.from(`${JSON.stringify(issuance, null, 2)}\n`)
    index.entries = [{ ...entry, issuance_ref: { path: paths.issuance, sha256: sha(issuanceRaw) }, settlement_ref: null }]
    strategy.validateResearchMainlineIndex(index)
    fs.mkdirSync(path.join(root, paths.dir), { recursive: true })
    const committed = commitIssuance({ ctx, issuanceRaw, updatedIndexRaw: Buffer.from(`${JSON.stringify(index, null, 2)}\n`),
      checker: checkResearchMainlineStrategyState, clock: () => now })
    assert.equal(committed.status, 'ISSUED', JSON.stringify(committed))
    const { inspectResearchMainlinePreflight } = await moduleAt('lib/research-mainline-preflight.mjs')
    assert.equal(inspectResearchMainlinePreflight({ podcastDir: root, now }).status, 'ISSUED_VERIFIED')
  }
  const sessions = sessionsBetween(execution.entry_date, execution.exit_date)
  const selectionSessions = scan.metadata.trading_days.map(day => day.slice(0, 10))
  write('ep60/market-pack.json', { schema_version: 'market-pack/v1', episode: 60, as_of: scan.metadata.market_as_of_date, session_dates: selectionSessions,
    rows: ['twse', 'tpex'].map(market => ({ date: scan.metadata.market_as_of_date, market, breadth: { scope: 'ordinary_share', advancing: 400, universe_count: 800 } })) })
  // 2026-10-23 is a confirmed dual-market closure that is intentionally
  // absent from the immutable annual calendar fixture. Rebuild the intake from
  // the real producer/checker contract instead of merely redating ordinary-day rows.
  const closure = (await moduleAt('lib/market-closure.mjs')).confirmedDualMarketClosure(DAY)
  assert.equal(closure.last_complete_session, '2026-10-22')
  const closureLabel = label(closure.last_complete_session)
  const preclose = read('ep60/editorial-intake.preclose.json')
  preclose.data_cutoff.market_as_of = closureLabel
  preclose.data_cutoff.completed_sessions = preclose.data_cutoff.completed_sessions.filter(day => day.slice(0, 10) <= closure.last_complete_session)
  write('ep60/editorial-intake.preclose.json', preclose)
  const postclose = read('ep60/editorial-intake.postclose-delta.json')
  const marketReceipt = postclose.current_source_receipts.find(receipt => receipt.role === 'closing_market_delta')
  const currentMarketPack = read(marketReceipt.path)
  currentMarketPack.as_of = closure.last_complete_session
  currentMarketPack.session_dates = preclose.data_cutoff.completed_sessions.map(day => day.slice(0, 10))
  currentMarketPack.rows = ['twse', 'tpex'].map(market => ({ date: closure.last_complete_session, market,
    breadth: { scope: 'ordinary_share', advancing: 400, universe_count: 800 } }))
  write(marketReceipt.path, currentMarketPack)
  postclose.market_delta = { before_as_of: closureLabel, after_as_of: closureLabel, new_sessions: [], rows: [] }
  const requiredClosureRecheck = (await moduleAt('lib/market-closure.mjs')).requiredClosureRecheck(DAY)
  postclose.required_rechecks = [requiredClosureRecheck, ...postclose.required_rechecks.filter(item => !item.includes(DAY) && !item.includes('上市與上櫃'))]
  write('ep60/editorial-intake.postclose-delta.json', postclose)
  write('ep60/market-pack.json', { ...read('ep60/market-pack.json'), as_of: closure.last_complete_session,
    session_dates: selectionSessions.filter(day => day <= closure.last_complete_session),
    rows: read('ep60/market-pack.json').rows })
  write('ep60/selection-preflight.json', scan.selection_preflight)
  const finalization = read('ep60/selection-finalization.json')
  Object.assign(finalization, { scan_sha256: ref('ep60/biaotai-scan.json').sha256, receipt_sha256: ref('ep60/selection-preflight.json').sha256,
    first_pass_sha256: ref('ep60/selection-first-pass.json').sha256 })
  write('ep60/selection-finalization.json', finalization)
  if (q1 === 'missed') index.entries[0].settlement_ref = ref('ep60/research-mainline-shadow-settlement.json')
  write('data/strategy-evaluation/research-mainline-shadow-index.json', index)
  const lock = read('ep60/definition-lock.json')
  lock.evaluation_window = { start: selectionSessions[0], end: DAY }
  lock.price_window = { start_expected: scan.metadata.price_start.slice(0, 10), end: DAY }
  lock.scoring_population.source_contract_snapshot = ref('ep58/forecast-contracts.json')
  lock.scoring_population.source_published_snapshot = ref('ep58/published-calls.json')
  write('ep60/definition-lock.json', lock)
  const shared = read('ep60/cowork/shared-research.json')
  shared.source_sha = sha(JSON.stringify({ as_of: shared.as_of, sources: shared.sources, records: shared.records, gaps: shared.gaps }))
  write('ep60/cowork/shared-research.json', shared)
  // Re-pin explicit file refs after reconstructing synthetic source content.
  const repin = value => {
    if (Array.isArray(value)) return value.map(repin)
    if (!value || typeof value !== 'object') return value
    const result = Object.fromEntries(Object.entries(value).map(([key, v]) => [key, repin(v)]))
    if (typeof result.path === 'string' && typeof result.sha256 === 'string' && fs.existsSync(path.join(root, result.path))) {
      const raw = fs.readFileSync(path.join(root, result.path)); result.sha256 = sha(raw)
      if (Object.hasOwn(result, 'bytes')) result.bytes = raw.length
    }
    return result
  }
  for (const rel of ['ep60/editorial-intake.preclose.json', 'ep60/editorial-intake.postclose-delta.json']) write(rel, repin(read(rel)))
  const { CANONICAL_METHOD_DOCS, audienceBriefFromValues } = await moduleAt('testlib/audience-brief-fixture.mjs')
  for (const [rel, value] of Object.entries(CANONICAL_METHOD_DOCS)) write(rel, value)
  writeSelectionValidationReport({ podcastDir: root, episodeArg: EPISODE, now })
  const { buildCoworkBrief, writeCoworkBrief } = await moduleAt('build-cowork-brief.mjs')
  const { checkCoworkBrief } = await moduleAt('check-cowork-brief.mjs')
  if (priorFriday) {
    // Seed input authority before the brief/freeze/seal. These synthetic source
    // editorials are not formal cards or fabricated card acceptance receipts.
    const registry = read('episode-registry.json')
    registry.episodes.ep58 = { episode: 58, air_date: addDays(DAY, -7), weekday: 'fri', slot_type: 'fri',
      status: 'published', previous_published_episode: 'ep57', exception: null }
    write('episode-registry.json', registry)
    // The inherited carousel-only fixture omits the manifest version. Use the
    // real three-role contract before sealing; producers later merge own fields.
    const { buildManifest, loadEpisodeContract } = await moduleAt('lib/episode-contract.mjs')
    write('ep60/deliverables.json',buildManifest(loadEpisodeContract({podcastDir:root,episodeArg:EPISODE})))
    write('data/weekly-taiwan-watch-authorities.json', fs.readFileSync(path.join(SOURCE, 'data/weekly-taiwan-watch-authorities.json')))
    const { fixtureForEpisode, eventReviewFixture } = await moduleAt('lib/weekly-taiwan-watch.fixture.mjs')
    const { generateWeeklyTaiwanWatchCalendar, serializeJson, buildWeeklyTaiwanWatch } = await moduleAt('lib/weekly-taiwan-watch.mjs')
    for (const [scope, input, offset] of [
      ['每週台股大小事', fixtureForEpisode('EP58'), 63],
      ['上週大小事開獎', eventReviewFixture('EP58'), 56],
    ]) {
      const shift = value => JSON.parse(JSON.stringify(value).replace(/2026-08-\d{2}/gu, day => addDays(day, offset)))
      input.feed = shift(input.feed)
      input.feedRaw = serializeJson(input.feed)
      input.calendar = generateWeeklyTaiwanWatchCalendar(input.feed, input.feedRaw)
      input.calendarRaw = serializeJson(input.calendar)
      input.editorial = shift(input.editorial)
      input.editorial.calendar_sha256 = sha(input.calendarRaw)
      input.editorial.window = { ...input.calendar.window }
      input.editorial.review = { status: 'pending', reviewers: [], approved_at: null }
      if (scope === '上週大小事開獎') input.editorial.slots = input.editorial.slots.map((slot, i) => ({ ...slot, headline: `SYNTHETIC 前週事件 ${i + 1}` }))
      input.editorial.authored_from = 'SYNTHETIC prior Friday source; no actual publication or human acceptance'
      input.editorialRaw = serializeJson(input.editorial)
      buildWeeklyTaiwanWatch(input, { requireApproval: false })
      for (const name of ['feed', 'calendar', 'editorial']) write(`ep58/${scope}/${name === 'feed' ? 'calendar-feed' : name}.json`, input[`${name}Raw`])
    }
  }
  const brief = buildCoworkBrief({ podcastDir: root, episodeArg: EPISODE, phase: 'research', dailyAnalysis: redated(f.daily) })
  writeCoworkBrief({ podcastDir: root, episodeArg: EPISODE, phase: 'research', brief })
  const briefCheck = checkCoworkBrief({ podcastDir: root, episodeArg: EPISODE, phase: 'research' })
  assert.equal(briefCheck.ok, true, JSON.stringify(briefCheck))
  const { freezeBoundMethods } = await moduleAt('lib/bound-method-snapshots.mjs')
  const bound = ref('ep60/cowork/brief.research.json').sha256
  freezeBoundMethods({ podcastDir: root, episode: EPISODE, briefSha256: bound })
  write('ep60/cowork/source-freeze.json', { schema_version: 'podcast-source-freeze/v1', episode: EPISODE, brief_research_sha256: bound })
  write('ep60/cowork/staged/research-pack.md', brief.output_contract.required_sections.map(h => `## ${h}\n\n全 synthetic 行情／研究 fixture；證據、反證、驗證點。`).join('\n\n'))
  for (const name of ['event-review-verdicts.json', 'event-forward-register.json']) write(`ep60/cowork/staged/${name}`, fs.readFileSync(path.join(root, EPISODE, name)))
  const { checkCoworkStaged } = await moduleAt('check-cowork-staged.mjs')
  const stagedCheck = checkCoworkStaged({ podcastDir: root, episodeArg: EPISODE, phase: 'research' })
  assert.equal(stagedCheck.ok, true, JSON.stringify(stagedCheck))
  const { acquireGuard, releaseGuard } = await moduleAt('cowork-session-guard.mjs')
  const { currentCanonicalRefs, readCanonicalAudienceVersion } = await moduleAt('lib/audience-tone-contract.mjs')
  const { promoteAudienceBrief } = await moduleAt('promote-audience-brief.mjs')
  const guard = acquireGuard({ podcastDirArg: root, episodeArg: EPISODE, actor: 'claude-code' })
  try {
    write('ep60/cowork/author-transaction.json', { schema_version: 'podcast-author/v1', episode: EPISODE, window: '18:30', attempt: 1 })
    const audience = audienceBriefFromValues({ episode_label: 'EP60', audience_version: readCanonicalAudienceVersion(root, 60), canonical_refs: currentCanonicalRefs(root, 60),
      carousel_scopes: ['下週族群風向', '每週台股大小事', '上週大小事開獎'] }, { episode: EPISODE, checkpoint: `${label(execution.exit_date)} 台股收盤觀察外資買賣超` })
    audience.next_public_checkpoint = `${label(execution.exit_date)} 台股收盤觀察外資買賣超`
    audience.carousel_scopes = audience.carousel_scopes.map(scope => scope.scope === '下週族群風向' ? scope : { ...scope, audience_binding: 'override', named_subject: '已發生事件與個股結果',
      current_conflict: '新聞已發生，股價與獲利未同步', stock_or_financial_payoff: '連回營收與獲利', next_public_checkpoint: `${label(execution.exit_date)} 台股收盤對帳` })
    write('ep60/cowork/staged/audience-brief.json', audience)
    const promoted = promoteAudienceBrief({ podcastDir: root, episodeArg: EPISODE, guardToken: guard.token,
      producers: [{ phase: 'research', attempt: 1, sha256: ref('ep60/cowork/staged/audience-brief.json').sha256 }], trigger: 'synthetic-fixture-research-complete', now: () => now })
    assert.equal(promoted.status, 'PROMOTED', JSON.stringify(promoted))
    write('data/author-jobs/ep60/synthetic-research.log', 'Synthetic fixture input; no live model or human review.\n')
    write('data/author-jobs/ep60/latest.json', { schema_version: 'podcast-author/v1', episode: EPISODE, phase: 'research', status: 'AUTHOR_RUNNING', window: '18:30',
      child: { phase: 'research', group_gone: true, finished_at: now.toISOString() },
      steps: [{ label: 'author-research', code: 0, group_gone: true, log: 'data/author-jobs/ep60/synthetic-research.log' }] })
    const { sealResearchCardCompletion, verifyResearchCardCompletion } = await moduleAt('lib/research-card-completion.mjs')
    await sealResearchCardCompletion({ podcastDir: root, episode: EPISODE, guardToken: guard.token })
    verifyResearchCardCompletion(root, EPISODE)
  } finally { releaseGuard({ podcastDirArg: root, episodeArg: EPISODE, token: guard.token }) }

  const authority = input.card.hybrid_selection_authority
  authority.q1.policy_ref = effective.ref
  if (q1 === 'issued') {
    authority.q1.issuance_ref = index.entries[0].issuance_ref
    delete authority.q1.process_settlement_ref
    const issued = { state: 'CASH', release_blocker: null, issuance_ref: index.entries[0].issuance_ref }
    input.card.q1_research_issuance = issued
    input.projection.draft_roster.q1_research_issuance = issued
  } else authority.q1.process_settlement_ref = index.entries[0].settlement_ref
  authority.q2_q4.finalization_ref = ref('ep60/selection-finalization.json')
  input.card.generated_from = { ...Object.fromEntries(['market-pack.json', 'biaotai-scan.json', 'selection-finalization.json',
    q1 === 'issued' ? 'research-mainline-shadow-issuance.json' : 'research-mainline-shadow-settlement.json',
    'definition-lock.json', 'verdicts.computed.json', path.basename(calendarRel)].map(name => [name, ref(`ep60/${name}`).sha256])), [path.basename(effective.ref.path)]: effective.ref.sha256 }
  Object.assign(input.card.dates, { drafted_at: now.toISOString(), actual_start: selectionSessions[0], price_start: lock.price_window.start_expected,
    prediction_start: execution.entry_date, prediction_end: execution.exit_date, prediction_sessions: sessions,
    prediction_calendar_note: execution.skipped_closed_dates.map(day => `${label(day)} 休市`).join('；') })
  const window = { start: execution.entry_date, end: execution.exit_date }
  Object.assign(input.projection, { drafted_at: now.toISOString() })
  Object.assign(input.projection.draft_roster, { drafted_at: now.toISOString(), roster_source: ref('ep60/biaotai-scan.json'), hybrid_selection_authority: authority })
  Object.assign(input.projection.draft_contracts, { drafted_at: now.toISOString(), window, selection_policy: { hybrid_selection_authority: authority } })
  for (const call of input.projection.draft_roster.calls) call.window = window
  // Redating must never alter copied contract profile snapshots.
  const originalProfiles = JSON.parse(fs.readFileSync(path.join(SOURCE, 'ep58/forecast-contracts.json'))).profile_snapshots
  for (const id of Object.keys(input.projection.draft_contracts.profile_snapshots)) input.projection.draft_contracts.profile_snapshots[id] = originalProfiles[id]
  const rows = JSON.parse(calendarBytes)
  const isoOfRow = row => `${Number(String(row.Date).slice(0, 3)) + 1911}-${String(row.Date).slice(3, 5)}-${String(row.Date).slice(5, 7)}`
  input.options.revealWindows = { evaluation: lock.evaluation_window, price: { start: lock.price_window.start_expected, end: DAY } }
  input.options.closedDayNames = Object.fromEntries(execution.skipped_closed_dates.map(day => [day, rows.find(row => isoOfRow(row) === day).Name.trim()]))
  const sourceEpoch = Object.fromEntries([...filesBelow(path.join(root, 'tools')), ...filesBelow(path.join(root, 'vendor/fonts')), path.join(root, 'data/stock-names.json'), path.join(root, 'data/sector-taxonomy.json')]
    .map(file => [path.relative(root, file), sha(fs.readFileSync(file))]))
  write('synthetic-fixture-authority.json', { schema_version: 'synthetic-future-friday-fixture/v1', synthetic_market_and_research: true,
    selection_day: label(DAY), sessions: sessions.map(label), closed_days: execution.skipped_closed_dates.map(label), calendar: ref(calendarRel), source_epoch: sourceEpoch })

  const prepareDraft = async ({env} = {}) => {
    const cardDir = 'ep60/下週族群風向'
    for (const [name, value] of Object.entries({ 'card-data.json': input.card, 'draft-roster-projection.json': input.projection, 'render-options.json': input.options })) write(`${cardDir}/${name}`, value)
    const { renderFridayCarouselDraft } = await moduleAt('render-friday-carousel-draft.mjs')
    // The real wrapper inherits this exact capability from the root runner.
    const priorLease = process.env.JCV_CARD_WRITER_LEASE
    if (env?.JCV_CARD_WRITER_LEASE !== undefined) process.env.JCV_CARD_WRITER_LEASE = env.JCV_CARD_WRITER_LEASE
    let render
    try { render = await renderFridayCarouselDraft({ root, episodeArg: EPISODE, reviewDir: path.join(root, '.tmp/future-friday-review') }) }
    finally { if (priorLease === undefined) delete process.env.JCV_CARD_WRITER_LEASE; else process.env.JCV_CARD_WRITER_LEASE = priorLease }
    assert.equal(render.receipt.status, 'DRAFT_VISUAL_QA_PASS', JSON.stringify(render))
    const { validateDraftProjection, expectedFridayReleasePlan, prepareFridayRelease } = await moduleAt('prepare-friday-release.mjs')
    const { loadEpisodeContract } = await moduleAt('lib/episode-contract.mjs')
    const html = fs.readFileSync(path.join(root, EPISODE, input.fixed.source_html), 'utf8')
    const paths = { contract: loadEpisodeContract({ podcastDir: root, episodeArg: EPISODE }), epDir: path.join(root, EPISODE),
      scan: path.join(root, EPISODE, 'biaotai-scan.json'), finalization: path.join(root, EPISODE, 'selection-finalization.json') }
    const validate = (projection = input.projection, card = input.card) => validateDraftProjection({ root, episodeArg: EPISODE, paths, projection, card, html })
    const validation = validate()
    const plan = expectedFridayReleasePlan({ root, episodeArg: EPISODE, projection: input.projection, draftHtml: html, draftCard: input.card, issuedAt: now.toISOString() })
    const check = prepareFridayRelease({ podcastDir: root, episodeArg: EPISODE, mode: 'check', now })
    assert.equal(check.status, 'READY', JSON.stringify(check))
    return { render, validation, plan, check, validate, html }
  }
  return { root, episode: EPISODE, now, write, prepareDraft, input, execution, briefCheck, stagedCheck, sourceEpoch, calendarRel }
}
