# 修復分工 — Round 1 (Claude)

範圍：`cowork-workflow.md` 5a、`episode-workflow.md` 45秒/口播免責殘文、`build-cowork-brief.mjs` VOICE_CALIBRATION_READ_ORDER、`check-ep-deliverables.mjs` 開場詞 gate，及對應 test。全部用 Edit 直接改，未 commit/push。

## 改了哪些檔

1. **`docs/self-media/podcast/cowork-workflow.md`**（5a 段）
   舊字句「依第一項核對實錄後決定開場：有生活開場就保留生活切入空間…」→ 改成「第一項只入 review 記錄，不用來預測或決定本集開場（見 pre-write-transcript-review.md 第一步表格）。開場一律固定招呼語『大家好，歡迎收聽韭菜之聲，我是奎叔。』再直接進主命題，生活開場留本人臨場決定」。跟 `pre-write-transcript-review.md` 現行文字對齊，不再要求依上集實錄「決定」開場。

2. **`docs/self-media/podcast/episode-workflow.md`**（錄音現場停止點）
   - 刪掉「00:45 還沒講出本集市場命題」與「超過三分鐘不靠後製補救」兩個秒數硬上限，改成「開場固定招呼語＋直接進主命題，不設秒數硬上限」。`editorial-method.md`／`production-guideline.md`／`voice-lexicon-奎叔.md` 早就已經改成「無三分鐘上限」，這份是唯一沒跟上的殘文，現在對齊。
   - 刪掉「按停止錄音前逐字念免責」那個停止點（跟 R033「口播不放免責」直接衝突），改成一句指到 R033／`owner-rulings.jsonl`，並拿掉收尾檢查裡「確認音檔真的含一次非投資建議」那句。五個停止點變四個，標題與計數同步改。
   - 沒動免責程式邏輯本身（那邊已經是對的），只清文件殘文。

3. **`docs/self-media/podcast/tools/build-cowork-brief.mjs`**（VOICE_CALIBRATION_READ_ORDER）
   - `writing` 讀序原句「摘三到五行寫進本集 cowork/review.md，並依第一項決定本集開場寫法」→ 拿掉「依第一項決定開場」，改成「第一項只入記錄，不用來預測或決定本集開場——開場一律固定招呼語『大家好…』再直接進主命題，生活開場留本人臨場決定」。
   - 上面一段 code comment（「寫稿階段才真的執行…並依第 1 項決定開場」）同步改掉，避免 comment 跟實際字串再度不同步。
   - 沒動免責那段（`口播不放免責聲明…`），那段本來就對。

4. **`docs/self-media/podcast/tools/check-ep-deliverables.mjs`**（固定開場詞 gate，line ~326）
   這是這輪查到的真 bug（不在原 brief 明列清單，但屬同一組矛盾）：`validateDraft` 硬編「各位好」當固定開場詞，對**所有集數**都要求「各位好」。但 `cowork-style.mjs` 的 `COWORK_STYLE_FIRST_EPISODE=55` 早就把「各位好」列 `owner-rejected-phrase`（EP55+），`voice-lexicon-奎叔.md:78` 也記著本人實際都講「大家好」、「各位好」0次。這代表 EP55+ 稿子只要照新口吻寫「大家好」，會被這支 aggregate 開場詞 gate 打回「缺固定開場詞」——跟 Round4/5 討論的第 6/3 點是同一個洞。
   改成 `episode >= 55` 用「大家好」、`< 55` 沿用「各位好」（EP54 與更早已錄稿不追改）。

5. **對應 test**：`check-ep-deliverables.test.mjs` 的 `draftFor()` fixture 同步改（`n>=55` 用「大家好」），`build-cowork-brief.test.mjs` 不用改（原本斷言的字串我都保留了，沒斷言到我刪掉的那句）。

## 實跑結果

- `node .tmp/podcast-readiness-20260914/greeting-gate-probe.mjs`（沿用原探針，未改探針本身）：
  - 「大家好」：structure `✓ draft 固定開場詞`、style `exit 0`（**改前是 structure ✗，因為舊 gate 只認各位好**）
  - 「各位好」：structure `✗ draft 缺固定開場詞（須為「大家好…」）`、style `exit 1 owner-rejected-phrase`
  - 這就是 Round4/5 要求的「同一份 EP55 大家好稿同時過 style 和 structure，各位好被拒」，改前改後都跑過，正例反例都有。
- `node --test docs/self-media/podcast/tools/build-cowork-brief.test.mjs` → 148 pass / 0 fail（含週三、週五兩集型兩階段讀序真生成測試）。
- `node --test docs/self-media/podcast/tools/check-ep-deliverables.test.mjs` → 24 pass / 5 fail。**5 個 fail 跟我這輪改動無關**：全部是 `deliverables.json segment_contract 與 canonical episode type 漂移`（`check-ep-deliverables.mjs:567` 那條 schema 投影檢查），失敗輸出裡「✓ draft 固定開場詞」「✓ draft 免責一次」都是綠的，代表開場詞/免責這兩條我改的邏輯沒有壞；根因在 schema 投影，屬於 brief 說「Root Codex 同時修卡worker及新交付worker」的範圍，我沒動、也沒查根因。
- `node --test docs/self-media/podcast/tools/cowork-style.test.mjs` → 12/12 pass
- `node --test docs/self-media/podcast/tools/lint-deliverable.test.mjs` → 63/63 pass
- `node --test docs/self-media/podcast/tools/voice-tools.test.mjs` → 31/31 pass
- `node --test docs/self-media/podcast/tools/ep-deliverables.check-all.test.mjs` → 22/22 pass
- `node --check docs/self-media/podcast/tools/build-cowork-brief.mjs` → 語法過。

## 沒動、且確認沒被我碰到的範圍

- Cowork 詞庫（`voice-lexicon-奎叔.md`）、`pre-write-transcript-review.md`、三支 Python（`script-vs-delivery.py` 等）、EP54 已錄檔、`episode-registry.json`、Notion、排程、A 裁決檔綁定（`owner-rulings.jsonl` 本身內容）、C 熟包 —— 全部只讀沒寫。
- `editorial-method.md`／`production-guideline.md`／`ep-planning-checklist.md`／`voice-profile-奎叔.md`：grep 過，這幾份的三分鐘/各位好敘述本來就已經是對的（2026-09-11/12 就改過），不需要也沒有動。
- EP54 及更早的固定開場詞、免責檢查邏輯保持原樣（分支條件 `episode < 55` 原封不動）。

## 剩餘風險 / 未收斂

1. **`check-ep-deliverables.mjs` 開場詞這條是我這輪自己查到、不在原 brief 四檔清單裡**——技術上屬於同一組「新舊門檻互相擋」矛盾（Round4/5 #6/#3），但 brief 沒點名這支檔案，需要 Codex 明確認同這支修法在授權範圍內，不是我自己加戲。
2. 那 5 個 `segment_contract` 漂移的 pre-existing fail 我沒查根因（超出這輪範圍，且怕跟 Root Codex 同時動到的 worker 打架），只確認跟我改的東西無關。如果它擋 merge，需要另外排。
3. 沒有重建正式 EP55/EP54 brief（依指示用既有 fixture／探針），所以「真實 EP55 全集通過」還沒有端到端證據，只有這條開場詞 gate 的隔離驗證。
4. 不自評系統 10/10；本輪只覆蓋 brief 點名的四個檔＋一個新查到的關聯 gate，其餘 Round4/5 共識項（圖卡窄 hash、最後交付 consumer、A/C 綁定）不在這輪範圍，仍待後續 worker。

**責任**：以上五檔由 Claude 主筆完成並自跑測試；請 Codex 獨立復驗（尤其第 4 支 `check-ep-deliverables.mjs` 是否在授權範圍內、以及那 5 個 pre-existing fail 是否真的無關）。
