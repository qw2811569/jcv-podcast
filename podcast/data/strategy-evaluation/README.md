# Q1 strategy evaluation authorities

## Two experiments must never share an identity

- `issuance-cache.json` / `issuance-index.json` /
  `strategy-evaluation-ledger.jsonl` / `strategy-evaluation-report.json` are the
  historical `q1-a2-live-vs-a1-shadow` authority. Their arm names, settlement
  keys, and hash chain are append-only and must not be renamed to A3/A2.
- `a3-a2-issuance-cache.json` / `a3-a2-issuance-index.json` are the prospective
  `q1-a3-live-vs-a2-shadow` issuance authority. They start at EP52 Friday and
  record both arms before the outcome window opens.

EP50 is source-ready but remains `SHADOW_ONLY`; it is not backfilled into the
A3/A2 cohort. Its preflight receipt did not freeze an A2 shadow arm under the
new contract, so it is not a paired strategy observation even though its
published roster remains A3.

## EP52+ fail-closed rule

For an A3 Friday episode from EP52 onward, `preflight-new-call.mjs` must write a
`strategy_cohort` that:

1. pins the immutable governance projection plus the exact A3 live and A2
   shadow policy bytes; mutable `current_episode_state` is intentionally not
   part of the governance identity;
2. resolves `a3_live` and `a2_shadow` from one first-pass scan, one set of raw
   price responses, and one shared source proof;
3. is hash-bound by the preflight receipt and finalization marker; and
4. is registered append-only before the episode can pass issuance registration.

Missing cohort, changed policy bytes, changed roster/source proof, or a cohort
attached before EP52 all block finalization or registration.

The projected governance fields are immutable. A later promotion or policy
change must use a new versioned freeze path/experiment contract; it must not
rewrite the authority used by already registered cohorts.

The legacy A2/A1 cache still pins the whole episode registry. After a registry
bump, run `node podcast/tools/strategy-evaluation-loop.mjs --as-of YYYY-MM-DD`
with the current Asia/Taipei date, review the refreshed legacy authorities, and
commit them in the same change before expecting the CI registration gate to pass.

An empty arm is recorded as `paired_admissible: false` with `a3_no_position` or
`a2_no_position`; it is never silently treated as a zero-return position. Each
receipt calls this only `prospective_pairing_intent`, and each index entry keeps
`settlement: null` until an outcome contract exists.

The A3/A2 files are issuance evidence, not a performance claim. Outcome
collection and an A3/A2 report must be added under the same experiment identity
before anyone reports superiority or changes the live policy automatically.

## Research-mainline buried-stock experiment

`research-mainline-shadow-v1` is a third, independent experiment. It must not
borrow the A3/A2 or historical Q1 identity, ranking, settlement, or score. Its
canonical policy and index are:

- `research-mainline-shadow-policy-v1.json`
- `research-mainline-shadow-index.json`

Each episode freezes `ep<N>/research-mainline-shadow-issuance.json`. EP50 is an
optional weekend `PILOT` with sequence 0 and does not count toward cadence;
EP52+ Friday episodes are mandatory `WEEKLY` sequences. The selection method,
Monday-open execution, user verdict boundaries, CASH/MISSED distinction, and
fixed four-sequence review rule are documented in
`research-mainline-shadow-v1.md` and enforced by
`tools/check-research-mainline-strategy.mjs`.

EP58 (2026-09-25) uses `research-mainline-shadow-policy-v2.json`, an
`AMENDMENT` of v1 that changes entry to the first TWSE trading day of the
observation week; its exit remains Friday close. EP60 (2026-10-02) onward uses
`research-mainline-shadow-policy-v3.json`: the selection still runs when Friday
is closed, and the exit becomes that week's last TWSE trading-day close. The
index pins the effective policy; each v2/v3 issuance pins TWSE holiday-schedule
bytes used to recompute both dates. Older cohorts retain their original policy
and are not regraded (see the versioned sections of `research-mainline-shadow-v1.md`).

Every issuance also pins exactly one
`ep<N>/research-mainline-candidate-universe-<YYYY-MM-DD>.json`. The universe
must record both the next-week MOPS window and supply-chain peer expansion;
selected stocks must already be marked for deep dive. This makes discovery
auditable without making the false claim that the scan exhausts every stock.

### Policy v4 and Issuance v4 (EP86+, 2027-01-01)

`research-mainline-shadow-policy-v4.json` (parent: v3, `AMENDMENT` on
`decision_contract` only) moves pick selection to the writer side (claude.ai
chat or scheduled task) with owner approval; the program only verifies and
records the issuance and must never invoke any model (`program_model_calls_allowed: false`).
Outcome rules, trading days, max 2 picks, CASH allowed, and the >3% momentum
ceiling remain identical to v3.

`research-mainline-shadow-issuance-v4` replaces `CODEX_MEMO`, `CLAUDE_MEMO`,
`MUTUAL_REVIEW`, and `UNIVERSE` with `CANDIDATE_REVIEW`, `BROADCAST_SCRIPT`,
`DELIVERY_RECEIPT`, `CALENDAR`, `VERIFIER_TOOL` (an immutable per-episode copy
saved to `ep<N>/research-mainline-verifier-tool-<YYYY-MM-DD>.py`, never pointing
at `app-tools/`, and also pinned in `selection_provenance.verifier_tool_sha256`),
and `AMBUSH_DATA` (files under `data/ambush-data/<close-date>/`). Once pinned by
an issuance, `data/ambush-data/<close-date>/` is immutable and must never be
cleared or regenerated. Normal issuance only permits v4 issuance with policy v4;
`tools/switch-research-mainline-policy.mjs --to v4` switches `active_policy_ref`
atomically (checking only indexed episodes so future or app-delegated Fridays do
not block switching), and `--to v3` rolls back only when no v4 issuance or
correction exists on the ledger. If an interrupted switch leaves
`.process-settlement-lock`, confirm no settlement/writer-picks process is running
and verify the index SHA against backup before removing the lock directory.

The sole cross-policy exception is the owner-correction backfill path
(`tools/record-research-mainline-correction.mjs`, used for EP84 on 2027-01-02):
it accepts `CLOSED_CASH` and `CLOSED_POSITIONS`, allows pairing a v4 issuance
with the episode's active policy (v3 for EP84) when `issued_at_inferred: true`
and receipt time precedes `entry_date 09:00+08:00`, pins official open/close
and corporate-action evidence inside the correction folder for positions, and
records both `published_picks_ref` and `received_review_ref` when the published
list differs from the received round. Existing corrections (e.g. EP82) stay
immutable and append-only.

## Q3/Q4 warning-confirmation validation

`warning-confirmation-shadow-policy-v1.json` is a separate warning-quality
experiment. It does not change Q1, public four-quadrant calls, or original
verdicts. Its six historical weeks stay retrospective; subsequent prospective
settlements are reported separately, under each original issuance profile.

From the podcast directory:

```sh
node tools/selection-validation.mjs --episode ep52 --write
node tools/selection-validation.mjs --episode ep52 --check
node tools/selection-validation.mjs --episode ep52 --freeze
```

The report is `ep<N>/selection-validation-report.{json,md}`. `--check`
independently rebuilds from pinned sources and checks both outputs. `--freeze`
creates `ep<N>/selection-validation-issuance.json` once, before the outcome
window opens; a late first issuance is `MISSED_ISSUANCE`, never backdated.
Reruns check the original decision projection and policy instead of rewriting
them. EP52 is a pipeline pilot; EP54 starts the formal weekly cohorts.

The initial six-week replay rejects live adoption of both fixed candidate
filters: removed correct warnings equal avoided incorrect warnings. Coverage
and missing outcomes remain visible. No threshold search or automatic
promotion is allowed. Future review requires the policy's minimum weeks,
divergent weeks, coverage and within-profile evidence, followed by independent
Codex/Claude review and the host's decision. These prerequisites do not by
themselves establish statistical superiority or profitable trading.

The existing Friday Cowork prepare step refreshes the report, the brief builder
verifies and hash-binds its actual inputs, and the published-call freeze step
captures the next cohort after a read-only precheck. From EP54, create the
contracts from the finalized card roster before freezing; the exact-population
checker still runs after the public snapshot. Missing inputs are rejected
before any public snapshot write. A later stage-two I/O failure is recovered
with the standalone `--freeze` command, not a forced public re-freeze.
The existing post-close trigger calls research prepare after its READY witness;
its separate handoff receipt distinguishes ready inputs from actual Cowork
execution. There is no additional scheduler. The first next
report settles the preceding frozen cohort from its original outcome contract;
it does not need the current episode's full-market scan to prepare recording.
