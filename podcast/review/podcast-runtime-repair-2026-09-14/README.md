# 週三／週五製作流程修復

最新排期變更：[A 完整裁決檔提前接線](../owner-rulings-binding-2026-09-14.md)。本人 R042「好A先做」已實作；僅 C 熟化研究包維持等待自然排程證據。下方舊版「A／C 同等」為當時紀錄，不是現行排期。

後續覆核補修：[R041 口播免責、時長與維護權殘留](../podcast-r041-repair-2026-09-14.md)。Cowork 找到本輪先前未涵蓋的 profile／playbook 轉述及 builder 注入矛盾，現行六檔的最新 SHA、負例及 181 項回歸以該報告為準；下方原互審與 `files.json` 保留當時版本，不當成後續版本簽核。

## 2026-09-14 版控漏檔追查補註

下方 `inventory-known-gaps.log` 是修補前的歷史輸出，保留不覆寫。完整列舉兩組失敗清單，實際找到四個未追蹤 production 檔：`check-industry-map-curriculum.mjs`、`prepare-industry-map-week.mjs`、`lib/weekly-scorecard-dividend.mjs`、`lib/official-capital-events.mjs`。原測試每組遇到第一個漏檔即停止，所以「兩項失敗」不等於「兩個漏檔」。

本次包裝範圍：四個程式、四份對應測試、`testlib/industry-season-fixture.mjs`，以及既有 `gate-inventory.test.mjs` 中把四個程式列入檢查的七行增補。共十檔；保留工作區既有 bytes，不改 production 邏輯。原有其他未提交修改不納入。

實跑：`node --test docs/self-media/podcast/tools/gate-inventory.test.mjs`，修前 `tests 10 / pass 8 / fail 2 / exit 1`，補進 index 後 `tests 10 / pass 10 / fail 0 / exit 0`。四份對應測試 `tests 75 / pass 75 / fail 0 / exit 0`。另外從 Git index 取十檔、從 HEAD 取 `lib/episode-contract.mjs` 與 `episode-types.json`，在隔離目錄重跑四份測試，同樣 `75 / 75 / 0 / exit 0`，沒有借用這兩個支援檔的未提交修改。測試暫存目錄已移除；沒有刪除使用者內容。

這只證明本次程式包及其測試可重現，不代表全部生產資料已納入版控、VM 已部署或自然排程成功。本機提交 `5e9de6e` 已保存上述十檔，沒有 push／部署。Claude 獨立確認十檔包裝範圍 ACCEPT，原文與 Codex 對其兩處敘述的更正在 private repo `.tmp/podcast-inventory-20260914/claude-review.md`；隔離測試另驗了 reviewer 漏提的 HEAD episode-types.json 依賴。

日期：2026-09-14(Mon)。接續 [風險討論](../podcast-readiness-discussion-2026-09-14.md)。本輪是程式修復、真 Claude Code 互審與隔離驗收；不是 2026-09-16 自然排程已成功的證明。

## 已修

1. **口吻與機械門檻一致。** EP55 起用「大家好」；移除從上一集推測本集開場的指示，以及 workflow／兩份 template 留下的三分鐘、45秒與口播免責殘文。免責仍放節目描述。EP54 舊稿與舊檢查分支保留。Claude 發現的五個測試失敗確實來自範本落後 canonical，而非需要放寬 validator。
2. **圖卡按當版實際來源驗收。** 來源含 brief 宣告原件與研究／盤前盤後採用資料；不把所有 staged 或本人錄音綁定当作市場輸入。成功重跑仍驗來源及四個卡面 gate。Codex 改圖後 Claude 必須再看最後版本；唯一整行 ACCEPT 與實算成品指紋都要一致，gate 執行後再比一次圖片。不能用舊簽核承認後改的圖。
3. **Code 自動接 Cowork 交稿。** 新 `run-podcast-delivery-job.mjs` 沿既有 status、自審與 writer guard 接手：Claude反證 → Codex互讀 → Claude看最後提案 → exact bytes採用 → 真錄前驗收 → Notion同步與全文讀回。Code不代改Cowork稿；內容分歧回同集review讓主筆整合。已知同版的Notion故障重試不重叫模型、不抓行情。
4. **兩線真正平行。** 已安裝的 `com.jiucai.podcast.cards` 仍是每600秒、原腳本路徑，沒有改plist時刻或Cowork Scheduled任務。入口改由 `run-podcast-production-tick.mjs` 同時服務圖卡與稿件；長時間出圖期間仍會接新稿。Code模型只讀互審時釋放Cowork鎖，採用／回填／Notion前再取鎖和重驗，避免擋18:30補寫。
5. **收據接回原入口。** 成功後在原 `cowork/delivery-receipt.json` 寫當版SHA與讀回結果，在同集review留連結，再於釋鎖後呼叫原交接收據對帳器。原raw/witness/run_id不被重造。工作進度存在 `data/card-jobs`／`data/delivery-jobs`，不是待刪暫存。

## 互審中實際修掉的問題

- Claude提出圖卡gate後的修改競態，Codex補雙路徑重驗與負例；Claude最終同意。
- 錄音binding是否列為卡片上游有分歧。Codex反駁「本人錄完音不能讓驗過的卡重做」，Claude再查 `bind-recording.mjs` 確認binding是下游見證，接受分開清單。已補跨tick regression。
- Claude重現「批次寫canonical檔案會製造看似正確的研究mtime順序」。Codex改為明示 `post-writing-mutual-review`：新路徑驗的是Cowork成稿後Code對當版互審，沒有宣稱支持檔先於寫稿。錄前gate核對實際來源、當版自審內容指紋、雙方接受原文、三次模型執行紀錄與完整採用集合；其他內容／行情／事件／固定單元檢查照跑。Claude接受這條EP55+驗收支線。
- Claude補充執行紀錄未被完整性hash保護。已加 `accepted_sha256` 及「整組時間挪動但仍單調」的mutation。這能抓紀錄漂移，**不是抗惡意本機管理員的不可偽造簽章**；本機可寫權限者仍可重造檔案與hash，不把這套收據稱為供應商簽署的模型執行證明。
- root另補Notion create回應遺失時不重建、API timeout/exit、未知作者頁與收據先擋、原收據崩潰續接及釋鎖後對帳。全部有對應測試。

原始互審留在同目錄：`review.md`、`claude-round2-result.md`、`card-round3-claude.md`、`claude-delivery-result.md`、`delivery-final-claude.md`。這些是當時原文，未替Claude改寫結論。兩點時序補註：Round2檔在另一條並行工作完成後才出現，不是遺失；`git diff --stat`只能驗差異統計，不能證明bytes相同。原文提到「尚無測試」的binding／lost-create／timestamp項目，均已在後續補測。

## 執行與證據

- `tests.log`：本輪15份相關test suites的完整stdout與最後統計；包含原錄前gate、brief真生成、EP55正反口吻、卡面source drift、雙簽、Notion恢復與作者手改保護。模型與Notion寫入使用隔離替身，**沒有把fixture稱為真EP55全稿或真圖卡**。
- `greeting-probe.log`：真兩支checker，大家好→結構開場通過且style exit0；各位好→結構拒絕且style exit1。該fixture只驗這條口吻規則。
- `notion-readonly.log`：實際configured `notion` stdio MCP讀到既有「主題與內容」資料庫，`mutation_calls:0`。API建立／更新的真網路副作用本輪未測；相關崩潰恢復以假server測試。沒有用Chrome、Claude桌面或Keychain解鎖代替MCP。
- `actual-monday-tick.log`：真入口在2026-09-14(Mon)對active EP54兩線都返回 `NOT_DUE`，沒有重寫已錄集。已安裝plist仍指向同一支Mac shell入口。
- `inventory-known-gaps.log`：另跑版控inventory有2個既有fail，首個缺件分別是 `check-industry-map-curriculum.mjs` 與 `lib/weekly-scorecard-dividend.mjs` 未入版控。沒有為刷綠而改assert或擅自stage整個dirty repo。這台Mac檔案存在與clean clone/VM已具備是兩回事；本輪**不宣稱全repo或跨機部署全綠**。
- `files.json`：本輪修改／新增的20份程式、測試與規範之bytes、完整SHA。未commit/push、未改排程時刻、未改EP54內容或registry、未寫Notion正文，Cowork所屬詞庫／prewrite／三Python保持原權限。

## 還會在哪裡停下

- 上游官方API／網路／模型額度、Mac未運作、原生Cowork未啟動或未交合格自審；有限補跑仍可能耗盡。不能保證不中斷。
- 稿件有实質反證、原料改版、未知canonical／Notion頁／作者手改，會保留現況交Code核對；不能靠重試覆蓋。新稿版本要重新互審；本轮自動Notion續接處理的是同一版本，已交版本重寫后的同頁合併仍須Code處理。
- 模型每次最多20分鐘，每集最多兩輪；提示詞與hash不能保證敘事品質，仍須真的通讀全稿與看圖。這輪未執行新集完整三模型＋真实Notion寫入的付費實機演練。
- EP54 registry仍是in_production，是否真的發布須依公開事實核對；未憑「錄完」改成published。下一集初始化與previous_published延續仍應看其當日實際結果。
- A裁決檔綁定、C熟研究包維持2026-09-16首次無人值守實際證據後才做；不把日期到了或fixture綠燈當作該證據。

硬碟確認約11GiB可用；本輪沒有複製音檔／大圖素材或整個repo，測試自清隔離fixture。沒有聲稱整體10/10或週三、週五必然準時交付。
