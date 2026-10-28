# cowork-workflow 歷史驗收原文（2026-09-08／2026-09-09）

歸檔日期：2026-09-24(Thu)。以下兩節原本是 [cowork-workflow.md](../cowork-workflow.md) 尾端的「目前驗收」與「前次驗收」，為了讓每輪主筆、互審與圖卡讀方法檔時不再重讀這段歷史，整節原封不動搬來；它們是當時的驗收紀錄，不是現行契約。現行規則以 cowork-workflow.md 本文為準。

下方原文保留 byte-for-byte，內文連結仍以 `podcast/` 為根寫成，從本檔直接點會錯位。對應位置：[postclose-cowork-recovery-2026-09-09.md](postclose-cowork-recovery-2026-09-09.md)、[weekly-scorecard-automation-2026-09-08.md](weekly-scorecard-automation-2026-09-08.md)、[friday-replay-2026-09-04.md](friday-replay-2026-09-04.md)、[ep53 本人確認](../ep53/owner-confirmation-2026-09-09.md)。

---

## 目前驗收：2026-09-09(Wed)

- 15:01:02 排程啟動（run_id `20260909T070102Z-62412`）：`collect-editorial-intake` 內兩市配對失敗（「2026-09-09 上市有資料但上櫃沒有」，TPEx highlight 回查無資料）→ 15:01:44 BLOCKED，phase=`editorial-intake-postclose-collect`，exit 1；未產 postclose delta、market-pack、brief。
- 16:34–16:37 Cowork Scheduled（名目 16:30）取得 guard、讀回 brief 缺件，只在 `ep53/cowork/review.md` 留缺件，未產 staged、未在 VM 補料。
- 16:57:50 以未修改的已安裝 trigger（同 LaunchAgent label）重跑（run_id `20260909T085750Z-12759`）：分類 `first-delivery reason=witness-checker-exit-1` → 原料齊 → 16:59:32 witness `RECORDING_DATA_READY_RELEASE_BLOCKED`（recording_lane_exit_code=3）→ 17:02:01 `COWORK_BRIEF_PASS ep53 inputs=107`、receipt `RESEARCH_INPUT_READY`。原料 1m43s、交接 2m29s、全程 4m11s，足以落在 16:00→16:30 或 17:30→18:30 的窗內。今天的 18:30 Cowork 直接讀這份 17:02 的 brief。
- 17:46 Codex 讀完 Claude Round2 GO 後安裝同一 LaunchAgent，source／installed plist SHA 完全一致，`npm run check:post-close-scheduler` PASS；`launchctl print` 真讀回八格（包含週三 15:01／16:00／17:30），未動其他 service。17:46:59 人工 kickstart 讀回 `RETRY_NOOP`，research 107 inputs check PASS，未重抓或覆寫原件，service idle、last exit 0。
- 驗收：`tools/post-close-trigger.test.mjs` 新增同一 fixture 連跑三輪的程序測試（15:01 BLOCKED → 16:00 first-delivery 交付 → 17:30 delivered 只重驗：collector／prepare 若被叫到會覆寫 bytes，bytes 不變才算沒被叫到）、15:01 與 16:00 連續 BLOCKED 後 17:30 仍重收、producer lock 被外部持有時 exit 75 且零副作用、plist 以 python plistlib 真解析（八格、每格只有 Weekday/Hour/Minute、補跑格都在對應 Cowork 時段前）。真 `check-post-close-witness.mjs` 對 trigger 實際寫出的 BLOCKED／RDRRB bytes 分別裁決拒絕／通過。`tools/check-post-close-scheduler.test.mjs` 同步改為八格並拒絕舊六格。
- 17:12 真 Cowork 手動執行重現週三掛載外 canonical 缺檔；修正 producer／consumer 界線後，同一 Cowork 對話於 17:39 接續，17:46:47 實際產出 staged research。相關五套 199 tests、排程／trigger／OS lock 三套 68 tests 均由 Codex 獨立通過；原 107 份輸入不變。
- 18:15:28 Cowork 完成最後三處修正及 writing 重綁；Codex 最終獨立讀回 research／writing check 均 PASS。研究包、廣播稿、標題敘述三檔已經 Codex 與真 Claude Code 反證並由 Cowork 採納；持倉依新增的[本人確認](ep53/owner-confirmation-2026-09-09.md)寫成本週零買賣、南電一股觀察，不改原凍結原料。原生 Artifact 同 ID 已更新、25 週保留，來源 SHA 實算吻合；Cowork 最後一輪 guard 正常釋放。此為 staged 交付完成，未把 EP53 標成已錄。
- 待驗／待補：新增週三 16:00／17:30 首次自然定時實跑（最早 2026-09-16(Wed)），以及 Code 正式接稿的驗收入口。現行工具會把直接採用 canonical／刷新 series state 判為凍結來源漂移，錄前 gate 也仍缺正式檔案；尚未宣稱整條錄製發布流程完成。人工 kickstart、手動 Run now、自然 Scheduled 分開記，不以本地測試代替無人值守驗證。詳見 [本次原因與恢復紀錄](review/postclose-cowork-recovery-2026-09-09.md)。

## 前次驗收：2026-09-08(Tue)

- 程式端：Mac LaunchAgent 已安裝並讀回六個時段，新增週二20:30補跑。2026-09-08(Tue) 18:30 原排程已完成 preclose；21:51 手動觸發更新後的系統工作，對帳單重驗與 preclose 重驗皆成功、exit0。今天EP53圖卡已由真CLI產出，也驗過缺圖補件。首次自然定時出卡仍待下個週二觀測；詳見[本次自動出圖驗收](review/weekly-scorecard-automation-2026-09-08.md)。
- 課綱端：25週排程與新支線已接入實際consumer；EP53 pending state已刷新，`--status`為W01先進封裝1/3、prepared。研究名單讀回十檔台股加AMKR海外參照，未新增任何成交。根 agent 獨立跑課綱／供料六組188測試全過；正式錄音日市場、動能、觀點與稿件仍待2026-09-09(Wed)供應，原生Artifact的新課綱投影仍待下次更新。
- 驗證：週五歷史實跑修正後，十個相關測試檔 **293／293** 通過，含 writer guard 26 個與 trigger 56 個；另有先前16個真程序同時搶寫、只有一個取得的證據。涵蓋來源漂移、冷快取補抓、晚揭露持倉排除、歷史 replay 隔離與 symlink 拒絕。RSS 原件連通／快取可驗，歷史窗零合格文章會列 gap，不能冒充 EP53 正式截點資料。112 個受保護的既有交付／數據檔 SHA 全數不變。
- 集數：EP52 已依官方上架證據標為 published，EP53 是 2026-09-09(Wed)，產業地圖下一站為先進封裝。EP52 上架音檔已轉出待校逐字稿；含片頭廣告，與錄音母帶區分，尚不作逐字／持倉事實的完整驗收。
- Cowork 端：EP52 pilot 互審已收尾；正式 Scheduled 已啟用，Desktop 與 Cowork 雙方讀回 `FOLDERS_STATE_PRESENT`、exact podcast 路徑、UTC cron 與本機授權。2026-09-07(Mon) 14:47 從 UI 手動啟動一次，Codex 讀回實際任務對話：成功讀取本機 registry，辨識 EP53 錄音日為 2026-09-09(Wed)，走非錄音日跳過，未取 guard、未產 review／staged。當時EP53只有 `holdings-source.md`；目前另有preclose與對帳單，但未生成錄音日的Cowork研究brief。完整 task／run 讀回集中於 `ep52/cowork/review.md`。
- 歷史實跑：已重抓 2026-09-04(Fri) 原料，交真正的 Desktop Cowork 產出隔離研究包、廣播稿、標題敘述；Codex 與 Claude Code 的內容反證有實際回覆和修稿，research／writing check 已獨立讀回通過。另實驗出掛載拒絕 unlink，修正後已在 Cowork 成功 release→reacquire。修後最後交付／guard 收尾與證據集中 [週五真資料重播驗收](review/friday-replay-2026-09-04.md)。這是人工歷史流程演練，不改 EP52 原交付，不當選股事前回測或可直接錄音的新一集。
- 下次：名目 2026-09-09(Wed) 16:30；平台先前讀回顯示16:33，屬排程偏移。需要本機的任務執行時 Mac 與 Claude Desktop 須可用；**正式排程無人介入的 EP53 完整交付仍待當日驗證**，不把這次手動歷史實跑當成週三已交稿。
