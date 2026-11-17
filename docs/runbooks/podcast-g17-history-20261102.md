# G17：歷史原件、策略分帳與舊尺核驗

核對日：2026-11-02(Mon)，Asia/Taipei。Owner：G17 單一歷史原件作者。base 與逐 SHA 收據見同票 `podcast/review/g17-history-2026-11-02/recovery-manifest.json`。本票只限 R18、R19、R21、L6-HISTORICAL-INPUT、L6-ISSUED-AT；沒有查新行情、部署、改歷史 canonical、補發行時間或寫 Drive／Notion。

## R18：#70 的審查結論

審查對象是 draft [PR #70](https://github.com/qw2811569/jcv-podcast/pull/70) `70a4a32afa8110b77261b7e3d0b6dccf9fba4451`，八份唯讀設計材料。本票不 merge #70、不套用它的策略 patch 或 history patch。其 EP46–EP68 共23集 continuity 是盤點，不能當23筆已結算績效。

| 帳 | 現有 producer → consumer | 可成立的結算意義 | 不可混用 |
|---|---|---|---|
| legacy A2/A1 | `discoverCanonicalIssuances` → legacy cache/index → `produceAllDue` → `adaptUnionReceipt`／`produceCanonicalOutcome` → legacy ledger/report | 固定 `q1-a2-live-vs-a1-shadow`，arms 是 `a2_live/a1_shadow`；原凍結 roster、窗口、官方還原報酬與 benchmark 綁來源。`week_void`、`no_divergence`、incomplete 與 informative 必須分帳。 | legacy PASS 不代表 A3/A2 已結算；重跑不得改舊 ledger bytes。 |
| A3/A2 | `discoverCanonicalStrategyCohorts` → `a3-a2-issuance-cache/index`；現有 index 的 `settlement:null` | 已有 prospective cohort 的發行來源與 hash；本版沒有相對應的完整 outcome／ledger consumer。 | 不得把 `a3_live/a2_shadow` 改名餵給 legacy 的 `a2_live/a1_shadow`；無席次或缺結果都不算0%或失敗。 |
| 公開 calls | frozen／published-calls＋forecast-contracts → reveal scan／daily／adjudication → `compute-verdicts` → verdicts／scoring-population／disclosure | 依公開母體及當時契約逐檔開獎；發行、發布、結算是不同事實，來源集與開獎集分開。 | 不拿研究排名當公開 scored roster，也不拿策略 cohort 勝率替代對觀眾的公開命中率。 |

`research-mainline` 另有自己的 issuance／settlement index；CLOSED_POSITIONS、CLOSED_CASH、MISSED_ISSUANCE 是不同狀態，不能合算成同一種績效，也不能補上公開 calls 的 issued_at。

可直接沿用：#70 的八份 audit/design、逐檔 SHA 與分帳規則；現行 legacy validator、原始 raw proof、append-once／CAS／鎖定機制。`strategy-restore.patch` 在本票 base 仍可 apply-check，但只是 scope／缺口揭露，未啟用 A3/A2 結算，沒有任何產品 patch 在本票套上。

另開 implementation 票：A3/A2 固定 arms 的新 outcome/schema、獨立 ledger/report/checker、同鎖 journal／崩潰恢復、完整合法正常流與真正 raw fixture。須分開驗兩套 ledger 的原子性及 retry 上限，不沿用「legacy PASS」當總 PASS。EP60 history 原 bytes 與執行綁定不足前，維持 WITHHELD；本票找到的 raw 只能改善來源可用性，不自動授權回填週行。EP66/68 canonical 和既有入帳 owner 不在本票改寫範圍。

## R21：儲存包完整性與現行尺診斷分開

[issue #11](https://github.com/qw2811569/jcv-podcast/issues/11) 記錄 EP42 凍結帳的鴻海 EP40-2317 為「中」，後續尺記為「失準」。舊帳 5/7=71.4%；issue 當時的新尺比較為4/7=57.1%。後者只是該 issue 的歷史比較紀錄，不能宣稱本輪已完成現行 runner 重算。

本票基線原樣執行現行 `compute-verdicts ep42 --verify`，在比較前先因 EP40-3231 缺 `invalidation authored_by` 停下。舊 population 的 excess 只留兩位、frozen computed 留四位，且 population 沒有 hit_rate_pct；不能補欄位、補授權或改小數位去冒充歷史原件。

`--verify ep42` 的 gating 部分是 `HISTORICAL_FROZEN_INTEGRITY_PASS`：stored-bundle integrity, not recomputation。只驗八份 pinned 原件 SHA，以及 stored verdicts 的母體、兩位小數、strip／hit rate 內部一致性；沒有重演舊尺，也沒有重新推導舊尺下的5/7=71.4%。任一原件缺失、變動或以 symlink 替代即 FAIL；混用寫入旗標也 FAIL。

完整性通過後另以同一支普通 `compute-verdicts ep42` read-only 實跑現行 ruler，沒有 --verify／寫入旗標，因此不遞迴、不修改原件。當前結果明列 `WARN_CURRENT_RULER current_ruler=FAIL(...invalidation 授權不完整...authored_by...) non_gating`；aggregate保留該行，不能把歷史包完整性通過誤認為現行尺已通過。現行 ruler 結果不改變歷史包 gate 的退出碼；其他集仍走原現行 assertions。

八份 pinned 原件、原凍結檔均未變更。這個狹窄 allowlist 是 stored-bundle integrity, not recomputation（儲存包完整性與內部一致性核驗），不是把現行缺件測試 skip，也不是全體 check-all 綠燈；其他卡片／字型／發布 gates 各自保留。

## R19 與 L6：恢復與缺件

逐 SHA 原件位置、Release 資產／entry、raw bytes 驗回及明確缺件全部見 `recovery-manifest.json`。恢復僅寫獨立 evidence CAS；沒有複製完整集數到新工作樹，也沒有覆寫原檔。

EP52／58 的公司基本資料來源已由既有 Release 冷封找回，沿原 pinned-intake → sector board → raw 三段 proof，在禁止 socket.connect 的隔離副本實跑原 company-profile replay suite，46/46 PASS、0 skip。這只驗該公司資料回放鏈，不代表24個歷史 Node fail或所有5個 Python error全已解決。

EP62 已從 `podcast__ep62` 冷封找回 scan、forecast、first-pass、preflight、finalization、frozen-calls、published-calls。scan SHA `07792caf8655783aa76e4e4c7c747269cf1b4e18cbb94b16fb8305d8328c5379`；forecast SHA `fbe369787bf7ba9e9cf7f8dfd45c6c6809152e1cde914137983c469bffc7dc4a`。finalization 的 scan／receipt／first_pass 三個 pin 都吻合。這是該冷封版本的可恢復原件，沒有升格為本輪正式或新發行。

EP60 仍不能恢復完整 history 週行：已存 scan 明記 `history_operation:skipped`；原72個 raw cache ref中18條可精確恢復、54條仍缺，逐項列在 manifest；原 argv、stdout/stderr、成功 upsert receipt、原 history input SHA、原 week_record bytes／SHA 仍未知。找到部分 raw 不等於已找齊、也不等於可精確重演。

## L6-ISSUED-AT：保持未知

EP60 published-calls 的 `issued_at`／`published_at` 都是 null，沒有版本 schema 欄。forecast 是 `forecast-contracts-v2`，`issued_at=2026-10-09T09:03:15.589Z`（程式轉台北為2026-10-09(Fri)17:03:15.589+0800）；frozen-calls 明記2026-10-09(Fri)依已發卡補登記。該值晚於 EP60 slot 2026-10-02(Fri)，而且不是 published-calls 的真發行時間，不能替代。

Drive 找到 EP60 資料夾，但列舉未回原始發行證據；空結果只代表本輪 connector 讀到的範圍。資料夾建立時間、Git commit 時間、冷封 mtime、forecast 的事後生成時間都不能充當真正 issued_at。歷史 Git schema 版本與逐檔 SHA 已列同票 schema 收據；不改 disclosure gate、不補 null、不改原件。下一位 owner 要的是當時發行事件的原生記錄及其 exact bytes／SHA，不是請本人再確認已發卡的事實。

## 驗證與交接

新guard已列入`test:podcast-runtime`及`test:ci`預設清單；focused 新舊測試50/50 PASS、原 company-profile replay46/46 PASS；manifest461檔閉包與兩個隔離安裝樹的真 CLI 驗證PASS，無 node_modules symlink 或主機憑證。Skill authority checker及其28個來源漂移／package測試也PASS；method本文／版本／owner裁示不變，只更新compute-verdicts與新增helper的source pin。CI第2次因漏同步該pin被拒的原負件保留，後續自然CI收據見本票PR。只有真 Claude 對同一 head 的 ACCEPT 才能依 common.md merge commit 合 release；#70 仍不 merge。此 source 改動若日後正式部署會改變核驗行為，因此 `prod_deploy_needed=yes`；本票不部署、不改 timer。所有原負件與未完門維持原 owner。
