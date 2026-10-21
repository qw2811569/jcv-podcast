# B3 real transaction worker report

This worker implemented only the transaction module and its private tests. It did not
perform VM, GCP, Notion, Telegram, deployment, credential, or content operations.

## Environment

* cwd: `/workspace/jcv-podcast`
* host: `da5291055fce`
* starting HEAD: `febfd18fba2fe954df6ff068bc317875b56aaad8`
* integration contract SHA-256: `4b5ce56161409712a9b28f9c1f3faa1b1aaea930dc182262d004698ae877693e`

## Scope and evidence labels

The implementation consumes root's canonical contracts and boundary capability. The
tests use private synthetic Capture data and real local Linux files, FDs, `flock`, and
Node marker interoperability. They are not production, D1, Claude, or native-host
approval evidence. When the container runs as root, the lock file and marker are owned
by UID/GID 65534 and the competing lock process genuinely drops to that nonzero owner;
otherwise the already-nonzero test UID is used.

## Required isolated run (raw excerpt)

Command: `python3 -I -B scripts/friday-operator/test_native_transaction.py`

```text
test_01_guard_marker_release_close_and_replay ... ok
test_02_existing_marker_is_never_cleaned ... ok
test_03_original_flock_loss_refuses_without_reacquire ... ok
test_04_replaced_producer_inode_refuses ... ok
test_05_busy_flock_is_bidirectional ... ok
test_06_sealed_intent_missing_hash_order_refuse ... ok
test_07_wider_and_wrong_before_patch_refuse ... ok
test_08_wal_tamper_and_partial_intent_hold ... ok
test_09_standalone_restore_never_deletes_marker ... ok
test_10_node_observes_native_marker_busy ... ok
test_11_node_marker_blocks_native_and_is_preserved ... ok

Ran 11 tests in 0.326s

OK
```

Exit: `0`. The earlier red run failed 1 test and errored 1 test: the real nonzero
child could not traverse the private temporary parent, and recovery dereferenced a
null WAL outcome. The implementation/test were corrected rather than skipped.

## Source hashes at green run

```text
30eaa9887b97d76f70bafd218333cf0f25a7dc5b79337f8329cc1c6469ce3e6f  scripts/friday-operator/native_transaction.py
e078f39e97cb8f111f05d7114663c15c17da5a7a474cfb4d84f4dcdf0abcd04c  scripts/friday-operator/test_native_transaction.py
4b5ce56161409712a9b28f9c1f3faa1b1aaea930dc182262d004698ae877693e  scripts/friday-operator/NATIVE-INTEGRATION.md
796cbfcbfdf48c2fc0261d358e7e9f5b9ff051595bda0f90eb9af3643cc2a66c  scripts/friday-operator/NATIVE-PHASE-VECTORS.json
```
