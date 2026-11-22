# M 原唯一R1：Root先讀完整hunks

0Pi/0產品修改或測試；原R1已用，source未接受，finalRED保原。

all-11-production-hunks.diff與all-5-changed-test-hunks.diff直接取唯一native full的outer原始段，全部old removed/new/context bytes保持；各old/new40OID均已由d340舊blob在記憶體重建核驗。

## 完整source hunks

- podcast/tools/build-cowork-brief.mjs：158985B／3373ad00017c87243126c4803d1a8cce27fedbc73a7cce0f24aeb2244b11abca；原full copy=podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/M/revision2/controller/execution/native-source-candidates/podcast/tools/build-cowork-brief.mjs
- podcast/tools/check-cowork-brief.mjs：13888B／02dad776ad3f65d23f6282bbe20aa631d6affe7e9fbbd05d0ceb9c0a8f983162；原full copy=podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/M/revision2/controller/execution/native-source-candidates/podcast/tools/check-cowork-brief.mjs
- podcast/tools/collect-candidate-financials.mjs：62897B／4118dafcf94ca19c98b91ece25df8db30ee7945a3154a50c319cbe99c8cbe815；原full copy=podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/M/revision2/controller/execution/native-source-candidates/podcast/tools/collect-candidate-financials.mjs
- podcast/tools/lib/audience-brief-revision.mjs：34938B／4eca3340e162619c432751afda54e9bbb2d12c213b35e924d02b49bc65415f27；原full copy=podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/M/revision2/controller/execution/native-source-candidates/podcast/tools/lib/audience-brief-revision.mjs
- podcast/tools/lib/podcast-source-freeze.mjs：7963B／a201bef481bf3b836d09b5ea0356dccc860ed5cfb98d19b1607d9d911ece001e；原full copy=podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/M/revision2/controller/execution/native-source-candidates/podcast/tools/lib/podcast-source-freeze.mjs
- podcast/tools/lib/trading-checkpoint.mjs：27075B／f42604d177bae2b740479d45480ac7bc7460433f12afe8cb1e581b5bd8c8fdae；原full copy=podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/M/revision2/controller/execution/native-source-candidates/podcast/tools/lib/trading-checkpoint.mjs
- podcast/tools/prepare-cowork-materials.mjs：26455B／b6e5798d165990ad19d55396b89ef6928113b12b29acee6121a2c36d7013bc21；原full copy=podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/M/revision2/controller/execution/native-source-candidates/podcast/tools/prepare-cowork-materials.mjs
- podcast/tools/promote-audience-brief.mjs：25854B／1d5a1cd4ebb92e92cb384a1f997c1ead2a245e7f9ab3ccfdbf8a653639add9e8；原full copy=podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/M/revision2/controller/execution/native-source-candidates/podcast/tools/promote-audience-brief.mjs
- podcast/tools/promote-friday-events.mjs：12168B／f2fac427c367b87087f3c40176453bc93b77e7fa9e9223195c0bdae7f722ea8a；原full copy=podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/M/revision2/controller/execution/native-source-candidates/podcast/tools/promote-friday-events.mjs
- podcast/tools/run-cowork-handoff.mjs：24354B／3695435afb12ce2dd01149bc5bea98a034086e42c6414f86cc204e5c0bad3b79；原full copy=podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/M/revision2/controller/execution/native-source-candidates/podcast/tools/run-cowork-handoff.mjs
- podcast/tools/run-podcast-author-job.mjs：85492B／1b5e12797de8b6072993d2f8fa51edc45526b19e1ba877b7f299a09ac55a7d34；原full copy=podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/M/revision2/controller/execution/native-source-candidates/podcast/tools/run-podcast-author-job.mjs

## 原tests分帳

5個tests變更全hunks在all-5-changed-test-hunks.diff；6個原tests未改/未交付，source-hunk-pins.json逐件保存d340 base OID/bytes/SHA，不能冒作者executed原件。

## 原run原件

- dev1：exit0；78192B stdout／79531cbd3d7965c429eb344532964ede4e8b4dcd1d43d3958cf0b440f16a0505；# tests 325, # suites 0, # pass 325, # fail 0, # cancelled 0, # skipped 0, # todo 0, # duration_ms 1593.605479。
- dev2：exit1；284425B stdout／e8677541c854bfa1189c5f8c383a004a0647cc59f5ca02ca8445e731b80c5a70；# tests 1147, # suites 0, # pass 1146, # fail 1, # cancelled 0, # skipped 0, # todo 0, # duration_ms 228269.149408。
- dev3：exit1；128850B stdout／2c8349a414fcaa29d4a6211a67a96174dcf82bb1a47d6fcfdab054e23c243e40；# tests 504, # suites 0, # pass 503, # fail 1, # cancelled 0, # skipped 0, # todo 0, # duration_ms 90670.400226。
- final：exit1；284371B stdout／c0ba2255a758d948a4dd51ec8e0b213118b89ab675bdca5b9e3261b6f766e324；# tests 1147, # suites 0, # pass 1146, # fail 1, # cancelled 0, # skipped 0, # todo 0, # duration_ms 226928.125285。

47份native證據與16份變更產品/test都在execution/native-inventory.json有exact落點。raw-run-readback.json保真argv/PID/cwd/runtime/UTC/namespace/exit/footer。後續Pi packet尚在製備；這份只是供Root早讀，沒有送Pi。
