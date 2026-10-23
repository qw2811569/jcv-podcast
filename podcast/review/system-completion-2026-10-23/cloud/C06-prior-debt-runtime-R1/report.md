# C06 prior-debt runtime R1 native report

## Result

Targeted source correction implemented on controller base `fbbc71da1f279805af8006dd4d226eb851748411`. This is a narrow C06 result, not formal supply, deployment, native recording, or whole-system acceptance.

## Spec compliance

- **B1 resolved:** canonical and reviewed packet populations are evaluated independently; empty/disclosure canonical populations retain the five contextual packet obligations and CASH, with an explicit version gap and no formal-population rewrite.
- **B2 resolved:** the shared bound reader requires the complete source-role set, resolves the parent Friday, re-reads pinned bytes, reconstructs the full deterministic projection, and exact-compares every generated semantic field. Deletion, duplicate IDs, parent/name/direction/window drift, missing receipts, raw/manifest drift, and symlinks fail closed.
- **B3 resolved:** writing starts from the existing generated document and its frozen receipts. It does not perform ambient source selection, so late canonical bytes cannot replace the research version; bound drift still blocks.
- **B4 resolved:** research passes an explicit generated ref producer→builder; checker derives the same ref from the brief it verifies; writing inherits only a ref actually bound by its research brief. Historical briefs and manual previous_review_ref remain compatible.
- **B5 resolved in the true early-return path:** deterministic staged prior-debt issues are persisted into the existing state before `SELF_REVIEWED_DRAFT` rejection, bound to staged script, writing brief, and source digest when available. Existing rounds, usage, adoption, guard, and Notion fields are preserved; no model is invoked by this branch.

## Task quality and evidence

- Direct owned suites: 390/390 assertions passed; raw command/stdout/stderr/exit are `direct.*`.
- Original Pi probes were copied without overwriting old evidence; only their absolute source root was changed. They now report 13 pass / 1 fail. The remaining driver failure is its old control-flow assumption: it calls authorContext outside its assertion and therefore treats the newly required early bound-reader rejection of the deleted projection as a harness failure. The product rejects that counterexample with `generated projection semantic drift` before it can be laundered through fixed units.
- Original builder probe likewise terminates at the real builder's bound-reader rejection, before it can mint a fresh receipt and reach its old final checker assertion. This is the required fail-closed behavior, but the unchanged legacy driver records exit 1.
- No network, credentials, external/live data, ASR, Notion, model/reviewer, npm install, deploy, VM, full CI, push, or merge was used.

## Not claimed

No claim is made for true EP66 formal inputs, exact public proof, settlement, native recording, model review/adoption, Notion delivery, deployment, C04/C08/C14 behavior, or whole-system acceptance.
