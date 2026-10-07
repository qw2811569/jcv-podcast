# EP56 cowork review（2026-09-18(Fri) 週五型）

本檔是協作對話紀錄，不是自動核實的市場證據。本輪主筆＝本機 Claude Code CLI，在執行器已持有的 writer guard 內作業，未自行取得或釋放 `cowork-session-guard`。

## 本輪交付

| 檔 | sha256 | 狀態 |
| --- | --- | --- |
| `ep56/cowork/staged/research-pack.md` | `ee1fdb857b9abd3d096366c83897298194f27f13a49f92c0a5c6ed82ad3d9dcf` | 沿用前一輪 research 階段交付，本輪未改 |
| `ep56/cowork/staged/broadcast-script.md` | `d58ab5261d8cb8124dedd8ef924a921c28e1c685436c65f4ed2755477c0eaac5` | 本輪新增 |
| `ep56/cowork/staged/title-and-description.md` | `2268721a19e3dc57bfc27d6e02a8c8c8b9135795f6744ab31cc3380de3daac4c` | 本輪新增 |

brief 驗證：`node tools/check-cowork-brief.mjs --episode ep56 --phase writing --check` → `COWORK_BRIEF_PASS ep56 phase=writing inputs=297`，297 筆 required input 的 path／sha256／bytes 逐筆重算，零漂移。`input_dispositions` 四筆 `consumable:false`（`data/cowork-daily/2026-09-18.md`、`ep56/recording-market-pack.json`、`ep56/market-pack.json`、`ep56/biaotai-scan.json`）全程未開啟、未引用；本輪未重抓行情、未跑 research prepare。

## 寫稿前稿錄回看（步驟 5a）

`python3 tools/script-vs-delivery.py --latest-before ep56` 實跑，實際比對集號 **EP54**（跳過 EP55，原因是 `ep55/ep55-逐字稿.md` 不存在）。稿源 `ep54/draft.md`，實錄 `ep54/ep54-逐字稿.md`；稿 5,997 字、實錄 6,671 字，實錄是稿的 111%。四項結果：

1. **開場**：生活開場（天氣、換季過敏、觀眾視訊）。依 `pre-write-transcript-review.md` 第一步表格與 G1 #31，這一項只入記錄，**不用來預測或決定本集開場**；本稿開場一律固定招呼語再直接進主命題，生活開場留本人臨場決定。
2. **他跳過的（72 段）**：大量集中在逐檔報數字與「我要講清楚這個分母怎麼算」的流程說明，例如「我們的分母只算正式點名的預測，沒點名就不算」「所以這一格是做對了決定，不是加了一分」整串被跳過。本集採用：開獎段不逐檔念完整報酬清單、不解釋平手帶怎麼設計，只在必要處用一句話交代口徑。
3. **他自己加的（88 段）**：最密集的是「把單週結果放回自己的時間軸」（禮拜一比禮拜五、七月底那一波、今年一月到現在外資都站賣方卻創新高）。這個形狀本集有帶進去：第一段用「外資整週淨賣但指數站回四萬七」組織矛盾，而不是逐日報盤。他也自己補了大量「我覺得／基本上」這類連接語，稿子不必先寫滿。
4. **數字對不上（稿內 8 個、對不上 6 個）**：六個全是 `2026`／`54`／`52`／`09`／`56`／`3` 這類集號與年月片段，屬工具把中文唸法與阿拉伯數字分開計算的已知假陽性，不是唸錯。無可採用的 `NUMBER-ROLE` 回饋。

上述第 1 項僅作記錄，未用於決定本集開場。

## 前集編輯回饋（brief 指向的 ep53/cowork/review.md）

讀取時間 2026-09-18T09:28Z，來源 `ep53/cowork/review.md`。**該檔沒有 `cowork-self-review` fenced block、也沒有 `next_check`**（實跑 `grep -n "cowork-self-review" ep53/cowork/review.md` 零命中）。依 `cowork-workflow.md`「前集檔案不存在或沒有新版自審就沿已綁 ledger」，本集改沿 `review/error-ledger.jsonl` 與研究包已列的既有教訓，不腦補前集自審內容。ep53 review 目前的實質內容是 Notion 受管 block 台帳與圖卡互審紀錄，狀態 `SYNCED_THEN_AUTHOR_EDITED`，與本集寫稿無關。

## 通讀全稿的四問（詳答見下方唯一自審區塊）

四問一輪已在最後一版全稿上跑完。通讀後實際改了三處，改完重算 SHA、重跑 style check，不沿用舊 PASS：

1. 補「發行量加權股價報酬指數」的一句白話（把配息算回去，才和個股還原報酬可比）。原稿只講了它和加權指數差 0.13 個百分點，沒講它是什麼。
2. 補 MLCC 的白話定義與高階／低階毛利差距，接一個當週實例（禾伸堂 +7.12%、國巨 +1.10%、華新科 −0.64%）驗一次，依 G4 #18。原稿第一次出現「高階 MLCC」時沒有翻譯。
3. 把「高階 MLCC 那塊真正的溫度反而被稀釋掉了」改成「高階那塊真正的聲音反而被蓋掉了」，讓本集唯一主比喻（麥克風架錯位置）不與量測／溫度另開第二個比喻世界，依 voice §8「一集一個主比喻、不混世界」。

## 口吻與規範對帳

- `node tools/check-cowork-style.mjs ep56/cowork/staged/broadcast-script.md ep56/cowork/staged/title-and-description.md` → 兩份 `ok=true`，零 error、零 review finding。
- 口播稿量測：6,635 字元、5,950 漢字、em dash 0 組、粗體 0 處、口吻詞 10 次＝每萬漢字 16.8 次（`voice_density_severity: review`，不設門檻，僅供自審）。標題敘述 281 字元、240 漢字。
- 開場採 G1 #31／R034 的固定全句「大家好，歡迎收聽韭菜之聲，我是奎叔。」語序未改。收尾採 R033「韭菜之聲，祝大家買進就漲停，賣出就跌停。我是奎叔，下禮拜三見。」下一集為 2026-09-23(Wed)，故用「下禮拜三」。
- 依 R033／R041③，口播稿內零免責套句；免責一次保留在 `title-and-description.md` 的節目描述。C 區禁語（各位好／我手上／先講清楚／醜話講在前面／一句話版本／歡迎回到）全稿零出現。
- 週五不套用 G3 #17·25·29 的一字定調，也未套週三族群定調 LOCK（`canonical_contract.segments[0].note` 明示）。未標 `MUST-SAY`（R027）、未標短影片切點（R019）。
- 第一人稱依 voice §4.1 收窄：本集所有判斷、成績與認錯一律用「我」，未出現把責任糊掉的「我們卻說」。
- R011 估值必做歸母淨利反推：奇鋐 3,430 元／本益比 45.72 倍 → 隱含近四季每股盈餘約 75.0 元，對上 2026 上半年實際累計每股盈餘 44.54 元，並換算壓到 30 倍需要的下半年成長倍數 1.57 倍。反推所需的價格、倍數與期間假設都來自已綁 `market-history` 的 MI_INDEX 本益比欄與 MOPS 單季財報。
- R020 取整：口播數字一律四捨五入到好唸位數（995.9 點講「快一千點」、−1,054.6 億講「一千零五十億」、68.5% 講「將近七成」），精確值全部留在 `title-and-description.md` 檔尾 lint-ignore 的逐條數字備查與研究包。取整未改變任何門檻、排序或判定方向。
- R015 基期兩個都給：本集刻意**不**逐檔報營收年增率當論證，因為本集主張正是「八月營收年增在這條鏈上已全面高檔、不具分辨力」。口播只用「最低的都有四成多，最高的超過一倍」這種概括帶過，避免在缺前年同月數字的情況下報單一年增率。缺前年同月基期一事屬研究原料缺口，未念給聽眾。
- R043／R044 四拍：第二段散熱那一節有完整走一輪（完整講共識 → 拿追蹤池九檔週報酬對營收年增當可查證武器 → 攻中間那一節「營收年增不具分辨力」→ 換主詞收在「哪一段還沒被買過」）。第四拍的換主詞句由第②拍的實際報酬分散度撐住，不是硬湊翻轉。其餘段落未強套四拍。

## 本集新詞候選（G4 #22；留本集 review，不中途改已綁詞庫）

三個直接寫進稿裡、讓本人錄音時自行取捨：

1. **量錯東西**（用在穩懋段與 MLCC 段，指判定工具與被判對象不匹配）。
2. **還沒被買過的那一段**（用在散熱傳導段，替代「輪動到哪裡」）。
3. **架錯位置**（本集主比喻「麥克風架在整個餐廳正中央」的收束詞）。

主比喻登記：本集主比喻為**麥克風架錯位置**，延伸三拍（穩懋籌碼尺 → 營收年增 → MLCC 合併營收），全篇未混入第二個比喻世界。依 voice §8「錄完再回寫」的硬順序，本輪**不**寫入 `voice-profile-奎叔.md` 的已用過禁用表，避免把本集自己的稿判成舊比喻。另回報一筆缺口：EP54 實際使用的主比喻「面試週／整條鏈排隊進去面試」在該表尚未登記，交 Code 依 `tools/check-metaphor-writeback.mjs` 的既有時點處理。

## 交 Code 處理的缺件、待修與規則缺口

以下全部來自研究包〈內部附錄〉與本輪實際觀察，不進口播。研究包當時無 `review.md` 可寫，本輪依授權轉入此處：

1. **EP54 在 registry 仍是 `in_production`，但 EP56 已拿它的 calls 正式開獎。** `ep54/published-calls.json` 的 `reveal_episode`／`published_at`／`published_urls` 全空。依 `ep-planning-checklist.md` §-1(d)，`formal_reveal` 要求 `reveal_episode` 等於該週五型集號。請確認 EP54 實際上架狀態並回填，或明寫為何未發布仍計分。
2. **`ep56/verdicts.computed.json` 的 `computed_at` 是 null**，開獎結果沒有計算時戳。
3. **EP54 自己的 `event-forward-register.json`（奇鋐 9/16 永豐金論壇，checkpoint 2026-09-18）在現行 register 鏈上沒有任何一集會開獎它。** `check-friday-events.mjs` 沿 `previous_published_episode` 走 ep56 → ep53 → ep52，EP54 因非 `published` 被跳過，roster 相等性 gate 只認 EP52 的三筆。本輪已在研究包與口播稿用實際證據判定該場為「待確認」（三條失效條件兩條未觸發、一條因催化劑設計問題無新資訊），但這份判定進不了 `event-review-verdicts.json`。這是規則的結構性缺口，不是本輪疏漏；請決定是否讓 register 鏈認 `in_production` 的 Friday，或補一個獨立接續機制。
4. **`review/error-ledger.jsonl` 五筆 open 的 `excess_pp` 從 2026-07-03／2026-07-11 掛到今天未回填**，其中四筆 `counts_toward_trigger=true`。沒有分子的觸發計數不算數，請回填或改標。
5. **兩筆 pending validation 尚未結案**：`EP53-editorial-whole-script-ownership`（`adopted-pending-validation`）與 `EP54-voice-revision-without-self-review`（`fixed-upstream-pending-validation`，action 明寫待 2026-09-16(Wed) 起的自然排程驗證）。EP55 air_date 正是 2026-09-16 但 registry 仍 `in_production`，本輪來源裡沒有那一輪的驗收回執。
6. **本集要新增的一筆錯誤帳（依分工由 Codex 去重後追加，本輪不自行寫入）**：EP54-3105 穩懋，P4 類，判定尺與標的型態不匹配。另兩筆同為 P4：EP54-3017 奇鋐催化劑選了不會產生新資訊的場次；MLCC 用合併營收當單一產品線的溫度計。三筆的可反駁驗法都寫在研究包〈本次新增、要交出去的教訓〉。
7. **主題 Ledger 落後兩集**：`ep-planning-checklist.md` §3 尾列停在 EP53，EP54 與 EP55 未 append。本輪依「集數／日期只認 `episode-registry.json`」繼續作業。
8. **`both_markets_advancing_share_pct` 缺口徑定義**（`ep54/frozen-calls.json` 的 21.6），本輪已綁來源裡查不到，因此未與本週自算的 68.5% 相比，也未在口播出現。
9. **散熱模組層（3017 奇鋐、3324 雙鴻）在 `shared-research.json` 101 筆 record 裡零覆蓋**，本集該段判斷全部由本輪從 MOPS 單季財報、月營收與行情自行建立，無既有研究記憶背書，口播已相應降低強度。
10. **上櫃本益比本輪未補**（`market-history.json` policy 明載），雙鴻與穩懋不得用本益比說話。依 G1 #1 零自保旁白，口播未宣告這項缺料，改成只對奇鋐做估值反推。
11. **2026-09-18(Fri) 官方 T86 在 16:00 快照時未發布**，`market-pack.postclose.json` 的 validation 是 `REVIEW_REQUIRED_LAYERED_AS_OF`。口播稿已明講「今天的官方三大法人數字在我準備的時候還沒發布」並把媒體數字（三大法人 +1,165.86 億、外資 +869 億）與四天官方 T86 分軌，**錄音前請用官方 T86 覆核這兩個媒體數字**；若官方值與媒體差距足以改變「整週仍淨賣」這個結論，該段需重寫並重簽。
12. **`MOPS_IR_AFTER_SNAPSHOT_MANUAL_RECHECK`**：canonical 凍結於 2026-09-18T16:03:08+08:00，`pending_after_snapshot=0`，但 as-of 之後的 IR 不在 snapshot 內。下週三場說明會的時間地點已用 MOPS 原件與 MoneyDJ 轉載雙證，錄音前若有變更需人工重驗。
13. **9/18 成交值兩個數字**：market-pack 的 `turnover_ntd` 是 1,113,190,785,392 元（`turnover_scope=all_twse_securities`），中央社報 1 兆 750.65 億元，差約 3.4%，方向上是 ETF 與權證等非普通股。口播只用「成交值破兆」這個不受口徑差影響的講法，未擇一報精確值。

## ⚠ writing check BLOCKED：已綁來源在消費中被較舊的收集覆寫（交 Code）

`node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode check` → `COWORK_HANDOFF_BLOCKED check-cowork-staged.mjs 失敗（exit 1）`。**失敗原因全部在 required inputs，與本輪三份交付無關**，本主筆不自行重綁、不重跑研究原料 prepare、不改 source。

實際發生的事，用時間序講：

| 時間（CST） | 事件 |
| --- | --- |
| 16:48:24 | post-close trigger `20260918T084824Z-22075` 啟動，RSS 收集完成，`retrieved_at=2026-09-18T08:48:25Z` |
| 17:08 | 另一輪寫出 40 則版本的 `research-news.json`，raw 來源 `data/raw/7213f5cf…txt`（12,665 bytes，mtime 17:08） |
| 17:25:52 | 本集研究包定稿，台帳記「中央社財經、經濟日報 各 20 則、40 則全留、`complete=true`、gaps 0」 |
| 17:26:21 | writing prepare 綁 `brief.writing.json`，`research_news` = 54,033 bytes／`30ef62c8…` |
| 17:28 | 本主筆第一次驗：`COWORK_BRIEF_PASS ep56 phase=writing inputs=297`，297 筆逐筆重算零漂移 |
| 17:30:14 | **16:48 那一輪最後才落地，把 `research-news.json` 覆寫成它自己 16:48 收到的版本**：49,857 bytes／`62c87861…`，只剩 36 則（經濟日報 `kept_count` 從 20 掉到 16） |
| 17:30:19 | 同一輪把 `brief.research.json` 重建成 413 inputs（原 294） |

所以現在 `brief.writing.json`（17:26 凍結）綁的那份 40 則原件，磁碟上已經不存在；`check-cowork-brief --phase writing --check` 逐筆比對後報 `research_news` 與 `research_news_source_2` 的 path／bytes／SHA 漂移，外加 101 筆 `research_document_source_*` 與 `research_documents` 在寫稿 brief 裡「缺 role」（那是 17:30 重建的 research brief 才有的新 role）。`data/raw/` 兩份 raw 都還在（`7213f5cf…` 12,665 bytes mtime 17:08、`a24da31a…` 12,863 bytes mtime 17:30），被覆寫的是 `ep56/editorial-intake-sources/research/research-news.json` 這個非內容定址的檔，它的 40 則版本 `30ef62c8…` 在 `data/raw/` 裡查無封存。

這正是 `cowork-workflow.md` 明文要防的那一類：「EP53+ 原料唯一 writer 是 post-close raw-first……避免在 Cowork 讀取後覆寫 pack，也避免兩個 collector 同時寫入」，以及「消費中的來源不自動重建」。本輪是**較舊資料的那一輪最後才寫**，時間上晚、內容上舊，所以不是正常的增量更新，是回退。

**對內容的實際影響，講清楚不含糊：** 口播稿引用的媒體數字裡，中央社《三大法人買超台股1165.86億元》《台股大漲892點重登47000點大關 成交值破兆》《10月台指期漲959點》《新台幣升7.3分 收31.808元》在現在磁碟這份 36 則版本裡都還在；**但經濟日報 16:55《外資買超869億元史上第5大 敲進主動式ETF》不在**，它隨經濟日報那 4 則一起被砍掉。稿內那個「外資買超八百六十九億」的出處，目前只活在已凍結的研究包來源台帳（`ee1fdb85…`，含發布時間與讀取時間）與 17:26 那份 writing brief 的綁定裡。稿子本身已經把它標成媒體口徑、明講官方 T86 當時未發布、並與四天官方數字分軌，沒有冒充官方累計；即使如此，**錄音前仍必須用官方 T86 覆核這個數字**，若官方值讓「整週外資仍淨賣」這個結論翻掉，第一段要重寫並重簽。

**交 Code 決定，本主筆不自行處理：** 要嘛把 `research-news.json` 還原成 writing brief 綁定的 40 則版本（`30ef62c8…`，54,033 bytes）讓現有 brief 通過，要嘛在確認 36 則版本沒有砍掉本稿引用的來源之後重綁 writing brief。**不建議直接重綁**：重綁會讓研究包台帳寫的「40 則全留、gaps 0」與綁定來源對不上，也會把稿內仍在引用的那則經濟日報悄悄移出證據集，變成綠燈蓋住一個不成立的宣稱。另請一併處理那一輪為什麼能在 writing prepare 之後覆寫已綁 pack。

### 本輪三份交付自己的驗收（與上述 BLOCK 分開記）

用 `check-cowork-staged.mjs` 的匯出函式，對同一份 `brief.writing.json` 與三份實檔實跑，繞開 required-input 那一關，只驗屬於本主筆責任範圍的部分：

- `checkStagedContent({phase:'writing'})` → `checkScope=writing-self-review-evidence`，`errors=[]`，`styleAudit` 兩份皆 `ok=true`。涵蓋三段 heading 與順序、恰有三個段落 heading、過時模板字串、標題敘述兩個唯一非空段落與 `EP.56｜` 前綴、口吻機械檢查。
- `checkTitleAndDescriptionOutput` → `[]`。
- `checkSelfReviewOutput` → `[]`。涵蓋唯一 fenced block、schema、集號、`reviewed_at`、三檔 SHA 對實際 bytes、四個 anchor 確實是稿中原句、lessons 欄位與 `blocking_findings`。

也就是說：**稿件、標題敘述與自審本身零錯誤；卡住的是上游原料。** `blocking_findings` 保持空陣列，因為本版草稿內部沒有未解的內容缺陷；上游來源事故是 Code 的修復項，不混進本版自審的通過判定。

## Notion 與後續交付

- 本輪只寫 `ep56/cowork/staged/broadcast-script.md`、`ep56/cowork/staged/title-and-description.md` 與本檔。未取得或釋放 `cowork-session-guard`，未動 `episode-registry.json`、registry 集號、錄音綁定、已凍結原料、`tools/` 與排程，未寫 Notion、圖卡或發布，未改持倉揭露，未偽造 mtime。
- **稿件已交、Notion 待同步。** 上游來源事故未解前，不要把這三份接成 canonical。 依〈Notion 是每集交付入口〉，同步需求與兩份來源如上表 SHA；Notion 操作由 Code／Codex 執行，回執（頁 ID、URL、兩份來源 SHA、讀回時間、受管 block IDs）請回填本檔。本機 staged check 通過只代表本機檔完成。
- **待互審。** Code 的跨模型反證（Codex）與第二讀（另一個 Claude session）尚未收到。本版為完整自審稿，`SELF_REVIEWED_DRAFT` 不等於可錄、不等於互審完成、不等於 Notion 已同步。收到新反證後由本主筆整合、重讀全稿並重簽當版 SHA，不沿用本輪 PASS。

## 當版自審

```cowork-self-review
{
  "schema_version": "cowork-self-review/1",
  "episode": "ep56",
  "reviewed_at": "2026-09-18T15:33:18Z",
  "sources": {
    "research": {
      "sha256": "41c7012badd4020b588ad073782e6fd9c17f374f285068f93821fe65914a81fa"
    },
    "script": {
      "sha256": "109716a6120a7bf8ab20e0e4e0c6ab9e22bfe9d745421ad409afbeff9f2d6465"
    },
    "title": {
      "sha256": "98ab7ead6b7b174f3173aa806a1d5e1d4d0a673a97f73adcf7702037c19bb4d9"
    }
  },
  "answers": {
    "promise": {
      "answer": "開場問的是本禮拜兩件同時為真、方向相反的事：指數漲快一千點站回四萬七，可是外資到禮拜四為止是淨賣的；週五（今天）官方三大法人金額尚未公布，本集不把整週外資方向定案。正文的答法是先指認撐盤的是投信與內資，再用聯準會 09/16 聲明原文與財政部殖利率曲線把成因定性成利率風險解除、不是基本面新增，並立刻給出會推翻這個讀法的條件。結尾留下的是 09/25 收盤那一組可反駁的檢查點，以及下週香港那一整週已經登記在公開資訊觀測站上的場次，不是一句總結。本輪法說原檔深讀之後，開場承諾與正文的主角範圍更緊：第一段講大盤資金結構並交代下週行事曆的書面文件狀態（公司事先登記的簡報就是本輪已讀完的那幾份，且這句話的效力只到 2026-09-18 16:03 的凍結截點），第二段把它轉成開獎口氣的折扣，主角是散熱鏈的奇鋐與雙鴻、被動元件是第二條線，第三段把整集的那把尺回頭量自己的持倉。沒有把同一組比較拆到別集才講完。",
      "anchor": "所以這禮拜到目前為止有兩件都是真的事情，方向卻是反的。"
    },
    "sequence": {
      "answer": "第一段的市場結構之所以要接第二段，是因為將近八成的過門檻個股上漲會直接改變開獎的口氣，所以我在第一段結尾就明講它是背景而不是藉口，第二段講穩懋時再用一次；第一段的行事曆小節也先埋下「下週書面文件已確定不變、只剩台上口頭講的」，這條線在奇鋐失效條件那一節收。第二段內部每一節都由上一節的答案生出新問題：開完五檔生出「錯最兇的那檔為什麼錯」，穩懋的根因（沒讀已掛出的法說簡報）生出「那我事先擋掉爛牌行不行」，濾網失敗生出「那下禮拜我到底要聽什麼」，毛利率階梯生出散熱層的反差，反差生出估值反推，估值反推生出 09/22 要聽的方向，再由同一個量錯東西的毛病帶到被動元件與 09/21。第三段不是新開一拍，是把第二段那把尺（營收年增沒有分辨力、要看毛利率）回頭量英業達與宏捷科兩檔自己的持股，屬同一條線的收束。主比喻麥克風架錯位置回訪四次，每次都增加新用途（籌碼尺、營收年增、國巨合併數字、日月光合併毛利率），沒有出現回訪舊題卻沒有新問題的情況。",
      "anchor": "它是背景，不是藉口。"
    },
    "listener": {
      "answer": "零前集背景的人能跟上。術語第一次出現都翻譯：報酬指數補「把配息也算回去才和個股還原報酬比才公平」，MLCC 補「積層陶瓷電容、比米粒小、穩住電流、高階那段毛利差好幾倍」並接當週實例驗一次。象限標籤一律翻成白話，不丟代號。本輪新增的原檔內容全部先給基準再給條件：奇鋐伺服器占營收先講死第二季百分之六十六、去年同期百分之五十一，失效條件才有得對；國巨先把產品別占比念出來，聽眾才知道 MLCC 只占不到兩成，也才聽得懂為什麼我把自己原本那個一成六收回。毛利率階梯只念兩端與一個中段（散熱三成二、封測二成八到二成九、整機四點六），不逐家念，也不排成名次。聽完能講出：奇鋐做散熱、賺錢的品質在改善、為什麼現在只到觀察不到加碼、下禮拜二要聽第三季毛利率與伺服器占比、講到三成以下就撤回；也能講出為什麼「AI 鏈會一起好」在利潤上不成立，以及奎叔自己持股裡有兩檔正好是反例。",
      "anchor": "MLCC 就是積層陶瓷電容，一顆比米粒還小的零件，功能是穩住電流"
    },
    "delivery": {
      "answer": "內容本身已經完整可念，三段固定單元齊：第一段大盤週報加下週行事曆，第二段上週五檔逐條開獎加下週可反駁預判，第三段持倉。跨模型第二讀後本輪再改四處事實邊界：①標題與節目描述不再寫『外資連四天都是淨賣』，改成四天累計賣超一千零五十億、禮拜四（09/17 官方 T86 為 +121.9 億）已轉買，標題與描述一致，且不引用未驗的週五官方數字；②禾伸堂那一段在稿內明標來源等級為 MoneyDJ 2026-09-08 報導的二手轉述，不冒充公司原話；③下週簡報的『書面不會變』收窄成截至 2026-09-18 16:03 凍結資料為止，並保留公司後續補掛新檔須重驗的條件；④第三段把『這兩件事我今天不做動作』改成不宣告 9/17–9/18 交易狀態的『今天不給結論、記成下一個查核點』。持倉只寫 holdings-disclosure-ledger 已確認的五檔與南電、宏捷科的 09/01 成交日，全稿零處宣稱本週有交易或沒交易。長度重估：以最近三集（EP50／EP51／EP54）逐字稿漢字除以 ffprobe 實測秒數取中位數 4.743 漢字每秒，本稿 8,220 漢字估 28.9 分鐘，分段為第一段 1,578 字約 5.5 分、第二段 6,136 字約 21.6 分、第三段 500 字約 1.8 分；若再套 EP54 實錄對稿的 1.133 倍膨脹，整集估 32.7 分、第二段估 24.4 分。第二段兩種估法都在本人 2026-09-18 裁示的 25 分鐘單集例外之內；整集在膨脹情境下會超出全域 31 分鐘硬上限約 1.7 分鐘，本輪照實回報、不自行改 production-guideline.md 的全域規範。是否『可錄』的技術判定由 check-recording-ready.mjs 等既有 gate 另行確認，本自審不代替該判定。錄前仍有一項外部覆核：若 09/18 官方三大法人金額在下週三之前補齊，且結果會推翻『外資四天累計淨賣』以外的更大方向，需回頭校正。 【2026-09-18 最終第二讀修正輪補記】本輪只動四處公開交付缺陷（描述廣度口徑、描述與稿件的「只聽一個數字」矛盾、稿件穩懋段的 UTC 時區誤讀、描述的「多 N 倍」讀法），未刪任何一句稿。長度隨之由 8,238 漢字降為 8,236 漢字（差 2 字＝拿掉「中午」），第二段 6,152 字。估時同時列兩組基準並照實回報差異：上一輪 review 用的 EP50／EP51／EP54 中位 4.745 漢字每秒＝全稿 28.9 分、第二段 21.6 分（套 EP54 實錄 1.133 倍膨脹為 32.8／24.5 分）；而 production-guideline.md 的 SCRIPT-LEN 指定的是「最近三集」，有逐字稿＋實測秒數的最近三集其實是 EP52／EP53／EP54（EP55 無逐字稿），中位 4.496＝全稿 30.5 分、第二段 22.8 分（膨脹後 34.6／25.8 分）。未膨脹時兩組基準的第二段都在本人 2026-09-18 裁示的 25 分鐘單集例外之內；套膨脹情境後，canonical 那組的第二段 25.8 分會踩破 25 分例外 0.8 分，全稿在兩組基準下都超出全域 31 分鐘硬上限 1.8 至 3.6 分。本輪照實記錄、不自行刪稿、不自行改 production-guideline.md 的全域規範，交本人與後續輪次決定。",
      "anchor": "宏捷科這件事先記成自己的查核點，不在今天下結論。英業達下禮拜四香港那場，再另外核對公司有沒有新說法。"
    }
  },
  "lessons": {
    "applied": [
      {
        "case_id": "lesson:EP52-pilot-method-small-sample",
        "change": "講自製濾網時同列保留、排除與兩個具名反例，明說淨效用為零、看似上升的命中率是砍掉快一半分母換來的，全程不報預測勝率、不宣稱濾網有效。",
        "evidence": "我往回拉六個禮拜、二十四筆去算，濾網刪掉的正確警告跟錯誤警告一樣多，所以它的淨效用是零。"
      },
      {
        "case_id": "lesson:EP52-pilot-method-publication-availability",
        "change": "法人數字分軌：四天用官方 T86、第五天錄音時官方數字仍未補齊就不推算整週合計，只留待官方補齊的條件句，不把媒體口徑相加冒充官方累計。",
        "evidence": "禮拜一到禮拜四那一千零五十億，是官方三大法人統計，逐日加總對得起來。"
      },
      {
        "case_id": "EP53-editorial-whole-script-ownership",
        "change": "四問通讀後實際改了三處（補報酬指數白話、補 MLCC 白話與當週實例、統一唯一主比喻世界），改完重算三檔 SHA、重跑 style check 並以新 SHA 重簽，不沿用改稿前的 PASS。",
        "evidence": "它把配息也算回去，所以拿來跟個股的還原報酬比才公平。"
      },
      {
        "case_id": "EP56-cowork-delivery-codex-rejected-20260918",
        "change": "依 Codex 跨模型反證整合修正六處，全部同步到 broadcast-script.md、title-and-description.md、research-pack.md：①拆開毛利率 3.58 倍與營益率 2.53 倍，不再合併講「三到四倍」；②09/18 官方三大法人金額於 16:00 快照未發布，另查到的 T86 個股買賣超日報是股數口徑，換算不出官方金額版三大法人淨額，依規則刪除週五媒體數字與整週混合估計，只留四天官方數字＋待官方補齊的條件句；③把「同一份簡報的第四場本來就不可能產生新資訊」改成「查無新增書面文件，不代表不可能有口頭新資訊」；④市場廣度「78.4% 上漲」不再推成「閉著眼睛挑都賺」的期望值宣稱，改成「多數個股上漲、這是 beta」；⑤EPS 反推「只能靠出貨量」改成「光靠利潤率不夠，但不排除產品組合、價格、費用率、稅率」；⑥research-claude.md 仍缺件，如實記錄 DELIVERY_SUPPORT_MISSING，不冒充已交付。改完重算三檔 SHA、重跑 style check 與 writing check，以新 SHA 重簽，不沿用 Codex 退回前的 PASS。",
        "evidence": "換算成倍數，奇鋐毛利率的改善幅度是雙鴻的三點六倍，營益率的改善幅度是雙鴻的二點五倍，這兩把尺不一樣大，不能講成同一個倍數。"
      },
      {
        "case_id": "EP56-conference-deck-deep-read-20260918",
        "change": "本輪把 research-documents.json 的 149 個 MOPS 檔名全部做 text-layer 擷取（149/149），逐頁讀完 Tier 1 六家與 Tier 2 四家，改寫或新增六處：①穩懋失準的根因往前推一層：ep54 的卡 issued_at 2026-09-11T13:09:51Z，而 ep54 preclose 快照 fetched_at 2026-09-10T18:31:39+08:00 已載明穩懋 09/14（觀察窗第一個交易日）法說與簡報檔名，該簡報第三季展望是營收季增 low-teens、合併毛利率 low-thirties（對比第二季合併毛利率 28.2%），我沒開啟；下次驗法由「回撈一季財報」換成「發卡前先查觀察窗內有無已掛簡報的法說」。②收回無出處的「國巨 AI 占營收一成六」：兩份國巨簡報全文、shared-research.json 與 research-news.json 均查無此數，簡報最接近的是車用電子 15.9%（非 AI）；改用簡報實有的 MLCC 19.1% 與運算／企業系統 27.3%。③補奇鋐伺服器占營收的基準（2026Q2 66%、2025Q2 51%，簡報 p.13 應用別表），原稿只有失效條件沒有基準值。④新增全鏈毛利率階梯（奇鋐 32.57%、雙鴻 28.42%、日月光封測 Q3 財測 28–29%、欣興 24.8%、力成 21.8%、永擎 18.9%、緯穎 9.3%、英業達上半年 4.6%），並用日月光 Q3 財測（投控合併毛利率 20.5–21.5% vs 封測分部 28–29%，EMS 季增約 40% 但營益率僅 3.2–3.4%）證明合併數字會被低利潤率分部稀釋。⑤新增永擎 09/15 簡報的反證：上半年營收年增 44.5%，但 AI 占比由約 80% 降到約 60%、通用型伺服器由約 10% 升到約 30%，公司自陳 AI 出貨因料況遞延至下半年。⑥第三段由純揭露改為把本集的尺回頭量自己：英業達上半年營收年增 37% 但毛利率 5.5%→4.6%、營益率 2.1%→1.8%；宏捷科 09/09 簡報第三季展望為營收與前一季約略持平。下週行事曆同步依 MOPS 登記更正：國巨兩場（09/21 BofA、09/22 CLSA）、新增大立光 09/21 與英業達 09/24，且四家公司事先登記的簡報檔即本輪已讀的同一份。改完重算三檔 SHA、重跑 style check 與 writing check，以新 SHA 重簽，不沿用深讀前的 PASS。",
        "evidence": "我對一家公司說看戲別當佈局，而那家公司在我這個禮拜的第一天就要開法說，簡報已經掛在公開資訊觀測站上，檔案就躺在我自己的原料夾裡，我沒有去點開它。"
      },
      {
        "case_id": "EP56-second-read-fact-boundaries-20260918",
        "change": "依跨模型第二讀修正四處事實邊界並同步研究包：①標題與節目描述的『外資連四天都是淨賣』與官方 T86 逐日值相牴觸（09/17 為 +121.9 億），改成『四天累計賣超一千零五十億、禮拜四已轉買』，標題與描述同步，未引用未驗的週五官方數字，並在標題檔的內部備查補上外資逐日四筆供反查；②禾伸堂那一段稿內原本寫成公司原話，本專案沒有禾伸堂 MOPS 原檔，改標成 MoneyDJ 2026-09-08 報導的二手轉述，研究包〈反證三〉同步把來源等級寫在證據前面；③下週簡報『書面已確定不會變』收窄成截至 2026-09-18 16:03 凍結資料為止，並保留公司補掛新檔須重驗的條件；④第三段『這兩件事我今天不做動作』改成『今天不給結論、記成下一個查核點』，全稿不再宣告 9/17–9/18 的交易狀態；⑤研究包刪掉附錄第 13 點『簡報未開啟閱讀』這句與深讀一節互相矛盾的過時敘述，並把〈反證三〉Checkpoint 裡已收回的『國巨 AI 占營收 16%』換成簡報實有的 MLCC 19.1% 與運算／企業系統 27.3%，同時加一格『已收回、不得再用』的警告。改完重算三檔 SHA、重跑 style check 與 writing prepare／check，以新 SHA 重簽，不沿用第二讀前的 PASS。",
        "evidence": "這是二手轉述，不是公司原話，我拿它當線索，不當成已經釘死的事實。"
      },
      {
        "case_id": "EP56-ase-blended-margin-precision-20260918",
        "change": "跨模型第二讀遺漏的事實精度：稿件日月光段落原寫「合併毛利率只有二成到二成一」，但研究包與 MOPS 原檔（371120260730M001.pdf p.14–15）驗證的公司第三季財測是合併毛利率 20.5–21.5%，整數成數把 0.5 個百分點的精度吃掉了。本輪只改這一處，改成「二成零五到二成一五」；同句的分部數字原樣保留（封測毛利率二成八到二成九＝28–29%、電子代工營業利益率百分之三點二到三點四＝3.2–3.4%），研究包與標題敘述未動，全域規範與本人裁示的 25 分鐘單集例外也未動。修前原稿保存在 ep56/cowork/review/broadcast-script.pre-numbercorrection-20260918T115808Z.md（sha256 64b6972f…）。",
        "evidence": "可是合併毛利率只有二成零五到二成一五。"
      },
      {
        "case_id": "EP56-numeric-range-full-script-sweep-20260918",
        "change": "把上一輪只修一處的做法補成全稿同類掃描：機械列出稿內每一組「X 到 Y／X–Y」數字（共 11 組）與每一個「X 成」型單值（33 處）、「百分之 X」型（58 處），逐筆回對 research-pack 來源台帳與原始來源。11 組區間全部正確，其中日月光六組直接從 MOPS 原檔 371120260730M001.pdf p.14–15 的 text layer 覆核（投控合併營收季增 21–22%、合併毛利率 20.5–21.5%、封測營收季增 11–13%、封測毛利率 28–29%、EMS 營收季增約 40%、EMS 營益率 3.2–3.4%），聯邦基金利率區間對 FOMC 2026-09-16 聲明原文「3-3/4 to 4 percent」，禾伸堂兩組區間對 MoneyDJ 2026-09-08 轉述原文（5% 到 10%／35% 到 40% 以上），開獎尺三組對 ep54/forecast-contracts.json 的契約整數門檻，區間側本輪零修正。同類擴掃在單值側抓到兩處把原始小數截成整數成數的同型缺陷並修正：①永擎上半年營收年增，公司簡報 771120260915M001.pdf p.4 損益表自印 44.5%，稿內兩處寫「四成四」，改為「百分之四十四點五」；②國巨八月營收年增，TWSE 月營收開放資料（資料年月 11508）為 51.7996%、研究包記 51.80%，稿內寫「五成一」（截去 0.8 個百分點、且方向是向下截斷而非四捨五入），改為「百分之五十一點八」。其餘 89 個數字逐筆對上，未改；穩懋第三季展望的「一成出頭／三成出頭」對應公司原文的 low-teens／low-thirties，原始來源本身沒有小數，依指示不得無證據改動，改列為待本人裁量的開放項。research-pack.md 與 title-and-description.md 本輪未改（bytes 與 SHA 與上一輪相同）。修前原稿保存在 ep56/cowork/review/broadcast-script.pre-rangesweep-20260918T120617Z.md（sha256 fcd35bc3…，27,473 bytes），diff 實跑確認全檔只有第 143、187 兩行變動。",
        "evidence": "它上半年營收年增百分之四十四點五，看起來完全就是 AI 需求很好這個說法的樣板。"
      },
      {
        "case_id": "EP56-final-second-read-public-surface-fixes-20260918",
        "change": "依 2026-09-18 最終第二讀（.tmp/ep56-final-second-read-result-20260918.md，判定 PASS_WITH_FIXES）修四處會直接印給聽眾或與稿件矛盾的公開交付缺陷，只改 title-and-description.md 與 broadcast-script.md，不改研究包、registry、凍結原料與全域規範：①描述第一句把 611 檔子集的 78.4% 講成全市場，改成全市場口徑「將近七成的股票在漲，成交熱絡的那六百多檔更有近八成」，與稿件第一段（1,920 檔將近七成／611 檔將近八成）同口徑；本集第二段整段 beta 折扣的論證地基就是這個廣度數字，放大成全市場等於在節目入口先把地基講錯。②描述末 bullet「下禮拜二我只聽一個數字」與稿件「我要聽的不只是毛利率這一個數字」正面矛盾（查歷版：矛盾在第二讀之前的 18:16／19:32 兩份 pre-secondread 備份裡就已存在，歷輪都沒抓到），改成「我要聽的不只是毛利率，還有出貨量之外的組合跟定價」，不加入稿件沒有的新事實。③稿件穩懋段「九月十一號中午發出去的」是時區誤讀：ep54/forecast-contracts.json 的 issued_at 是 2026-09-11T13:09:51.337Z，結尾 Z 是 UTC，換算台北時間為 2026-09-11 21:09（週五晚間），不是中午；改成不含時區宣稱的「九月十一號發出去的」。結論方向不受影響（快照 09/10 18:31+08:00 仍早於發卡，發卡仍早於觀察窗第一天 09/14），但講錯的時間點會讓整段以時序為支柱的論證掉價。④描述「毛利率改善多三點六倍、營益率改善多二點五倍」的中文「多 N 倍」會被讀成 4.6／3.5 倍，改成與稿件同口徑的「改善幅度是雙鴻的三點六倍／二點五倍」（實算 8.16pp÷2.29pp=3.56、10.23pp÷4.04pp=2.53）。四處修完重算三檔 SHA、重跑 style check 與 writing prepare／check，以新 SHA 重簽，不沿用第二讀前的 PASS。修前兩份原稿保存在 ep56/cowork/review/broadcast-script.pre-secondreadfix-20260918T121939Z.md（sha256 efdc78d5…、27,518 bytes）與 ep56/cowork/review/title-and-description.pre-secondreadfix-20260918T121939Z.md（sha256 1b7e3958…、6,070 bytes）。voice-edit-verify.py 對 title-and-description.md 回 FAIL（中文數字集合多了「七成」「六百」），這是預期內：M1 是事實口徑修正、不是口吻修訂，所以本版不得以「只改口吻」路徑交付，走的是整稿自審重簽；broadcast-script.md 側四項全 PASS。",
        "evidence": "我這五張卡是九月十一號發出去的。"
      },
      {
        "case_id": "EP56-post-fix-second-read-repair-20260918",
        "change": "依 post-fix 第二讀（判定 PASS_WITH_FIXES）只修兩處措辭，未重寫、未重抓資料、未動 registry／raw／witness／Notion／圖卡：①稿件第 161 行「所以下禮拜二奇鋐在香港那兩場」把兩場都說成週二，但 event-forward-register.json 登記的是「奇鋐 115/09/22 至 115/09/24 08:00 香港，受邀參加 BofA Securities 2026 Asia Pacific Conference 與 CLSA 33rd Investors Forum 2026」，兩場橫跨 09/22–09/24，同檔 stance 欄本來就寫「九月二十二日起」；改成「所以下禮拜二起奇鋐在香港那兩場」，只補一個「起」字，不新增稿件沒有的日期事實。②禾伸堂被動元件本業毛利率的上限措辭：稿件第 175 行「百分之三十五到四十以上」與研究包第 289 行「35% 到 40% 以上」是自相矛盾的開口區間，而同一份研究包的來源台帳第 37 行與摘要第 387 行記的都是封閉區間「35–40%」；兩處一律改成封閉區間「百分之三十五到四十」「35% 到 40%」，與台帳同口徑。此處只收窄措辭，來源等級不動——該段仍明標為 MoneyDJ 2026-09-08 報導的二手轉述，未升格成公司原話。title-and-description.md 本輪未改（bytes 6,199、SHA 1355009a… 與上一輪相同，實跑確認）。research-pack.md 27,512→27,509 與 79,725→79,718 bytes 的差額即為刪去的兩處「以上」。上一輪 lessons.applied 裡 EP56-numeric-range-full-script-sweep-20260918 那筆記錄當時把來源轉述抄成「35% 到 40% 以上」，屬歷史紀錄原樣保留、不回填改寫。修前原稿保存在 ep56/cowork/review/broadcast-script.pre-postfixsecondread-20260918T123410Z.md（sha256 fd81b89d…、27,512 bytes）與 ep56/cowork/review/research-pack.pre-postfixsecondread-20260918T123410Z.md（sha256 2a48233f…、79,725 bytes），diff 實跑確認兩檔合計只有第 161、175、289 三行變動。改完重算三檔 SHA、重跑 style check 與 research／writing check、writing prepare／check／reconcile --dry-run，以新 SHA 重簽，不沿用修正前的 PASS。",
        "evidence": "所以下禮拜二起奇鋐在香港那兩場，我要聽的不只是毛利率這一個數字"
      }
    ],
    "next_check": "實錄到位後跑 tools/script-vs-delivery.py ep56：一看他有沒有在章節交界處自己補橋接句（本稿刻意把銜接寫在段末，若他仍大量自補，代表銜接還是不夠自然）；二看麥克風這個主比喻他留下幾拍、有沒有當場換成自己的講法，換掉的版本進詞庫 B 區、稿的版本進 C 區；三看開獎段刻意不逐檔報完整報酬這個取捨，他是自己補回去還是照樣跳過。另外 ep53/cowork/review.md 沒有 cowork-self-review 區塊，本集無前集自審可承接，已改沿 error-ledger，下一集若 ep54 或 ep55 補上自審需回頭確認是否有未採用的 next_check。本輪另留：若下週三之前官方三大法人金額補齊 09/18 數字，且與四天官方累計相加後方向翻轉「外資到週四為止淨賣」以外的更大結論，需回頭在下一集或補充說明校正；實錄比對時另留意本輪改寫的五段（法人口徑、市場廣度、催化劑不確定性、EPS 因果、倍數拆分）唸出來是否自然，有沒有被本人自己再精簡回單一數字。 本輪法說深讀另留三個可反駁的驗證點：①新規則「發卡前先查觀察窗內有無已掛簡報的法說」下一輪（EP57 發卡前）就要實跑，跑完把命中／落空逐檔記在該集 review，若連兩輪都沒有任何一檔被這條規則攔下或改判，代表這條規則在本節目的卡池裡沒有作用，要撤掉而不是留著當裝飾。②下週一至週四那幾場結束後，回頭核對「公司事先登記的簡報與實際使用的簡報是否相同」；若出現公司當場換檔或補掛新檔，本集「書面已確定不變」這句話就要在下一集具名更正。③國巨那個被收回的一成六，要查清楚它當初是從哪裡進到 EP55／EP56 上游的（可能是把車用電子 15.9% 誤記成 AI），找到來源後交 Codex 追加 error ledger；在找到來源之前不得再引用任何未附出處的占比數字。 本輪第二讀修正另留四個可反駁的驗證點：①下一集寫標題敘述前，先把標題／描述裡每一句法人方向的句子拿去對官方 T86 的逐日值，不只對累計值；本輪錯的形狀就是累計方向對、逐日措辭錯，這條要連兩集實跑才算有效。②禾伸堂這類『本專案無 MOPS 原檔、只有媒體轉述』的公司，下一集起在研究包來源台帳就標死來源等級，不要等到稿子寫成公司原話才回頭改。③下週一到週四那幾場結束後，回頭核對公司實際使用的簡報與事先登記的是否相同；若出現當場換檔或補掛新檔，本集那句已收窄到 16:03 截點的話要在下一集具名更新，而不是靠截點措辭免責。④實錄到位後用 tools/script-vs-delivery.py 量本集第二段的實際秒數，驗本輪 21.6 分（未膨脹）與 24.4 分（1.133 倍膨脹）兩個估法哪一個接近真實；若實錄第二段超過 25 分鐘，代表本人裁示的單集例外也不夠，下一集要先砍內容而不是先估時。 本輪事實精度修正另留一個可反駁的驗證點：下一集交稿前，把稿內每一個「X 成到 Y 成」型的公司財測區間逐個對回研究包來源台帳的原始小數區間，確認沒有再把 20.5–21.5% 這類帶小數的區間壓成整數成數；本輪錯的形狀是方向與量級都對、只有精度被四捨五入吃掉，字串型 gate 抓不到，要連兩集實跑逐筆對帳才算這條有效。 本輪全稿數字掃描另留兩個可反駁的驗證點：①上一輪寫的「下一集交稿前逐筆對回原始小數區間」這條，本輪已實跑一次（區間 11 組零修正、單值兩處修正），依原訂「連兩集實跑才算有效」，EP57 交稿前必須再跑一次並把逐筆結果寫進該集 review；若 EP57 那一輪又抓到同型缺陷，代表靠人工逐筆掃描守不住這個 class，要改成可重跑的檢查工具（把稿內數字與研究包來源台帳的數值做機械對帳），而不是再加一輪人工複查。②本輪修正的形狀是「向下截斷」而不是四捨五入（44.5→四成四、51.8→五成一），兩處都讓公司或官方數字看起來比實際小；下一集起在寫稿當下就規定：凡是要把帶小數的來源數字講成「X 成」型，必須先在研究包標出原始小數，截斷或進位任一方向都要在同一句留下可反查的原值。 本輪最終第二讀修正另留三個可反駁的驗證點：①描述與稿件的矛盾（「只聽一個數字」對「不只是毛利率」）在兩份 pre-secondread 備份裡就已存在、連續數輪人工通讀都沒抓到，形狀是「兩份檔各自內部自洽、只有跨檔對不上」；下一集起在交稿前必須機械對帳一次——把 title-and-description.md 的每一條 bullet 與描述首句，逐句回對 broadcast-script.md 裡對應的那一句，列出配對表寫進該集 review，連兩集實跑才算有效；若第二次仍靠人眼才抓到，就要改成可重跑的檢查工具，不再加一輪人工複查。②時區 class：本輪錯的形狀是把帶 Z 結尾的 UTC 時間戳當成台北當地時間唸出來（13:09Z 唸成「中午」）。下一集起凡是要把任何 JSON／API 的時間戳講成口語時刻（早上／中午／晚上／幾點），必須先在研究包寫出「原始字串＋時區＋換算後的 +08:00 時刻」三欄，缺任一欄就只准講日期不准講時刻；EP57 交稿前實跑一次並記錄命中筆數。③研究包兩處同源殘留本輪未改，依 brief 不擴大範圍：research-pack.md 的 Checkpoint 仍寫「唯一要的數字是第三季毛利率方向」（與稿件、與修正後的描述都不一致），以及「發卡前約十九個小時」（同一個 UTC 誤讀；實際區間為 2026-09-10 18:31+08:00 到 2026-09-11 21:09+08:00，共 26 小時 38 分）。兩處都不對外，但下游出卡或短影音若從研究包取材會再踩一次；下一輪動研究包時必須一起修，並在該輪重算 research-pack SHA、重跑所有 brief 與 card source gate。 本輪 post-fix 第二讀修正另留兩個可反駁的驗證點：①「稿件把多日期事件壓成單一日」這個 class 本輪是人眼抓到的，形狀是稿件內部自洽、只有跟 event-forward-register.json 對不上；下一集起在交稿前機械對帳一次——把稿內每一個指向未來場次的時間措辭（下禮拜X／幾月幾號／那兩場）逐句回對 event-forward-register.json 的 date 與 sources[].title 原文，列出配對表寫進該集 review，連兩集實跑才算有效；若第二次仍靠人眼才抓到，就改成可重跑的檢查工具，不再加一輪人工複查。②「開口區間」class：本輪錯的形狀是把來源台帳的封閉區間（35–40%）在敘述時加了「以上」變成開口區間，方向是放大己方論點，且字串型 gate 抓不到（兩處數字本身都對）。下一集起凡是稿內出現「X 到 Y」型區間，必須同時檢查有沒有被接上「以上／以下／左右／起跳」這類會改變區間邊界的尾綴，有的話要回對來源台帳確認來源本身是否也是開口；EP57 交稿前實跑一次並記錄命中筆數與逐筆處置。"
  },
  "blocking_findings": []
}
```

## Code 修復收據（2026-09-18 17:36 CST）

- 法說原檔補跑完成；`research-documents.json` 已落地。財務覆蓋為 169/181，7 檔 MOPS 端點耗盡，已留在來源缺口，不以其他資料冒充。
- 盤後較早的一輪把 `research-news.json` 回寫成 36 則版本，造成 writing brief 漂移。已由保留的 content-addressed RSS 原件重建原本 40 則版本：40 articles、54,033 bytes、SHA-256 `30ef62c88c52f784290924a9c16b49ffca5e9d7c423aa17e57d7c73bd3d6ffe9`；未重抓、未改 raw。
- 重新建立 research brief（413 inputs）與 writing brief（416 inputs），兩者來源逐筆 check PASS；重新執行 writing prepare、Friday events promote 與 writing check，均 PASS。事件檔已升格至 `ep56/event-review-verdicts.json`、`ep56/event-forward-register.json`。
- 最終 staged 檔仍以實際主筆版本為準：broadcast `d58ab5261d8cb8124dedd8ef924a921c28e1c685436c65f4ed2755477c0eaac5`、title `2268721a19e3dc57bfc27d6e02a8c8c8b9135795f6744ab31cc3380de3daac4c`、research pack `ee1fdb857b9abd3d096366c83897298194f27f13a49f92c0a5c6ed82ad3d9dcf`；style 與 `run-cowork-handoff --phase writing --mode check` 均通過。
- 原先的 `author-transaction.json` 在主筆子程序已結束、writer lock 已釋放且上述 gate 重跑通過後移除；未刪除任何 raw、witness、registry 或已錄作品。Notion、Codex 跨模型反證、第二 Claude 讀稿與圖卡仍分開處理，不在此收據冒充完成。


## Code delivery 2026-09-18T09:43:45.281Z

> Code交付待修：DELIVERY_CODEX_REJECTED broadcast-script.md:129、title-and-description.md:11 與 research-pack.md:166 把兩個不同改善比率合併成「三到四倍」：奇鋐相對雙鴻的毛利率改善是 8.16/2.28=3.58 倍，但營益率改善是 10.22/4.04=2.53 倍。這是本集核心反差的量化錯誤，研究包、口播與標題描述都必須由主筆一起修正後重簽。；broadcast-script.md:13、15 與 title-and-description.md:20 採用 2026-09-18(Fri) 外資 +869 億、三大法人 +1,165.86 億的媒體數字；research-pack.md:45、395 第 11 點明載官方 T86 在 16:00 截點尚未發布，錄前仍待官方覆核。這個未解的來源／口徑問題在本輪不能簽 ACCEPT；不能用已標註「媒體」或內部備查代替解決。；broadcast-script.md:93-94 把「同一份 2026-08-12 簡報」推成「本來就不可能產生新資訊」及「挑了一個不會產生新東西的催化劑」。research-pack.md:119 與附錄第 13 點只證明沒有查到新增文件，且本輪未開啟 PDF、沒有論壇逐字或公司新展望證據；可判為新增文件未驗證／待確認，不可宣稱該場不可能有口頭新資訊。；broadcast-script.md:33-35 由 611 檔中 78.4% 上漲推成「隨便閉著眼睛挑一檔，期望值本來就是賺」。上漲比例只證明正報酬觀測的占比，不證明等權平均報酬或期望值為正；這會把本集要提醒的 beta 基準誤說成獲利期望，需改成有證據的「多數個股上漲」等表述。；broadcast-script.md:141 與 research-pack.md:168 將半年 EPS 由 44.54 元提高到下半年 69.8 元，直接推成「只能靠出貨量」。現有數字最多支持單靠小幅利潤率提升不足，不能排除產品組合、價格、費用率、稅率或其他營運因素；主筆須收窄這個因果句，避免把估值反推冒充公司營運指引。；指定的 node tools/run-podcast-delivery-job.mjs --subject ep56 2 已執行，但因缺少 research-claude.md 回傳 DELIVERY_BLOCKED，沒有產生 proposal subject。這與上述內容退回一致；本輪不得藉此偽造 subject 或建立 proposal，待主筆整合反證、補齊當版支持檔並重簽後再開新一輪。。看 data/delivery-jobs/ep56 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。本集兩輪付費互審額度已用完，交 Code 檢查；Cowork 不需反覆重交或等待自動第三輪，不自行重置額度。

## 主筆整合輪（2026-09-18 18:20 CST）：回應 Codex DELIVERY_CODEX_REJECTED

本輪由本機 Claude Code 主筆逐條回應上面 `Code delivery 2026-09-18T09:43:45.281Z` 的六項反證，實改 `broadcast-script.md`、`title-and-description.md`、`research-pack.md` 三檔並重簽。逐項處置：

1. **改善倍數拆開**：`broadcast-script.md:129`、`title-and-description.md`（推薦標題第 3 條 bullet）、`research-pack.md`（產業鏈傳導段與候選同業比較段，共 3 處）全部改成「毛利率改善 3.58 倍、營益率改善 2.53 倍，兩把不同的尺不能合併講」，不再出現「三到四倍」的合併講法（僅在解釋這個錯誤本身時引用原句）。
2. **法人數字口徑**：16:00 官方三大法人金額截點確認未發布；另查了 09-18 的 T86 個股買賣超日報原件（`data/raw/01bcf40f6bc3651eb33305b1f14ba472b548afa68a759acadc22169f5a98c59d.json`，實跑 `python3` 讀取確認：`fields` 含「買賣超股數」、`hints: 單位：股`、1,335 檔個股列），這是**股數口徑的個股明細**，不是官方金額版全市場三大法人加總，無法用來覆核媒體報的金額數字，也不做逐檔乘價格的重新推算（超出本輪範圍、等同重建官方尚未發布的統計）。依 brief 給的 fallback 條款「否則刪除週五總額，只保留已驗官方截點與待官方補齊的條件句」處置：三檔全部刪除週五媒體數字（外資 +869 億、三大法人 +1,165.86 億）與五天混合估計（約 −185.6 億），只留四天官方數字（外資 −1,054.6 億、投信 +240.5 億、三大法人 −1,221.0 億）＋明確的「今天官方數字錄音時還沒補齊，本集不把整週方向定案」條件句。media 數字保留在 research-pack.md 的來源台帳供研究參考，明標「不採用」。
3. **法說資訊能力**：`broadcast-script.md:93` 與 `research-pack.md`（3017 奇鋐開獎段落）都把「本來就不可能產生新資訊」改成「查無新增書面文件，不代表不可能有口頭新資訊」，並把當初的錯誤重新定性為「挑了一個就算有新資訊也驗不到的催化劑」，不再排除口頭更新的可能性。
4. **市場廣度**：`broadcast-script.md:33`、`research-pack.md`（矛盾證據段 2 處）把「隨便閉著眼睛挑一檔，期望值本來就是賺」改成「多數個股上漲，這是 beta，不是選股能力」，並在 research-pack.md 加一句：「78.4% 只證明正報酬個股的占比高，不等於等權平均報酬或期望值為正」。
5. **EPS 因果**：`broadcast-script.md:143`、`research-pack.md`（散熱模組候選同業比較段）都把「只能靠出貨量」改成「光靠再擠兩三個百分點的利潤率不夠，但不排除產品組合、報價、費用率、稅率」，並把下週二法說要聽的範圍從「只有毛利率一個數字」擴大成「毛利率方向＋出貨量之外的組合／定價說法」。
6. **support file research-claude.md**：**仍缺件**。`node tools/run-podcast-delivery-job.mjs --subject ep56 2` 這一輪因缺 `research-claude.md` 回傳 `DELIVERY_BLOCKED`（見上方 Code delivery 收據原文）；本輪確認 `ep56/research-claude.md` 目前不存在（`find ep56 -iname "research-claude*"` 零命中），依 EP53 起分工，本集研究本來就沒有走 `research-codex.md`／`research-claude.md` 雙軌獨立研究，走的是 `cowork-workflow.md` 的單一 research-pack 交接流程。**`DELIVERY_SUPPORT_MISSING research-claude.md`**：這是 `run-podcast-delivery-job.mjs` 工具鏈仍要求舊分工的 support file、但新分工不產這份檔的落差，本輪不偽造 `research-claude.md`，交 Code／使用者決定是要調整該工具的必要輸入清單，還是回頭補產這份檔。

### 驗收

- `python3 -c "import hashlib; ..."` 重算三檔 SHA：research `0aee23f116f2ac69f4fadc53f60f9310814f9d5790409f524afd11902f7a33c2`、broadcast `4ddd966d2b23e4c7f1fed52e229ab1919124e4371e9e0172c6b8c35647a8a388`、title `e6a55b57c4852f2fa09f5196b26440f4d3f07fc99c97fbbdbd5bba61479488eb`。
- `node tools/check-cowork-style.mjs ep56/cowork/staged/broadcast-script.md ep56/cowork/staged/title-and-description.md` → 首次跑出 2 個 error（`em-dash` 於 broadcast-script.md:93、`owner-rejected-phrase`「我手上」於 broadcast-script.md:143），修正後重跑 → `ok=true`，兩份皆零 finding，exit 0。
- `node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode prepare` → 因本輪改了 research-pack.md，重新綁定 writing brief 為 416 inputs，`COWORK_HANDOFF_PREPARE_PASS ep56 phase=writing steps=4`，exit 0；同時列印 `COWORK_HANDOFF_RECONCILED ... drift=2 state=DRIFT_REVALIDATION_REQUIRED`（因 self-review 尚未重簽，屬預期中間態）。
- 重簽 `cowork-self-review`（`reviewed_at: 2026-09-18T10:20:15Z`）後跑 `node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode check` → `COWORK_STAGED_PASS ep56 phase=writing path=ep56/cowork/staged/broadcast-script.md`、`COWORK_HANDOFF_CHECK_PASS ep56 phase=writing steps=1`，exit 0。

### 狀態

- 本輪三份 staged 檔已通過 style check 與 writing check，自審已重簽當版 SHA。
- **不宣稱可錄**：`check-recording-ready.mjs` 本輪未跑，錄音可否仍待該 gate 與 Notion 同步分開驗證；`research-claude.md` 缺件的落差交 Code／使用者處理，本輪不視為已交付支持檔。
- Notion 同步、Codex 第二輪跨模型反證與另一個 Claude session 的第二讀仍待進行；收到新反證後由本主筆整合、重讀全稿並重簽，不沿用本輪 PASS。


## Code delivery 2026-09-18T10:27:23.701Z

> 本集兩輪付費互審額度已用完，交 Code 檢查；Cowork 不需反覆重交或等待自動第三輪，不自行重置額度。

## Code 收尾：研究 manifest 防晚到覆寫（2026-09-18 18:36 CST）

- 已在 `tools/collect-research-news.mjs` 加入 consumed-manifest pin 檢查：只要本集 research／writing brief 已綁定 `research-news.json` 的 path、bytes、SHA，晚到的 collector 若候選或目前 manifest 不完全相符即 fail-closed，拒絕覆寫；不改已消費的 brief、raw 或 witness。
- 已在 `tools/collect-research-news.test.mjs` 加入「brief 已綁定後晚到 collector 不得覆寫」回歸案例。
- 驗證：`node --test tools/collect-research-news.test.mjs` → `tests 32 / pass 32 / fail 0`；選定回歸組 `node --test tools/collect-research-news.test.mjs tools/build-cowork-brief.test.mjs tools/check-cowork-brief.test.mjs tools/run-cowork-handoff.test.mjs` → `tests 244 / pass 244 / fail 0`。
- 正式族群掃描仍遵守安全時間門檻；18:31 CST 執行 `scan_biaotai.py` 被正確拒絕（`selection slot 2026-09-18(Fri) 尚未到安全盤後時間`），不以未完成交易日產生週五正式榜。法說原檔與正式掃描到位後再續接，不以 FinMind 補件冒充官方來源。

## 卡片 lane 狀態（2026-09-18 18:36 CST）

- `check-card-source-alignment.mjs ep56`：PASS（3 份資料源、2 份 HTML、8 張圖與出圖時一致）。
- `check-card-qa.mjs ep56`：PASS；`check-visual-signoff.mjs ep56`：PASS（每週台股大小事 4 張、上週大小事開獎 4 張，均有 Codex 視覺簽核）。
- `run-podcast-card-job.mjs --check` 仍為 INCOMPLETE：`friday_carousel` 缺 `下週族群風向` 4 張圖與 HTML；不以缺上游正式族群掃描時硬生卡面，也不把兩組已完成卡宣稱成三組完成。

## 主筆重讀輪（2026-09-18 19:05 CST）：法說原檔補齊後（149 份／14 gap）複查

本輪回應 `research-documents.json` 的重試更新（`retrieved_at=2026-09-18T10:46:30.202Z`，149 份 PDF、14 個 gap，`complete=false`）。先讀 `cowork-workflow.md`、`editorial-method.md`、`brief.research.json`（431 inputs）、`brief.writing.json`（434 inputs），再比對三份 staged 檔現況與上一輪（18:20 CST 主筆整合輪）的落點。

**找出真正新增的原檔**：用 `data/raw/*.pdf` 的檔案 mtime 分界（18:20 CST 那輪收尾之後才落地的檔才算新），共 17 份，全在 18:46–18:57 CST 這段落地，時間點清楚晚於上一輪整合完成時刻：

| 股票 | 公司 | 原檔 |
| --- | --- | --- |
| 1307 | 三芳 | 130720260916M002.pdf |
| 1419 | 新紡 | 141920260914M001.pdf |
| 1449 | 佳和 | 144920260916M001.pdf |
| 1464 | 得力 | 146420260914M001.pdf |
| 2850 | 新產 | 285020260914M001.pdf |
| 3444 | 利機 | 344420260917M001.pdf |
| 3481 | 群創 | 348120260818M001.pdf |
| 3515 | 華擎 | 351520260916M001.pdf |
| 4104 | 佳醫 | 410420260915M001.pdf |
| 4417 | 金洲 | 441720260915M001.pdf |
| 4442 | 竣邦-KY | 444220260916M001.pdf |
| 6739 | 竹陞科技 | 673920260909M002.pdf |
| 6757 | 台灣虎航 | 675720260915M001.pdf |
| 6770 | 力積電 | 677020260911M001.pdf |
| 6906 | 現觀科 | 690620260916M001.pdf |
| 7610 | 聯友金屬-創 | 761020260831M001.pdf |
| 9939 | 宏全 | 993920260820M001.pdf |

**是否影響本集主張**：這 17 家分屬紡織（三芳／新紡／佳和）、產險（新產）、機械（利機）、面板（群創）、主機板（華擎）、醫療（佳醫）、電子零組件（金洲／竣邦-KY）、半導體服務（竹陞科技）、航空（台灣虎航）、記憶體/邏輯晶圓代工（力積電）、光學元件（現觀科）、金屬回收（聯友金屬）、飲料容器（宏全）——沒有一家落在本集已定主張碰到的四組同業比較（散熱：3017 奇鋐 vs 3324 雙鴻；被動元件：2327 國巨 vs 華新科 vs 禾伸堂；光學：玉晶光 vs 大立光；產業鏈傳導的九檔追蹤池）。逐一核對 `event-forward-register.json`（下週三場：2327、3017、3324）與 `editorial-intake.postclose-delta.json` 的 `candidate_delta`（top/bottom 進出榜），17 檔中只有 7610 聯友金屬出現在 `bottom_exited`（上週最差表現榜單退出），跟本集任何一句主張沒有交集。實際開了 `6770 力積電` 的原始 PDF 通讀確認：內容是 2Q26 法說（營收 172.91 億、EPS 0.76、3D AI 晶圓代工占營收 5.4%，WoW 堆疊／HBM PWF／中介層／矽電容），跟本集散熱、被動元件、光學三組比較與奇鋐催化劑都無關，抽樣結果支持「17 檔皆與本集主張無交集」的判斷，不逐份再開其餘 16 份。

**14 個 gap**：`1560`×2、`2317`、`2948`、`4807`(pptx)、`4958`×2、`5284`(pptx)、`5520`(pptx)、`6584`(pptx)、`6840`、`7717`、`7769`、`9942`——同樣不含 3017、3324、2327、國巨/華新科/禾伸堂、玉晶光/大立光任一家，如實保留，不為了衝數字改稿。

**結論：三份 staged 檔不改。** `broadcast-script.md`／`title-and-description.md`／`research-pack.md` 的 sha256 現況（`4ddd966d…`／`e6a55b57…`／`0aee23f1…`）與 18:20 CST 那輪重簽時完全一致，代表這段期間沒人動過稿，也不需要本輪動。因為沒有任何 staged 內容變更，不重跑 `check-cowork-style.mjs` / `build-cowork-brief.mjs` / `check-cowork-brief.mjs` / `run-cowork-handoff.mjs`（brief 第 5 項的觸發條件「若改了任何 staged 檔」未成立），也不重簽 `cowork-self-review`（沿用 18:20 CST 那份即可，重簽會是無意義的空轉）。

**狀態**：本輪只是讀＋核對，沒有新結論、沒有新缺件。`complete=false` 依舊，14 個 gap 依舊未解，不宣稱法說原檔已補齊，不宣稱可錄。

---

## 法說原檔深讀輪（2026-09-18T11:32Z，本機 Claude Code 主筆）

### 做了什麼

`research-documents.json`（`as_of_date` 2026-09-18、`complete=false`、`gaps` 14、`extraction_status: NOT_RUN_COWORK_READS_ORIGINAL`）的 **149 個檔名全部用 PyMuPDF 做 text-layer 擷取，149/149 成功**，輸出留在 `.tmp/ep56-deepread/text/`。擷取不等於研究，所以再依「是否可能改變本集主張」分三層，Tier 1 與 Tier 2 的關鍵檔逐頁讀原文；圖表頁改用 150dpi 轉圖目視判讀，不採信 text layer 的排列順序。

**149 個檔名只對應 136 份不重複 PDF（依 SHA256）。** 7 家公司把同一份簡報掛 2 到 5 個場次檔名（亞德客-KY 5、力旺 4、英業達 3，中砂／可成／景碩／矽力*-KY 各 2）。這是本集「同一份簡報連續掛四場」那個說法的可複製計數方法。

### 讀了哪些（Tier 1：9 檔 / 6 家，全部逐頁讀完）

| 股票 | 檔名 | sha256（前 8） | 取到的關鍵事實 |
| --- | --- | --- | --- |
| 3017 奇鋐 | 301720260812M001.pdf | `9818b747` | p.3 GM 32.57%／OPM 27.44%（公司自印差額 8.16／10.23 個百分點）；**p.13 應用別：2026Q2 Server 324 億元占 66%，2025Q2 150 億元占 51%**；p.18 存貨週轉 145 天（前季 132、去年 174）；p.19 H1 資本支出 71.12 億元年增 121.63% |
| 3324 雙鴻 | 332420260818M001.pdf | `3f0919d0` | p.12 GM 28.4%（前季 29.7%、去年 26.1%）、OPM 16.0%（17.8%、11.9%）、淨利季減 17.9%。**p.8 產品組合是圖像、無數字，不引用** |
| 2327 國巨 | 232720260828M001.pdf / 232720260908M001.pdf | `3cd71078` / `88e28295` | p.15 GM 38.5%（季增 0.4／年增 2.9pp）、OPM 26.4%、EPS 4.59；公司原文「受惠於價格調整及 A.I. 產品組合優化」。**p.13 產品別：磁性 23.5%／鉭電容 23.8%／MLCC 19.1%／電阻 14.3%／傳感器 10.9%／其他 8.4%；產業別運算企業系統 27.3%、車用 15.9%**。兩版逐頁比對只差一個數字（電阻 14.3%→13.5%，弧長未改、9/8 版六項合計 99.2%） |
| 3105 穩懋 | 310520260909M001.pdf | `cac67fdd` | p.30 Q2 合併 GM 28.2%（季增 1.9pp）、OPM 14.1%（季增 4.8pp）、營收 52.57 億元季增 15%；p.32 Optical 由 2Q25 無此項 → 1Q26 5–10% → 2Q26 10–15%；**p.33「第三季合併營收預計將較前一季成長 low-teens 百分比」「第三季合併毛利率預計約為 low-thirties 的水準」** |
| 8086 宏捷科 | 808620260907M001.pdf | `65cde18c` | p.5／p.9 Q2 營收 12.98 億元季增 6.2%、GM 29.98%（H1 32.23%，反推 Q1 約 34.6%）、EPS 1.42；**p.11「預估第三季營收將與前一季約略持平」「審慎看待市場需求」** |
| 2356 英業達 | 235620260819M008.pdf | `bfe8dab4` | p.3 H1 營收 4,701.68 億元年增 37%，**GM 4.6%（去年 5.5%）、OPM 1.8%（去年 2.1%）**。M006／M007／M008 三個檔名同一個 SHA |

### Tier 2 裡真正改變本集第二段的四家

- **3711 日月光投控**（`2cb26bc6`，p.14–15）：Q3 展望 投控合併營收季增 21–22%／GM 20.5–21.5%／OPM 11.5–12.5%；**封測分部營收季增 11–13%／GM 28–29%；EMS 營收季增約 40%／OPM 僅 3.2–3.4%**。合併 GM 被 EMS 稀釋 7–8 個百分點。
- **3037 欣興**（`40f687bb`，p.3–4）：Q2 GM 24.8%（前季 18.0%、去年 13.1%）、OPM 15.5%（去年 4.6%）；**營業外收入 89.25 億元大於營業利益 66.51 億元**。
- **7711 永擎**（`e33b2c86`，9/15 上傳，本輪最新的 AI 伺服器原檔，p.4／p.8）：Q2 GM 18.9%（去年 6.7%）；**AI 占營收由 2025H1 約 80% 降到 2026H1 約 60%，通用型伺服器由約 10% 升到約 30%**；公司自陳「AI 產品 H1 因料況致出貨時程遞延」；H1 營業現金流 −36.42 億元。
- **6669 緯穎**（`945fc84c`，p.3）：Q2 營收年增 26.0% 但**季增只有 0.6%**，GM 9.3%、OPM 7.3%。

另記一筆不解釋的矛盾：**4971 IET-KY**（`f7d49d4e`，p.6，GaAs／InP 磊晶，穩懋與宏捷科的上游）Q2 營收季減 22.9%、GM 由 47.84% 掉到 34.00%。上游走弱、下游兩家代工第二季都季增，本輪無證據解釋，不進口播。

### 哪些排除、為什麼（Tier 3：95 檔 / 89 家）

| 代表股票 | 產業 | 排除原因 |
| --- | --- | --- |
| 1301 台塑 / 1310 台苯 / 6505 台塑化 | 塑化 | 與本集「AI 鏈利潤率分層」沒有共同驅動因子 |
| 1419 新紡 / 1449 佳和 / 1477 聚陽 / 9802 鈺齊-KY | 紡織 | 本輪沒有任何一條傳導鏈經過成衣代工 |
| 2832 台產 / 2836 高雄銀 / 2850 新產 / 2885 元大金 | 金融保險 | 第一段講的是利率對評價的折現效果，不是金融股利差受惠，混講等於偷換主詞 |
| 1734 杏輝 / 1762 中化生 / 4105 東洋 / 4142 國光生 / 4168 醣聯 / 6620 漢達 / 7799 禾榮科 | 生技 | 與本集任一主張無傳導關係 |
| 2606 裕民 / 2612 中航 / 6757 台灣虎航 / 2633 高鐵 | 航運運輸 | 本週航運平均 +0.34%，與 SCFI 連八漲方向相反，屬矛盾保留在外部觀點節 |
| 1590 亞德客-KY | 氣動元件 | 9/22 確有香港 BofA 場，但同一份 8/19 簡報掛 5 個檔名，且不在本集傳導鏈上 |
| 1219 福壽 / 2754 藏壽司 / 2912 統一超 / 5903 全家 / 8462 柏文 | 食品零售服務 | 內需消費，與 AI 資本支出無共同驅動 |

Tier 2 的 39 家有 35 家讀過但不進口播，理由不是不相關，是**沒有可反駁的新事實**（絕大多數是第二季既有數字重述；149 檔裡只有 17 檔含前瞻語言，而下週要講的奇鋐、雙鴻、國巨三家全部沒有）。

### 有沒有改稿：有，改了七處

| # | 改在哪 | 改前 | 改後與依據 |
| --- | --- | --- | --- |
| 1 | 第一段行事曆 | 「三場說明會，都在香港」，只列國巨 9/21、奇鋐 9/22、雙鴻 9/23 | 依 MOPS 登記更正為國巨兩場（9/21 BofA、9/22 CLSA）、奇鋐 9/22、雙鴻 9/23，**新增大立光 9/21、英業達 9/24**；並新增「公司事先登記的簡報就是本輪已讀完的同一份」這個可查事實 |
| 2 | 奇鋐失效條件第一條 | 「我查到的只有同一份簡報連續掛了四場」（語氣待確認） | 升格為已核對：下週那場公司事先登記的仍是同一份，書面已確定不變 |
| 3 | **穩懋檢討（本輪最大改動）** | 根因寫成「判定工具與標的型態不匹配」，下次驗法是回撈第四象限失準股的營益率轉正比例 | 往前推一層：`ep54/forecast-contracts.json` `issued_at` **2026-09-11T13:09:51.337Z**，而 `ep54/editorial-intake-sources/preclose/mops-conferences-otc-202609.json` `fetched_at` **2026-09-10T18:31:39+08:00** 的凍結快照已載明穩懋 9/14（觀察窗第一個交易日）14:00 UBS 論壇與簡報檔名 `310520260909M001.pdf`，該簡報第三季展望是營收季增 low-teens、合併 GM low-thirties（對比 Q2 合併 GM 28.2%）。新驗法改成「發卡前先查觀察窗內有無已掛簡報的法說，有就先讀完再決定發不發」，下週即可執行 |
| 4 | 散熱鏈段 | 只有奇鋐對雙鴻兩家的毛利率比較 | 新增全鏈毛利率階梯（奇鋐 32.57%／雙鴻 28.42%／日月光封測 Q3 財測 28–29%／欣興 24.8%／力成 21.8%／永擎 18.9%／緯穎 9.3%／英業達 H1 4.6%）＋日月光合併被 EMS 稀釋的拆解＋永擎 AI 占比由約 80% 降到約 60% 的反證 |
| 5 | 奇鋐估值段 | 失效條件提到「下修伺服器占營收比重」但全稿沒有現值 | 補公司簡報自印的基準：2026Q2 伺服器占 66%、2025Q2 占 51% |
| 6 | **被動元件段（收回一個無出處數字）** | 「AI 占營收能不能從第二季的一成六再往上」 | 兩份國巨簡報全文、`shared-research.json`、`research-news.json` 全部搜過，**查無此數**；簡報最接近 16% 的是車用電子 15.9%（非 AI）。稿內明講收回，改用簡報實有的 MLCC 19.1% 與運算／企業系統 27.3% |
| 7 | 第三段持倉 | 只做利益揭露，無內容 | 把本集的尺回頭量自己：英業達 H1 營收年增 37% 但 GM 5.5%→4.6%、OPM 2.1%→1.8%；宏捷科 9/9 簡報第三季展望「營收與前一季約略持平／審慎看待」。**明講不做動作**（進場價與論點條件不在本輪資料裡），只記為查核點 |

改動後重算三檔 SHA、重跑 writing prepare 重綁來源、以新 SHA 重簽唯一 `cowork-self-review`，不沿用深讀前的 PASS。

**實際 SHA（當版）：**

```
3766c311c550d7f1671c3b2875c287d1dd2f47b21fa86c6a31e51ab5cbfa9050  ep56/cowork/staged/research-pack.md   (77,849 bytes，深讀前 0aee23f1… / 52,922 bytes)
991e06c3c854a396321efaef411ecf074fac3787092c4ebfececc9a6122e48b0  ep56/cowork/staged/broadcast-script.md (26,954 bytes，深讀前 4ddd966d… / 20,575 bytes)
e6a55b57c4852f2fa09f5196b26440f4d3f07fc99c97fbbdbd5bba61479488eb  ep56/cowork/staged/title-and-description.md (未改動)
```

### 指令原始輸出

`node tools/check-cowork-style.mjs ep56/cowork/staged/broadcast-script.md ep56/cowork/staged/title-and-description.md`（exit 0）：

```
{
  "ok": true,
  "audits": [
    { "file": "ep56/cowork/staged/broadcast-script.md", "profile": "script", "ok": true,
      "metrics": { "characters": 8977, "em_dash_groups": 0, "bold_spans": 0, "bold_characters": 0,
                   "phrase_occurrences": 0, "han_characters": 8064, "voice_occurrences": 12,
                   "voice_per_10000_han_chars": 14.9, "voice_density_severity": "review" },
      "findings": [] },
    { "file": "ep56/cowork/staged/title-and-description.md", "profile": "metadata", "ok": true,
      "metrics": { "characters": 317, "em_dash_groups": 0, "bold_spans": 0, "bold_characters": 0,
                   "phrase_occurrences": 0, "han_characters": 273, "voice_occurrences": 0,
                   "voice_per_10000_han_chars": 0, "voice_density_severity": "review" },
      "findings": [] }
  ]
}
STYLE_EXIT=0
```

`node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode check`，**第一次跑是紅的**（改了 staged 研究但還沒重綁 brief），原始輸出：

```
COWORK_STAGED_BLOCKED bytes 漂移 role=staged_research_pack expected=77849 actual=52922
COWORK_STAGED_BLOCKED SHA 漂移 role=staged_research_pack expected=3766c311c550d7f1671c3b2875c287d1dd2f47b21fa86c6a31e51ab5cbfa9050 actual=0aee23f116f2ac69f4fadc53f60f9310814f9d5790409f524afd11902f7a33c2
COWORK_HANDOFF_BLOCKED check-cowork-staged.mjs 失敗（exit 1）
```

依 `cowork-workflow.md`「來源或 staged 研究改了就重綁」跑 `--phase writing --mode prepare`（尾段原始輸出）：

```
COWORK_TRANSCRIPT_REVIEW_READY ep56 exit=0 summary_target=ep56/cowork/review.md
FRIDAY_EVENTS_PROMOTE_PASS ep56 state=idempotent files=ep56/event-review-verdicts.json,ep56/event-forward-register.json
COWORK_BRIEF_WRITTEN ep56 phase=writing inputs=434 path=ep56/cowork/brief.writing.json
COWORK_HANDOFF_PREPARE_PASS ep56 phase=writing steps=4
COWORK_HANDOFF_RECONCILED ep56 trigger=writing-prepare revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT
```

再跑 `--phase writing --mode check`（exit 0）完整輸出：

```
COWORK_STYLE_AUDIT {"schema_version":"cowork-style-audit/v1","file":"ep56/cowork/staged/broadcast-script.md","profile":"script","scope":"mechanical-style-only","ok":true,"metrics":{"characters":8977,"em_dash_groups":0,"bold_spans":0,"bold_characters":0,"bold_spans_per_1000_chars":0,"phrase_occurrences":0,"phrases_per_1000_chars":0,"han_characters":8064,"voice_occurrences":12,"voice_per_10000_han_chars":14.9,"voice_density_severity":"review"},"findings":[]}
COWORK_STYLE_AUDIT {"schema_version":"cowork-style-audit/v1","file":"ep56/cowork/staged/title-and-description.md","profile":"metadata","scope":"mechanical-style-only","ok":true,"metrics":{"characters":317,"em_dash_groups":0,"bold_spans":0,"bold_characters":0,"bold_spans_per_1000_chars":0,"phrase_occurrences":0,"phrases_per_1000_chars":0,"han_characters":273,"voice_occurrences":0,"voice_per_10000_han_chars":0,"voice_density_severity":"review"},"findings":[]}
COWORK_STAGED_PASS ep56 phase=writing path=ep56/cowork/staged/broadcast-script.md
COWORK_HANDOFF_CHECK_PASS ep56 phase=writing steps=1
```

### 下週的事只能是 checkpoint，不得寫成結論

下列全部出自 `ep56/editorial-intake-sources/postclose/mops-conferences-{sii,otc}-202609.json` 的**登記行程**，不是已發生的內容。稿內所有下週項目都寫成「要聽什麼／出現什麼算我錯」，零結論句。

| 日期 | 公司 | 公司事先登記的簡報 | 本輪是否已讀 |
| --- | --- | --- | --- |
| 09-21(Mon) 14:00 | 2327 國巨（BofA，香港港島香格里拉） | 232720260908M001.pdf | 是 |
| 09-21(Mon) 09:30 | 3008 大立光（CITIC CLSA，香港君悅） | 300820260709M001.pdf | 是 |
| 09-22(Tue) 08:30 | 2327 國巨（CLSA，香港君悅） | 232720260908M001.pdf | 是，與 9/21 同一份 |
| 09-22(Tue) 08:00 | 3017 奇鋐（BofA，香港） | 301720260812M001.pdf | 是 |
| 09-22(Tue) 08:00 | 6805 富世達（BofA 同場） | 680520260804M001.pdf | 否，表格全為圖像、text layer 為空，**不引用其任何數字** |
| 09-23(Wed) 09:00 | 3324 雙鴻（BofA，香港港島香格里拉） | 332420260818M001.pdf | 是 |
| 09-24(Thu) 09:00 | 2356 英業達（BofA，香港） | 235620260819M008.pdf | 是 |

### 本輪缺件與不得宣稱的事

1. **華新科 2492 與禾伸堂 3026 在 149 檔裡完全沒有 MOPS 原檔。** 禾伸堂的占比與毛利率區間只有 MoneyDJ 二手報導，口播不得講成「公司法說原文」。
2. `research-documents.json` `complete=false`、`gaps` 14 筆（例：1560 中砂 `156020260907M002.pdf`，原因 `The operation was aborted due to timeout`），缺件皆不在 Tier 1。
3. 149 檔全部完成 text-layer 擷取，但 33 檔屬低文字密度（每頁平均不到 200 字），表格與圖表是圖像。**本輪只對國巨 p.13 做轉圖目視判讀；奇鋐 p.10–12／p.14、雙鴻 p.8、富世達全份未做視覺判讀，其數字一律不得引用。** 奇鋐 p.13 是例外，因該頁表格有完整 text layer。
4. 國巨 8/28 與 9/8 版的電阻產品 14.3%→13.5% 差異不進口播：與本集主張無關，且 9/8 版六項合計 99.2%，公司端口徑無法判定哪一版為準。
5. **本輪沒有任何一場法說的逐字稿或會後摘要。** 所有「公司說」都只指簡報上印的字，台上口頭講了什麼這一輪查不到。
6. 被收回的「國巨 AI 占營收 16%」尚未查出它當初從哪個上游進到稿裡（疑似把車用電子 15.9% 誤記成 AI）。**這一筆要交 Codex 追加 error ledger**，在找到來源之前不得再引用任何未附出處的占比數字。
7. Codex 跨模型反證與第二讀（另一個 Claude session）**尚未針對本深讀版交付**。本版仍是 `SELF_REVIEWED_DRAFT`，不等於可錄、不等於互審完成、不等於 Notion 已同步。
## 本人裁示：EP56 第二段錄音預算例外（2026-09-18）

本人確認：本集第三段只有持倉狀態回報，沒有新增買進、賣出或加減碼，因此第二段可放寬至 **25 分鐘**；這是 EP56 的單集錄音預算，不改寫 `production-guideline.md` 的全域第二段 20 分鐘硬上限。跨模型第二讀提出的「第二段超過 20 分鐘」在本集以此裁示解除；整集仍須控制在可錄範圍，並於修訂後重新估時。

---

## 跨模型第二讀修正輪（2026-09-18 19:52 CST／11:52Z，本機 Claude Code 主筆）

本輪依本人指示，在自行取得的 writer guard 內直接修正三份 staged 交付物並完成驗收。**Guard：`node tools/cowork-session-guard.mjs --episode ep56 --actor claude-code --acquire` → `COWORK_SESSION_GUARD_ACQUIRED ep56 token=b70de503-9c69-45ea-9424-46556878d254`（非 BUSY），本輪結束後釋放同一個 token。** 修前三檔原稿已完整保存到 `ep56/cowork/review/`（`*.pre-secondread-20260918T114944Z.md`），未刪任何歷史。

### 實際改動（五項必修全部落地）

| # | 檔案 | 改前 | 改後 |
| --- | --- | --- | --- |
| 1 | `title-and-description.md`（推薦標題＋節目描述） | 標題「外資連四天還在賣」；描述「外資從禮拜一賣到禮拜四，連四天都是淨賣」 | 標題「外資四天累計賣超一千億、禮拜四才轉買」；描述「外資禮拜一到禮拜四累計賣超一千零五十億，只有禮拜四那天轉成小買」。**兩處一致，且未引用未驗的週五官方數字。** 內部逐條數字備查另補外資逐日四筆（09/14 −369.6、09/15 −627.0、09/16 −179.8、09/17 **+121.9**，四天中唯一買超日）並明寫「正確說法是四天累計賣超，不是連四天都是淨賣」 |
| 2 | `broadcast-script.md`（被動元件段） | 「我拿公司自己講的話來驗。禾伸堂說，被動元件占營收的比重……」 | 「這裡我要把來源等級交代一下。禾伸堂這一段，我沒有拿到公司自己掛上公開資訊觀測站的簡報或法說原檔，我用的是財經媒體 MoneyDJ 九月八號那篇報導的轉述……這是二手轉述，不是公司原話，我拿它當線索，不當成已經釘死的事實。」 |
| 3 | `broadcast-script.md`（第一段行事曆） | 「下禮拜這幾場，書面的東西已經確定不會變，我現在就全部看過了。下禮拜唯一可能出現的新東西……」 | 「截到今天下午四點零三分我把資料凍結為止，下禮拜這幾場公司事先登記的書面資料沒有變過，我也全部看完了。凍結之後如果公司又補掛新的檔案上去，我這句話就得重新驗一次。以我現在查得到的狀態，下禮拜比較可能出現的新東西……」 |
| 4 | `broadcast-script.md`（第三段持倉） | 「這兩件事我今天不做動作……那我寧可先不動，也不要臨時生一條理由出來。」 | 「這兩件事我今天不給結論，我把它們記成下一個查核點……那我寧可先把它掛在查核點上，也不要臨時生一條理由出來。」**全稿 grep `不做動作／沒有交易／沒有買／沒有賣／沒動／這禮拜沒／本週沒` 零命中，不宣告 9/17–9/18 任何交易狀態。** |
| 5 | `research-pack.md`（三處同步） | ①〈反證三〉Checkpoint 仍寫「AI 占營收能不能從第二季的 16% 再往上」；②〈反證三〉證據段寫「拿公司自己講的話當武器：禾伸堂表示……」；③附錄第 13 點寫「簡報檔只從 MOPS roster 的檔名判斷版本一致性，未開啟閱讀」，與同檔〈法說原檔深讀〉一節（149/149 已擷取、Tier 1／2 逐頁讀完）直接矛盾 | ①Checkpoint 改成簡報實有的 MLCC 19.1% 與運算／企業系統 27.3%，並加一格 `⚠ 已收回、不得再用` 警告框（附車用電子 15.9% 的誤記線索）；②證據段前置來源等級，明寫禾伸堂在 149 檔 MOPS 原檔裡沒有任何公司原件、全部出自 MoneyDJ 2026-09-08 轉述，口播與圖卡不得升格成「公司說」；③附錄第 13 點改成時點更正，保留「沒有逐字稿／會後摘要、不得宣稱該場不可能有新資訊」這個仍然成立的邊界。另把〈本輪回報〉第 1 點「`ep56/cowork/review.md` 本輪不存在」加註時點更正（該檔其後已建立） |

### 長度：本集第二段 25 分鐘例外（本人 2026-09-18 裁示）

估時方法依 `production-guideline.md` 的 `SCRIPT-LEN`：取最近三集逐字稿漢字數 ÷ ffprobe 實測秒數的中位數。

| 集 | 逐字稿漢字 | 音檔秒數（`recording-binding.json` ffprobe） | 漢字／秒 |
| --- | --- | --- | --- |
| EP50 | 6,633 | 1,363 | 4.87 |
| EP51 | 6,693 | 1,411 | 4.74 |
| EP54 | 6,797 | 1,512 | 4.50 |
| **中位數** | | | **4.743** |

本稿 8,220 漢字（style audit 實測），分段 第一段 1,578／第二段 6,136／第三段 500。

| 情境 | 第一段 | 第二段 | 第三段 | 整集 |
| --- | --- | --- | --- | --- |
| 照稿唸（8,220 ÷ 4.743） | 5.5 分 | **21.6 分** | 1.8 分 | **28.9 分** |
| 套 EP54 實錄對稿 1.133 倍膨脹（6,797÷5,997） | 6.3 分 | **24.4 分** | 2.0 分 | **32.7 分** |

- **第二段兩種估法都在本人裁示的 25 分鐘單集例外之內**（21.6／24.4）。本例外只適用 EP56，`production-guideline.md` 的全域第二段 20 分鐘硬上限與整集 31 分鐘硬上限**未改動**。
- **⚠ 照實回報：整集在膨脹情境下估 32.7 分，超出全域 31 分鐘硬上限約 1.7 分鐘。** 照稿唸的 28.9 分在上限內。本輪依指示保留深讀洞見（穩懋根因、全鏈毛利率階梯、國巨數字更正），未為壓秒數刪除，也未自行改全域規範。若要壓進 31 分鐘，建議的壓法仍是第二段毛利率階梯的中段例子（日月光拆分那一段可縮到兩句），由本人錄製時裁量。

### 最新 SHA（當版）

```
2a48233f787df1fb7f986dae834b990673850be4196fde184a3aa7674a6b284d  ep56/cowork/staged/research-pack.md          (79,725 bytes；改前 3766c311… / 77,849)
64b6972fdce2332a8b398c1b8627769164049d54128133b138cb035832e8aa52  ep56/cowork/staged/broadcast-script.md      (27,464 bytes；改前 991e06c3… / 26,954)
1b7e395844d8d70d8aa4d5f1ed6e223a2cc0f451acbdc13af6a74aa729c0220b  ep56/cowork/staged/title-and-description.md (6,070 bytes；改前 e6a55b57… / 5,802)
```

唯一 `cowork-self-review` 已就地重簽（`reviewed_at: 2026-09-18T11:52:11Z`）：三檔 SHA 換成上表當版值，`delivery` 的 answer／anchor 依第三段改寫更新，`promise` 的行事曆敘述加上 16:03 截點限定，並新增 `EP56-second-read-fact-boundaries-20260918` 一筆 `lessons.applied` 與四個新的 `next_check` 驗證點。**未新增第二個自審區塊**（實跑 `grep -c` 確認全檔仍只有 1 個 fenced block）。

### 所有 command 的 exit 與原始關鍵輸出

```
$ node tools/cowork-session-guard.mjs --episode ep56 --actor claude-code --acquire
COWORK_SESSION_GUARD_ACQUIRED ep56 token=b70de503-9c69-45ea-9424-46556878d254 lock=/Users/chenkuichen/app/test/docs/self-media/podcast/ep56/cowork/.session-lock
GUARD_EXIT=0

$ node tools/check-cowork-style.mjs ep56/cowork/staged/broadcast-script.md ep56/cowork/staged/title-and-description.md
{"ok": true, ...}
  broadcast-script.md  profile=script    ok=true  characters=9151 em_dash_groups=0 bold_spans=0 phrase_occurrences=0 han_characters=8220 voice_occurrences=12 voice_per_10000_han_chars=14.6 voice_density_severity=review findings=[]
  title-and-description.md profile=metadata ok=true characters=341 em_dash_groups=0 bold_spans=0 phrase_occurrences=0 han_characters=296 voice_occurrences=0 findings=[]
STYLE_EXIT=0

$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode prepare
COWORK_TRANSCRIPT_REVIEW_READY ep56 exit=0 summary_target=ep56/cowork/review.md
FRIDAY_EVENTS_PROMOTE_PASS ep56 state=idempotent files=ep56/event-review-verdicts.json,ep56/event-forward-register.json
COWORK_BRIEF_WRITTEN ep56 phase=writing inputs=434 path=ep56/cowork/brief.writing.json
COWORK_HANDOFF_PREPARE_PASS ep56 phase=writing steps=4
COWORK_HANDOFF_RECONCILED ep56 trigger=writing-prepare revalidation_required=true drift=2 state=DRIFT_REVALIDATION_REQUIRED
PREPARE_EXIT=0
  ⚠ 這個 drift=2 是重簽自審**之前**印的預期中間態（brief 已綁新 staged bytes、自審還是舊 SHA），不是錯誤；重簽後的實測見下方 reconcile。

$ node tools/check-cowork-brief.mjs --episode ep56 --phase research --check
COWORK_BRIEF_PASS ep56 phase=research inputs=431 path=ep56/cowork/brief.research.json
BRIEF_RESEARCH_EXIT=0

$ node tools/check-cowork-brief.mjs --episode ep56 --phase writing --check
COWORK_BRIEF_PASS ep56 phase=writing inputs=434 path=ep56/cowork/brief.writing.json
BRIEF_WRITING_EXIT=0

$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode check
COWORK_STYLE_AUDIT {"file":"ep56/cowork/staged/broadcast-script.md","ok":true,"findings":[]}
COWORK_STYLE_AUDIT {"file":"ep56/cowork/staged/title-and-description.md","ok":true,"findings":[]}
COWORK_STAGED_PASS ep56 phase=writing path=ep56/cowork/staged/broadcast-script.md
COWORK_HANDOFF_CHECK_PASS ep56 phase=writing steps=1
HANDOFF_CHECK_EXIT=0

$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode reconcile --dry-run
COWORK_HANDOFF_RECONCILE_DRY_RUN ep56 revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT prior_sha256=27fa74ee52c2ecf652cf565b9eb6aa814887292636dff2bacae19a31b758b7e5
RECONCILE_EXIT=0
```

### 尚未完成、仍然開放的風險

1. **整集估時 32.7 分（膨脹情境）超過全域 31 分鐘硬上限 1.7 分鐘。** 未自行改全域規範，也未刪深讀洞見；壓秒與否交本人裁量。
2. **09/18 官方三大法人金額仍未補齊。** 稿內與研究包只用四天官方 T86，不推算整週合計。若下週三之前官方數字補齊且推翻「四天累計淨賣」以外的更大方向，需回頭具名校正。
3. **禾伸堂 3026 與華新科 2492 在本輪 149 檔 MOPS 原檔裡沒有公司原件。** 稿內已降級為 MoneyDJ 二手轉述；若該轉述有誤，〈反證三〉的方向會跟著變。
4. **下週那幾場公司事先登記的簡報，效力只到 2026-09-18 16:03 凍結截點。** 公司若當場換檔或補掛新檔，本集那句要在下一集具名更新。
5. **被收回的「國巨 AI 占營收 16%」仍未查出上游來源**（疑似把車用電子 15.9% 誤記成 AI）。交 Codex 追加 error ledger；在找到來源之前不得再引用任何未附出處的占比數字。
6. **`research-claude.md` 仍缺件**，`run-podcast-delivery-job.mjs` 的 `DELIVERY_SUPPORT_MISSING` 落差未解，交 Code／本人決定調整工具必要輸入或補產該檔。
7. **節目描述裡「將近八成的股票在漲」用的是過 5,000 萬成交值門檻那 611 檔的 78.4%，全體 1,920 檔是 68.5%。** 口播稿兩個口徑都講清楚了，描述為求精簡只留一個；本輪未改（不在指示範圍），列為可選的精確化項目，由本人決定是否要在描述補上「成交量夠的股票」這個限定。
8. **未宣稱的事**：本輪未跑 `check-recording-ready.mjs`，**不宣稱可錄**；未寫 Notion、未產圖卡、無任何 Notion 或圖卡回執；未動 registry、canonical、凍結 raw、持倉歷史、`tools/` 與排程。`SELF_REVIEWED_DRAFT` 不等於互審完成、不等於 recording-ready、不等於已發布。

---

## 本機 Claude Code 主筆 · 第三輪（2026-09-18 19:58 CST／11:58Z）：日月光合併毛利率精度修正

**範圍**：只處理跨模型第二讀遺漏的一處事實精度，不改其他事實、判斷、全域規範，也不動本人裁示的 25 分鐘單集例外。research-pack.md 與 title-and-description.md 本輪未改（bytes 與 SHA 與上一輪完全相同）。

### 改了什麼（單行 diff）

| 檔 | 位置 | 改前 | 改後 |
| --- | --- | --- | --- |
| `ep56/cowork/staged/broadcast-script.md` | 第 141 行（第二段「毛利率階梯」的日月光那一段） | 可是合併毛利率只有**二成到二成一**。 | 可是合併毛利率只有**二成零五到二成一五**。 |

- 依據：`research-pack.md` 第 388／488 行與 MOPS 原檔 `371120260730M001.pdf`（sha256 `2cb26bc6…fa524`）p.14–15，公司自己給的 2026 年第三季展望是**投控合併毛利率 20.5–21.5%**。原稿的「二成到二成一」把 0.5 個百分點的精度四捨五入掉了；方向與量級都沒錯，錯的是精度，所以字串型 gate 與風格檢查都抓不到。
- **同句的分部數字原樣保留、逐字核對過**：封測那一段「毛利率二成八到二成九」＝ 28–29%，電子代工那一段「營業利益率只有百分之三點二到三點四」＝ 3.2–3.4%，與研究包一致。
- 同段結尾「你只看合併數字，會以為封裝這一層的毛利率只有二成出頭」在 20.5–21.5% 下仍然成立，未動。
- 這是事實精度修正，不是「只改口吻的修訂」，所以**不走** `voice-edit-verify.py`（該工具要求數字集合不變，本輪就是要改數字），走的是整稿自審重簽程序。
- 修前原稿保存：`ep56/cowork/review/broadcast-script.pre-numbercorrection-20260918T115808Z.md`（sha256 `64b6972f…`，27,464 bytes，與修改前的 staged 檔逐 byte 相同）。實跑 `diff -u` 確認全檔只有這一行變動（`DIFF_EXIT=1`＝有差異，差異就是上表那一行）。

### 最新 SHA（當版）

```
fcd35bc3fe369444973c21315f323957150000d18de2bf1053bcb363d60d47c5  ep56/cowork/staged/broadcast-script.md      (27,473 bytes；改前 64b6972f… / 27,464)
2a48233f787df1fb7f986dae834b990673850be4196fde184a3aa7674a6b284d  ep56/cowork/staged/research-pack.md          (79,725 bytes；本輪未改)
1b7e395844d8d70d8aa4d5f1ed6e223a2cc0f451acbdc13af6a74aa729c0220b  ep56/cowork/staged/title-and-description.md (6,070 bytes；本輪未改)
```

唯一 `cowork-self-review` 已就地重簽（`reviewed_at: 2026-09-18T11:58:35Z`，改前 `2026-09-18T11:52:11Z`）：`sources.script.sha256` 換成當版 `fcd35bc3…`，research／title 兩筆重算後仍是原值；新增 `EP56-ase-blended-margin-precision-20260918` 一筆 `lessons.applied`（第 7 筆），`next_check` 追加一個可反駁的驗證點（下一集交稿前逐筆把「X 成到 Y 成」型財測區間對回研究包來源台帳的原始小數區間，連兩集實跑才算有效）。**未新增第二個自審區塊**：實跑 `grep -c '^```cowork-self-review' ep56/cowork/review.md` → `1`。未沿用舊 SHA。

### 所有 command 的 exit 與原始關鍵輸出

```
$ node tools/cowork-session-guard.mjs --episode ep56 --actor claude-code --acquire
COWORK_SESSION_GUARD_ACQUIRED ep56 token=b35ed181-c0b8-440f-9036-811297786895 lock=/Users/chenkuichen/app/test/docs/self-media/podcast/ep56/cowork/.session-lock
GUARD_EXIT=0
  （取鎖前 `ep56/cowork/.session-lock` 不存在，上一輪已於 19:53 正常封存到 .session-lock-released/；本輪是自己取得的鎖，結束時自己釋放，未搶占任何人的鎖。取鎖後複查 registry：active=ep56、status=in_production、air_date=2026-09-18、slot_type=fri，與本輪 exact 集號一致。）

$ node tools/check-cowork-style.mjs ep56/cowork/staged/broadcast-script.md ep56/cowork/staged/title-and-description.md
  broadcast-script.md  profile=script    ok=true characters=9154 em_dash_groups=0 bold_spans=0 phrase_occurrences=0 han_characters=8223 voice_occurrences=12 voice_per_10000_han_chars=14.6 findings=[]
  title-and-description.md profile=metadata ok=true characters=341 han_characters=296 voice_occurrences=0 findings=[]
STYLE_EXIT=0

$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode prepare
COWORK_TRANSCRIPT_REVIEW_READY ep56 exit=0 summary_target=ep56/cowork/review.md
FRIDAY_EVENTS_PROMOTE_PASS ep56 state=idempotent files=ep56/event-review-verdicts.json,ep56/event-forward-register.json
COWORK_BRIEF_CURRENT ep56 phase=writing inputs=434 path=ep56/cowork/brief.writing.json
COWORK_HANDOFF_PREPARE_PASS ep56 phase=writing steps=4
COWORK_HANDOFF_RECONCILED ep56 trigger=writing-prepare revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT
PREPARE_EXIT=0
  （本輪是 `COWORK_BRIEF_CURRENT` 而不是上一輪的 `COWORK_BRIEF_WRITTEN`：writing brief 綁的是研究與來源，`research-pack.md` 本輪沒動，所以不需重綁；drift=0 是因為自審在 prepare 之前就已重簽成當版 SHA。）

$ node tools/check-cowork-brief.mjs --episode ep56 --phase research --check
COWORK_BRIEF_PASS ep56 phase=research inputs=431 path=ep56/cowork/brief.research.json
BRIEF_RESEARCH_EXIT=0

$ node tools/check-cowork-brief.mjs --episode ep56 --phase writing --check
COWORK_BRIEF_PASS ep56 phase=writing inputs=434 path=ep56/cowork/brief.writing.json
BRIEF_WRITING_EXIT=0

$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode check
COWORK_STYLE_AUDIT {"file":"ep56/cowork/staged/broadcast-script.md","ok":true,"findings":[]}
COWORK_STYLE_AUDIT {"file":"ep56/cowork/staged/title-and-description.md","ok":true,"findings":[]}
COWORK_STAGED_PASS ep56 phase=writing path=ep56/cowork/staged/broadcast-script.md
COWORK_HANDOFF_CHECK_PASS ep56 phase=writing steps=1
HANDOFF_CHECK_EXIT=0

$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode reconcile --dry-run
  self_review.validated=true ok=true errors=[]   writing_check.ran=true ok=true
  sources.script.sha256=fcd35bc3… bytes=27473
COWORK_HANDOFF_RECONCILE_DRY_RUN ep56 revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT prior_sha256=073c1f78…
RECONCILE_EXIT=0
```

### 尚未完成、仍然開放的風險

1. **上一輪列的七項開放風險全部原樣成立**，本輪只改一行數字，沒有解決其中任何一項：整集估時在膨脹情境仍 32.7 分（超全域 31 分鐘硬上限約 1.7 分）、09/18 官方三大法人金額仍未補齊、禾伸堂／華新科仍只有 MoneyDJ 二手轉述、下週簡報效力仍只到 16:03 凍結截點、被收回的「國巨 AI 占營收 16%」上游來源仍未查出、`research-claude.md` 仍缺件、節目描述的「將近八成」仍只留一個口徑。
2. **本輪只修了被指出的那一處精度，沒有做全稿的同類掃描。** 「把帶小數的公司財測區間壓成整數成數」這個錯誤形狀，稿內其他的「X 成到 Y 成」句子本輪未逐筆回對研究包來源台帳；已寫成自審的 `next_check`，但**現在還沒跑過**，不能宣稱全稿已無同類問題。
3. **本輪未取得任何新的互審。** Codex 跨模型反證與另一個 Claude session 的第二讀都未針對本版交付。本版仍是 `SELF_REVIEWED_DRAFT`。
4. **未宣稱的事**：未跑 `check-recording-ready.mjs`，**不宣稱可錄**；**未寫 Notion、未產圖卡、無任何 Notion 或圖卡回執**；未動 registry、canonical、凍結 raw、持倉歷史、`tools/` 與排程；未改全域 `production-guideline.md`，也未動本人 2026-09-18 裁示的 25 分鐘單集例外。`SELF_REVIEWED_DRAFT` 不等於互審完成、不等於 recording-ready、不等於已發布。

### 收尾：append 之後的複驗與釋鎖

本輪的 review.md append 本身可能動到自審區塊的解析（`cowork-self-review` 是 fenced block），所以 append 完**又跑了一次**驗證，兩支都仍綠：

```
$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode check      # append 後複跑
COWORK_STAGED_PASS ep56 phase=writing path=ep56/cowork/staged/broadcast-script.md
COWORK_HANDOFF_CHECK_PASS ep56 phase=writing steps=1
HANDOFF_CHECK_EXIT=0

$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode reconcile --dry-run   # append 後複跑
  self_review.validated=true ok=true
COWORK_HANDOFF_RECONCILE_DRY_RUN ep56 revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT
RECONCILE_EXIT=0
```

`grep -c '^```cowork-self-review' ep56/cowork/review.md` → `1`（append 後仍只有一個自審區塊）。

本輪最後一個動作是釋放**自己這輪取得的**那把鎖（token `b35ed181-c0b8-440f-9036-811297786895`），不動別人的鎖：

```
$ node tools/cowork-session-guard.mjs --episode ep56 --release --token b35ed181-c0b8-440f-9036-811297786895
```

釋鎖的收據不寫在這裡（釋鎖之後本檔就不該再被本輪寫入了），它是外部可觀察的封存目錄 `ep56/cowork/.session-lock-released/b35ed181-c0b8-440f-9036-811297786895/owner`：該目錄存在且 `ep56/cowork/.session-lock` 不存在，就是釋鎖成功。

## Code Notion 同步回執（2026-09-18 20:04 CST）

- 已先 live search「主題與內容」資料庫確認沒有 EP56 同集頁，再建立唯一頁面：`https://app.notion.com/p/EP-56-3df41c31527681618ab0ce40e1112593`；page id：`3df41c31-5276-8161-8ab0-ce40e1112593`。
- 頁面狀態為 `草稿`，拍攝日期 `2026-09-18`；正文只投影讀者版「節目描述＋完整口播稿」，未放研究包、內部數字備查或 review。
- 投影來源：`cowork/staged/title-and-description.md`（sha256 `1b7e395844d8d70d8aa4d5f1ed6e223a2cc0f451acbdc13af6a74aa729c0220b`）與 `cowork/staged/broadcast-script.md`（sha256 `fcd35bc3fe369444973c21315f323957150000d18de2bf1053bcb363d60d47c5`）。
- 20:03–20:04 CST live readback：Markdown 讀回 115 行；規範化空白後與投影內容一致，五個固定標題（節目描述／口播稿／第一段／第二段／第三段）皆存在，未含「逐條數字備查」內部區塊，節目描述免責保留。
- Notion 同步不等於 `recording-ready`；本集尚無音檔，短影音逐字稿仍待錄後處理。`check-recording-ready.mjs ep56` 仍有既有缺件，未宣稱可錄或已發布。

---

## 本機 Claude Code 主筆 · 第四輪（2026-09-18 20:06 CST／12:06Z）：交付前數字範圍全稿掃描

**為什麼有這一輪**：上一輪（第三輪）只修了日月光合併毛利率一處，並在自審裡自己寫下「本輪只修了被指出的那一處精度，沒有做全稿的同類掃描」。跨模型第二讀據此指出同類掃描未做。本輪就是把那條 `next_check` 實跑一次。

**Guard**：`node tools/cowork-session-guard.mjs --episode ep56 --actor claude-code --acquire` → `COWORK_SESSION_GUARD_ACQUIRED ep56 token=680db82a-9f38-4351-8063-d2b7e6cf4964`（非 BUSY；取鎖前 `ep56/cowork/.session-lock` 不存在，上一輪 token `b35ed181…` 已正常封存）。取鎖後複查 `episode-registry.json`：`active_episode=ep56`、`status=in_production`、`air_date=2026-09-18`、`slot_type=fri`，與本輪 exact 集號一致。本輪結束時釋放同一個 token，不動別人的鎖。

**修前原稿保存**：`ep56/cowork/review/broadcast-script.pre-rangesweep-20260918T120617Z.md`（sha256 `fcd35bc3…`，27,473 bytes，與修改前的 staged 檔逐 byte 相同）。未刪任何歷史備份。

### 掃描方法（可重跑，不是逐段人眼掃過去）

1. 用 regex 把稿內每一組「數字＋（到／至／–／~）＋數字」機械列出 → **11 組真區間**（另有 1 筆是日期 `2026-09` 的誤命中，排除）。
2. 另外機械列出每一個「X 成」型單值（**33 處**）與「百分之 X」型（**58 處**），因為同一個 class（把原始小數壓成整數）不只出現在區間裡。
3. 每一筆回對 `research-pack.md` 的來源台帳；能拿到原始檔的再打開原檔的 text layer 覆核，不只信研究包的轉述。

### 逐筆結果（一）：11 組「X 到 Y」區間，**全部正確，本輪零修正**

| # | 稿件行 | 稿件寫法 | 原始來源（實際打開覆核） | 判定 |
| --- | --- | --- | --- | --- |
| 1 | 21 | 聯邦基金利率「百分之三點七五至四」 | FOMC 2026-09-16 聲明原文 `raise the target range … to 3-3/4 to 4 percent` | ✅ 相符 |
| 2 | 59 | 尺：「一成到兩成算中」 | `ep54/forecast-contracts.json`：>10% 且 <20% 中 | ✅ 契約本身就是整數門檻 |
| 3 | 59 | 尺：「百分之五到一成算平手」 | 同上：5%–10%（含端點）平手 | ✅ 同上 |
| 4 | 137 | 封測「二成八到二成九」 | `371120260730M001.pdf` p.15 逐字：「封測事業第三季毛利率將介於百分之二十八到百分之二十九」 | ✅ 相符 |
| 5 | 141 | 投控合併營收季增「百分之二十一到二十二」 | 同檔 p.14 逐字：「季對季成長百分之二十一到百分之二十二」 | ✅ 相符 |
| 6 | 141 | 投控合併毛利率「二成零五到二成一五」 | 同檔 p.14 逐字：「將介於百分之二十點五到百分之二十一點五」 | ✅ 相符（第三輪已修，本輪覆核原檔確認） |
| 7 | 141 | 封測營收季增「一成一到一成三」 | 同檔 p.15 逐字：「季對季成長百分之十一到百分之十三」 | ✅ 相符 |
| 8 | 141 | 封測毛利率「二成八到二成九」 | 同上 | ✅ 相符 |
| 9 | 141 | 電子代工營益率「百分之三點二到三點四」 | 同檔 p.15 逐字：「將介於百分之三點二到百分之三點四」 | ✅ 相符 |
| 10 | 175 | 代理業務毛利率「百分之五到百分之十」 | MoneyDJ 2026-09-08 轉述（研究包引原文）：「代理業務毛利率只有 5% 到 10%」 | ✅ 相符 |
| 11 | 175 | 被動元件本業「百分之三十五到四十以上」 | 同一則轉述原文：「被動元件本業是 35% 到 40% 以上」 | ✅ 相符，連「以上」都是原文有的 |

**日月光那六組（#4–#9）本輪不是只讀研究包，是直接把 `data/raw/2cb26bc6…fa524.pdf` 的 p.14–15 text layer 抽出來逐字比對**，原始輸出見下方指令區。也就是說：第三輪那一處修正是對的，而且**它是唯一一處**——區間側沒有第二處同型缺陷。

### 逐筆結果（二）：同類擴掃到單值，抓到兩處「向下截斷」，**已修**

區間側乾淨，但同一個 class（原始來源有小數、稿件講成整數成數）在**單值**上還活著兩處，兩處都是**向下截斷**而不是四捨五入，方向都讓來源數字看起來比實際小：

| # | 稿件行 | 改前 | 改後 | 原始來源 |
| --- | --- | --- | --- | --- |
| 1 | 143（同一行兩處） | 永擎「上半年營收年增**四成四**」×2 | 「上半年營收年增**百分之四十四點五**」×2 | `771120260915M001.pdf`（`data/raw/e33b2c86…`）p.4 合併損益表，公司自印 2026 H1 YoY ＝ **44.5%**（10,875 → 15,712 百萬元） |
| 2 | 187 | 國巨「八月營收年增**五成一**」 | 「八月營收年增**百分之五十一點八**」 | TWSE 月營收開放資料 資料年月 **11508**，2327 國巨 `營業收入-去年同月增減(%)` ＝ **51.799610560411935**；研究包記 +51.80% |

- 「四成四」＝44%，截掉 0.5 個百分點；「五成一」＝51%，截掉 0.8 個百分點。兩者都不是四捨五入（44.5 應為 44.5 或 45、51.8 應為 52），是單向截短。
- 兩處都**不改判斷**：永擎那一段的論點是「營收年增很漂亮但 AI 占比反而下降」，數字變精準只會讓那個反差更成立；國巨那一句是「不會因為八月營收年增高就升級」，數字變精準不影響結論方向。
- 這兩處是**單值不是區間**，嚴格說在本輪指示的字面範圍（「X 到 Y」或「X–Y」）之外。之所以仍然修，是因為指示的修正判準是「原始來源有精確小數而稿件被不當整數化」，這兩處完全符合，而且本輪的目的正是把這個 class 掃乾淨。若認為超出授權，回退只需把兩處改回原字，備份檔在 `ep56/cowork/review/broadcast-script.pre-rangesweep-20260918T120617Z.md`。

### 逐筆結果（三）：查了但**沒有改**的（附為什麼沒改）

| 稿件行 | 稿件寫法 | 原始來源 | 為什麼不改 |
| --- | --- | --- | --- |
| 87 | 穩懋第三季「營收成長**一成出頭**」「毛利率在**三成出頭**」 | `310520260909M001.pdf` p.33 逐字：「成長 low-teens 百分比」「約為 low-thirties 的水準」 | **原始來源本身沒有小數**，公司給的就是英文模糊級距。依本輪指示「沒有證據就不改」，不動。⚠ 但誠實列為開放項：`low-teens` 一般指 13% 上下，「一成出頭」聽起來偏向 10–11%，可能偏保守；要改是改講法不是改精度，交本人裁量 |
| 137 | 欣興「二成四出頭」 | 欣興簡報 p.3–4：2026Q2 毛利率 **24.8%** | 「二成四出頭」在 24.8% 下為真（24.8 > 24），沒有講錯，只是「出頭」拉得比較長。屬語感不屬精度 |
| 137 | 永擎「不到一成九」 | 永擎 p.4：毛利率 **18.9%** | 18.9 < 19，敘述為真 |
| 137 | 奇鋐「三成二出頭」 | 奇鋐 p.3：**32.57%** | 為真 |
| 185 | 國巨產品別「二成三半／二成四／一成九／一成三半／一成一／八趴多」 | `232720260908M001.pdf` p.13：磁性 23.5%／鉭電容 23.8%／MLCC 19.1%／電阻 13.5%／傳感器 10.9%／其他 8.4% | 全部是正確的四捨五入（23.8→二成四、10.9→一成一），非截斷 |
| 171 | 禾伸堂門檻「三成七」、實際「三成三」、差「快四個百分點」 | 門檻出自原契約 37%（整數）；實際 33.2186%（TWSE 11508），差 3.78pp | 33.22→三成三 是正確捨入，差距敘述為真 |
| 211 | 英業達「上半年營收年增百分之三十七」 | `235620260819M008.pdf` p.3：公司自印「年成長 **37%**」 | **公司原檔就印整數 37%**，沒有小數可保留 |
| 131 | 緯穎「八月營收年增百分之五十」 | TWSE 11508：50.358% | 50.36→五十 為正確捨入 |
| 67 | 大立光「負的一成六」 | −16.23% | 正確捨入 |
| 9／33 | 「將近七成」「將近八成」 | 68.5%／78.4% | 都有「將近」限定詞，為真 |
| 其餘 58 處「百分之 X 點 Y」 | 2.16／4.34／2.28／5.38／1.78／8.30／14.29／28.24／32.57／27.44／28.42／15.98／8.82／45.72 … | 研究包來源台帳逐筆對應 | 本來就帶小數，逐筆相符 |

`title-and-description.md` 也一併掃過：內部備查區的 `3.75%–4.00%`、`5–10%`、`35–40%`、`5–10% 帶下緣` 四組區間與來源相符；標題的「漲了一成四」（穩懋 +14.29%）、描述的「跌八趴／漲一成四」（−8.30%／+14.29%）為正確捨入。**該檔本輪未改。**

### 有沒有改稿：有，只有 `broadcast-script.md` 的兩行

`research-pack.md` 與 `title-and-description.md` 本輪 **bytes 與 SHA 與上一輪完全相同**。實跑 `diff -u` 確認 broadcast-script 全檔只有第 143、187 兩行變動（`DIFF_EXIT=1` ＝有差異，差異就是上面兩筆）。

### ⚠ Notion 已同步的是**改稿前**那一版，需要重新同步

Code 於 2026-09-18 20:04 CST 建立並同步 Notion 頁 `3df41c31-5276-8161-8ab0-ce40e1112593`，投影來源的 script sha256 是 **`fcd35bc3…`**，也就是本輪改動前的版本。本輪把 script 改成 **`efdc78d5…`** 之後，**該頁的口播稿有兩處數字是舊的**（永擎「四成四」、國巨「五成一」）。交 Codex 用同一頁窄改重新同步至當版，不建第二頁；在重新同步並讀回之前，該頁狀態應視為「內容落後一版」。標題敘述檔本輪未改，`1b7e3958…` 仍然有效。

### 長度重估（漢字 8,223 → 8,238，+15 字）

估時方法不變，仍用最近三集（EP50／EP51／EP54）逐字稿漢字 ÷ ffprobe 實測秒數的中位數 **4.743 漢字／秒**。

| 情境 | 第一段 1,578 字 | 第二段 6,154 字 | 第三段 500 字 | 整集 8,238 字 |
| --- | --- | --- | --- | --- |
| 照稿唸 | 5.5 分 | **21.6 分** | 1.8 分 | **28.9 分** |
| 套 EP54 實錄 1.133 倍膨脹 | 6.3 分 | **24.5 分** | 2.0 分 | **32.8 分** |

- 第二段兩種估法都仍在本人 2026-09-18 裁示的 **25 分鐘單集例外**之內（21.6／24.5）。
- **⚠ 照實回報：整集在膨脹情境下估 32.8 分，超出全域 31 分鐘硬上限約 1.8 分鐘**（上一輪是 1.7 分，本輪多 15 個字）。未自行改全域規範，也未為壓秒刪內容。

### 最新 SHA（當版）

```
efdc78d5ce1d2a12a97503e3294b1e6414d015812d5a23b2fc4c9440226a81e7  ep56/cowork/staged/broadcast-script.md      (27,518 bytes；改前 fcd35bc3… / 27,473)
2a48233f787df1fb7f986dae834b990673850be4196fde184a3aa7674a6b284d  ep56/cowork/staged/research-pack.md          (79,725 bytes；本輪未改)
1b7e395844d8d70d8aa4d5f1ed6e223a2cc0f451acbdc13af6a74aa729c0220b  ep56/cowork/staged/title-and-description.md (6,070 bytes；本輪未改)
```

唯一 `cowork-self-review` 已就地重簽（`reviewed_at: 2026-09-18T12:06:17Z`，改前 `2026-09-18T11:58:35Z`）：`sources.script.sha256` 換成當版 `efdc78d5…`，research／title 兩筆重算後仍是原值；新增 `EP56-numeric-range-full-script-sweep-20260918` 一筆 `lessons.applied`（第 8 筆），`next_check` 追加兩個可反駁的驗證點。**未新增第二個自審區塊**（append 後實跑 `grep -c` 仍是 1，見收尾節）。未沿用舊 SHA。

### 所有 command 的 exit 與原始關鍵輸出

```
$ node tools/cowork-session-guard.mjs --episode ep56 --actor claude-code --acquire
COWORK_SESSION_GUARD_ACQUIRED ep56 token=680db82a-9f38-4351-8063-d2b7e6cf4964 lock=/Users/chenkuichen/app/test/docs/self-media/podcast/ep56/cowork/.session-lock
GUARD_EXIT=0

$ python3 -c "import fitz; d=fitz.open('data/raw/2cb26bc6...fa524.pdf'); print(d[13].get_text(), d[14].get_text())"
2026年第三季業績展望 (1/2)
  投控合併第三季營收將季對季成長百分之二十一到百分之二十二；
  投控合併第三季毛利率將介於百分之二十點五到百分之二十一點五；
  投控合併第三季營業利益率將介於百分之十一點五到百分之十二點五。
2026年第三季業績展望 (2/2)
  封測事業第三季營收將季對季成長百分之十一到百分之十三；
  封測事業第三季毛利率將介於百分之二十八到百分之二十九。
  電子代工服務第三季營收將季對季成長約百分之四十；
  電子代工服務第三季營業利益率將介於百分之三點二到百分之三點四。

$ python3 -c "import fitz; ... data/raw/e33b2c86...a8a9b.pdf p.4 ..."
營業收入  6,243 100.0%  6,820 100.0%  9.2%   10,875 100.0%  15,712 100.0%  44.5%
  （2025 H1 → 2026 H1 的 YoY 欄，公司自印 44.5%）

$ python3 -c "... TWSE 月營收開放資料 資料年月 11508 ..."
11508 2327 國巨   當月營收 16332196  YoY 51.799610560411935  MoM 1.2460830535233982
11508 3026 禾伸堂 當月營收  1439761  YoY 33.21856745910945
11508 6669 緯穎   當月營收 144311808 YoY 50.35813251850269

$ diff -u ep56/cowork/review/broadcast-script.pre-rangesweep-20260918T120617Z.md ep56/cowork/staged/broadcast-script.md
-還有一家更直接。…它上半年營收年增四成四，…一家 AI 伺服器公司，營收年增四成四，AI 佔比卻在下降。
+還有一家更直接。…它上半年營收年增百分之四十四點五，…一家 AI 伺服器公司，營收年增百分之四十四點五，AI 佔比卻在下降。
-…我就把被動元件留在觀察，不會因為八月營收年增五成一就升級。…
+…我就把被動元件留在觀察，不會因為八月營收年增百分之五十一點八就升級。…
DIFF_EXIT=1   （全檔只有這兩行）

$ node tools/check-cowork-style.mjs ep56/cowork/staged/broadcast-script.md ep56/cowork/staged/title-and-description.md
  "ok": true
  broadcast-script.md      profile=script   ok=true characters=9169 em_dash_groups=0 bold_spans=0 phrase_occurrences=0 han_characters=8238 voice_occurrences=12 voice_per_10000_han_chars=14.6 findings=[]
  title-and-description.md profile=metadata ok=true characters=341 han_characters=296 voice_occurrences=0 findings=[]
STYLE_EXIT=0

$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode prepare
COWORK_TRANSCRIPT_REVIEW_READY ep56 exit=0 summary_target=ep56/cowork/review.md
FRIDAY_EVENTS_PROMOTE_PASS ep56 state=idempotent files=ep56/event-review-verdicts.json,ep56/event-forward-register.json
COWORK_BRIEF_CURRENT ep56 phase=writing inputs=434 path=ep56/cowork/brief.writing.json
COWORK_HANDOFF_PREPARE_PASS ep56 phase=writing steps=4
COWORK_HANDOFF_RECONCILED ep56 trigger=writing-prepare revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT
PREPARE_EXIT=0
  （印 `COWORK_BRIEF_CURRENT` 而非 `COWORK_BRIEF_WRITTEN`：writing brief 綁的是研究與來源，research-pack 本輪沒動，不需重綁；drift=0 是因為自審在 prepare 之前就已重簽成當版 SHA。）

$ node tools/check-cowork-brief.mjs --episode ep56 --phase research --check
COWORK_BRIEF_PASS ep56 phase=research inputs=431 path=ep56/cowork/brief.research.json
BRIEF_RESEARCH_EXIT=0

$ node tools/check-cowork-brief.mjs --episode ep56 --phase writing --check
COWORK_BRIEF_PASS ep56 phase=writing inputs=434 path=ep56/cowork/brief.writing.json
BRIEF_WRITING_EXIT=0

$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode check
COWORK_STYLE_AUDIT {"file":"ep56/cowork/staged/broadcast-script.md","ok":true,"han_characters":8238,"findings":[]}
COWORK_STYLE_AUDIT {"file":"ep56/cowork/staged/title-and-description.md","ok":true,"findings":[]}
COWORK_STAGED_PASS ep56 phase=writing path=ep56/cowork/staged/broadcast-script.md
COWORK_HANDOFF_CHECK_PASS ep56 phase=writing steps=1
HANDOFF_CHECK_EXIT=0

$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode reconcile --dry-run
  sources.script.sha256=efdc78d5… bytes=27518
  self_review.validated=true    writing_check.ran=true ok=true
COWORK_HANDOFF_RECONCILE_DRY_RUN ep56 revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT prior_sha256=a1446c7c…
RECONCILE_EXIT=0
```

### 尚未完成、仍然開放的風險

1. **前三輪列的開放風險全部原樣成立，本輪一項都沒有解決**：整集估時在膨脹情境 32.8 分仍超全域 31 分鐘硬上限（約 1.8 分）、09/18 官方三大法人金額仍未補齊、禾伸堂 3026 與華新科 2492 仍只有 MoneyDJ 二手轉述無公司原件、下週簡報效力仍只到 2026-09-18 16:03 凍結截點、被收回的「國巨 AI 占營收 16%」上游來源仍未查出、`research-claude.md` 仍缺件（`DELIVERY_SUPPORT_MISSING` 未解）、節目描述的「將近八成」仍只留過門檻 611 檔那個口徑。
2. **Notion 頁面內容落後一版**（見上節）：已同步的是 `fcd35bc3…`，當版是 `efdc78d5…`，兩處數字不同。交 Codex 於同一頁窄改重新同步並讀回。
3. **穩懋「一成出頭／三成出頭」是本輪唯一查出來、但依指示不能動的項**。公司原檔給的是 `low-teens`／`low-thirties`，沒有小數可比。`low-teens` 通常指 13% 上下，稿內「一成出頭」偏保守，可能少講了公司展望的力度。**要不要改是講法決策不是精度修正，交本人裁量**；本輪不自行改動。
4. **本輪修的兩處是單值、不是區間，嚴格說超出本輪指示的字面掃描範圍**。判準（原始來源有小數＋稿件向下截斷）完全符合，但這是我的裁量；不同意就依備份檔回退那兩行。
5. **這個 class 仍然靠人工掃描守著，沒有工具**。本輪是第一次實跑；依自審 `next_check`，EP57 交稿前要再跑一次才算「連兩集」有效。若 EP57 又抓到同型缺陷，就該做成可重跑的機械對帳，而不是再排一輪人工複查。
6. **本輪未取得任何新的互審**。Codex 跨模型反證與另一個 Claude session 的第二讀都未針對本版交付。本版仍是 `SELF_REVIEWED_DRAFT`。
7. **未宣稱的事**：未跑 `check-recording-ready.mjs`，**不宣稱可錄**；未產圖卡、無圖卡回執；未動 registry、canonical、凍結 raw、持倉歷史、`tools/` 與排程；未改全域 `production-guideline.md`，也未動本人 2026-09-18 裁示的 25 分鐘單集例外。`SELF_REVIEWED_DRAFT` 不等於互審完成、不等於 recording-ready、不等於已發布。

### 收尾：append 之後的複驗與釋鎖

本輪 review.md 的 append 會動到自審 fenced block 的解析位置，所以主段落寫入後**又跑了一次**驗證，兩支都仍綠：

```
$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode check      # append 後複跑
COWORK_STAGED_PASS ep56 phase=writing path=ep56/cowork/staged/broadcast-script.md
COWORK_HANDOFF_CHECK_PASS ep56 phase=writing steps=1
HANDOFF_CHECK_EXIT=0

$ node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode reconcile --dry-run   # append 後複跑
  self_review.validated=true
COWORK_HANDOFF_RECONCILE_DRY_RUN ep56 revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT
RECONCILE_EXIT=0
```

`grep -c '^```cowork-self-review' ep56/cowork/review.md` → `1`（append 後仍只有一個自審區塊）。本節寫入後會再跑一次同樣兩支確認本節的 append 沒有把解析弄壞；那一次的收據就是 gate 自己的 exit code，屬於外部可觀察的事實，不再回寫本檔。

本輪最後一個動作是釋放**自己這輪取得的**那把鎖（token `680db82a-9f38-4351-8063-d2b7e6cf4964`），不動別人的鎖：

```
$ node tools/cowork-session-guard.mjs --episode ep56 --release --token 680db82a-9f38-4351-8063-d2b7e6cf4964
```

釋鎖的收據不寫在這裡（釋鎖之後本檔就不該再被本輪寫入了），它是外部可觀察的封存目錄 `ep56/cowork/.session-lock-released/680db82a-9f38-4351-8063-d2b7e6cf4964/owner`：該目錄存在且 `ep56/cowork/.session-lock` 不存在，就是釋鎖成功。

## Code Notion 版本追同步回執（2026-09-18 20:15 CST）

- Claude quantitative scan 將當版 `broadcast-script.md` 更新為 `efdc78d5ce1d2a12a97503e3294b1e6414d015812d5a23b2fc4c9440226a81e7`（27,518 bytes）；兩處單值由向下截斷改為來源精度：永擎 44.5%、國巨 51.7996%。`research-pack.md` 與 `title-and-description.md` 未變，SHA 分別為 `2a48233f787df1fb7f986dae834b990673850be4196fde184a3aa7674a6b284d`、`1b7e395844d8d70d8aa4d5f1ed6e223a2cc0f451acbdc13af6a74aa729c0220b`。
- 先讀取既有 EP56 Notion 頁 `3df41c31-5276-8161-8ab0-ce40e1112593`，同一頁 replace content；未建立第二頁。來源為最新 title/description（排除內部數字備查）＋最新 broadcast script。
- live readback 已確認包含 `百分之四十四點五`、`百分之五十一點八`；`## 節目描述`、`## 口播稿`、三段標題皆存在；內部「逐條數字備查」未同步；描述免責保留。
- 本回執只證明 Notion 頁面已追到當版 SHA；不改變 `check-recording-ready.mjs` 的 BLOCKED 狀態，也不代表圖卡四張週五 carousel 或錄音互審已完成。

## Code Notion 第二次追同步回執（2026-09-18 20:24 CST）

- 第二讀提出的四項公開交付修正已由主筆在 guard 內完成：描述全市場比例改為「將近七成／成交熱絡六百多檔近八成」；描述改與稿件一致為「不只是毛利率，還有組合跟定價」；穩懋發卡句移除錯誤的「中午」；倍數改成「改善幅度是雙鴻的三點六倍／二點五倍」。
- 當版三檔 SHA／bytes：`broadcast-script.md` `fd81b89df26c72cfaee08d3fe42ba948de03e19076a54b8af936c0542d5359d3`／27,512；`research-pack.md` `2a48233f787df1fb7f986dae834b990673850be4196fde184a3aa7674a6b284d`／79,725（未改）；`title-and-description.md` `1355009abc984dd3aaa12a06f9f6d6e20573fab2419bf973fc81fe9c15da5745`／6,199。
- 先 live retrieve 同一 Notion 頁 `3df41c31-5276-8161-8ab0-ce40e1112593`，再 replace content，沒有建立第二頁；readback 確認四項新文字、三段標題、免責在節目描述，且內部「逐條數字備查」未同步。
- 當版 gate：style、research/writing brief、handoff prepare/check/reconcile 全部 exit 0；guard 已釋放；唯一 `cowork-self-review` 已重簽，未沿用舊 SHA。
- 第二讀仍開放兩項內部研究包缺口（「發卡前約十九個小時」時區文字、Checkpoint「唯一要的數字」），本輪依指示未改 research-pack；另 `check-recording-ready` 仍 BLOCKED，週五 carousel 四張仍缺，均不冒充完成。


## 最終第二讀修正輪（2026-09-18 20:20 CST）：四項公開交付修正 + 重簽

輸入：`.tmp/ep56-final-second-read-result-20260918.md`（另一個 Claude session 的唯讀第二讀，判定 `PASS_WITH_FIXES`，三個必問數字全部對得上研究包原檔）。本輪由本機 Claude Code 主筆在同集 writer guard 內修訂，token `021bf014-97cb-4ce3-bdfe-cd959332f3a5`。

### 修前備份（實跑 SHA 與備份檔一致）

| 備份檔 | sha256 | bytes |
| --- | --- | --- |
| `ep56/cowork/review/broadcast-script.pre-secondreadfix-20260918T121939Z.md` | `efdc78d5ce1d2a12a97503e3294b1e6414d015812d5a23b2fc4c9440226a81e7` | 27,518 |
| `ep56/cowork/review/title-and-description.pre-secondreadfix-20260918T121939Z.md` | `1b7e395844d8d70d8aa4d5f1ed6e223a2cc0f451acbdc13af6a74aa729c0220b` | 6,070 |

### 四項修正（逐條）

1. **M1 廣度口徑**（`title-and-description.md` 描述首句）：「這禮拜將近八成的股票在漲」→「這禮拜將近七成的股票在漲，成交熱絡的那六百多檔更有近八成」。全市場口徑是 1,920 檔中 1,316 檔上漲＝68.5%；78.4% 只屬於過 5,000 萬成交值門檻的 611 檔子集。稿件第一段本來就分得乾淨，是描述把子集數字擴大成全市場。
2. **M2 與稿件的正面矛盾**（`title-and-description.md` 末 bullet）：「下禮拜二我只聽一個數字」→「下禮拜二我要聽的不只是毛利率，還有出貨量之外的組合跟定價」。稿件現行寫的是「我要聽的不只是毛利率這一個數字，如果公司有講出貨量之外的組合或定價方向，我也要記下來，跟毛利率一起對」。未加入稿件沒有的新事實。
3. **M3 時區誤讀**（`broadcast-script.md` 穩懋段）：「我這五張卡是九月十一號中午發出去的」→「我這五張卡是九月十一號發出去的」。`ep54/forecast-contracts.json` 的 `issued_at` 為 `2026-09-11T13:09:51.337Z`，`Z` 是 UTC，台北時間是 09-11 21:09（週五晚間）。論證方向不受影響（快照 09-10 18:31+08:00 早於發卡、發卡早於觀察窗第一天 09-14），但唸錯時刻會讓這段以時序為支柱的論證掉價。
4. **M4 倍數讀法**（`title-and-description.md` 第三條 bullet）：「毛利率改善多三點六倍、營益率改善多二點五倍」→「毛利率改善幅度是雙鴻的三點六倍、營益率改善幅度是雙鴻的二點五倍」。中文「多 N 倍」一般讀成 N+1 倍；稿件寫的「是雙鴻的三點六倍」才是實算值（8.16pp÷2.29pp=3.56、10.23pp÷4.04pp=2.53）。

### 實跑命令與 exit

- `node tools/cowork-session-guard.mjs --episode ep56 --actor claude-code --acquire` → `COWORK_SESSION_GUARD_ACQUIRED ep56 token=021bf014-97cb-4ce3-bdfe-cd959332f3a5`，exit 0。
- `python3 tools/voice-edit-verify.py <備份> ep56/cowork/staged/broadcast-script.md` → 四項全 PASS，exit 0（中文字數 8,238 → 8,236）。
- `python3 tools/voice-edit-verify.py <備份> ep56/cowork/staged/title-and-description.md` → **FAIL**，exit 1，訊息：`修訂稿多了: {'六百': 1, '七成': 1}`。**這是預期內、不回退**：M1 是事實口徑修正，不是口吻修訂，所以本版不得走「只改口吻」交付路徑；本輪走的是整稿自審重簽。此處照實記錄，不為綠燈退回必要修正。
- `node tools/check-cowork-style.mjs ep56/cowork/staged/broadcast-script.md ep56/cowork/staged/title-and-description.md` → `ok=true`，兩份皆零 finding，exit 0。
- `node tools/check-cowork-brief.mjs --episode ep56 --phase research --check` → `COWORK_BRIEF_PASS ep56 phase=research inputs=431`，exit 0。
- `node tools/check-cowork-brief.mjs --episode ep56 --phase writing --check` → `COWORK_BRIEF_PASS ep56 phase=writing inputs=434`，exit 0。
- `node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode prepare` → `COWORK_HANDOFF_PREPARE_PASS ep56 phase=writing steps=4`，exit 0；同時印 `COWORK_HANDOFF_RECONCILED ... drift=2 state=DRIFT_REVALIDATION_REQUIRED`（自審尚未重簽時的預期中間態）。

### 當版三檔 SHA／bytes（重簽依據）

| 檔案 | sha256 | bytes | 本輪是否改動 |
| --- | --- | --- | --- |
| `ep56/cowork/staged/broadcast-script.md` | `fd81b89df26c72cfaee08d3fe42ba948de03e19076a54b8af936c0542d5359d3` | 27,512 | 是（M3 一處） |
| `ep56/cowork/staged/title-and-description.md` | `1355009abc984dd3aaa12a06f9f6d6e20573fab2419bf973fc81fe9c15da5745` | 6,199 | 是（M1／M2／M4 三處） |
| `ep56/cowork/staged/research-pack.md` | `2a48233f787df1fb7f986dae834b990673850be4196fde184a3aa7674a6b284d` | 79,725 | **否**（與第二讀當版同值） |

唯一 `cowork-self-review` 已就地重簽（`reviewed_at: 2026-09-18T12:20:51Z`，改前 `2026-09-18T12:06:17Z`），三檔 SHA 全部換成上表當版值，新增 `EP56-final-second-read-public-surface-fixes-20260918` 一筆 `lessons.applied`，`next_check` 追加三個可反駁的驗證點（跨檔逐句對帳、時區三欄規則、研究包兩處殘留）。未新增第二個自審區塊，未沿用舊 SHA 或舊 PASS。

### 研究包未改（依 brief 不擴大範圍）

`research-pack.md` 本輪一個字都沒改，SHA 與 bytes 與第二讀當版相同。第二讀另外指出的兩處研究包內部不一致**留作 open risk，不在本輪處理**：

1. `research-pack.md` 的 Checkpoint 仍寫「唯一要的數字是第三季毛利率方向」，與稿件與修正後的描述都不一致。
2. 「發卡前約十九個小時」是與 M3 同源的 UTC 誤讀；實際區間為 2026-09-10 18:31(+08:00) 到 2026-09-11 21:09(+08:00)，共 **26 小時 38 分**。

兩處都不對外，但下游出卡或短影音若從研究包取材會再踩一次。要改就必須說明原因、重算 research-pack SHA、重跑所有 brief 與 card source gate——那超出本輪授權範圍，交下一輪處理。

**`blocking_findings` 仍為空陣列的意思，只是「本版公開交付檔內部沒有未解的內容缺陷」，不等於研究包乾淨。** 上面兩處是已知、已定位、已寫進 `next_check` 的待處理項。

### 其他未解風險（沿用第二讀第 4 節，本輪未處理）

1. **整集估時會踩破全域 31 分鐘硬上限，且基準集選法與 canonical 不符。** 詳見重簽後的自審 `answers.delivery` 補記：兩組基準（EP50/51/54 中位 4.745 對 canonical 指定的 EP52/53/54 中位 4.496）都讓全稿超出 31 分鐘 1.8–3.6 分；套 EP54 的 1.133 倍膨脹後，canonical 基準的第二段 25.8 分會踩破本人 2026-09-18 裁示的 25 分例外 0.8 分。本輪不自行刪稿、不自行改全域規範。
2. **9/18 官方三大法人金額仍未補齊。** 稿件與描述都只用四天官方 T86 並明講週五未定案，處置正確；下週三前官方補齊且方向翻轉就要回頭校正，這條仍活著。
3. **結尾句與 `voice-profile-奎叔.md` §10 範本有字面差異**（範本「星期X見」對稿件「下禮拜三見」）。日期本身正確（registry：EP56=fri、EP57=wed），「禮拜」是本人慣用詞，判不阻擋。
4. **兩處向下截斷**：稿件「外資賣掉一千零五十億」對官方 1,054.6 億；標題「指數漲一千點」對實際 +995.90 點（稿內文寫「漲了快一千點」，標題把「快」拿掉，方向是放大）。同屬上一輪已留規則的殘留，本輪未動標題主句。
5. **「九月九號那份簡報」在同一集指向兩種來源等級**：穩懋是檔名即 9/9 掛檔，宏捷科的 MOPS 檔名是 9/7 掛檔、9/9 是簡報封面自印日期；聽眾照「九月九號」去 MOPS 找宏捷科會找不到。
6. **「八月營收年增百分之五十一點八」的主詞在聽感上可能掛錯**（該句主詞是國巨，前文剛講完禾伸堂）。
7. **第一段一處句內張力**：「他們到禮拜四為止都還在賣，只有禮拜四那天轉成小買」前後半互相拉扯。
8. **散熱段沒有既有研究記憶背書**（`shared-research.json` 的 101 筆裡沒有奇鋐 3017 或雙鴻 3324），稿件未對外宣稱有既有研究支撐，不阻擋。

### 本輪不宣稱的事

未跑 `check-recording-ready.mjs`，**不宣稱 recording-ready**；未寫 Notion、未產圖卡，**不宣稱 Notion 已同步或圖卡完成**（Notion 由 Codex 在確認當版後重新同步）；未改 registry、canonical、凍結 raw、持倉揭露、全域 `production-guideline.md`、圖卡原料與 `tools/`；未建立任何 `draft.md`。本輪重簽只代表當版自審通過，不等於互審完成、不等於可錄、不等於已發布。

---

## 2026-09-18 post-fix 第二讀修正輪（唯讀第二讀判定 PASS_WITH_FIXES）

本輪範圍只有兩處措辭，未重寫、未重抓資料、未動 registry／raw／witness／Notion／圖卡，也未宣稱 recording-ready。

### 實際改了哪些字（合計三行）

| 檔案 | 行 | 改前 | 改後 |
| --- | --- | --- | --- |
| `ep56/cowork/staged/broadcast-script.md` | 161 | 所以下禮拜二**奇鋐在香港那兩場** | 所以下禮拜二**起**奇鋐在香港那兩場 |
| `ep56/cowork/staged/broadcast-script.md` | 175 | 被動元件本業是百分之三十五到四十**以上** | 被動元件本業是百分之三十五到四十 |
| `ep56/cowork/staged/research-pack.md` | 289 | 被動元件本業是 35% 到 40% **以上** | 被動元件本業是 35% 到 40% |

第一處的依據是 `ep56/event-forward-register.json` 的登記原文：「MOPS 法人說明會一覽表：奇鋐 115/09/22 至 115/09/24 08:00 香港，受邀參加 BofA Securities 2026 Asia Pacific Conference 與 CLSA 33rd Investors Forum 2026」，同一筆的 `stance` 欄本來就寫「奇鋐九月二十二日起在香港連講兩場」。兩場橫跨 09/22–09/24，不是都在週二，補一個「起」字即可，未新增稿件沒有的日期事實。

第二處的依據是同一份研究包內部：來源台帳第 37 行記「代理毛利率 5–10%、被動元件 35–40%」，摘要第 387 行記「被動元件本業 35–40%」，都是封閉區間；只有稿件第 175 行與研究包第 289 行的敘述句多了「以上」，形成自相矛盾的開口區間。本輪只收窄上限措辭，來源等級不動——該段仍明標為 MoneyDJ 2026-09-08 報導的二手轉述，未升格成公司原話。上一輪 `lessons.applied` 裡 `EP56-numeric-range-full-script-sweep-20260918` 那筆把來源轉述抄成「35% 到 40% 以上」，屬歷史紀錄，原樣保留不回填。

### 備份（修前，兩份實際會改的檔）

| 備份檔 | sha256 | bytes |
| --- | --- | --- |
| `ep56/cowork/review/broadcast-script.pre-postfixsecondread-20260918T123410Z.md` | `fd81b89df26c72cfaee08d3fe42ba948de03e19076a54b8af936c0542d5359d3` | 27,512 |
| `ep56/cowork/review/research-pack.pre-postfixsecondread-20260918T123410Z.md` | `2a48233f787df1fb7f986dae834b990673850be4196fde184a3aa7674a6b284d` | 79,725 |

兩份備份的 sha256 與修前 staged 完全相同（實跑 `shasum -a 256` 對照）。`title-and-description.md` 本輪不改，故不備份。

### 當版三檔 SHA／bytes

| 檔案 | 修前 sha256 / bytes | 當版 sha256 / bytes |
| --- | --- | --- |
| `staged/broadcast-script.md` | `fd81b89d…` / 27,512 | `e5b9784276d712788e5e227bc73b7e9dcf69649ed2e314a37fe5a1eb18dd9ee8` / 27,509 |
| `staged/research-pack.md` | `2a48233f…` / 79,725 | `cafd5c5e5bc009b7047dc255371fe1b7c4be4b3d365ddb6aa689bb10066715d4` / 79,718 |
| `staged/title-and-description.md` | `1355009a…` / 6,199 | `1355009abc984dd3aaa12a06f9f6d6e20573fab2419bf973fc81fe9c15da5745` / 6,199（未改，實跑確認 bytes 與 SHA 皆與修前相同）|

bytes 差額即刪去的字：broadcast −3（「起」+1、「以上」−4），research −7（「 以上」−7，含前導空白）。`diff` 實跑確認兩檔合計只有第 161、175、289 三行變動。

### self-review 更新

唯一 `cowork-self-review` 已就地重簽（`reviewed_at: 2026-09-18T12:35:19Z`，改前 `2026-09-18T12:20:51Z`）：`sources.script.sha256` 由 `fd81b89d…` 換成 `e5b97842…`、`sources.research.sha256` 由 `2a48233f…` 換成 `cafd5c5e…`、`sources.title.sha256` 重算後仍是 `1355009a…`。新增 `EP56-post-fix-second-read-repair-20260918` 一筆 `lessons.applied`（第 10 筆），`next_check` 追加兩個可反駁的驗證點（未來場次時間措辭逐句對回 event-forward-register 的 date 與 sources[].title；「X 到 Y」型區間檢查有無被接上「以上／以下／左右／起跳」尾綴）。未沿用修正前的 PASS。**未新增第二個自審區塊**：實跑 `grep -c ^ + fence + cowork-self-review ep56/cowork/review.md` → `1`。

### 原始命令與 exit code

```
# guard acquire
node tools/cowork-session-guard.mjs --episode ep56 --acquire --actor claude-code
COWORK_SESSION_GUARD_ACQUIRED ep56 token=0d71b360-52eb-45f8-be08-340aba5e509e lock=/Users/chenkuichen/app/test/docs/self-media/podcast/ep56/cowork/.session-lock
EXIT=0

# style check
node tools/check-cowork-style.mjs ep56/cowork/staged/broadcast-script.md ep56/cowork/staged/title-and-description.md
  broadcast-script.md  ok=true  findings=[]  han_characters=8235
  title-and-description.md  ok=true  findings=[]  han_characters=337
EXIT=0

# research brief check
node tools/check-cowork-brief.mjs --episode ep56 --phase research --check
COWORK_BRIEF_PASS ep56 phase=research inputs=431 path=ep56/cowork/brief.research.json
EXIT=0

# writing brief check（第一次，prepare 之前 — 照實記錄這次的失敗）
node tools/check-cowork-brief.mjs --episode ep56 --phase writing --check
COWORK_BRIEF_BLOCKED bytes 漂移 role=staged_research_pack expected=79718 actual=79725
COWORK_BRIEF_BLOCKED SHA 漂移 role=staged_research_pack expected=cafd5c5e5bc009b7047dc255371fe1b7c4be4b3d365ddb6aa689bb10066715d4 actual=2a48233f787df1fb7f986dae834b990673850be4196fde184a3aa7674a6b284d
EXIT=1
# 原因：brief.writing.json 仍釘著改稿前的 research-pack，屬預期內的 stale pin，由下面的 prepare 重建。

# writing handoff prepare（重建 brief.writing.json）
node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode prepare
COWORK_TRANSCRIPT_REVIEW_READY ep56 exit=0 summary_target=ep56/cowork/review.md
FRIDAY_EVENTS_PROMOTE_PASS ep56 state=idempotent files=ep56/event-review-verdicts.json,ep56/event-forward-register.json
COWORK_BRIEF_WRITTEN ep56 phase=writing inputs=434 path=ep56/cowork/brief.writing.json
COWORK_HANDOFF_PREPARE_PASS ep56 phase=writing steps=4
COWORK_HANDOFF_RECONCILED ep56 trigger=writing-prepare revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT
EXIT=0

# writing brief check（prepare 之後）
node tools/check-cowork-brief.mjs --episode ep56 --phase writing --check
COWORK_BRIEF_PASS ep56 phase=writing inputs=434 path=ep56/cowork/brief.writing.json
EXIT=0

# research brief check（prepare 之後複跑）
node tools/check-cowork-brief.mjs --episode ep56 --phase research --check
COWORK_BRIEF_PASS ep56 phase=research inputs=431 path=ep56/cowork/brief.research.json
EXIT=0

# writing handoff check
node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode check
COWORK_STYLE_AUDIT ... broadcast-script.md ok=true findings=[]
COWORK_STYLE_AUDIT ... title-and-description.md ok=true findings=[]
COWORK_STAGED_PASS ep56 phase=writing path=ep56/cowork/staged/broadcast-script.md
COWORK_HANDOFF_CHECK_PASS ep56 phase=writing steps=1
EXIT=0

# writing handoff reconcile --dry-run
node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode reconcile --dry-run
COWORK_HANDOFF_RECONCILE_DRY_RUN ep56 revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT prior_sha256=f7540e2629a2a0075e011305ea9bf5930fe3d4be9bc16958a97f2fdf2d34fb1a
# notion.remote_verified=false（未連線 Notion，本輪不宣稱遠端已同步）
EXIT=0
```

`COWORK_STAGED_PASS` 是在當版三檔 SHA 之下通過的，代表重簽後的 `cowork-self-review` 與 staged 全文對得上。本節 append 之後會再跑一次 staged／brief 兩支確認 append 沒有把 fenced block 的解析弄壞；那一次的收據是 gate 自己的 exit code，屬外部可觀察的事實，不再回寫本檔。

### 未宣稱的事

- 未宣稱 recording-ready：技術判定由 `check-recording-ready.mjs` 等既有 gate 另行認定，本輪未跑。
- 未宣稱 Notion 已同步：`reconcile --dry-run` 自己回的就是 `remote_verified: false`。
- 未宣稱圖卡完成：本輪未碰 `每週台股大小事/`、`上週大小事開獎/` 任一檔。
- 未動 registry、raw 原料、witness、event-forward-register.json 內容（prepare 的 promote 回 `state=idempotent`，無變更）。

### 釋鎖

本輪最後一個動作是釋放**自己這輪取得的**那把鎖（token `0d71b360-52eb-45f8-be08-340aba5e509e`），不動別人的鎖：

```
node tools/cowork-session-guard.mjs --episode ep56 --release --token 0d71b360-52eb-45f8-be08-340aba5e509e
```

該指令的 stdout 與 exit code 是本輪之後才產生的外部事實，不回寫本檔。

### Code Notion 追同步回執（2026-09-18 20:38 CST）

主筆第二讀再抓到兩處後，已由同一頁窄幅更新並讀回驗證：

- 頁面：`3df41c31-5276-8161-8ab0-ce40e1112593`
- 替換：`下禮拜二奇鋐在香港那兩場` → `下禮拜二起奇鋐在香港那兩場`
- 替換：`被動元件本業是百分之三十五到四十以上` → `被動元件本業是百分之三十五到四十`
- 讀回：`has_new_phrase=true`、舊字串零命中、五個讀者標題齊全、內部「逐條數字備查」零命中。
- 讀回內容對應當版 script `e5b9784276d712788e5e227bc73b7e9dcf69649ed2e314a37fe5a1eb18dd9ee8`、research `cafd5c5e5bc009b7047dc255371fe1b7c4be4b3d365ddb6aa689bb10066715d4`、title `1355009abc984dd3aaa12a06f9f6d6e20573fab2419bf973fc81fe9c15da5745`。

### Code 收尾盯驗（2026-09-18 20:40 CST）

- 當版三檔 SHA：script `e5b9784276d712788e5e227bc73b7e9dcf69649ed2e314a37fe5a1eb18dd9ee8`（27,509 bytes）、research `cafd5c5e5bc009b7047dc255371fe1b7c4be4b3d365ddb6aa689bb10066715d4`（79,718 bytes）、title `1355009abc984dd3aaa12a06f9f6d6e20573fab2419bf973fc81fe9c15da5745`（6,199 bytes）。
- `check-cowork-style`、research/writing brief check、handoff check、reconcile dry-run 全部 exit 0；`self_review.validated=true`、`drift=0`、唯一 fenced self-review 為 1 個；guard 已釋放。
- Notion 頁面已更新並 live readback：五個讀者標題存在、內部「逐條數字備查」零命中、兩個修正字串已命中、舊字串零命中。
- `check-recording-ready.mjs ep56` 仍 BLOCKED：現行 generic gate 要求尚未 promote 的 legacy `draft.md`、`research.md`、`rundown.md` 等檔與採用收據；沒有建立假檔或把 staged 冒充 recording-ready。
- `run-podcast-card-job.mjs --check`：`status=REPAIR_REQUIRED`、`attempts=2`；weekly_taiwan_watch／weekly_event_review 各 4 張在庫，`friday_carousel` 的 HTML 與 4 張圖仍缺。未重置 attempts、未複製舊集、未硬造四象限。
- 既有 8 張卡的 `check-visual-signoff` PASS；source-alignment／視覺 QA 仍各有環境層阻塞（像素解碼器不同、macOS 字型 binary 的 `fc-scan` 不存在），不把簽核 PASS 擴大成全卡完成。

## 2026-09-18 21:11 CST｜口吻修訂單收尾

本輪依 20:49 CST 口吻修訂單，在既有同集 guard 內完成整稿修訂；不是 voice-only，因此不以 `voice-edit-verify.py` 的中文數字集合失敗作為退回理由。修前備份：`cowork/review/broadcast-script.pre-ep56-voice-order-20260918T20260918T125311Z.md`、`cowork/review/title-and-description.pre-ep56-voice-order-20260918T20260918T125311Z.md`。

已處理：刪除所有「尺」與來源等級／持倉自保／流程外漏旁白；縮減過場宣告、自我表態與預告重複；移除「你把／你看」導播式引導；把非判定必要的小數改成口播約數，保留開獎與失效條件的精確數字；補正 beta、正價差、內部卡片術語；把英業達毛利率例移到第二段並將第三段縮成利益揭露、宏捷科反例與查核點；標題與四個節目描述 bullet 改成與當版稿一致。

### 實跑收據

```text
node tools/check-cowork-style.mjs ep56/cowork/staged/broadcast-script.md ep56/cowork/staged/title-and-description.md
  broadcast-script.md ok=true findings=[] voice_density=14.7/10000 severity=review
  title-and-description.md ok=true findings=[]
  EXIT=0

node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode prepare
  COWORK_TRANSCRIPT_REVIEW_READY ep56 exit=0
  FRIDAY_EVENTS_PROMOTE_PASS ep56 state=idempotent
  COWORK_BRIEF_CURRENT ep56 phase=writing inputs=434
  COWORK_HANDOFF_PREPARE_PASS ep56 phase=writing steps=4
  COWORK_HANDOFF_RECONCILED ep56 revalidation_required=true drift=2 state=DRIFT_REVALIDATION_REQUIRED
  EXIT=0

node tools/check-cowork-brief.mjs --episode ep56 --phase writing --check
  COWORK_BRIEF_PASS ep56 phase=writing inputs=434
  EXIT=0

node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode check
  COWORK_STAGED_PASS ep56 phase=writing path=ep56/cowork/staged/broadcast-script.md
  COWORK_HANDOFF_CHECK_PASS ep56 phase=writing steps=1
  EXIT=0
```

當版 SHA／bytes：

| 檔案 | bytes | SHA-256 |
| --- | ---: | --- |
| `cowork/staged/broadcast-script.md` | 25,156 | `9337219676b3dc40d7233a8736a77d8132f4d7e61b5853e4b109a9a9197a5654` |
| `cowork/staged/research-pack.md` | 79,718 | `cafd5c5e5bc009b7047dc255371fe1b7c4be4b3d365ddb6aa689bb10066715d4` |
| `cowork/staged/title-and-description.md` | 5,887 | `116d05059dd71697c3ed1cc42e419e78ea7bc7f51d539546c2834a6ffbd4ff86` |

唯一 `cowork-self-review` 已重簽 `reviewed_at=2026-09-18T13:07:02Z`，三檔 SHA 與當版一致，四個 anchor 均在稿中，`grep -c '^```cowork-self-review'` 為 `1`。本輪新開的第二讀 CLI 因長連線在 21:11 停止，未以它冒充 PASS；Codex 已完成跨模型反證整合與上述 gate 驗收。

### Notion 追同步回執

先讀回頁面 `3df41c31-5276-8161-8ab0-ce40e1112593`，再以當版 reader-facing 標題／描述／口播全文 replace 更新；讀回 `readback_chars=8795`。新標題命中「同一個判定」；「來源等級交代一下」、「當初進場寫下的價格」、「同一把尺」與「逐條數字備查」均為零命中。頁面保留節目描述、推薦標題與口播稿，不寫入 review／研究內部資料。

### 最後狀態分流

- `node tools/run-cowork-handoff.mjs --episode ep56 --phase writing --mode check`：`COWORK_STAGED_PASS`、`COWORK_HANDOFF_CHECK_PASS`，exit 0。
- `node tools/check-recording-ready.mjs ep56`：exit 1，仍被既有 legacy 錄前入口缺件（`draft.md`、`research.md`、`rundown.md`、`research-codex.md`、`research-claude.md`、`editorial-debate.md`、`editorial-thesis.md`、採用收據）及 `lint-deliverable`／`check-friday-events` 擋下；沒有建立假檔或把 staged 冒充可錄。
- `node tools/run-podcast-card-job.mjs --check`：`status=INCOMPLETE`；`weekly_taiwan_watch`、`weekly_event_review` 各 4 張現有但 `PRESENT_UNVERIFIED`，`friday_carousel` 四張與 HTML 仍缺。本輪未複製舊卡、未硬造四象限。
- guard 已以 token `11e3b48e-f63f-481b-abb3-1d7f71cbfecc` 正常釋放，release exit 0。

## 2026-09-18 22:05 CST｜急件收尾窄修（Codex）

本輪在同集 writer guard 內只補三個已確認缺口：

1. 口播持倉段明講「這週沒有新增買進、賣出或加減碼」，與本人確認一致。
2. 節目檔的內部法人備查移除未經官方覆核的週五媒體金額，只留「不採用」說明；不影響讀者-facing 節目描述或口播數字。
3. 內部持倉備查同步記錄本週沒有新增交易。

當版三檔 SHA：

| 檔案 | bytes | SHA-256 |
| --- | ---: | --- |
| `cowork/staged/broadcast-script.md` | 25,204 | `9c378422ebba4eb56b25b443380dc9d6d2c5a694a7a9bf84ad029b6ba0adf7bf` |
| `cowork/staged/research-pack.md` | 79,718 | `cafd5c5e5bc009b7047dc255371fe1b7c4be4b3d365ddb6aa689bb10066715d4` |
| `cowork/staged/title-and-description.md` | 5,723 | `82f5b62806c04aaa4f5ddb4999d72ffcb2365db5de934999c16fcb94d4e879f8` |

實跑：`check-cowork-style`、`run-cowork-handoff --phase writing --mode prepare`、`check-cowork-brief --phase writing --check`、`run-cowork-handoff --phase writing --mode check` 均 exit 0；唯一 self-review 已重簽 `reviewed_at=2026-09-18T14:05:42Z`，三檔來源 SHA 已更新。

Notion 頁 `3df41c31-5276-8161-8ab0-ce40e1112593` 已窄幅更新並讀回：持倉段命中「這週沒有新增買進、賣出或加減碼」，未帶入週五媒體金額。

卡片三組共 12 張的製程、source alignment、visual signoff、QA 均 exit 0。`check-recording-ready` 仍 exit 1，原因是舊 canonical 錄前入口缺 `draft.md`、`research.md`、`rundown.md`、`research-codex.md`、`research-claude.md`、`editorial-debate.md`、`editorial-thesis.md` 與採用收據；本輪不造假檔、不把 staged 冒充可錄。guard 釋放前先完成上述驗收。


## 2026-09-18 22:31 CST｜第二讀反證修正

依當版 Codex 反證完成三項窄修，沒有重抓行情或重做法說研究：

1. 聯準會目標區間改為「百分之三點七五到四」，殖利率改回 9/16 的 5.01% 與 9/17 的 4.94%，checkpoint 同步釘 4.94%。
2. 下週書面資料明確標示 `2026-09-18(Fri) 16:03` 快照，並保留「凍結後補掛新檔須重驗」條件。
3. 本人已確認本週沒有新增買進、賣出或加減碼；此確認同步落在 `holdings-source.md`、research-pack 與口播，不延伸推導成本、張數、損益或持有理由。

因 required input 內容變動，已用同一批現有原料重建 research／writing brief，未重抓 raw：

| 檔案 | bytes | SHA-256 |
| --- | ---: | --- |
| `cowork/staged/broadcast-script.md` | 25,330 | `966a6168d2eafa0a2fd4e3b40257b927d25a652f5559f1bbc5002fadb52a83fd` |
| `cowork/staged/research-pack.md` | 79,855 | `d69f43b27fbbf72a4439622e79d8134965301359a784ab113d349f3ad5ed6129` |
| `cowork/staged/title-and-description.md` | 5,723 | `82f5b62806c04aaa4f5ddb4999d72ffcb2365db5de934999c16fcb94d4e879f8` |
| `holdings-source.md` | 1,496 | `cc64df1357567db94788f8c1de727e2aecb17f6772b04b480f1018644e03a46e` |

`check-cowork-style`、research／writing brief check、writing prepare 均已重新執行；本 fenced self-review 已以新三檔 SHA 重簽，未新增第二個 self-review。

## Code delivery 2026-09-18T14:12:45.255Z

> Code交付待修：DELIVERY_CODEX_REJECTED broadcast-script.md:21 將 research-pack.md:34、88 所引用的 Fed 2026-09-16 聲明 3-3/4 至 4 percent 說成「百分之三點八至四」；這是政策目標區間的事實精度錯誤，必須改回 3.75% 至 4.00%。同一段又把 research-pack.md:35、299 明定的 2026-09-17(Thu) 4.94% 說成「接近百分之五」，使後續可驗 checkpoint 失去精確基準。；broadcast-script.md:43 把下週書面資料說成「到今天下午為止」沒有變過，沒有寫研究包要求的凍結邊界 2026-09-18(Fri) 16:03，也沒有保留凍結後若補掛新檔必須重驗的條件；這會把 snapshot 內證據誤說成截至錄音前的永久事實。；research-pack.md:318-320 與 holdings-source.md:10-14 明載 2026-09-14(Mon) 至 2026-09-18(Fri) 尚未取得完整本人交易確認，並要求未確認前省略本週交易句；但 broadcast-script.md:203 與 title-and-description.md:31 卻宣稱本週沒有新增買進、賣出或加減碼。cowork/review.md 的後續敘述不足以消除同批凍結交付物與持倉原件的事實邊界衝突，必須由主筆整合並重簽當版。；node tools/run-podcast-delivery-job.mjs --subject ep56 1 未取得 proposal subject，因 deliveryProposal fail-closed 回報 DELIVERY_SUPPORT_MISSING research-claude.md；本輪沒有可供 ACCEPT 收據使用的實際 subject，也未建立 proposal-1。。看 data/delivery-jobs/ep56 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。


## Code delivery 2026-09-18T14:20:53.900Z

> Code交付待修：DELIVERY_CODEX_REVIEW_FAILED。看 data/delivery-jobs/ep56 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。本集兩輪付費互審額度已用完，交 Code 檢查；Cowork 不需反覆重交或等待自動第三輪，不自行重置額度。


## Code delivery 2026-09-18T14:46:10.392Z

> Code交付待修：DELIVERY_CLAUDE_REVIEW_FAILED。看 data/delivery-jobs/ep56 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。


## Code delivery 2026-09-18T14:45:00.000Z

> Code交付待修：NOTION_EXISTING_PAGE_REVIEW_REQUIRED。看 data/delivery-jobs/ep56 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。


## Code delivery 2026-09-18T14:55:00.000Z

> Code交付待修：NOTION_OWNER_EDIT_OR_PAGE_STATE。看 data/delivery-jobs/ep56 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。


## Code delivery 2026-09-18T14:55:00.000Z

> Code交付待修：NOTION_OWNER_EDIT_PRESERVED。看 data/delivery-jobs/ep56 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。


## Code delivery 2026-09-18T14:45:00.000Z

> Code交付待修：NOTION_SOURCE_CHANGED_REVIEW_REQUIRED。看 data/delivery-jobs/ep56 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。


## Code delivery 2026-09-18T14:45:00.000Z

> Notion 已同步並讀回：https://app.notion.com/p/EP-56-3df41c31527681618ab0ce40e1112593
> page_id: 3df41c31-5276-8161-8ab0-ce40e1112593
> draft source: ep56/cowork/staged/broadcast-script.md SHA256 109716a6120a7bf8ab20e0e4e0c6ab9e22bfe9d745421ad409afbeff9f2d6465
> title source: ep56/cowork/staged/title-and-description.md SHA256 98ab7ead6b7b174f3173aa806a1d5e1d4d0a673a97f73adcf7702037c19bb4d9
> readback_at: 2026-09-18T15:52:24.175Z
> 受管理block IDs與內容識別：data/delivery-jobs/ep56/latest.json notion；共116 blocks。錄前驗收通過，圖卡與公開發布另驗。


## Code delivery 2026-09-18T14:45:00.000Z

> Notion 已同步並讀回：https://app.notion.com/p/EP-56-3df41c31527681618ab0ce40e1112593
> page_id: 3df41c31-5276-8161-8ab0-ce40e1112593
> draft source: ep56/cowork/staged/broadcast-script.md SHA256 109716a6120a7bf8ab20e0e4e0c6ab9e22bfe9d745421ad409afbeff9f2d6465
> title source: ep56/cowork/staged/title-and-description.md SHA256 98ab7ead6b7b174f3173aa806a1d5e1d4d0a673a97f73adcf7702037c19bb4d9
> readback_at: 2026-09-18T15:53:01.954Z
> 受管理block IDs與內容識別：data/delivery-jobs/ep56/latest.json notion；共116 blocks。錄前驗收通過，圖卡與公開發布另驗。
