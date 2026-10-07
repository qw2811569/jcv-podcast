# EP48 每週台股大小事 recording adaptation r3

ADAPTATION_SCOPE: 每週台股大小事
ADAPTATION_REVISION: 3
CURRENT_TARGETS_SHA256: ee6d6d9a2a07c0a27ab6d79c205aa54961f098976a825b1448065d88b6c03151
CANONICAL_CARD_FORMAT_SHA256: 9dc1e87b86e10d247d0c8a0748339921940b208387dc4d4269abd77a00a19cbb
TRANSCRIPT_SHA256: fc229b884285f194ed46865591b6adb18a34353bd882ff712e0cffcff63a5039
REVIEW_SUBJECT_SHA256: 9f981f845be6fd86bda8d30090f39e017b16ea7d70183b4a902b6a4e8bf775a5
DECISION: PASS
REVIEWER: Codex
REVIEWER: Claude

SOURCE_REVIEW: reviews/claude-codex-ig-labels-r6-2026-08-24.md
SOURCE_REVIEW_SHA256: 3038f03254ad1eec13601ae2882bd5d37cc34f42aca6a2d4824345744acf5230

## Current-subject confirmation

- 使用者裁決後，橘紅標籤改為 `.detail-label 24px/700`、`.watch-label 22px/700`、`.time 21px/700`；current 五張 1080px 與 240px 縮圖已實看，沒有碰撞、越界或層級失衡。
- Jackson Hole 判讀 current exact 為：`目前中性。等原文出來，再看有沒有改變利率條件。`；`editorial.json`、`card-data.json`、HTML 三層一致，舊片語 `講者與發言` 為 0。
- current targets 是五張 PNG 與一份 HTML；`CURRENT_TARGETS_SHA256` 與 `REVIEW_SUBJECT_SHA256` 由 current file hash、bytes、canonical、transcript 與 revision 3 anchors 重算。
- transcript anchors 沿用同一語意範圍：`17:28-18:21`、`18:22-19:03`、`19:03-19:23`、`19:23-19:46`，分別對應輝達、PCE／GDP、Jackson Hole 與三檔除息。
- claim mode 為 `semantic_adaptation_not_verbatim`：卡面依 IG 載體刪掉口語贅字並強化可讀性，不宣稱逐字等於 Podcast 口播。
- MP3、draft、SRT 與 Podcast 口播均未因這次圖卡文案／字級修正而改動；本 receipt 不代替主持人發布核准。

Claude 實看 Jackson Hole current 1080px／240px並核對三層文案與 computed CSS；Codex 另行實看本 scope 全五張 current 1080px／240px。兩方對各自檢查項均為 PASS。
