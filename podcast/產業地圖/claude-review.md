# Claude 線下課敵意審查

審查對象：`docs/self-media/podcast/產業地圖/` 全部檔案 + `ep51/research-codex.md` + `ep51/research-claude.md`（另讀 `ep51/editorial-debate.md`，因為它是本題目已簽的編輯裁決，不能繞過）。
審查日：`2026-09-01(Tue)`。

**執行揭露**：我跑過一次 `node verify.mjs`（結果 `VERIFY_PASS chains=6 data_sha256=2b1c4cc7…`），它會順手重建 `assets/industry-data.generated.js` 並重拍 `qa/*.png`。bundle hash 與原本相同，但六張 PNG 有五張大小變了（例：`desktop-panel.png` 169882 → 205990 bytes、`tablet.png` 144077 → 107653 bytes，只有 `classroom.png` 115614 不變）。原始檔已被覆蓋，我無法再回頭分辨這是「原本的 QA 圖已經過期」還是「重拍本身不可重現」——兩種都要修，見 I-1。這超出了「只寫 claude-review.md」的授權範圍，是我的疏失。

---

## 判決

**READY WITH FIXES**

框架、資料誠實機制與大甲的處理是真的好，不需要重做。但目前狀態不能直接開課：第一堂的錢流圖把最大那筆付款畫錯類型、總圖的視覺方向與真實依賴相反、股價引擎與已簽的編輯裁決衝突。這三件事學員在前 15 分鐘就會看到。B1–B3 沒修完不要開課；B4–B8 可以在開課前一輪補完。

---

## Blockers

### B1 · 模組一沒有畫出 GPU 的實物流，還把最大那筆付款標成「終端需求」

`data/chains/ai-server.json:52-56`

五條 edge 裡只有兩條 `physical`（`odm-jdm → rack-integration`、`rack-integration → data-center`）。也就是說：整條鏈最貴的東西——加速器本身——從來沒有實物流進系統，圖上它只透過 `specification` 存在。

更嚴重的是 line 52 把 `cloud-buyer → accelerator-platform` 標成 `edge_kind: "demand"`，label 卻寫「下平台訂單」。依 `data/overview.json:17` 的圖例，`demand` 的定義是「終端投資創造新增需求」。但雲端商向 NVIDIA 下單買 GPU 是一筆**直接採購**，是這條鏈上最大的一筆現金交易；同一個檔案的 `teaching.economics.buyer`（`ai-server.json:70`）也把雲端商列為直接買方。第一堂的核心是「分清直接付款者與最終需求」（`course-plan.md:15-22`），而第一堂的圖示範了相反的分法。

修法：
- line 52 改 `edge_kind: "physical"`（或新增一個 `purchase` 類型，但那要同步改 `chain.schema.json:112`、`overview.json:14-18` 與 `industry-map.js:16-20`，成本較高，先用 `physical`）。
- 新增 `{ "from": "accelerator-platform", "to": "odm-jdm", "edge_kind": "physical", "label": "加速器模組交付組裝（客戶指定料或由平台商供料）" }`，讓 GPU 真的走進機櫃。
- 若要保留「終端需求」這一層，另加 `end-user` 節點指向 `cloud-buyer`，而不是把 CSP 自己的採購行為叫成終端需求。

### B2 · 總圖的「GLOBAL DEPENDENCY RAIL」把課程順序畫成依賴方向，而且方向相反

`index.html:106` + `assets/industry-map.css:404-421`

`.ecosystem-rail` 是一條橫貫的線加三個固定位置的方點（`left: 16% / 49% / 82%`，`css:419-421`），畫在六個 chain 按鈕後面，區塊標題是 `GLOBAL DEPENDENCY RAIL`。六個按鈕依 `series_order` 由左到右排：AI 伺服器 → 先進封裝 → HBM → PCB／CCL → 重電 → 2 奈米。

學員讀到的是「依賴由左往右流」。真實實物流是反的：2 奈米 → 先進封裝 → AI 伺服器（`overview.json:20-22` 自己寫得很清楚）。整張圖唯一的圖像元素，教的方向和它正下方的文字帳完全相反。這正是 `DESIGN.md:28`「產業鏈是有向網路，不用假箭頭把分支畫成直線」要擋的東西，結果被自己的裝飾線穿過。

修法（三選一，我建議第一個）：
1. 刪掉 `.ecosystem-rail`，把六個節點依真實依賴分三欄排：〔2 奈米 / HBM / PCB・CCL〕→〔先進封裝〕→〔AI 伺服器〕→〔重電・電網〕，課程序號 `01–06` 保留成角落徽章。這樣「上課順序」和「錢流方向」在同一張圖上就是兩個獨立的視覺變數。
2. 若要保留一維排列，把標題改成 `COURSE ORDER / 上課順序（不是依賴方向）`，並把 rail 換成虛線 + 明文標註。
3. 最省事但最弱：rail 加 `aria-hidden` 已有，再加一行圖說「這條線是上課順序，實物流方向見下方關係表」。

另外 `.ecosystem-rail span` 那三個點不對應任何資料（`css:419-421` 是寫死的百分比），在一張叫 dependency 的圖上放三個沒有語意的標記，是純粹的誤導成本。

### B3 · 股價引擎砍掉「政策／CapEx」，並把估值、籌碼和五個基本面引擎拉平成同一排

`data/overview.json:31-39`、渲染於 `index.html:142-148`

`price_framework.drivers` 是 7 個平行項目：量、價、組合、市占、稼動、估值、籌碼。渲染成一排 `role="tablist"` 的按鈕，視覺上完全等權。

但 `course-plan.md:46-55` 明文分三層：六個**基本面引擎**（量／價／規格 mix／市占資格／稼動良率成本／**政策 CapEx**）→ 財報是這些假設的**收據** → 再加三個**股價層變數**（預期差、估值重估、籌碼）。`ep51/editorial-debate.md:31` 的編輯裁決又原文保留了同一套分層。

實際出貨的頁面：**「政策／資本支出」整個不見了**（重電那一整堂的主引擎就是它，見 `heavy-electrical.json:99`），而估值與籌碼被放進和「量」「價」同一排。學員學到的是「估值和出貨量是同一種東西」，這會直接教壞後面每一堂的判讀。

修法：`drivers` 改成兩組並在 UI 分兩列渲染。
```json
"fundamental_drivers": [ volume, price, mix, share, utilization, { "id": "policy-capex", "label": "政策／CapEx", "question": "長週期建設或平台換代是否創造新增需求？追到合約與訂單了嗎？" } ],
"price_layer": [ { "id": "expectation-gap", "label": "預期差", ... }, valuation, positioning ]
```
中間插一條「財報＝收據，不是第七個上漲理由」的分隔帶（`course-plan.md:55` 已有這句原文，直接用）。`price_framework.formula` 目前寫「三層」但 UI 只給一層，也一併對齊。

補一句：`預期差` 現在連 driver 都不是，但 `editorial-debate.md:31` 和 `research-claude.md:23` 都把它列為主要遺漏項。少了它，`wave.priced_in_question` 每條鏈都在問「已反映多少」，卻沒有對應的引擎詞彙。

### B4 · 證據等級標籤在投影模式沒有放大，教室後排看不到「待驗映射」

`assets/industry-map.css:774`（`.evidence-state { font: 700 9px/1 var(--mono) }`）、`:612`（`.claim-meta` 9px）、`:681`（`.teaching-badge` 9px）、`:570`（`.status-row span` 10px）、`:584`（`.block-label` 10px）、`:637`（`.flow-node > span` 9px）

`css:943-952` 的投影模式覆寫只放大了：panel 標題、kicker、`overview-grid p`、`learning-block li`、`claim-card p`、`economics-grid p`、`wave-row p`、`flow-node h5/p`。**所有標籤類文字一個都沒動。**

實際後果，逐條對照 `DESIGN.md` 自己的安全選擇：
- `DESIGN.md:44`「公司角色卡顯示『角色已驗』或『待驗映射』，不能以色彩單獨表達」→ 文字有，但在 1366×768 投影上是 9px。從教室後排看，那個 chip 只剩下顏色（`css:775` 給 pending 換成 `--yellow`）。**整個 mapping-pending 誠實機制，在它唯一該生效的場合退化成色彩編碼。**
- `DESIGN.md:43`「事實與有界推論分開」→ 內文放大到 16px，但那顆寫著「已查事實／有界推論」的標籤（`industry-map.js:95`）是 9px。學員看得到句子，看不到它是事實還是推論。
- `DESIGN.md:42`「所有有日期主張顯示完整 `YYYY-MM-DD(weekday)`」→ `status-row` 的「截至 2026-09-01(Tue)」是 10px。已在 `qa/classroom.png` 目視確認，那一列 chip 在 1366 寬下就是一條看不清的細字。

修法：在 `css:952` 之後補
```css
body.classroom-mode .evidence-state,
body.classroom-mode .claim-meta,
body.classroom-mode .teaching-badge { font-size: 15px; }
body.classroom-mode .status-row span,
body.classroom-mode .block-label { font-size: 13px; letter-spacing: .1em; }
body.classroom-mode .example-card p,
body.classroom-mode .example-card small,
body.classroom-mode .glossary-card p,
body.classroom-mode .clock-card p { font-size: 15px; }
```
然後在 `verify.mjs` 的 classroom 區段（`:198-211`）加一條有牙的斷言，不要只驗 class name：
```js
const px = await page.locator('.evidence-state').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
assert.ok(px >= 14, `classroom: evidence-state too small ${px}px`)
```
（把 `css` 那行改回 9px 要能讓這條變紅，才算裝上牙。）

### B5 · SoIC 與 CoWoS 被畫成兩條平行分支，缺少 SoIC → CoWoS 這條真實路徑

`data/chains/advanced-packaging.json:51-57`

現況：`compute-dies → cowos-path`、`compute-dies → soic-path`、兩者各自 → `package-platform`。line 56 的 label 寫「3D 路徑可再與 2.5D 結合」，但**沒有任何 edge 表達這件事**。

真實拓樸是有序的：SoIC 先把晶粒垂直鍵合成一個堆疊體，那個堆疊體再當成一顆「die」放上 CoWoS 的 interposer 與 HBM 並排（AMD MI300、TSMC 自家 SoIC-on-CoWoS 都是這樣）。所以 SoIC 是 CoWoS 的**上游輸入**，不是它的**兄弟**。目前這張圖會教出「2.5D 和 3D 是二選一」，而且第一條學習目標（`:62`）「能分辨 CoWoS 的 2.5D 路徑與 SoIC 的 3D 路徑，不把兩者畫成同一條直線」剛好被反向達成了——沒畫成直線，改畫成兩條互不相干的線。

修法：新增
```json
{ "from": "soic-path", "to": "cowos-path", "edge_kind": "physical", "label": "3D 堆疊體可作為一顆 die 再進 2.5D 整合（非二選一）" }
```
並把 line 56 改成「3D 路徑亦可獨立出貨」以免和新 edge 語意重覆。`verify.mjs:113` 的 DAG 檢查會通過（soic → cowos → package 仍無環）。

順帶：`substrate-test`（`:49`）把「載板」和「測試」綁成同一顆節點。這兩者付款者不同（載板由封裝廠／晶片客戶採購、測試常由封測廠或客戶承擔）、瓶頸性質也不同（載板是產能與 ABF 材料，測試是機台時間），在一堂專講「瓶頸會移動」的課上把它們併成一格，剛好抹掉「瓶頸從封裝移到載板，還是移到測試」這個 `episode_angle.question`（`:117`）自己在問的問題。建議拆成兩顆節點。

### B6 · IC 載板同時出現在兩條鏈，沒有跨鏈邊也沒有標成同一層——這正是課程自己警告的重複計算

`data/chains/pcb-ccl.json:47`（`ic-substrate` 節點）、`data/chains/advanced-packaging.json:49`（`substrate-test` 節點）、`data/overview.json:23`

`overview.json:23` 只有一條 `pcb-ccl → ai-server`，label 是「高速主板、交換器板**與載板**支撐整機」。這條路由是錯的：IC 載板不是拿去支撐整機的，它是**先進到封裝**，跟晶片一起變成一顆封裝件，之後才隨加速器進系統。全圖沒有 `pcb-ccl → advanced-packaging`。

後果有兩層：
1. **拓樸錯**：載板繞過封裝直接連到伺服器。
2. **重複計算風險就長在自己身上**：同一個經濟層（IC 載板）在第二堂以「封裝的成本 / 瓶頸」出現，在第四堂以「PCB 廠的產出 / 營收」出現，兩處都沒有交叉指認。`index.html:112-115` 的 COUNT ONCE 規則列了 GPU、HBM、封裝、PCB、ODM、電網，唯獨沒點名載板——而載板是這六條鏈裡唯一真的在兩堂課各出現一次的層。學員照著 COUNT ONCE 的清單自查，會剛好漏掉唯一一個真的會重複的項目。

修法：
- `overview.json` 新增 `{ "from": "pcb-ccl", "to": "advanced-packaging", "edge_kind": "physical", "label": "IC 載板進入封裝，與主板／交換器板是不同分支" }`，並把 line 23 的 label 拿掉「與載板」。
- 在 `pcb-ccl.json:47` 與 `advanced-packaging.json:49` 的節點 `plain` 各加一句互指（「與第二堂 `substrate-test` 是同一層，只能記一次」）。
- `index.html:114` 的 COUNT ONCE 清單補上「載板」。

### B7 · 「閥件」沒有任何來源

`data/chains/two-nanometer.json:122`

`role` 寫「台積電廠務潔淨級管件／**閥件**；N2 節點映射待驗」。我在整個 self-media repo 用 `grep -rn "閥件"` 掃過：只有這個 JSON 和它的 generated bundle 命中，四份 EP51 memo（`research-claude.md`、`research-codex.md`、`research.md`、`editorial-debate.md`）、`course-plan.md`、任何來源檔都是零。

「潔淨級」有支撐（`research-codex.md:17` 潔淨級管材、`editorial-debate.md:25` 潔淨級產品）；`research-claude.md:13` 從年報取到的品項口徑是「化工級管件占 25.41%」。**閥件是憑空多出來的一個品類。**

這一條放在最後，但它其實是這份教材最不能出的錯：整個 mapping-pending 機制、`verify.mjs:122-127` 的專屬 gate、第六堂的壓軸案例，全部押在「我們對這家公司只講有收據的話」。在那張卡片上多寫一個沒收據的產品類別，示範的正好是反面。

修法：改成 `"台積電廠務合格供應商（年報自述）；潔淨級管件角色成立、N2 節點映射待驗"`，把「閥件」刪掉。若真有閥件業務，先補年報頁碼再寫。

順帶同一檔 line 44 的 claim 文字寫「年報把公司定位為台積電**廠務**合格供應商」並標 `kind: "fact" / status: "verified"`。四份 memo 一致的轉述是年報自述「台積電合格供應商」，「廠務」是我方依產品組合做的**範圍縮小**——那是有界推論，不是年報原文。建議：要嘛把年報原句 quote 進 claim text，要嘛把「廠務」移到 `kind: "inference"` 的另一條。這是一階之差，但這堂課教的就是這一階。

### B8 · 兩條 `fact` claim 的日期無來源可對應；四種會計年度標籤混用且不換算

**（a）日期無出處**

| 位置 | claim | `as_of` | 來源 `published_on` |
|---|---|---|---|
| `heavy-electrical.json:26-32` | `grid-taipower-resilience` | `2026-09-01`（＝今天） | `:121` `null` |
| `pcb-ccl.json:17-24` | `pcb-nittobo-low-dk` | `2025-10-28` | `:122` `null` |

其餘 10 條 fact claim 的 `as_of` 都精確等於所引來源的發布日（我逐條比過）。這兩條是例外：一條把**查閱日**當成事實日期印給學員（頁面上顯示「已查事實 2026-09-01(Tue)」，但那個台電 ESG 頁面沒人知道何時更新）；另一條的 `2025-10-28` 在整個 repo 裡找不到任何對應來源。

`verify.mjs:115-119` 只檢查 `as_of <= overview.as_of` 和 `kind/status` 一致，抓不到這類。建議補（這條 gate 現在就會抓到上面兩筆，正好當它的 calibration）：
```js
const cited = claim.source_ids.map((id) => sources.get(id))
if (claim.kind === 'fact') {
  const dated = cited.filter((s) => s.published_on)
  assert.ok(dated.length, `${chain.id}.${claim.id}: fact 需至少一個有發布日的來源`)
  assert.ok(dated.some((s) => s.published_on === claim.as_of),
    `${chain.id}.${claim.id}: as_of ${claim.as_of} 對不上任何來源發布日`)
}
```

**（b）四種曆法混在同一頁，而這是一堂教「時間順序」的課**

同一個網站上並列：
- `ai-server.json:20` NVIDIA **FY2027 Q2** ＝ 日曆 2026 年 4–7 月（實際結束日 2026-07-26）
- `hbm.json:20` Micron **FY2026 Q3** ＝ 日曆 2026 年 3–5 月
- `advanced-packaging.json:20` TSMC **2026Q2** ＝ 日曆季
- `pcb-ccl.json:20` Nittobo **FY2026 第四季**（日本 3 月決算）＝ 依算法可能是 2026 年 1–3 月（已過）或 2027 年 1–3 月（未到）

整堂課的軸心是「題材熱度和財報時間不在同一個時鐘」（`course-plan.md:35`）。教材自己卻用四種不換算的曆法標時間，其中 Nittobo 那條還是一句**指向未來的預告**（「預計 FY2026 第四季投產」），而學員無法判斷那個未來是否已經過去。我外部查證了：Nittobo 是 2025-08-29 公告擴產、2025 年 10 月動工，量產落在 2026 年——所以正確講法應該是「已進入投產年度，下一張收據是實際出貨與客戶認證」，不是繼續印一個看不懂的 FY 標籤。

修法：所有 FY 標籤一律加日曆換算括號，例：`NVIDIA FY2027 Q2（日曆 2026 年 4–7 月，季末 2026-07-26）`。並把 Nittobo 那條的 `as_of` 修成有來源的日期、文字改寫成現在式。可機械化：在 `verify.mjs` 加一條 regex，claim text 出現 `FY` 而同句無「日曆」二字就 fail。

---

## Important improvements

**I-1 · QA 截圖不可重現，而它是教室可讀性的唯一證據**
`INDEX.md:37` 要求「人工查看 `qa/desktop.png`、`qa/mobile.png`」。但同一台機器、同一份資料重跑 `verify.mjs`，六張圖有五張大小改變。要嘛原本的圖已相對現行資料過期（那麼「人工查看」看的是舊畫面），要嘛渲染本身不穩（`verify.mjs:192` 的 `waitForTimeout(50)` 就是一個現成的競爭點）。字體是純系統 stack（`css:22-24`，無 webfont），所以不是網路字體造成的。修法：截圖前 `await page.evaluate(() => document.fonts.ready)` + 移除固定 timeout 改用 `waitForFunction`，然後把 PNG 的 sha256 寫進一份 `qa/manifest.json` 並在 verify 裡比對——不 byte-equivalent 就 fail。

**I-2 · bundle 新鮮度 gate 沒有牙**
`verify.mjs:131-138`：先 `execFileSync(build-data.mjs)` 把 bundle 重寫，然後才斷言 bundle 內含預期 hash。它驗的是自己三行前剛寫出來的檔案，這條斷言永遠不可能紅。真實破口是：有人改了 `data/chains/*.json` 沒重建，直接開 `index.html` 上課——投出去的是舊資料，而 verify 事後跑起來會「自動修好」並印 PASS，沒有人知道發生過。修法：先讀現有 bundle → 算 expected hash → 斷言相符 → **然後才**（或根本不）重建；重建要用 `--write` 之類的明示旗標。

**I-3 · `verify.mjs` 沒有接上任何 runner**
`docs/self-media/package.json` 的 scripts 沒有任何一項指向產業地圖，`verify:research` 鏈也沒帶它。工具存在不等於工具會跑。修法：加 `"check:industry-map": "node podcast/產業地圖/verify.mjs"` 並掛進 `verify:research`。

**I-4 · 整個 `產業地圖/` 目錄未進版控**
`git ls-files "podcast/產業地圖"` 回傳空，`git status` 顯示整個目錄是 `??`。這份「canonical 教材資料」目前只活在這台機器的工作樹上。任何 gate 在作者端都會過，換一個 clone 就什麼都沒有。開課前先 `git add`。

**I-5 · 大甲的 mapping-pending gate 只鎖住一條鏈**
`verify.mjs:122-127` 用 `n2.examples.find((item) => item.ticker === '2221')` 定位。若有人把大甲以 `verified-role` 加進 `ai-server` 或 `pcb-ccl`，這條 gate 完全看不到。這個不變式是**公司層**的，gate 卻是**單鏈層**的。修法：改成掃全部 chains 的 examples，凡 ticker `2221` 一律必須 `mapping-pending`。

**I-6 · course-plan 與投影出去的教材，學習目標對不上**
`course-plan.md` 六個模組各列 4 條學習目標；六個 chain JSON 各只有 3 條。逐一比對，模組一被丟掉的那條正好是 `course-plan.md:70`「能找出一項需求成長被重複計算兩次的常見錯誤」——也就是整個 COUNT ONCE 規則的落地目標。而且 `course-plan.md:85` 的模組一練習（機櫃卡填 BOM）與 `ai-server.json:91-97` 的情境題（A/B 兩公司比獲利品質）都沒有練到重複計算。**一個沒有練習、也沒有出現在投影教材上的學習目標，等於沒有教。** 修法：把第 4 條目標補回各 chain JSON，並在模組一加一題「同一筆 100 億 CapEx，分別被算進 GPU、HBM、封裝、PCB、ODM、電網——請指出哪幾筆是同一塊錢」。

**I-7 · 55 分鐘目前靠老師的存量知識撐，不是靠教材**
把單一 chain 的所有文字唸完約 2,500–3,000 字，12–15 分鐘。`course-plan.md:74-81` 的模組一時間表要 29–40 分講「傳導：平台規格如何改變功耗、散熱、網路頻寬與單櫃價值量」，但 `ai-server.json` 全檔沒有任何功耗／頻寬／單櫃價值量的內容，只有 `rack-integration` 節點一句提到液冷。`course-plan.md:187` 的模組四練習要學員做「伺服器台數 × 每台板面積 × 層數／規格價差 × 良率」的價值量樹——repo 裡沒有任何數字、沒有 worksheet、沒有範例解。修法：每堂補一張可發下去的 A4 練習單（`course-plan.md:272-283` 的六格表已經寫好，缺的是把它變成檔案），加一個含假設數字的 worked example（明確標「教學用假設數，非真實公司」）。目前沒有這兩樣，55 分鐘會塌成 20 分鐘唸網頁 + 35 分鐘自由發揮。

**I-8 · 證據分級應該提到全課核心原則，不是留到第六堂**
`course-plan.md:240、262` 把「可確認／合理假設／mapping-pending／錯誤跳躍」四級放在模組六。但模組一的練習（`:85`）第一堂就要學員拿公司卡放進 BOM——沒有分級詞彙就沒有拒絕的語言。`course-plan.md:15-57` 的「全課核心原則」現在有四項（付款者／BOM／財務時鐘／波段判讀），建議加第五項「證據等級」，把四級表放進去，第六堂的大甲改成**壓軸總考**而不是首次教學。這也是我對 Codex 的部分讓步，見下節。

**I-9 · `Cmd+P` / `Ctrl+P` 被投影模式吃掉**
`assets/industry-map.js:452-459`：`event.key.toLowerCase() === 'p'` 沒有排除修飾鍵，且呼叫 `preventDefault()`。老師在教室按 `Cmd+P` 想印講義，會變成切換投影模式且印不出來。修法：`if (!typing && !event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'p')`。

**I-10 · 列印樣式會印出黑底，而且只印得到當前那一堂**
`assets/industry-map.css:1069-1077`：`.map-section, .playbook-section { background: #111 !important; print-color-adjust: exact }`。整頁深色列印，耗墨且難讀。更根本的是六條鏈只有 active 那條在 DOM 裡（`industry-map.js:173` 每次切換整個 `innerHTML` 重寫），所以列印永遠只有一堂。修法：`@media print` 改白底黑字；若要講義，另寫一支 `build-handout.mjs` 從同一份 JSON 產出六堂全展開的靜態 HTML。

**I-11 · `.tmp/ep51-industry-map/source-packet.md` 不存在**
`ep51/research-codex.md:28` 引用「全鏈原始來源包：`.tmp/ep51-industry-map/source-packet.md`」。我查過，`.tmp/` 底下沒有這個目錄。而且 `.tmp/` 本來就不進版控，不能當教材的來源憑證。修法：把來源包移進 `產業地圖/sources/` 並在 memo 改引用；或刪掉這行，因為每條 chain 的 `sources[]` 已經是可點的一手連結。

**I-12 · 重電的流程圖畫成一條直線，但它自己的比喻邊界說那條直線是錯的**
`heavy-electrical.json:50-55` 四條 edge 串成 發電 → 輸電 → 變電 → 配電 → 機房。同一檔 `:65` 的 `analogy.limit` 與 `:48` 的節點文字都寫「大型資料中心可能直接接高壓或設專用變電站，不一定走完整的一般配電路徑」——但**沒有 `substation → data-center-load` 這條 edge**。文字承認的旁路，圖上不存在。這是 `DESIGN.md:28` 的同一類違規，只是比 B2 輕。修法：補上那條 edge，label 寫「大型用戶專用變電站／直接高壓供電（跳過一般配電）」。

**I-13 · HBM 的 base die 沒有連回 foundry**
`hbm.json:45` 的 `base-die` 節點 `paid_by` 標「記憶體原廠」（付款關係正確），但沒有任何跨鏈邊指出 base die 是由晶圓代工廠製造的。這是 HBM 與第六堂 2 奈米之間唯一真實的實物連結，也是「同一家 foundry 同時吃 HBM 與 AI 晶片產能」這個瓶頸論述的錨點。建議 `overview.json` 補 `two-nanometer → hbm`（physical，label 標明是先進 logic base die，非 N2 特定節點——避免自己犯 B7 那類錯）。

**I-14 · 面板整塊 `aria-live="polite"`**
`index.html:119`。每次切換產業鏈，螢幕閱讀器會把整個面板（數千字）重新朗讀一次。修法：`aria-live` 移到只標題那一小塊，或改用切換後 `panel.focus()`（`industry-map.js` 已有 focus 邏輯可沿用）。

**I-15 · 台股映射目前是空的，第四堂會缺一角**
`pcb-ccl.json:113` 的 caveat 寫「海外材料需求不能直接映射所有台股 PCB」——立場正確，但整條鏈的公司例只有 Nittobo 與台光電。查證時我看到一條可用的、有明確口徑的映射：Nittobo 與南亞的玻纖產能合作（南亞於 2027 承接約 20%，TrendForce 2025-11-28 報導）。這是二手來源，要照 `chain.schema.json:279` 的 `tier` 規則處理（`authority` 而非 `primary`），或去找兩家公司的公告當一手。給出來當**下一個檢查點**，不是要現在寫進教材。

---

## What survives attack

這些我攻不動，請原樣保留：

1. **`mapping-pending` 三件套**：資料欄位（`chain.schema.json:239`）＋ UI 區隔（`css:768` 虛線邊 + `:774` 文字 chip）＋ 專屬 gate（`verify.mjs:122-127`）。宣告、呈現、驗證三層都接上了，這在我看過的教材裡很少見。B4 是它的顯示尺寸問題，不是機制問題。
2. **N2 ＝ 氮氣的處理**：`two-nanometer.json:93` 的 glossary、`:98-104` 的情境題、`verify.mjs:126` 的 regex gate。把「縮寫撞名會造成假連結」做成一道可重跑的檢查，而不是寫在註解裡提醒未來的人。
3. **三種 edge_kind 的區分本身**（`overview.json:14-18`）：實物流／規格回推／終端需求。這是整份教材最有遷移價值的一個概念，B1、B2、B5、B6 都是「沒有貫徹它」，不是「它錯了」。
4. **`teaching.economics` 七欄**：buyer / end_demand / value_unit / scarce_asset / pricing_power_test / margin_bridge / working_capital。特別是 `margin_bridge` 與 `working_capital` 這兩欄——大部分產業科普只講到營收就停，這裡逼每條鏈都要回答「錢卡在哪」。
5. **`recognition_clock` 的 `watch` 欄**：每一格都寫「這一格**不**代表什麼」。這是防止階段混淆最有效的寫法。
6. **`class_exercise` 先答後揭曉**，且答案一律以「還缺哪一張收據」收尾（`industry-map.js:253-257` 的 `aria-expanded` 也做對了）。
7. **來源抽屜同時顯示發布日／查閱日／tier**（`industry-map.js:159-166`），`published_on: null` 誠實印成「文件未標發布日」而不是留白。
8. **純系統字體、無外部請求、`file://` 可直接開**（`css:22-24`、`build-data.mjs` 產 bundle）。教室網路不可靠，這個選擇是對的。
9. **`verify.mjs` 已有的真斷言**：DAG 無環（`:113`）、source_ids 參照完整性（`:98-100`）、來源必 https（`:84`）、發布日不得晚於查閱日（`:89`）、`kind`/`status` 一致（`:118`）、bundle hash 綁定（概念對，執行順序要修，見 I-2）。
10. **手機版真的能學**：`qa/mobile-panel.png` 目視確認，情境題卡片、`wave-row` 的 TRIGGER／BOTTLENECK 標籤在 390px 下清楚可讀，沒有水平溢位（`verify.mjs:140-148` 也在三個尺寸都驗了）。
11. **三個載重數字外部查證全對**（我實查，非引述教材）：
    - NVIDIA FY2027 Q2 資料中心營收 $89.0B、季增 18%、2026-08-26 公布 → 與 `ai-server.json:20` 完全一致。
    - TSMC 2026Q2 N2 佔晶圓營收 3% → 與 `two-nanometer.json:20` 一致。
    - ASML 2026 年 low-NA EUV 產能約 65 台、規劃 2027 年增 30% → 與 `two-nanometer.json:28` 一致。
    - IEA：2025 年資料中心用電 +17%、2030 年整體翻倍、AI 型三倍 → 與 `heavy-electrical.json:20` 一致。
    這四條可以放心上課。B8 講的是**另外兩條**沒有日期出處的 claim，不要把它讀成「數字都有問題」。

---

## Codex vs Claude

**第一輪分歧**：Codex 主張第一堂從 2 奈米／廠務開始（理由：EP49 欠大甲研究債；這條鏈最能示範「合格供應商 ≠ 特定節點受惠」）。Claude 主張從 AI 伺服器開始（理由：先建立整櫃的共同語言）。

**結果：Claude 說服了 Codex**（`ep51/editorial-debate.md:11、23`），課程順序鎖為 AI 伺服器 → 先進封裝 → HBM → PCB／CCL → 重電 → 2 奈米，並由 `verify.mjs:68` 釘住。

**我獨立覆核的結論：順序判給 Claude 是對的，但公開的理由不夠好。**

`editorial-debate.md:11` 給的理由是「最容易讓學員先看到終端付款者、完整系統與多條支鏈」。這是熟悉度論證，Codex 在 `research-codex.md:21` 已經預先承認熟悉度不足以定案。更硬的理由是結構性的：**其他五條鏈的定義全都要引用 AI 伺服器。** HBM 的規格由平台世代反推（`overview.json:25`）、CCL 的 grade 由交換器速率反推（`:26`）、重電的需求由機櫃部署創造（`:24`）。也就是說，五條鏈裡有三條的**入口是 specification 或 demand 邊，而那些邊的起點都是 ai-server**。先教 AI 伺服器不是因為它最好懂，是因為不先教它，另外三條鏈的第一句話沒有主詞。這個理由建議寫進 `course-plan.md`，取代現在的熟悉度說法。

**Codex 輸了排序，但他的論點指出了一個真缺陷。** Codex 說 2 奈米「最能示範合格供應商 ≠ 特定節點受惠」——這是對的，而且暴露了：**這項技能整份課綱只在第六堂教一次，卻從第一堂的練習就開始要求使用。** `course-plan.md:85` 第一堂就發公司卡要學員歸位，但證據分級的四級表要到 `:262` 才出現。所以正確的裁決不是「Codex 錯」，而是「Codex 指認的東西不該用換順序來解」——解法是把證據分級提到全課核心原則（見 I-8），第六堂的大甲從「首次教學」升格成「總考」。這樣 Codex 的關切被吸收，順序不變。

**反向：Codex 說服了 Claude 一次，而且他是對的。** `research-claude.md:12` 用緯創（1H26 營益率約 3.6%）對比南電（1.6T 載板營益率兩成以上），推出「同一需求，兩層營益率差約五倍」。Codex 在 `editorial-debate.md:17` 反駁：兩家商模、認列與產品口徑不同，且緯創數字引自二手新聞（cnyes），這種比較適合提問不適合當結論。**Codex 對。** 而且教材確實照 Codex 的裁決改了——`ai-server.json:91-97` 的情境題改成同層 A／B 兩家比毛利、營益與現金流，沒有出現任何跨層倍數。這是這輪協作裡做得最乾淨的一次讓步落地。

**我要補一條兩人都沒抓到的。** `editorial-debate.md:31` 明文保留了 Codex 的六引擎框架（含政策／CapEx）與三層股價結構，簽字了。但實際出貨的 `overview.json:31-39` 把它拉平成七個平行 driver 並砍掉政策／CapEx（B3）。**裁決簽了，程式碼沒照做，兩邊都沒有回頭驗。** 這不是誰說服誰的問題，是共識沒有落到產出物上——而這正是「文件寫了不等於修好」那一類。建議：`verify.mjs` 加一條，斷言 `price_framework` 同時存在 `fundamental_drivers`（含 `policy-capex`）與 `price_layer` 兩組，讓裁決本身變成可反證的。

---

## Sign-off checklist

| # | 項目 | 判定 | 依據 |
|---|---|---|---|
| 1a | CoWoS／SoIC 拓樸正確 | **FAIL** | `advanced-packaging.json:51-57` 缺 SoIC → CoWoS，兩者被畫成平行分支（B5） |
| 1b | PCB／IC 載板拓樸正確 | **FAIL** | 載板被路由到 ai-server 而非 advanced-packaging；`overview.json:23`、`pcb-ccl.json:47`（B6） |
| 1c | N2／廠務拓樸正確 | **PASS** | `two-nanometer.json:58-63` 三層並行輸入 wafer-production，付款者分層正確 |
| 1d | AI server／rack 拓樸正確 | **FAIL** | GPU 無實物流邊、採購被標成 demand；`ai-server.json:52-56`（B1） |
| 2 | 直接付款者／最終需求／實物流／規格回推／終端需求分開 | **FAIL** | 概念層設計正確（`overview.json:14-18`、`economics.buyer` vs `end_demand`），但第一堂就沒貫徹（B1）；重電旁路只寫在文字不在圖（I-12） |
| 3 | 同一筆 AI CapEx 不重複加總 | **FAIL** | 規則本身寫得好（`index.html:112-115`、`DESIGN.md:31`），但唯一真的跨兩堂重複的「載板」不在清單裡也沒跨鏈邊（B6） |
| 4 | 量／價／mix／市占／稼動／政策 CapEx 與 財報／預期差／估值／籌碼 分層正確 | **FAIL** | `overview.json:31-39` 七項拉平、政策 CapEx 消失、預期差缺席，牴觸 `course-plan.md:46-55` 與 `editorial-debate.md:31`（B3） |
| 5a | 每堂足以支撐 55 分鐘 | **FAIL** | 教材可唸內容約 12–15 分；`course-plan.md:74-81` 要求的傳導段內容在 JSON 裡不存在；模組四價值量樹無數字無 worksheet（I-7） |
| 5b | 練習能產生可遷移能力 | **PASS（有條件）** | 六格表（`course-plan.md:272-283`）與各堂情境題設計正確，答案一律指向「還缺哪張收據」；但模組一有一條學習目標沒有任何對應練習（I-6），且練習單尚未成檔（I-7） |
| 6a | 1366×768 教室模式可用 | **FAIL** | 資訊密度與節奏可接受，但所有證據等級標籤停在 9–10px，`待驗映射` 實質退化成色彩編碼（B4，`qa/classroom.png` 目視確認） |
| 6b | 手機版仍能學習 | **PASS** | `qa/mobile-panel.png` 目視確認；`verify.mjs:140-148` 三尺寸無水平溢位 |
| 7a | current facts 誠實 | **PASS（有保留）** | 四條載重數字外部查證全對（NVIDIA／TSMC／ASML／IEA）；但兩條 claim 的 `as_of` 無來源可對應（B8a） |
| 7b | 日期與 fiscal year 邊界誠實 | **FAIL** | 四種曆法混用不換算；Nittobo 一條已過期的未來式預告仍在頁上（B8b） |
| 7c | company mappings 誠實 | **FAIL** | 「閥件」零來源（B7）；「廠務」範圍縮小被標成 verified fact 而非 inference |
| 7d | 大甲只到「台積電廠務合格供應商／廣義潔淨級廠務」、N2 必 `mapping-pending` | **PASS** | `two-nanometer.json:122` `evidence_state: "mapping-pending"`、`:127` boundary、`verify.mjs:122-125` 有 gate 釘住 |
| 7e | 公司年報的 N2 可能是氮氣 | **PASS** | `two-nanometer.json:93` glossary、`:103` 練習解說、`verify.mjs:126` gate |
| 8 | 第一堂從 AI server 開始 | **PASS（理由要換）** | 同意結論。但公開理由應改為結構性依據：五條鏈中有三條的入口邊起點是 ai-server（`overview.json:24-26`），不是熟悉度。並須把證據分級提到全課核心原則（I-8） |
| 9 | 教材資料有可重跑的驗證 | **PASS（有洞）** | `verify.mjs` 多數斷言有牙，但 bundle 新鮮度 gate 驗自己剛寫的檔（I-2）、未接任何 runner（I-3）、大甲 gate 只鎖單鏈（I-5） |
| 10 | 產出物可交接 | **FAIL** | 整個 `產業地圖/` 目錄未進版控（I-4）；QA 截圖不可重現（I-1）；Codex memo 引用的來源包不存在（I-11） |
| 11 | 未把課程內容寫成買賣建議 | **PASS** | 全檔無進出場、無目標價、無排序；`footer`（`index.html:202`）與 `episode_angle.boundary` 逐鏈設界；`examples` 一律標「角色舉例，不是推薦排序」 |

**開課門檻**：B1、B2、B3 修完才能上第一堂（它們分別壞在第一堂的圖、總圖的方向、股價引擎的分層，都在課程前 15 分鐘會出現）。B4 修完才能投影給超過兩排的人看。B5–B8 在第二堂前補完。I-1 到 I-5 是機制債，不修的話下一次改資料會靜默出錯。

**下一個檢查點**：`2026-09-03(Thu)` Broadcom 財報與 `2026-09-04(Fri)` 收盤（`editorial-debate.md:33`）會決定 EP50 那把尺開不開；在那之前，PCB／CCL 這一堂的台股映射（I-15）不要寫進教材。
