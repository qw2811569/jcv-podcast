# EP51 短影音素材 hostile review（Claude · 2026-09-02）

**受審物件層級**：音訊剪輯素材 ＋ SRT。**不是** 9:16 MP4 成片，不含字幕燒錄、音畫合成或發布。

**裁決：BLOCKED**（6 項最小修正，見 §7）

審查方式：唯讀。所有結論來自 current bytes 與實際執行；在 `/tmp/ep51rev/` 的隔離副本做竄改測試，repo 工作樹未被修改。

---

## 0. 實際跑過的東西（current bytes）

| 指令 | 結果 |
|---|---|
| `node tools/check-shorts.mjs ep51` | `PASS: 2 支全部合規（v3 正式音檔 keep-map 時間軸）` rc=0 |
| `node tools/export-short-assets.mjs ep51 --check` | `PASS: ep51 短影音音訊剪輯素材 current` rc=0 |
| `node --test tools/export-short-assets.test.mjs` | 3 pass / 0 fail |
| `node tools/check-audience-tone.mjs ep51 --phase handoff` | `✗ 缺 ep51/audience-tone-signoff.json` |
| `ffprobe` 兩支輸出時長 | `01` = 89.000249s、`02` = 72.000000s |

---

## 1. 兩支選段是否成立（完整答案／兩層證據／自然收尾）

### #1 財報只是收據（cue 660-731｜15:11.07-16:40.07｜89s）—— 成立

- **完整答案**：有。「股價上漲拆成漲、缺、轉、財」→「財報只是收據」→「收據負責驗證，價量跟價格位置負責進場」。判準有結論，不是只有標題。
- **兩層證據**：有。`financial` cue 702「營收、獲利、現金,」＋ `mechanism` cue 729「收據只負責驗證,」，另有 cue 714-727 的 47.4% 回測當第三層。兩種 kind，符合 policy `min_distinct_kinds: 2`。
- **自然收尾**：有。cue 731「是負責進場,」把兩件事收成對照句，下一句 cue 732 才起新段。切點乾淨。
- **一個要知道的限制（不擋）**：鉤子在字卡不在音檔。音檔開口是「我自己的觀點啊,」，沒有問句；`opening_card`「股價為什麼漲？｜漲、缺、轉、財」是字卡自己造的鉤子。前 7 秒是清單式念判準（漲／缺／轉／財），靠字卡撐前 3 秒。可接受，但字卡一旦沒做，這支的開頭就是平的。

### #2 同叫伺服器廠，交貨差很大（cue 793-850｜17:55.07-19:07.07｜72s）—— **不成立，兩個結構問題**

- **完整答案**：有。Board／System／Rack 三層交付 ＋ 財務判讀（毛利額、營益率、營運現金）＋ 終端預算不可重複加總。
- **兩層證據**：有。`mechanism` cue 801「做成一個可以工作的板卡,」＋ `financial` cue 830「跟營運現金是否能上來,」。
- **自然收尾：沒有。** 見 §7 B3。最後兩句 cue 849-850「所以我們這個,／要去做拆分,」是下一段（鴻海／廣達／緯穎同層比較）的引言，句子懸在半空。真正的收束句是 cue 848「重複做計算,」。
- **開場：冷開，比喻被腰斬。** 見 §7 B4。`from_cue: 793` 是「最後驗屋通過,」，而交屋比喻的設定（cues 786-792「房子蓋好了／設備裝進去／我們還要通電／開冷氣／接網路」）整段落在窗外。聽眾第一句就聽到「驗屋、鑰匙交出去」，卻不知道為什麼在講房子。

---

## 2. 字幕是否忠於音檔與奎叔原意

**先講最重要的：這兩份 SRT 不是「校正後」，是逐字複製的 ASR 原文。**

我把兩份 SRT 的文字逐 cue 對 `transcript-timing.json` 的 cue 660-731 與 793-850 比對：

```
=== ep51/shorts-assets/01-財報只是收據.srt   src 72  out 72  total diffs: 0
=== ep51/shorts-assets/02-同叫伺服器廠，交貨差很大.srt  src 58  out 58  total diffs: 0
```

零差異。佐證：`shorts.json` 兩支 `caption_overrides` 皆不存在（manifest 記為 `[]`）、`ep51/recording-corrections.md` 不存在、`shorts-candidates.json` 的 `recording_corrections_sha256` 是 `null`。也就是說整集**沒有做過聽稿校正**，字幕來源是 `asr_model: faster-whisper-small` 的原始輸出，只有時間軸被重新歸零。

而 manifest 寫的是 `artifact_kind: "audio_clip_assets_with_corrected_srt"`、`limitation: "...與校正後字幕..."`，exporter 收工訊息也印「校正後 SRT」。**標籤宣稱了一件沒發生的事。**

### 危險誤植（三處，全在窗內，燒進字幕會被截圖傳播）

| 檔案:行 | cue | 字幕現況 | 問題 |
|---|---|---|---|
| `01-財報只是收據.srt:25-28` | 684-687 | 「缺貨,／只有利多,／才有辦法漲價,／交得出貨的公司,」 | 字面讀成「只有利多才有辦法漲價」，因果反了。原意（`shorts-copy.md:20` 自己改寫的版本）是「缺貨只對拿得到料、交得出貨的公司才是利多」。這是投資語意層級的誤植，不是贅字。 |
| `01-財報只是收據.srt:64-68` | 723-727 | 「同個月份,／全市場的中位數,／幾乎是0,／方向比較好的,／日期只有47.4%,」 | 掉了「相對」。字面讀成「全市場報酬中位數幾乎是 0」，那是錯的市場敘述。`research.md:79` 的實際口徑是「相對同月全體中位數約 -0.18%（1M 加速定義）／-0.04%（3M 加速定義）」，近零的是**差值**不是市場本身。 |
| `02-同叫伺服器廠，交貨差很大.srt:30-32` | 829-831 | 「從帳上經過,／存貨,／跟應收都會放大,」 | ASR 掉了「營收」。`draft.md:56` 與 `shorts-copy.md:44` 都是「營收、存貨跟應收都會放大」。三個財務科目在字幕上只剩兩個。 |

其餘逐句核對過的專有名詞全部正確：Board／System／Rack 三層、晶片／記憶體／板卡、儲存／網路／電源、交換器／供電／液冷、毛利額／營業利益率／營運現金、GPU／HBM／封裝／PCB／電網。數字面 47.4%、2025 年、20 個交易日 與 `research.md:79`、`draft.md:48`、`segment2-industry-map-series-outline.md:138` 三處一致，**沒有編造或漂移的數字**。

另外兩處只是難聽不是錯：`01` cue 700-702 的斷句破碎、`02` cue 836-837「與,／跟營運現金」連詞重複。要不要順，看要不要燒字幕。

---

## 3. exporter 是否 fail closed／輸出是否真的來自正式音檔 keep-map／`--check` 有沒有牙

### 3.1 輸出真的是正式 MP3 的那一段 —— 用不經過 exporter 的路徑獨立驗過

exporter 的 `--check` 是拿同一段 `filter_complex` 重跑再比 bytes，這只證明 deterministic，不證明窗口選對。所以我另外走 `-ss/-t` seek（不同 code path）解出 PCM，比每秒 RMS 包絡，並各配一個錯誤窗當負控：

```
clip1: corr(輸出, 正式音檔@911.07) = 1.0     corr(輸出, @800.00 負控) = 0.063
clip2: corr(輸出, 正式音檔@1075.07) = 1.0    corr(輸出, @1000.00 負控) = -0.084
```

相關係數 1.0、負控趨近 0。**輸出確實是 `20260902-EP51-MP3.mp3` 的 15:11.07-16:40.07 與 17:55.07-19:07.07。**

keep-map 這條鏈也查過：`audio-edit-receipt.json` 的 `keep_segments` 是 `[[0, 1410.586122]]`（identity），`filter_chain: "anull"`，`source.sha256 == output.sha256`，`_purpose` 明講「沒有另做母帶刪剪」。這份收據**沒有假裝做過剪輯**，誠實。副作用是 keep-map 在 EP51 不提供額外保證，等價於「cue 時間 == MP3 時間」。

### 3.2 竄改測試：8 條全部紅

在隔離副本跑（baseline 先確認 rc=0 再動）：

| # | 竄改 | 結果 |
|---|---|---|
| M1 | 翻轉輸出 MP3 第 100000 byte | rc=1 `短影音 #1 MP3 SHA／probe 與 manifest 不一致` |
| M2 | 改輸出 SRT 一行文字 | rc=1 `短影音 #1 SRT 與 current timing／caption overrides 不一致` |
| M3 | 改 `shorts.json` `from_cue` 660→661，不重匯出（stale） | rc=1 `shorts-assets manifest inputs 與 current inputs 不一致` |
| M4 | 塞入 `03-fake.mp3` | rc=1 `shorts-assets 有 stale 或未知產物：03-fake.mp3` |
| M5 | 刪掉 #2 的 MP3 | rc=1 `缺 ep51/shorts-assets/02-....mp3` |
| M6 | 改 `transcript-timing.json` cue 702 文字 | rc=1（同時被 `source_timeline 未綁` 與 `evidence quote 不在原句` 兩道抓到） |
| M7 | 改 receipt `keep_segments` 起點 0→10 | rc=1 `keep_segments 合計 1400.586s 與 output.duration_seconds 不符` |
| M8 | 翻轉正式 MP3 一個 byte | rc=1 `audio-edit-receipt.json source/output.sha256 與 current 檔案不符` |
| M9 | 對調兩支輸出 MP3 檔名 | rc=1 `短影音 #1 MP3 SHA／probe 與 manifest 不一致` |
| M10 | 把 manifest `limitation` 改成「已完成 9:16 MP4 成片並發布。」 | rc=1 `shorts-assets manifest limitation 與 current inputs 不一致` |

fail-closed 也另外驗過三條：標題含禁用字串「買進」→ check-shorts 擋（exporter 在 `spawnSync` 那層就退，不動 ffmpeg）；partial cut `{cue, from, to}` → 擋；刪掉 `audio-edit-receipt.json` → 擋。

**結論：stale 與 tamper 都真的抓得到，這不是裝飾性 gate。**

### 3.3 但有一個真破口：manifest 多長出來的宣稱，`--check` 全瞎

`--check` 比對的是 key allowlist：頂層只比 `schema_version / episode / artifact_kind / limitation / inputs / encoder`，clip 層只比 `stableClip()` 產出的那幾個 key（`export-short-assets.mjs:380-399`）。**多出來的 key 不在比對範圍**。

實測（隔離副本，其餘檔案不動）：

```
注入 manifest.publication_status = "published"
注入 manifest.artifact_kind_note = "MP4 完成"
注入 manifest.clips[0].delivered_format = "9:16 MP4 已燒錄字幕"
注入 manifest.clips[0].published_url = "https://instagram.com/p/FAKE"
→ PASS: ep51 短影音音訊剪輯素材 current（2 支 MP3 + SRT；不代表 9:16 成片）   rc=0
```

這份 manifest 存在的唯一理由，就是把交付層級綁死在「音訊素材」（那正是 `limitation` 欄位在做的事）。而守這件事的 gate，對「憑空多長出一句完成宣稱」零鑑別力。M10 證明**改寫**既有欄位會被抓；H1/H2 證明**新增**欄位不會。這是 allowlist 型比對的典型盲區。

修法：改成整份 exact equality（把 `generated_at` 挖掉後 deep-equal），或加 unknown-key rejection，並補一支注入未知 key 的 mutation test。列為 R1，不擋這次交付（current manifest 本身誠實）。

---

## 4. `shorts-copy.md` 文案審查

### 過的部分

- 無破折號（第 51 行的 `---` 是 markdown 分隔線，不是 `——`）。
- 掃過 `不得不／不能不／無不／絕對／保證／穩賺／必漲／一定會／建議買／快買／存股首選` —— 零命中。**沒有雙重否定、沒有廣告腔、沒有命令句。**
- 貼文正文零個股名、零代號。我也回頭掃了兩支的 cue 窗（660-731、793-850）找 `南電|宏捷|鴻海|廣達|緯穎|台積|四碼數字` —— **零命中**。`shorts.json` `_source` 宣稱「刻意避開持倉買進段落，不把南電與宏捷科剪成明牌」，**這個宣稱成立**。
- 標題「財報只是收據」（6 字）、「同叫伺服器廠，交貨差很大」（12 字）皆未觸 policy `banned_substrings`，也在 20 字內。
- 免責一次收尾，不重複自保。
- 貼文正文沒有製程自述（沒有「這次改法是」「我們的判定機制」這類 §G 禁項）。

### 不過的部分

見 §7 的 B1、B5、B6。另外三項列 residual：

- **R3 內部欄位沒有隔離標記。** 同集 `title-and-description.md` 用 `<!-- lint-ignore:start -->` ＋「（內部）逐條備查」把內部資訊圍起來；`shorts-copy.md` 沒有這層。第 3 行的來源註記直接點名「南電、宏捷科」，第 7-10、30-33 行是 時間／類型／開場字卡／封面標題 等製程欄位，全部裸放在「### IG / Threads 貼文」上方，只靠人眼認 heading 邊界。整段複製貼上，就會把這支刻意避開的兩檔股票貼出去。建議比照 `title-and-description.md` 加 fence。
- **R4 封面標題兩處不一致。** `shorts.json` clip 2 的 `title` 是「同叫伺服器廠，交貨差很大」（也是輸出檔名），`shorts-copy.md:33` 的封面標題寫「伺服器廠，交貨差很大」。沒有任何 gate 比這兩個欄位。
- **R2 `shorts-copy.md` 完全沒有 gate 讀它。** `grep -rln "shorts-copy" tools/ *.md` 零命中。它是唯一的貼文原文載體，卻是整條鏈上唯一沒有機器檢查的檔案 —— B1 那個「9 秒」就是從這個空窗漏出來的。

---

## 5. 其他 residual

- **R5 測試覆蓋遠小於實際行為。** `export-short-assets.test.mjs` 只釘住 3 條：deterministic 輸出、MP3 bytes 漂移、partial cut fail-closed。§3.2 裡 M3／M4／M5／M6／M7／M8／M9／M10 今天全紅，但**沒有任何測試釘住它們**，之後有人把比對放鬆不會有人發現。
- **R6 handoff gate 尚未通過。** `node tools/check-audience-tone.mjs ep51 --phase handoff` → `✗ 缺 ep51/audience-tone-signoff.json`。這份 review 本身是該流程的一環，不是素材缺陷，但在 signoff 落檔前這批素材不算 handoff-cleared。
- **R7 錯誤數字 gate 對 EP51 是空跑。** `check-shorts.mjs` 的「含錯誤數字的句子不得入片」只在 `recording-corrections.md` 存在時才有作用；該檔不存在，`badNumberCues` 恆空，這道 gate 對本集**一次都沒有實際比對過**。這次窗內的數字我人工核過是對的，但那是我核的，不是 gate 核的。

---

## 6. 誠實邊界

- 我沒有聽音檔。字幕忠實度的判斷來自：SRT vs `transcript-timing.json` 逐 cue 比對（機械，零差異）＋ 與 `draft.md` 原稿的語意對照 ＋ PCM 包絡對齊（證明音訊窗口正確，不證明 ASR 聽對了）。§2 表格裡三處誤植，是「ASR 輸出 vs 原稿意圖」的落差，**若原稿本身寫錯，我抓不到**。`draft.md:56` 那句「缺貨只利多有辦法漲價」在稿上就已經是壞句，我判定它的意圖依據是 `shorts-copy.md:20` 的改寫版本。
- 我沒有驗證 89 秒／72 秒的內容在 IG／Threads 的實際呈現效果，也沒有驗證任何發布狀態。`title-and-description.md` 記「發布狀態：尚未發布」，我沒有另外去查 Apple／IG 對照。
- 竄改測試在 `/tmp/ep51rev/` 的副本跑，node 版本、ffmpeg 8.1.1 與 repo 相同 binary。repo 工作樹只多出本檔一個檔案。

---

## 7. 最小修正清單（BLOCKED 的解除條件）

**B1 · `shorts-copy.md:7` 時長寫錯（硬錯，會進公開貼文）**
現況「時間：`15:11.070–16:40.070`（9 秒）」。實際 89 秒 —— `1000.07 − 911.07 = 89`，manifest `final_seconds: 89`，ffprobe 89.000249s。「9 秒」還同時牴觸 `shorts-policy.json` 的 `duration_seconds.standard.min: 60`，看起來像這支違規。
→ 改成「（89 秒）」。

**B2 · 「校正後 SRT」的標籤沒有對應的校正**
兩份 SRT 對 ASR 原文零差異，`caption_overrides` 空，`recording-corrections.md` 不存在，但 manifest `artifact_kind` 與 `limitation`、exporter 收工訊息都宣稱「校正後」。二選一：
  - (a) 補 `caption_overrides`（含 `source_text` / `display_text` / `reason_ref`）修掉 §2 表格那三處，重跑 exporter；或
  - (b) 把 `artifact_kind` 改成 `audio_clip_assets_with_raw_asr_srt`、`limitation` 改成「未校正 ASR 字幕」，誠實降級。
  建議走 (a)，因為 §2 的前兩處是投資語意層級的錯，不是美觀問題。

**B3 · clip 2 收尾懸空**
`shorts.json` clip 2：`to_cue: 850 → 848`、`closing_cue: 850 → 848`、`final_seconds: 72 → 70`。
驗算：窗變成 `1075.07 → 1145.07 = 70.00s`，仍落在 60-90；`subject_cue 797` 距開頭 +5s、`answer_cue 798` +7s，都還在 `anchors` 的 8s 內；evidence cue 801／830 都還在窗內。改完重跑 exporter 與 `--check`。

**B4 · clip 2 冷開場（比喻被腰斬）**
往前挪到 cue 786 會讓 `subject_cue 797` 落在 +13s，撞 `subject_max_offset_seconds: 8`，check-shorts 會擋 —— 所以**不要動 `from_cue`**。最小修正是把 `opening_card` 從「AI 機櫃三層交付｜Board、System、Rack」改成帶交屋錨點的版本（例：「蓋房子到交屋｜AI 機櫃三層交付」），由字卡補上音檔缺掉的比喻前提。

**B5 · `shorts-copy.md:22` 的 47.4% 口徑不完整**
現況「往後 20 個交易日相對同月份全市場中位數，方向較好的日期只有 47.4%」。兩個問題：讀者容易誤讀成「那 20 個交易日裡有 47.4% 的日子比較好」（實際是樣本**日期層**差值為正的占比）；以及掉了真正的頭條結果 —— 相對中位數本身約 -0.18%／-0.04%，近零。
→ 改成類似：「樣本日期裡，只有 47.4% 的日期在 20 個交易日後贏過同月份全市場中位數；而差值的中位數本身接近零。」（voice-profile 第 71 條要求數字講清楚口徑。）

**B6 · clip 2 貼文漏掉整支最重要的判準**
`shorts-copy.md` 第 2 段收在「產業地圖的重點，就是追這筆錢怎麼流、最後留在誰手上。」但音檔實際收在「把各層全部加在一起，會把同一筆終端預算重複做計算」。「同一筆錢只算一次」是這支唯一可反駁、可操作的判準，貼文一個字都沒提。
→ 收尾補上這句。

---

## 8. 修完之後要重跑的

```
node tools/check-shorts.mjs ep51
node tools/export-short-assets.mjs ep51          # B2(a)/B3 會改到 selection，必須重匯出
node tools/export-short-assets.mjs ep51 --check
node --test tools/export-short-assets.test.mjs
```

B1／B5／B6 只動 `shorts-copy.md`，不影響上述四道；但目前沒有任何 gate 會驗它（R2），所以那三項要人眼複核。
