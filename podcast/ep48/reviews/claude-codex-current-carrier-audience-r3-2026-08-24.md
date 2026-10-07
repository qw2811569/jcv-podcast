# EP48 current carrier / audience / shorts R3

Scope：`ep48/上週大小事開獎`、`ep48/每週台股大小事`、`ep48/shorts.json`。只複核 current artifacts；不 commit、不 push、不 publish、不代替主持人簽核。

## Current subject

- `voice-profile-奎叔.md` SHA-256：`1bd989f778f3e5ce18c50003c9d8eb1a819d32d471921dc84d23608426194489`
- `ep48/audience-brief.json` SHA-256：`d28b603c4b5e1e52ae702b70dd036fa7821253d023be984a9d82fd4f4f804c23`
- `ep48/card-render-receipt.json` SHA-256：`bb275f6eeec364380cdaee25efc52d0a03e43818b9237e1330150f3ba9676908`
- event HTML：`183adf771d9530ce059c586b375d4b5fe1af69d1b04a270d07563c45c9e0911c`
- event card-data：`674a0849523868bd5d17f8cebc03adc23aea93d1393ed425701a1d647b692f0d`
- event feed：`f458972ed6f0f515451b56ea822829848c4d8fdb048c6b52ca911f1cdf79aaa9`
- event calendar：`9ef9c689131c507aef4c00c482b12dc57a93f1d614019465368cc40630cd8d79`
- event editorial：`9b3c86371c171fcb3e68c1a6a6efa3f180c78463f15283d027783d400067023f`
- weekly HTML：`610667e4f4aa3190b92413dc9887a3ba42e42b086d75e5e58514e69c1c16c2e8`
- weekly card-data：`fb66ec72f25a893a07041bd1060ac54c5215034967e76d8304f56b8fea918965`
- shorts selection：`3a64794c31d170cdc5e93dbd6d90430eef18940592f38eccfae66a53626a7b8d`
- shorts annotated transcript：`a717a32b9d6619e4cd18422830b0a01371f064aaf9988937453ab28b6076c053`
- shorts render receipt：`f60745dba34a647e7927132ba54150fbebde96a220c584e50873c2216a5f36da`
- shorts decision history：`62249cae0207410d153794886b55e1dd7bbbf74caf503829e52bceb89b6a3a7c`
- MP3：`65906f8c11d9d198587202a4fcc999bfd352aa1909faa657490fd6d4b37b99b7`
- SRT：`fc229b884285f194ed46865591b6adb18a34353bd882ff712e0cffcff63a5039`

## Codex current review

REVIEWER: Codex

1. **載體邊界 PASS**：`voice-profile-奎叔.md` 已補明 Podcast／shorts 口語自然用「我」；只有 `weekly_taiwan_watch`／`weekly_event_review` carousel 公開卡面依 `CARD-CARRIER-01` 直寫判斷。兩套 current JSON／HTML 與 10 張 PNG 皆無不必要的「我／我們」；Podcast `draft.md`／SRT／MP3 未改。
2. **event claim closure PASS**：奇鋐卡的 selected claim source union 已含 `finmind-index-taiex`，「加權報酬指數 −1.26%」與「少 9.53 個百分點」可追到 index source；公開文字與 5 張 PNG 像素未改。
3. **event 反博弈包裝 PASS**：`weekly_event_review` cover／slot 公開欄位的輸贏詞 gate 已 live，mutation 驗紅；《大小事後來呢》現行公開 bytes 無「開獎／對答案／命中／失準／勝率」等字。
4. **audience binding PASS**：`下週族群風向` 不再錯繼承奇鋐／創意，已改為對應現行豐泰、富喬、萬海、大聯大、強茂、楠梓電、興勤 7 檔的 override；只改 audience metadata，已封存的該組 HTML／4 PNG SHA 零漂移。
5. **shorts 語意 PASS／主持人簽核仍 pending**：保留 2 支，不從歷史 4 支硬湊。#2 已保留 cue 423–430，先解釋「埋伏以外三格是減碼／下車類判斷」，再進奇鋐／創意同格反向結果；73.64 秒。歷史 mapping 已留在 `shorts-decision-history.json`，`host_decision.status=pending`，沒有冒充主持人否決或同意。
6. **完整性邊界**：上述 PASS 是圖卡與兩支 shorts 的 current-subject 複核，不等於整集 Podcast audience/tone handoff PASS；原始 cross-review 的其他 Podcast 口播 blockers 未藉此消除。

CODEX-DECISION: PASS

## Claude current review

REVIEWER: Claude

環境（鐵律 18）：node v24.13.1｜python3 + Pillow 11.3.0｜**無 ffmpeg／ffprobe**（`which ffmpeg` → not found）。全程未跑 `--record`、未改 production artifact、未 render、未 commit／push／publish。

### 1. Current SHA-256 重算

16 項全部 exact 相符，逐項自算（`shasum -a 256`）：voice profile `1bd989f7…`、audience brief `d28b603c…`、card render receipt `bb275f6e…`、event HTML `183adf77…`／card-data `674a0849…`／feed `f458972e…`／calendar `9ef9c689…`／editorial `9b3c8637…`、weekly HTML `610667e4…`／card-data `fb66ec72…`、shorts `3a64794c…`、標註版逐字稿 `a717a32b…`、shorts render receipt `f60745db…`、shorts history `62249cae…`、MP3 `65906f8c…`、SRT `fc229b88…`。expected 未被我改動。額外：`audience-brief.json.canonical_refs` 釘的三份 canonical 也逐份重算相符（`audience-and-tone.md` `20fd5915…`、voice profile `1bd989f7…`、`card-format-system.md` `9dc1e87b…`）。

必跑指令實跑結果：`node --test` 38/38 pass；`check-weekly-taiwan-watch.mjs ep48 --stage release` PASS（2 組／10 張）；`check-shorts.mjs ep48` PASS（#1 62.6s／#2 73.64s）；`render-shorts.mjs ep48 --check` PASS。`check-card-source-alignment.mjs ep48` **FAIL**，但 FAIL 內容是解碼環境不同（14 張 `record 用 ffmpeg_rgba_pixels／這台是 rgba_pixels`），source 6 份 ✅、卡 HTML 3 份 ✅、renderer 指紋 ✅ 未變。methodology tag = **static-bytes + eyeball**；我**無法**獨立複驗 event／weekly 10 張 PNG 的 decoded-pixel identity，這一項不算已驗（下週族群風向那 5 個檔案是 file-byte SHA 相符，byte-equal 已涵蓋像素，見第 4 項）。

### 2. 人稱 gate 的 scope 與 Podcast 邊界

- Scope 只綁兩個：`tools/lib/weekly-taiwan-watch.mjs:45` `DIRECT_JUDGMENT_CAROUSEL_SCOPES = new Set(['weekly_taiwan_watch','weekly_event_review'])`，`:62` `requiresDirectJudgmentCarouselCopy()` 是唯一入口，`:523`（cover 公開欄位 8 項）與 `:683`（slot 公開欄位含 `details[].label/text`）各一處呼叫。Podcast 邊界斷言在 `tools/lib/weekly-taiwan-watch.test.mjs:715-719`（`'podcast'` → false）。
- 公開 bytes：兩份 HTML 與四份 JSON（card-data／editorial ×2）grep `我`／`我們` **0 命中**。眼睛看過 `上週大小事開獎-01-cover.png`、`-02-review-1.png`、`每週台股大小事-01-cover.png`：無自稱，1080×1080，順序＝已公布事實 → 反應 → 目前判斷 → 下一個檢查點。
- Podcast 未被改：SRT／MP3 hash 與 expected exact 相符，且 `ep48.srt` 內 `我`=167／`我們`=24、`draft.md` `我`=115、標註版逐字稿 `我`=168 — 第一人稱完好，沒有為配合卡面被削掉。
- Mutation（在 real EP48 artifacts 上跑，**純記憶體、零檔案寫入**）：event slot 目前判斷加「我」→ 紅；event cover.kicker 加「我們」→ 紅；weekly slot watch 加「我」→ 紅；weekly cover.question 加「我們」→ 紅。baseline 兩組皆 pass。
- Canonical 一致性：`voice-profile-奎叔.md:181` 的補充明文指向 `CARD-CARRIER-01`、限定同兩個 scope、明說「不能拿來刪改 Podcast 稿、逐字稿或音檔的第一人稱」、其他圖卡不得類推；`card-format-system.md:112`（§4.0）／`:114`（CARD-CARRIER-01，live BLOCK）／`:170`（§4.2）／`:437`（§Z.2 矩陣 ✅ live）四處措辭與 scope 一致，無漂移。**這一項 PASS。**

### 3. event 卡 02 的 claim source union 與禁詞 gate

- 卡 02（`role=review-1`，奇鋐）`evidence_claim_ids = ['index-futures-settlement','avc-ex-dividend-and-return']`；`calendar.json` 對應 evidence group 的 `source_ids` 含 **`finmind-index-taiex`**（`title` = 「TAIEX 報酬指數 2026-08-14 至 2026-08-21」，`url` dataset `TaiwanStockTotalReturnIndex`，窗涵蓋卡上宣稱窗）。算術對得起來：−10.79 −(−1.26) = −9.53，卡面「少 9.53 個百分點」與 footer「加權報酬指數 −1.26%」同源。`card-data.json.source_labels` 印出「交叉：元富期貨／時報資訊／FinMind」，公開面有歸屬。**union 含 `finmind-index-taiex` 成立。**
- 禁詞 gate mutation 驗紅（real EP48 bytes，記憶體內）：slot0 `footer_note` 塞「開獎」→ 紅；slot0「目前判斷」塞「命中」→ 紅；`cover.question` 塞「勝率」（長度合格版）→ 紅。三處錯誤訊息皆為 `大小事後來呢…不得用開獎、命中、勝率或其他輸贏框架`（`weekly-taiwan-watch.mjs:47` regex／`:540`、`:700` 兩個 call site）。
- 公開 bytes 仍無輸贏包裝：兩份 HTML／四份 JSON grep `開獎|對答案|命中|失準|勝率|說對|說錯|猜對|押對|賭` **0 命中**；legacy slug「上週大小事開獎」在公開 HTML 內 **0 命中**（只留在檔名），符合 §4.2 末條。**這一項 PASS。**
- ⚠ 附帶 gate 缺口（不影響 current bytes，但別記成已鎖）：`evidence_claim_ids` 只做 membership 驗證（`weekly-taiwan-watch.mjs:579-587`：unknown claim／不屬本 slot／同 slot 重複），且欄位本身 optional。我把 slot0 的 `avc-ex-dividend-and-return` 整條移除，validate **仍然通過**（FAIL-TO-CATCH）。也就是說「卡面印的 −1.26%／9.53 個百分點必須有 claim 與 source 罩住」目前**靠人寫對，不靠 gate**。這與鐵律 11 同一 semantic class，建議補一條「公開數值 → claim → source」覆蓋 gate；另附註 `EVENT_REVIEW_GAMBLING_FRAME` 只綁 `weekly_event_review`，`weekly_taiwan_watch` 塞「開獎」不會紅（設計如此，§4.2 才是禁詞出處），列在這裡是為了別把它誤讀成兩 scope 共用。

### 4. `下週族群風向` 的 audience binding 與已封存 bytes

- `audience-brief.json.carousel_scopes[0]`（scope=`下週族群風向`，`audience_binding=override`）的 `named_subject` 已寫「下週正式 7 檔：豐泰、富喬、萬海、大聯大、強茂、楠梓電與興勤」，並把四格講成籌碼已進／價格已發動／資金流出／外資投信分歧。奇鋐、創意在這個 scope 內已 0 命中。
- 與 current 卡資料逐檔對帳一致（`下週族群風向/card-data.json`）：`ranking` 與 `matrix` 各 7 檔、完全同集合同象限 — 9910 豐泰①、1815 富喬②、2615 萬海②、3702 大聯大③、2481 強茂③、2316 楠梓電④、2428 興勤④；`empty_quadrants=[]`。`next_public_checkpoint` 的 2026-08-28(Fri) 與 `dates.prediction_end=2026-08-28` 相符。
- 已封存那組 5 個檔案 file-byte SHA 逐一重算：HTML `bfb6dd13ff654eee9cd291958de005c3e42bbce32743c43649b0201427b360e4`、01 封面 `40651d8a732aa4b97770c6acf294eafce23c7f150b7d34ffcc8aa40baa3ad84d`、02 上週開獎 `9e0b89f9ae9e43f036681c182b87788a48603766cc30510c9537734fc7736992`、03 籌碼矩陣 `a580427601ddad106df2981313275e5039895dc3159e6010b3311dc04306a8e6`、04 排行 `adacb4dc62742f18608fb3d7bcda19cdc91613a33a445a7ee2e28cb8686680bd` — **全部零漂移**，byte-equal 直接涵蓋像素，這 5 個不受第 1 項的 ffmpeg 限制影響。
- 另註：episode 層 top-level `named_subject` 仍是奇鋐／創意 — 那是本集 Podcast 的主角，屬正確，不是殘留錯誤。**這一項 PASS。**

### 5. shorts #1／#2 — 兩個 BLOCK

**#1 可用。** `from_cue 146`（切掉「所以」）開場即「同一天兩個方向是完全不同」，`cue 147` 在 ~4s 給出標題答案「權值股被買回來，那中小型股還沒跟上」（§15 STR-05／規則 2 過關）；證據鏈 1.1 兆→7500 億掉三分之一 → 量縮反彈 → 外資買超 283 億 → 「量小的盤推動的點數比較多」；收尾 `cue 168`「我不會把它馬上說它是轉強的證據」是 verdict 且回扣開場的收紅衝突（STR-03／規則 6 過關）。62.6s 在 60–90s 內。前 3 秒字卡「加權 +0.65%｜櫃買 -0.69%」補上被剪掉的 144／145 數字，開場不落空。

**#2 賦分邏輯已補足。** cue 423–430 保留後，新觀眾拿得到「埋伏股以外那三格是減碼／下車類判斷 → 所以不漲＝說對」這條唯一的判準說明，再接 436–437「奇鋐跟創意在同一格，就是已發動跟別追高」、438–442「法人在買、價格已噴一段，追上去要承擔風險」、445–448 奇鋐 −10.79%／輸大盤 9.53pp「判斷是中的」、451–453 創意 +2.47%／贏大盤 3.73pp「這判斷是失準」。`claude-cross.md` 的 AUD-04（cue 421–435 整段被剪、只剩分數不剩判準）**已解決**，我逐 cue 核對過只剩 421／422／431–435 這些贅字與語尾被剪。

但 current #2 有兩個我必須 BLOCK 的問題：

**BLOCK-1（開場語意被剪反）**：`shorts.json` `clips[1].from_cue=407` 且 `cuts[0]={cue:407,text:"不像"}`，於是成品第一句是「一開始的前兩三週，就是命中率還蠻高。」（`ep48-逐字稿-標註版.md:426-427`）。原話是 405–407 的讓步句「因為現在大盤比較差嘛／真的很難去說命中率可以多提高／**不像**一開始的前兩三週」——把 405–406 丟掉再砍掉轉折詞「不像」，一句「現在比較難」被剪成一句**沒有分母、沒有判準的過去成績自誇**，而且是新觀眾聽到的第一句。這同時撞到 §15 規則 2（開場丟判斷不丟背景／自我定位）與本集 `audience-brief.json.audience_evidence.inferences`「需要在給數字前先給分母與判準」。這不是贅字剪裁，是語意反轉。修法（任一）：`from_cue` 改 409（「那這八檔的結果呢」直接開場，主角 0s 到場），或把 405–407 整段還原、不剪「不像」。

**BLOCK-2（未揭露持倉被做成公開片尾）**：#2 的收尾 `cue 455-459` 是「因為創意我是，我還持有，因為畢竟他已經突破前高，那我就沒有理由先離場。」（SRT `ep48/ep48.srt:1823-1831`，ASR 作「創業」）。創意 3443 是 EP46 卡④公開點名 8 檔之一，但 `holdings-disclosure-contract.json` 的 9 筆 claim（8299／3711／8086／2356／3017／2313／7795／3673／4908）**沒有 3443**，`holdings-reconciliation.json` 全文也 grep 不到 3443／創意。`check-holdings-signoff.mjs ep48` PASS 但擋不到：它只做「已宣告 claim ↔ surface anchor ↔ review」三向對帳，**不掃逐字稿裡未宣告的持倉句**。`claude-cross.md` 的 SIGN-OFF 已把 `MUST-SAY-overlap-disclosure-not-recorded` 列為 unresolved；current #2 把那個未揭露的重疊直接做成一支獨立公開短片的 payoff（outro card 只有「同一格，結果卻相反／總計 3 中｜2 失準｜3 平手」，沒有持倉揭露也沒有非投資建議行）。這是合規線（voice profile §9）不是文案偏好，且需要主持人本人處理，agent 不得自行補宣告。修法：出片前補 3443 的 disclosure claim + signoff，並在 #2 片尾字卡明載持倉與非投資建議；或把收尾改到 `cue 453`（「這判斷是失準」）避開持倉句。

**其他兩點（不 BLOCK，但建議一併處理）**：
- `cue 410`「其實是零個大中」被整條剪掉，outro card 也只印「3 中｜2 失準｜3 平手」——四詞 strip（§4.1 `N 大中 · N 中 · N 失準 · N 平手`）少了 `0 大中` 這一格。保留的「命中率只有六成」讓整體沒有被灌水，所以我不當 BLOCK；但砍掉的偏偏是最不好看的那一格，建議 outro card 補「0 大中」或保留 cue 410。
- `cue 442`「上禮拜在**用進去**的時候」是未修的 ASR 破字，而這句正是承載賦分邏輯的那一句；`caption_overrides` 機制已用在 445／451／452／458／459 五處，這一處漏掉，新觀眾看到的關鍵解釋句是壞中文。

**標題評估**：「八檔開獎：3 中、2 失準」不違禁詞（§4.2 的禁詞是卡面 scope，forecast loop 的「開獎」在 shorts 合法），但它把縮圖做成成績單——3+2 不等於 8，新觀眾在還沒拿到判準前先讀到「2 失準」，而全片真正的賣點是「同一格、結果相反、跌的那檔才算說對」。建議改成 **「八檔裡，跌的那檔才叫說對」**：主角「八檔」在 `cue 409` 0 秒到場（配合 BLOCK-1 的 `from_cue 409` 修法，STR-05 自然過），賣點就是反直覺的判準本身，不外露分數；次選「同一格兩檔，跌的那檔才叫說對」（主角到 `cue 436` 約 20s 才到，需靠開場字卡補位）。**不硬湊回 4 支** — history 的 `not_selected` 兩支已誠實標為 agent 編輯取捨、無主持人否決收據，維持 2 支正確。

### 6. 這份 review 的邊界

- 這不是整集 Podcast audience/tone PASS。我實跑 `node tools/check-audience-tone.mjs ep48 --phase handoff` → **FAIL（95 項）**，CHAN-01／READ-01／MEAS-01／VIS-01／VIS-02／PERF-01／PERF-02／VAL-01～03 等仍未填未過；`claude-cross.md` SIGN-OFF 列的 AUD-03、JOB-01、VOICE-02～05 等 blockers 不因本輪消除。
- 這不是主持人對 shorts 的簽核。`shorts-decision-history.json` 的 `host_decision.status=pending` 正確，我沒有代簽、也沒有把 agent 編輯裁定寫成主持人決定；BLOCK-2 尤其需要主持人本人裁定。
- 未驗項目誠實列出：event／weekly 10 張 PNG 的 decoded-pixel identity（本機無 ffmpeg，解碼法與 receipt 不同，不得用 `--record` 洗成已驗）；`raw_sha256` 對應的 FinMind／TWSE 原始 payload 我沒有離線封存可比，只驗到 source 宣告層與算術自洽。

CLAUDE-DECISION: BLOCK
