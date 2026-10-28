# 研究主線 writer 跨模型覆核（2026-09-26）

Claude Code Opus 5.5 完成獨立 lane 原型；Codex 對照正式 validator、真帳本及負例後，結論是「安全骨架可留，尚未可啟用」。不得把測試通過寫成已能無人值守選股或發行。

## 已接受

- 研究主線應與稿件、圖卡分 lane；CASH 是主動選擇，不可由缺稿或缺資料推定。
- 10/02 選股對應 10/09(Fri) 休市，現行 v2 沒有合法出場窗口；與第 1–4 週正式回顧缺件同時擋在模型呼叫前。日曆怎麼處理待本人裁定。
- 提案與候選池缺 producer，Claude 如實列為 `DECISION_INPUT_REQUIRED`；本輪沒有啟用 launchd、沒有用真模型跑選股。

## Codex 反證與修復

1. 原型看到 index 內有本集 entry，就回 `ALREADY_ISSUED`，沒驗 issuance 實檔，也沒看 commit journal。若程序在更新 index 後崩潰，會誤報完成。已改為先讀 journal（存在時須 `COMMITTED`）並跑完整 checker；補「登記但缺檔」與「journal 停在 WRITTEN」負例。
2. 舊漏發工具不看 v2 日曆，10/03 後可能把應交本人裁決的休市週直接記成 MISSED。已改為用當集官方日曆原始 bytes 驗窗口；缺件或休市均拒寫，寫前再次比對日曆 bytes。補真實 2026 TWSE 休市表負例。
3. 預檢在 registry 切到下一集後可能不再點名上週未登記。已補逾期週偵測；若四週回顧也缺，通知保留回顧優先但明列漏掉的週五集。
4. 原型先花兩次 memo 模型呼叫，再檢查必缺的提案與候選池。已把提案 closed schema 與來源預驗移到任何模型呼叫前；缺件／不合法均 0 次呼叫。這使原型暫時只在已有提案與候選池時能繼續，不冒充自動選股。

## 尚未接受為 production writer

- 已移除「缺提案仍先花兩次 memo」的浪費，但提案與候選池仍沒有 producer；需補上可信的研究→提案接線，不能以目前版本接排程。
- `research-mainline-decision-proposal-v0` 僅在 runner 本地定義，尚未納入策略規格與獨立互審。來源時間只驗到日期層；不可聲稱同日來源在選股前已可得。
- 當集官方日曆檔沒有自動 producer；目前 ep60 尚未註冊，直接 `--check --episode ep60` 先報 registry 缺件。待正式建集後若日曆仍缺，才會報日曆缺件；隔離 fixture 提供真實 bytes 才驗出 10/09 休市。須補 deterministic collector／來源回執，而非人工每週搬檔。
- 兩檔 canonical 寫入仍有短暫中斷窗口。journal 與上面的驗證能防止誤報，但不等於跨檔原子交易。真 launcher 和真排程也未驗。
- 不接受「assembler 現在就能上線」的結論：缺提案、候選池、日曆與正式四週回顧時，它只會 fail-closed；這是安全但不是交付。

## 本輪驗證

`node --test tools/record-research-mainline-missed.test.mjs tools/run-research-mainline-job.test.mjs tools/lib/research-mainline-preflight.test.mjs`：33/33 pass。此計數含新 writer 15、預檢 13、漏發 5；它只證明所列 fixture，不證明模型判斷品質、排程啟用或下週主線已發行。
