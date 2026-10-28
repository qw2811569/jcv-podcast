# Round3 Claude 獨立反證 — run-podcast-delivery-job 及 Notion 交付鏈

範圍：`run-podcast-delivery-job.mjs`、`lib/notion-stdio-client.mjs`、`lib/notion-recording-delivery.mjs`、`run-podcast-production-tick.mjs`、`podcast-card-trigger.sh`＋對應 test。只讀原件＋隔離複製測試，未編輯任何 production 檔，未 commit/push/Notion/改排程/叫其他模型。

## 前置說明：round2 產物找不到

`.tmp/podcast-repair-20260914/claude-round2-result.md` 不存在（目錄裡只有 `claude-delivery-review.md`／`claude-review-round2.md`／`claude-voice.md`／`review.md`，沒有這個檔名），所以沒東西可另存。旁證：round2 brief 要求修的 `check-ep-deliverables.test.mjs` 5 個 `segment_contract` fail，我實跑現在是 31/31 全過，代表 round2 的內容確實有落地，只是文字交付檔遺失或存到別處了，不是我杜撰。

**另外一個誠實提醒**：審查途中 production 檔案被其他 agent 即時改動（`run-podcast-delivery-job.mjs`／`notion-recording-delivery.mjs` mtime 從 12:37-12:43 變成 12:49-12:52），中途重讀過一次確認結論仍成立。下面結論綁的是重讀後的最新 bytes，不是我一開始讀到的版本。

## 真 bug（可重現，已用隔離測試證明）

**`check-recording-ready.mjs` 的 mtime 編輯時序 gate 被 `adoptDelivery` 的單一同步迴圈寫入結構性打穿，`inspectEditorialOrder`（`check-recording-ready.mjs:471-544`）永遠測不出「研究是補寫的」。**

`check-recording-ready.mjs` 靠檔案 mtime 前後順序驗證編輯流程真的發生過：research-claude/codex 要早於 editorial-debate，debate 要早於 editorial-thesis，thesis 要早於 audience-brief/research/rundown/draft.md（見 `check-recording-ready.mjs:519-543`）。但 `run-podcast-delivery-job.mjs` 的 `adoptDelivery()`（run-podcast-delivery-job.mjs:85-95）是在**同一個同步 for 迴圈**裡，用 `atomic()`（write+rename）依序把 `SUPPORT` 陣列（`research-claude.md, research-codex.md, editorial-debate.md, editorial-thesis.md, audience-brief.json, rundown.md, script-focus-contract.json`）再接 `COPIES`（含 `draft.md`）一次寫完。這代表：只要這些檔案是這次 delivery job 第一次生成（`before === null`，也就是 Round2 brief 講的「缺研究」情境），它們的 mtime 會落在同一個當下、彼此差幾百微秒——而且順序剛好等於陣列宣告順序，跟真實研究有沒有發生完全無關。

**已用真程式（不是重寫邏輯，是直接 import 原始 `deliveryProposal`/`adoptDelivery`/`checkRecordingReady`）隔離重現**：

```
node .tmp/podcast-repair-20260914/repro/mtime-fake-sequence.mjs
```

情境：Cowork 稿件已 staged，`research-claude.md`／`research-codex.md`／`editorial-debate.md`／`editorial-thesis.md` 這集從沒存在過（canonical 全是 `before=null`），`editorial-debate.md`／`editorial-thesis.md` 內容我故意寫成「（無實質辯論，純為滿足字數門檻而生成的填充內容）」這種明顯是事後湊字數的填充文字（滿足 `EDITORIAL_RESEARCH_FILES` 的 `minChars`）。跑完 `adoptDelivery` 後直接呼叫真正的 `checkRecordingReady`：

```
checkRecordingReady overall passed= BLOCKED total issues= 5
editorial-order-specific issues: []
```

`inspectEditorialOrder` 相關的字串（「必須在…前完成」「…前選定」「後重新研究」「前獨立完成」）一條都沒有——即使 debate/thesis 明擺著是填充內容、毫無真實審議，時序 gate 也認為「一切正常」。這正是 round2 brief 明確點名的風險（「不得touch/偽造mtime」那句 prompt 只能管住 Claude/Codex 不主動改 mtime，但 `adoptDelivery` 自己的批次寫入邏輯本身就會製造出一條「看起來合理」的假時序，不需要任何一方刻意造假）。

**這不是「模型會不會誠實」的問題，是這條 gate 對「這次 delivery job 首次一次補齊全部缺件」這個正常路徑結構性失效**——只要是同一次 `adoptDelivery` 呼叫裡新建的檔案，順序保證看起來永遠正確，因為順序是 `SUPPORT`/`COPIES` 陣列常數決定的，不是任何時間戳真的比較出來的。

### 建議修法方向（不強制，供 Root/Cowork 裁決）

1. 最小改法：`inspectEditorialOrder` 對「同一次 adoption 批次寫入、彼此 mtime 差距 < 某個極短闊值（例如 1 秒）」的檔案組，視為「無法判斷時序」而非「時序正確」，該擋的情境改成明確 issue（比如要求 Codex 的 codex-review JSON 裡明講這些支援檔是不是本輪新補的，而不是靠檔案系統側寫）。
2. 更根本：把「研究是否早於稿件」這件事的真證據從 mtime 換成 `data/delivery-jobs/<ep>/attempt-N.log` 或 `claude-review-N.md`/`codex-review-N.json` 的實際內容時間戳（這些是模型真的分階段跑出來的，彼此有真實分鐘級間隔），`adoptDelivery` 寫入 canonical 檔案時把這個「來源產生時間」一併記錄（例如同名 `.provenance.json`），check-recording-ready 改讀這個而不是 canonical 檔案自己的 mtime。
3. 最省事但治標：如果這條 gate 本來就只是防「舊研究沒跟上新稿件」（round2 brief R033 附近的脈絡），而不是防「研究從沒真的做過」，那就該在 decision doc 裡明講「這條 gate 對『首次批次補齊』無效，真實把關落在 Claude/Codex 雙簽的 `reason` 文字品質」，別讓人誤以為 mtime 順序是硬證據。

## 逐條反駁 brief 六個懷疑點

**1. source/current 版本與 review 簽名是否真綁相同 bytes**：綁得住。`deliverySubject`／`signed()` 走的是 caller 端重算 `digest({inputs, proposal})` 去比對 review 檔自報的 `subject_sha256`（run-podcast-delivery-job.mjs:161-162, 166），不是信任 review 檔內部數字。唯一的軟肋：`research-claude.md` 只有 `before===null`（canonical 從沒存在過）才強制 exact-byte 核對 Claude 原文（line 160）；如果 canonical 已存在（比如上次已建立過），這輪 Claude 的獨立反證只留在 `claude-review-N.md`，不會被程式檢查有沒有真的被 Codex 讀進 debate/thesis——這塊完全靠 confirm 階段 Claude 人工判斷「Codex 有沒有解決反證」，程式不驗。這是設計取捨（canonical 一旦定案不該因重試而改寫），不是 bytes 綁定漏洞，但值得記錄。

**2. 把缺研究補到寫稿後的 mtime 能否過原 gate**：**過得了，上面已證實，是真 bug。**

**3. 成功重試/失敗恢復是否重付費/覆寫本人/重抓**：測試（`run-podcast-delivery-job.test.mjs` 的 "Notion failure resumes..."／"review rejection and source drift cannot..."）加上我讀 code path 確認：`state.accepted` 一旦設定，之後只要 `unchanged()`，重跑一律跳過三個模型呼叫直接進 adopt/gate/Notion；`attempts>=2` 直接 `REPAIR_REQUIRED` 不再跑模型；本人手動編輯過的 `draft.md`（`before !== after`）會在 `deliveryProposal` 直接丟 `DELIVERY_CANONICAL_CONFLICT`，不會被覆寫。這條沒找到反例。

**4. guard 退出與兩 lane 並行**：`run-podcast-card-job.mjs` 完全沒有 import／呼叫 `cowork-session-guard`，只有 delivery job 會 acquire/release。讀了 guard 的 comment 確認它的用途是「擋 Cowork 真人 session 跟自動化同時寫 `ep<N>/cowork/`」，card job 寫的是圖卡與 `deliverables.json`，跟 cowork/ 目錄不重疊，所以不需要這把鎖，是刻意設計不是漏洞。`productionTick` 用 `Promise.all` 讓兩個 lane 真並行、互不阻塞，測試也證明 card lane 卡住不會餓死 delivery lane。這條沒找到反例。

**5. Notion 未知頁/作者改動/網路回應遺失**：`notion-recording-delivery.test.mjs` 現有測試覆蓋 existing-page 拒絕、owner 編輯/刪除保留、lost-append 續傳、parent 改變拒絕。我重讀時發現 `syncRecordingNotion` 這輪多加了一行（line 41）`if (!state.page_id && state.status === 'CREATING') throw Error('NOTION_CREATE_UNCERTAIN_RECONCILE_REQUIRED')`——這是在補「上次 create 呼叫送出去但回應遺失、且沒有查到任何 existing 頁面」這個真正的縫（round2 討論過的「rare」情境）。這行看起來是 root 這輪剛加的修法；我沒看到對應的新測試案例（`notion-recording-delivery.test.mjs` 目前的 lost-append 測試模擬的是 `API_patch_block_children` 遺失，不是 `API_post_page` 本身遺失），建議請 root 補一個「create 呼叫遺失回應、下次重跑」的專屬測試，否則這條防線目前是無牙的（沒有 mutation 證據）。

**6. 是否變複雜卻未真正自動完成**：整條鏈在「一切順利」時是真自動（測試證明 wed/fri 各跑 3 次模型呼叫後 `DELIVERED`，不需要人）；但一旦任何一步失敗（`REPAIR_REQUIRED`／`RECORDING_REPAIR_REQUIRED`／`DELIVERY_REPAIR_REQUIRED`）都需要 Claude/Codex 或本人介入修，這是刻意 fail-closed，不是「假自動化」。我認為不用縮回——上面找到的 mtime 漏洞是這條鏈裡一個具體、可修的洞，不是整個方向錯了；但在補上第 2 點的修法或至少把它明文記進 decision doc 之前，不該把這條 gate 的 PASS 當作「編輯時序真的有被驗證」的證據。

## 沒深查、留給下一輪

- `lib/notion-stdio-client.mjs` 沒有專屬 test（`lib/notion-stdio-client.test.mjs` 不存在），目前只靠 `run-podcast-delivery-job.test.mjs` 用假 `notionClient` 間接繞過，`spawn('codex', ['mcp','get','notion','--json'])` 這段真實子行程互動完全沒單元測試碰過。
- 沒有重跑過涉及真實 `launch-claude.sh`/`launch-codex.sh` 的端到端流程（brief 也禁止叫其他模型），現有 consumer 用的都是 mock/fixture，這點 brief 本身也承認、我同意這件事還不能當「正式全流程證據」。

不宣稱 10/10。上面 mtime 漏洞建議在啟用 lastmile 自動 Notion 交付之前先處理或至少明文記錄成已知限制。
