# Claude 修正後獨立複驗：課程總入口、課後講義、觀察器、Podcast 產業地圖（2026-09-25(Fri)）

複驗者：Claude Opus 5.5，不沿用上一輪分數。
方法標記：`live-ssh`（唯讀：readlink、sha256sum、ls、stat）＋ `live-http`（不帶憑證 curl）＋ `static`（讀檔、grep）＋ `local-rebuild`（所有產生器都在「攔截寫檔」的條件下重跑：寫到 repo 的動作一律不落地，只記錄「跟磁碟相同／不同」，不同的內容另存到我的證據夾）＋ Playwright 打公開網址（390×844 手機、1366×768 桌機）。

受審檔案一律沒動。self-media 的 `git diff --binary`＋`git diff --cached --binary` 指紋在所有重建與 gate 前後都是 `6804c365…`（沒變）；受審的 `lecture/`、`stock-reports/`、`podcast/產業地圖/`、roadmap 在這段期間 0 個檔案有新 mtime。untracked 清單的指紋有變，原因是同一時間另一個工作在寫 `podcast/ep58/*` 與 `podcast/data/card-jobs/ep58/*`（EP58 圖卡），不是我，也不在受審範圍。

---

## 0. 結論

**上一輪的三個會擋的問題，兩個半已修好；但還不能 10/10。** 修好的部分：

- 課程總入口第 08 卡改連觀察器，入口頁不再手抄「最新優先…智邦56分」。
- after-class 現在**從原稿重建就會得到已發布的 bytes**：我第三次獨立重建，得到 `9cbf05c1…`，跟 VM、公開網址、本機完全相同。標準重建（不帶 `--out`）寫 after-class 也是 identical。所以上一輪「修正只在產出物、下次重建會被蓋回去」這個問題已經閉合。
- manifest gate 恢復綠燈（15/15）。VM 在 `888ab385…`，三頁 HTTP bytes 等於本機。
- 觀察器差異卡現在列出**所有**有變動的計分項，數字跟評分引擎重算逐項相符，所以上一輪說的「對帳檢查恆真」已經不成立。

**還沒過的（依嚴重度）：**

1. **B1 還剩一截。** after-class 仍有 5 處把 9/16 名單叫成「目前／現行／正式」，其中「**目前研究優先是聯茂66分、智邦56分**」不用點開就看得到。它跟觀察器的「目前進優先研究席：聯茂 76／緯創 54／光聖 54」正面衝突。原稿同樣有這 5 處，而 gate 仍是列舉式（只擋 3 個字面片語），所以這幾句穿過 gate。
2. **課程的 run-all 驗收現在有 2 步是紅的**（`check-current-course-sync.mjs`、`check-final-checklist.mjs`）。原因：manifest 這輪改指向一份新收據，但那份收據只有 3 條路由，也缺這兩支 gate 需要的欄位；服務頁的回讀收據也還停在舊 release。Codex 列的 gate 清單裡沒有這兩支。
3. **標準重建會改寫 classroom.html 和私人講稿**，之後 manifest gate 就會轉紅。classroom 的差異是 9/24 就存在的；私人講稿的差異有一部分是本輪原稿改字造成的。「維持原樣」目前只是磁碟上的狀態，沒有任何建置流程在保護它。
4. 9/18 原件：TWSE 那一半指對了；**同一份 R72 檔裡 9 檔上櫃股的原件指標仍指向今天 13:19 被覆寫的快取**，雜湊已經對不上，而正確的封存原件其實就在旁邊。

---

## 1. 受審的 bytes（本機＝VM＝公開 HTTP）

| 檔案 | SHA-256 | 本機 | VM `current` | 公開 HTTP |
|---|---|---|---|---|
| `分享教材/course-hub.html` | `191b549751216e945b531968ccef140c788d82a261bbf69da21c8cdcc12b784d` | ✓ | ✓ | ✓ 200，8,351 B |
| `分享教材/after-class.html` | `9cbf05c107b70ecc7303337456699d2c3b27d7f4fa149ee7460a35c4af79d1ab` | ✓ | ✓ | ✓ 200，2,515,091 B |
| `分享教材/market-observer.html` | `df0de2b8a22de5f3b66b8d17d2e7fb65a34764a1b2574ffbd20c2a596d467012` | ✓ | ✓ | ✓ 200，2,117,299 B |
| `分享教材/classroom.html` | `100b2a1b2d068eb51e27afd0b4bb2a16b28170af2f2c36e89362c3a848780b89` | ✓ | ✓ | ✓ 200（本輪沒動） |
| `podcast/產業地圖/index.html` | `0e3394783cff99a077229f28191042b0c0abaad3914005a0719e4037ecc936ec` | ✓ | ✓ `industry-map-7323cdd8…/index.html` | 401（沒帶憑證，符合預期；沒有嘗試任何憑證） |
| `podcast/產業地圖/assets/industry-map.js` | `4317896c44df954cbf915b927af0f474cb1e20869211121e8c6532c777306a3e` | ✓ | ✓ | 同上 |

VM（`ssh jcv-dev`，唯讀）：`/var/www/invest-class-public/current -> releases/888ab3852239cef6fb7a6ed61dde060661594ae4d6041bc87bee738cfb49c02e`；回退點 `6ec40e73…` 存在，裡面的 after-class 是 `003f5de1…`（上一版手改版）。`/var/www/podcast-dashboard/industry-map -> industry-map-7323cdd8d430ae50a8ddb46dd7f72aeebfa4586aa2022edf27463558e7796700`。完整輸出：`claude-postfix-evidence/vm-readonly.txt`。

---

## 2. 逐項判定

| # | 項目 | 判定 | 證據 |
|---|---|---|---|
| 1a | 主要路徑 03／05／08 會不會把兩份名單混成同一個「最新」 | **PASS** | §3.1 Playwright |
| 1b | after-class／原稿內仍把 9/16 名單叫「目前／現行／正式」 | **FAIL（5 處）** | §3.2 |
| 1c | course-hub | **PASS**（只剩版次標籤過時，P3） | §3.1、§5 N7 |
| 2a | 從現行來源重建 after-class ＝ `9cbf05c1…` | **PASS**（`--out` 與標準模式兩種都 identical） | §4.1 |
| 2b | 9/18 TWSE 原件指對了嗎 | **PASS** | §4.2 |
| 2c | 同一份 R72 的 9/18 TPEx 原件 | **FAIL（指標仍指向被覆寫的快取）** | §4.2 |
| 3a | `check-manifest-provenance.mjs` | **PASS 15/15** | §4.3 |
| 3b | `check-direction-scores.mjs` | **PASS** | §4.3 |
| 3c | `build-course-hub.mjs --check` | **PASS** | §4.3 |
| 3d | Podcast `check:industry-map` 全鏈 10 步 | **PASS** | §4.3 |
| 3e | 課程 run-all 內其他 gate | **2 步 FAIL** | §4.4 |
| 3f | 分數差異與來源 | **PASS**（引擎重算 20 列全部相符） | §3.3 |
| 4 | VM release、三頁 HTTP bytes、Podcast release | **PASS** | §1 |
| 5 | 未提到的漏洞 | 找到 N1–N9 | §5 |
| 舊 B1 | | **大部分閉合，尾巴 5 處** | §3.2 |
| 舊 4.1（修在產出物、原稿沒改） | | **閉合**（僅限 after-class） | §4.1 |
| 舊 4.2（manifest gate 紅） | | **閉合**，但相鄰 gate 轉紅 | §4.3–4.4 |
| 舊缺口 4（對帳恆真） | | **閉合** | §3.3 |
| 舊缺口 2（gate 列舉式） | | **沒修** | §3.2 |
| 舊缺口 3（gate 數字寫死） | | **沒修**（`verify.mjs:291-293`） | §6 |
| 舊 S4 尾巴（roadmap :80／:84） | | **閉合**；`:134` 沒修 | §5 N8 |
| 舊 S5（版控） | | **沒變** | §4.5 |

---

## 3. 內容正確性（public）

### 3.1 學員公開路徑：主要三條 PASS

`claude-postfix-evidence/path-walk.mjs` 會打開公開的 course-hub，逐張點擊連到 after-class 或觀察器的卡片，等 2.5 秒，再記錄目標元素位置、版次說明是否在第一屏，以及第一屏裡有沒有「目前／現在／現行／最新／正式＋66／56」這類字串。原始結果：`path-walk.json`，截圖：`land-*.png`。

| 卡片 | 落點 | 手機 390 | 桌機 1366 |
|---|---|---|---|
| 03 學員課後分享包 | `after-class.html` | `#version-note` top 317，在第一屏 | top 294，在第一屏 |
| 05 全市場觀察器 | `market-observer.html` | `#version-delta` top 500，在第一屏 | top 486 |
| 08 20 個方向與評分 | `market-observer.html`（上一輪是 after-class 深連結） | 同上 | 同上 |
| 10 從初代 iPhone 到 AI 手機 | `after-class.html#ai` | 目標 top 42 正確；**版次說明在 −3705（不在畫面上）**；段內有「正式優先是 CCL／聯茂 66 分、交換器／智邦 56 分」 | 同上，版次說明 −2736 |
| 週五收盤重估 · 2026-09-18 | `after-class.html#friday-reprice` | **落點離目標 2,515px**，畫面停在三把尺試算器（截圖可見）；此問題本輪之前就存在 | 離目標 4,960px |
| 09 四因子 8 則新聞 | `after-class.html#factor-history` | 目標 top 42 正確 | 同上 |

兩個尺寸都沒有 page error，也沒有水平溢出。觀察器第一屏（截圖 `land-mobile390-market_observer_html.png`）寫「課後更新版」「9/20 當天講義的計分名單分開看」，緊接著是差異段，跟本輪的說法一致。

`course-hub.html:34` 的 08 卡現在寫的是「課後更新版：先看 9/20 課堂與新評分的差異…」，入口頁已經沒有 66／56 名單。`verify.mjs:297-298` 有守這件事。

### 3.2 B1 尾巴：after-class 與原稿仍有 5 處把 9/16 名單叫成「現在的」

Codex 把「最新優先／最新評分／目前優先」都改成了「本場（9/16 計分）」，這部分驗過，這三個片語在 after-class 和原稿裡都是 0 筆。**但同一類說法換個字就沒被改到：**

| # | after-class 位置（行／段落） | 原文 | 原稿位置 | 不用點開就看得到？ |
|---|---|---|---|---|
| a | `:1327` `.extension-summary`（`#extensions` 段內，在 `<details>` 之外） | 「目前研究優先是聯茂66分、智邦56分，緯創與光聖同為54分。」 | `課堂主稿.json:1729`（`publicSummary`） | **是** |
| b | `:1327` `#candidate-board`（收合的 details） | 同上，重複一次 | `課堂主稿.json:1730` | 否，要點開 |
| c | `:1322` `#quarter-tracking`（收合） | 「先追目前四個優先方向：聯茂66分、智邦56分，緯創與光聖同為54分」 | `課堂主稿.json:1626` | 否 |
| d | `:1313` `#original-eight`（收合） | 緯創那一列：「現行研究總分54分、全體並列第4；**符合優先條件的名單中並列第3**」 | `課堂主稿.json:1246` | 否 |
| e | `:1047` `#ai` 段 | 「本輪用同一把尺算完之後的**正式優先**是 CCL／聯茂 66 分、交換器／智邦 56 分」 | `課堂主稿.json:271` | 是，而且 course-hub 第 10 卡會直接跳進這一段、略過版次說明 |
| （f） | `:1063` | 「②本場（9/16 計分）優先名單。……**現在是** CCL／聯茂 66 分」 | `課堂主稿.json:455` | 是；小標已經寫明 9/16，風險低，列出來供參考 |

可見性是用 Playwright 在公開頁面上以 `checkVisibility()` 實測的（`stale-visibility.json`）。

**為什麼算 B1 同一類**：
- (a) 的「目前研究優先」跟觀察器 `#selection-verdict` 的「目前進優先研究席：聯茂 76／緯創 54／光聖 54」是同一個問題的兩個答案，而且兩邊都說自己是「目前」。
- (d) 更明確。那張表的開頭寫「下表統一追到 **2026-09-18(Fri)**」，表中卻寫「現行…符合優先條件的名單中並列第3」。按 9/18 的觀察器計分，緯創在優先名單裡是**並列第 2**（聯茂 76、緯創／光聖 54）；「並列第 3」只在 9/16 成立。
- **以 Codex 自己的標準也不過**：`verify.mjs:296,299` 明文禁止「目前優先」。「目前研究優先」只是中間多了兩個字，意思完全一樣。
- **(b) 的證據最直接**：本輪在 `課堂主稿.json:1730` **同一個字串**裡，把「未進目前優先名單」改成了「未進本場（9/16 計分）優先名單」，卻留下同一段開頭的「目前研究優先是聯茂66分、智邦56分」。這表示改法是逐字取代特定片語，不是按意思全面掃過。

**gate 為什麼沒擋到**（上一輪的缺口 2 沒修）：`verify.mjs:296` 是 `/最新優先|最新評分|目前優先/`，`:299` 對原稿也是同一組字，屬於列舉式。我拿 gate 自己的 regex 去比對現行檔案（`gate-enumeration-witness.txt`）：

```
gate(after-class) matches: false | gate(source) matches: false
normalized pattern hits after-class: ["正式優先","現行研究總分54分、全體並列第","目前四個優先","目前研究優先","目前研究優先"]
normalized pattern hits 課堂主稿.json: ["正式優先","現行研究總分54分、全體並列第","目前四個優先","目前研究優先","目前研究優先"]
```

改用「正規化」pattern `(目前|現在|現行|最新|正式)[^。<"]{0,16}(優先|研究總分|並列第)`（先把各種寫法折成同一種形狀，再比對），兩邊各抓到 5 筆，而且兩邊完全一致。這也證明 after-class 和原稿現在是同步的，下次重建不會多出或少掉。

**嚴重度**：主要路徑（03／05／08）沒有問題，數字本身也都對，所以不算公開錯誤資料；但這正是本輪宣稱已閉合的那一類。判 **P2，要修才能 10/10**。

### 3.3 分數與歸因：PASS（用引擎重算，沒有照抄敘述）

`claude-postfix-evidence/score-diff.mjs` 用 repo 的 `score-engine.mjs`，再套上跟 `build-observer.mjs:44-50` 相同的 policy 鏈，重算課堂輸入（`direction-score-inputs.json`，`price_date 2026-09-16(Wed)`）和觀察器輸入（`buildReviewedScores().observer`，`2026-09-18(Fri)`）。20 列全部 `sumOk=true`，也就是各項差額加總剛好等於總分差。完整輸出：`score-diff.txt`。

```
6213 聯茂 #1 66 [20/0/14/10/8/14] -> #1 76 [20/0/14/10/12/20]  valuation:8->12 catalyst:14->20
2345 智邦 #3 56 [20/0/0/10/12/14] -> #9 42 [20/0/0/10/12/0]   gaps[]->[缺Q4事件] catalyst:14->0
3231 緯創 #4 54 -> #4 54 ；6442 光聖 #4 54 -> #4 54
1303 南亞 #16 10 [0/0/0/10/0/0] -> #2 66 [20/8/14/10/0/14]  轉+20 缺+8 漲+14 catalyst+14；gaps -> [估值空間不足10%]
3017 奇鋐 42 -> 44（估值 8->4、催化 14->20）；2883 凱基金 10 -> 24（催化 +14）；3491 昇達科 10 -> 24（催化 +14）
3661 世芯 34 -> 30、2404 漢唐 14 -> 10（估值 4->0）
classroom priority 聯茂66,智邦56,緯創54,光聖54 | observer priority 聯茂76,緯創54,光聖54
```

- 觀察器 `#version-delta` 的 5 張卡（聯茂 +4／+6、智邦 −14、緯創／光聖不變、南亞 轉 +20／缺 +8／漲 +14／Q4 +14）逐項等於上面的重算結果。
- `build-observer.mjs:68-69` 現在會列出**所有**不為 0 的計分項，所以卡片上的差額加起來一定等於總分差。上一輪說的「對帳恆真、不會觸發」已經不再適用。
- after-class 的版次說明（`build-course-materials.mjs:173`）逐句核對：
  - 「優先名單依 9/16 收盤計分」✓
  - 「頁內另有 9/18 估值試算」✓（`#friday-reprice`）
  - 「觀察器同樣採 9/18 估值價，第四季事件經重新審核：智邦的第三季放量不再算作具名第四季催化」✓
  - 「名單差異來自第四季事件改判」✓（只有智邦出席；南亞雖然 66 分，但估值空間不到 10%，所以沒進）
  - 「分數另受 9/16→9/18 估值級距影響」**只講了一部分**：南亞 +42 來自四因子補件，不是估值；凱基金、昇達科 +14 來自 Q4。觀察器那一側的南亞卡有說明，所以只算 P3（N9）。
- 智邦「原來源支持第三季放量，沒有具名的第四季新增事件」跟上一輪核對過的 `r91-q4-audit/evidence-rows-draft.json` 一致。

---

## 4. 重建可重現性與 gate

### 4.1 after-class 從現行來源重建：PASS

- `--out` 模式（`claude-postfix-evidence/rebuild/`）：`after-class.html = 9cbf05c107b70ecc7303337456699d2c3b27d7f4fa149ee7460a35c4af79d1ab`，2,515,091 bytes，rc=0。
- **標準模式**，也就是 run-all 第一步 `build-course-materials.mjs --require-figures`，不帶 `--out`，寫入全攔截（`canon/`）：寫 `分享教材/after-class.html` 被判為 **identical**。所以就算照 runbook 跑標準重建，after-class 也不會退回舊文字。
- 會寫到 repo 的其他檔案：`r72…json`、`r72…md`、`r80-hantang-contract.json`、`latest-comparison.json`、`direction-score-inputs.json`、`r82-*-contract-view.json` 全部 identical。`research-model-manifest.json` 在建置過程中會被寫兩次：中間那次 `model_count_note` 內容不同，最後一次跟磁碟相同。這表示兩個 sync 在搶同一個欄位，最終結果不變，列為觀察項（N10）。
- `build-course-materials.mjs:205` 新增 `.replace(/^[ \t]+$/gm,'')`，只套用在 after-class，作用是清掉只含空白的行。這是 build 的一部分，所以不算手改產出物。
- 觀察器也重建了（攔截寫檔）：寫 `market-observer.html` 被判為 **identical**，`build-observer.mjs` 自己印出的 sha 是 `df0de2b8…`。

### 4.2 9/18 原件的 SHA 對應

| 用途 | R72 宣告路徑 | 宣告 SHA | 路徑上實際的檔案 | 判定 |
|---|---|---|---|---|
| TWSE（本輪改過） | `r89-observer/raw/twse-20260918.json` | `c983f0b8…` | `c983f0b8…`，4,705,862 B，mtime 2026-09-18 20:45，body `date=20260918`、`stat=OK`；2327＝550、3029＝125、3231＝186.5、6213＝505、2345＝1,855、1303＝238、6442＝1,575 | **PASS**：跟 R72 當初算雜湊時是同一份 bytes |
| 舊 TWSE 路徑（已棄用） | `podcast/.cache/official/mi_20260918.json` | — | `a3e36535…`，239,409 B，**今天 13:19 被重抓覆寫**；抽查的價格相同，但 bytes 不同 | 上一輪 `2327 9/18 raw hash mismatch` 的原因就是它 |
| **TPEx（本輪沒改）** | `podcast/.cache/official/tpexq_20260918.json`（`price_sources_20260918.TPEx`，以及 6274、3211、8227、3491、3081、3163、3324、3363、8086 共 9 列的 `new_primary`） | `0acbb776…` | **`a2d725d0…`**，mtime 今天 13:19，被 `reveal_scan` 重抓覆寫 | **FAIL**：宣告的雜湊對不上路徑上的檔案 |
| 正確的 TPEx 封存原件 | `r89-observer/raw/tpex-20260918.json` | — | `0acbb776…`，mtime 2026-09-18 16:05 | 已經存在，只是沒有被指到 |

9 檔上櫃股的收盤價在兩份檔案裡相同（聯亞 2880、雙鴻 1480、宏捷科 111 等），所以**公開頁上的數字沒錯**。但 R72 的來源收據對這 9 列來說是假的：路徑上的檔案不是當初那一份。之所以沒有任何東西變紅，是因為 `sync-r82-yageo-zerone.mjs:170-193` 只驗 `contract.companies`（2327、3029），而那兩檔都是上市股。

另外，**新指向的 TWSE「不可變封存檔」本身是 untracked**（`??`）。「不可變」只是約定：只要有人對工作樹跑一次 `git clean`，它就會消失，重建也會跟著失敗。

### 4.3 指定的 gate：全部 PASS（都在攔截寫檔的條件下跑）

| gate | rc | 結果 | 被攔下的寫入 |
|---|---|---|---|
| `lecture/新手投資講座/check-manifest-provenance.mjs` | 0 | `PASS`，`checks_passed: 15`，`failures: []` | 無 |
| `market-wide/pipeline/check-direction-scores.mjs` | 0 | `PASS`，priority 聯茂、智邦、緯創、光聖（課堂版）；三個頁面的 20 張卡片、名次、分數、理由都相符；390／1280 沒有溢出 | 收據 `.tmp/course-r68-score/consumers-final.json`：**identical**，也就是 Codex 是在同一個狀態下跑出這份收據 |
| `build-course-hub.mjs --check` | 0 | `ok: true`，sha `191b5497…` | 無 |
| `podcast/產業地圖/verify.mjs` | 0 | `…FY_PASS chains=6…` | 24 筆，全部 identical |
| `verify-wave-timeline.mjs`／`verify-trade-numberline.mjs`／`verify-course-teaching.mjs`／`verify-valuation.mjs` | 0／0／0／0 | PASS | 5 張 QA 截圖 PNG 的 bytes 不同（渲染結果本來就不固定），已攔下，沒有覆寫 |
| `check:prep-sync` 的 5 步 | 全部 0 | PASS | identical |

**這些 gate 驗不到的範圍**：`check:prep-sync` 裡的 `verify-private-coach.mjs` 自己寫明「historical 90-minute coach only; not current 9/20 preparation」，所以**現行私人講稿不在任何 Podcast gate 的覆蓋範圍內**。

### 4.4 課程 run-all 內另有 2 步是紅的（brief 清單沒列，我補跑的）

| gate（都是 `run-all-checks.mjs` 的步驟） | rc | 最短錯誤 |
|---|---|---|
| `check-current-course-sync.mjs` | 1 | `AssertionError: service routes and ad PDF have an anonymous R125 HTTPS readback` |
| `check-final-checklist.mjs` | 1 | `Error: cannot parse current VM release from R88 HTTPS readback`（`:32`） |
| `check-content-seams.mjs`、`check-shipped-materials.mjs`、`check-source-provenance.mjs`、`check-candidate-board.mjs`、`check-cross-doc-facts.mjs` | 0 | PASS |

我直接拿 gate 的判斷條件去對 manifest 和收據，確認原因：

```
service receipt release_id a3f8caa90bcf == public_release_id 888ab3852239 False     ← check-current-course-sync.mjs:65
vm receipt release_id 888ab3852239 all_http_200 None all_body_equal_local None routes 3 (gate expects 7)   ← :75
```

- 本輪把 `public_release_id` 更新成 `888ab385…`，但服務頁的回讀收據（`2026-09-24-R126/service-http-r126-reread.json`）還是舊 release `a3f8caa9…`，所以 `:65` 必定紅。**這是本輪造成的。**
- 本輪把 `vm_routes_latest_reread_receipt` 改指向 `2026-09-25-map-sync/live-http.json`。這份新收據只有 3 條路由，也沒有 `release`、`rollback_id`、`all_http_200`、`all_body_equal_local` 這幾個欄位，所以 `check-final-checklist.mjs:32` 和 `check-current-course-sync.mjs:75` 都無法通過。R124 的收據這四個欄位都有；R126 的收據也缺 `release` 和 `rollback_id`，所以 final-checklist **可能從 R126 就已經是紅的**。我手上沒有 R126 當時的 manifest（沒有 commit），沒辦法做 A/B，這一點不下定論。
- 這兩個錯誤訊息都來自資料不符，不是寫檔失敗；我也確認這兩支的攔截紀錄是空的，所以不是我的攔截造成的。

### 4.5 版控（跟公開頁是否正確分開算）：沒有變化

self-media HEAD 仍是 `180ee90`（2026-09-25 12:56），而且等於 `origin/feat/ep50-editorial-workflow`，也就是本輪沒有任何 commit。來源鏈上的檔案狀態如下：

- `build-observer.mjs`、`check-direction-scores.mjs`、`r91-q4-audit/`（81 檔）、`r90-observer/`（18 檔）、`derived/`（7 檔）、兩份 9/18 原件、`podcast/產業地圖/verify.mjs`、`2026-09-25-map-sync/` 收據：`??`
- `score-engine.mjs`、`score-view.mjs`、`r72…json`、`build-course-hub.mjs`、`current-materials-manifest.json`、`index.html`：`AM`
- `課堂主稿.json`、`build-course-materials.mjs`、三個分享頁：`MM`

整個工作樹共有 821 個 untracked、414 個只 staged、16 個 `MM`。**影響**：今天能重建，只是因為這一台 Mac 的工作樹裡剛好有這些檔案（磁碟 95%，剩 12 GiB）。換一台機器 clone，66→76 和 after-class `9cbf05c1` 都無法重現。Codex 在 resolution 裡如實寫了「尚未形成可供乾淨 clone 重建的 commit」，這一點我接受。

---

## 5. brief 沒提到的漏點

| ID | 等級 | 邊界 | 內容 | 證據 |
|---|---|---|---|---|
| N1 | **P2** | public 正確性 | §3.2 的 5 處「目前／現行／正式」，外加 gate 是列舉式 | `課堂主稿.json:271,1246,1626,1729,1730`；`verify.mjs:296,299` |
| N2 | **P2** | 重建／驗收 | run-all 有 2 步紅：新收據的格式跟 gate 預期的不同，服務頁回讀沒有跟著新 release 重做 | §4.4 |
| N3 | **P2** | 重建可重現性 | 標準重建會改寫 `奎叔完整備課-2026-09-15.html`（`f8e8cf43`→`7062d50c`）、`分享教材/classroom.html`（`100b2a1b`→`9b76a748`）、`分享教材/source-manifest.json`，之後 manifest 的 `canonical_sha256.classroom／speaker_notes` 就會對不上而轉紅。classroom 的差異只在評分 CSS，來自 `score-view.mjs`（mtime 2026-09-24 00:07，不是本輪）。私人講稿的差異共 37 段，包含同一段 CSS、9/24 的因子缺口顯示改動，以及本輪的「本場（9/16 計分）」改字。「classroom／private 維持凍結」只寫在 `source-manifest.json` 的 `publication_patch` 備註裡，沒有任何建置模式會照這個做 | `canon/skipped-*.log`、`canon/would-write-*` |
| N4 | P3 | 來源收據 | R72 的 TPEx 9 列仍指向被覆寫的快取（`a2d725d0` ≠ 宣告的 `0acbb776`），正確封存原件 `r89-observer/raw/tpex-20260918.json` 已存在；沒有任何 gate 驗這 9 列 | §4.2 |
| N5 | P3 | 公開發布衛生（本輪之前就有） | VM `current/materials/` 裡有 5 個 macOS AppleDouble 檔（`._after-class.html`、`._classroom.html`、`._course-hub.html`、`._pen-market-game.html`、`._招生簡章…pdf`），公開網址回 200、163 bytes、`text/html`。內容只有 `com.apple.provenance` 這個屬性，沒有網址或帳號資訊。日期是 9/19、9/23，本輪的 tar 沒有帶它們，是從 baseline 一路複製下來的 | `vm-readonly.txt`、`http-appledouble-*` |
| N6 | P3（本輪之前就有） | public 路徑 | course-hub「週五收盤重估 · 2026-09-18」卡的深連結落點錯誤：目標在畫面下方 2,515／4,960px，畫面停在台燿 PS 試算器。上一輪的 08 卡是同一個原因；08 卡改連觀察器後，這張卡還是一樣 | `land-mobile390-after_class_html_friday_reprice.png` |
| N7 | P3 | public 標示 | course-hub 頁尾寫「入口版本：2026-09-21（R88）」（`course-hub.html:44`），頁首 pill 寫「R88 教材」（`:19`）；after-class 頁首寫「研究與講稿更新 2026-09-20」（`:1042`）。三頁都在 9/25 重發過，但頁面上看不出來 | `build-course-hub.mjs:91` 讀的是 manifest 的 `updated／local_content_release` |
| N8 | P3 | 內部文件 | roadmap `:134` 的「[20個方向與評分]」仍指向 `after-class.html#all-sector-decisions`（9/16 表），但 course-hub 上同名的 08 卡已經改連觀察器。resolution `:7` 寫南亞「轉 +20、缺 +8、漲 +14」，漏了 Q4 +14，三項加起來是 42，不是 56；`verify.mjs:293` 的 regex 也同樣只驗這三項 | — |
| N9 | P3 | public 敘述 | after-class 版次說明只把分數差異歸給 Q4 和估值，沒有提到南亞四因子補件（+42），所以學員只看 after-class 時，無法解釋南亞為什麼從 10 變成 66 | §3.3 |
| N10 | 觀察 | 建置 | 建置過程中 `research-model-manifest.json` 的 `model_count_note` 會被兩個 sync 來回改寫，最終結果一樣 | `rebuild-skipped-writes.keep.log` |

**四種邊界分開看**：
- **Public 正確性**：數字全對；主要路徑對；N1 的字眼、N6、N7、N9 是瑕疵。
- **重建可重現性**：after-class、觀察器、hub 都能 byte 重現 ✓；classroom 和私人講稿不能（N3）；run-all 紅（N2）。
- **工作樹未 commit**：§4.5，整條來源鏈都不在 HEAD，連新指向的原件也是。
- **登入後的 Podcast 沒有實測**：我只驗了 VM bytes 等於本機 bytes，也驗了無憑證會回 401。登入後的畫面沒有看。本輪 Podcast `index.html` 的 bytes（`0e339478…`）跟上一輪我在本機 http 服務上看過的是同一份，所以上一輪的畫面實測結果仍然適用；但那不是線上登入後的實測。

---

## 6. gate 的鑑別力

- `verify.mjs:280-301` `validateCourseMaterials()` 現在會讀觀察器、after-class、course-hub、原稿和 builder，並在 `:2584` 被呼叫。範圍比上一輪大，這點成立。
- **列舉式，沒有改**（`:296,299`）。現行檔案裡就有 5 筆同類說法沒被擋到（§3.2），這本身就是證據，不需要另外做 mutation。
- **數字寫死，沒有改**（`:291-293`）：聯茂、智邦、南亞的數字和字串都是手寫的；南亞那一條少了 Q4 +14，所以就算差異卡上的「Q4 催化 +14 分」消失，gate 也照樣是綠的。
- `build-observer.mjs:56-62`：說明文字是手寫的，只有智邦有 guard（`:63`）。南亞那句「四因子補上…」如果之後原因變了，不會有任何檢查報錯。
- 課程側的 run-all 沒有被當成這輪的驗收條件，所以 N2 沒被發現。

---

## 7. 三維度分數（這一輪重新評，不沿用舊分）

- **Correctness 9.2**：公開頁上每個分數、名次、歸因都經過引擎重算；VM／HTTP bytes 相同；主要三條路徑的版次區分正確。扣分在 N1：after-class 還有 5 處把 9/16 名單叫成目前、現行或正式，其中 1 處不用點開就看得到，1 處在第 10 卡的落點段內，1 處放在標明 9/18 的表格裡並寫錯優先名次（並列第 3，按 9/18 應為並列第 2）。另外 N9、N7 是敘述上的小缺。
- **Regression safety 7.5**：after-class 和觀察器都能從來源 byte 重現，這是本輪最大的進步。但 run-all 有 2 步紅（N2，至少有一步是本輪造成的）；標準重建會改寫 classroom 和私人講稿，接著讓 manifest 轉紅（N3）；TPEx 收據指錯（N4）；新指向的原件和整條來源鏈都只存在工作樹裡（§4.5）。
- **Coverage 8.0**：gate 的讀取範圍擴大到 hub 和原稿；觀察器差異卡由引擎推導。但 gate 還是列舉式、數字寫死；沒有 gate 驗 TPEx 原件；Podcast gate 不涵蓋現行私人講稿；這輪的驗收清單沒有納入 run-all。

**達到 10/10 的條件**（照順序）：
1. 改原稿 `課堂主稿.json:271,1246,1626,1729,1730`，把「目前／現行／正式」改成帶 9/16 的說法。`:1246` 緯創那一列要說清楚「9/16 計分 54 分，優先名單並列第 3」，因為那張表是 9/18 的。重建後斷言 after-class 等於重建結果，再只發布 after-class。
2. `verify.mjs:296,299` 改成正規化的結構檢查：在 after-class 和原稿裡，凡是「目前｜現在｜現行｜最新｜正式」後面 N 個字內出現「優先｜並列第｜研究總分」，同一句就必須帶「9/16」或「本場」。先拿現行檔案跑一次，確認會抓到這 5 筆（紅），修完再轉綠。
3. 補一份 7 條路由的 VM 回讀和服務頁回讀，格式要包含 `release／release_id／rollback_id／all_http_200／all_body_equal_local`，然後**完整跑一次 `run-all-checks.mjs`**，不要只跑 3 支。
4. classroom 和私人講稿二選一：要嘛重建並重新發布（VM 加 Artifact），要嘛讓 builder 真的遵守凍結（例如 deck 和 private 固定用當時版本的 `score-view`，或讓標準模式跳過凍結的輸出），讓標準重建不再產生差異。無論選哪一個，都寫進 manifest 的 known findings。
5. R72 的 TPEx 路徑改指 `r89-observer/raw/tpex-20260918.json`，並讓 `validateRepricePriceEvidence` 對**每一列**的 `new_primary` 都驗雜湊。
6. S5：另開一支獨立的 commit，把來源鏈送進 self-media（含兩份 9/18 原件）。
7. N5：下一次發布時清掉 `._*`，tar 加上 `COPYFILE_DISABLE=1`。N6：深連結落點另開 ticket。

---

## 8. 沒驗的

- 登入後的 `/podcast-cron/industry-map/`：沒有憑證，也沒有嘗試任何憑證。
- 我沒有跑完整的 `run-all-checks.mjs`。它的第一步會以標準模式改寫檔案，攔截之後，後面各步看到的就不是建置後的狀態，結果沒有意義。所以我改成逐支跑相關步驟，並用標準模式加攔截，直接觀察它會改寫哪些檔案。
- check-final-checklist 在本輪之前是否已經是紅的：沒辦法 A/B（見 §4.4）。
- 900／1024 等中間寬度沒有量。

---

## done / changed files / risks / next best step / 我反駁 Codex 的地方

**done**：
- 讀了上一輪的審核、resolution 和 brief。
- 用 repo 引擎重算 20 方向，課堂版和觀察器兩版都算，20 列全部對帳相符。
- 攔截寫檔條件下，以 `--out` 模式和標準模式各重建一次 after-class；另外重建觀察器。三者都跟已發布的 bytes 相同，並拿到標準模式會改寫 classroom、私人講稿、source-manifest 的直接證據。
- 核對兩份 9/18 原件和兩份被覆寫快取的 SHA、mtime、body date 與價格。
- 攔截寫檔條件下跑了 3 支指定 gate、Podcast 全鏈 10 步、7 支 run-all 課程 gate，其中 2 支紅。
- 唯讀 SSH 核對兩個 release 的 symlink 和 hash；不帶憑證用 HTTP 讀了 4 頁，外加 Podcast 401 與 3 個 AppleDouble 檔。
- 用 Playwright 在公開網址點過 6 張卡，手機、桌機各一次，截圖都看過；另外實測殘留字句的可見性。
- 拿 gate 自己的 regex 對現行檔案，證明它是列舉式。

**changed files**：受審檔案都沒動。只新增了本報告 `.tmp/industry-map-public-sync-20260925/claude-postfix-review.md`，以及證據夾 `.tmp/industry-map-public-sync-20260925/claude-postfix-evidence/`（約 20 MB：腳本、log、截圖、重建輸出）。`claude-postfix-review.stdout.log` 是派工端建的，不是我建的。

**risks**：
1. 學員在課後延伸段不用點開就會讀到「目前研究優先是聯茂66分、智邦56分」，觀察器卻說「目前」是聯茂 76／緯創 54／光聖 54（N1）。
2. 下一輪只要照 runbook 跑 run-all：第一步就會改寫 classroom 和私人講稿，接著 manifest、course-sync、final-checklist 都會紅，而且紅的原因跟那一輪要做的事無關（N2、N3）。
3. 9/18 TPEx 原件的收據已經失真，而同一個快取目錄還會再被重抓（N4）。
4. 整條來源鏈和兩份 9/18 原件都只存在一台磁碟 95% 的 Mac 工作樹裡（§4.5）。

**next best step**：先做 §7 的第 1、2 步：改原稿 5 處、gate 改成正規化，然後重建並只發布 after-class。接著做第 3 步：補齊 7 條路由和服務頁的回讀，完整跑一次 run-all。第 4 步 classroom／私人講稿的處理方式要先決定，再動手。第 5、6 步可以並行，但各自是獨立的 commit。

**我反駁 Codex 的地方**：
1. **「課後講義把 9/16 名單稱為『本場（9/16 計分）』」只做了一部分。** after-class 和原稿仍各有 5 處用「目前／現行／正式」。最明顯的是 `課堂主稿.json:1730`：同一個字串裡改掉了「未進目前優先名單」，卻留下開頭的「目前研究優先是聯茂66分、智邦56分」。這說明改法是逐字取代，不是按意思掃過。而你自己的 gate 就禁止「目前優先」，這些句子只是中間多插了兩個字。
2. **「check-manifest-provenance（15 項）…均 PASS」是真的，但這不代表課程驗收是綠的。** 你把 manifest 改指向一份新收據，那份收據只有 3 條路由，也缺 `release／rollback_id／all_http_200／all_body_equal_local`；`public_release_id` 更新了，服務頁回讀卻沒有重做。結果 `check-current-course-sync.mjs` 和 `check-final-checklist.mjs` 這兩個 run-all 步驟都是紅的，你列的 gate 清單裡沒有它們。
3. **「當天簡報和私人講稿維持原樣」描述的是磁碟上目前的狀態，不是一個被保護的狀態。** 同一份原稿現在會產生不同的 classroom（`9b76a748`）和私人講稿（`7062d50c`），下一次標準重建就會把它們覆寫掉。classroom 的差異在本輪之前就存在（9/24 的 score-view），但 resolution 只寫了 after-class 可以重建，沒有揭露另外兩份無法重建。
4. **「9/18 原始資料改指向…雜湊相符的不可變封存檔」只對 TWSE 成立。** 同一份 R72 裡 9 檔上櫃股仍指向今天 13:19 被覆寫的 `tpexq_20260918.json`（`a2d725d0` ≠ `0acbb776`），而正確的封存原件 `r89-observer/raw/tpex-20260918.json` 就在同一個資料夾。「不可變」也言過其實：兩份封存檔都是 untracked。
5. **resolution 裡南亞的歸因少了一項**（「轉 +20、缺 +8、漲 +14」加起來是 42，不是 56，漏了 Q4 +14），`verify.mjs:293` 也一樣。觀察器頁面本身是對的，錯的是內部敘述和 gate。
6. 我接受的部分：after-class 已經能從原稿 byte 重建（我獨立重建了兩種模式，都驗證過）；觀察器的差異卡已由引擎推導，而且加總對得上；入口頁 08 卡改得正確；VM 和 HTTP 回讀如實；resolution 沒有宣稱互審 10/10，也沒有宣稱已 commit，這兩點都是誠實的。
