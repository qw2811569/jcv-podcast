# C08 / DT1 result — trusted episode contract (fail-closed stage)

Status: `SAFE_FAIL_CLOSED_STAGE`; base verified as `f45927330d1322c8ed2171130e67f6b97c6d4584` on the supplied worktree. This commit does **not** claim that EP66 or the Claude desktop path is usable.

## Delivered

- Added the pure, read-only `inspectEpisodeComparisonContract` trust boundary. It derives episode/date/slot from the root registry bytes that are byte/SHA-bound in an already verified package, never from a phone body or actor argument.
- Explicit versions: legacy `ep65-frozen-export/v1` maps to `podcast-comparison-episode-contract/legacy-ep65-v1`; a future package must use `podcast-comparison-frozen-export/v2` plus `podcast-comparison-episode-contract/v2`.
- Wired the contract into real flow initialization and every config load. Existing mutation paths (register, author capture, workspace/gate, revision, selection/adoption/Notion guards) retain their calls to `protectedEpisode`, which now re-evaluates the trusted contract and recording markers.
- Legacy EP65 remains queryable when inactive/recorded. Any mutation still rejects a marker-only recorded state even when no audio binding exists.
- No registry, Permit, SOURCE28, formal data, Notion data, deadline caller, exporter template, proof helper, package, nonce budget, or external checkout was changed.

## Available now

- EP65 v1 package identity can be inspected read-only.
- Existing EP65 flow behavior remains available only when the original active/mutable registry and recording protections allow it.
- Wrong root registry bytes, wrong date/slot, inactive new episode, published status, unknown schema, mismatched package SHA, generic proof assertions, and recorded markers fail closed.

## Still deliberately refused

EP66/Friday is **not enabled**. The current native exporter and `ep65-package-proof.py` only produce/verify the legacy EP65 schema and paths. Therefore no new writer can initialize a v2 package, and capture/register/gate/adoption for EP66 remain unavailable. This prevents a generic manifest or self-described parent/proof from being treated as native proof.

Because no v2 native package can pass the existing proof chain, cross-episode parent, nonce, revision, subject, package replacement, true author-A source, app three-originals, dual-arm gates, and adoption were not simulated as native EP66 success. They remain rejected before writer activation rather than being papered over with disabled checks or synthetic PASS receipts.

### Closed follow-up ticket

Create one versioned native export/proof extension that emits and verifies `podcast-comparison-frozen-export/v2`, including bound episode contract, dynamic episode core paths, exporter/template pins, chunk/final receipts, and exact root-registry binding. Then thread the already persisted `config.episodeContract` identity through candidate subjects, intake submission, review context, gate receipts, nonce payloads, adoption plans, and per-episode state directory; add two genuine episode fixtures proving that parent/nonce/revision/subject and budget cannot cross episodes or reset on package replacement. Do not alter formal/local registries to manufacture that fixture.

## Rollback

Revert this commit. That removes the new pure module/tests and restores the original EP65-only `protectedEpisode` implementation. No runtime/formal data migration is needed. Configs initialized by this stage contain `episodeContract`; reverting while retaining such a development config will make the older code ignore that additional JSON member, but the safe rollback is to use the pre-existing frozen config backup rather than editing runtime state.

## Changed paths and pre-commit SHA-256

- `podcast/tools/lib/comparison-episode-contract.mjs`: `118356610398dd434b6facaf16e4894acd253ce326c01c6801b5cdde6c987a05`
- `podcast/tools/lib/comparison-episode-contract.test.mjs`: `e8610e715563c482164de872ea320e77902e1abdd9cfde1ad08ca1777c6fdc0a`
- `podcast/tools/ep65-flow.mjs`: `1a9904156f457912b7ecb7d18e8e0f9c6ab879bad43257ac01a8814093ec6900`
- This report and its JSON companion are evidence outputs and are included in the commit; their self-hashes are reported by Git rather than embedded recursively.

## Tests (verbatim)

PASS:

```text
node --test podcast/tools/lib/comparison-episode-contract.test.mjs
# tests 4; pass 4; fail 0
```

PASS:

```text
node --test --test-name-pattern='未來A|保護recording binding|真正checker未配置|純nonce' podcast/tools/ep65-flow.test.mjs
# tests 4; pass 4; fail 0
```

Broader direct suite observation (not used as a pass claim):

```text
node --test podcast/tools/lib/comparison-episode-contract.test.mjs podcast/tools/ep65-flow.test.mjs
# tests 45; pass 41; fail 3; skipped 1
```

The contract test initially exposed and then fixed legacy inactive-read handling. The two remaining failures are the existing renderer fixture returning `EXISTING_SECTOR_PRODUCER_REJECTED` in `D3 actual adapter...` and `R7 author render context...`; this ticket did not change renderer sources or assertions.
