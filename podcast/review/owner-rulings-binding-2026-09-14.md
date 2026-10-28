# A 完整裁決原件提前接線

2026-09-14(Mon)，本人原话「好A先做」，追加為 R042。僅 A 提前，C 熟化研究包仍待 2026-09-16 首次無人值守實際執行證據。本次未動原生排程／registry／EP54 凍結稿與 brief，沒有建立正式 EP55。

## 接線

- `build-cowork-brief.mjs` 的 canonicalInputPaths 對 EP55 起新增 `owner_rulings` → `decisions/owner-rulings.jsonl`，不分 wed/fri 或 research/writing。沿既有 receipt 和 checker 重建 expected 的驗證，不另寫允許清單。
- 四種 brief 都注入完整裁決讀序：本人原話須 verbatim=true 且無 source_type；false 且無 source_type 是所選選項；有 source_type 者不可冒充本人裁決。後續 supersedes 更正不可忽略，也不可改寫原行。本人裁決在適用範圍優先於舊轉述，但不放寬資料誠實、來源驗證或越權寫入。
- workflow 和 decisions README 的 A 排期改成已提前接線；C 原排期保留。README 僅依 R039 第4條更新已變更的排期事實，未接管 Cowork 詞庫維護。
- owner-rulings 僅追加 R042；前39行 SHA 仍是 `934a7bec5771d5d36994ce52fb15c9ddd5da471ffa326196c6472cbeb6d0d023`，40筆 ID 全唯一。未重寫舊行。

## 驗證

新增測試、修接線前：
`node --test --test-name-pattern='A 裁決原件' docs/self-media/podcast/tools/build-cowork-brief.test.mjs`
→ tests2 / pass1 / fail1 / exit1；真原件收據是 undefined，被明確抓到。EP54保留舊契約的測試通過。

修接線後同一指令 → tests2 / pass2 / fail0 / exit0。四種輸出都逐筆驗實際 SHA／bytes；追加一 byte、刪檔都讓 consumer 紅，缺檔也讓 producer 拋錯；EP54四組不追綁。

完整回歸：
```text
OWNER_RULINGS_RECEIPT_OUT=/Users/chenkuichen/app/test/docs/self-media/podcast/review/owner-rulings-binding-2026-09-14.json node --test docs/self-media/podcast/tools/build-cowork-brief.test.mjs docs/self-media/podcast/tools/check-ep-deliverables.test.mjs
ℹ tests 183
ℹ pass 183
ℹ fail 0
exit 0
```

[四組真原件回執](owner-rulings-binding-2026-09-14.json)：wed/research、wed/writing、fri/research、fri/writing 全部 `checker_ok:true, missing_blocked:true, drift_blocked:true`；每筆都綁 `24365 bytes / 512a5aa19bf1d10c58a6722376161de1d054409e60334750beb9a9013b5614bc`。使用真裁決原件及隔離行情 fixture，不冒稱 EP55 正式市場資料或自然排程已通過。

交接入口與消費端再驗：
```text
node --test docs/self-media/podcast/tools/check-cowork-brief.test.mjs docs/self-media/podcast/tools/run-cowork-handoff.test.mjs docs/self-media/podcast/tools/check-cowork-staged.test.mjs
ℹ tests 59
ℹ pass 59
ℹ fail 0
exit 0
```
合計242項通過。交接流程中的故障輸出包含刻意的 timeout／缺逐字稿負例，不是正式 EP55 在執行；fixture 的非零子程序是否被正確處理由對應測試驗證。

## 當版檔案

| 檔案 | bytes | SHA-256 |
|---|---:|---|
| tools/build-cowork-brief.mjs | 107855 | 7722b6c0a46232e46e44e3d7d21d9df2a35ff6968decc5caf0212c6fefc1a03c |
| tools/build-cowork-brief.test.mjs | 188658 | eed4bdb5d813e7c82842d64b49df7873c5470b1d7c8b028c93485d76b9230f60 |
| cowork-workflow.md | 55108 | 08ca2e3c08e98d4206f089de38ca647cfe930102d0e40e8d904784ad3510d6b5 |
| decisions/README.md | 4275 | a338fff70f0659aec50b7b29316b50b28d94941abc42d0c1a9319f2ddad77709 |
| decisions/owner-rulings.jsonl | 24365 | 512a5aa19bf1d10c58a6722376161de1d054409e60334750beb9a9013b5614bc |

本輪沒有提交整批 dirty tree、push 或部署。A 的程式接線與C的研究流程改造是不同變更；9/16仍須讀實際執行證據，不用本次 fixture 宣稱排程成功。

## Claude 獨立覆核

Claude 本輪結論為 **ACCEPT**，獨立執行：

```text
cd docs/self-media/podcast && node --test tools/build-cowork-brief.test.mjs
tests 152 / pass 152 / fail 0
```

覆核確認四種綁定、來源歸屬讀序、更正關係、EP54 排除、隔離測試及 checker 共用 builder 的預期清單；這152項與上述242項有重疊，不加總為394項。

Claude 提醒 EP55 起 replay 也會綁裁決檔。Code 接受此觀察：本輪維持 EP55 起同一綁定規則，並未實作歷史裁決快照重建；若後續要求以當時裁決重播，須另定快照來源與驗收，不在本輪擅加排除條件。C 維持原排期。

## Cowork ACCEPT 後續：欄位層級澄清（2026-09-14）

Cowork 回傳獨立覆核 ACCEPT 並提出 R035 → R038 → R040 的讀序疑義。本節是後续版本收據，上方五檔 SHA 保留為前版驗收，不冒稱仍是本輪版本。

Code 接受需要澄清，但不認為原規則必然要求停在 R035：原話歸屬與執行更正本可同時成立，缺的是明文區分。已在 `tools/build-cowork-brief.mjs:1566` 注入：原話保留歷史引用，執行版本追到 R040；帶 source_type 的更正可被採用，但不冒充本人說過的話或新授權。另修正建議中「只取最後一筆」的風險：R040 是部分更正，未改的 R035 目標及 R038 條件仍須保留，不能整篇覆蓋丟失。

`tools/build-cowork-brief.test.mjs:3158` 起補八條文字可達性斷言（包含 Claude 第一輪要求的兩項補強），沿既有四種實際 brief 生成及 checker 驗收；本輪沒有新增鏈解析器，也不以文字測試宣稱 LLM 必定理解。EP54 排除測試保留。

### 實跑

先補測試、未修 builder：

```text
node --test --test-name-pattern='A 裁決原件' docs/self-media/podcast/tools/build-cowork-brief.test.mjs
expected: /owner_words 保留原筆原文.*歷史引用/u
ERR_ASSERTION at build-cowork-brief.test.mjs:3158
exit=1
```

修復後同指令：

```text
✔ A 裁決原件：兩集型兩階段真檔綁定、缺檔與漂移判紅，保留來源歸屬
✔ A 裁決原件：EP54 兩集型兩階段不追綁，即使裁決檔不存在仍沿舊契約
ℹ tests 2
ℹ pass 2
ℹ fail 0
exit=0
```

回歸：

```text
node --test docs/self-media/podcast/tools/build-cowork-brief.test.mjs docs/self-media/podcast/tools/check-cowork-brief.test.mjs
ℹ tests 163
ℹ pass 163
ℹ fail 0
exit=0
```

### 當版來源與 C 排期

| 檔案 | bytes | SHA-256 |
|---|---:|---|
| tools/build-cowork-brief.mjs | 108775 | 8f688b226506eed148515f0db867048256159a2dbc926f3c52b00c7829cd0125 |
| tools/build-cowork-brief.test.mjs | 189312 | fbdf57f2dabb11832f130170c2dbe35cbb983bc12186532eeb5391073fb25f95 |
| decisions/2026-09-13-research-brief-digested-spec.md | 4771 | 62e5804246ffcb0fe854f8470ff33deb48b6eb58b7bd490e41c96e095452d7da |

C 的五條驗收已完整加入規格第48行起（三層、一層、無更正、不回寫、自動延鏈）；另列部分更正、分支／循環／缺引用／未定提案等邊界。僅記規格，維持等 9/16 首次無人值守實際證據後實作。

受保護原件讀回：owner-rulings 仍為24365 bytes，SHA `512a5aa19bf1d10c58a6722376161de1d054409e60334750beb9a9013b5614bc`；EP54稿 `e0660264a9bfdf42635b3d16805ff46e9a5f39edf8a75f50074ffabb4755629b`、registry `f46a31bbbfb6989ab446ac2f799ce8ebe8fc88fbea91e12e1c12e021e6a7b903` 均未變，`ep55_exists false`。未改原生排程、raw／witness、持倉、Notion 或已錄作品。

### 當版 Claude 複核

原文：`../../.tmp/a-ruling-layers-20260914/claude-review.md`（相對 self-media 根目錄為 `.tmp/a-ruling-layers-20260914/claude-review.md`）。首個受限環境呼叫超時未交件並終止；重試後有原文交付，兩輪均由 Code 讀完再回應。Claude 第二輪確認兩項補強，獨立 `A 裁決原件` 2 pass／0 fail，結論 ACCEPT。Code 反駁的 ledger「41行」及 R040 缺失範圍，Claude 已查原件更正為40行、缺完整基準值而不只理由。

分數原樣保留：correctness 10／regression-safety 10／coverage 9。最後一項未驗的是 Cowork 實際消費文字後的語意行為；本次只驗注入、收據與既有 checker，不宣稱全流程10/10、不以舊版 ACCEPT 代替當版，也不提前實作 C。Code 接受此證據邊界；9/16 實際交付另驗。
