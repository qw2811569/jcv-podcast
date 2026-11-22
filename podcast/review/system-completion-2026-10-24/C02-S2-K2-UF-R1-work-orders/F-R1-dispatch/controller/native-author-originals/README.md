# C02-S2-K2-F original R1 result

Status: **SELECTED_PASS_EVIDENCE_CONTRACT_INCOMPLETE — stop after the sole run**.

The sole direct TAP run passed all 39 finite IDs (41 TAP tests including both selected parents). The targeted source corrections cover the three deleted-PIN entry points, healthy-source BUSY ordering before drift, all five missing-root entry points after a healthy private-handle baseline, and actual wrapped R5 errors.

The local recorder did not produce the complete closed shared-schema per-invocation evidence required by the work order: most legacy cases still lack genuine per-call timing and separated injection/API/cleanup deltas. Under the one-run rule, those observations cannot truthfully be reconstructed or obtained by rerunning. `case-receipts.json` therefore identifies itself as a partial aggregate rather than claiming schema compliance. No second run was made and the source was not changed after execution.
