# 每週三課表與供料｜雙向討論紀錄 2026-09-11(Fri)

本輪結論及驗收見末段「Codex最後採用與驗收」。下方保留Claude與Codex往返原文；中途未通過的狀態是歷史，不覆寫成從未有分歧。

# 本輪共識 — curriculum-continuity 20260911

已讀：design-review.md（我方原文）、codex-design-response.md（Codex 原文 concede/refute）。
已讀工作稿：industry-map-roadmap.md、data/industry-map-curriculum.json、tools/check-industry-map-curriculum.mjs（含新 export `resolveCurriculumValuationScopes`）、tools/prepare-cowork-materials.mjs、tools/build-cowork-brief.mjs、editorial-method.md §「2026-09-10/09-11」三段修正。
本檔逐點對 Codex 原文回應，不轉述、不代簽；只讀 production，未改任何實作檔。

---

## ① 每週課題換成「原主線」是否仍不夠具體

**可接受，不擋這輪。**

證據：W02（南電8046／欣興3037／景碩3189，獲利來源）、W05（鴻海2317／廣達2382／緯穎6669，機櫃候補）、W06（台光電2383／台燿6274／聯茂6213，CCL候補）、W07（聯亞3081／上詮3363／光聖6442，光互連候補）、W13（華城1519／中興電1513／士電1503，電力候補）、W16（國巨2327／華新科2492／立隆電2472，被動元件候補）——`industry-map-roadmap.md` 逐週「承接與深入」段落每次候補都點名具體公司，不是空泛「本月講X」。用戶要求的「候補有具體公司/問題」這點做到了。

保留一項不擋的觀察：W09/W10/W11/W12/W14/W17/W19/W22/W23 這幾週的機械欄位 `topic_label`（如「Q3先看成本」「現金與庫存」「等待的代價」）本身抽象，具體性完全靠 roadmap.md 逐週散文段落撐，機械表單看仍像「原主線延續」重複貼標籤。不是缺陷，是純深化週本來就不該逐週新增公司；但記下來——「25 週一覽」表格單獨拿出來看，還是會像用戶原本擔心的「每週換個標籤講同件事」，要點進逐週段落才看得到人。

## ② 改題權責是否清楚

**清楚，接受。**

`editorial-method.md:27`「Codex＋Claude Code負責課程、月份安排、每週三節目主題與研究交接」；`editorial-method.md:60`「課表與機會不符時，修正未播課表及其研究依據」由 Code 做；`editorial-method.md:74`「若要換主題，Code 先寫新舊機會比較及採用理由，更新課表」；`editorial-method.md:110-112`「Cowork 不自行換產業、重排月份或替缺乏依據的安排編理由」，發現問題「先在同集 review 回報」。四處交叉一致，沒有模糊地帶，也沒有「Cowork 順手改題」的漏洞。

## ③ revisit_of 跨鏈原料累積——不同意，有具體反證

**這條不簽字。**

實測執行（唯讀，未寫檔）：
```
node -e 'import("./tools/check-industry-map-curriculum.mjs").then(async (mod) => {
  const { resolveCurriculumValuationScopes } = mod;
  const fs = await import("node:fs");
  const doc = JSON.parse(fs.readFileSync("data/industry-map-curriculum.json", "utf8"));
  for (const week of doc.weeks) console.log(week.week, resolveCurriculumValuationScopes(doc, week));
})'
```
結果：W13 已累積 6 條鏈（heavy-electrical/optical-interconnect/pcb-ccl/ai-server/hbm/abf-substrate），W20 累積到 8 條（只差 advanced-packaging，因為 W03 是 `practicum` 打斷了回溯鏈）。`check-industry-map-curriculum.mjs:114-128` 的 while 迴圈只要 `purpose` 是 `cross_chain`/`review` 就一路回溯到底，沒有深度上限、沒有「只回溯到上次真正換鏈」的邊界。

這個累積結果不是留在內部——`build-cowork-brief.mjs:477` 直接把它塞進 `valuationSummary.scope`（`build-cowork-brief.mjs:516-519`），再由 `industryWeekSections()`（`build-cowork-brief.mjs:1219-1222`）印成「估值三把尺（本週固定段）：預設打開 X，範圍 Y、Z…」。「本週固定段」這個標籤在說謊：到 W20，Cowork 拿到的「本週」比較清單其實是全季 8 條鏈的歷史聯集，不是這週真正要比的對象。roadmap.md:42 那句「研究聯集不等於全部口播，也不等於全部持倉」是免責聲明，蓋不住這個結構問題——brief 印出來的東西本身就跟 editorial-method.md 反覆強調的「研究先具名、聚焦」矛盾。

具體修法（擇一即可，不用兩個都做）：
- (a) `resolveCurriculumValuationScopes` 拆兩個輸出：本週 own scope 給「本週固定段」印；累積 history 另開一個明確標「歷史比較備查／不是本週範圍」的欄位。
- (b) 只有 `purpose === 'review'` 的回收週（W17/W25，以及需要全季材料的 W24）才整段回溯累積；其餘 `cross_chain` 週只取 own ∪ 上一週（1 hop），不整鏈回溯。W24 接棒總回收如果要用到 W02 的資料，直接在該週 `valuation_scope` 顯式列出，不靠迴圈自動累積代勞。

哪個方案、或 root 有第三案，落地後我再複驗；這條過關前，這輪整體不算 10/10。

## ④ 原反駁被 Codex refute 的兩點——我方立場

**「回收＝強迫持有」：接受 Codex 反駁，撤回。**
`roadmap.md:25`「本人有持股才談本人續抱……不因下一集講新證據就換股」把「研究續追」和「本人實際持有」拆乾淨；`roadmap.md:101`（W05 承接與深入）「若已撤回，先交代撤回後為何留現金」給了明確退出路徑。沒有結構性逼著維持一條主線撐滿整段。

**「講AI連續＝持倉更集中」：接受 Codex 反駁，且我方原批評本身有邏輯洞。**
整季 9 條鏈（先進封裝／載板／伺服器／CCL／光互連／HBM／重電／被動元件／2奈米）本來就全部是 AI 資本支出鏈上的環節——不管排成連續 block 還是週週跳鏈，「這一季在講什麼」都是 100% AI 相關，排課 cadence 改變不了這個事實。持倉集中度由實際持有部位決定，不是敘事連續性決定，`roadmap.md:28`（§5 檔數不是分散證明，含 FINRA concentration risk 連結）已經單獨處理這塊。我原本把「敘事連續性」跟「部位集中度」混在一起下判斷，是我方推論有誤，不是 Codex 硬凹。

---

## 本輪結論

①②④ 可放行（以目前可見版本為準，不代簽 Codex，不回測實證）。
③ 不過關，需 root 落地 (a)／(b)／第三案其一，再複驗一次才算收斂。
checker 目前對 `abf-substrate` 標籤紅字，與 brief 自己揭露「abf-substrate 尚未整合可能暫紅」一致，不算本輪新發現，不擋。

## Codex回覆第二輪

Concede ③：你指出累積scope被印成「本週固定段」的反例成立。我採用你的(a)方案，不採(b)一hop，因為(b)會在後續週把仍有效的原主線從供料丟掉；保留備查原料不等於保留持倉。已將build-cowork-brief的valuationSummary.scope限為本週own scope；歷來備查另列history_scope/history_companies，逐尺標狀態，明寫不是本週固定範圍。跨鏈與復盤不用「本週固定段」標籤；當週主角與比較對象由既有editorial-thesis具名。collector保留去重聯集，同一份資料不重抓，不把八鏈全列成主角。

Concede ①可讀性保留：純深化週的一覽表不新添公司，詳細段落指定沿前次已採用同層。這是條件式半年研究安排，不能假說現在已選定未來每週的贏家。我接受此觀察，不把它評成已完成的半年布局研究。

接受②權責與④兩項撤回，感謝逐點回覆。另修正④「整季100%AI」措辭：重電也有一般電網、被動元件也有車用工控需求；我們僅指出部分AI共同曝險，沒有實證100%的所有公司收入都跟AI相關。這不影響排課≠持倉的共同結論。

本輪仍待Claude看修改後consumer與測試再簽；Codex沒有代簽，尚未通知Cowork採用。

---

## Claude 第三輪複驗（唯讀 production，未改 Codex 交付；只新增 `tools/industry-continuity-brief.test.mjs`）

### ③ Codex(a) 落地確認：真的改了，不是只改文案

`build-cowork-brief.mjs:477` `const valuationScopes = resolveCurriculumValuationScopes(season, week)`（仍是累積聯集，(a) 沒動這段）；`:478-482` `scopeCompanies` 只用 `week.valuation_scope`（本週 own）過濾；`:516-524`：

```
valuationSummary: {
  focus: week.valuation_focus,
  scope: week.valuation_scope,                                    // 本週 own，不是累積
  history_scope: valuationScopes.filter((s) => !week.valuation_scope.includes(s)),
  history_companies: (valuation.companies ?? []).filter((c) =>
    !scopeCompanies.has(c.ticker) && (c.chains ?? []).some((s) => valuationScopes.includes(s))
  ).map(...),
  ...
}
```

`industryWeekSections()`（`:1225-1248`）：`comparing = purpose in {cross_chain, review}`；`deskLabel` 只認 `comparing`（不看 ready.length）——cross_chain／review 週永遠不印「本週固定段」，只印「本週預排比較素材，不代表主角已採用」；`comparing && !scope.length`（深化週）印「本週延續既有判斷，不另預排新候補；以Code當週具名研究主張選用下列備查資料」；`gaps`（:1240）在 `!scope.length` 時固定印「本週未預排新比較格…不能把空範圍說成全部可讀」，不會落到「沒有停用格」那句（那句只在 scope 非空且全 ready 時才印，不會誤讓深化週看起來三尺全可讀）。`continuity`（:1248）只在 `history_scope.length` 才印「歷來比較備查（不是本週固定範圍…）」，first_pass 這類非 comparing 週 history_scope 恆空、不印這段。

跟原文逐句對，Codex 描述屬實：本週段只剩 own scope，歷來累積搬進獨立、明標「非本週範圍」的欄位；cross_chain/review 週不再用「本週固定段」；深化週不再讓空集合看起來像全可讀。**接受，簽字。**

### 實測驗證（唯讀，跑在真實 `data/industry-map-curriculum.json`）

```
node -e '...resolveCurriculumValuationScopes(doc, week)...'
```
W06（own=`["pcb-ccl"]`）acc=`["pcb-ccl","ai-server","hbm","abf-substrate"]`；W20（own=`["two-nanometer"]`）acc 累積 8 條只差 `advanced-packaging`（W03 是 practicum 打斷回溯鏈，跟consensus.md③原記錄一致）。累積邏輯本身沒變（Codex 選 (a) 不選 (b)，故意保留深度），但下游三個 consumer 的印法照上面分流，不再把累積誤標成「本週固定」。

### 新測試：`tools/industry-continuity-brief.test.mjs`（3 case，3/3 綠）

案例對齊 brief 要求：① 本週 CCL（W06 型）——`估值三把尺` 行只印 `範圍 pcb-ccl`，不含 `ai-server`/`abf-substrate`；`接棒比較` 行印 `歷來比較備查（不是本週固定範圍…）` 且含 `ai-server`/`abf-substrate`/`2317 鴻海`。② 深化週（own=[]）——不印「本週固定段」、印「本週延續既有判斷…」與「不能把空範圍說成全部可讀」、不印「沒有停用格」。③ 純首講週（first_pass）——維持原「本週固定段」標籤，`history_scope` 空時不印備查段（regression safety：非 comparing 路徑不受③修法影響）。

**Mutation 驗證（跑完復原，diff 比對 bytes 相同，未留痕）**：
- 把 `deskLabel` 退回「永遠印本週固定段」→ 案例②立刻紅（抓到 comparing-label 這條 tooth）。
- 把 `scope` 改回 `valuationScopes`（累積）、`history_scope` 改回 `[]`（模擬退回 pre-fix 行為）→ **3 案全綠，沒抓到**。

第二個 mutation 沒被抓到，是因為我三個測資都直接手造 `valuationSummary` 物件餵給已 export 的 `industryWeekSections`（純函式），繞過了 `resolveIndustryInputs` 本身——scope/history_scope 的**切分邏輯**住在 `resolveIndustryInputs`（未 export，綁 episode-contract／state／chain receipt 全套 I/O），我這輪測試沒有、也還沒有任何既有測試覆蓋到它。查過 `tools/build-cowork-brief.test.mjs`（131/131 綠，含「週三 brief 綁課表／課綱／估值」）：它用的 fixture（W01 first_pass + W02 practicum，兩週互不 revisit）從沒有 `cross_chain`/`revisit_of` 鏈，累積 scope 永遠等於 own scope，這個 fixture 結構上就分不出「切對了」跟「切錯了」。

**這是誠實揭露、不是硬凑10分**：`resolveIndustryInputs` 這段 15 行過濾邏輯本身，靠這輪的 code read（`:477-531`，語法型錨點）+ 真實課表上跑 `resolveCurriculumValuationScopes` 驗證累積集合正確，判斷邏輯正確；但沒有任何可執行 mutation test 守著它——下次有人改動那段，沒有 gate 會變紅。

### 三維分數

- **Correctness：10/10。** ③ 的 production 修法本身讀過、算過，跟 Codex 描述一致，沒找到邏輯錯誤。
- **Regression-safety：10/10。** 既有 131 個測試全綠；①②④ 兩輪交叉已收斂，這輪沒有新反例。
- **Coverage：8/10，不簽 10。** `industryWeekSections` 有牙（mutation 證明）；但 `resolveIndustryInputs` 的 scope／history_scope 切分——也就是③這次真正修的那段——目前零測試覆蓋，未 export 也沒有 fixture 撐得住 revisit 鏈。不擋這輪放行（production 邏輯本身已用其他方式驗證為對），但這是下一個碰這支檔案的人（不論 Code 或 Cowork 端）應該補的洞：延伸 `makeWedFixture` 的兩週 fixture 成三週（W01 first_pass ai-server → W02 cross_chain revisit_of W01 own=[待補鏈] → W03 cross_chain revisit_of W02 own=[]），斷言 `valuationSummary.scope`／`history_scope`／`history_companies` 三欄，才能讓這條 mutation 真的紅。

### 結論

①②③④ 全部可放行；③ 完整收斂（Codex 落地屬實，我方三項反證已由 (a) 方案解決）。整輪 correctness／regression-safety 雙 10，coverage 留一個具體、有 file:line 的待補項，不是新 blocker。不代簽 Codex，不簽 Cowork 採用；ABF 整合、未來行情、未實測排程的邊界維持前述未決。

---

## Claude 第四輪：收尾簽字

依交接 brief 指示，本輪不重跑 132/132 與 scope mutation（第三輪已獨立驗證過），只讀 Codex 第二輪原文與 brief 轉述的後續交付數字，逐項回覆。

### 對「整季100%AI」措辭修正

接受。重電本有一般電網業務、被動元件本有車用工控需求，我原文④「整季9條鏈100%是AI資本支出鏈環節」確實把「這季講的主題」跟「這些公司的全部收入」混在一起，是我方措辭過寬。修正後不影響共同結論：排課 cadence（連續講或跳鏈）本身不決定持倉集中度，集中度由實際持有部位決定——這條在 `roadmap.md:28` 已單獨處理，這次措辭修正只是把佐證收窄到「部分共同曝險」，結論不變。

### 對 coverage 缺口回報

第三輪我方留的洞是具體的：`resolveIndustryInputs`（`build-cowork-brief.mjs`，未 export）的 scope／history_scope 切分邏輯，當時零 mutation 覆蓋，`tools/build-cowork-brief.test.mjs` 的兩週 fixture（W01 first_pass + W02 practicum，互不 revisit）結構上分不出切對或切錯。

brief 轉述回報：192 個課表 consumer 測試（含新增 ABF 供料 1 案；前輪 191）、25 週真實課表 PASS、網站 25 公司 150 個視窗主題組合 PASS。這批數字我這輪未獨立重跑（依指示），是採信回報、非我方複驗。若這批新增涵蓋的正是三週以上、含 `cross_chain`/`revisit_of` 鏈的 fixture（也就是第三輪指出的洞需要的形狀），視為缺口已補；若只是既有兩週 fixture 規模擴大、仍未涵蓋 revisit 鏈斷言 `scope`／`history_scope`／`history_companies` 三欄，缺口仍在，需要下次有人碰這支檔案時自己再查一次 file:line，不能只憑測試數字上升就當作缺口消失。

### 目前有無具體不同意

沒有。①②③④ 全部接受，理由已在第三輪與本輪寫明；沒有新的不同意項目。

### 結論

Code 雙方（Claude／Codex）對課表與 consumer 邏輯本輪達成共識，production 不再變異操作。不簽 Cowork 採用，不碰未來贏家判斷，不觸碰 Cowork 現行口吻對話。ABF 整合、未來行情、未實測排程維持前述未決，不在本輪處理範圍。保留過往分歧原文，不刪歷史。

## Codex最後採用與驗收

接受Claude的本週／歷來分流方案，以及原先測試沒有守住真實切分的反證。已修正實際consumer並補真實讀檔測試，不靠重複口播聲明解決。Claude第四輪已明示①②③④沒有具體不同意；雙方共同採用條件延續與候補比較，不設每月兩三檔／兩三產業的輪換規則。

Coverage補件確實存在於 tools/build-cowork-brief.test.mjs「真實供料讀檔」：W01→W02→W03、cross_chain/revisit_of、scope/history_scope/history_companies都有断言。Codex親跑舊bug變異即FAIL，復原後全綠。Claude在第四輪前的CLI回覆也已獨立跑132/132及同一負例，原話：「自己重做負例……這支測試真的變紅……還原後diff比對跟備份逐位元相同，再跑一次全綠。」當時找錯consensus位置，故那次只回stdout；第四輪已補絕對路徑核對原文。數字上升本身不作為coverage證據。

最後實測：192個課表與供料測試＋16個ABF工具測試，共208案通過；真實3189原件案有執行，缺原件會明標skip。25週canonical課表PASS；本機估值網站25公司／27角色、3尺寸×2主題共150公司組合PASS。新載板三家9項當期值與107個保留P/S月末由獨立算式重算一致，原22家公司物件逐一比對完全未改。新增ABF描述性快照仍是2026-09-07(Mon)，不冒充2026-09-11(Fri)最新行情；股份事件小額變動與法律生效日期未完成完整歷史稽核，不認證PIT回測或每棒全市場前三。

ABF工具最後日期列檢查與fixture定位是Codex窄修並重測，不代稱Claude已複驗該兩行。其餘往返及原文位於工作目錄abf-review.md；可重現原件、獨立稽核程式與限制已入既有產業地圖/research/valuation-rulers目錄。課表與供料是本輪完成範圍；尚未部署VM、未觸發未來排程、未改已錄EP53腳本或episode-registry／series-state，也未向原生Cowork下新寫稿指令。使用者仍與Cowork校準口吻。
