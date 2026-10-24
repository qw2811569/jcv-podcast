# C14 CI R2 native author report

Source seed: `9c1f29800005529832313c7e56298110eedaba7b`; runtime: Node `v24.13.1` (installed through the existing nvm runtime entry, no package/lock change).

## Implemented

- Rebuilt all three 2026-10-23 synthetic seams as a confirmed dual-market closure: preclose and both delta endpoints stop at 2026-10-22, the current market receipt and episode pack contain no 10/23 session/row, delta sessions/rows are empty, and the exact `requiredClosureRecheck(2026-10-23)` is retained. Receipts are repinned only after rebuilt bytes. The annual calendar fixture remains unchanged and is not claimed to contain the temporary closure.
- Completed both isolated ESM copy lists with the real `closure-witness.mjs` and `research-mainline-strategy.mjs` dependency chain.
- Moved baseline resolution after EP53+ consumed-source classification for Wednesday/Friday while retaining the real resolver before T-1 early exits. Added a bounded faulty-baseline counterexample across brief/staged and existing/missing witness states; it proves unchanged bytes/absence and zero collector/model/release/handoff calls.
- Moved the unchanged Claude writer skill command from protected `fast` into the existing required `friday-cards` job, after browser install and before Friday contracts. Exact normalized fast body is 4131 bytes and SHA-256 `a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`.

## Verification and limits

- `fast-closure`: exit 0, 109/109 pass (105 post-close including the new four-state fault test, plus four retry tests), no skip.
- Exact focused command: exit 1, 127 tests / 122 pass / 5 fail / 0 skip. All five failures occur after valid intake/brief construction because this container has neither the expected Playwright Chromium nor a system browser; their calls stop at production/render before reviewer calls. This is retained rather than weakening assertions.
- Full Friday: exit 1, 793 tests / 754 pass / 39 fail / 0 skip. The allowed three seams remove most of the prior closure setup family, but 10 `COWORK_BRIEF_BLOCKED` failures remain in independently duplicated `sealedFutureResearch` helpers outside this ticket's seven allowed source paths (for example `friday-legacy-usage-accounting.test.mjs`). Other failures are principally missing-browser/render downstream failures. The ticket is therefore not represented as fully green; raw output and the exact boundary are retained rather than editing an unowned path or weakening assertions.
- Writer skill: exit 0. Native trust: 56 tests ran but exit 1 (7 failures, 5 errors) because this root-owned container does not satisfy the suite's synthetic host-owner fixture (`HOST_OWNER_INVALID`). M1-sensitive and workflow step tests shown in the same run pass; native required-job execution/blocking remains for root's same-version CI and is not claimed here.
- No GitHub CI, push, merge, deployment, staging, Notion, collector, model, release, or upstream production operation was run.

Raw stdout, stderr, exit files, exact commands and source hashes are in this directory. `friday-full.stdout` is the longest original output; summaries above come from its Node footer, not marker counting.
