# PR #117 第三輪：s2tw 與失敗基準對照

開發機 jcv-code-dev；shared-context PASS revision 123。沿 `96d08a8` 續作；基準為 `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`。本輪只處理 Claude [兩項審查](https://github.com/qw2811569/jcv-podcast/pull/117#issuecomment-6679029675)。

## ASR 轉換

兩個引擎改為 `s2tw`。在開發既有 venv 實測 lock 指定的 `opencc-python-reimplemented==0.1.7`：兩個引擎各自的 SRT／文字輸出都通過「设备、消息、数据、脚本、声明、调度 → 設備、消息、數據、腳本、聲明、調度」及「记忆体、软体、资料中心 → 記憶體、軟體、資料中心」。辨識器用 fixture，OpenCC 用真套件；不需要下載模型或碰舊集。記憶體內切回 `s2twp` 後兩個測試都失敗，證明測試能抓到舊行為。正式機本輪未連線，只證明 lock 同版本支援。

`git grep` 核對程式、測試、fixture、pin：現行執行入口只有 vendor engine 與 MLX；wrapper 沿用 vendor。未找到依賴 s2twp 換詞的現行測試／fixture。`SOURCE.json`／`source-provenance.json` 是原始搬入來源紀錄，非現行 runtime pin，保留原件。runtime manifest 467 列由 Python hashlib 逐檔重算，恰好三檔更新，closure PASS、0 筆 hash 不符；manifest-only 3/3 通過。未改 CONVERSIONS、asr-fixes 舊集區段或重建舊成品。

指令已說明：新 SRT 用 s2tw；conversion 白名單只留給舊 SRT，不擴為同義詞替換；服務器／網絡可用一般 word 修為伺服器／網路。新增兩個測試納入 CI，明裝 0.1.7，CI 不跳過轉換測試；未安裝選用 ASR 套件的一般開發 Python 則明確 skip。

## 基準方法與界線

指定位置 `pilot/baseline-2f7dde62/` 由 `git archive 2f7dde62532a54758a7dd4c31fc6d61fd06f42a7` 解出（約 733 MiB），未動主工作樹。為讓原測試的 `git ls-files` 有正確資料，archive 內建立獨立 Git index，以 `git read-tree 2f7dde62532a54758a7dd4c31fc6d61fd06f42a7` 載入原樹；物件唯讀沿既有 object store，tracked diff exit 0。node_modules 僅連到既有安裝，兩邊使用同一 Node v24.13.1／Python 3.12。

只跑 30 筆所屬的 11 個 Node 檔（兩邊各 107 個 testcases），以及 5 個精確 Python test IDs；Node 使用 `--test-concurrency=1 --test-reporter=junit`。沒有跑整棵 baseline npm suite。完整命令、逐筆錯誤、log SHA 及私人路徑見 [round3-verification.json](round3-verification.json)。

結果：28 筆 Node＋5 個 Python 基準也失敗；inventory 是 PR 第一輪漏登，已在 96d08a8 補齊，本輪基準與 PR 都 PASS；原 stdio timeout 本輪兩邊 PASS，追加基準 12 次並行測試也 PASS。stdio 測試及 client 與基準逐 bytes 相同，但原負載 timeout **未重現**，不冒稱基準實跑也曾 timeout。當前可重現的本 PR 新增失敗為 0。

初次 archive 未建 index，造成三個掃描 0 檔的無效結果；初次 Python ID 重複接上方法名，造成 loader error。兩類無效 log 原件均保留、未納入本表，已修正測試執行方式重跑。

| ID | 測試（Node 檔名見 JSON） | 基準 | 本 PR | 判定 |
|---|---|---|---|---|
| N01 | podcast/tools/biaotai-legacy-comparison.test.mjs | FAIL | FAIL | 基準也失敗 |
| N02 | stored v3 checker 要將 row.name exact 綁定 locked source snapshot | FAIL | FAIL | 基準也失敗 |
| N03 | podcast/tools/ep62-reselection.test.mjs | FAIL | FAIL | 基準也失敗 |
| N04 | global frozen policy 用 prior published scope 與 baseline verdict 驗證，且不改寫 policy | FAIL | FAIL | 基準也失敗 |
| N05 | 第一手發布帳推導出 ④ 的 10 發布／8 開獎／2 pending 與四集 opened pairs | FAIL | FAIL | 基準也失敗 |
| N06 | 舊 4/1/3/1/2 + 致茂／健策 payload 會被 CLI gate 擋下 | FAIL | FAIL | 基準也失敗 |
| N07 | ④ 有入席但卡面缺 disclosure 會紅，放入同一句才綠 | FAIL | FAIL | 基準也失敗 |
| N08 | EP62 frozen formal source validation matches pre-R065 result without rewriting any history | FAIL | FAIL | 基準也失敗 |
| N09 | new policies route by episode and old frozen EP62 needs no extra binding | FAIL | FAIL | 基準也失敗 |
| N10 | R065 policy before EP64 and old policy after EP64 fail closed | FAIL | FAIL | 基準也失敗 |
| N11 | R15／R16 H1：tools 下每個程式檔都分類過；找上一個週五的模組都用唯一 resolver 且有行為 witness | PASS | PASS | 本 PR 曾引入，96d08a8 已修；兩邊現皆通過 |
| N12 | 只從 gen-sector-card 寫出的卡片根節點讀定調模式 | FAIL | FAIL | 基準也失敗 |
| N13 | server exit and timeout reject pending calls without hanging a worker | PASS | PASS | 原 timeout 未重現；兩邊通過，無可重現新增失敗 |
| N14 | formal Q3 total-return excess, exact ±2pp ties, large-hit utility +1 | FAIL | FAIL | 基準也失敗 |
| N15 | score agrees with actual live Q3 mechanical verdicts, without changing the original cohort | FAIL | FAIL | 基準也失敗 |
| N16 | EP62 prospective registration: all three shadow arms Hua Xing + GlobalWafers; Friday holiday baseline stays Thursday | FAIL | FAIL | 基準也失敗 |
| N17 | deadline is actual clock: first issue at Monday 09:00 blocked; invalid clock/date/episode fail | FAIL | FAIL | 基準也失敗 |
| N18 | scan/policy/finalization/previous-week drift fail before writes; no live release changes | FAIL | FAIL | 基準也失敗 |
| N19 | publication-only metadata can advance, roster changes cannot; orphan index recovers original issuance | FAIL | FAIL | 基準也失敗 |
| N20 | live observation window uses first/last official trading session, including Monday closure | FAIL | FAIL | 基準也失敗 |
| N21 | report exposes missed Friday, issuance without index, and settlement without ledger; no selective hidden denominator | FAIL | FAIL | 基準也失敗 |
| N22 | NOT_DUE makes zero requests/writes; complete paired settlement is append-only and report has no auto-promotion | FAIL | FAIL | 基準也失敗 |
| N23 | incomplete/wrong-year/nonfinite outcomes and failed collector return errors without ledger append | FAIL | FAIL | 基準也失敗 |
| N24 | production verifier requires actual pinned raw, not just internally consistent contract/hash strings | FAIL | FAIL | 基準也失敗 |
| N25 | settlement orphan recovers, outcome and ledger tampering cannot be hidden by report | FAIL | FAIL | 基準也失敗 |
| N26 | empty report is pending, symlink output rejected, CLI fails clearly | FAIL | FAIL | 基準也失敗 |
| N27 | tracked raw manifest derives exact closure and replays official prices without cache/network | FAIL | FAIL | 基準也失敗 |
| N28 | manifest absent, omitted row, extra row, bytes mismatch and corrupt JSON all fail closed | FAIL | FAIL | 基準也失敗 |
| N29 | missing/tampered/symlink official raw and changed artifact cannot pass | FAIL | FAIL | 基準也失敗 |
| N30 | --all entry enforces manifest before registry/state: absent manifest is a real CLI failure | FAIL | FAIL | 基準也失敗 |
| P01 | test_biaotai_company_profile_replay.ClosedFridayPinnedIntakeTests.test_ep58_holiday_slot_uses_prior_actual_session_without_lookahead | ERROR | ERROR | 基準也失敗 |
| P02 | test_biaotai_company_profile_replay.RealEp52ObservationReplayTests.test_company_maps_come_from_the_replay_with_zero_network | ERROR | ERROR | 基準也失敗 |
| P03 | test_biaotai_company_profile_replay.RealEp52ObservationReplayTests.test_pinned_chain_reproduces_the_observed_master | ERROR | ERROR | 基準也失敗 |
| P04 | test_biaotai_company_profile_replay.RealEp52ObservationReplayTests.test_receipts_never_present_the_replay_as_a_live_same_day_source | ERROR | ERROR | 基準也失敗 |
| P05 | test_biaotai_r065.R065Tests.test_ep62_readonly_demo_has_one_q2_without_capacity_block | ERROR | ERROR | 基準也失敗 |

基準負件是缺 EP61／62 成品、content-addressed raw 與舊 EP60 issued_at 格式；保留原 gate 與負件，沒有為了全綠補造舊資料。

## 本輪驗證

OpenCC 兩引擎 2/2；舊設定負控制 2/2 拒絕；correction／builder／projection／boundary 84/84；postrecord Python、manifest-only、CI guard 與 workflow/inventory 結果見 JSON 的 checks。GitHub exact head CI 以 PR checks 為準；仍需 Claude L3 同 head 覆核，不把本機結果當正式驗收。

本輪沒有新增模型呼叫；input／cached／output tokens 及費用無帳務來源，unknown。未連正式機、未部署／merge／force push、未寫 Notion／Drive、未改排程及受保護舊集目錄。
