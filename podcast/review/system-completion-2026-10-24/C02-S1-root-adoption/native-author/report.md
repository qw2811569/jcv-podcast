# C02 S1 fresh-consumption primitive — native Cloud source report

**Verdict: `SOURCE_FRESH_PRIMITIVE_READY_FOR_REVIEW`.** This is S1 source readiness only. It is not root/Pi acceptance, formal authority, C02 completion, S2 carrier adoption, a writer lease, or a native Node 24 sign-off.

## S1 implementation and quality

- `readClosureBundle` retains its complete physical-root, ancestor, bounded regular-file, canonical generation, annual and exact dual-market source validation. A private `WeakMap` now binds only the true reader-returned object identity to `{physicalRoot,bundlePath,expectedGeneration}`; no public snapshot field can grant that provenance.
- `consumeVerifiedClosure(airDate,snapshot,expectedRef)` requires an exact three-field reference, compares it with the private provenance, performs a complete fresh `readClosureBundle`, and derives the result only from that new snapshot.
- The established two-argument `confirmedDualMarketClosure(date,snapshot)` opt-in remains compatible but now performs the same fresh full-reference read from private provenance. Its opt-in result still has `last_complete_session:null`. No-bundle static history is byte-for-value unchanged.
- No append/lock/writer flow was changed. Freshness is explicitly not a lease; mutation after a successful return is outside S1 and S2 must place the final fence under its existing writer locks.

## True FENCE01 RED → GREEN

The valid `red-fence-product` run used the real local CLI producer, then the true reader and existing adapter. Before the patch, drift of the already-read TWSE raw left the branded snapshot accepted: FENCE01 was `COUNTEREXAMPLE`. After the patch, the same diagnostic reports `PASS_EXPECTED_BLOCK`, with both the explicit reader and legacy adapter returning `SOURCE_RAW_HASH_OR_SIZE_MISMATCH`.

The diagnostic remains exit 1 by design because its two S2 cases (PIN01 checkpoint annual-only and PIN02 legacy annual resolver) remain counterexamples. They were neither changed nor made artificially green. An earlier `red-fence-prechange` invocation from the relocated readonly directory failed module resolution; its complete streams are preserved and it is not counted as product RED.

## Named proof cases

The five `C02-S1-` direct tests exercise a real append/read and both adapters, same-generation no-op/inode preservation, deep freeze and nested mutation attempts; drift/missing behavior for annual, TWSE raw/text, and TPEx raw/text; same-bytes foreign root, alternate valid path, wrong generation and closed ref shape; clone/spread/thin/self-hash/unbranded objects; bundle JSON drift, wrong date, missing market and descriptor disconnect; and leaf/ancestor symlink replacement. Static 09/25, 09/28, 10/09 and 10/23 values plus an ordinary null date are retained.

The proof layer is local filesystem scratch and the real local CLI/product modules. It does not claim a production writer fence, durable carrier, financial authority, official native readback, or post-return immutability of disk.

## Runs

| Run | Expected/actual | Result |
|---|---:|---|
| `red-fence-product` | 1 / 1 | valid RED; 1 positive, 3 counterexamples including FENCE01 |
| `green-fence-product` | 1 / 1 | FENCE01 fixed; two intentionally remaining S2 counterexamples |
| `focused-final` | 0 / 0 | 5/5 named S1 tests pass |
| `regression-final` | 0 / 0 | 24/24 tests pass |

All commands used `/workspace/jcv-podcast`, Node `v22.22.2`, timezone `Etc/UTC`, no network, provider, paid API, VM, GCP, Notion or CI. `report.json` records exact argv, cwd, environment, exit, and stdout/stderr SHA/bytes for every counted run.

## Pins and changed paths

`report.json` records before/after SHA-256 and bytes for all four allowed source/test paths. `market-closure.test.mjs` remains explicitly nonexistent before and after; its intended direct coverage is in the existing `closure-witness.test.mjs` fixture-backed suite. All eight protected seed pins are unchanged byte-for-byte. The report also enumerates every evidence file. Reference, dispatch, allowlist, provenance, annual raw, contracts, manifests, packages/locks and all S2/C04/C14 product paths were not modified.

## Remaining work

Controller must run the focused command using true Node 24. Root must obtain native review and Pi narrow S1 review before adoption. S2 still owns the durable binding/carrier, lock-scoped last fresh fence, forward financial-authority positive, full consumer adoption, C14 same-tree CI/pins, and official/native evidence. None is implied by this readiness verdict.
