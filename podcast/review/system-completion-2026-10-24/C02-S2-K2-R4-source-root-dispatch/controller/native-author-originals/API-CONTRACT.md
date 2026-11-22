# K2-R4-SOURCE API delta

The R3 public exports, signatures, handle keys, data keys, fixed episode paths, P/Q wire formats, and synchronous leaf-effect contract are unchanged.

`data.policy.lineage` remains newest-to-base (`P3 -> P2 -> BASE`). Each non-base `authority_ref` is now a full `{path, bytes, sha256}` triple built from the authority raw bytes verified during the same census. It does not replace or mutate the authority reference stored in the policy JSON, and it does not rewrite caller-provided authority references. Both base authority fields remain `null`; `data.policy.effective_ref` remains `data.B.policy_ref`.

The five public operations convert unexpected source-stage exceptions to critical `CalendarSourceBindingError` instances. Existing `CalendarSourceBindingError` instances retain identity and code. Root resolution uses `ROOT_INVALID`; annual-parser errors use `ANNUAL_INVALID`; policy-lineage errors use `POLICY_INVALID`; malformed same-intent JSON uses `JSON_INVALID`; invalid dates use `DATE_INVALID`. Wrapped errors retain `cause`.

The source lock classifies only an `EEXIST` raised by `openSync(..., "wx")` as `BUSY`. Once this invocation owns the lock, it validates a fresh handle before calling the leaf effect. Errors thrown by that caller effect—including an error whose `code` is `EEXIST`—leave with their original identity. Cleanup removes only the lock acquired by this invocation and does not replace a primary effect error.

This source ticket does not establish the separate finite K2 test matrix or acceptance of K2, V, S, full K/S2, STOCK, dual-OS, or native-formal completion.
