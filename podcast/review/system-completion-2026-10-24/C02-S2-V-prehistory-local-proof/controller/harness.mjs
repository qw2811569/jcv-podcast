import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const args = process.argv.slice(2);
assert.equal(args.length, 6);
assert.equal(args[0], '--repo'); assert.equal(args[2], '--out'); assert.equal(args[4], '--input-seal');
const repo = fs.realpathSync(args[1]);
const out = fs.realpathSync(args[3]);
const sealRaw = fs.readFileSync(args[5]);
const seal = JSON.parse(sealRaw);
assert.equal(out, path.resolve(repo, 'podcast/review/system-completion-2026-10-24/C02-S2-V-prehistory-local-proof'));
const hash = raw => createHash('sha256').update(raw).digest('hex');
const bytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const save = (relative, value) => {
  const target = path.resolve(out, relative);
  assert.ok(target.startsWith(`${out}${path.sep}`));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes(value), { flag: 'wx' });
};
const fixture = path.join(out, 'fixture');
const indexRel = 'data/strategy-evaluation/research-mainline-shadow-index.json';
const read = rel => fs.readFileSync(path.join(fixture, rel));
const readJson = rel => JSON.parse(read(rel));
const write = (rel, value) => {
  const target = path.resolve(fixture, rel); assert.ok(target.startsWith(`${fixture}${path.sep}`));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, Buffer.isBuffer(value) ? value : bytes(value), { flag: 'wx' });
};
const replaceIndex = value => fs.writeFileSync(path.join(fixture, indexRel), bytes(value));
const triple = ref => {
  const raw = read(ref.path), stat = fs.statSync(path.join(fixture, ref.path));
  assert.equal(hash(raw), ref.sha256);
  return { path: ref.path, bytes: raw.length, sha256: hash(raw), inode: stat.ino, device: stat.dev };
};
const realAfter = async instant => {
  const started = performance.now();
  while (Date.now() <= Date.parse(instant)) {
    assert.ok(performance.now() - started < 2000, 'real clock failed to advance; no synthetic increment');
    await new Promise(resolve => setTimeout(resolve, 1));
  }
  return new Date();
};
const run = async () => {
  for (const pin of seal.input_pins) {
    const raw = fs.readFileSync(path.join(repo, pin.path)); assert.equal(hash(raw), pin.sha256, `sealed input drift: ${pin.path}`);
  }
  assert.equal(process.version, 'v24.13.1');
  const mod = rel => import(pathToFileURL(path.join(repo, 'podcast/tools', rel)).href);
  const { recordMissedIssuance } = await mod('record-research-mainline-missed.mjs');
  const { validateResearchMainlineIndex, validateResearchMainlineSettlement, validateResearchMainlineReview,
    validateResearchMainlineSignoff, enforceResearchMainlineFourWeekReview } = await mod('lib/research-mainline-strategy.mjs');
  const { loadResearchMainlinePolicyLineage } = await mod('lib/research-mainline-lineage.mjs');
  const { checkResearchMainlineStrategyState } = await mod('check-research-mainline-strategy.mjs');
  fs.mkdirSync(fixture);
  for (const pin of seal.fixture_copy_inputs) write(pin.fixture_path, fs.readFileSync(path.join(repo, pin.source_path)));
  const pRef = version => {
    const rel = `data/strategy-evaluation/research-mainline-shadow-policy-v${version}.json`;
    return { path: rel, version: `research-mainline-shadow-v${version}`, sha256: hash(read(rel)) };
  };
  write(indexRel, { contract_version: 'research-mainline-shadow-index-v1', strategy_id: 'research-mainline-shadow-v1',
    active_policy_ref: pRef(3), entries: [], reviews: [] });
  const rows = [ ['ep52','2026-09-04'], ['ep54','2026-09-11'], ['ep56','2026-09-18'], ['ep58','2026-09-25'],
    ['ep60','2026-10-02'], ['ep62','2026-10-09'], ['ep64','2026-10-16'], ['ep66','2026-10-23'] ];
  write('episode-registry.json', { active_episode: 'ep66', episodes: Object.fromEntries(rows.map(([ep, day]) => [ep, { slot_type: 'fri', air_date: day }])) });
  const annual = fs.readFileSync(path.join(repo, seal.annual_path));
  for (const [ep, day] of rows.slice(3)) write(`${ep}/research-mainline-trading-calendar-${day}.json`, annual);
  for (const [ep] of rows) fs.mkdirSync(path.join(fixture, ep), { recursive: true });
  const lineage = loadResearchMainlinePolicyLineage({ podcastDir: fixture, activeRef: pRef(3) });
  assert.deepEqual(lineage.map(x => x.ref.version), ['research-mainline-shadow-v3','research-mainline-shadow-v2','research-mainline-shadow-v1']);
  save('receipts/setup.json', { classification: 'LOCAL_SYNTHETIC', fixture_root: fixture,
    clock: 'real Date.now; no global mock', registry: triple({ path: 'episode-registry.json', sha256: hash(read('episode-registry.json')) }),
    lineage: lineage.map(({ ref, authority }) => ({ ref, authority_recorded_at: authority?.recorded_at ?? null })),
    original_authorities_not_synthetic: true, fixture_role_signatures_not_native: true });
  const producerReceipts = [], reviews = [];
  const buildReview = async (start, end) => {
    const index = readJson(indexRel);
    const entries = index.entries.filter(x => x.sequence >= start && x.sequence <= end);
    assert.equal(entries.length, 4);
    const settlements = new Map(entries.map(e => [e.settlement_ref.path, readJson(e.settlement_ref.path)]));
    const latest = [...settlements.values()].map(s => s.settled_at).sort().at(-1);
    const clock = await realAfter(latest), day = clock.toISOString().slice(0,10);
    const tag = `${String(start).padStart(4,'0')}-${String(end).padStart(4,'0')}-${day}`;
    const evidence = {};
    for (const role of ['codex','claude','mutual']) {
      const rel = `data/strategy-evaluation/reviews/research-mainline-${role}-${tag}.md`;
      write(rel, Buffer.from(`# LOCAL_SYNTHETIC ${role} fixture role\nRange ${start}-${end}; four MISSED_ISSUANCE records, zero stock calls.\nThis is synthetic controller test output; no live model review or owner financial ruling.\n`));
      evidence[role === 'mutual' ? 'mutual_review' : `${role}_memo`] = { path: rel, sha256: hash(read(rel)) };
    }
    const reviewer = role => ({ correctness: 10, regression_safety: 10, coverage: 10, decision: 'LGTM',
      statement: `LOCAL_SYNTHETIC ${role} fixture role only; not a live model signature or owner financial authority.` });
    const signoff = { contract_version: 'research-mainline-shadow-review-signoff-v1', strategy_id: 'research-mainline-shadow-v1',
      range: { start_sequence: start, end_sequence: end }, reviewers: { codex: reviewer('codex'), claude: reviewer('claude') } };
    const signoffRel = `data/strategy-evaluation/reviews/research-mainline-signoff-${tag}.json`;
    write(signoffRel, signoff); evidence.signoff = { path: signoffRel, sha256: hash(read(signoffRel)) };
    const statuses = [...settlements.values()].map(s => s.status); assert.ok(statuses.every(s => s === 'MISSED_ISSUANCE'));
    const review = { contract_version: 'research-mainline-shadow-review-v1', strategy_id: 'research-mainline-shadow-v1',
      reviewed_at: clock.toISOString(), range: { start_sequence: start, end_sequence: end, settled_weekly_count: entries.length },
      policy_ref: pRef(start === 1 ? 1 : 3), settlement_refs: entries.map(x => x.settlement_ref), review_evidence_refs: evidence,
      metrics: { cohorts_closed_positions: 0, cohorts_closed_cash: 0, cohorts_missed_issuance: statuses.length,
        cohorts_void_calendar: 0, cohorts_void_source: 0, stock_calls: 0, large_hits: 0, hits: 0, ties: 0, misses: 0,
        win_rate_pct: null, win_rate_basis: 'all_stock_calls_in_denominator_including_ties',
        summary: `LOCAL_SYNTHETIC range ${start}-${end}: four producer-written MISSED records; zero stock calls; no price rows.` },
      decision: { action: 'KEEP', rationale: 'LOCAL_SYNTHETIC fixture retains the original policy; no amendment or owner ruling.',
        next_policy_ref: null, effective_from: null, retroactive: false } };
    const context = { entries: index.entries, settlementsByPath: settlements, issuancesByPath: new Map(),
      policiesByPath: new Map(lineage.map(x => [x.ref.path, x.policy])), calendarsByIssuancePath: new Map() };
    validateResearchMainlineReview(review, context); validateResearchMainlineSignoff(signoff, { review });
    assert.ok(Date.parse(review.reviewed_at) > Date.parse(latest)); assert.ok(Date.parse(review.reviewed_at) <= Date.now());
    const rel = `data/strategy-evaluation/research-mainline-review-${tag}.json`; write(rel, review);
    const ref = { path: rel, sha256: hash(read(rel)) };
    index.reviews.push({ start_sequence: start, end_sequence: end, review_ref: ref });
    validateResearchMainlineIndex(index); replaceIndex(index);
    const checked = checkResearchMainlineStrategyState(fixture, rows[end - 1][0]);
    const receipt = { case: `LOCAL-SYNTHETIC-REVIEW-${start}-${end}`, review, signoff,
      constructor: 'controller fixture output; public validators plus actual file checker; no production review writer claimed',
      review_triple: triple(ref), evidence_triples: Object.values(evidence).map(triple), actual_checker: checked,
      index_triple: triple({ path: indexRel, sha256: hash(read(indexRel)) }), clock_observed_after: new Date().toISOString() };
    save(`receipts/review-${start}-${end}.json`, receipt); reviews.push(receipt);
  };
  for (const [i, [episode, selection]] of rows.entries()) {
    const before = triple({ path: indexRel, sha256: hash(read(indexRel)) });
    const now = new Date(); assert.ok(now.getTime() > Date.parse(`${selection}T23:59:59.999+08:00`));
    const result = recordMissedIssuance({ podcastDir: fixture, episode, reason: `LOCAL_SYNTHETIC seq${i+1}: no issuance before deadline; procedural MISSED, never CASH.`, now, write: true });
    const index = readJson(indexRel), entry = index.entries.at(-1), disk = readJson(result.settlement_ref.path);
    validateResearchMainlineIndex(index); validateResearchMainlineSettlement(disk);
    assert.equal(entry.sequence, i + 1); assert.equal(entry.episode, episode); assert.equal(entry.selection_date, selection);
    assert.deepEqual(entry.settlement_ref, result.settlement_ref); assert.deepEqual(disk, result.settlement);
    assert.equal(entry.issuance_ref, null); assert.equal(disk.price_evidence_ref, null); assert.equal(disk.window, null);
    assert.deepEqual(disk.results, []); assert.deepEqual(disk.source_refs, []); assert.equal(result.written, true);
    const checked = checkResearchMainlineStrategyState(fixture, episode);
    const receipt = { case: `LOCAL-SYNTHETIC-SEQ${String(i+1).padStart(2,'0')}`, clock_sampled: now.toISOString(),
      clock_observed_after: new Date().toISOString(), before_index: before, producer_return: result,
      disk_triple: triple(result.settlement_ref), index_ref: entry.settlement_ref,
      after_index: triple({ path: indexRel, sha256: hash(read(indexRel)) }), actual_checker: checked };
    save(`receipts/producer-${String(i+1).padStart(2,'0')}.json`, receipt); producerReceipts.push(receipt);
    if (i === 3 || i === 7) await buildReview(i === 3 ? 1 : 5, i + 1);
  }
  const index = readJson(indexRel);
  assert.deepEqual(index.entries.map(x => x.sequence), [1,2,3,4,5,6,7,8]);
  assert.deepEqual(index.reviews.map(x => [x.start_sequence,x.end_sequence]), [[1,4],[5,8]]);
  for (const [ep, day] of rows.slice(3)) assert.equal(hash(read(`${ep}/research-mainline-trading-calendar-${day}.json`)), hash(annual));
  for (const pin of seal.fixture_copy_inputs) assert.equal(hash(read(pin.fixture_path)), pin.sha256);
  const finalChecks = rows.map(([ep]) => checkResearchMainlineStrategyState(fixture, ep));
  assert.ok(finalChecks.every(c => c.target_terminal_status === 'MISSED_ISSUANCE' && c.entries === 8 && c.reviews === 2));
  const final = { status: 'PASS_LOCAL_SYNTHETIC_PREHISTORY_ONLY', fixture_root: fixture, node: process.version,
    sequences: index.entries.map(x => x.sequence), terminal_count: producerReceipts.length, review_ranges: index.reviews.map(x => [x.start_sequence,x.end_sequence]),
    review_signatures: 'LOCAL_SYNTHETIC roles, not Cloud/Claude/owner financial authority', original_policy_authority_and_annual_exact: true,
    normal_producer_writes: 8, public_review_and_signoff_validations: 2, final_actual_file_checker_results: finalChecks,
    cadence_note: 'At 8 entries, cadence completed_groups reports only [1,4]; review5-8 is nevertheless read and validated. No ninth entry was fabricated to activate the next freeze gate.',
    scope_excludes: ['seq9','STOCK','K API','S2 acceptance','native','external model or network'], real_finished_at: new Date().toISOString() };
  save('receipts/final.json', final); console.log(JSON.stringify(final));
};
try { await run(); } catch (error) {
  save('receipts/first-failure.json', { status: 'RED_PRESERVED', name: error.name, code: error.code ?? null, message: error.message,
    stack: error.stack, at: new Date().toISOString(), node: process.version });
  console.error(error.stack); process.exitCode = 1;
}
