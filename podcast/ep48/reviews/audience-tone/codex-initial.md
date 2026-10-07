REVIEWER: Codex
MODEL: gpt-5.6-sol
REVIEW_SUBJECT_SHA256: 0aa3aeabe8b4f62c9e479c50a3597c8f45591167188d469778bb525337d34194

# EP48 Audience / Tone Initial Review

這是 Codex 在未讀取另一名 reviewer 結論前完成的 frozen initial review。判斷對象是上列 subject 綁定的 11 份 current artifacts；另外只為 `VIS-01`／`VIS-02` 實看三組 carousel 現有的 14 張 PNG。機器 gate 通過不取代本次語意裁決。

## 逐份 artifact findings

1. `draft.md`
   - 優點：奇鋐／創意的同格反向結果、八檔完整分母、除息還原、下一次開獎日期都寫得具體。
   - 問題：公開敘事把內部判定製程搬上檯面，且出現對觀眾的直接指令。
   - exact anchors：
     - `### 先講尺，再講分數`
     - `我叫你不要進場，那它之後不噴，就是這句話有用。`
     - `這是上禮拜五發卡那一刻就寫死在契約裡的，今天我拿原本那把尺開，一個字都沒改。`

2. `ep48-逐字稿.md`
   - 優點：真實口播保留奎叔的個人操作、認錯與公開對帳，09:57 的大小型股分歧判讀很乾脆。
   - 問題：主命題到 06:30 才開始；20:49–20:55 與 24:01–24:03 出現減碼／下車／購買導向；音檔結尾沒有唸到一次性的「非投資建議／不報明牌」。
   - exact anchors：
     - `好,那我們直接進入第一段。`
     - `其他三個就是叫大家說可以稍微,`
     - `減碼或者是下車齁。`
     - `因為反而越便宜,`
     - `越值得大家去購買嘛。`
     - `韭菜之聲,祝大家買進就漲停,賣出就跌停,我是奎叔,下禮拜三見。`

3. `ep48.srt`
   - 已逐 cue 核對 642 個 SRT block；內容對應真實錄音，但仍是 raw ASR 表面，保留多筆股名／專名錯字與同一批導向句。
   - exact anchors：
     - `就是我覺得是一個很棒的買點。`
     - `減碼或者是下車齁。`
     - `越值得大家去購買嘛。`
     - `我是魁叔,`

4. `ep48.逐字稿.txt`
   - 這份 current artifact 不是可交付的乾淨逐字稿；大量專名仍是 raw ASR，例如奇鋐／創意、大聯大／川湖／台光電與節目名都被轉錯。它既然被納入 handoff subject，就不能把可讀性當作已通過。
   - exact anchors：
     - `那我覺得講最有意思的就是奇鴻創業,`
     - `下禮拜四是大連大跟川喜的出現,`
     - `是臺空電的出席。`
     - `久待之聲,`

5. `recording-binding.json`
   - MP3、draft、title、rundown、research 與兩組錄前卡皆有 SHA；`下週族群風向` 也誠實列為錄後追加、未假裝由音檔逐檔背書。
   - 尚未有 owner sign-off；本 review 不把 `signed_off_by: null` 說成已簽。
   - exact anchor：`正式錄音於 24:13 明說下週族群表態圖卡會稍後另做並於 IG 公布；此系列是錄後追加素材，不應假裝由音檔逐檔背書。`

6. `shorts.json`
   - Clip 1 對新觀眾較完整：opening card 先給加權／櫃買反差，cue 147 同時給主角與答案。
   - Clip 2 雖在前 8 秒報出「3 中、2 失準」，但 `EP46 四象限卡`、八檔與「中／失準」在第一個名單出現前沒有最低背景；陌生人知道分數，不知道這個分數在量什麼。
   - exact anchors：
     - `權值股被買回，中小型股沒跟上`
     - `加權 +0.65%｜櫃買 -0.69%`
     - `八檔開獎：3 中、2 失準`
     - `EP46 四象限卡 · 八檔開獎`

7. `title-and-description.md`
   - current title 有主角、量能衝突與方向性問題；描述留下四個懸念，沒有先把節目答案全部講完。
   - 但檔內已自證 live description 被 Firstory 壓成一段且收尾重複；current 本機修正版不等於線上瑕疵已修。
   - exact anchors：
     - `EP.48｜成交值一週掉三分之一，指數卻收紅｜外資買超 283 億，為什麼我不當它是轉強？`
     - `上架描述沒有分行。`
     - `本檔上面的版本已修正為一句；線上那份沒有回頭改`

8. `voice05-candidates.json`
   - 兩筆 candidate 均已逐筆裁處；詳見 `codex-voice05.json`。
   - `VOICE05-ef67b4516ec28d8cff0e7247` 是 current audience directive，需 rewrite；不是 first-person self strategy。
   - `VOICE05-8a4f830f091e20f710f2f97e` 是明示「未採用」的候選標題回顧，可 retain，並以 current 正式標題作另一 unit 的 `recap_source`。

9. `上週大小事開獎/EP48-上週大小事開獎.html`
   - 與它自己的 carousel override 對齊：四個已公布事件、消息後價格與目前立場都有；新觀眾不必先聽 EP46 才能看懂每頁。
   - exact anchors：
     - `四件事都公布了。這次只對兩個答案：消息後價格怎麼走，以及我現在看好還是看壞。`
     - `需求偏多、價格分歧；下一期續強才算第二次確認。`

10. `下週族群風向/EP48-下週族群風向.html`
    - 卡面實際主角是豐泰、富喬、萬海、大聯大、強茂、楠梓電、興勤與下週四象限；但 brief 把此 scope 設成 `audience_binding: episode`，繼承的主角卻是奇鋐／創意，語意綁定錯誤。
    - 末頁還公開列出逐格精確篩選規則，與「不要把研究製程印給觀眾」及卡面禁方法論解釋相衝。
    - exact anchors：
      - `下週正式 7 檔`
      - `豐泰 9910`
      - `每個交易日至少一方買超 · 全週外資投信都買 · 週漲跌在 ±3% 內 · 產業確認`
      - `新進要週漲逾 20% · 續留要外資投信各買超 500 張`

11. `每週台股大小事/EP48-每週台股大小事.html`
    - 與自己的 carousel override 對齊：PCE／GDP、輝達、央行年會、三檔除息各有公開時間、事前立場與下一個回看條件。
    - exact anchors：
      - `PCE、輝達財報、央行年會是下週三件大事；三檔除息另做價格校正。市場若轉向，就從公開答案回頭對。`
      - `AI 需求目前偏多，但我不先押財報數字；下一季營收指引和毛利率能不能一起守住，才是這次的答案。`

## 21 checks

### AUD-01 — PASS

Brief 有分開 `observed_facts`／`inferences`／`unknowns`／`forbidden_inferences`，current 公開文案沒有把年齡、職業或投資年資猜成事實。實際口播用條件句而非宣稱全體受眾屬性。

- anchor：`ep48-逐字稿.md`｜`那如果你今天是偏向價值投資的話,`
- caveat：`我相信大家就是說,這,很悶啦,` 有讀情緒傾向，已併入 `VOICE-02` 而非把 AUD-01 說成毫無風險。

### AUD-02 — PASS

Episode 層明確選 `newcomer` 為 primary、`loyal` 為 secondary，不是兩篇各寫一半；兩組 override carousel 也各自重新定義主角與衝突。

- anchor：`audience-brief.json`｜`"primary_entry_state": "newcomer"`
- caveat：`下週族群風向` 的 scope binding 指到錯的 episode 主角，列為 `AUD-04` BLOCK。

### AUD-03 — BLOCK

Podcast 規範要求 45 秒內到主命題，真錄音卻從薩克斯風、見面會與騷擾閒聊到 06:30 才進第一段。Clip 1 本身合格；Clip 2 的 machine 8 秒答案不等於陌生人已知道分數在量什麼。

- anchor：`ep48-逐字稿.md`｜`其實在禮拜三錄製的時候,我錄製現場環境有人在吹薩克斯風,其實我那時候很擔心說會不會收音收到。`
- anchor：`ep48-逐字稿.md`｜`好,那我們直接進入第一段。`
- anchor：`shorts.json`｜`權值股被買回，中小型股沒跟上`

### AUD-04 — BLOCK

Clip 2 先用 `EP46 四象限卡` 與「3 中、2 失準」這組系列內梗，卻沒有在第一次名單／分數前補「八檔是上週公開點名、這週按原條件對帳」的最低背景。另外 `下週族群風向` 繼承奇鋐／創意的 episode audience subject，但卡面實際是七檔新名單，scope receipt 語意錯綁。

- anchor：`shorts.json`｜`EP46 四象限卡 · 八檔開獎`
- anchor：`下週族群風向/EP48-下週族群風向.html`｜`下週正式 7 檔`
- anchor：`audience-brief.json`｜`"scope": "下週族群風向"`

### JOB-01 — BLOCK

主文與卡面直接呈現「尺／契約／逐格條件」，重心落到判定製程，不只是交付結果。這正是 canonical 禁止搬到公開面的研究流程。

- anchor：`draft.md`｜`### 先講尺，再講分數`
- anchor：`draft.md`｜`這是上禮拜五發卡那一刻就寫死在契約裡的，今天我拿原本那把尺開，一個字都沒改。`
- anchor：`下週族群風向/EP48-下週族群風向.html`｜`每個交易日至少一方買超 · 全週外資投信都買 · 週漲跌在 ±3% 內 · 產業確認`

### JOB-02 — PASS

事件內容沒有停在科普：ADI 接回伺服器實體需求與輝達下一季指引，聯準會接回利率條件與高估值科技股，除息接回三檔股價還原。

- anchor：`上週大小事開獎/EP48-上週大小事開獎.html`｜`產業偏多、價格中性；先看下一季指引能不能落到營收。`
- anchor：`每週台股大小事/EP48-每週台股大小事.html`｜`先看美債殖利率，再看高估值科技股有沒有跟著轉向。`

### VOICE-01 — PASS

主要問句後都有方向性答案，強數字後也有白話 verdict。Clip 1 的標題、opening card 與 cue 147 直接對上。

- anchor：`shorts.json`｜`權值股被買回，中小型股沒跟上`
- anchor：`ep48-逐字稿.md`｜`所以今天的這種0.65的收紅,我不會把它馬上說它是轉強的證據。`

### VOICE-02 — BLOCK

人稱沒有守住 speech act。`我叫你不要進場` 的受詞仍是觀眾，不是主持人的自我策略；真錄音又把三格說成叫大家減碼／下車，並說越便宜越值得大家購買。這些都超過中性問句或「我會怎麼做」。

- anchor：`draft.md`｜`我叫你不要進場，那它之後不噴，就是這句話有用。`
- anchor：`ep48-逐字稿.md`｜`其他三個就是叫大家說可以稍微,減碼或者是下車齁。`
- anchor：`ep48-逐字稿.md`｜`越值得大家去購買嘛。`

### VOICE-03 — BLOCK

Draft 連續用方法課與防衛句解釋自己沒有改規則，卡面也以精確條件呈現研究機制；這不是自然的不整齊，而是把內部審核語言推到觀眾面。

- anchor：`draft.md`｜`在報數字之前，我要先把一件事講清楚，不然這集會被聽成我在自我安慰。`
- anchor：`draft.md`｜`這不是我今天為了數字好看才這樣定義`
- anchor：`下週族群風向/EP48-下週族群風向.html`｜`贏大盤超過 2 個百分點＝失準`

### VOICE-04 — BLOCK

內容有多處誠實邊界，但真音檔在明確買點／購買敘述後，直接以 IP 句結束，沒有唸 draft 規定的一次性「非投資建議／不報明牌」。因此不能以文字稿有 disclaimer 代替錄音 currentness。

- anchor：`ep48-逐字稿.md`｜`就是我覺得是一個很棒的買點。`
- anchor：`ep48-逐字稿.md`｜`越值得大家去購買嘛。`
- terminal anchor：`ep48-逐字稿.md`｜`韭菜之聲,祝大家買進就漲停,賣出就跌停,我是奎叔,下禮拜三見。`

### VOICE-05 — BLOCK

兩筆 candidate 都有 current judgment，但第一筆必須 rewrite；它不能用「句首有我」偽裝成 first-person self strategy。

- anchor：`draft.md`｜`我叫你不要進場，那它之後不噴，就是這句話有用。`
- anchor：`title-and-description.md`｜`錄音前 .tmp 草稿的候選標題是 「上禮拜叫你別追的那檔跌了一成，叫你埋伏的那檔沒動」，未採用。`
- structured receipt：`reviews/audience-tone/codex-voice05.json`

### CHAN-01 — BLOCK

Podcast 真錄音把 6 分半暖場放在主命題前；Clip 2 用熟客標籤當陌生人入口；上架描述 live 版又被壓成一段。三者都是載體適配問題，不能靠本機檔排版良好算過。

- anchor：`ep48-逐字稿.md`｜`好,那我們直接進入第一段。`
- anchor：`shorts.json`｜`EP46 四象限卡 · 八檔開獎`
- anchor：`title-and-description.md`｜`上架描述沒有分行。`

### MEAS-01 — PASS

沒有宣稱已找到爆款公式；假說與單一 primary metric 事先寫明，且 metric 直接對應「跌＝看錯」誤讀。

- anchor：`audience-brief.json`｜`先解釋『勸退格』再報命中率，聽眾對 37.5% 這個數字的負面誤讀會下降`
- anchor：`audience-brief.json`｜`留言／私訊中把『跌＝看錯』當前提的比例`

### READ-01 — BLOCK

真音檔本身有自然口語感，但 handoff subject 同時把 raw `ep48.逐字稿.txt` 當 current artifact；它有大量專名錯字，讀者不可能把「奇鴻創業／大連大跟川喜／久待之聲」當作可自然閱讀的奎叔成品。要嘛修正，要嘛不要把 raw surface 當 final artifact 綁進 handoff。

- anchor：`ep48.逐字稿.txt`｜`那我覺得講最有意思的就是奇鴻創業,`
- anchor：`ep48.逐字稿.txt`｜`下禮拜四是大連大跟川喜的出現,`
- anchor：`ep48.逐字稿.txt`｜`久待之聲,`

### VIS-01 — PASS

已實看三組共 14 張 current PNG；各組封面在縮圖尺度仍能辨識系列、主角／問題與頁面角色。資料頁的小字不是 240px 的主語，主標與主要 verdict 仍清楚。

- anchor：`上週大小事開獎/EP48-上週大小事開獎.html`｜`上週大小事開獎`
- anchor：`下週族群風向/EP48-下週族群風向.html`｜`下週誰先表態？`
- anchor：`每週台股大小事/EP48-每週台股大小事.html`｜`每週台股大小事`

### VIS-02 — PASS

三組 carousel 都只有最後一頁使用深底；末頁分別收在第四件事件、除息校正、以及七檔四象限總結，沒有換成無關格言。

- anchor：`上週大小事開獎/EP48-上週大小事開獎.html`｜`需求偏多、價格分歧；下一期續強才算第二次確認。`
- anchor：`下週族群風向/EP48-下週族群風向.html`｜`下週共 7 檔。①②找機會，③④擋風險。`
- anchor：`每週台股大小事/EP48-每週台股大小事.html`｜`三檔先還原股息，再看真漲跌`

### PERF-01 — PASS

八檔成果在同一頁先完整交付：0 大中、3 中、2 失準、3 平手，沒有只拿奇鋐跌一成或單一輸家主導成果頁。

- anchor：`下週族群風向/EP48-下週族群風向.html`｜`0 大中`
- anchor：`下週族群風向/EP48-下週族群風向.html`｜`3 中／8 檔`
- anchor：`下週族群風向/EP48-下週族群風向.html`｜`扣 3 平手後 3／5`

### PERF-02 — PASS

分母八檔、三筆平手、計分分母五檔、觀察窗、除息還原與相對加權報酬指數口徑都寫出；也沒有把八檔追蹤結果說成主持人的持股損益。

- anchor：`下週族群風向/EP48-下週族群風向.html`｜`本週實際窗 2026-08-17(Mon)→2026-08-21(Fri) · 失準項目不回頭改寫`
- anchor：`下週族群風向/EP48-下週族群風向.html`｜`還原總報酬扣加權報酬指數`

### VAL-01 — BLOCK

`valuation.applies=true`，但 current 成品沒有回答奇鋐／創意或七檔名單各自「漲過後目前價格位置是否由財報撐住」。利率假設打折與「價格已噴」只是宏觀／動能判讀，不是個股估值回答；真錄音反而直接說權值股是很棒的買點。

- anchor：`draft.md`｜`誰在替你算估值倍數的時候還把降息當成既定前提，那個倍數要打折。`
- anchor：`ep48-逐字稿.md`｜`就是我覺得是一個很棒的買點。`
- anchor：`下週族群風向/EP48-下週族群風向.html`｜`富喬 1815`

### VAL-02 — BLOCK

Current output 沒有逐 subject 的估值方法，也沒有把績效截止日、估值日、最新財報日放在同一個可核位置。Brief 的「大盤相對位置＋不估目標價」不能代替奇鋐／創意／七檔各自該用 P/E、P/S 或 P/B 的方法與 as-of。

- anchor：`audience-brief.json`｜`大盤層採相對位置判讀：加權／櫃買一週報酬、成交值與法人流向；個股層不估目標價，只把尚未證實的降息假設視為估值倍數需打折的條件。`
- anchor：`下週族群風向/EP48-下週族群風向.html`｜`下週正式 7 檔`

### VAL-03 — BLOCK

真錄音把「價格更便宜」直接推到「更值得大家購買」，沒有接 EPS、毛利率、營益率、ROE 或資本結構品質；這正是把價格低誤寫成便宜可買。ADI 的品質數字不能替穎崴或其他個股補作財報檢查。

- anchor：`ep48-逐字稿.md`｜`因為反而越便宜,`
- anchor：`ep48-逐字稿.md`｜`越值得大家去購買嘛。`
- contrast anchor：`上週大小事開獎/EP48-上週大小事開獎.html`｜`ADI 營收 40.2 億美元、調整後每股盈餘（EPS） 3.45 美元；下一季營收指引中值 43 億美元。`

## Initial decision

INITIAL-DECISION: BLOCK

最小 blocking set：

1. Podcast 06:30 才到主題，違反新觀眾 45 秒門檻。
2. Clip 2 與 `下週族群風向` 都缺正確的新觀眾背景／scope binding。
3. 公開稿與卡面仍在解釋「尺／契約／逐格條件」。
4. Current audio 與 draft 有直接的進場、減碼／下車、購買導向；VOICE05 第一候選需 rewrite。
5. `ep48.逐字稿.txt`／SRT 是 raw ASR surface，專名錯誤不能冒充可讀 final transcript。
6. `valuation.applies=true`，但個股估值方法與財報品質回答未交付；音檔反而出現「越便宜越值得大家購買」。

