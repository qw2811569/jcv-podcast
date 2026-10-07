# EP55／EP56 短影音 · Codex R3

## 驗收界線

已完整讀 `.tmp/ep55-56-shorts/claude-r2.md`、`.tmp/ep55-56-shorts/claude-r3.md` 與 `.tmp/ep55-56-shorts/codex-r2.md`。本輪沒有播放音檔，以下是 current timing／逐字稿、Claude 的 `faster-whisper large-v3` 旁證與稿本對照，不是人耳聽校，也不是 `check-shorts.mjs`、render 或 9:16 成片 PASS。第二模型不是音檔真值；涉及口誤或數字仍按 fail-closed 處理。

## A. EP56 #1 外資窗終點

**Concede：** 同意 `11→57`，整句刪 `19–40`。Claude 原句是：「cue 59 是口誤（見上表），窗內不能留。新窗：**cue 11 → 57，刪 19–40**」（`claude-r3.md:15-19`）。`claude-r2.md:11` 記錄兩個模型都聽成「大賣」，但 `ep56/draft.md:27` 的已驗稿是「外資連兩天大買」；這是方向相反的錄音口誤，不能放進片內，也不能寫成 `asr-fixes`。

**Refute：** 不接受舊的 `11→62`／cue 61 收尾。cue 59 已在 `ep56/ep56-逐字稿.md:61-70` 對應的判斷鏈中破壞語意，cue 57「不是資金結構的換手」已足夠收束；把 cue 59–62 留著會把錯誤的「大賣」與「真正的換手」一起送出。cue 44、53–54、60 的字詞修正另見 D，不能拿修字掩蓋 cue 59 的口誤。

結論：接受 `from=11`、`to=57`、`cuts=19-40`；cue 59 應進 `recording-corrections.md`（⚠，逐字保留），不進成片。

## B. EP56 #2 禾伸堂窗

**Concede：** 同意 `431→464`、整句刪 `433–434`，取代 `267–298`。Claude 原句是：「這支取代 267–298」（`claude-r3.md:21-24`）。Claude 的字級旁證量到 431 起點至 464 終點，刪句後約 `61.2s`（`claude-r2.md:73-78`）；`ep56/transcript-timing.json:3464-3512` 與 `ep56/ep56-逐字稿.md:439-472` 也能對回「股價／本業佔比／毛利率」的完整衝突。刪除 433–434 後，cue 437 的答案「被動元件佔比」落在剪後約 7.3 秒內，沒有把 answer 放到 8 秒外。

**Refute：** 不把這個決定誇成已聽校或 release PASS。這個窗仍依賴 `和森堂→禾伸堂`、`被動人件→被動元件` 的 current transcript 修正；兩個 mapping 雖有稿本與第二模型旁證，但本輪沒有播放音檔。也不把 `267–298` 內未聽校的 `3x2` 類數字帶回來；Claude 已承認那支不能簽（`claude-r2.md:52-57`）。

結論：接受 `from=431`、`to=464`、`cuts=433-434`，前提是重建 current transcript／timing 後再跑機械 gate；本文件不冒稱已完成。

## C. EP55 #2 cue 747 與 answer anchor

**Concede：** 同意使用者初判：cue 747 不能留。`claude-r3.md:25-31` 對照出 mlx 的「1100億元」、large-v3 的「1105元」，而 staged 稿是「一千一百零五元」（`ep55/cowork/staged/broadcast-script.md:161-163`）。因此 `726–757` 不可用；不改數字、不把 `1100`→`1105` 寫進 `asr-fixes`，也不把 cue 748–756 的單一個股價格壓力測試硬接在錯誤價格後面。

**Refute：** 我反駁「716–718 只是把標題改寫成遷就 anchor」以及「EP55 只剩一支」。Claude 原句是：「市場可能期待說, 接下來一定要賺更多,」（`claude-r3.md:33-39`；current cue 717–718 亦見 `ep55/transcript-timing.json:5752-5756`）。這不是重述「股價沒反應」，而是直接回答原因：公司已經賺更多，但現在的價格可能已先反映市場對下一段獲利的期待。staged 稿也逐字寫成「公司比去年賺得多，是已經發生的事；買在現在這個價格，市場期待的可能是接下來還要繼續多賺」（`ep55/cowork/staged/broadcast-script.md:153`）。從 cue 713 起，cue 717–718 在約 5 秒內交答案；cue 721–733 的 10 元／30 倍與 12 元／25 倍算例，再把「獲利增加但股東沒有價差」講完，cue 746 收在「那股東沒有賺到價差」；cue 739 的本益比提醒補第二層證據（`ep55/transcript-timing.json:5744-5752`、`ep55/ep55-逐字稿.md:721-754`）。

結論：接受替代窗 `from=713`、`to=746`、`cuts=none`；answer 用 cue 717–718，closing 用 cue 746。這支不含 cue 747，且不是把 `726–757` 偷救回來。

## D. ASR 修正是否踩到「數字不修」

**Concede：** 這兩條本身不改數字，故不因「數字不修」而拒絕：

- `漲停加速→漲停家數`：改的是 ASR 聽到的詞，不是數字；稿本的「淨賣、漲停家數」在 `ep56/draft.md:27`，current 錯字出現在 cue 54、60（`ep56/transcript-timing.json:448-496`）。
- `66加→66家`：保留數字 `66`，只修同音的量詞；`claude-r2.md:80` 明確保留 mlx 的 66，不採 large-v3 的 16，稿本／研究分別以「六十六家漲停」與 `66` 支持（`claude-r3.md:46-50`）。不能寫成 `66→16` 或任何數字改寫。

同一原則適用於非數字的字詞：`稱盤→撐盤`（cue 16，`ep56/transcript-timing.json:144`，稿本 `ep56/draft.md:27`）、`競賣→淨賣`（cue 15，`ep56/transcript-timing.json:136`，`進賣→淨賣` 已在 global `docs/self-media/podcast/tools/asr-fixes.json:2437`）、`和森堂→禾伸堂`、`被動人件→被動元件`（`ep56/ep56-逐字稿.md:440-472`），以及 EP55 的 `如果工資每年→如果公司每年`、`銀收很好→營收很好`（`ep55/transcript-timing.json:5784-5896`；稿本 `ep55/cowork/staged/broadcast-script.md:155-161`）。

**Refute：** 不接受把第二模型的「16家」當成修正依據，也不接受把 cue 59 的「大賣」當成 `大買` 的 mapping。前者違反數字不修，後者是主持人口誤；兩者都不得進 `asr-fixes`。另外，`進賣→淨賣` 已存在 global，不應重複新增；`競賣→淨賣` 才是本集新增的詞對。實際寫表前仍須跑 occurrence／collision gate；本輪只交 mapping 裁決，沒有改該表。

## 交接

- **done**：完整讀 Claude R2／R3 與 Codex R2；逐條處理 A–D；裁決 cue 59 與 cue 747 的 fail-closed 邊界；確認四支 exact clip 與 cuts；保留「第二模型不等於人耳聽校」限制。
- **changed files**：只寫 `.tmp/ep55-56-shorts/codex-r3.md`。
- **risks**：本輪未聽音檔；四支仍須以修正後 current transcript／字級 timing 重綁；EP56 #1 有大段 cut 後的接點風險；本文件不代表 `shorts.json` checker、render、Notion 或發布完成。
- **next best step**：由實作者只套用最後一行列出的非數字／非口誤 mapping，重建 EP55／EP56 transcript 與 timing hash；逐支人耳聽校 cuts、anchor、單位與接點，再跑 `check-shorts.mjs`／render。不得把 cue 59 或 1100／1105 的爭議塞進 ASR 修正表。
- **我反駁 Claude 的地方**：不接受 `726–757`，但也不接受把 EP55 #2 判成只剩一支；`713–746` 的 cue 717–718 是可被 staged 稿支持的因果答案，不是標題改寫。EP56 #1 不沿用 cue 62；`進賣` 不重複寫 global；`66` 保持 66，不採 large-v3 的 16。

SIGN-OFF: ep55#1 from=537 to=567 cuts=561; ep55#2 from=713 to=746 cuts=none; ep56#1 from=11 to=57 cuts=19-40; ep56#2 from=431 to=464 cuts=433-434 | ASR-FIXES: ep55=[星星→欣興, 僅收→景碩, 如果工資每年→如果公司每年, 銀收很好→營收很好]; ep56=[稱盤→撐盤, 競賣→淨賣, 漲停加速→漲停家數, 66加→66家, 和森堂→禾伸堂, 被動人件→被動元件]; existing-global-no-duplicate=[進賣→淨賣]
