# Cowork 技能現況核查（v3 · 2026-09-10 Thu，含搜尋範圍更正與證據歸屬更正）

只記錄查到什麼、入口是否可用、本輪實際讀了什麼。**本輪沒有安裝技能、沒有改全域設定、沒有動排程、沒有新開流程。**

## 〇、先講清楚這次更正了什麼

v1 寫「**repo 內沒有任何 SKILL.md，也沒有 `.claude/skills`**」，這是**超出證據範圍的結論**。我的 `find` 只跑在本輪掛載的那一個資料夾裡，掛載根之上的目錄我根本看不到，因此我只能說「本輪掛載目錄未見」，不能說整個 repo 沒有。

**Codex 在本機讀取後回報**，主機上實際存在兩個檔（**這是 Codex 的本機讀取結果，不是使用者本人的驗證**）：

- `/Users/chenkuichen/app/test/.claude/skills/podcast-episode/SKILL.md`
- `/Users/chenkuichen/app/test/docs/self-media/.claude/skills/podcast-episode/SKILL.md`

兩個都在掛載根**之上**（見下節路徑對照），**我本輪無法讀取，本檔不評價其內容**，也不代 Codex 背書其內容。

## 一、我這輪實際的搜尋根（可核）

| 項目 | 實際值 |
|---|---|
| `device_bash` 的 `pwd` | `/sessions/rcw-01exsbf6eakjaadmqbwcvzje` |
| 本輪唯一掛載資料夾（`get_device_info.connectedFolders`） | `/Users/chenkuichen/app/test/docs/self-media/podcast` |
| 它在 `device_bash` 裡的路徑 | `$HOME/mnt/podcast` |
| 我實際下的指令 | `find $HOME/mnt/podcast -iname 'SKILL.md'`、`find $HOME/mnt/podcast -maxdepth 4 -name '.claude' -type d` |
| 結果 | 兩者皆無輸出 |
| 掛載根的上層 | `ls $HOME/mnt/podcast/..` 只列得到 `podcast` 一個項目；主機的 `.../docs/self-media/` 與 `.../app/test/` **不在掛載範圍內，看不到也讀不到** |

**正確結論：本輪掛載目錄（`.../docs/self-media/podcast`）未見任何 `SKILL.md` 或 `.claude/skills`。** 那兩個路由檔分別位於 `.../app/test/` 與 `.../docs/self-media/`，都是掛載根的上層，**我查不到不代表不存在**；它們存在這件事的證據來源是 **Codex 的本機讀取**。

## 二、原生帳號技能（這一項的結論不變）

| 動作 | 工具 | 本輪結果（2026-09-10 重跑） |
|---|---|---|
| 列出帳號已啟用技能 | 原生 `ListSkills`（無關鍵字） | **13 筆，全部 `enabled: true`** |
| 針對本節目搜尋 | 原生 `SearchSkills`（韭菜之聲／奎叔／podcast 口吻／台股 podcast 腳本／podcast-episode／broadcast script） | **`results: []`，零筆** |

**13 筆已啟用技能**：`master-zhou`、`master-abby`、`master-jane`、`master-lever`、`master-mia`、`master-brcto`、`import-memory`、`morning`、`skill-creator`、`xlsx`、`pptx`、`pdf`、`docx`。

**結論（保留）：本帳號的原生技能裡沒有《韭菜之聲》／奎叔的技能。** 六個 `master-*` 全部屬於別的 IP（老周講美股、Abby 營收解碼、愛旅遊的 Jane、Emily 講美股、Mia 退休成長日記、台股BO動權面啟動），人設、段落結構與 Notion 交付格式都不適用本節目，**不可借用**。

**附帶的事實**：這個帳號本來就掛得住「一個節目一個腳本產線技能」——六個 `master-*` 就是。所以本節目沒有，是**這個節目沒建**，不是平台裝不下。

## 三、三個載體要分開，不要混講

| 載體 | 本輪狀態 | 證據 |
|---|---|---|
| (a) 原生 Cowork 帳號技能 | 無本節目技能 | `ListSkills` 13 筆 ＋ `SearchSkills` 零筆（本輪重跑） |
| (b) 主機 repo 的 `podcast-episode` 路由檔 | **存在**（兩個路徑） | **Codex 本機讀取回報**，非使用者本人驗證；**我本輪掛載範圍外，未讀** |
| (c) 其他工具的 plugin 快取 | 不在我可查範圍 | 本檔不代為宣稱 |

另記：`jiucai-podcast` 這個名字在掛載目錄裡是**禁用對象**，不是可用資產。`ep53/cowork/brief.research.json` 的 `obsolete_template_policy` 原文寫：「禁止套用過時 jiucai-podcast skill 的『拔韭甚歡／凡夫視角／狀態回報／下飯結尾』四段模板」。

## 四、技能能做什麼、不能證明什麼（v1 兩句過度主張已刪）

v1 寫過兩句話，**都收回**：

1. ~~「技能能保證『有讀到』，保證不了『寫得像』。」~~ —— 技能不保證「有讀到」。技能能做的是**幫助發現與載入**：把該讀的檔集中在一個入口，降低漏讀與找錯檔的機率。至於這一輪到底讀到什麼，**要看實際的工具讀取紀錄與最後的輸出**，不是看技能有沒有掛上。
2. ~~「既有六個 `master-*` 是完整成熟的技能，卻幫不上這一集，所以技能不是品質保證。」~~ —— 這是把**相關當成原因**。那六個技能幫不上，只因為它們是別的節目的產線，跟「技能這種東西有沒有用」無關，不能拿來當論據。

**同樣地，反方向的推論也不成立**：本輪稿被退，也不能證明「路由沒被載入」就是原因；本輪讀了一堆檔仍寫成報告腔，也不能證明「載入入口沒有用」。這一輪唯一能說的是：**直接讀檔與技能啟用是兩件不同的事，本輪走的是直接讀檔那條路，成敗要看讀取紀錄與輸出本身。**

## 五、本輪我實際讀的（直接讀檔，不經技能）

`voice-profile-奎叔.md`、`audience-and-tone.md`、`editorial-method.md`、`production-guideline.md`、`ep-planning-checklist.md`（週三段落）、`ep51/ep51-逐字稿.md`、`ep52/20260904-EP52-published.txt`、`ep53/ep53-逐字稿.md`、`ep53/sector-board.json`、`ep53/market-pack.json`、`ep53/weekly-scorecard-2026-09-08-data.json`、`ep53/editorial-intake-sources/research/candidate-financials.json`、`ep53/本週族群榜/product-research.md`、`產業地圖/data/chains/advanced-packaging.json`、`產業地圖/data/valuation.json`、`holdings-disclosure-ledger.json`、`review/error-ledger.jsonl`，以及本目錄的 `request.md`、`source-receipt.json`、`user-feedback-research.md`、`revision-request.md` 與三份互審檔。

## 六、如果之後要處理 (b) 那兩個路由檔

只列可執行的差異，不開新流程：

1. **要讀它們，得先讓掛載範圍涵蓋它們。** 現在只掛 `.../docs/self-media/podcast`；`.../docs/self-media/.claude/` 與 `.../app/test/.claude/` 都在上層。這是資料夾授權問題，不是技能問題。內容目前只有 Codex 讀得到，我這邊未讀，兩邊的說法不互相代用。
2. **真要建原生技能，內容只放路由。** 「讀哪幾個檔、什麼順序、衝突時誰優先」，正文指回 `voice-profile-奎叔.md` 與 `editorial-method.md`，**不複製條文**，避免出現第二份會漂移的規範。
3. **路由的必讀清單裡要有兩樣規範以外的東西**：最近一集的真實逐字稿（語感），以及本人最新一次的口頭回饋（規範永遠落後本人半步——這次退稿點名的十三個詞，`voice-profile-奎叔.md` 一個都沒寫）。
4. **建或不建，都不改變這一輪的驗收方式**：看正文本身，不看技能清單。
