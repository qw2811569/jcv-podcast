# R063：③價格／前週方向遞補 shadow v1

獨立身分 `q3-confirmation-refill-shadow-v1`，政策為 `q3-confirmation-shadow-policy-v1.json`。自 EP62 起前瞻並跑 live／A／B／C，8–12 個完整週；不上卡、不改 scanner、live 政策或既有 experiment。研究 memo 中的歷史回測不計入本實驗週數。

從 podcast 目錄執行：

```sh
node tools/q3-confirmation-shadow.mjs issue --episode ep62
node tools/q3-confirmation-shadow.mjs settle --episode ep62
node tools/q3-confirmation-shadow.mjs report
node --test tools/q3-confirmation-shadow.test.mjs
```

`issue` 讀取 selection-finalization SHA 已鎖定的本週掃描、上一個週五的掃描、正式兩席與原開獎契約。A 用本週 `metrics.adjusted_return_pct <= 0` 且 `excess_pct_points <= 0`；B 用上一個週五掃描的 `excess_pct_points >= 0`；C 取交集。前週以 registry 的七天前 Friday slot 決定，不使用可能過期的 `history.previous_week_end`。EP60 前週掃描原件的 preflight 為 `PENDING`，此歷史狀態會保留；它只供前週 feature，不冒充 EP60 finalization PASS。

候選池以本週 `quadrant_34_raw_rankings.flow_out` 中原 eligibility／cooldown 結果為準，不重新計算资格或排序。各臂先保留符合條件的 live 席，再按 `original_rank` 補符合者；不足兩席時，用尚未選入的最高順位不合格者補滿，記 `condition_failed: true`。缺值／非有限值不合格。原 eligible 池本身少於兩檔則拒絕 shadow，不跨池補股。

第一次發行只能在 `window.start` 當日 Asia/Taipei 09:00 前；CLI 用實際 wall clock，不接受指定回溯日期。觀察窗依當集既有 `research-mainline-trading-calendar-<選股日>.json` 官方年度日曆重算下一週第一／最後交易日，週一休市也可登記；該日曆列入 source SHA。每集新增 immutable `q3-confirmation-shadow-issuance.json` 和 `q3-confirmation-shadow-population.json`；index 為 `data/strategy-evaluation/q3-confirmation-shadow-index.jsonl`。exclusive 建檔、同目錄暫存檔先 fsync 再 link；index 只 append。重跑重新驗 scan／policy SHA、名單、完整 Q3 契約與 profile projection，不改發行時間。published-calls／forecast-contracts 的時間、發布 metadata 可以推進，正式③兩席、開獎窗、門檻與契約不能改動；首次讀到的整檔 SHA 與四份工具實作 SHA 仍留在 issuance 稽核。中斷留下的原發行檔可由同一 `issue` 修復缺少的 index；不得重新發行或倒填。

`settle` 在凍結觀察窗末日 13:30 前回 `NOT_DUE`，不抓行情、不新增 outcome／ledger。到期後，缺 outcome 時呼叫既有 `collect-reveal-scan.mjs`：在 P3 自己的暫存目錄生成獨立 exact 聯集母體與 lock，官方 raw／cache 仍落在 P3 原入口，不寫 live 的 definition-lock、reveal 或 verdict。已存在的 outcome 只讀回驗證；停牌、官方缺料、公司行動缺證或任一數值非有限都拒絕整週結算。

結算先用 producer 的 `validateRevealScanContract` 重播 content-addressed raw，包括雙市場交易日、公司行動與加權報酬指數，再按凍結 live ③ profile 與相同 threshold grammar 計分：超額小於 −2pp 中、−2～+2pp 平手、超過 +2pp 失準；大中仍計 +1。最大失準幅度為失準股票的正超額 pp（不是減去 2pp）；沒有失準記 null，審核比較時視為零。指標是警語效用，不是放空損益。各臂全兩席到齊才記 immutable per-episode `q3-confirmation-shadow-settlement.json`／`q3-confirmation-shadow-outcome.json`／`q3-confirmation-shadow-raw-manifest.json`，再 append 獨立 ledger。raw manifest 逐檔列出這週必須保留的 SHA，並由 settlement 綁定；清理不得刪其原料。raw 目前仍為 local-only，manifest 不代表 CAS／durable backup 已完成；搬機需連同原料另作有回執的交付。缺 ledger 的原 settlement 同樣可重跑修復，不會重新抓數或改評。

`report` 唯讀重新驗 index、issuance、outcome 原料與 settlement；僅完整配對週計入效用／命中率／最大失準。另列 registry 從 EP62 起每個 Friday，明示 `MISSED_ISSUANCE`、有發行檔但缺 index 的 `ORPHAN_ISSUANCE`、有結算檔但缺 ledger 的 `ORPHAN_SETTLEMENT` 與待登記／待結算狀態，漏週不得從畫面消失；report 不自動補登。命中率分母為中＋失準，平手另列；所有席次與 `condition_failed` 都保留。數值達到 ≥8 週、配對效用嚴格優於 live 且最大失準不更差，只標 `review_ready`；永遠 `DO_NOT_PROMOTE`，仍須 Codex／Claude 的績效複審及新本人裁示。至第 12 完整週輸出 `review_due: true`；失败封存，已登記 cohort 不重評。任一原件壞掉則 fail-closed，不列半份績效。

任一錯誤以 `SHADOW_FAILED` 明確回 exit 2。這個 CLI 未接 release lane；若另案接線，必須捕捉其退出碼／原訊息及 alert receipt，不能把 shadow 失敗加入 live release 的 fatal gate。沒有新增 timer，也沒有自然排程驗收。programmatic `collector`／`rawVerifier` 僅供離線 fixture 注入，CLI 沒有略過 raw 驗證或改 clock 的旗標。

建議接點與排程、EP62 原生發行與本輪測試／Claude 複審見 `review/q3-confirmation-shadow-r063-2026-10-11/handoff.md`。
