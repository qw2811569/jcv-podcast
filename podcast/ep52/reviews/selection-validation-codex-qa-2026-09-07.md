# 選股驗證閉環 · Codex 實測

日期：2026-09-07(Mon)。範圍是本機研究驗證與交接；原公開預測、圖卡、成績不改。

## 研究決策

固定重播 EP40→42 至 EP50→52 六週，不掃參數。全母體 3,742 個事前合格 stock-week，3,734 個結果齊全、810 檔不重複股票；8 筆缺漏逐列保留。

Q3/Q4 原 24 則警告：B 留 13 則，避掉 4 次錯誤警告、刪掉 4 次正確警告；C 留 11 則，避掉 5 次錯誤警告、刪掉 5 次正確警告。兩者淨效用差均為 0，覆蓋率 54.2%／45.8%，本次均不採用為正式規則。Q1、Q2 不因本實驗換尺。

歷史比較不冒充前瞻績效。EP40 三筆 Q2 原契約與存檔結果 profile 不符，排除可比摘要，保留原檔。獨立跑現行 `compute-verdicts.mjs ep<N> --verify`：EP48／50／52 PASS；EP42／44／46 因舊 invalidation 缺 authored_by 而 BLOCK。不得補造當年的主持人授權；六週結果是已存 baseline/verdict 的探索性比較，不是六週裁決重新認證。

## 實際驗證

- 七個測試檔合跑：216／216 PASS。涵蓋 core、freeze、Cowork builder/checker/staged/handoff、post-close trigger。另有 ESLint、`bash -n`、`git diff --check` PASS。
- 額外跑既有 `run-negative-fixtures.mjs`：前 15 個案例通過，之後在 `alignment-source-drift` setup 中斷。該 runner 傳 `.tmp-fixtures/alignment-source-drift` 作 episode，現行 `check-card-source-alignment` 只接受 canonical `ep<N>`，直接 exit 2。本次未改這兩支既有工具；不把此總套件列為 PASS，也不為通過它放寬 episode gate。
- 獨立 reviewer 的四個錯誤探針均已修正並重播：偽造已結算身分、pending 名單漂移、Markdown／JSON 結論不符、UNKNOWN_FEATURE 灌入正式週數。
- 真 EP52：`selection-validation --write/--check/--freeze` PASS；`run-cowork-handoff --episode ep52 --phase research --mode prepare --resume-recording` PASS；獨立 `check-cowork-brief` PASS，51 份可讀 required inputs。當集 full scan 仍為 consumable:false，程式照樣驗其 SHA，Cowork 只承接報告內的凍結特徵。
- EP52 pilot 於 2026-09-07(Mon) 00:32:18 +08:00 凍結，早於觀察窗開市；窗口為 2026-09-07(Mon) 至 2026-09-11(Fri)。反覆驗證不改原凍結時間。EP54 起正式序列；pilot 不混入正式週數。
- 隔離的未來 EP54→56 對照：完整特徵可結算正式 1 週／差異 1 週；缺特徵為 INCOMPLETE_FEATURES、正式 0 週。歷史六週數字保持不變。這是程式測試，沒有產生真實未來行情。
- freeze 先用真 helper 預驗來源再寫公開 snapshot；缺契約不留半成品。第二階段 I/O 失敗使用獨立 shadow freeze 補做，不以 force 重凍公開檔。
- 既有 post-close trigger 在 READY witness 後呼叫 prepare 和 checker；prepare 或 checker 失敗獨立留 BLOCKED，錄音 READY 保留。17:30 retry 不改原 intake／READY witness。
- 實機 `launchctl print gui/<uid>/com.jiucai.podcast.postclose` 成功；已載入 plist 的 ProgramArguments exact 指向本次 script，時段為週三 15:01、週五 15:30／17:30。讀回 runs=0；未聲稱下一次排程已發生，也未 kickstart 舊集。
- 112 份原有受保護檔案 SHA 比對全相同；未發布、未改 Notion、未推送或部署 VM。

## 互審與邊界

已閱讀 Claude 原始 Round 3／4，接受其修正後的數學與固定假說契約，保留來源去重仍驗 SHA 的設計；反駁「stub 通過就能證明真接線完成」，因此補上真 helper 與實際 caller 檢查。完整原始討論位於工作區 `.tmp/selection-validation-closure/discussion.md`。

已收到並完整閱讀 [Claude 最終原始 QA](selection-validation-claude-qa-2026-09-07.md)：獨立跑五個測試檔 202／202 PASS、真報告 check PASS、真 Cowork brief check PASS（51 inputs），對 current 核心 SHA 具名簽核。接受其本機接線與計算的結論；限縮其「兩次讀取不會分岔」措辭：preview 與正式 freeze 是兩次讀取，並非原子交易。併行修改來源／I/O 失敗仍可能讓第二階段 BLOCK，工具會保留公開 snapshot 並提示獨立 shadow 重試，不能宣稱完全沒有這種可能。

Codex 最終簽核：correctness／regression-safety／coverage 在本次本機核心、已測接線與 EP52 真實 readback 範圍均為 10／10；不包含既有總負向 fixture 相容性、未來行情、Cowork 真正生成研究、乾淨 checkout／VM 部署。Claude CLI 本次指定 `CLAUDE_MODEL=sonnet`；未取得可獨立驗證的 exact backend model id，不以 reviewer 自述型號當 runtime 證明。

本機核心 SHA-256：`9fee568f009d252c378b4862928ca5eef0452f19672cb761165e057463935f47`。pilot issuance SHA-256：`16e2d88ade7a645de035ba19808585958c6c380fbdb88be223daa399ece23cfc`。

仍待真實時間與外部交付：觀察週結束、累積正式前瞻樣本、Cowork 實際研究包／腳本。門檻與測試通過都不保證選股勝率提高。部分工具尚在 dirty/untracked worktree；本收據不代表乾淨 checkout／CI／VM 已啟用。
