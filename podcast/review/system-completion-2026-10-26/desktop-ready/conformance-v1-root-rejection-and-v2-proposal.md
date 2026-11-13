# Independent conformance v1 Root source rejection

2026-10-26T20:26:15.475819+00:00

Both real Cloud tasks reached READY and one complete diff each was collected. Product adoption=0. Metadata archive validity is separate from behavioural proof. Old test tickets are now stopped after known dev1+final1; no rerun/change on them.

## desktop-k-contract-tests
- dev-1: child returncode=1, capture_status=CAPTURE_COMPLETE_PROOF_ACCEPT, suite_invocations=1, case statuses={'PASS': 10, 'EXPECTED_RED': 4, 'NOT_REACHED': 45}; archive metadata validation exit=0.
- final: child returncode=1, capture_status=CAPTURE_COMPLETE_PROOF_ACCEPT, suite_invocations=1, case statuses={'PASS': 10, 'EXPECTED_RED': 4, 'NOT_REACHED': 45}; archive metadata validation exit=0.

## desktop-raw-contract-tests
- dev-1: child returncode=0, capture_status=CAPTURE_COMPLETE_PROOF_ACCEPT, suite_invocations=1, case statuses={'PASS': 14}; archive metadata validation exit=0.
- final: child returncode=1, capture_status=CAPTURE_COMPLETE_PROOF_ACCEPT, suite_invocations=1, case statuses={'PASS': 3, 'EXPECTED_RED': 7, 'NOT_REACHED': 4}; archive metadata validation exit=0.

K SOURCE/FRAMEWORK REJECT: G-FIXTURE-LEGAL manually writes authority.json status AUTHORITY_BOUND, not genuineEpisode/provision; real barrier only fsyncs its own probe, not writer IO. No call of request/read/cancel/withMutex beyond reflecting export keys; all45 remaining K cases unconditionally NOT_REACHED from a source regex, not an attempted public chain/barrier. Literal source-regex requirement rejects semantically valid alternative implementations. JSON eleven actual calls preserve narrow observations only.

Raw SOURCE/FRAMEWORK REJECT: Wire is an in-memory dictionary, no real HTTP server/PUT/GET or stdio SDK. Stage selects reference-only for dev and SUT for final, so not the same behaviours. Constructor counters children_started/reaped are constants without launching a child. Context/inventory and final NOT_REACHED/EXPECTED_RED statuses are constants: fixed products can never satisfy future all-PASS under these tests. MetaApp/FetchApp return canned data, no actual PUT provenance. Artifacts exist but mostly record declarations, not the required runtime originals.

Next proposal: named test-only v2, same frozen semantic matrix59/14, no requirement removed. Implement actual genuineEpisode+original provision, public cross-process chain and test-side IO barriers; real localhost HTTP store + fake SDK subprocess whose upload reads actual PUT via GET; reference controls and SUT run identically in dev/final. Branches based on stage or product SHA must not decide expected statuses. All cases attempt their concrete operation; NOT_REACHED only after an actual attempted dependency/barrier trace. Direct source calls/real trace mandatory.

Construction split: existing non-Claude Codex worker units author only four/three test files in tiny Git-backed source projections (not full worktrees, not Cloud evidence). Products still real Codex Cloud writers, read-only to test units. Root/Pi remain reviewers; original Claude fifth review of independent-testing architecture preserved, no new Claude session/writer. Workers may prepare source while Pi reviews, but cannot execute until Root GO.

v2 test correction cap proposal: max_dev4 + final1, same full closure each time, all actual launches counted including load/syntax. This is a named test-framework correction of the concrete v1 violations, not a reset of old source or test caps. Goldens must PASS; valid before baseline may RED/NOT_REACHED, no HARNESS_ERROR accepted. Final freezes tests; no after-final modification/retest. Product author can never edit accepted tests/expected. Only own PIDs and selected source projection; stage exact allowlist, full archives, disk/cleanup readback. Do not claim local units as Cloud task evidence.
