# P3 GitHub／CI 接續與平行 preflight 工單

唯讀稽核：2026-10-26；各次實際 UTC 時間見 `ci-readback/*.json`。Owner：Root；本文件作者只查原件，沒有改產品／workflow、派 Cloud／CI、操作 VM／controller／HOLD。現用工程正本仍是 R2 `progress.md`，本文件不重置舊票額度。

## 當前原件

- R2 physical：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024`；branch `p3/system-completion-r2-20261024`；HEAD `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。遠端 branch 同 SHA。
- R2 已含 accepted C08、S1、C04/C05、C14、portable pixel decoder 等 source commits；整體仍缺後續正常流程接受與整合。GitHub 針對此 branch 的 PR 搜尋空，全部 events Actions runs=0，該 HEAD check-runs=0／combined statuses 空。不能借 PR32 `f121923d` 的 CI 當 R2 結果。
- repo `qw2811569/jcv-podcast` 是 private；default `migration/podcast-standalone-20261007`。目前 repo runners=0、queued runs=0、in_progress runs=0；這符合 ephemeral 無工作狀態，不構成 VM 故障證據。
- branch metadata `protected:false`；R2/default protection 及 rulesets API 均 403，明示 private repository 方案不支援。不得宣稱 GitHub 已強制 required checks；本輪先由 Root 維持原審查／四 job 門，不自行升級方案或改公開。
- `actions/permissions`：enabled=true／allowed_actions=all。`CI_HOSTED_AVAILABLE` repo variable 404，原 workflow 仍選 self-hosted。兩個 billing usage 入口均404，hosted 本月可用額度未知；不能把允許 Actions 當成能啟 hosted runner。
- GitHub API 原件保於同目錄 `ci-readback/`；`source-workflows.json` 核七個 workflow／controller source 與 HEAD bytes exact。

## 原四 job 的真平行能力

`.github/workflows/podcast-ci.yml` 含 `fast`、`friday-cards`、`bug45`，無 needs；另 `.github/workflows/friday-operator-ci.yml` 含 `friday-operator`。四者都可同時排隊，但既有 P3 lane 只有一個 `jcv-p3-ci-runner.service`，Runner.Listener `run --once`；guest／wake 會保留活躍 own worker、不啟第二個。`docs/ops/ci-p3.md` 明定 P2/P3/P4 各一 job，並非 P3 四 slot。

四 job 各 GitHub timeout45min、native unit50min。operator 另外精確核 `jcvp3ci`／systemd unit／credential drop，不能搬到 hosted 或 P1/P2/P4 lane 代證。增加 YAML max-parallel 或重派四次不會多出 runner。本票不修改 VM、controller、labels、原 M1、SOURCE28、required commands 或既有四 job。

## 可交 Codex Cloud 的單一互斥工單：supplemental hosted preflight

**目的：**Cloud 各施工單位的候選合到同一批 source 後，以三個 GitHub hosted job 提早並行找回歸；縮短等待單一 P3 native runner 才發現問題的時間。最終同一整合版仍跑原四 required jobs／checkout witness／native receipts。

**Owner／唯一 write allowlist：**`.github/workflows/podcast-desktop-preflight.yml`。既有 workflow、package、test、controller、runtime manifest 只讀。不同 source owner 可繼續施工；這位作者不得改它們或再派模型。

**起點：**Root 指定的最新 accepted integration commit；本稽核可核起點是 `84ee22d7`。若 Root 尚未採後續 source，工單不得把 unaccepted 候選當 accepted。作者交完整 diff／實際 commit，不用本機完整工作樹副本。

**設計：**

1. 名稱明示 `podcast-desktop-preflight`／supplemental。push 只限 Root 具名的 `p3/desktop-*`／`review/desktop-*` feature branches，paths 限 tools/tests/package 與自身 workflow；可留 `pull_request` 與 `workflow_dispatch`。新 workflow 尚未在 default 時，不把 workflow_dispatch API 一定可用作前提；feature push 是首次真執行入口。
2. 固定三 job，`runs-on: ubuntu-latest`，無 needs、無 condition 跳過、無 continue-on-error。若用 matrix，fail-fast=false、max-parallel=3；三 job 各 timeout15min。concurrency group 必須用獨立 preflight prefix，不能取消原 `podcast-ci-*` 群組。
3. 採 repo 現有 `actions/checkout@v4`（fetch-depth1／persist-credentials:false）、`actions/setup-node@v4`（24.13.1）、`actions/setup-python@v5`（3.12）。`npm ci --ignore-scripts --no-audit --no-fund`；不加新第三方 action、provider token、部署、Notion／Drive／通知寫入。
4. 每 job 先印 GitHub head／實際 checkout SHA、Node/Python 版本，驗 checkout 是本 run subject；測試最後真 exit 必須傳回。GitHub logs 保完整輸出，不能 pipe 掩蓋 exit。無需呼叫原 native runner-readback；hosted 結果必須標 supplemental，不能產 native PASS。
5. 三組具名初始 suite（Root 要在最終 source 重新核 exact filenames，新增核心測試由該 owner 封版後再列入，不能用 glob 或缺檔跳過）：

| Job | 現有具名起點命令 |
|---|---|
| calendar | `node --test --test-concurrency=1 podcast/tools/prepare-research-mainline-calendar.test.mjs podcast/tools/record-research-mainline-missed.test.mjs podcast/tools/lib/prior-debt-context.test.mjs` |
| desktop | `node --test --test-concurrency=1 podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/lib/author-resume-authority.test.mjs podcast/tools/ep65-writer-cap.test.mjs podcast/tools/ep65-writer-stream.test.mjs podcast/tools/ep65-writer-recovery.test.mjs` |
| receipts | `node --test --test-concurrency=1 podcast/tools/run-cowork-handoff.test.mjs podcast/tools/run-podcast-inbox-job.test.mjs podcast/tools/cowork-receipt-freshness.test.mjs podcast/tools/lib/cowork-handoff-receipt.test.mjs` |

這些是可在 Git84 查到的既有 tests，這次沒有執行，不宣稱它們已證明新 global grant／fullK2／normal chain。import test 檔可能連帶註冊其他 cases；保完整 footer，不把三 job 數相加叫 unique。

**作者命令與封版：**由 Root 在真派送前核原額度，明列本新 workflow 工單的 bounded dev 與 final 命令；作者不自行重置其他 source 票額度。開工先讀 source fixture/import closure，靜態解析 workflow；禁止為過 hosted 改弱測試、加 wrapper force GREEN。交封版 diff、檔案 SHA 與新 workflow source 說明。

**Root 真啟動／Done：**接受 workflow source 後推至具名 feature branch，先查自動 run，最多一個同版初次 trial；不改 billing 或 CI_HOSTED_AVAILABLE。記 run ID、head SHA、三 job ID、labels、實際 hosted runner、started/completed、footer與 exit。必須實際看到至少兩 job 執行區間重疊，才可叫已平行。quota／billing 拒絕或未啟動保原，hosted 能力 PENDING/UNAVAILABLE，不自動連發、不借 native／Cloud 測試代 hosted 成功。

**退件：**改原 required4/M1、hosted 偽裝 native、少必跑命令、缺檔 skip、吞 exit、無真 run/job、沒有重疊卻聲稱平行。回退只移除新 supplemental workflow，不改其他 source 或舊 negative receipts。

## Root 的 GitHub 收尾順序

1. 正常流程與 desktop source 經既定三方審查後，精確整合 accepted delta，固定最終 H2/tree；原 main dirty/runtime 原件保全，runtime closure／pins 依實際新 source 更新。
2. 在 GitHub 建具名 Draft PR，base 明列 stacked 關係（現 R2 是 PR32 source 的後續，勿擅自把未合前層當 default）。PR body 重寫成最終行為、仍缺門、原件與回退；後續補真審查結論，不偽造人類帳號 review。
3. 先查 PR 自動 runs；四 required 已觸發就不再 dispatch。若只缺某 workflow，才對固定同 H2 的 branch 使用原 `podcast-ci.yml`／`friday-operator-ci.yml` dispatch。不要混舊 run、不同 SHA、不同 merge tree 的綠燈。
4. 四 job 各記 run/attempt/job/runner/head／實際 checkout tree，完整 logs、真正 suite footer、完整 source witness consumer、runner cleanup 後續原件。全部完成前維持 Draft/nativeAllowed:false/formal:false。
5. Root 依既有門完成 same-tree/native/staging／手機／自然觸發，更新原73帳與看板，再依實際授權處理 ready／merge／部署；原 EP66 review 實物與既有發布事實另帳。

目前缺的是 R2 PR／最終同版 CI 和 normal/desktop 源接受，不需要先重寫原 required workflow。未發現需要無證據擴建 runner 才能執行原四 job 的必要性；hosted supplemental 若可用，負責提早平行驗源，原生最終四 job 仍用原 lane。
