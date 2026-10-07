# EP48 current carrier / event gate / shorts R4

Scope：`ep48/上週大小事開獎`、`ep48/每週台股大小事`、`ep48/shorts.json` 與兩份 recording adaptation review。只複核 current artifacts；不 commit、不 push、不 publish、不代替主持人簽核。

## Current subject

- `voice-profile-奎叔.md`：`1bd989f778f3e5ce18c50003c9d8eb1a819d32d471921dc84d23608426194489`
- `card-format-system.md`：`9dc1e87b86e10d247d0c8a0748339921940b208387dc4d4269abd77a00a19cbb`
- `ep48/audience-brief.json`：`d28b603c4b5e1e52ae702b70dd036fa7821253d023be984a9d82fd4f4f804c23`
- `ep48/card-render-receipt.json`：`475e227aa41d17a54fe023af5ff028ecc78f04c38f34a77fef05de51f89d26bc`
- event HTML：`183adf771d9530ce059c586b375d4b5fe1af69d1b04a270d07563c45c9e0911c`
- event card-data：`674a0849523868bd5d17f8cebc03adc23aea93d1393ed425701a1d647b692f0d`
- event feed：`f458972ed6f0f515451b56ea822829848c4d8fdb048c6b52ca911f1cdf79aaa9`
- event calendar：`9ef9c689131c507aef4c00c482b12dc57a93f1d614019465368cc40630cd8d79`
- event editorial：`9b3c86371c171fcb3e68c1a6a6efa3f180c78463f15283d027783d400067023f`
- weekly HTML：`610667e4f4aa3190b92413dc9887a3ba42e42b086d75e5e58514e69c1c16c2e8`
- weekly card-data：`fb66ec72f25a893a07041bd1060ac54c5215034967e76d8304f56b8fea918965`
- event gate：`04df2ce79e5f0946c8be5b979fa91eefe9e80dbe6e25d8b34ae32ea61dbea775`
- event gate tests：`c0966acb887e1a5623363a327082bf0f27ff555ecfffded7ddff937c448dc70e`
- shorts selection：`d5cfa85edfac923c3da3d2c87bb5586e47961fe1ee1a5ebc7202a19c103ed22f`
- shorts annotated transcript：`836bec6b396d2e94128e110d838569f1424e4631143efa5cb4120b0cba70df0f`
- shorts render receipt：`7cc2fdfbbe6378923bd7068efc36f0c6ee92e16f25ed7678d050a38dafc14d18`
- shorts decision history：`baf61b7a4393c22a5c08a41a1fe21ceaf18d3688a1684e422a44855869a2ffcc`
- shorts policy：`f9f57ad5af110ea5e0fed8daa551bb71b2f0c9856861446656ea8f8ca6cf64c8`
- short-video canonical：`cd921bc6971514ff4c24ecb0efedba04179d08eb6bf63e3467937d991e89d5a1`
- MP3：`65906f8c11d9d198587202a4fcc999bfd352aa1909faa657490fd6d4b37b99b7`
- SRT：`fc229b884285f194ed46865591b6adb18a34353bd882ff712e0cffcff63a5039`

## Codex current review

REVIEWER: Codex

1. **載體邊界 PASS**：Podcast／shorts 仍可自然使用「我」；只有 `weekly_taiwan_watch`／`weekly_event_review` 公開 carousel 直寫判斷。兩組 current JSON／HTML 與 10 張 PNG 沒有不必要的「我／我們」，MP3／SRT 未改。
2. **event gate 缺口已補 PASS**：公開 event 文案引用「加權報酬指數／含息大盤／大盤百分點」時，selected claim 必須走到台股報酬指數來源；移除 `finmind-index-taiex` 的 negative fixture 會紅。禁博弈 gate 現在也擋 `全中／戰績／分數／分母／勝敗／3 中／3/5／3 比 2` 等成績單包裝。
3. **卡圖 currentness PASS**：`node --test tools/lib/weekly-taiwan-watch.test.mjs tools/lib/weekly-taiwan-watch-visual-lock.test.mjs` 38/38；release gate 2 組／10 張 PASS；source alignment 6 source、3 HTML、renderer、14 PNG decoded pixels 全部 PASS。兩組仍各 5 張，內容驅動，未硬湊 9 張。
4. **shorts #2 修正 PASS**：改題「八檔裡，跌的那檔才叫說對」，從 cue 409「那這八檔的結果呢」起，不再把「不像」剪掉造成語意反轉；保留 cue 423–430 的判準背景，收在 cue 453，cue 455–459 的 3443 持倉句不在片段。片尾補 `0 大中｜3 中｜2 失準｜3 平手` 與 `觀念分享 · 非投資建議`。正式音檔 19:51.93–21:03.93，實算 60 秒。
5. **shorts typed policy PASS**：新增的「判準反差」描述的是本片核心衝突，不是為了放行錯誤素材而造的空泛類別；checker／canonical／test 同步。EP48 check／render PASS，相關 tests 38/38，EP47 v2 check／render 回歸 PASS。
6. **主持人與整集邊界**：`shorts-decision-history.json.host_decision.status` 仍是 `pending`；這份 review 不代表主持人已採用兩支短影音，也不等於整集 Podcast audience/tone handoff PASS。

CODEX-DECISION: PASS

## Claude current review

REVIEWER: Claude

驗證環境（鐵律 18）：Darwin 25.4.0 · node v24.13.1 · ffmpeg 8.1.1（實體在 `/opt/homebrew/bin/ffmpeg`，**不在 sandbox 預設 PATH**，需先 `export PATH="/opt/homebrew/bin:$PATH"` 才能與 receipt 的 `ffmpeg_rgba_pixels` 同解碼環境比對）· python3 3.x（Pillow 可用，但不與 receipt 同解碼法）· 全程唯讀，除本檔與兩份 adaptation wrapper 外零寫入，未 render／未 commit／未 push／未 publish。

### 1. current SHA 全部重算 — 21/21 exact 相符

一次 `shasum -a 256` 重算本檔 `## Current subject` 全部 21 項，逐項與 expected **完全相同**，無一需要「自行更新 expected」：voice-profile `1bd989f7…`、card-format-system `9dc1e87b…`、audience-brief `d28b603c…`、card-render-receipt `475e227a…`、event HTML `183adf77…`／card-data `674a0849…`／feed `f4589720…`／calendar `9ef9c689…`／editorial `9b3c8637…`、weekly HTML `610667e4…`／card-data `fb66ec72…`、event gate `04df2ce7…`／gate tests `c0966acb…`、shorts selection `d5cfa85e…`／annotated transcript `836bec6b…`／render receipt `7cc2fdfb…`／decision history `baf61b7a…`／policy `f9f57ad5…`／short-video canonical `cd921bc6…`、MP3 `65906f8c…`、SRT `fc229b88…`。

必跑指令實跑結果（全部在本機真跑，非引述）：`node --test tools/lib/weekly-taiwan-watch.test.mjs tools/lib/weekly-taiwan-watch-visual-lock.test.mjs` → **38/38 pass**；`check-weekly-taiwan-watch.mjs ep48 --stage release` → **PASS**（2 組／10 張，exit 0）；`check-shorts.mjs ep48` → **PASS**（exit 0）；`render-shorts.mjs ep48 --check` → **PASS**；`node --test tools/check-shorts.test.mjs tools/render-shorts.test.mjs tools/lib/shorts-candidates.test.mjs` → **38/38 pass**；`check-shorts.mjs ep47`／`render-shorts.mjs ep47 --check` → **PASS**（3 支 v2 母帶 cue 格式，legacy 未假紅）。

`check-card-source-alignment.mjs ep48`：**這次我獨立驗到了 decoded pixel**。R3 我因本機無 ffmpeg 只能報 `static-bytes + eyeball` 並誠實列為未驗；本輪查出 ffmpeg 8.1.1 其實裝在 `/opt/homebrew/bin`（與 `gh` 同一個 sandbox PATH 陷阱），export 後重跑 → **source 6 份 ✅／卡 HTML 3 份 ✅／renderer 指紋 ✅／卡圖 14 張（`ffmpeg_rgba_pixels`）✅ 與出圖時一致，exit 0**。沒有用 `--record` 洗過任何一格。methodology tag = **decoded-pixel + static-bytes + mutation**。

### 2. 人稱規則確實是載體邊界 — PASS

- Scope 綁定只有一處來源：`tools/lib/weekly-taiwan-watch.mjs:45` `DIRECT_JUDGMENT_CAROUSEL_SCOPES = new Set(['weekly_taiwan_watch','weekly_event_review'])`，唯一入口 `:64 requiresDirectJudgmentCarouselCopy()`，兩個 call site 分別在 `:525`（cover 8 個公開欄位）與 `:683`（slot 公開欄位含 `details[].label/text`）。regex 是 `:46 CAROUSEL_SELF_REFERENCE = /我(?:們)?/u`，沒有第三個 scope 掛進去。
- 公開 bytes：兩組 carousel 的 `editorial.json`／`card-data.json`／HTML 共 6 檔，`grep -c 我` **全部 0**。
- Podcast／shorts 側第一人稱完好未被削：`ep48-逐字稿-標註版.md` `我`=135、`draft.md` `我`=69；MP3／SRT hash 與 expected exact 相符，錄音側零改動。`shorts.json` 本身是 metadata（title／cue／keep-map），本來就不承載口語人稱，0 命中不是被刪掉。
- 邊界斷言有 mutation witness 而不只是宣稱：`weekly-taiwan-watch.test.mjs` 內「每週台股大小事封面與 slot 公開欄位不得重複自稱」與「去自稱 gate 只綁 weekly carousel scopes，不外溢到 Podcast」兩支都在本輪 38/38 內實跑通過。
- Canonical 一致：`voice-profile-奎叔.md` §4.1 的 2026-08-24 載體邊界補充明文限定同兩個 scope、明說「不能拿來刪改 Podcast 稿、逐字稿或音檔的第一人稱」、「其他圖卡仍按本節 speech act 裁定，不得自行類推」；`card-format-system.md:114`（`CARD-CARRIER-01` live BLOCK）、`:176`／`:177`（§4.2）、`:437`（§Z.2）措辭一致，無漂移。

### 3. event gate hostile 驗證 — 兩項要求分開判：報酬指數 linkage PASS；成績單包裝**只擋到 ASCII 數字，中文數字比分是活的破口**

我沒有用 fixture，直接用 current EP48 real artifacts 在**純記憶體**跑 mutation（`loadWeeklyTaiwanWatch('ep48/上週大小事開獎')` → deep clone → 改 → `validateWeeklyTaiwanWatchInputs`），零檔案寫入。baseline current bytes 先驗 **PASS**。

**3a. 報酬指數 claim linkage — 有牙，PASS。** current 卡 2/5 公開文案兩處命中 `EVENT_REVIEW_RETURN_INDEX_CUE`（`:48`）：footer「大盤口徑：加權報酬指數 −1.26%」與 detail「…比含息大盤少 9.53 個百分點」。`evidence_claim_ids` = `['index-futures-settlement','avc-ex-dividend-and-return']`，後者的 evidence group 掛 `finmind-index-taiex`（title「TAIEX 報酬指數 2026-08-14 至 2026-08-21」）。Mutation：
- 移除 `avc-ex-dividend-and-return` → **紅**：`event tw-settlement-avc-review 公開文案引用含息大盤／報酬指數，evidence_claim_ids 必須綁定對應的台股報酬指數來源`。
- 只移除無關的 `index-futures-settlement` → 通過（正確，不是誤殺）。
- `evidence_claim_ids: []` → 紅（schema minItems 先擋）。
- 從 calendar 側拔掉 `finmind-index-taiex` → 紅在更上游的 `calendar.json 不是目前 calendar-feed.json 經受控 collector 的 exact 產物`（collector 綁定先咬住）。
**R3 我記的那個 FAIL-TO-CATCH（拔掉 claim 仍通過）已確實修掉**，`:702-716` 這段是真的會咬人的 gate，不是宣告。

**3b. 成績單包裝 — 用戶點名的三種確實被擋，但同一 class 的中文數字比分整條穿過去。**
被擋（皆墊到 schema minLength 以上，確認**紅在 gate 不是紅在長度**，`:47 EVENT_REVIEW_GAMBLING_FRAME`）：`本週 3 中 2 失準`／`成績是 3/5`／`3 比 2`（本檔 R4 點名的三種，cover.headline、slot.watch、slot.details[].text 三個 surface 都紅）／`戰績三勝兩敗`／`五題的分母`／`全中`／`說對了`／`勝率六成`／`押中兩題`／`開獎`／`對答案`。
**未擋（RED-MISS，三個 surface 全部通過）**：
```
「這輪三比二收在偏多，接下來先看下週」      → 通過
「這輪三比五收在偏空，接下來先看下週」      → 通過
「這輪二比三收尾，接下來先看下一個檢查點」  → 通過
「這輪３ 比 ２收尾，接下來先看下一個檢查點」→ 通過（全形數字）
「五分之三站上均線，接下來先看下一個檢查點」→ 通過
```
根因在 `weekly-taiwan-watch.mjs:47` 的比分那一支 alternative 只吃 ASCII：`\d+\s*(?:\/|比)\s*\d+`。同一條 regex 的「N 中／N 勝／N 敗」那支**已經**寫了 `[零〇一二三四五六七八九十兩]+`（所以「三中兩失準」「三勝兩敗」會紅），比分支卻沒有跟上，也沒有 NFKC 正規化吃全形。這不是我造的極端字串：`card-format-system.md:176` 的 canonical 寫的是 class 級要求「**也不放分數與分母**」，而 `shorts-decision-history.json` 裡 EP48 自己的候選標題就叫「**九比三**反對票要的是升息」——這個 pipeline 的寫作 register 本來就會產出中文數字比分，破口是活的不是理論的。

因此我對 Codex 本檔第 2 點**部分不同意**：「`3 中／3/5／3 比 2` **等**成績單包裝」這個量詞不成立，`等` 沒有覆蓋到 class。這與 memory 的 `feedback_bind_source_hash_dont_enumerate_bypasses`（列舉繞過寫法 ≠ 關 class）與 `feedback_honest_boundary_sections_overclaim`（量詞當待驗宣稱逐句 grep）是同一個病。**建議修法：把比分支改成 `(?:\d+|[零〇一二三四五六七八九十兩]+)\s*(?:\/|比|分之)\s*(?:\d+|[零〇一二三四五六七八九十兩]+)`，並在比對前 NFKC 正規化（去全形／零寬），配一支 mutation 測試把上面 5 條 RED-MISS 全部釘成紅。**

**3c. current 公開 bytes 未改 — PASS。** event／weekly 兩組 6 個公開檔 `grep -E "開獎|對答案|命中|失準|勝率|說對|說錯|猜對|全中|戰績|分數|分母|勝敗|押|賭|三比|比[零一二三四五六七八九十]"` **0 命中**；legacy slug「上週大小事開獎」在公開 HTML 內 0 命中（只留在檔名，符合 §4.2 末條）。**上面 3b 是「下一次寫卡會被放行」的風險，不是 current bytes 的錯誤**，current 沒有任何一格用成績單包裝。

### 4. shorts #2 — R3 兩個 BLOCK 都真的修掉了，PASS

- **BLOCK-1（開場語意被剪反）已解**：`shorts.json.clips[1].from_cue` 已由 407 改為 **409**，`cuts[]` 內**不再有 cue 407／「不像」**（現在 11 處刪除是 410／415／416／417／421／422／431–435 這些贅字與重複）。render receipt 的 `start_quote` = 「那這八檔的結果呢,」，標註版逐字稿也是這一句起。主角「八檔」在 0 秒到場（STR-05 過），`answer_cue 412`「然後兩個失準」落在 3 秒（前 8 秒答案過）。R3 那個「沒有分母、沒有判準的過去成績自誇」開場已不存在。
- **BLOCK-2（未揭露 3443 持倉被做成公開片尾）已解**：`to_cue`／`closing_cue` = **453**，`end_quote` = 「這判斷是失準,」。逐字稿標註版在 `[21:02.93]` 後即 `## 這裡結束`，`[21:03.93]「但我是開心的」`～`[21:11.93]「我要先離場嘛」` 這段 3443 持倉話**確實在片段之外**。合規線回到主持人手上，agent 沒有代為補宣告。
- **片尾四格與非投資建議已補**：`outro_card` = `同一格，結果卻相反 / 0 大中｜3 中｜2 失準｜3 平手 / 觀念分享 · 非投資建議`。R3 我指出的「少了 `0 大中` 那一格」已補回（雖然 cue 410 本身仍被剪，資訊由字卡承接），四詞 strip 完整符合 §4.1；`觀念分享 · 非投資建議` 這一行是 R3 缺、R4 補上的。
- **60 秒成品實證**：`shorts-render-receipt.json.clips[1].audio_window` = 正式音檔 `1191.93s`–`1263.93s`（19:51.93–21:03.93），`raw 72s − cut 12s = final 60`，與 `shorts.json.final_seconds: 60` 一致，`check-shorts.mjs` 在 v3 正式音檔 keep-map 時間軸下判 PASS。
- **題目與判準**：標題由「八檔開獎：3 中、2 失準」改為「**八檔裡，跌的那檔才叫說對**」（12 字，未超 `title.max_chars 20`，不含 banned_substrings）。縮圖不再是成績單，賣點改成反直覺判準本身，且與 R3 我提的首選一致。判準鏈完整保留：cue 423–430（埋伏股以外三格是減碼／下車 → 不漲＝說對）→ 436–437（奇鋐創意同一格＝已發動別追高）→ 438–442（法人在買、價格已噴、追上去要承擔風險）→ 445–448（奇鋐 −10.79%、輸大盤 9.53pp、判斷是中的）→ 451–453（創意 +2.47%、贏大盤 3.73pp、判斷失準）。`evidence` 3 筆、2 種 kind 以上（`prior_condition`／`price`／`actual_trade`），過 policy `min_items 2`／`min_distinct_kinds 2`。
- **新增型別「判準反差」合理**：`tools/shorts-policy.json.types` 由 6 型擴為 7 型。這支片的核心衝突就是「同一格兩檔、結果相反，跌的那檔才算說對」——衝突在**判準**不在族群，既有的「族群反差」會錯標。它是描述性分類、不放寬任何 mechanics 門檻（`duration_seconds`／`anchors`／`evidence`／`title` 全數未動），**不是為了放行爛素材造的空泛類別**。checker（`check-shorts.mjs:78 const TYPES = policy.types`）、canonical（`short-video-tagging.md:138`）與 tests 三邊同步。
- **EP47 legacy 未假紅**：加型別會換掉 `shorts-policy.json` bytes，但 `audio_timeline_binding.legacy_v2_policy_sha256 = a8b7da27…` 由 `render-shorts.mjs:190` 依 episode 分流讀取，`from_episode: 48` 以前走 v2 pin。實跑 `check-shorts.mjs ep47`（3 支 PASS）與 `render-shorts.mjs ep47 --check`（PASS，v2 母帶 cue 格式）確認**零假紅**；`render-shorts.test.mjs` 內「EP47 renderer 維持 v2 母帶 cue 格式，不要求 v3 filter authority」也在 38/38 內綠。

**兩個不 BLOCK 但仍未關的碎項（R3 提過，R4 未處理，請別記成已修）**：
1. cue 442「上禮拜在**用進去**的時候」仍是未修的 ASR 破字，而這正是承載賦分邏輯的那一句；`caption_overrides` 現有 3 筆（445／451／452），這一處仍漏。新觀眾看到的關鍵解釋句是壞中文。
2. `short-video-tagging.md:138` 寫「優先**六**型」但實際列了七項（比喻／認錯／白話教學／預言兌現／族群反差／判準反差／操作紀律）——加型別時漏改數字，canonical 自我矛盾。
3. 附註（非缺陷）：#2 `final_seconds` 正好 `60.0`，貼在 `duration_seconds.standard.min` 地板上零餘裕；之後任何重剪只要多刪 0.01s 就會掉出一般片門檻。

### 5. 主持人簽核與整集邊界 — 未代簽

`shorts-decision-history.json.decisions[1].host_decision.status` = **`pending`**（`decided_by: null`、`decided_at: null`）；`decisions[1].disposition` 誠實寫 `produce`／`decided_by: "Codex editorial implementation"`，`candidate_mapping` 兩筆 `not_selected` 也照實標「agent 編輯取捨，沒有主持人否決收據」。我沒有代簽、沒有把 agent 裁定寫成主持人決定，也沒有為了湊 4 支恢復另兩支。

**本 R4 PASS 的射程僅限：current 兩組 carousel（event／weekly 各 5 張＋HTML）與 current 兩支 shorts。** 明確**不**代表：整集 Podcast audience/tone handoff PASS（`check-audience-tone.mjs ep48 --phase handoff` 的 CHAN-01／READ-01／MEAS-01／VIS-01/02／PERF-01/02／VAL-01～03 等項目不因本輪消除）、主持人已核准兩支短影音發布、Notion 或影音成品已完成、`raw_sha256` 對應的 FinMind／TWSE 原始 payload 已離線對帳（我無封存可比，只驗到 source 宣告層與算術自洽）。

### 6. 已發布 `下週族群風向` 未被改 — PASS

R3 列的五個 file-byte SHA 逐一重算，**零漂移**：HTML `bfb6dd13ff654eee9cd291958de005c3e42bbce32743c43649b0201427b360e4`、01 封面 `40651d8a732aa4b97770c6acf294eafce23c7f150b7d34ffcc8aa40baa3ad84d`、02 上週開獎 `9e0b89f9ae9e43f036681c182b87788a48603766cc30510c9537734fc7736992`、03 籌碼矩陣 `a580427601ddad106df2981313275e5039895dc3159e6010b3311dc04306a8e6`、04 排行 `adacb4dc62742f18608fb3d7bcda19cdc91613a33a445a7ee2e28cb8686680bd`。byte-equal 直接涵蓋像素；本輪 `check-card-source-alignment` 也在 ffmpeg 環境下對這 4 張 PNG 的 decoded pixel 另行確認一致。

### 7. Recording adaptation 兩份 wrapper

兩份已依 `tools/lib/recording-adaptation-chain.mjs` 的 exact 算法重算並簽為 `DECISION: PASS`，各自新增恰好一行 `REVIEWER: Claude`：event `CURRENT_TARGETS_SHA256=9f8c47b2…`／`REVIEW_SUBJECT_SHA256=ecad9409…`，weekly `d8e4f8df…`／`abe0241b…`，兩份 `CANONICAL_CARD_FORMAT_SHA256=9dc1e87b…`、`TRANSCRIPT_SHA256=fc229b88…`、`SOURCE_REVIEW_SHA256=af3af75d…` 全部 exact 相符，並以 `recordingReviewEvidenceErrors()` 反向驗過兩份 evidence 皆零錯誤。**誠實邊界**：`bind-recording.mjs ep48 --verify` 整體仍 FAIL（`legacy adaptation chain 缺 schema/root/head ledgers`），因為 revision 2 的 receipt 尚未寫進 `recording-binding.json`；那是本簽核之後的下一步，我沒有代寫 ledger，本 PASS 不得用來放行任何未列入有效 adaptation 的卡漂移。

### 判定

current 兩組 carousel 與兩支 shorts 的 bytes、gate、mutation、decoded pixel 我都獨立驗過，R3 的兩個 BLOCK 已具體修掉，21 個 expected hash 全對，已發布的 `下週族群風向` 零漂移，主持人簽核仍 pending 且未被代簽。第 3b 項的中文數字比分破口**不影響 current 任何一格公開 bytes**（0 命中），性質是「下一次寫卡會被放行」的 gate 缺口，依 R3 對同類 gate 缺口的處置（記為具名 ⚠ 而非 BLOCK current artifact）維持一致 —— 但它是 `card-format-system.md:176` canonical「不放分數與分母」的實質未閉合，**下一次這個系列出卡前必須先補上 3b 的 regex 與 mutation 測試**，不得把本 PASS 讀成該 class 已鎖。

CLAUDE-DECISION: PASS
