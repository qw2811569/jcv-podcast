# Root R2 v2.1 dispatch rulings — complete the bounded primitive package

This supplements the immutable Claude v2 and Pi-v2 review; whole B3/native remains REJECT. Pi expressly permits independent R2 primitive engineering. No new owner authority, schema/coverage exception, baseline adoption or wrapper is introduced.

## D1: enforce the root table before the primitive

Root derives/freezes the complete apply or restore table from approved plan and authenticated immutable apply history, with an execution cursor. Backend produces a durable sealed INTENT. BEFORE full before-Boundary and any mutation, an existing root Boundary narrow intent hook checks exact kind/action/unit/lane/key/operation/causes, sequence, beforeSubject and current cursor. Reject insert/reorder/duplicate/foreign-unit/cause before any effect. Root independently verifies each witnessed outcome/pure prediction too, and cursor only advances for proven outcomes. Batch restore must not execute unverified actions and wait for _finish_restore to detect them. Wire this into existing step/Boundary rather than a generic session/framework. New tests attack backend table/order and assert zero mutation calls.

## D2: complete fixed restore order and stop the partial-release tail

fresh prefix: all v2 fresh gates first -> guard-acquire -> sorted RG acquire -> RN acquire. same-process prefix: verify retained original guard/marker/reference FDs; no duplicate guard acquire; if marker present, one independent marker-release first. Lost/unknown original FD is HELD.

normal undo is root-derived: quiesce current OWNED active timers in fixed plan/history order -> install-link CAS keys sorted -> reverse APPLY MUTATION order for fragment file-only CAS / pins restore-step / config restore-step / ff restore-step -> restore-reload iff an apply reload outcome exists -> N own reference release/GC -> resume baseline active timers in fixed original lane order -> sorted guard reference releases -> guard-close. Include every originalSequence/originalIntentSha256 and exact lane/key/cause, not backend-selected lists. Empty G/RG/RN/no-reload/no-activation produce exact empty rows, never invented activation causes.

Ruling: if a required holder has already been proved released in apply suffix but apply is not COMMITTED, same-process recovery stays HELD before further manager mutation; do not reacquire and do not repeat Unref. This is the smallest safe partial-release branch and does not invoke the fresh-COMMITTED exception. Restore guard-close seals RESTORED, never apply COMMITTED. Test failure after N release and after each G release.

## D3: freeze both authorization and this-leg custody ancestry

Root binds original N creation/file/ref, proved apply release for fresh mode, owned activation Start and THIS RESTORE prefix's quiesce Stop if actually present, plus existing guard acquire/release pairs. Each release pairs exactly its fresh restore acquire or still-open original apply acquire. Derive ordered direct/transitive causes from frozen apply history plus already PROVEN restore prefix, rejecting missing/future/foreign/duplicate/unfinished causes. No mutable WAL read in pure prediction; native witnesses/reference/activation prefixes are frozen before replay. Never synthesize Start/Stop for an unactivated N.

## Native scope remains gated

v2 A1/A2 GC/reload behavior is a validation obligation, not an observed result. SOURCE28/Capture/Permit/original baseline remain exact. If truthful nonloading capture lacks a lane's loaded Environment, allLoadedPins remains false and the full native entry refuses. Do not hide this independent issue in the primitive implementation. Complete independently valid behavior/tests and report full-native gates honestly. No M2/CI/deploy approval is created here.

Testing uses real Git/FS/FD/WAL with accurately labelled synthetic manager where required; preserve canonical22/typed7/adapter24/transaction31 and zero-I/O/owner activation/inode/ABSENT evidence. Original R2 same injection must go RED->GREEN with first file outcome durable and root prefix replay, zero next manager mutations, foreign bytes/inode preserved. Source36/pins repin belongs to root after source acceptance.
