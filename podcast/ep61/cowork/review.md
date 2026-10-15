# EP61 cowork review（週三 · 播出 2026-10-07(Wed)）

## 主筆寫稿紀錄 2026-10-07T08:52Z（本機 Claude Code，writing 階段）

writer guard 由本機 author runner 持有，本輪未 acquire／release；未改 registry、錄音綁定、已凍結原料、tools/、排程、canonical、`ep61/cowork/staged/audience-brief.json` 與 `ep61/audience-brief.json`；未寫 Notion、圖卡或發布。

- `node tools/check-cowork-brief.mjs --episode ep61 --phase writing --check` → `COWORK_BRIEF_PASS ep61 phase=writing inputs=106 path=ep61/cowork/brief.writing.json`。
- 方法原件一律讀 `ep61/cowork/method-snapshots/manifest.json`（brief_sha256 `244510dc…`）的 snapshot：cowork_workflow、owner_rulings（R001–R058，含 R034→R037、R035→R038→R040、R036→R045→R049、R043→R044、R047→R053／R055／R057 更正鏈）、voice_lexicon（A／B／C／G 區）、pre_write_transcript_review、voice_profile、audience_and_tone、production_guideline、editorial_method 全文；ep_planning_checklist 只讀 §-1／§1／§2.1／§2.3；episode_playbook、card_format_system、short_video_tagging、handoff_gate 未展開。

### 稿錄回看（步驟 5a，R046 上一集與上上一集）

- 工具：`python3 tools/script-vs-delivery.py --latest-before ep61` 比對 **EP59**（稿 `ep59/cowork/staged/broadcast-script.md`、實錄 `ep59/ep59-逐字稿.md`）；它跳過 EP60，因為 EP60 沒有 draft／staged 稿。EP60 實錄改讀已綁 `prior_actual_transcript` snapshot（`e69d99af…`，ASR 未聽校）人工對照。
- ①開場：EP59 生活開場（連假、分享會），EP60 直接進盤後很快加了耳機閒聊。只記錄，本集照固定招呼語直接進主命題。
- ②跳過候選：EP59 稿 29 段比對不到，多是族群榜收斂句、對帳單百分比細節與「十五倍是科技新報轉述」這類來源句；本集對帳單只留四個數字、不再寫來源旁白。
- ③他自己加的：EP59 58 段、EP60 大量臨場補充。形狀是「我自己的立場」：EP59 自加「CCL裡面我其實比較看好就只有聯茂」、EP60 自加「南電跟聯茂不斷的創新高」與「財報出來不一定就是利多出盡」。本集把聯茂當主角，開場直接回扣上週「價格跑得比財報快」，讓他有地方補自己的看法；不替他寫情緒。
- ④數字對不上：EP59 只有 1 個候選（59），無唸錯證據。EP60 本人用「每個月賺多少、一年賺多少、乘倍數」講估值，並說有聽眾反映倍數聽不懂；本集把本益比改用「二十五年的獲利」一句白話，再全部換成「現價要求一年每股賺多少」。

### 公開延續核對（Firstory／IG，本輪讀回）

- Firstory RSS：EP60 2026-10-02(Fri) 23:28、EP59 2026-09-30(Wed) 23:43 已上架；description 是上架說明，`audio_transcribed_this_run:false`，不當已聽口播。EP59 說明寫「聯茂 623 元換算 44 倍」，本集新增判斷是「一週再漲約 28%，生意證據變強、價格跑得更遠」，44 倍那段不重講。EP60 說明的載板十月營收線（欣興 170、南電 54、景碩 47 億）本週九月營收未進原料，稿內一句交代時間。
- IG：個人頁 HTTP 429，最新貼文清單是缺口；EP56 caption 已讀、卡面未逐張 SHA 核對。本集週三不以任何 IG 卡當母體，不需請本人補連結。

### 一字定調候選（R024，候選留此，口播只寫一個）

1. **料**（稿內採用，待本人錄音時決定是否換）：CCL 三家全漲、中位 +14.75% 對全市場 −0.21%，投信三家都淨買；三維資料，研究包建議。
2. **換**：週一外資買 719 億拉權值，週三權值熄火、上市上漲家數多 201 檔。
3. **窄**：加權三天 +2.74%，1,929 檔中 1,000 檔下跌、中位數為負；這是盤勢判斷，比較適合第一段，不是族群。
本人若改字，稿內「料」只出現在族群榜那段與續航條件句，替換即可。

### 新詞候選（R022，寫進稿讓本人取捨，不入詞庫）

- 「吞不吞得下來」（麵粉廠面對小麥漲價）、「墊到三十二塊」（價格把要求墊高）、「生意升級，價格降級」。錄後依實錄記保留／跳過。

### 本集主比喻

- 麵粉廠／麵包店／小麥（CCL／PCB／玻纖布與銅箔），查 voice_profile §8 禁用表未出現。錄完後才回寫禁用表（Code）。

### 交 Code 的問題（不擋本稿）

1. **持倉口徑衝突**：研究包〈持倉事實〉寫「本人沒有 CCL 持倉（ledger 無）」，但 `ep59/holdings-source.md`、`ep60/holdings-source.md` 與 EP59 公開口播都記 2026-09-21 買進聯茂；EP59 Code 反證另要求揭露緯創 2026-07-28 買回。稿內只揭露兩檔原日期「揭露一下，緯創我七月底重新買回過，聯茂是我九月二十一號買進的。」不稱續抱或已賣出；本人目前是否仍持有兩檔未在本輪確認。請 Code 核 ledger 解析為何漏聯茂。
2. **口播截點**：研究包第 1 項。稿用 2026-10-07(Wed) 收盤（required input `ep61/market-pack.json`、`sector-board.json`），late-start intake 只到 10/06；market-pack checker 仍 `PENDING_CHECKER`。
3. **上游產品歸屬**：族群榜句「上游做玻纖布、銅箔的幾家也跟著動」未點名，研究包說玻纖／銅箔歸屬是研究自組、需公司官網確認；若 Code 確認不了，可刪這半句，不影響定調三維。
4. 研究包第 3 項：族群榜卡面 7 強 3 弱沒有 CCL，口播主角與卡面不一致；稿已點名正式榜強勢南亞、弱勢耀穎與百達-KY。
5. 研究包第 9 項（checklist Ledger 只到 EP53）與課表 W05–W08「現在價格」待用 10/07 價重寫，照研究包回報，主筆未改課表。
6. 稿長 han 約 3,040，比 EP59（3,353）短；依 EP59 實錄是稿 163% 估，整集約 17–19 分鐘，落在目標下緣。

### 作者自保旁白刪除（voice_profile §13B／§13C）

逐段問「刪掉這句，事實、數字、結論、查核點會變嗎？」：
- 刪：初稿「三家都在賺AI的錢」改成「三家寫的理由都不一樣」（原句是推論，不是三家自填理由）；「得再往上走」改成「靠的是毛利率繼續往上，或營收再放大一截」（原句把條件講成必然）。
- 保留：「這是名單的追蹤報酬，跟我自己的成交成本分開算。」（名單含本人持倉標記，刪了會把追蹤報酬聽成本人損益）；「我只講到板材這一層，不升格成整個電子零組件。」（族群榜 LOCK 的能講多滿）；九月營收「最晚下禮拜一出來，再對」（查核點日期）；揭露句；三個反證與兩關失效條件。
- 全稿沒有「我不知道／查不到／沒有公開資料／不是叫你」類句子；口播不放免責。

### 前集編輯回饋

- `ep60/cowork/review.md` 不存在（2026-10-07 本輪查無），沿已綁 error_ledger。
- 另讀 `ep59/cowork/review.md` sha256 `5ab1f85532f8441f3a1140286ec697fe3b8e630142a505de10be552b4760a6b4`，讀取 2026-10-07T08:52Z。採用 next_check ③原句「緯創九月營收對 3,300／3,700 億（低於八月 4,600.65 億不等於失效）、聯茂對約 49 億」→ 稿內聯茂 49 億線沿用，緯創 3,300／3,700 億本集不重念（九月營收未出，屬 W06）。採用 EP59 Code delivery 反證「緯創升為研究第一卻未揭露緯創」→ 本集揭露句兩檔併一句。

### 檢查輸出

- `node tools/check-cowork-style.mjs ep61/cowork/staged/broadcast-script.md ep61/cowork/staged/title-and-description.md` → `"ok": true`，兩檔 findings 0。
- writing check 結果記在下方自審之後。

## 主筆修訂紀錄 2026-10-07T09:38Z（本機 Claude Code，writing 修訂輪，回應 Code delivery 09:23:55Z）

未重抓原料、未重做研究、研究包最終未改（見下）；未取得或釋放 cowork-session-guard；未改 registry、錄音綁定、已凍結原料、tools/、排程、audience-brief、本人持倉。`check-cowork-brief --check` 仍 `COWORK_BRIEF_PASS ep61 phase=writing inputs=106`。

- VAL-01：標題（稿 H1、標題檔）改「給 25 倍，現價要它賺到第二季速度的兩倍」；第85行「如果市場給二十五倍」改「如果用二十五倍來算」；第93行刪「市場對它們的要求」改「同樣用二十五倍算，現價要的每股獲利」；第107行改「用二十五倍算，三家現價要的一年獲利，都已經是第二季速度的兩倍」，價格與所需獲利分開；節目描述問句加「用 25 倍反推」。沒有新增合理價。研究包對應句交 Code（見下方〈研究包更正交 Code〉）。
- HOLD-01：口播第57行原交易日期照留，不補續抱或已賣；標題檔內部備查改記「目前部位狀態本輪未確認」。研究包兩處更正文字交 Code。
- CAUSE-01：第95行刪「第二季沒有發生」，改「三家第二季毛利率都往上，第三季的毛利率要等十一月的財報」；第103行刪「就是小麥把錢吃掉了」，留「掉下來，研究的位置就往後排」。研究包第200行、因子表「財」列、反證排序②的更正文字交 Code。
- TIME-01：第89行刪「生意沒有在一個禮拜裡變好三成，是價格先跑了」，保留 623→796 與 25 倍下 25→32 元的要求差分，未補旁白。
- VOICE-01：第23行只刪末分句「我不能拿『市場很熱』幫它背書」；盤面狀態、改看現價要求、c006 範圍判斷照留。
- **研究包更正交 Code（主筆沒改研究包）**：`ep61/cowork/staged/research-pack.md` 是 `brief.writing.json` 的 `staged_research_pack` 綁定輸入（sha256 `93593b0c…`、44,178 bytes），主筆一改，`run-cowork-handoff` 就報 `COWORK_STAGED_BLOCKED SHA 漂移 role=staged_research_pack`。本輪先改後還原，還原後 sha256 回到 `93593b0ced4e1c2e8f69eed39872e93a591612c1d43c14e63535a4bccc30167a`、44,178 bytes（mtime 是還原時間，沒偽造）。請 Code 在研究 lane 套用下列五處替換後重建 brief：
  1. 第200行「最強反證『原料成本吃掉毛利』：**第二季沒有發生**（三家毛利率都升）；第三季要等 11 月財報。」→「最強反證『原料成本吃掉調價』：已綁原件沒有原料成本拆解，毛利率升降不能單獨判定它有沒有發生（原料上漲可能被產品組合或稼動率抵銷，毛利率下降也可能是組合或稼動率變動）。第二季三家毛利率都升；第三季毛利率低於第二季即降級，查核窗口是 11 月財報。」
  2. 第220行「三家都是**研究位置，本人沒有 CCL 持倉**（ledger 無、今天只小買光寶科），不得稱續抱。」→「三家都是**研究位置**。持倉口徑：聯茂為本人 2026-09-21(Mon) 已確認買進（ep59／ep60 holdings-source），目前部位狀態本輪未確認，口播只揭露原日期，不稱續抱也不稱已賣；台光電、台燿無已確認交易紀錄。ledger 無聯茂標記不能否定本人交易。」
  3. 第313行「CCL 三家都沒有持倉，不得稱續抱。」→「聯茂 ledger 無標記，但本人 2026-09-21(Mon) 買進聯茂是前集已確認紀錄；目前部位狀態未確認，只揭露原日期，不稱續抱或已賣。台光電、台燿無已確認交易。」
  4. 龍頭排序段「三家現價都要求約兩倍於第二季的獲利速度」→「若用自選的 25 倍反推，三家現價要求的年度每股獲利都約是第二季年化速度的兩倍（25 倍是研究假設，不是市場已採用的倍數）」。
  5. 因子表「財」列反證欄改「第三季毛利要到 11 月才知道；原料成本沒有拆解，毛利率變動不等於原料成本變動」；反證排序②改「原料成本吃掉調價（沒有成本拆解，毛利率不能單獨判定；第三季毛利率低於第二季即降級）」。
- 作者自保旁白整稿重掃（§13B／§13C）：新改句都沒有交代查證過程；追蹤報酬與成交成本分開句、「只講到板材這一層」、揭露句、三反證與兩關條件照留。

## 主筆自審（唯一）

```cowork-self-review
{
  "schema_version": "cowork-self-review/1",
  "episode": "ep61",
  "reviewed_at": "2026-10-07T12:20:22Z",
  "sources": {
    "research": {
      "sha256": "945860d89061b4cd74285e4b6fced9b8a6e7f7391fe8f115e39ddb8cdb37977e"
    },
    "script": {
      "sha256": "ee4d4509c30ffa253bab7d403d63ae859ef21d66fa5c3743c45d1eb060455776"
    },
    "title": {
      "sha256": "f9c4bacf1922b41087b6f1b8e9e3b9a4ebbfbb4892be23d016deb59a7db6aefd"
    }
  },
  "answers": {
    "promise": {
      "answer": "開場仍問 CCL 三家誰把錢留下來、現價要求它們做到什麼。第二段承接依本人授權比較 A/B 後整合：以 B 為骨幹（本人在 EP59 實錄講過的看法→價格先跑→把範圍從上集跨三層縮到同一層），借 A 的跨鏈框架一句與「材料這一層」說法。結尾回答：台光電留最多、聯茂進步最快，用二十五倍算三家現價要的一年獲利都是第二季速度的兩倍，下禮拜一九月營收是第一個答案。標題、行情、持倉、25倍假設與不進新錢結論未動。",
      "anchor": "今天把範圍縮到同一層，只比同樣做CCL的三家：台光電、台燿、聯茂。"
    },
    "sequence": {
      "answer": "第一段不變。第二段：每週對帳單→上禮拜五（EP60）載板營收線→「再回到上禮拜三，第五十九集」→EP59 跨鏈框架、本人實錄的材料層看好聯茂、價格先跑、四檔排序→10/7 價格→排序維持→揭露原買進日期→市場瘋了還是生意變好、縮到同層三家→CCL 一句定義與樹脂／玻纖布／銅箔→麵粉廠比喻（低損耗需求）→兩件事（多付錢、小麥漲價吞不吞得下）→八月營收自填原因→第二季留下多少→25 倍反推→三反證→不進新錢→兩關與投信→回扣。A/B 都有的「一週又漲快三成」與開場同一題不重念，623→796 與排序只講一次。第三段不變。",
      "anchor": "那集我把緯創、聯茂、光聖放在一起看。"
    },
    "listener": {
      "answer": "新聽眾先聽到上集比的是同一筆 AI 錢流過組裝、材料、光纖三層，再聽到今天只比同層三家；CCL 入門縮成一句定義加做法，刪「上面走線、插晶片」與否定式「不是一整塊直接長出來的」。麵包比喻保留，因為它承載成本轉嫁（小麥漲價吞不吞得下），第93行反證回扣「小麥漲價」，script-focus 的 transmission-metaphor 角色也要它。兩版共有的「上禮拜五十九集」改成「上禮拜三，第五十九集」，避免聽成上禮拜五，前一段剛講過 EP60 的「上禮拜五講的載板營收線」。",
      "anchor": "第一次聽的朋友，CCL中文叫銅箔基板。"
    },
    "delivery": {
      "answer": "三個固定單元都在：第一段「接著是本週族群榜。」獨立一行、強弱代表與兩維以上數據；第二段第一句是每週對帳單；第三段只講本人 10/7 確認的小買光寶科。當版 ee4d4509 驗收：check-cowork-style 兩檔 ok、findings 0（han 3,132）；check-humanizer PASS 0；lint-deliverable podcast PASS 0；writing check PASS；隔離副本內 script-focus 只換 draft_sha256 即 PASS；隔離副本 recording-ready 只剩互審證據與產業地圖 draft SHA 兩項待 Code 重綁。Notion 唯一錄音版仍是舊版 909e758e，未經新一輪跨模型互審，這版不是可錄版。",
      "anchor": "接著是本週族群榜。"
    }
  },
  "lessons": {
    "applied": [
      {
        "case_id": "EP61-late-start-frozen-window-first-segment",
        "change": "第一段只用 2026-10-02(Fri)→2026-10-06(Tue) 兩日 frozen 數字，10/7 價格只在第二段且當句標日期；本次改版未動這兩處。",
        "evidence": "這集大盤跟族群榜的快照，截至10月6日禮拜二收盤，不含今天10月7日。"
      },
      {
        "case_id": "EP59-prior-call-callback-uses-actual-transcript",
        "change": "承接上集只寫 EP59 逐字稿講過的話（[01:00] CCL 裡面比較看好聯茂、[13:23]–[13:28] 往後排是因為價格、[14:30]–[14:34] 緯創第一聯茂第二光聖第三）；實錄、上架標題與說明都查無的「這四檔現股，新的一筆錢先留現金」不再寫成「我也說了」。",
        "evidence": "材料這一層，我講過我比較看好聯茂；可是它的價格先跑了，所以四檔候選排下來，緯創研究第一，聯茂第二，光聖第三，載板第四。"
      },
      {
        "case_id": "EP61-spoken-episode-number-ambiguity",
        "change": "本人 A/B 兩版的「上禮拜五十九集」口播會撞上前一段的「上禮拜五」（EP60），改成星期與集號分開講。",
        "evidence": "再回到上禮拜三，第五十九集。"
      }
    ],
    "next_check": "①Codex 驗本次修改；重綁 ep61/script-focus-contract.json 的 draft_sha256（角色與 counted set 不需改）及 data/industry-map-series-state.json 的 ep61/draft.md input_ref；再以既有同步程式更新 Notion 同頁 3f241c31-5276-817d-a139-f9510510ec62 並前後讀回，舊版 909e758e… 已不是當版。②2026-10-12(Mon) 前 CCL 三家九月營收對 7–8 月平均（197／59／49 億）、投信續買、外資對台燿轉買；載板 170／54／47 億；緯創 3,300／3,700 億。③實錄到位後核對本人是否照念「上禮拜三，第五十九集」、「材料這一層」與「第一次聽的朋友」三句，以及兩個日期句。④聯茂、緯創目前部位狀態仍未確認，口播只揭露原日期。"
  },
  "voice_defense_audit": {
    "script_sha256": "ee4d4509c30ffa253bab7d403d63ae859ef21d66fa5c3743c45d1eb060455776",
    "candidates_sha256": "741e86e03c511b22c802802d9d3939d2eea49d26b3d49d244a384ea3d013559b",
    "dispositions": {
      "c001": "KEEP",
      "c002": "KEEP",
      "c003": "KEEP",
      "c004": "KEEP",
      "c005": "KEEP",
      "c006": "KEEP",
      "c007": "KEEP",
      "c008": "KEEP",
      "c009": "KEEP",
      "c010": "KEEP",
      "c011": "KEEP",
      "c012": "KEEP",
      "c013": "KEEP",
      "c014": "KEEP",
      "c015": "KEEP",
      "c016": "KEEP",
      "c017": "KEEP",
      "c018": "KEEP",
      "c019": "KEEP",
      "c020": "KEEP",
      "c021": "KEEP",
      "c022": "KEEP",
      "c023": "KEEP"
    }
  },
  "blocking_findings": []
}
```

### writing check（自審後）

- `node tools/run-cowork-handoff.mjs --episode ep61 --phase writing --mode check` → `COWORK_STAGED_PASS ep61 phase=writing`／`COWORK_HANDOFF_CHECK_PASS ep61 phase=writing steps=1`（稿 han 3,048、findings 0；標題敘述 han 330、findings 0）。
- 狀態：三份 staged 與當版自審已交；**未經跨模型互審、Notion 待同步、未跑 recording-ready，不是可錄版。**
- 修訂輪重驗 2026-10-07T09:40Z：`check-cowork-style` 兩檔 `ok:true`、findings 0（稿 han 3,020）；`run-cowork-handoff --phase writing --mode check` → `COWORK_STAGED_PASS ep61 phase=writing`／`COWORK_HANDOFF_CHECK_PASS ep61 phase=writing steps=1`。自審 sources 綁稿 `94d0f6dd…`、標題 `eb42e524…`、研究包 `93593b0c…`（未改）。修訂後未再經跨模型互審，不是可錄版。


## Code delivery 2026-10-07T08:53:57.535Z

> 互審執行失敗：DELIVERY_CODEX_REVIEW_INVALID。看 data/delivery-jobs/ep61 當輪 log；這不是稿件反證，不要求本機 Claude Code改稿。互審程序未交有效裁決，稿件暫不退修；下一次排程以同版來源重試互審，不叫主筆改稿。


## Code delivery 2026-10-07T09:23:55.091Z

> Code交付待修：DELIVERY_CODEX_REJECTED VAL-01｜round-2/snapshot/title-and-description.md 推薦標題、broadcast-script.md:1、93、107：原句「現價已經要求兩倍的獲利」「三家現在的價格，都已經跑到第二季獲利的兩倍那裡」省略自選25倍前提，後句更把價格與獲利倍數混為一談。證據：research-pack.md:220、224–230 三家為 sensitivity_only，20/25/30倍反推要求不同，25倍是研究假設，沒有同期間同業前瞻倍數。採納 Claude memo 第1點。required action：主筆在標題及所有可獨立讀到的回扣句保留25倍條件，將價格與所需年度獲利分清；不將自選倍數說成市場已採用的倍數，不新增合理價。；HOLD-01｜round-2/snapshot/research-pack.md:220、313：「本人沒有 CCL 持倉」「CCL 三家都沒有持倉」與已確認聯茂買進紀錄衝突。證據：ep59/holdings-source.md、ep60/holdings-source.md 明列2026-09-21(Mon)聯茂買進；ep61/holdings-source.md及owner-confirmation僅確認2026-10-07(Wed)小買光寶科，不能反推舊部位已賣。採納 Claude memo 第2點。required action：更正研究包為原日期已確認買進、現有部位狀態未確認，保留口播第57行原交易日期，不擅補續抱或已賣，不因ledger無標記否定本人交易。；CAUSE-01｜候選 c023，broadcast-script.md:95 原句「第二個是小麥漲價，原料成本把調價吃掉；第二季沒有發生，三家毛利率都往上，可是第三季要等十一月的財報。」及第103行「掉下來，就是小麥把錢吃掉了」：毛利率升降不能唯一判定原料成本侵蝕是否發生。獨立最強反例：原料成本確實上升並吃掉部分調價，仍可被高毛利產品組合或稼動率改善抵銷，總毛利率照樣上升；反過來毛利率下降也可能是產品組合或稼動率變動。此為邏輯反例，非新增行情。證據：research-pack.md:199 明說沒有同規格售價、原料成本拆解且可能是組合或稼動率，第200、301–307卻稱第二季未發生；candidate-financials 的月營收備註只有聯茂自稱漲價、台燿自稱組合優化。required action：c023 改寫，刪除「第二季沒有發生」的因果斷言；同步更正研究包與第103行，保留Q2毛利改善、Q3低於Q2即降級及11月查核窗口，不把毛利變動直接等同原料成本變動，不另加研究自保旁白。；TIME-01｜候選 c021，broadcast-script.md:89 原句「生意沒有在一個禮拜裡變好三成，是價格先跑了。」：已綁資料無法證成這一週的生意沒有改善三成。證據：research-pack.md:19–20、201、284–285 僅Q2及7–8月財務、九月未進已綁原料；「生意」也沒有明確營收或獲利指標。required action：c021 改寫，保留可重算的623→796及25倍下24.9→31.84的價格／獲利要求差分，刪去當週基本面沒有改善三成的斷言；不以新增防誤解或查詢過程旁白補救。；VOICE-01｜候選 c003，broadcast-script.md:23 原句「這會改變我看這禮拜主題的方式：材料股是真的強，可是它強在一個外資轉賣、投信也在賣的盤，我不能拿「市場很熱」幫它背書。」：本段末分句「我不能拿『市場很熱』幫它背書」只重述作者為何不採某種說法；刪去後，市場窄、材料強、外資投信轉賣、改看現價要求及下一查核點全部保留，符合本輪刪句測試。證據：本行前段已交代盤面，後句已明說改看價格；voice_profile快照§13B/§13C及voice_lexicon G1 #1要求刪去不改判的作者旁白。required action：只CUT此末分句，保留c003前面的盤面狀態與後續價格問題；不一概禁用第一人稱、不誤刪c006範圍判斷或SOURCE-STATUS。Claude memo對c003全KEEP的裁定不採納。。看 data/delivery-jobs/ep61 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。錄前最先處理：VAL-01｜round-2/snapshot/title-and-description.md 推薦標題、broadcast-script.md:1、93、107：原句「現價已經要求兩倍的獲利」「三家現在的價格，都已經跑到第二季獲利的兩倍那裡」省略自選25倍前提，後句更把價格與獲利倍數混為一談。證據：research-pack.md:220、224–230 三家為 sensitivity_only，20/25/30倍反推要求不同，25倍是研究假設，沒有同期間同業前瞻倍數。採納 Claude memo 第1點。required action：主筆在標題及所有可獨立讀到的回扣句保留25倍條件，將價格與所需年度獲利分清；不將自選倍數說成市場已採用的倍數，不新增合理價。。本集兩輪付費互審額度已用完，交 Code 檢查；Cowork 不需反覆重交或等待自動第三輪，不自行重置額度。


## Code delivery 2026-10-07T09:39:53.120Z

> 本集兩輪付費互審額度已用完，交 Code 檢查；Cowork 不需反覆重交或等待自動第三輪，不自行重置額度。


## Code delivery 2026-10-07T09:41:00.578Z

> Code交付待修：DELIVERY_CLAUDE_INITIAL_REJECTED HOLD-01 殘留｜round-3/snapshot/research-pack.md 第220行「三家都是研究位置，本人沒有 CCL 持倉（ledger 無、今天只小買光寶科）」與第313行「CCL 三家都沒有持倉，不得稱續抱」未更正。證據：ep59/holdings-source.md、ep60/holdings-source.md 記 2026-09-21(Mon) 聯茂已確認買進；口播第57行與標題檔備查已正確揭露，只剩研究包錯；研究包會被 Notion／圖卡下游讀。主筆因 writing brief SHA 綁定不能改，已在 ep61/cowork/review.md 第73行起列替換文字交 Code。required action：Code 在研究 lane 把兩句改為「聯茂 2026-09-21(Mon) 已確認買進、目前部位狀態未確認、不稱續抱」，重建 brief 後再送互審；口播稿不需再改。；CAUSE-01 殘留｜round-3/snapshot/research-pack.md 第200行「最強反證『原料成本吃掉毛利』：第二季沒有發生（三家毛利率都升）」與第307行「②原料成本吃掉調價（第二季未發生，第三季未知）」未更正。證據：同檔第199行自承沒有同規格售價與原料成本拆解、毛利上升也可能來自產品組合或稼動率；口播第95、103行已依 Codex round-2 改掉這個因果斷言，研究包與稿件現在互相矛盾。required action：Code 同一次研究 lane 更正，把「第二季沒有發生／未發生」改為「第二季三家毛利率上升，但原料成本是否侵蝕無法從已綁原件分辨；第三季待 2026-11-14(Sat) 財報」，不加新行情。。看 data/delivery-jobs/ep61 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。


## 主筆整稿自審重簽 2026-10-07T09:51:02Z（本機 Claude Code，研究包更正後）

- 起因：Code 已在研究 lane 原字套用本檔〈研究包更正交 Code〉六處替換，研究包 sha256 `93593b0c…` → `f7461673e6a1b8be99958154383d1f7f50c5e4bd4ab571d4dad692087cfb401b`；writing prepare 重建 106 個 binding。舊自審綁舊研究包 SHA，失效，本輪重新通讀後重簽，不是機械換 SHA。
- 實讀：method-snapshots（editorial_method〈最後整稿責任〉四問與自審 schema、cowork_workflow），三份 staged 全文，round-2 Codex 五項、round-3 Claude initial 兩項，ep61/holdings-source.md 與 owner-confirmation。未重抓行情、未重做研究、未改三份稿、原料、tools、Notion、registry、持倉。
- 反駁題結果：①光寶科：稿只講「今天我小買了光寶科」，研究包第311–312行限定只涵蓋 10/07、不表示全部持倉只有光寶科，沒有被推成全部持倉。②毛利率：研究包第200、304、307行與稿第95行都不再拿毛利率升降判定原料成本有沒有吃掉調價；第103行毛利率只當降級條件。③25 倍：稿 H1、第85、87、89、91、93、107行，標題檔推薦標題與描述，研究包第220、224–230、295行全帶條件；沒有遺失。
- 殘留不擋：標題檔內部備查第34行是更正前說法（已記 next_check ⑥）；一字定調、兩檔目前部位狀態、上游歸屬照舊待確認。
- 狀態：僅主筆自審；未經新一輪跨模型互審、Notion 未同步、未跑 recording-ready，不是可錄版；不重置互審額度、不要求下一輪。
- 重驗 2026-10-07T09:51Z：`run-cowork-handoff --phase writing --mode check` → `COWORK_STAGED_PASS ep61 phase=writing`／`COWORK_HANDOFF_CHECK_PASS ep61 phase=writing steps=1`；`check-cowork-style` 兩檔 `ok:true`、findings 0（稿 han 3,020）。三份 staged SHA 自審前後不變。


## Code delivery 2026-10-07T09:53:43.051Z

> Code交付待修：DELIVERY_CODEX_REJECTED HOLD-02｜既存 canonical ep61/audience-brief.json:51，minimum_context_for_newcomer 原句「主持人沒有持有這三家」仍是未獲確認的持倉斷言。證據：該檔 SHA256 ffc6bdf1d9d6f047bb2d948410ba10f76e19af6647cbbc83da616b5fcbe31715；round-4/snapshot/research-pack.md:220、313 已明示本人 2026-09-21(Mon) 買進聯茂、目前部位狀態未確認；broadcast-script.md:57 揭露原買進日期；ep59/holdings-source.md、ep60/holdings-source.md 留有已確認交易，ep61/holdings-source.md 明示今天小買光寶科不能代表全部持倉。歷史買進不能證明目前續抱，但目前未確認更不能寫成沒有持有。本任務要求既存 canonical 保留不重寫，所以不能用新 proposal 迴避此衝突後簽收。required action：退回本機 Claude Code／交付主責，在其獲授權的修訂入口解決既存 audience brief 的窄幅持倉口徑衝突，改用已確認的原買進日期與目前狀態未確認，重新綁定／送審；不要求本人重新回答已綁交易、不補續抱或賣出、不改口播、不以我本輪直接覆寫 canonical 解決。。看 data/delivery-jobs/ep61 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。錄前最先處理：HOLD-02｜既存 canonical ep61/audience-brief.json:51，minimum_context_for_newcomer 原句「主持人沒有持有這三家」仍是未獲確認的持倉斷言。證據：該檔 SHA256 ffc6bdf1d9d6f047bb2d948410ba10f76e19af6647cbbc83da616b5fcbe31715；round-4/snapshot/research-pack.md:220、313 已明示本人 2026-09-21(Mon) 買進聯茂、目前部位狀態未確認；broadcast-script.md:57 揭露原買進日期；ep59/holdings-source.md、ep60/holdings-source.md 留有已確認交易，ep61/holdings-source.md 明示今天小買光寶科不能代表全部持倉。歷史買進不能證明目前續抱，但目前未確認更不能寫成沒有持有。本任務要求既存 canonical 保留不重寫，所以不能用新 proposal 迴避此衝突後簽收。required action：退回本機 Claude Code／交付主責，在其獲授權的修訂入口解決既存 audience brief 的窄幅持倉口徑衝突，改用已確認的原買進日期與目前狀態未確認，重新綁定／送審；不要求本人重新回答已綁交易、不補續抱或賣出、不改口播、不以我本輪直接覆寫 canonical 解決。。本集兩輪付費互審額度已用完，交 Code 檢查；Cowork 不需反覆重交或等待自動第三輪，不自行重置額度。


## Code delivery 2026-10-07T10:07:35.941Z

> 錄前驗收未過；稿件未宣稱可錄。請Code讀 data/delivery-jobs/ep61/attempt-1.log 補實際缺件；不可偽造mtime、研究或放寬gate。


## 主筆窗口修訂 2026-10-07T10:34:03Z（本機 Claude Code，full recording gate 揭露窗口問題後）

- 舊版窗口：第一段大盤週報與族群榜用 `ep61/market-pack.json`／`ep61/sector-board.json` 的三日窗（2026-10-02(Fri)→2026-10-07(Wed)），但本集候選底是 late-start、`data_cutoff.price_as_of=2026-10-06(Tue)`，gap `air_date_market_session_intentionally_excluded` 要求口播說出 as-of 並明說不含 10/7。舊開場還用「今天聯茂七百九十六」當市場 hook。舊互審 ACCEPT 綁舊 bytes，不延用。
- 新版修法：第一段只用 `ep61/editorial-intake-sources/late-start/market-pack.late-start.json`（sha256 `69eed312…114eb9`）與 `sector-board.late-start.json`（`ac9d3406…6efc6`），與 `editorial-intake.late-start.json` receipt 一致；窗 2026-10-02(Fri)→2026-10-06(Tue) 兩個交易日。開口「這集大盤跟族群榜的快照，截至10月6日禮拜二收盤，不含今天10月7日。」聯茂 796 hook 移到第二段 W04 回收，當句標「價格就換成今天，10月7日的收盤」。第二段每週對帳單（10/6）、CCL 盈利、25 倍條件、原交易日期、九月營收與 Q3 條件全部保留，最新價未倒退；兩句改成 10/6 也成立的說法（外資「禮拜二已經轉成賣超」、投信「這禮拜到禮拜二三家都在買」）。第三段不動。第一段第37行「能不能…能不能」雙重否定改成正面查核句。另修兩處既有 humanizer 翻案腔。
- 第一段兩日數字出處（程式自原件計算，未重抓）：加權 48,475.74→49,822.55（+2.78%）、櫃買 426.93→430.86（+0.92%）；全市場普通股 1,929 檔 673 漲／1,148 跌，中位 −0.47%；10/05 上市 364／631、外資 +719.0 億、投信 −52.9 億；10/06 加權 +110.51 點、上市 462／519、外資 −66.6 億、投信 −142.6 億；10/06 普通股成交前十：台積電 536、聯發科 496、聯電 459、南亞 332、台達電 307、台光電 303、台燿 302、金像電 274、聯茂 255、鴻海 250 億；CCL 三家 860 億＝普通股合計 12,411 億的 6.9%。台積電 +3.40%、聯發科 −0.61%；半導體 207 檔 67 漲、中位 −1.13%；電子零組件 209 檔中位 −0.17%。CCL：台光電 +15.62%、聯茂 +15.23%、台燿 +8.33%（中位 +15.23%）。法人淨股數（`editorial-intake-sources/research/market-history.json` b116b038…，10/05＋10/06）：投信 台光電 +578、聯茂 +1,285、台燿 +1,954 張；外資 台光電 +555、聯茂 +1,971、台燿 −563 張。強弱代表取 frozen 與 canonical 族群榜交集：冠西電 +20.92%（成交 11.1 億）、應廣 +20.66%（5.5 億）、南亞 +12.69%（10/06 成交 332 億）；耀穎 −18.82%、百達-KY −17.95%。
- brief 舉例的「銓寶、台晶」在 frozen 族群榜查無同名列；光聖 +1.54%、艾訊 +2.65%、州巧 +4.31% 都不在 board 強勢代表，所以都沒用，改用實讀的 board strong／weak 交集。
- 交 Code（不擋錄音）：研究包 `f7461673…` 第一段仍是三日口徑，主筆依所有權不改；請研究 lane 把上列兩日數字補成 frozen 附錄後重綁。late-start market-pack `validation.overall=PENDING_CHECKER`，第一段指數／法人數字待 checker。
- 驗證：`lint-deliverable --profile podcast` PASS 0；`check-humanizer` PASS 0；`check-cowork-style` 兩檔 findings 0；第一段 as-of／排除今天／air-date 廣度三條用 check-recording-ready 同一組 regex 在記憶體驗過（命中、命中、0 句）。voice 候選 24 句以 `tools/lib/voice-defense-candidates.mjs` 在記憶體重算（方法以 round-5 重現 599145d3… 驗證），全部 KEEP。未跑 recording-ready 本體、未互審、Notion 未同步，不是可錄版。


## 主筆自審重簽 2026-10-07T10:37:26Z（本機 Claude Code，script-focus comment 插入後）

- 實讀當版三份：稿 `909e758e…`、標題 `f9c4bacf…`（未變）、研究包 `f7461673…`（未變）。
- 公開文字未動的證明：把 12 行 `<!-- script-focus … -->` 刪掉、在「先講CCL在做什麼。」後補回被合併的空行，重算 sha256＝`232533e2…`，與 10:34 自審所簽 bytes 完全相同。12 個 role 各出現一次，位置對得上敘事功能（研究題／資金換手／相對強度／定調／範圍反例／轉場／前集回收／產業鏈／比喻／盈利排序／現金選擇／答案查核）。
- voice 候選以 `tools/lib/voice-defense-candidates.mjs`＋delivery 同一 ledger 序列化重算：舊 bytes 重現 `25cb474b…`（方法驗證），新 bytes 24 句、id 與文字全同、只差行號，ledger sha `50a2d863…`，24 句仍 KEEP。
- 數字再核（對 10:34 窗口修訂摘要）：第一段兩日 +2.78%、1,148／1,929 跌、中位 −0.47%、10/05 +1,236 點／364 漲 631 跌／外資 +719 億、10/06 外資 −66.6／投信 −142.6（兩日 −195.5 快兩百億）、CCL 860 億＞台積電 536 億、6.9%、CCL 中位 +15.23%、台燿 +8.33%／外資 −563 張、強弱代表皆相符；第二段 623→796、25 倍 24.9→31.84（+27.8% 快三成）、238／68.8、Q2 年化 110／32／14；第三段只講今天小買光寶科。標題檔第 9、21 行兩窗口揭露與稿一致，內部備查第 26 行已標明不是第一段口播數據。
- 四問與 lesson 內容不變（只綁新 SHA）。blocking_findings 空。未互審、Notion 未同步、未跑 recording-ready，不是可錄版。


## Code delivery 2026-10-07T10:50:17.878Z

> Code交付待修：DELIVERY_CODEX_REJECTED WINDOW-01｜round-6/snapshot/research-pack.md:16–19、38、68–84、111–143：凍結研究包仍宣告以 2026-10-07(Wed) 為口播截點，三日盤面與週三定調表均用 2026-10-02(Fri)→2026-10-07(Wed)，但同輪 broadcast-script.md:12、20、33–42 及 title-and-description.md 已明示第一段只用截至 2026-10-06(Tue) 的兩交易日。證據：研究包台燿 +6.17%、外資 −1,500 張、三家成交占比 4.32%；口播對應 +8%、−五百多張、近 7%。本輪獨立由 brief 綁定 late-start sector-board 與 research/market-history 重算兩日台燿 +8.33%、外資 −562.788 張，2026-10-06(Tue) 三家成交 859.85 億／全市場普通股 12,410.21 億＝6.9286%，證明口播有原件支撐，不能用三日表替它簽收。required action：退回本機 Claude Code／研究與交付主責，於獲授權入口窄修研究包資料截點、第一段盤面、四維定調及相關候選理由，附既有兩日原件 path／sha／窗口；三日資料如保留，須明標備查不供第一段消費。第二段 2026-10-07(Wed) 個股價格與每週對帳單 2026-10-06(Tue) 截點各自保留，完成重綁及新輪凍結後送審；不抓新行情、不要求修改本輪口播或標題。；WINDOW-02｜既存 canonical ep61/audience-brief.json:37–38、58、66：族群榜 named_subject／current_conflict 與 evidence 仍是三日窗，包含「加權三天漲 2.7%」「週三權值熄火」、CCL +14.75%、外資台燿約 −1,500 張、843 漲／1,000 跌，與 round-6 第一段兩日口播不一致。證據：本輪 exact canonical SHA256 263bac90013edc75b5e93a442d0711893f88d7bcc14256f5e18b121ab7df311d，副本 data/delivery-jobs/ep61/review-evidence-round-6/existing-canonical-audience-brief.json；本輪 late-start 原件重算 1,929 檔／1,148 跌／中位 −0.47%、CCL 中位 +15.23%、台燿外資 −562.788 張。既存 audience 是下游 canonical，不可用 proposal 另造一份繞過此衝突。required action：由本機 Claude Code／交付主責在獲授權入口同步改族群榜窗口與相應 evidence 為 2026-10-02(Fri)→2026-10-06(Tue)，或明確分開三日備查與第一段採用數據；保留第二段估值底稿及已修好的聯茂歷史買進揭露，重新綁定送審。研究／主筆即可解決，無須本人補交易或裁定。。看 data/delivery-jobs/ep61 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。錄前最先處理：WINDOW-01｜round-6/snapshot/research-pack.md:16–19、38、68–84、111–143：凍結研究包仍宣告以 2026-10-07(Wed) 為口播截點，三日盤面與週三定調表均用 2026-10-02(Fri)→2026-10-07(Wed)，但同輪 broadcast-script.md:12、20、33–42 及 title-and-description.md 已明示第一段只用截至 2026-10-06(Tue) 的兩交易日。證據：研究包台燿 +6.17%、外資 −1,500 張、三家成交占比 4.32%；口播對應 +8%、−五百多張、近 7%。本輪獨立由 brief 綁定 late-start sector-board 與 research/market-history 重算兩日台燿 +8.33%、外資 −562.788 張，2026-10-06(Tue) 三家成交 859.85 億／全市場普通股 12,410.21 億＝6.9286%，證明口播有原件支撐，不能用三日表替它簽收。required action：退回本機 Claude Code／研究與交付主責，於獲授權入口窄修研究包資料截點、第一段盤面、四維定調及相關候選理由，附既有兩日原件 path／sha／窗口；三日資料如保留，須明標備查不供第一段消費。第二段 2026-10-07(Wed) 個股價格與每週對帳單 2026-10-06(Tue) 截點各自保留，完成重綁及新輪凍結後送審；不抓新行情、不要求修改本輪口播或標題。。本集兩輪付費互審額度已用完，交 Code 檢查；Cowork 不需反覆重交或等待自動第三輪，不自行重置額度。


## 主筆最後自審 2026-10-07T11:10:44Z（本機 Claude Code，round-6 窗口更正後）

- 通讀當版 staged 研究包 `945860d8…`、口播 `909e758e…`、標題 `f9c4bacf…`（後兩檔與前版同 bytes）及 `ep61/audience-brief.json` 族群段。round-6 兩項 required action：研究包第一段盤面／四維定調／族群榜已換 2026-10-02(Fri)→2026-10-06(Tue) 兩日 frozen 數字並列三份來源 SHA，三日表只標10/7盤後備查，原三日數字只出現在「不作第一段」對照句；受眾簡報族群段 named_subject／current_conflict／evidence[1]、[3] 為兩日口徑——兩項判定已修。
- 定點數字一致：加權+2.78%、673漲／1,148跌、中位−0.47%；CCL中位+15.23%（台光電15.62／聯茂15.23／台燿8.33）；台燿外資約−563張；860億／12,410.21億=6.93%。第二段25倍為條件敏感度非合理價、聯茂只揭露2026-09-21(Mon)原買進日期不稱續抱、第三段只今天小買光寶科——研究包與口播一致。
- 未重抓、未跑 full delivery。殘留一處：受眾簡報頂層 current_conflict 省略25倍前提（AUD-VAL-01，寫入 blocking_findings，交 Code）。不是可錄版，Notion 未同步。


## 主筆定點驗收 2026-10-07T11:12:31Z（本機 Claude Code，AUD-VAL-01）

- 實讀 canonical `ep61/audience-brief.json`（sha256 `f8a84e6529d39dc82e1b79fbe2b8af3d27266be80bec36c2a2dd890692ae3938`）逐欄對照前版（`d3c27c12f5af15f2b15679769e848b5aa8f360498585265ab4d92520a33c26c0`）：唯一差異是頂層 current_conflict 末句，新句與 AUD-VAL-01 required action 逐字相符；其他欄位、族群／估值 scopes 全同 bytes。
- 對研究包〈固定價格的條件敏感度〉：25倍下台光電約2.2、台燿約2.1、聯茂約2.3倍，「約兩倍」並標明25倍是研究假設，條件與口播、標題一致。全檔再無未帶條件的「兩倍」句。族群榜 scope 兩日窗與研究包第一段一致。
- 自行重算三份：research `945860d8…`、script `909e758e…`、title `f9c4bacf…`，與自審綁定相同。AUD-VAL-01 解除，blocking_findings 清空；四問、lesson、voice audit 不變。
- 未重抓、未跑 delivery、未動稿／標題／其他來源。未互審、Notion 未同步、未跑 recording-ready，不是可錄版。


## Code delivery 2026-10-07T11:13:01.767Z

> 唯一錄音版（10ce0f6fc21e）：https://app.notion.com/p/EP-61-CCL-25-3f241c315276817da139f9510510ec62
> page_id: 3f241c31-5276-817d-a139-f9510510ec62
> draft source: ep61/cowork/staged/broadcast-script.md SHA256 909e758e3bcc59342a82858e173139f004713d5b83e5b4d3e2fe73d01d7f8955
> title source: ep61/cowork/staged/title-and-description.md SHA256 f9c4bacf1922b41087b6f1b8e9e3b9a4ebbfbb4892be23d016deb59a7db6aefd
> readback_at: 2026-10-07T11:22:03.894Z
> 受管理block IDs與內容識別：data/delivery-jobs/ep61/latest.json recording_version；共67 blocks。錄前驗收通過，圖卡與公開發布另驗。


## Code delivery 2026-10-07T11:23:36.641Z

> 唯一錄音版（10ce0f6fc21e）：https://app.notion.com/p/EP-61-CCL-25-3f241c315276817da139f9510510ec62
> page_id: 3f241c31-5276-817d-a139-f9510510ec62
> draft source: ep61/cowork/staged/broadcast-script.md SHA256 909e758e3bcc59342a82858e173139f004713d5b83e5b4d3e2fe73d01d7f8955
> title source: ep61/cowork/staged/title-and-description.md SHA256 f9c4bacf1922b41087b6f1b8e9e3b9a4ebbfbb4892be23d016deb59a7db6aefd
> readback_at: 2026-10-07T11:23:47.113Z
> 受管理block IDs與內容識別：data/delivery-jobs/ep61/latest.json recording_version；共67 blocks。錄前驗收通過，圖卡與公開發布另驗。


## Code delivery 2026-10-07T11:33:36.874Z

> 唯一錄音版（10ce0f6fc21e）：https://app.notion.com/p/EP-61-CCL-25-3f241c315276817da139f9510510ec62
> page_id: 3f241c31-5276-817d-a139-f9510510ec62
> draft source: ep61/cowork/staged/broadcast-script.md SHA256 909e758e3bcc59342a82858e173139f004713d5b83e5b4d3e2fe73d01d7f8955
> title source: ep61/cowork/staged/title-and-description.md SHA256 f9c4bacf1922b41087b6f1b8e9e3b9a4ebbfbb4892be23d016deb59a7db6aefd
> readback_at: 2026-10-07T11:33:46.413Z
> 受管理block IDs與內容識別：data/delivery-jobs/ep61/latest.json recording_version；共67 blocks。錄前驗收通過，圖卡與公開發布另驗。


## Code delivery 2026-10-07T11:43:37.844Z

> 唯一錄音版（10ce0f6fc21e）：https://app.notion.com/p/EP-61-CCL-25-3f241c315276817da139f9510510ec62
> page_id: 3f241c31-5276-817d-a139-f9510510ec62
> draft source: ep61/cowork/staged/broadcast-script.md SHA256 909e758e3bcc59342a82858e173139f004713d5b83e5b4d3e2fe73d01d7f8955
> title source: ep61/cowork/staged/title-and-description.md SHA256 f9c4bacf1922b41087b6f1b8e9e3b9a4ebbfbb4892be23d016deb59a7db6aefd
> readback_at: 2026-10-07T11:43:48.097Z
> 受管理block IDs與內容識別：data/delivery-jobs/ep61/latest.json recording_version；共67 blocks。錄前驗收通過，圖卡與公開發布另驗。

## 主筆整稿重審 2026-10-07T12:16:15Z（本機 Claude Code，author attempt-2 18:30 窗，EP59 承接改版後）

- 起因：19:50 另一個 Claude（本人授權的 EP59 承接修稿，`ccl-callback-request.md`）改了稿，SHA `909e758e…`→`7d702880…`，舊自審失效；author runner 因此叫本輪模型。那個 session 在等本 author job 釋鎖才寫 review，所以由本輪做最後整稿與重簽，避免兩邊互等。原稿備份 `ep61/cowork/broadcast-script.pre-ep59-callback-20261007.md`（= `909e758e…`）。
- 讀：`check-cowork-brief --check` → `COWORK_BRIEF_PASS ep61 phase=writing inputs=107`；method-snapshots 的 cowork_workflow、owner_rulings、voice_lexicon、pre_write_transcript_review、voice_profile、audience_and_tone、production_guideline、editorial_method 全文；context-2-1830-writing.json 的 source_policy；研究包 `945860d8…` 全文；EP59 逐字稿 [01:00]–[02:00]、[14:01]–[15:37]。未重抓行情、未跑研究 prepare。
- 稿錄回看（5a，R046）：`script-vs-delivery.py --latest-before ep61` 比 EP59（稿 `ep59/cowork/staged/broadcast-script.md`／實錄 `ep59/ep59-逐字稿.md`），EP60 無稿被跳過、實錄另讀。①EP59 生活開場（只記錄，本集固定招呼語直進主命題）；②跳過 29 段，含「四檔現股的新資金還不動」「研究順位換了」這類結論句；③自加 58 段，最重要是自加「CCL裡面我其實比較看好就只有聯茂」與「緯創七月底買回、聯茂9/21買回」；④數字對不上 1 個候選（59），無唸錯證據。
- EP59 承接判讀：改版用本人實錄講過的「比較看好聯茂」與四檔排序做回扣，比原稿「新的一筆錢先留現金」更貼實錄（後者 EP59 實錄 0%），所以保留改版、不還原現金句；本集不進新錢的結論仍在第二段結尾單獨講。未重念 623→796 與排序第二輪。
- 公開延續：Firstory RSS 本輪讀回 EP60／EP59 上架說明（不是已聽口播，音檔未轉錄）；IG 個人頁 HTTP 429，缺口照記，EP56 只讀 caption、卡面未逐張核對。本集不以 IG 卡為母體。
- 作者自保旁白刪除（§13B／§13C）：逐段刪句測試，只刪一句「先用最白話的方式講本益比。」（作者預告怎麼講，刪掉後定義句、數字、結論都不變）。保留：as-of 與 10/7 換價兩句（日期口徑）、「這是名單的追蹤報酬，跟我自己的成交成本分開算」（不寫會把追蹤報酬聽成本人損益）、「只講到板材這一層」（族群榜能講多滿）、揭露句、三反證與兩關條件。voice 候選 23 句（`tools/lib/voice-defense-candidates.mjs` 重算，ledger sha `741e86e0…`）全 KEEP。
- 驗證：`check-cowork-style` 兩檔 ok:true、findings 0（稿 han 3,132）；writing check 結果見下一行。標題、研究包未改；未取得或釋放 guard；未寫 Notion、圖卡、canonical、audience-brief、持倉。這版未互審、Notion 仍是舊版，不是可錄版。
- writing check 2026-10-07T12:16Z：`run-cowork-handoff --phase writing --mode check` → `COWORK_STAGED_PASS ep61 phase=writing`／`COWORK_HANDOFF_CHECK_PASS ep61 phase=writing steps=1`。自審綁 script `ee4d4509…`、title `f9c4bacf…`、research `945860d8…`。


## Code delivery 2026-10-07T12:16:36.120Z

> Code交付待修：DELIVERY_RECEIPT_OWNER_EDIT_PRESERVED。看 data/delivery-jobs/ep61 當輪原文反證與log。稿件需改時由本機 Claude Code整合、重簽當版自審；同版不重抓原料。

## 主筆 A/B 比較與整合 2026-10-07T12:20:22Z（本機 Claude Code，本人授權 `ep61/cowork/ccl-callback-request.md`）

- 授權：request 轉述本人原話「好交代claude看哪一個比較好，放進notion的ep61」。本人沒有選定 A 或 B；以下是主筆的選擇與理由。範圍只動第二段 EP59 承接與 CCL 入門，不換研究結論、不抓行情、不改外部 checkout。
- 實讀：current `cowork-workflow.md`、`editorial-method.md` 全文（17 份 method snapshot 逐檔驗 SHA，皆與 root 同 bytes）；`voice-profile-奎叔.md`、`voice-lexicon-奎叔.md`、`pre-write-transcript-review.md` 全文；`decisions/owner-rulings.jsonl` 逐條摘要；當版 staged 全稿、`script-focus-contract.json` 全文、研究包定點（EP59 延續、傳導鏈、W04 回收表、缺口列）；EP59 實錄 `ep59/ep59-逐字稿.md`（sha256 `9793b7be…`，transcript-receipt `asr_draft`，未人工聽校）[00:00]–[02:30]、[08:11]–[15:37]、[19:50]–[20:42]；EP59 staged 稿；EP59 Firstory 標題與說明（上架文字，不當口播）。未逐欄通讀 `brief.writing.json`（由 writing check 機械驗證），card／shorts／playbook／checklist／handoff／course 快照未展開，`audience-and-tone.md`、`production-guideline.md` 由 attempt-2 那輪全文讀過、我未重讀。
- EP59 實錄錨點：[01:00]「CCL裡面我其實比較看好就只有聯茂」（`transcript-gap-recovery.json` 以 small／large-v3 重聽補回）；[09:31]–[09:33]「同一筆錢呢 流過這幾層 那每一層留下來的錢就差很多」；[10:13] 把聯茂每百元留 16 元說成「淨利率」，研究口徑是本業營益率，新稿不引用這組數字也不用「淨利率」；[13:23]–[13:28] 聯茂不排前面「是因為價格」；[14:30]–[14:34] 緯創第一、聯茂第二、光聖第三；載板 ASR 寫「排第一次」，`recording-corrections.md` 第31行列未確認，稿沿 EP59 稿「第四」。實錄 [14:26]–[14:48]、上架標題與說明都沒有「新的一筆錢先留現金」。
- A／B 比較：
  - 承接：A 先交代上集跨三層的比較框架，新聽眾知道為什麼要比「留下多少」；B 先講本人自己的看法和一週變化，再明說「今天把範圍縮小，只比同樣做銅箔基板的三家」，跟本集同層比較接得最直。
  - 重複：兩版都有「一個禮拜過去，又漲快三成」，現稿第53、55行已有 623→796 與排序維持；兩版的「生意好在哪／現在股價要它賺多少」也和開場第7行是同一題。整段貼上會重念一輪。
  - 口播：兩版的「上禮拜五十九集」念出來像「上禮拜五，十九集」，而前一段剛講「上禮拜五講的載板營收線」（EP60）。A 的「現在就得追問」偏書面，「還值不值得買」把問題導向買賣判決，本集只做二十五倍條件反推（VAL-01）；「先記一件事」是對聽眾下指令。B 連三問，加上現稿「市場瘋了還是生意變好」會變四問；「一個禮拜又漲快三成。生意變好」連在一起，容易聽成生意一週就變好（TIME-01 退過同型句）。B 的入門句把規格提高接到「多收的錢能不能留下來」，和麵粉廠兩件事是同一條傳導。
  - 選擇：B 當骨幹，借 A 的跨鏈一句與「材料這一層」；不整段貼上。
- 整合（對原稿 `909e758e…`，備份 `ep61/cowork/broadcast-script.pre-ep59-callback-20261007.md`）：①「再回收上禮拜三的結論」→「再回到上禮拜三，第五十九集」；②原排序句改成 EP59 跨鏈框架＋「材料這一層，我講過我比較看好聯茂；可是它的價格先跑了」＋四檔排序，刪「可是我也說了，這四檔現股，新的一筆錢先留現金」（理由見上；本集第95行不進新錢結論不動）；③「上禮拜我說聯茂讓位，原因是價格先跑。這禮拜它又…」改「聯茂這禮拜又…」，避免同一理由連講兩次、也避免「它」接到前一句的光聖；④「這就是今天的主題」改成「今天把範圍縮到同一層，只比同樣做CCL的三家」；⑤入門刪「先講CCL在做什麼」、「上面走線、插晶片」、否定式「不是一整塊直接長出來的」，改「第一次聽的朋友，CCL中文叫銅箔基板」一句定義，樹脂／玻纖布／銅箔做法保留。用「材料這一層」而不寫「CCL裡面」，一是跨鏈三層用同一套名稱（組裝／材料／光纖），二是 script-focus 契約要求每個講到 CCL／板材的段落都有角色標記、每個角色只能用一次，承接段寫 CCL 就得新增角色，而契約是 canonical、主筆不改。
- 麵包比喻保留：它承載成本轉嫁與毛利（客人肯不肯多付、小麥漲價吞不吞得下），第93行反證回扣「小麥漲價」，契約 transmission-metaphor 角色也要求；刪掉會斷傳導。
- 流程疏失（照實記）：我 11:50:27Z 改 staged 稿後沒有在同一個動作重簽自審，author runner 11:53:36Z 判定 `WRITING_REVIEW_REQUIRED`，自動啟動 18:30 窗 attempt-2 付費寫稿（claude-opus-5-5，1,362,784 ms、US$4.31，見 `data/author-jobs/ep61/latest.json`）。期間我停止寫入、沒有動鎖。那一輪沿用本改版，只再刪「先用最白話的方式講本益比。」並在 12:16:15Z 重簽；delivery 12:16:36Z 回 `DELIVERY_RECEIPT_OWNER_EDIT_PRESERVED`，沒有自動採用。這筆費用是稿與自審沒有一起交造成的。
- 驗收（當版 `ee4d4509…`）：`check-cowork-style` 兩檔 ok、findings 0（han 3,132，原稿 3,128）；`check-humanizer` PASS 0；`lint-deliverable --profile podcast` PASS 0；`run-cowork-handoff --phase writing --mode check` → `COWORK_STAGED_PASS`／`COWORK_HANDOFF_CHECK_PASS`；voice 候選 23 句（原 24 句少了被刪的否定句）全 KEEP，ledger `741e86e0…`。`voice-edit-verify.py` 原稿對 7d702880 版 FAIL「中文數字多了五十九」，本次是結構修訂、不走只改口吻，所以自審不填 voice_revision。隔離副本（/tmp，含 `.tmp/post-close/latest.json`，正式檔未動）：script-focus 只換 draft_sha256 即 PASS；原稿副本 recording-ready READY；新稿副本只剩兩項 BLOCK——「Code錄前互審證據：來源或提案與雙簽版本不同」與產業地圖 `episodes[5].input_refs[8] SHA 漂移：ep61/draft.md`，產業地圖 draft_anchor 第95行未動。
- 交 Codex：驗本次修改；重綁 script-focus 契約 draft_sha256 與產業地圖 ep61/draft.md input_ref；以既有同步程式更新 Notion 同頁 `3f241c31-5276-817d-a139-f9510510ec62`，前後讀回。**Notion 尚未更新。**
- 未動：canonical（draft／title／research／audience-brief／script-focus 契約）、標題檔、研究包、鎖、付費互審收據、registry、持倉、Notion。

## 錄後逐字稿 Notion 同步（2026-10-10 11:50 +08:00）

`node tools/build-transcript-reading-projection.mjs ep61` 建 `ep61/ep61-逐字稿.notion.md`（506 句，sha256 5200a3d6…）；Codex 非主筆唯讀驗證 PASS（`data/notion-transcript-sync/ep61/codex-verify/summary.md`）；`sync-transcript-to-notion.mjs --append-only --apply` 追加 7 blocks、刪除／封存 0，全頁讀回 PASS，readback_at 2026-10-10T03:50:34.620Z，回執 `data/notion-transcript-sync/ep61/notion-append-sync-state.json`。內容為正式上架音檔 ASR 初稿，未全篇聽校。

## 逐字稿錯字校對與 Notion 改版（2026-10-10 12:2x +08:00）

本人要求「核對錯字」。Codex 提 59 條、Claude 逐條審過全採，新增 `tools/asr-fixes.json` ep61 段。正式 `ep61/ep61-逐字稿.md`（authority g1）未重建；Notion 用 `data/transcript-proofread/ep61/sandbox/candidate/ep61/ep61-逐字稿.notion.md`（506 句）以 `--append-transcript-revision --history-canonical ep61/ep61-逐字稿.notion.md`（= 11:50 append-only 回執的 canonical 5200a3d6…）替換尾段，雙 CAS，讀回 PASS，回執 `data/notion-transcript-sync/ep61-r2/`。49 句待回聽見 `data/transcript-proofread/ep61/proposed-fixes.json`。
