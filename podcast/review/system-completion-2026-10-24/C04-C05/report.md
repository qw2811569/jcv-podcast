# C04/C05 event runtime R2 — Codex Cloud source-author report

狀態：可供 root/Pi review；不是 root accepted、formal acceptance、merge、CI、部署或整體系統完成宣告。

## 實作範圍

本輪只修改 work-order allowlist 的 10 個 production/test paths，並在本票目錄新增 bounded evidence。沒有修改 C06 helper、schema、lock、package、workflow、fixture 或 reference 原件。

- `lib/event-runtime-scope.mjs`：durable scope、first-bind/canonical population 與 bound-read 邊界、Friday review 語意、nested receipt role/path/identity、RSS 品質欄與 named market gap。
- `prepare-cowork-materials.mjs`：錄音後 guard、正常 materials scope producer、窄 `marketTransport` port，以及只從有效 price row/官方雙市場休市得出 actual market date。
- builder/checker/context：綁定同一 event receipt、writing 沿用 research binding、checker exact rebuild、typed context；C06 prior-debt import、CLI、receipts 與 `prior_review_index` 均保留。
- 五個 owned tests：移植 R1 正常/負例並新增 actual offline market branch、RSS quality/duplicate identity；最終直接 suite 253/253 green。

## RED → GREEN 與 runs

1. Baseline direct suite：`baseline.meta/stdout/stderr/exit`，exit 1，209 pass/1 fail；載入失敗具名為 current production 尚未 export `resolveActualMarketAsOf`，不是產品 assertion RED。此 run 與初始 port 動作有時間重疊，因此只作缺功能 baseline，不冒稱完整反例矩陣。
2. R1 bounded driver 初跑：`drivers.stdout/stderr/exit`，41 pass/4 fail；具名重現 B2 news/intake omission、B3 fixture root boundary、B5 duplicate harness 未把 throw 包成 expected rejection。
3. 修後同 driver：`drivers-green.stdout/stderr/exit`，43 pass/2 harness fail。B2/B4/B7 均轉綠；餘二是原 driver 的已知界線：B3 沒傳新 narrow offline transport，B5 產品正確拒絕但舊 harness 把任何 throw 記 FAIL。未刪 assertion、未把合法情境改 throw。
4. Final direct suite：`final-suite.meta/stdout/stderr/exit`，Node v22.22.2，253 pass、0 fail/skipped/cancelled/todo，exit 0。環境沒有 Node 24；沒有 install/stub/dependency mutation。

## B1–B7 / C06 boundary

- **B1 resolved in owned boundary**：uppercase EP/SHA-only MOPS、bytes verification、late-start 與 wrong episode/SHA negatives保留。
- **B2 resolved in owned boundary**：first-bind normal producer/canonical news+intake population；bound read只選 receipt-bound documents/reviews，晚到未綁 documents 不改 frozen research/writing；omission、target rehash、bound source drift、legacy null均保留。
- **B3 resolved in owned boundary**：actual date只來自 candidate series 有效 price rows；target 要嘛有 price row，要嘛列在 `official_closed_dates` 才可退前日；否則 null + `market_as_of_unknown`。owned test 用 injectable narrow transport 跑真正 collect/build/materials/scope offline branch，並分開 air date、Taipei cutoff、actual market day。
- **B4 resolved in owned boundary**：matched review要求 `recording_ready`、source register identity、prior stance/date/linked call exact carry、官方+獨立第二源與合法 evidence date；resolved/pending/deferred語意保留。
- **B5 resolved in owned boundary**：nested RSS/document role path、bytes/SHA、duplicate `(role,path)` identity皆實核；staged script不得作 official raw；symlink/cross-episode/unknown target guards保留。
- **B6 resolved in owned boundary**：missing/empty parent register named responsibility保留。
- **B7 resolved in owned boundary**：RSS `usable_article_count`/`has_data_quality_gap`、all-quarantined、manual gaps/rechecks、document coverage/receipts/PDF unread、supplemental null、unknown-event false/disclaimer都保留到 bound typed context。
- **C06 no regression in owned suite**：prior-debt producer binding、source receipts、CLI option、checker recompute及 `prior_review_index` 均未被 R1 整檔覆蓋；builder/checker原 C06 tests在 final suite中執行。沒有執行 controller 的 395-case acceptance suite、CI 或 Node 24，因此不冒稱 controller acceptance。

## Source pins

初始存在檔：prepare `45349f…`/23418、builder `375b69…`/155788、checker `0b8a7e…`/13566、context `e7b97b…`/14918、prepare test `f65568…`/21918、builder test `32cfb3…`/248365、checker test `e4cecf…`/19364；三個 event helper/tests 初始不存在。完整 after pins在 `report.json`。

## Temporary fixture boundary

Owned test fixtures are cleanup-scoped. An attempted final run with `TMPDIR=C04-C05/tmp` made two pre-existing IMAP tests reject the non-`/tmp` root with `IMAP_LOCAL_READER_REQUIRES_ISOLATED_ROOT` (251/253); the required green run therefore used the suite’s existing OS `/tmp` contract, and no temporary fixture remains. This limitation is disclosed rather than changing the non-owned IMAP guard.
