# 週三／週五 Podcast 交付風險與修法討論

日期：2026-09-14(Mon)。範圍：Code 與 Claude Code 讀程式、交叉反證及隔離測試。此輪沒有更動 production 程式、排程、EP54、registry 或 Notion；也不是自然排程驗收。

討論原文：工作區 `.tmp/podcast-readiness-20260914/review.md`。Claude 使用實際 `launch-claude.sh --local`，預設模型因額度拒絕，後改 Sonnet 完成逐輪覆核；沒有把其他模型冒充 Claude。

## 優先順序

### 1. 同一份稿被新舊門檻互相擋住

`check-ep-deliverables.mjs` 的固定開場仍要求「各位好」，現行口吻要求「大家好」，且 style gate 禁「各位好」。完整性檢查由 `ep-deliverables.check-all.mjs` 呼叫。`check-recording-ready.mjs:618` 叫的是 lint，不是這支完整性檢查；兩條路徑不能混稱。

此外，`cowork-workflow.md` 5a 及 `build-cowork-brief.mjs` 真正生成的讀序仍要求用上集實錄決定本集開場，與已綁 `pre-write-transcript-review.md` 的「只觀察、不預測；固定招呼＋主命題；生活切入由本人臨場決定」衝突。`episode-workflow.md` 尚留口播免責與45秒指示；免責程式已依新裁定改好，舊文字仍需清理。

方案：Code 維護的流程文字、生成讀序及 gate 對齊現行已綁口吻規範，保留歷史稿件；不重改 Cowork 所屬詞庫。驗收需跨週三／週五、research／writing，不能只 grep 文件。

### 2. 圖卡完成後，研究改版卻繼續回報已驗收

`run-podcast-card-job.mjs` 的成功捷徑只比 research brief 自身與卡檔指紋。research-pack 改了、brief 沒改時，未重跑來源與卡面檢查便返回 `ALREADY_VERIFIED`。

方案：記錄圖卡實際依賴的來源、研究與採用主張版本；成功捷徑仍廉價重驗。資料有變只處理受影響卡組，不能把整個 staged 目錄納入，讓 Cowork 每次口吻改稿都觸發重製。最後審稿者若改圖，另一方須確認最後版本，不能沿用舊簽核。完整來源清單及回歸測試須在實作時確定。

### 3. Cowork 交稿與主持人拿到可錄版本之間，仍缺自動接手

`run-cowork-handoff.mjs` 的 `SELF_REVIEWED_DRAFT` 明確不代表 Code 互審、可錄或 Notion 已交付。現有排程沒有證明會自動完成最後一段。

不能誤用現有工具：`promote-draft.mjs` 只升格三類行情 JSON，`sync-transcript-to-notion.mjs` 是錄後逐字稿替換，均非錄前稿／標題／描述的一站式交付器。

方案：沿既有狀態收據接可續跑 consumer：合格 staged → 實質互審 → 正式版本採用 → 錄前驗收 → Notion 同頁同步及讀回。不增作者鎖；内容分歧回到主筆整合。Notion 暫時失敗不得觸發重新抓料或整稿重寫；保留本機可錄版並重試同步。使用者修改需保留。consumer 未實作與驗收前，人工接手只是保底，不能稱全自動。

### 4. 已有補跑，仍需承認外部失敗風險

資料排程已有有限次補跑、本機通知與日志，不能說沒有重試；也不該用無限重試處理所有失敗。最後一次失敗仍可能讓 Cowork 缺原料。需要可確認接收的責任與截止處理，光多寫兩個日志欄位不等於有人接手。

凍結資料被消費後不可偷換；原料、寫稿、圖卡、Notion 應分階段復原。實際 Mac 喚醒/授權、網路、供應端、模型額度及原生 Cowork Scheduled 都是自然執行需觀察的風險。這輪未 live 讀取原生 Cowork Scheduled 配置，不能以本機 plist 代證。

### 5. 集數延續要以實際發布核對

EP54 registry 仍 in_production，EP55 的只讀初始化結果取 ep53 為 previous_published_episode。保留未完成集是正確行為；要核實 EP54 是否已真發布才可更新。`mark-published.mjs` 封存 IG published-calls，不是 podcast registry 發布器。跳過週三直接要求初始化週五被擋，不能算週五本身壞掉。

## 已跑證據

工作區根目錄執行：

```text
node --test docs/self-media/podcast/tools/run-podcast-card-job.test.mjs
tests 11 / pass 11 / fail 0

node .tmp/podcast-readiness-20260914/card-noop-probe.mjs
fixture_only: true
first: CARDS_VERIFIED
after_research_changed: ALREADY_VERIFIED
checkerCalls: 0

node .tmp/podcast-readiness-20260914/greeting-gate-probe.mjs
大家好：structure「✗ draft 缺固定開場詞」；style exit 0
各位好：structure「✓ draft 固定開場詞」；style exit 1，owner-rejected-phrase
```

卡測試的模型/gate 為 stub，只證明 runner 的漏驗分支。開場探針為不完整 episode，只比較固定開場這一條，沒有宣稱整集驗收通過。兩支探針的暫時 fixture 已各自清理，正式稿件未修改。

## 變更順序與未完成界線

- 週三前優先：口吻/gate 矛盾、圖卡失效判定；逐項實作後補正負例及互審，當前仍未修。
- 最後交付 consumer：確認上述方向後實作與驗證，未完成前明列人工接手，不承諾無人值守必定交稿。
- A 裁決檔綁定、C 熟的研究包：維持等 2026-09-16(Wed) 首次無人值守實際證據後再實作的約定；若該輪失敗，先辨認原因，不把日期到了當成驗收完成。
- 本次沒有系統 10/10 或「一定不中斷」的宣稱。互審共識只涵蓋問題判定、修法方向與測試界線。

## 同日後續修復

本人授權修復後，口吻／範本、圖卡版本驗收與Code錄前交付consumer已實作並經Claude互審。上文保留討論當時的狀態；最新程式、測試與未驗界線見 [修復驗收紀錄](podcast-runtime-repair-2026-09-14/README.md)。
