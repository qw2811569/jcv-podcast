# EP48 每週台股大小事 recording adaptation r4

ADAPTATION_SCOPE: 每週台股大小事
ADAPTATION_REVISION: 4
CURRENT_TARGETS_SHA256: 78a1fae7c561468ffdca881f8a4c83b80a93c09d3929e5433888aa561c6dba9a
CANONICAL_CARD_FORMAT_SHA256: 9dc1e87b86e10d247d0c8a0748339921940b208387dc4d4269abd77a00a19cbb
TRANSCRIPT_SHA256: fc229b884285f194ed46865591b6adb18a34353bd882ff712e0cffcff63a5039
REVIEW_SUBJECT_SHA256: f471c578625070f6ad19e6927ad5397c3da76a731a1a252872892cc7cac5fae2
DECISION: PASS
REVIEWER: Codex
REVIEWER: Claude

SOURCE_REVIEW: reviews/claude-codex-weekly-four-card-r7-2026-08-24.md
SOURCE_REVIEW_SHA256: be52493812b7de66f03cad38a9b903c7fcd8e765be60231ddd1d3434a1bdeafd

## Current-subject confirmation

- current targets 是四張 PNG 與一份 release HTML；除息第五張已從 current population 刪除，沒有補其他事件湊頁數。
- 封面與事件卡以 2026-08-24(Mon) 發文日為時間視角，公開文案寫「本週」；Podcast 在週五錄製時的「下週」仍是當時正確口語，不改音檔或逐字稿。
- transcript anchors 收旂為 `17:28-18:21`、`18:22-19:03`、`19:03-19:23`，分別覆蓋輝達、PCE／GDP 與 Jackson Hole。
- Podcast `19:23-19:46` 仍保留已查證的三檔除息口播；R4 不將這段列為 current carousel anchor，因為主持人裁決它對一般散戶的圖文參考價值不足。這是內容壓縮，不是撤回事實。
- claim mode 為 `semantic_adaptation_not_verbatim`；圖卡依週一發布載體轉譯時間視角，不宣稱逐字等於 Podcast 口播。
- `CURRENT_TARGETS_SHA256` 與 `REVIEW_SUBJECT_SHA256` 由 current file hash、bytes、canonical card format、transcript 與 revision 4 anchors 重算。
- MP3、draft、SRT、research 與 Podcast 口播均未因這次刪頁改動；本 receipt 不代替主持人 publish。

## Current target hashes

- `01-cover.png`: `92752d07e68fd3a3dc30a435cf1a53b5aad0cb58239a3b615db9de161f005302`
- `02-preview-1.png`: `0603672d0585da08254d655f5596e8fae30647a60cd9203fd5fa142e387fd2d3`
- `03-preview-2.png`: `2f512ca1f625b221f5940fb2df84908bcbd3fc50218c1b1951fc5050ffd07614`
- `04-preview-3.png`: `574aa8ea622d7d5439a4ed5aea18cf2aacdf1e57751493655252b05e45c607fc`
- `EP48-每週台股大小事.html`: `3883cf2c22ca645ade49a63202a15f6c4d94133a3fd29ce84510ef29dadeacaa`
