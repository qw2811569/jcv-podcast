# B3 native transaction repair r2

This report covers only `native_transaction.py` and its isolated test.  It is
not evidence of deployment, D1, Claude, MCP, GCP/VM execution, or completion of
the root adapter.  Root still owns closed Git, timer, node-action dispatch and
the final whole-backend integration/replay review.

## Environment

* cwd: `/workspace/jcv-podcast`
* host: `a7dd42d412ae`
* starting HEAD: `6df2a054fdabf9832a56d6c6a58944923bb1e74a`
* branch reported by Git: `work`

## Concrete repair

The transaction now uses the top-level `markerPath`, requires the pre-provisioned
`vaultRoot/transactions` trust registry, durably records the exact private apply
envelope and evolving expected Capture/phase, and returns those values only after
hash/WAL binding checks.  Marker publication refuses until a durable verified
backup proof exists.  The canonical JSON encoding now agrees with the guard.

Backup is a real bounded streamed gzip tar.  Every canonical catalog path is
opened without following the final symlink, checked against baseline type,
mode, owner, device, inode, byte count/hash or link target, and checked again
for drift.  The archive contains regular-file bytes (including the raw Git
index), directory entries, symlink targets, and a canonical manifest.  It is
fsynced, directory-fsynced, fully decompressed/read back under the plan bound,
and its proof is durably written before marker publication can proceed.

The former generic `boundary.perform` fallback was removed: this module does
not pretend an absent external factory implements root-owned actions.

## Isolated evidence

Command (exit 0):

`python3 -I -B scripts/friday-operator/test_native_transaction.py`

Result: 15 tests passed.  These tests use private synthetic Capture metadata but
real local Linux files, nofollow opens, bytes, gzip/tar readback, inodes,
permissions, symlinks, empty directories, raw index, fsync, flock, marker
interoperability, and (when the runner is root) a real root-to-nonzero competing
kernel child.  They are algorithm/FS evidence, not native-host approval.

Additional check (exit 0): `git diff --check`.

## Source hashes at green run

```text
608e5a9f23d9eca08aae38c7e722141e23b1cdeb02b708ee0a817a6892238ed2  scripts/friday-operator/native_transaction.py
9c7ebd39b831dfe4a5343ef0fadd562a178f877b5c2ac48213d279350c270a9a  scripts/friday-operator/test_native_transaction.py
4b5ce56161409712a9b28f9c1f3faa1b1aaea930dc182262d004698ae877693e  scripts/friday-operator/NATIVE-INTEGRATION.md
```

No original `SOURCE.json` bytes or synthetic evidence flags were changed.
