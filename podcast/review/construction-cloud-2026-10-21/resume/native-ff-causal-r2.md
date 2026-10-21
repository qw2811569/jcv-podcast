# Native FF causal correction r2

**Disposition: targeted I1/I2 correction implemented; the overall B3 engine remains `REJECT_INCOMPLETE`.**

This report covers only the private FF primitive in `native_transaction.py`. It does not claim D1, whole-engine acceptance, host metadata approval, WAL/restore correction, or deployment readiness. The test host approvals remain explicitly **SYNTHETIC**. Original SOURCE/28 inputs were not changed.

## Correction

* The preflight now validates the complete Git index envelope (checksum, v2/v3 entries, stage and entry flags, and a closed `TREE`-only extension policy) before mutation. Assume-valid, extended/skip-worktree, unresolved stage, unknown extension, bad checksum, and other index versions refuse.
* The sealed intent contains the complete mode/creation policy: fixed `022` child umask, exact `0644`/`0755` regular modes, exact `0755` new directories, exact preserved existing-directory modes, symlink mode, and exact `0644` index mode. Unsupported special-bit shapes refuse before merge.
* The fixed FF operation runs in a nonzero, empty-supplemental-group Python child compiled from a sealed memfd containing the bootstrap-verified `native_transaction.py` bytes. Root has no mutable-checkout fallback. The child uses fixed Git arguments, binaries, environment, process group, and timeout and returns its PID/start ticks/source SHA plus its owned full catalog and raw-index outcome.
* The parent validates that proof envelope, then compares the live complete catalog and byte-identical index to the immutable child outcome. It never authorizes a fresh after snapshot. Timeout/failure lacks a complete outcome and refuses; post-child ambiguity is left in place for owner handling.
* Pure prediction binds effects, complete catalog, stage-0 listing, raw bytes, parsed raw structure, target/tree, and sealed child outcome. It independently rejects forbidden raw flags/extensions and exact-mode violations.

## Actual counterexamples and results

The real post-child hooks reproduce Pi I1/I2 after the sealed child returns:

1. `chmod 0666 nested/add` preserves content and ownership but now returns `FF_AFTER_CHILD_DRIFT`; the foreign `0666` state remains.
2. `git update-index --assume-unchanged nested/add` preserves stage-0 rows but now returns `FF_AFTER_CHILD_DRIFT`; the foreign flag remains.
3. Matching proof/catalog/effect forgery, invalid child source/PID, and a rechecksummed raw index carrying assume-valid are rejected by the pure predictor.

Root-to-nonzero results: 7 real-Git tests and 3 canonical private-Capture tests passed, zero skips. Already-nonzero results under uid/gid 65534 with explicitly empty supplemental groups: the same 7 + 3 passed, zero skips. The direct `runuser -u nobody` attempt was intentionally not counted as a valid success because that launcher retained a supplemental group; all seven FF tests safely refused at the privilege boundary (`FF_CHILD_FAILED`).

Source SHA256 at the reported test point: `69c6577b5fab4db1afe3a7ec95d93fd53f5a836880fb567ccaefb92253837ffb` (this report was written after that measurement and does not alter the source).

## Commands

```sh
python3 -I -B scripts/friday-operator/test_native_git_ff.py
# exit 0; Ran 7 tests; OK
python3 -I -B scripts/friday-operator/test_native_ff_canonical.py
# exit 0; Ran 3 tests; OK
python3 -I -B scripts/friday-operator/test_native_transaction.py
# exit 0; Ran 24 tests; OK
setpriv --reuid=65534 --regid=65534 --clear-groups /usr/bin/python3 -I -B scripts/friday-operator/test_native_git_ff.py
# exit 0; Ran 7 tests; OK
setpriv --reuid=65534 --regid=65534 --clear-groups /usr/bin/python3 -I -B scripts/friday-operator/test_native_ff_canonical.py
# exit 0; Ran 3 tests; OK
sha256sum scripts/friday-operator/native_transaction.py
# 69c6577b5fab4db1afe3a7ec95d93fd53f5a836880fb567ccaefb92253837ffb
```
