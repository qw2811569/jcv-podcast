# Claude 第二輪獨立複驗

複驗對象：`docs/self-media/podcast/產業地圖/` 全部檔案 + `ep51/editorial-debate.md`。
複驗日：`2026-09-01(Tue)`。第一輪：`claude-review.md`；修正紀錄：`review-resolution.md`（本檔不採信該檔任何宣稱，逐條自己驗）。

## 判決

**READY**

原審 B1–B8 全部消除，而且每一條都有一支我實測會變紅的 gate 釘住。六堂各 55 分鐘的時間表在檔案裡可加總驗算，練習冊有六題可算的數字、worked example 與遷移題，虛構數字全部標示。本機 verifier 在輸入完全相同的兩次連跑中產出 byte-identical 的六張截圖。**blockers: 0**。

---

## 執行揭露（先講我動過什麼）

- 我在真實工作樹上跑了 6 次 `node verify.mjs`。它會重寫 `qa/*.png`；除此之外我沒有修改 `產業地圖/` 內任何檔案。
- 我另外跑過一支唯讀 Playwright 探針（讀 `index.html`、切投影模式、量 `.evidence-state` 的 computed style），輸出只寫到 `/tmp`，跑完即刪。
- 校準用的 mutation 測試在 `docs/self-media/podcast/recheck-sandbox.tmp/`（`.gitignore` 的 `*.tmp` 涵蓋）跑，共 15 次，跑完已刪除；真實工作樹未被 mutate。
- **複驗期間這棵樹仍在被編輯**（`14:44:24` 改 CSS 與 verify、`14:48:25` 改 `ai-server.json`／`hbm.json` 的 source title、`14:50:01` 重建 bundle）。我等到檔案簽章連續 3 次輪詢不變（`14:51:36 SETTLED`）才下判決。本檔所有判定都錨在下面這個快照，不是錨在「我讀過的某一版」。

### 判決錨定的快照

| 項目 | 值 |
|---|---|
| 非 `qa/` 檔案集合簽章 | `6a60c4d0803e2aa7279447a0a015fe5efe7d8fa06a8c65a6add541cd1ef860c3` |
| `data_sha256` | `74ad51aca6a298cd5f31818c102578092a12252e98de7c6d0220f61c26b1110b` |
| verifier 結果 | `VERIFY_PASS chains=6 viewports=desktop,tablet,mobile,classroom` |

---

## B1–B8 對照表

每一列的「mutation 校準」是我把修正**還原回原審描述的壞狀態**之後實測到的紅字原文。沒有這一欄，PASS 只代表「現在的值對」，不代表「錯了會被抓到」。

| # | 判定 | 現況錨點 | mutation 校準（把修法還原 → 實測紅字） |
|---|---|---|---|
| **B1** GPU 無實物流、採購被標成 demand | **PASS** | `data/chains/ai-server.json:44` 新增 `end-user-demand` 節點；`:53` 才是 `demand`；`:54` 雲端商採購改 `purchase`（新 edge kind，`data/overview.json:16` 有圖例、`data/chain.schema.json:112` 有 enum）；`:56` 新增 `accelerator-platform → odm-jdm` 的 `physical`，GPU 真的走進機櫃 | 把 `:54` 改回 `demand` → `ai-server: required purchase edge cloud-buyer->accelerator-platform` |
| **B2** 總圖把上課順序畫成依賴方向且方向相反 | **PASS** | `.ecosystem-rail` 已刪除。`index.html:106` 改成 `.topology-axis`，四欄文字 `上游能力／材料 → 封裝整合 → 系統交付 → 新增電力需求`；`assets/industry-map.css:426-431` 用 `grid-column` 把〔2 奈米／HBM／PCB・CCL〕→〔先進封裝〕→〔AI 伺服器〕→〔重電〕排成真實依賴，課程序號降為角落徽章（`industry-map.js:49`）。區塊標題改為 `DEPENDENCY TOPOLOGY · 課程序號不代表流向`（`css:394-395`）。這正是原審建議的第一方案 | 把 `css:429` 的 `two-nanometer` 移到第 4 欄 → `desktop topology: N2 must sit upstream of packaging`（gate 讀的是 Playwright 量到的 boundingBox x 座標，不是 class name） |
| **B3** 股價引擎砍掉政策／CapEx、估值籌碼與基本面拉平 | **PASS** | `data/overview.json:33-40` 是六個 `fundamental_drivers`（含 `:39` `policy-capex`）、`:41` `receipt_bridge`、`:42-46` 三個 `price_layer`（含 `:43` `expectation-gap`）。UI 分兩列渲染並夾一條收據帶（`index.html:146-154`、`industry-map.js:352-356`）。與 `editorial-debate.md` 已簽的六引擎＋三層裁決逐字一致 | 把 `policy-capex` 換掉 → `fundamental engines must preserve the signed six-engine framework` |
| **B4** 投影模式證據標籤停在 9–10px | **PASS** | `css:967-979` 補齊四類標籤放大：`.evidence-state`／`.claim-meta`／`.teaching-badge` 15px、`.status-row span`／`.block-label`／flow 標籤 14px、example／glossary／clock 15px。`verify.mjs:364-367` 逐一量 computed font-size 並要求 ≥14 | 只把 `.claim-meta` 拆出來改回 9px → `classroom: .claim-meta too small 9px`；只把 `.status-row span` 移出放大群組 → `classroom: .status-row span too small 10px`。**四個 selector 各自有牙，不是靠同一條規則連坐** |
| **B5** SoIC 與 CoWoS 被畫成互不相干的平行分支 | **PASS** | `advanced-packaging.json:56` 新增 `soic-path → cowos-path` 的 `physical`，label 明寫「可再進，非必經／非二選一」；`:58` 保留 SoIC 獨立匯入。學習目標 `:65` 改寫成同一句話。原審順帶提的 `substrate-test` 也已拆成 `:49` `ic-substrate` 與 `:50` `final-test`（付款者分別是封裝廠／晶片客戶 vs 晶片客戶／封裝客戶） | 刪掉 `:56` → `advanced-packaging: required physical edge soic-path->cowos-path` |
| **B6** IC 載板跨兩堂重複計算、且被路由到伺服器 | **PASS** | `overview.json:24` 新增 `pcb-ccl → advanced-packaging`；`:25` 的系統板 label 明寫「不含已在封裝層計入的 IC 載板」。兩堂的節點互指同一經濟層（`advanced-packaging.json:49`、`pcb-ccl.json:55`）。`index.html:116` 的 COUNT ONCE 清單補上「IC 載板」並加一句「在封裝課與 PCB 課是同一層，只能記一次」 | 刪掉 `overview.json:24` → `global graph: IC substrate must enter advanced packaging`；另有 `verify.mjs` 在瀏覽器端比對 COUNT ONCE 文字 |
| **B7** 「閥件」零來源；「廠務」範圍縮小被標成 verified fact | **PASS** | 全 repo `grep -rn 閥件` 只命中 `claude-review.md` 與 `review-resolution.md`（都是在描述這個修正），資料檔與 generated bundle 為零。`two-nanometer.json:44` 的 fact 改成只重述年報兩句原文並標明「年報未揭露具名 2nm 廠區、訂單或節點營收」；廣義廠務映射移到 `:52` 的 `inference`。`:130` 的角色卡維持 `mapping-pending` | 把「閥件」加回角色卡 → `大甲 role must not add an unaudited valve product`；另有全鏈 ticker 掃描（原審 I-5）與年報 URL／標題／發布日釘死（`verify.mjs:209-224`） |
| **B8a** 兩條 fact 的日期無來源可對應 | **PASS** | 台電那條改用有發布日的公告承載：`heavy-electrical.json:29` `as_of` 2022-09-15 ＝ 新來源 `taipower-resilience-launch` 的 `published_on`；Nittobo 兩條 `as_of` 改為 2025-09-30 ＝ `nittobo-ir-2025` 的發布日。我逐條重算：**14 條 fact claim 全部的 `as_of` 都等於某個被引來源的發布日，走 accessed_on 退路的有 0 條**。UI 也跟著誠實化——`industry-map.js:99-101` 會依實際情形印「來源發布／查閱截至／推論截至」 | 把台電那條 `as_of` 改回今天 → `heavy-electrical.grid-taipower-resilience: fact as_of must match a cited publication date` |
| **B8b** 四種會計年度混用不換算 | **PASS** | `ai-server.json:20`（FY2027 Q2＝日曆 2026 年 4–7 月，季末 2026-07-26）、`:28`（FY2028＝日曆 2027-02 至 2028-01）、`hbm.json:20`（FY2026 Q3＝日曆 2026 年 3–5 月）、`pcb-ccl.json:20`（Nittobo FY2026 Q4，並把會計年度區間 2026-04-01 至 2027-03-31 寫進句子）。Nittobo 那條也照原審要求改寫成「這是公司預告，不是已投產事實」。來源標題已還原為官方原文（`verify.mjs:210-214` 釘死），換算改放在 claim 內文——這比原審建議的做法更乾淨 | 拿掉 `hbm.json:20` 的日曆括號 → `hbm.hbm-micron-hbm4: fiscal year must include calendar-period translation` |

補一則原審的「順帶」也落地了：`ep51/research-codex.md:28` 引用的來源包已從不存在的 `.tmp/` 路徑改成 `../產業地圖/sources/source-packet.generated.md`（原審 I-11）。

---

## 55 分鐘與練習冊判定

**55 分鐘：PASS（可加總驗算，不是宣稱）**

六個模組都有 `**時間：55 分鐘**`，且各有 7 列時間表。我用程式重算每一列的區間：

| 模組 | 列數 | 涵蓋 | 分鐘加總 |
|---|---|---|---|
| 1–6（全部） | 7 | 0–55 | 55 |

六堂都是首列從 0 起、末列到 55、相鄰列首尾相接、總和 55。`verify.mjs:79-89` 把這四件事都寫成斷言。校準：把模組一的 `44–51` 改成 `44–50` → `course module 1: timing gap or overlap`；把模組三的宣告改成 40 分鐘 → `course module 3: 55-minute declaration`。

原審 I-7 說的「55 分鐘靠老師存量知識撐」已經被 `worksheets.md` 補上：模組一 34–44 分是 COUNT ONCE 小組計算、44–51 分是遷移題、51–55 分是 worked example 講評，三段都有對應的練習冊素材，不是留白。

**練習冊：PASS（我把每一題的數字重算過一遍）**

| 模組 | 我獨立重算 | 結果 |
|---|---|---|
| 一 | `100+16+6+5+7=134`；最終採購口徑應為 100 | 對 |
| 二 | `100×85%×80%=68`、`30×50%×60%=9`、`77/68-1=13.235%`（檔案寫「約 13.2%」）、名目 `130/100-1=30%`、營收指數 `8085/6800-1=18.897%`（寫「約 18.9%」） | 對 |
| 三 | 毛利 `60000-48000=12000`(20.0%)、`78750-52000=26750`(33.97%，寫「約 34.0%」)；數量效應 15,000＋價格效應 3,750＝18,750＝兩期營收差 | 對 |
| 四 | 基準 `2000/90%=2222`、營收 200,000、成本 155,540、毛利率 22.23%；升級 `2200/82%=2683`、營收 286,000、成本 209,274、毛利率 26.83%；ASP 降到 112 → 營收 246,400、毛利 37,126、毛利率 15.07% | 對 |
| 五 | 期末 backlog `120+60-30-5=145`、B2B `60/30=2.0`、排程差 `45-35=10`、毛利 6（20%）、營收與收現差 12 | 對 |
| 六 | `300→60→6→×40%=2.4`；分期 `0.7+1.2+0.5=2.4` | 對 |

虛構數字標示：全域警語在 `worksheets.md:3`，六個模組各自另有節內警語與「教學假設，非真實公司」字樣，`verify.mjs:91-95` 逐模組斷言警語、worked example 與可遷移練習三者都在。校準：把模組五的 `### Worked example（教師講評版）` 改名 → `worksheet module 5: worked example`；把模組三的警語**全部**移除 → `worksheet module 3: hypothetical-data warning`。

---

## 最新 verifier 與視覺 QA 證據

**verifier**（在檔案簽章確認未變的前提下連跑兩次）：

```
VERIFY_PASS chains=6 data_sha256=74ad51aca6a298cd5f31818c102578092a12252e98de7c6d0220f61c26b1110b viewports=desktop,tablet,mobile,classroom
```

**截圖可重現性（原審 I-1）：已修，而且我用差異式證據驗過。** 我先算出「非 qa 檔案集合簽章」，跑一次 verify，再算一次簽章，確認**兩次跑之間輸入完全沒變**，然後比對六張 PNG：

```
INPUTS_UNCHANGED_BETWEEN_RUNS
SCREENSHOTS_BYTE_IDENTICAL_ACROSS_RUNS
```

反向也成立：先前 CSS 只改了投影模式的字級，重跑後**只有 `classroom.png` 的 hash 變**，其餘五張不動；source title 改動後**只有 `desktop.png` 變**。截圖是內容決定的，不是隨機的。`verify.mjs:292` 的 `document.fonts.ready` 與 `:353` 的雙 `requestAnimationFrame` 取代了原本的固定 `waitForTimeout`。

最新六張 PNG 的 SHA-256：

```
a08db1ad97654bfe32d8e85fd09a9aeb19b039bc3bd7cdd9846223852ef0c897  qa/classroom.png
f4619559434fd4667f7080410df60092de610b01075ed2c8022c8898be6df260  qa/desktop-panel.png
3fd1b19c551c3d84d1c114821cdcad307d6a69ac2caeb63dcf1285062a438460  qa/desktop.png
2670bca8a318f874d0f95703b8ab368a35d6f28a532653d4be92d5d7977f4bc4  qa/mobile-panel.png
a608ad8c7e36e99d625bef0798a29a36a06cf3818499c51e35af695d334b9624  qa/mobile.png
1a4d1775873ee39b8b9838fabd84702683e9e62acd1c618e9509fa6b36735443  qa/tablet.png
```

**用眼睛看過的部分：**

- `qa/desktop.png`（放大總圖區）：四欄拓樸與軸線文字對得上，六張卡的課程序號徽章（`06 / N2`、`03 / MEM`、`04 / BOARD`、`02 / PKG`、`01 / RACK`、`05 / GRID`）與欄位分開，讀不出「由左到右＝依賴方向」的錯誤訊息。往下的關係帳八條 edge 各自標了類型、起點、終點與文字。股價引擎區確認是「基本面六引擎 → 黃色收據帶 → 股價反應三變數」三層。
- `qa/classroom.png`：`截至 2026-09-01(Tue)`、`REVIEWED`、`非股價排行`、`產能缺口由龍頭公司直接證實` 這一整列在 1366×768 下清楚可讀，不再是一條細字。
- `qa/mobile-panel.png`：390px 下狀態列自動換行、無水平溢位、標題與內文層級清楚。
- **`qa/classroom.png` 只拍到第一屏，拍不到大甲那張卡**。所以「待驗映射」在投影下可讀這件事，我另外用唯讀探針切到第六堂實測：chip 文字 `待驗映射`、`font-size: 15px`、`color: rgb(240, 217, 90)`，並截下整張卡目視——角色文字、caveat、chip 三者都在，沒有「閥件」。這一點的權威證據是 `verify.mjs:364-367` 的 computed-style 斷言，不是那張 PNG。

---

## 仍存在，但不阻擋 owner 使用的界線

這幾條我認為 owner 應該知道，但沒有一條會讓學員被教錯、來源被引錯，或讓資料誠實機制失效。

1. **verifier 沒有接上任何會自動跑的東西。** `docs/self-media/package.json:21` 有 `check:industry-map`，但它不在 `verify:research` 鏈裡、也不在 `test` 裡；目前唯一的觸發點是 `ep51/rundown.md:75` 的人工勾選框。它是**可重跑的本機檢查，不是 CI，也不是 release gate**——`review-resolution.md:33` 自己也是這樣寫的，沒有誇大。開課前要靠人記得跑。
2. **整個 `產業地圖/` 目錄仍未進版控**（`git status` 顯示 `??`，`git ls-files` 為空）。所有 gate 在作者這台機器都會過，換一個 clone 什麼都沒有。依本輪授權範圍這不算 blocker，但這份母版目前只活在這棵工作樹上。
3. **練習冊警語的 gate 是「每個模組至少一句」，不是「每一張虛構表格旁邊都有」。** 實測：模組三有兩處警語，移除其中一處仍全綠，兩處都移除才變紅。目前六個模組的實際標示密度遠高於這個門檻，但 gate 本身只擋到「整個模組完全沒標」。
4. **總圖的欄位排列是 CSS 硬寫的五組 x 座標比較，不是從 `global_edges` 推導出來的。** 若之後新增一條跨鏈邊與欄位擺放矛盾，這條 gate 看不到。另外 ≤1080px 時欄位會塌成課程順序，此時區塊標題會自動換成 `COURSE MODULES · 有向關係見下方`（`css:986`）——設計是對的，但這個換字沒有被斷言，未來改版可能靜默失去。
5. **Nittobo 的 FY→日曆換算依賴「日本會計年度以起始年命名」這個慣例。** 我另外查了第三方報導交叉核對：Nittobo 2025 年 8 月宣布擴產，2025 年 11 月的說法是 FY2026 產能較當時本會計年度高 10–20%、FY2027 翻倍——這代表在 2025 年 11 月時 FY2026 尚未開始，與教材寫的「FY2026＝2026-04-01 至 2027-03-31」一致。教材把會計年度區間直接寫進句子裡，學員可以自己驗算，這個處理是誠實的。但材料本身只引 Integrated Report，讀者無法只從被引來源確認命名慣例。
6. **`data/chains/*.json` 每條鏈仍只有 3 條學習目標，第 4 條在課綱與練習冊裡。** `course-plan.md:26` 明講第 4 條是「能動手完成」的實作驗收，由 `worksheets.md` 承載（模組一的第 4 條就是 `course-plan.md:120` 的重複計算題）。這是把原審 I-6 用拆分而非補欄位的方式解掉，說得通；但投影出去的頁面上只會看到三條。
7. **`overview.json` 仍沒有 `two-nanometer → hbm`（base die 由 foundry 製造）這條跨鏈邊**（原審 I-13）。原審把它列為建議而非 blocker，我同意——但「同一家 foundry 同時吃 HBM 與 AI 晶片產能」這個瓶頸論述目前在圖上沒有錨點。
8. **FY gate 只要求 claim 全文出現「日曆」二字，不要求在同一句。** 目前四條 FY claim 都寫在同一句，沒問題；但一條長 claim 若在別處提到日曆，就能繞過。
9. **fact 日期 gate 有一條退路：所有被引來源都沒有 `published_on` 時，改比 `accessed_on`。** 我逐條掃過，目前 14 條 fact 沒有任何一條走這條退路，所以現在沒有實害；但這條路存在，未來新增只引無日期文件的 fact 時，會用查閱日當事實日期。

---

## 最終 sign-off

| 項目 | 結果 |
|---|---|
| 原審 B1–B8 | 8/8 PASS，每條都有實測會變紅的 gate |
| 55 分鐘 | PASS（六堂各 55 分鐘，時間表可加總驗算） |
| 練習冊 | PASS（六題數字我全部重算，全對；虛構標示到位） |
| 最新 verifier | `VERIFY_PASS` · `data_sha256=74ad51ac…` |
| 截圖可重現 | PASS（輸入證明未變的兩次連跑 byte-identical） |
| mutation 校準 | 15 次，14 次殺掉並回報預期的那條斷言；1 次（練習冊警語移除其一）存活，已列為界線第 3 條 |

**blockers: 0**

本輪判斷的是本機課程母版能否交給 owner 使用。可以。剩下的都是「機制邊界」與「交付與版控」層級的事，不影響第一堂開得成、也不影響資料誠實機制在課堂上仍然生效。
