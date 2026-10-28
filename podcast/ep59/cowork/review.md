# EP59 Cowork review（本機 Claude Code 主筆 · writing attempt 2 · 18:30 窗）

## 本輪狀態

- 主筆：本機 Claude Code（claude-opus-5-5），`run-podcast-author-job` 18:30 窗 attempt 2。writer guard 由執行器持有，本輪未 acquire／release；未寫 canonical、raw、registry、錄音綁定、tools、排程；未改 `ep59/audience-brief.json` 與 `ep59/cowork/staged/audience-brief.json`；未寫 Notion、圖卡；未改本人持倉。
- `node tools/check-cowork-brief.mjs --episode ep59 --phase writing --check` → `COWORK_BRIEF_PASS ep59 phase=writing inputs=122 path=ep59/cowork/brief.writing.json`。方法原件依 `ep59/cowork/method-snapshots/manifest.json` 讀 snapshot；consumable:false 未開啟；未重抓行情、未跑 research prepare。
- 接手狀態：attempt 1（16:30 窗）在 18:43 留下 staged 稿與標題檔，但 `attempt-1-1630-writing.log` 為空、沒有 review.md 與自審。本輪把那兩檔當草稿，逐數字回原料重核後改寫（修前副本存 repo 根 `.tmp/ep59-writing-attempt2/`：稿 8310ca0e…、標題 dcb6aa04…），不沿用任何舊 PASS。
- 研究包（`staged/research-pack.md`，sha256 1e46c8fdf1a358f10fae07c5ce1d5b6537cf8dc345c2fd422afcc2c2ae2948a4）本輪未改。

## 步驟 5a 稿錄回看（`python3 tools/script-vs-delivery.py --latest-before ep59`）

- 比對 EP58（稿 `ep58/cowork/staged/broadcast-script.md`、實錄 `ep58/ep58-逐字稿.md`）；實錄 4,719 字＝稿 4,576 字的 103%。
- 開場：生活開場（中秋、朋友來高雄看海、社團分享會）。只記錄；本集照固定招呼語直接進主命題。
- 跳過候選 35 段：「平手不算，五檔裡四檔判對」這類計分說明、「撤回的條件沒有觸發，我不把沉默讀成變差」這類防誤解旁白、小數點二位的週報酬（健策 25.25 等）→ 本稿不念計分規則、刪防誤解句、報酬一律取整。
- 自己加的 34 段：盤感與對聽眾的處境描寫（「這幾天大家的台股表現應該蠻舒服的」「國巨真的被嚇殺得太嚴重」）、把上週判斷直接認領（「這句話是對的嘛，因為我上禮拜就這樣講」）→ 本稿第一段直接回收 EP58 利率＋外資條件的結果，留空間給他補盤感，不代寫。
- 數字對不上：只有 1 個（58），無實質唸錯。

## 公開延續核對（attempt-2 public-release-context，sha256 342b5ef6…）

- Firstory EP58／EP57／EP56 三則上架說明已讀；是上架文字，不是實際口播；本輪未轉錄音檔。EP58 說明寫「欣興要守住 170 億」，EP58 實錄 [18:01] 為「171」；以實錄為準，本稿不重唸這幾條營收線，只說「等九月營收出來再對」。
- EP58 實錄 [17:44]–[17:58] 條件原話：「10年期如果還是收在5.1以上然後外資又在9月19跟9月30連兩天在市場中賣超…適度的減碼我就會比較舒服」（ASR「9月19」依上下文為 9/29）。本稿第一段照原意改寫成「適度減碼會比較舒服」，不改成「我會減碼」。
- IG：只有 EP56 caption 已讀，卡面未核對（image_sha_missing）；本集不以公開卡當開獎母體，不需向本人要連結。
- 本集相對上架文字新增的判斷：EP58 雙條件的結果（利率成立、外資未連賣、未觸發）；ABF 放回四候選排第四；研究第一從聯茂換緯創、新資金現金優先。

## 前集回饋讀取

- `ep58/cowork/review.md` sha256 `7eeabdc9d43a294e8410450d829e38c733a50ae1f46b8465d39a3cb15a36f8b2`，讀取 2026-09-30T10:52:25Z。採用 next_check ③原句「2026-09-29(Tue)～09-30(Wed) 檢查利率與外資條件；09-29 收盤核奇鋐與雙鴻差距」→ 第一段已對條件；雙鴻本週是上櫃弱側代表，奇鋐差距留 EP60 正式對帳。next_check ②（09-28 休市）→ 本稿窗口寫「上禮拜五跟這禮拜一休市」。next_check ⑤（嘉晶九月營收）→ 屬週五。
- error ledger（snapshot 7d4c5a43…）：採用 `EP34-記憶體`（整族單一標籤被族內分股打臉）與 `EP58-friday-no-change-events-as-airtime`，見自審 lessons。

## shared_research 採用

- `company:pcb-ccl:6213`（as_of 2026-09-01、available_on 2026-09-30，status sourced-research-not-ranking，檔 source_sha 15f3cb75…；本集副本 `ep59/cowork/shared-research.json` sha256 5938bfe5…）：採用其失效條件「毛利改善無法維持」→ 稿中聯茂條件「第三季要守在兩成以上，這個改善才站得住」。下次檢查：Q3 財報毛利率。
- `outcome:EP40-3231`（historical-excluded，週頻分類結果）：未採用，理由是原窗口 2026-07-27～07-31 的四象限評分與本週研究排序不同帳，不拿來當緯創勝率。

## 本週族群榜一字定調（R024：三候選交本人挑）

| 候選 | 兩維證據 | 採用狀態 |
|---|---|---|
| 換（稿內暫用） | 法人流向：上市外資兩天約 −330 億，聯發科一檔約 −280 億、記憶體五檔約 +220 億；廣度：全市場 1,173 漲／635 跌，記憶體 5／5 上漲、中位 +4.58%（全市場 +0.53%） | 本人未裁示；稿內先寫「換」，錄音時可換 |
| 散 | 廣度六成上漲＋櫃買 +0.99% 對加權 −0.18% | 候選 |
| 撐 | 光電中位 +2.27%、79% 上漲 | 候選；法人不跟 |

證據與窗口見研究包〈週三固定族群定調〉。這是候選，不冒充本人已定稿。

## 本集新詞候選（G4 #22，只留本檔，不改詞庫）

- 「研究換人，錢還不動」（開場與收尾換句話說各一次，R003）。
- 「量販店跟專賣店」（本集主比喻；已查 voice-profile §8 禁用表無此項或近親）。
- 「兩天繞一圈回到原點」。

## 規範衝突與交 Code 事項

1. 收尾句：R033 寫「下禮拜X見」，voice_profile §10 寫「星期X見」。週三下一集是本週五，「下禮拜五」會講錯日子，本稿採「星期五見」。
2. 九月營收申報日：研究包自註「不把 10/10(Sat) 當已確認公告日」，本稿改口播「十月上旬」；Q3 財報改「十一月中以前」。請 Code 依交易所日曆核實際期限。
3. 族群榜代表股角色：晶心科「做處理器設計授權」為主筆公司常識（綁定原料只有官方分類「半導體」）；雷科未寫子產業角色，因原料只有官方分類「電子零組件」。請 Codex 反證時核對。
4. 長度：稿 han 3,326（EP58 稿 4,576 → 實錄 19 分半）。預估本稿念完約 14–16 分鐘，低於整集 18–28 分鐘目標下緣；本人實錄常自加 30%–70%，本輪不為湊時長填資料。若 Code 認為第二段需再深，建議補聯茂 p.18 存貨／應收天數（本輪無 PDF 抽字工具，無法核期間口徑，未入稿）。
5. EP57 實錄未核（研究包缺口 ④）：本稿 W03 回收只講問題本身，不引用 EP57 具體數字。
6. 持倉：只講本人指定的「今天我買了緯穎的權證」；不推方向、價格、理由，也不接到緯創研究第一。第二段的聯茂、第一段的華邦電為 2026-09-21(Mon) 前集已確認買進，只作利益揭露。本人未說本週只有這筆交易，稿內未寫「本週只有這筆」。

## Notion

稿件與標題敘述已交 staged，Notion 待同步（Codex）；本輪無讀回回執。

## 作者自保旁白刪除（voice_profile §13B／§13C）

逐段問「刪掉這句，事實、數字、結論、查核點會變嗎？」刪／改：
- 「這一份算到昨天禮拜二，是四個交易日，起算跟族群榜不一樣」→ 只留「算到昨天禮拜二收盤」。
- 「這裡排的是新的一筆錢要先研究誰，跟我已經買進的南電、聯茂怎麼處理，是分開的兩件事」→ 刪，改成一句利益揭露。
- 「十五倍這個數字，來源是科技新報轉述美銀的報告，屬於媒體轉述」→ 保留來源狀態（SOURCE-STATUS，會改排序），改寫成一句直述。
- 「已經在賺的跟還在等的，我分開看」→ 改成「三十九倍靠的是現在已經在賺的產品」。
- 「第三季能不能守在兩成以上，還要看」→ 改成條件句「要守在兩成以上，這個改善才站得住」。
- 記憶體報價新聞刪「所以它解釋不了這兩天的買盤」防誤解句，只留收盤後發布的時間事實與下一關。
保留：追蹤報酬與本人成交分開（PERF-02）、外資推算口徑、EP58 條件結果、所有失效條件與驗證窗。

## Gate 原始輸出（attempt 2 舊版 script d4de1f12…；已隨 2026-09-30 修訂失效，現行見文末〈主筆修訂〉）

- `node tools/check-cowork-style.mjs ep59/cowork/staged/broadcast-script.md ep59/cowork/staged/title-and-description.md` → `"ok": true`，兩檔 findings 0（稿 han 3,326、em_dash 0、bold 0；標題敘述 han 337）。
- `node tools/run-cowork-handoff.mjs --episode ep59 --phase writing --mode check` → `COWORK_STAGED_PASS ep59 phase=writing path=ep59/cowork/staged/broadcast-script.md`／`COWORK_HANDOFF_CHECK_PASS ep59 phase=writing steps=1`，exit 0（對下方自審所綁的當版三檔）。只證明自審綁到當版與機械口吻檢查；不代替 Codex 跨模型反證、Claude 第二讀、recording-ready 或 Notion。

## 自審（唯一）

```cowork-self-review
{
  "schema_version": "cowork-self-review/1",
  "episode": "ep59",
  "reviewed_at": "2026-09-30T12:07:38Z",
  "sources": {
    "research": {
      "sha256": "7c1f369e06267d717bcbf759209911f592d7bb4bfebce449d24850923d745498"
    },
    "script": {
      "sha256": "c2d6ac2e686c6b38e982514aef66abfc54e6b8da45241dc6a74b66913dd4d15c"
    },
    "title": {
      "sha256": "e63ab2b39ed196d7e53c206f55c2c0f090400b904735f37dabd69e8f00a3b776"
    }
  },
  "answers": {
    "promise": {
      "answer": "開場用緯創兩天原地、聯茂兩天近 +5% 的價格對比丟出本集問題：研究第一從聯茂換成緯創，為什麼這四檔現股的新資金還不動。第二段用同層比較、R011 反推與失效條件回答；主題句、現金段與收尾都寫明是『四檔候選／這四檔現股』，標題（稿 H1 與標題檔）改成『四檔現股先留現金』，不再有無範圍的『新資金不動』，第三段本人原句『今天我買了緯穎的權證』因此不和前面衝突，也不需在第三段加解釋。",
      "anchor": "可是研究換人，這四檔現股的新資金還不動。"
    },
    "sequence": {
      "answer": "第一段：兩天窗口、外資 −330 億拆成聯發科與記憶體、EP58 條件結果、族群榜（晶心科／雷科、聯發科／雙鴻）、一字定調『換』與能講多滿：半導體與電子零組件各按自己的外資數字講分裂（半導體主要是聯發科被重賣；電子零組件外資另外賣兩百多億），不再把電子零組件的賣超歸給聯發科。再用一句把權值被賣接到 AI 伺服器鏈。第二段：對帳單、回收 W03 載板、四層位置、廣達反證、緯創反推與兩個賭點、聯茂與光聖、揭露、四檔現股現金、驗證條件、回扣開場。第三段只一句本人指定原句。",
      "anchor": "那權值被賣的這兩天，AI伺服器這條鏈上，研究的順位怎麼變？"
    },
    "listener": {
      "answer": "ODM、CCL、光纖先講做什麼再比較；量販店與專賣店一個比喻講每一百塊留多少。緯創的第二個賭點改成『八月衝到四千六百億之後，九月營收能不能站上模型基準的三千七百億』，和後面『到三千七百億以上才開始兌現、低於三千三百億往後排』同一組線，聽眾不會把九月落在三千七到四千六之間聽成失敗。聯茂毛利率改成明說兩個比較窗口：比第一季將近翻倍、也高過去年同期一成六，拿掉『四個候選裡改善最猛』，因為年對年欣興增加 11.73 個百分點、聯茂只有 6.44。",
      "anchor": "組裝代工廠像量販店，營業額超大，每賣一百塊留得很少。"
    },
    "delivery": {
      "answer": "三個固定單元都可直接念。本輪只動 Codex round-3 反證的四處與研究包同句，其餘段落未改；改後句子逐句朗讀過，沒有寫給審稿人的旁白。一字定調『換』仍是候選，本人未核准；緯創目前是否仍持有待本人回覆，稿內只講已驗歷史。本稿未經本版跨模型互審、Notion 未同步、未通過 recording-ready，不是可錄版。",
      "anchor": "最後講一下我這週的動作。今天我買了緯穎的權證。"
    }
  },
  "lessons": {
    "applied": [
      {
        "case_id": "EP34-記憶體",
        "change": "記憶體不只貼整族標籤：點名五檔、講全部上漲與中位數，並把『換』的續航條件綁在五檔外資買超能否延續，轉賣就退回。",
        "evidence": "第一，記憶體五檔的外資買超能不能延續；轉成賣超，換這個字就退回來，只剩價格擴散。"
      },
      {
        "case_id": "EP58-friday-no-change-events-as-airtime",
        "change": "週三不重唸 EP58 的欣興／南電／景碩／嘉晶營收線，只說九月營收出來再對；EP58 雙條件只報結果一段。",
        "evidence": "上禮拜五講的那幾條營收線，等九月營收出來再對。"
      },
      {
        "case_id": "EP58-owner-foreign-total-no-group-downgrade-20260925",
        "change": "依 editorial-method 2026-09-25 本人錄後裁決，外資總額 −330 億拆成聯發科約 −280 億與記憶體約 +220 億，不拿總額替整個電子業降級；本輪再把族群歸因收緊到各族群自己的成分股。",
        "evidence": "外資總額是負的，我不拿這個負號，替整個電子業降級。"
      }
    ],
    "next_check": "①2026-10-01(Thu)～10-02(Fri) 記憶體五檔外資是否續買、聯發科賣壓是否擴散到台積電以外權值（驗『換』）。②EP60 正式對帳 EP58 利率＋外資條件。③緯創九月營收對 3,300／3,700 億（低於八月 4,600.65 億不等於失效）、聯茂對約 49 億；申報期限由 Code 依交易所日曆核。④EP59 實錄到位後核對：一字定調本人採用哪個字、第三段是否只念權證一句、口播毛利率句有沒有講回『改善最猛』、族群句有沒有把電子零組件賣超講成聯發科。⑤本人回覆緯創目前是否仍持有後，依結果補揭露，不改研究排序。⑥研究包內部第 99、319 行『新資金現金優先』未逐處加範圍，範圍以第 12、354 行為準；日後引用這兩行要帶四檔現股範圍。"
  },
  "blocking_findings": []
}
```


## Code delivery 2026-09-30T10:52:52.329Z

> Code交付待修：DELIVERY_CLAUDE_INITIAL_REJECTED broadcast-script 第二段驗證句（c031）「緯創就先漲到一百九十二塊以上，研究空間會縮到跟聯茂差不多」事實錯：研究包 192.22 元是評分落到 50（低於聯茂 51），基準模型價 269.11 對 192.22 仍約 +40%，聯茂空間約 +10.6%；應改為「研究分數會掉到聯茂後面」。；本集把緯創升為研究第一，但 holdings-disclosure-ledger 3231 最新狀態為持倉（3231-reentry-2026-07-28，EP43 已公開），稿中只揭露被降級的聯茂與華邦電、未揭露緯創；須在緯創排第一附近以舊日期補一句持倉揭露。；第二段第一人稱「新的一筆錢，我還是先放現金／現在先動沒有比較划算」與第三段本人同日「今天我買了緯穎的權證」（緯創合併子公司）互相衝突；本人裁示第三段只講原句，應把第二段的現金優先改回研究包範圍（四候選之間、僅限 2026-09-30），不得在第三段加解釋。。看 data/delivery-jobs/ep59 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。

## 主筆修訂 2026-09-30T11:25:42Z（回應 Code delivery round-1 與 Code fix brief）

writer guard 由 Code 持有，本輪未 acquire／release；未改 canonical、registry、行情原料、卡片、Notion、audience brief。修前副本：repo 根 `.tmp/ep59-fix-20260930/`。

- 複核 Code 已修三處，全部成立：①對帳單逐檔 南電 +9.01、景碩 +5.06、欣興 +4.02、緯創 +2.77 漲；宏捷科 0.00 平；緯穎 −0.71、日月光 −0.87、技嘉 −1.23、英業達 −3.27 跌 → 四漲四跌一平（第二讀原寫「五漲三跌一平都對」是錯的，研究包同步已改）。累計七正二負不變。②192.22 元是評分 54→50 落到聯茂 51 之後，模型空間仍約 +40% 對聯茂 +10.6%，「研究分數會掉到聯茂後面」正確。③第二段兩句現金優先已收窄到「這四檔現股」。
- 本輪追加（最小幅）：
  1. 緯創利益揭露：在「緯創只領先聯茂一點點」後補「揭露一下，緯創我七月底重新買回過，聯茂是我九月二十一號買進的。」並刪掉原本現金段後單獨的聯茂揭露，兩檔併一句。依 ledger `3231-reentry-2026-07-28`（EP43 揭露）只講已驗歷史；本人正在回覆目前是否仍持有，稿內不稱還抱著也不稱已賣出。
  2. 開場「可是研究換人，錢還不動」→「可是研究換人，這四檔現股的新資金還不動」；標題（稿 H1 與標題檔）「錢為什麼還不動」→「新資金為什麼還不動」。理由：Code 只收窄了第二段，開場和標題仍是無範圍的「錢不動」，和第三段「今天我買了緯穎的權證」會被聽成言行不一。第三段一字未動、不加理由。
  3. 研究包 60 秒版 #6、研究優先序 #5 的現金優先補「四檔候選現股之間／不涵蓋本人其他交易」；持倉節與「研究假設與本人成交分開」補緯創揭露口徑與待回覆狀態。標題檔內部備查同步。
- 未解、不擋本稿：緯創目前持有狀態待本人回覆（稿句不依賴它）；一字定調「換」仍是候選；長度偏短（han 3,353）。
- 通讀四問後重簽唯一自審（上方區塊）；舊 SHA d4de1f12…／1e46c8fd…／15de1e24… 的自審已失效。
- `node tools/check-cowork-style.mjs ep59/cowork/staged/broadcast-script.md ep59/cowork/staged/title-and-description.md` → `"ok": true`，兩檔 findings 0（稿 han 3,353、em_dash 0、bold 0；標題敘述 han 339）。
- `node tools/run-cowork-handoff.mjs --episode ep59 --phase writing --mode prepare` → `COWORK_BRIEF_WRITTEN ep59 phase=writing inputs=122`／`COWORK_HANDOFF_PREPARE_PASS ep59 phase=writing steps=3`／`COWORK_HANDOFF_RECONCILED … state=DRIFT_REVALIDATION_REQUIRED`（稿件改版後需重驗，屬預期）。
- 狀態：本機稿與自審已交；**未經本版跨模型互審、Notion 待同步（Codex）、未跑 recording-ready，不是可錄版。**

## 主筆定點複查 2026-09-30T11:36:18Z（載板三家速度句）

writer guard 由 Code 持有，本輪未 acquire／release；未改 canonical、registry、原料、卡片、Notion、兩份 audience brief；未重抓行情。修前副本：repo 根 `.tmp/ep59-substrate-speed-20260930/`（稿 2b2742c0…、研究包 1069f721…、標題 9c9f456e…、review 87200cf3…）。

- 核對原始 JSON：`ep57/weekly-scorecard-2026-09-22-data.json` 與 `ep59/weekly-scorecard-2026-09-29-data.json` 的 `rows[].weekly.published_return_pct`。欣興 17.770768→4.017857、景碩 14.339623→5.060506 放慢；南電 7.373272→9.012876 加快。Code 的改正成立。
- 窗口長度：上一期 9/15→9/22 `trading_days_used`=6（含起點日，五個交易日），本期 9/22→9/29 為 4（三個交易日，9/25、9/28 休市）。改用每交易日平均，欣興 3.55→1.34、景碩 2.87→1.69、南電 1.47→3.00，方向不變，所以口播用總漲幅比較不會講反。研究包已補這段口徑。
- **追加發現的第二個錯（Code 改稿後仍留著）**：稿與研究包都寫載板三家「還是／仍是」漲最多的前三名。EP57 卡上一期前三是欣興 +17.77、日月光投控 +17.06、景碩 +14.34，南電 +7.37 排第四，所以「還是」不成立。本期前三確實是南電 +9.01、景碩 +5.06、欣興 +4.02。
- 改動（只此兩處）：
  1. 稿第二段對帳單：「還是漲最多的前三名」改成「漲最多的前三名，剛好是載板三家」；「上週／這週」改成「上一期／這一期」（對帳單是週二到週二，不是日曆週，跟前一句用詞一致）；景碩補「從一成四降到五趴」；刪「三家不能一起講成降速」這句寫給審稿人的旁白，改成「可是三家的速度不一樣」。
  2. 研究包〈每週對帳單〉關鍵變化：刪「仍是前三」、補上一期前三與窗口天數口徑。
- 標題敘述未改：內部備查只列本期數字，沒有速度或前三的比較句，SHA 不變。
- 通讀其他對帳單數字：四漲四跌一平、累計七正二負、景碩約四成四、南電三成五、緯創兩成八、英業達負一成一、宏捷科負三成四、緯創 −1.10→+2.77、英業達 +1.16→−3.27 本期最弱，皆與 JSON 相符。
- 未處理、交 Code：`ep59/audience-brief.json:30` 同類舊句（依指示不碰）。
- `node tools/run-cowork-handoff.mjs --episode ep59 --phase writing --mode prepare` → `COWORK_HANDOFF_PREPARE_PASS ep59 phase=writing steps=3`／`COWORK_HANDOFF_RECONCILED … state=DRIFT_REVALIDATION_REQUIRED`（改稿後預期）。
- `node tools/check-cowork-style.mjs …broadcast-script.md …title-and-description.md` → `"ok": true`，findings 0（稿 han 3,388、em_dash 0、bold 0；標題敘述 han 339）。
- 通讀四問後重簽唯一自審（上方區塊，SHA：研究 bad187fb…、稿 e525a6e7…、標題 9c9f456e…）；上一版 f9734556…／537cac22… 的自審已失效。
- 狀態：主筆定點重簽，**不是跨模型驗收，Notion 未同步，未跑 recording-ready，不是可錄版。**


## Code delivery 2026-09-30T11:48:31.052Z

> 互審執行失敗：DELIVERY_CODEX_REVIEW_FAILED。看 data/delivery-jobs/ep59 當輪 log；這不是稿件反證，不要求本機 Claude Code改稿。互審程序未交有效裁決，稿件暫不退修；下一次排程以同版來源重試互審，不叫主筆改稿。

## 主筆修訂 2026-09-30T12:07:38Z（回應 Codex round-3 跨模型反證四項）

writer guard 未由本輪 acquire／release；未改 raw、registry、canonical、卡片、past calls、兩份 audience brief、Notion。修前副本：repo 根 `.tmp/ep59-author-final-20260930/`（round-3 三檔快照 bad187fb…／e525a6e7…／9c9f456e…；review 2d12a8fb…）。

- 核對 Codex 已改四處，並回原料驗數字：
  1. 聯茂毛利率：`candidate-financials.json` 6213 單季 Q2 22.02%、2025Q2 15.59%（+6.44pp）、由累計減單季推得 Q1 約 11.42%；欣興 3037 年增 +11.73pp。Codex 研究包句成立；稿句「拿去年同期的一成六來比，也確實提高了」事實對但讀起來像辯解，改成「比第一季的一成一將近翻倍，也高過去年同期的一成六」，兩個比較窗口都講明、不再有最高級。
  2. 四檔現股範圍：標題（稿 H1、標題檔）改「四檔現股先留現金」、主題句改「四檔候選的研究順位換了，但這四檔現股的新資金還不動」，Codex 版成立未再改；開場、現金段、收尾本來已收窄，逐句核過。
  3. 緯創營收線：稿第二段 Codex 版成立（九月能不能站上模型基準三千七百億）。**研究包 60 秒版 #4 仍留「八月 4,601 億的營收水位能不能留住」未改到**，本輪補成「九月營收能否站上模型基準 3,700 億」並註明低於八月不等於失效、低於 3,300 億才代表單月墊高。
  4. 聯發科歸因：`sector-board.json` 聯發科屬半導體；研究包族群表半導體 144／194 上漲、外資 −339.1 億，電子零組件 138／205 上漲、外資 −246.7 億。Codex 版「半導體有聯發科被外資重賣」漏講半導體也是漲的家數多，後句「兩邊都是價格跟法人分裂」少了半邊依據；改成「半導體跟電子零組件，也都是漲的家數多、外資在賣：半導體主要是聯發科被重賣；電子零組件那邊，外資另外賣了兩百多億」。
- 未改、記入 next_check：研究包內部第 99、319 行「新資金現金優先」未逐處加範圍（範圍以第 12、354 行為準，非口播）。
- `node tools/check-cowork-style.mjs ep59/cowork/staged/broadcast-script.md ep59/cowork/staged/title-and-description.md` → `"ok": true`，兩檔 findings 0（稿 han 3,446、em_dash 0、bold 0；標題敘述 han 338）。
- `node tools/check-cowork-staged.mjs --episode ep59 --phase research --check` → `COWORK_STAGED_PASS ep59 phase=research`。
- `node tools/run-cowork-handoff.mjs --episode ep59 --phase writing --mode prepare` → `COWORK_BRIEF_WRITTEN ep59 phase=writing inputs=122`／`COWORK_HANDOFF_PREPARE_PASS ep59 phase=writing steps=3`／`COWORK_HANDOFF_RECONCILED … state=DRIFT_REVALIDATION_REQUIRED`（改稿後預期）；brief 只換 `staged_research_pack` 一個 SHA（bad187fb… → 7c1f369e…）。
- `node tools/run-cowork-handoff.mjs --episode ep59 --phase writing --mode check` → `COWORK_STAGED_PASS ep59 phase=writing`／`COWORK_HANDOFF_CHECK_PASS ep59 phase=writing steps=1`，exit 0。
- 通讀四問後重簽唯一自審（上方區塊，SHA：研究 7c1f369e…、稿 c2d6ac2e…、標題 e63ab2b3…）；round-3 bad187fb…／e525a6e7…／9c9f456e… 的自審已失效。
- 狀態：主筆當版自審，**不是跨模型驗收，Notion 未同步，未跑 recording-ready，不是可錄版。**
