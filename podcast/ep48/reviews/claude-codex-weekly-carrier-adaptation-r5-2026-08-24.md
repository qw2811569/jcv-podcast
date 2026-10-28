# EP48 每週台股大小事 recording adaptation r5

ADAPTATION_SCOPE: 每週台股大小事
ADAPTATION_REVISION: 5
CURRENT_TARGETS_SHA256: 78a1fae7c561468ffdca881f8a4c83b80a93c09d3929e5433888aa561c6dba9a
CANONICAL_CARD_FORMAT_SHA256: 6d78652816329ad1dc48fdb0d8567de388526dbe2732b12d1979cb2243548374
TRANSCRIPT_SHA256: fc229b884285f194ed46865591b6adb18a34353bd882ff712e0cffcff63a5039
REVIEW_SUBJECT_SHA256: cd9d8ffc1ba1e07bb1390d5b0e81cde1436a6a47f7ca3f909b91966ef2f9d27e
DECISION: PASS
REVIEWER: Codex
REVIEWER: Claude

SOURCE_REVIEW: reviews/claude-codex-weekly-four-card-r7-2026-08-24.md
SOURCE_REVIEW_SHA256: be52493812b7de66f03cad38a9b903c7fcd8e765be60231ddd1d3434a1bdeafd

## Current-subject confirmation

- 本 revision 只刷新 canonical card format：新增的 CARD-COVER-01 結構化 subject 要求明文只作用於 `weekly_event_review`；`weekly_taiwan_watch` 仍由 profile 固定系列名，沒有被要求硬塞個股。
- 每週台股大小事的四張 PNG 與一份 release HTML，逐檔 hash、bytes 都與 revision 4 完全相同；沒有重寫卡面、錄音、逐字稿或研究。
- transcript anchors 維持 `17:28-18:21`、`18:22-19:03`、`19:03-19:23`，分別對應輝達、PCE／GDP 與 Jackson Hole；Podcast 的週五「下週」仍由 carousel 轉譯為週一發文的「本週」。
- Claude 已在 R7 逐張看過 current 4 cards；本輪另在 event-cover R7 讀過更新後 CARD-COVER-01、schema、validation 與 mutation tests，確認 named-stock gate 沒有外溢到本 scope。Codex 重跑兩組 9 張 review gate 與 card QA，均 PASS。
- claim mode 為 `semantic_adaptation_not_verbatim`。本 revision 不宣稱新的口播內容，只保留 current canonical provenance；不代替主持人發布。

## Current target hashes

- `01-cover.png`: `92752d07e68fd3a3dc30a435cf1a53b5aad0cb58239a3b615db9de161f005302`
- `02-preview-1.png`: `0603672d0585da08254d655f5596e8fae30647a60cd9203fd5fa142e387fd2d3`
- `03-preview-2.png`: `2f512ca1f625b221f5940fb2df84908bcbd3fc50218c1b1951fc5050ffd07614`
- `04-preview-3.png`: `574aa8ea622d7d5439a4ed5aea18cf2aacdf1e57751493655252b05e45c607fc`
- `EP48-每週台股大小事.html`: `3883cf2c22ca645ade49a63202a15f6c4d94133a3fd29ce84510ef29dadeacaa`
