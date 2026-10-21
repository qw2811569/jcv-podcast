# B3 Cloud capture worker report

Date: 2026-10-21 UTC  
Owned module: `scripts/friday-operator/native_capture.py`  
Owned tests: `scripts/friday-operator/test_native_capture.py`

## Execution identity

```text
cwd=/workspace/jcv-podcast
host=72f639909c6f
head=febfd18fba2fe954df6ff068bc317875b56aaad8
uid=0
```

The requested source HEAD was present before edits. No MCP agent graph was
available to this worker, so this report makes no claim about dispatch state,
other Cloud workers, Pi execution, or root integration review.

## Scope and implementation

Only the three capture-worker-owned paths were added. The implementation uses
the canonical `contracts.Capture`, `contracts.Refused`, guard encoding and
collector helpers supplied by root. It does not import `native_adapter`, create
another Plan/Permit/Capture class, mutate a host, refresh Git, or grant native
authority. Phase fields are strictly checked; actual observations are compared
with them rather than filled from them. The stable policy digest excludes only
`releaseRefs`, while the receipt target remains the approved final source.

The production reader is deliberately fail-closed where this Cloud container
lacks fresh GCP metadata, independent peer receipt, and real user-systemd
evidence. It returns a truthful gap and false coverage rather than manufacturing
a D1/native positive. The injected test reader is private synthetic test
machinery and is not configurable through the production constructor or public
methods.

## Required document and source hashes

```text
4b5ce56161409712a9b28f9c1f3faa1b1aaea930dc182262d004698ae877693e  scripts/friday-operator/NATIVE-INTEGRATION.md
32532357639ad0225cdceda3d5136275961213720e980fcb463a812850536c92  scripts/friday-operator/native_capture.py
ed456ad86fb70c3caf6eae50312fc976b564f158709f6e87f215babdf90b435e  scripts/friday-operator/test_native_capture.py
```

## RED/GREEN and raw test excerpt

The initial isolated test invocation failed before collection because the local
test loader had not registered the dataclass module in `sys.modules`:

```text
AttributeError: 'NoneType' object has no attribute '__dict__'
```

After fixing that test harness defect, the exact required command exited 0:

```text
$ python3 -I -B scripts/friday-operator/test_native_capture.py
test_baseline_policy_drift_refuses ... ok
test_current_source_is_not_release_target_assertion ... ok
test_expected_subject_is_a_check_not_an_input ... ok
test_initial_phase_is_exact_and_independent_copy ... ok
test_inspect_has_no_private_bytes_or_catalog ... ok
test_loaded_pins_can_intentionally_differ_from_disk ... ok
test_missing_scope_is_an_explicit_gap_not_positive_coverage ... ok
test_observe_maps_to_canonical_capture ... ok
test_phase_rejects_bool_sequence_before_reader ... ok
test_policy_identity_omits_release_index_and_is_stable ... ok
test_reader_drift_is_not_replaced_by_phase ... ok
test_real_inventory_preserves_bytes_mode_owner_link_and_empty_directory ... ok

----------------------------------------------------------------------
Ran 12 tests in 0.056s

OK
SYNTHETIC_ONLY tests=12 failures=0 errors=0 skipped=0
```

The explicit kernel permission check used a real root process dropping to the
existing nonzero `nobody` uid and attempting to read a root-owned mode-0600 file:

```text
ROOT_TO_NONZERO=PASS child_uid=65534 denied_rc=1
```

That check proves only the private-container UID/kernel refusal path. It is not
GCP, systemd, peer, production, D1, or complete-repository evidence.

Additional checks, both exit 0:

```text
$ python3 -m py_compile scripts/friday-operator/native_capture.py scripts/friday-operator/test_native_capture.py
$ git diff --check
```

Root still owns integration, live prerequisites, all four native test commands,
the original 79-test check, complete CI, and any actual staging/native run.
