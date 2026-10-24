# C14 CI 修復 R2 work order

Owner：真 Codex Cloud author；controller 僅派工、回收、驗證。其他工作者同時施工，不回退他人，不動 main、controller 或其他分支。
授權：本人2026-10-24「繼續作業直到完成為止」，舊 NOT_DISPATCHED/0 further 為歷史。
精確依賴：controller seed 9c1f29800005529832313c7e56298110eedaba7b（runtime Hf121923d），本票 branch p3/c14-ci-r2-20261024；真 Cloud env 6ad1968ccfd48191988f35f28ba7b8a8。父已Verify graph generation2026-10-07T03:37:38Z，tools excluded/workflow not_tracked，精確source read/rg fallback，不reindex。

只准修改七個source paths：
- .github/workflows/podcast-ci.yml
- podcast/tools/post-close-trigger.sh
- podcast/tools/post-close-trigger.test.mjs
- podcast/tools/friday-card-scope.test.mjs
- podcast/tools/testlib/friday-future-authority-fixture.mjs
- podcast/tools/testlib/friday-generation-authority-fixture.mjs
- podcast/tools/lib/friday-cards-retry.test.mjs

只准新增永久evidence在 podcast/review/system-completion-2026-10-24/C14-CI/native-author/，約3MiB內。不要碰controller的dispatch/prompt/receipt。讀source及原件不限；source實作必須你真Cloud作者完成。

先讀本repo AGENTS/INDEX及docs/superpowers/plans/2026-10-24-podcast-system-completion-r2.md、podcast/review/system-completion-2026-10-24/progress.md；仔細讀舊 cloud/C14-{friday,operator,fast}-CI-failure-readonly-20261023/REPORT.md與diagnosis.json（都在podcast/review/system-completion-2026-10-23）。逐筆保原assertions，不能以調expected/skip移除失敗。

A Friday：三個synthetic seams仍源於10/02普通交易日，重定10/23卻留當日市場資料。依真producer collect-editorial-intake.mjs / lib/editorial-intake.mjs與真checker重建合法休市fixture：last complete 10/22、preclose cutoff10/22、market pack無10/23、新sessions與postclose市場rows空、before/after10/22、精確confirmedDualMarketClosure recheck。先重建再repin receipt SHA；不能改官方年度calendar bytes、production validator或closure policy。保普通交易日及原目標assertions。future/generation scan重建不得擅稱年度calendar已有臨時休市。lib/friday-cards-retry.test.mjs補真literal dependencies closure-witness.mjs與research-mainline-strategy.mjs完整closure。

B Fast F1：post-close-trigger.test.mjs的isolated copylist同補兩真dependency，保真Node resolver delegation及原99 assertions。
B Fast F2：不能只F1綠就交差。在完整module closure下注入有界真baseline/helper錯誤，用真shell：已consumed brief/staged之既有witness bytes與missing狀態必須保全，invalid/conflict同樣不得被前置BLOCKED覆寫；無collector/model/release/upstream呼叫。原source先於resolve_raw_first_mode呼block_run寫latest，必須修窄前置分類/寫入順序，保誠實terminal diagnosis。先在完整closure、舊shell產具名RED（至少bytes與missing、brief及staged，含原11反例分類）；再新shellGREEN，原assert不得弱化。新增fault tests可留在owned test；證據不只摘要，要原stdout/stderr/exit及state hashes/calls。

C Operator：唯一workflow調placement，Claude writer skill check仍用 python3 podcast/tools/build-desktop-writer-skill.test.py，移至既有非fast required job，正常非optional/noncontinue、失敗必擋。核完整required job/command契約；fast normalized body hash必須精確 a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99。不能修改 native_trust.py/test_native_trust.py/SOURCE/native bundle/M1/歷史API/原assertions/45+50min界線。保four required會員與原commands。可在現有friday-cards安裝步驟後及真contracts之前 placement，先核其完整契約再選。

驗證 Node24.13.1，沿scripts/ci/bootstrap-node-path.sh既有入口（可讀既有evidence找命令）；禁止安裝全dependencies，不改package或lock。focused先：node --test --test-concurrency=1 podcast/tools/post-close-trigger.test.mjs podcast/tools/friday-card-scope.test.mjs podcast/tools/lib/friday-cards-retry.test.mjs；friday完整 npm run -s test:friday-cards（可有既有依賴限制則如實保留）；python3 scripts/friday-operator/test_native_trust.py（先讀既有test入口）；python3 podcast/tools/build-desktop-writer-skill.test.py。長輸出留檔，報尾、counts與SHA。

Done：A三seams真brief/checker通且原下游assertions完成；負例假10/23行情、過舊preclose、缺精確recheck、receipt bytes/SHA drift仍被真gate拒絕。F1原99分支真跑；F2完整closure helper fault RED→GREEN且bytes/missing/calls[]保全。C M1精確、56trust tests真過、skill真跑，本機只證script失敗會原exit非零，native required job執行與阻擋仍由root後續同版CI，不可冒稱本票native CI已驗。提交作者原件：source-pins.json逐pathsha、commands/exit/stdout/stderr、REPORT.md含限制與下一步。不能Cloud再派工、不能其他模型、不能run GitHub CI、merge/push/main/deploy/staging/Notion/正式操作。

Rollback：本票未被採用前只棄用候選diff；不回寫舊證據、不回退共享分支。若任一assert仍失敗保留負件與精確原因，不削弱測試強迫GREEN。

現在在精確seed執行此完整工單，完成source與證據；不只規劃。