# Cross-review 檔（讀過 Codex frozen initial 後完成）

REVIEWER: Claude
REVIEW_SUBJECT_SHA256: 0aa3aeabe8b4f62c9e479c50a3597c8f45591167188d469778bb525337d34194
peer_sha256=8233754f56c506f5506347aeddcdb9a8604877547adb841b6b1ac99323c4edcd

本檔已讀 `codex-initial.md`（SHA 核對通過，與上列 peer_sha256 一致）、`codex-voice05.json`（`voice05ReviewPayloadSha256` 現算為 `89f62530ecc3d09f0b8ad37941d7b72b2411ee6cf1b010dca9f974cbb1310d9e`，與 brief 給值一致——注意這不是整檔 raw bytes 的 sha256，是 `tools/lib/voice-05-contract.mjs` 排除 `peer_initial_reviews` 欄位後算出的 payload hash，兩者算法不同屬正常）、我自己的 `claude-initial.md`／`claude-voice05.json`，以及雙方引用的 `draft.md`、`transcript-timing.json`（逐 cue 核對，非只信 `ep48-逐字稿.md` 轉寫）、`shorts.json`、`audience-brief.json`、三組 HTML 卡面、`audience-and-tone.md` §VOICE-05 scanner 規則段、`voice-profile-奎叔.md` §4.1。

## Concede

1. **AUD-03（06:30 才進主題）**：同意 Codex BLOCK。逐字稿 [00:04]–[06:30] 是薩克斯風、見面會壓力、IG 私訊騷擾閒聊，直到「好,那我們直接進入第一段。」才進大盤週報，遠超 §9 的 45 秒新觀眾門檻。我自己 initial 已獨立標同一段落為重大違規，兩份 review 在這點本來就一致。

2. **AUD-04（clip 2 缺新觀眾最低背景）**：同意 BLOCK，且我用 `transcript-timing.json` 逐 cue 核對過 `shorts.json` 的 `cuts`，證據比 Codex 原引的更硬：clip 2 (`from_cue 407` → `to_cue 459`) 的 `cuts` 把 cue 421–435 整段砍掉——而這段正是唯一解釋「已發動、追高別上」這格判準語意的句子（「上禮拜在用進去的時候,大家都知道,就只有埋伏股以外,其他三個就是叫大家說可以稍微,減碼或者是下車齁」）。剪完的 clip 直接從「三個中,兩個失準,三個平手」跳到「奇鋐跟創意他在同一格嘛,就是已發動跟別追高」，陌生人聽到「中／失準」分數，但賦分邏輯（不漲＝說對）從沒被講出來。這比 Codex 原本引的證據更明確地坐實 AUD-04。

3. **AUD-04（下週族群風向 scope binding 錯綁）**：同意 BLOCK。我直接讀了 `audience-brief.json`：`carousel_scopes` 裡 `"scope": "下週族群風向"` 只有 `"audience_binding": "episode"`，沒有自己的 `named_subject`，代表它繼承 episode 層 `named_subject`＝「奇鋐 3017／創意 3443」。但卡面 grep 出的股票是豐泰／富喬／萬海／大聯大／強茂／楠梓電／興勤（外加卡上同時保留的奇鋐／創意上週對帳表）。下週正式 7 檔完全不在 episode `named_subject` 裡，這是 scope binding 語意錯誤，不是我原本 initial 沒抓到的問題——我承認我的 initial review 完全沒檢查 `carousel_scopes` 這個欄位，是我的漏審。

4. **JOB-01（公開稿把判定製程搬上檯面）**：同意 BLOCK。這其實跟我自己 initial 抓到的 VOICE-03「尺」量詞違規是同一段文字（`draft.md` L138「先講尺，再講分數」、L152「今天我拿原本那把尺開，一個字都沒改」），只是 Codex 用 JOB-01（製程外洩）的角度切，我用 VOICE-03（禁詞）的角度切。兩個 gate 對同一段文字都判 BLOCK，不衝突，是同一個 root cause 被兩支 gate 各自命中。`下週族群風向` 卡面末頁列出逐格精確篩選規則（「每個交易日至少一方買超 · 全週外資投信都買 · 週漲跌在 ±3% 內 · 產業確認」）也確認過，卡面上真的有。

5. **VOICE-05（VOICE05-ef67b4516ec28d8cff0e7247：rewrite vs retain 分歧）**：**接受 Codex 的 rewrite 裁定，撤回我自己 initial 的 retain**。`audience-and-tone.md` 明文：「少一項、多一項、舊 hash、quote 漂移、兩人裁決不一致或任何 `rewrite` 都 BLOCK」——這代表只要雙方 disposition 不一致（不論誰對），VOICE-05 就是 BLOCK，機制上不容許用「多數決」或「哪個讀法比較合理」來調和。就算不看這條機制規則，我重讀 `draft.md` L150 本身也發現我 initial 的 retain 理由不夠硬：我引的 anchor（L174「你要的是這種賠率，還是不要，這是你自己的決定」）在文本位置上晚於候選句，且是針對「機率判斷 vs 保證」的論述，不是候選句本身的時態標記。候選句「我叫你不要進場，那它之後不噴，就是這句話有用」本身沒有像 L164「上禮拜對這兩檔，我講的是同一句話」那樣帶明確過去式時間錨點；受詞「你」在句法上仍是對聽眾的直接指令句式。§4.1「讀心與命令 → 任何載體全禁」對這種沒有時態錨點、句法上仍是命令式的句子採嚴格認定是合理的。VOICE-05 整體 BLOCK。

6. **VAL-01／VAL-02／VAL-03（估值方法與品質檢查未交付）**：**撤回我自己 initial 判「可接受」的結論，改判 BLOCK，同意 Codex**。我用 `transcript-timing.json` 定位到兩段 Codex 沒有逐句展開的音檔內容：
   - cue 536–547（穎崴）：「穎崴這一個我覺得,其實大家可以稍微關注一下。雖然他是跌了5.19,但在投信對做的時候啊,其實是有人在偷偷收貨的...因為反而越便宜,越值得大家去購買嘛。」——這是單一個股、純價格「跌得多所以更值得買」的因果宣稱，沒有任何 EPS／營益率／ROE／P/E 佐證，正好命中 `audience-brief.json` 自己寫的 `financial_quality_check` 禁令：「不用單一『便宜／貴』結論推個股」。
   - cue 176–183（權值股）：「那如果你今天是偏向價值投資的話,那我覺得權值股現在這個時候已經算是非常漂亮的表現。就是我覺得是一個很棒的買點。」——雖然前面有「如果你是價值投資」的條件句，但條件句只篩聽眾類型，沒有提供 `method_by_subject` 要求的「個股層不估目標價，只把降息假設當估值倍數打折條件」這套方法，一樣是純評價式結論。
   `conditional_topics.valuation.applies=true`，代表這集承諾要交付估值判讀，但音檔實際交付的是兩段跟 brief 自己定義的方法論相反的「便宜=該買」推論。我 initial review 只看了 `每週台股大小事` 卡面的總體經濟條件句（PCE／GDP／輝達／央行），沒有把這兩句個股層級的口播內容拉進 VAL 檢查範圍，是漏審，這裡明確認錯並改判。

7. **CHAN-01／READ-01**：同意 BLOCK，無異議。`ep48.逐字稿.txt` 的 ASR 誤植我自己 initial 已經逐句列過同一批錯字（奇鴻／大連大／川喜／臺空電／久待之聲等），跟 Codex 的 READ-01 anchor 完全對得上，是獨立驗證出的同一結論。

8. **VIS-01／VIS-02**：本次 cross-review 沒有重新逐張看過 14 張 PNG（Codex 聲明已實看），我沒有獨立證據反駁，也沒有獨立證據補強，維持 PASS 但註記「本 cross-review 未重驗圖片」。

## Refute

1. **Codex 的 minimal blocking set 漏了 MUST-SAY 揭露缺口，不是無異議接受，是要求補列**。Codex 21 checks 與 11 份 artifact findings 全文都沒有提到 `draft.md` L289 起 `<!-- MUST-SAY:ep48-overlap-disclosure -->` 這個標記段落。我用 `transcript-timing.json` 核對過對應時間點（[24:19]–[24:55] 持倉段）：逐字稿只講「這禮拜其實沒有什麼...我已經講了就是,獲利超過,已經一倍了,所以我就出場」以及華通、長廣兩檔異動，**完全沒有出現 draft 明文要求必講的「群聯在卡上被歸類要避開，但我自己抱著它的認購權證」「奇鋐這禮拜跌一成判中，而我禮拜一賣掉了奇鋐的認購權證」「矛盾就是矛盾」這組利益衝突揭露**。這不是我讀心多想，是逐字稿裡真的一個字都沒有。`voice-profile-奎叔.md` 品牌承諾（看對不封神、看錯會認）建立在 MUST-SAY 段真的被講出來的前提上；若這段揭露沒發生，等於品牌承諾對外沒兌現。這應該補進最小 blocking set 第 7 項，理由：`draft.md` 是 signoff 綁定的公開稿之一，MUST-SAY 標記本身就是稿件對自己下的承諾，稿件承諾了、錄音沒兌現，跟 VOICE-04（disclaimer 沒唸）是同一類「稿件寫了、錄音沒發生」的誠信缺口，但對象不同（一個是免責聲明，一個是持倉利益衝突揭露），需要分開列，不能因為 VOICE-04 已經 BLOCK 就把這條併掉不提。

2. **VIS-01／VIS-02 的 PASS 應標註「未獨立複核」而非直接沿用**。Codex 是這次唯一實看 14 張 PNG 的一方（Codex 自己聲明，我的 initial review 也沒有獨立看圖）。鐵律 12（互評必須互讀原文、不能單方轉述）在視覺類 finding 上特別容易被「文字轉述通過」——建議在正式 signoff 前，兩名 reviewer 至少要有一方針對 VIS-01／VIS-02 補一次獨立實看，不能讓兩份 initial review 對圖片的判斷都只來自同一方的肉眼。這不影響本集 overall decision（因為已經有其他 BLOCK 項目），但流程上要記下來，不能讓「VIS PASS」變成沒人真的驗證過兩次的假通過。

## 六項裁決（brief 指定必答）

1. **06:30 才進主題**：BLOCK。實測 386 秒閒聊在先，違反 §9 45 秒門檻 8.6 倍，Codex／Claude 兩份 initial 本就一致同意。

2. **clip 2 新觀眾是否知道八檔／中失準在量什麼**：不知道。用 `shorts.json` 的 `cuts` 對照 `transcript-timing.json` 逐 cue 驗證過，唯一解釋「已發動、追高別上」賦分邏輯的 cue 421–435 整段被剪掉，clip 只留分數不留判準說明。BLOCK。

3. **下週族群風向 brief 綁奇鋐／創意但卡面是七檔新名單**：確認為真的 scope binding 錯誤。`audience-brief.json` 的 `carousel_scopes["下週族群風向"].audience_binding="episode"` 沒有自己的 `named_subject`，繼承到的 episode 主角（奇鋐／創意）跟卡面下週 7 檔新名單（豐泰／富喬／萬海／大聯大／強茂／楠梓電／興勤）語意不符。BLOCK，且此欄位需要修法（給這個 scope 自己的 `named_subject`），不是本集口播內容問題，是 brief 綁定邏輯本身的缺口。

4. **「我叫你不要進場」recap 還是 current directive**：句法上是 current audience directive，不是安全的 recap——沒有時態錨點、受詞是「你」、符合 §4.1「命令句任何載體全禁」。更重要的是，機制上不需要爭到底哪個讀法對：兩名 reviewer disposition 不一致（Codex rewrite／Claude 原本 retain）本身就依 `audience-and-tone.md` 明文規則觸發 BLOCK。本檔已撤回原本 retain 裁定，改判 rewrite，VOICE-05 BLOCK。

5. **VAL-01／02／03 能否 PASS**：不能。`conditional_topics.valuation.applies=true`，但音檔穎崴段（「越便宜,越值得大家去購買」）與權值股段（「很棒的買點」）都是純價格式評價結論，沒有 `financial_quality_check` 要求的 EPS／營益率／ROE／P/E 佐證，直接違反 brief 自己定義的估值方法。三項全部 BLOCK。

6. **MUST-SAY 揭露未錄入與 raw ASR 錯名**：MUST-SAY（`ep48-overlap-disclosure`）確認未出現在最終錄音（見上方 Refute #1，逐 cue 核對過 [24:19]–[24:55] 沒有群聯／奇鋐利益衝突揭露），這是本 cross-review 新增進 blocking set 的一項，Codex 原本 21 checks 沒有涵蓋到。raw ASR 錯名（`ep48.逐字稿.txt`）BLOCK，Codex／Claude 兩份 initial 各自獨立列出同一批錯字，無異議。

## Cross-review decision

CROSS-DECISION: BLOCK

最小 blocking set（在 Codex 原本 6 項之上，本檔新增第 7 項並修正第 4 項的判定依據）：

1. Podcast 06:30 才到主題，違反新觀眾 45 秒門檻。
2. Clip 2 缺「已發動、追高別上」賦分邏輯的最低背景（cue 421–435 被剪掉）；`下週族群風向` 的 `carousel_scopes.audience_binding` 繼承錯誤主角，需修 brief 綁定邏輯本身。
3. 公開稿與卡面仍在解釋「尺／契約／逐格條件」（JOB-01／VOICE-03 同一段文字）。
4. VOICE05-ef67b4516ec28d8cff0e7247 兩名 reviewer disposition 不一致（本檔已改判 rewrite，非僅維持原 retain）；音檔另有直接進場、減碼／下車、購買導向語句。
5. `ep48.逐字稿.txt`／SRT 是 raw ASR surface，專名錯誤不能冒充可讀 final transcript。
6. `valuation.applies=true`，但穎崴「越便宜越值得購買」與權值股「很棒的買點」兩段音檔內容違反 brief 自己定義的 `financial_quality_check`，個股估值方法與財報品質回答未交付。
7. **（本檔新增）** `draft.md` 明文標記的 MUST-SAY 持倉利益衝突揭露（群聯／奇鋐與卡片判定的矛盾）未出現在最終逐字稿與 SRT，稿件承諾的誠信揭露對外沒有實際發生。

SIGN-OFF: Claude | BLOCK | unresolved=AUD-03,AUD-04(clip2-context),AUD-04(下週族群風向-scope-binding),JOB-01,VOICE-02,VOICE-03,VOICE-04,VOICE-05,CHAN-01,READ-01,VAL-01,VAL-02,VAL-03,MUST-SAY-overlap-disclosure-not-recorded
