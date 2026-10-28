# EP48 每週台股大小事 recording adaptation r2

ADAPTATION_SCOPE: 每週台股大小事
ADAPTATION_REVISION: 2
CURRENT_TARGETS_SHA256: d8e4f8df233724fbfd4146fa17ad881e1f27f96a322d5229924fda4f22e682e9
CANONICAL_CARD_FORMAT_SHA256: 9dc1e87b86e10d247d0c8a0748339921940b208387dc4d4269abd77a00a19cbb
TRANSCRIPT_SHA256: fc229b884285f194ed46865591b6adb18a34353bd882ff712e0cffcff63a5039
REVIEW_SUBJECT_SHA256: abe0241ba9ca243e3bf64660f95586d5bd5bf5b2404044b1b2802c62cdf69228
DECISION: PASS
REVIEWER: Codex
REVIEWER: Claude

SOURCE_REVIEW: reviews/claude-codex-current-carrier-audience-r3-2026-08-24.md
SOURCE_REVIEW_SHA256: af3af75de64743b5c9950323ef2ed992ff2861e0fb2faa33b3dd1a6075b7b5c6

## Current-subject confirmation

Claude：獨立重算通過，PASS。

- **hash 重算（不沿用本檔既有值）**：以 `tools/lib/recording-adaptation-chain.mjs` 的 `recordingTargetSetSha256()` 與 `recordingAdaptationReviewSubjectSha256()`，對 current 6 個 target（`EP48-每週台股大小事-01-cover.png` … `-05-preview-4-close.png` 與 `EP48-每週台股大小事.html`）、canonical `card-format-system.md`、`ep48.srt` 與 revision 2 的四個 anchor 重算：`CURRENT_TARGETS_SHA256` = `d8e4f8df233724fbfd4146fa17ad881e1f27f96a322d5229924fda4f22e682e9`、`REVIEW_SUBJECT_SHA256` = `abe0241ba9ca243e3bf64660f95586d5bd5bf5b2404044b1b2802c62cdf69228`、`CANONICAL_CARD_FORMAT_SHA256` = `9dc1e87b86e10d247d0c8a0748339921940b208387dc4d4269abd77a00a19cbb`、`TRANSCRIPT_SHA256` = `fc229b884285f194ed46865591b6adb18a34353bd882ff712e0cffcff63a5039`，四項與本檔釘住的值 **exact 相符**。`SOURCE_REVIEW_SHA256` 實算 = `af3af75de64743b5c9950323ef2ed992ff2861e0fb2faa33b3dd1a6075b7b5c6`，與要求值相符。
- **scope 與 revision**：`ADAPTATION_SCOPE: 每週台股大小事`、`ADAPTATION_REVISION: 2`；四個 anchor `17:28-18:21`／`18:22-19:03`／`19:03-19:23`／`19:23-19:46`（1048/1101、1102/1143、1143/1163、1163/1186）進入 subject hash。與 event scope 的 anchor 尾端 `16:03-17:23`（迄 1043s）不重疊，兩個 scope 沒有互搶同一段錄音。
- **anchor 逐段對照 SRT**：1048-1101s＝輝達新一季財報與法說（ASR 作「揮打」）、1102-1143s＝七月 PCE 與 Q2 GDP 修正值、1143-1163s＝傑克森霍爾央行年會、1163-1186s＝下週四／五除息扣點（大聯大、川湖、台光電，約扣 5 到 6 點）。四段與 current 卡 2/5–5/5 的四個事件集合完全相同。
- **順序不同正好證明本 claim mode 必要**：錄音順序是輝達→PCE→傑克森霍爾→除息扣點，current 卡序是 PCE→輝達→傑克森霍爾→除息扣點。卡面依 `card-format-system.md` 的編輯順序重排，**不是**照錄音逐字排；這是 `semantic_adaptation_not_verbatim` 的具體體現，本檔也沒有任何一處宣稱卡面等於口播逐字。卡面文案 grep `逐字|原話|節目中說|節目裡說|口播原文|如節目所述` **0 命中**（`editorial.json` 兩處 `逐字` 是 `sources` 欄的逐字稿檔名 provenance）。
- **Podcast 側未被改寫**：`node tools/bind-recording.mjs ep48 --verify` 印 `✅ 音檔一致 ep48/EP48-MP3.mp3（25 分 8 秒）`；MP3 `65906f8c…`、SRT `fc229b88…` 與 R4 expected 相同，`old_targets` 完整保留。
- **current 卡本身已過 release gate**：`node tools/check-weekly-taiwan-watch.mjs ep48 --stage release` PASS（2 組／10 張，含資料覆蓋與人工簽核）；`node tools/check-card-source-alignment.mjs ep48` 在 ffmpeg 上 PATH 後 PASS（source 6 份／卡 HTML 3 份／renderer 指紋／14 張 `ffmpeg_rgba_pixels` 全部與出圖時一致，exit 0）。ledger legacy entry 的 reason 寫「來源 coverage 仍是 partial、release 仍 BLOCK」是 revision 1 當時的狀態，current 已不成立——這正是需要 revision 2 的原因，不是矛盾。
- **誠實邊界（不得讀成已完成）**：`--verify` **整體仍 FAIL**（`legacy adaptation chain 缺 schema/root/head ledgers`）。revision 2 的 receipt 尚未寫進 `ep48/recording-binding.json`；現存 legacy root 的 `current_targets` 對本 scope 的 6 個檔案**逐檔皆已漂移**（cover `b42f4f6d…`→`4124d639…`、HTML `c7a43527…`→`610667e4…`，其餘四張同）。本簽核是寫入 revision 2 receipt 的前置條件，我沒有代寫 ledger。
- **本簽核不涵蓋**：整集 Podcast audience/tone handoff、主持人對發布的核准。
- **驗證環境（鐵律 18）**：Darwin 25.4.0 · node v24.13.1 · ffmpeg 8.1.1（`/opt/homebrew/bin`，不在 sandbox 預設 PATH）· repo 內 `docs/self-media`，全程唯讀，除本檔外零寫入。

Codex：已獨立核對 current weekly cards、canonical 與 transcript anchors；確認這是 `semantic_adaptation_not_verbatim`，未宣稱圖卡與錄音逐字一致，PASS。
