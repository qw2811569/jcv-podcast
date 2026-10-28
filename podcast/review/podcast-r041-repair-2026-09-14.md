# R041：口播免責、時長與維護權殘留修復

2026-09-14(Mon)。本次只修 Code 維護的現行規範及注入文案，不改原生排程、registry、EP54 或凍結原料。A／C 維持待 2026-09-16 實際無人值守證據後實作。

## 逐項結果

1. `voice-profile-奎叔.md:123,125`：兩句收尾免責改為節目描述專用、口播不放。§13 未重排，139／163／176 未動。
2. `EPISODE-PLAYBOOK.md:247,430`：兩個第一段讀序改為「依內容估時，無秒數預設」，保留「最多三個必要數字」。
3. `tools/build-cowork-brief.mjs:1154–1165`：profile 由 Code 維護；詞庫與回看規範由 Cowork 維護。當集候選只記 review；各自於下一輪綁定前更新自己的原件，双方都不在消費中改已綁 SHA。Code 保留綁定、測試、gate 接線責任。已與 `cowork-workflow.md` 每階段讀序及 R036 段對齊，不再把兩種維護者統稱 Code。
4. `audience-and-tone.md:166`：描述列加「口播不放」。`EPISODE-PLAYBOOK.md:266`：註解明指三項檢查屬 `title-and-description.md`，口播不放免責。沒有改現行 checker 邏輯。
5. `cowork-workflow.md:143`：未來覆核必走完整 research／writing 讀序，以實際 required_inputs／builder 宣告核對方法原件與注入文案，不把固定五份檔名當完整範圍。
6. `tools/build-cowork-brief.test.mjs:3233,3244,3278`：現行文件對照測試＋四種實際 brief 的維護權斷言。

## 真實指令與輸出

修正文案前，先加反證測試：

```text
node --test --test-name-pattern='R041|EP55 口吻讀序分 phase' docs/self-media/podcast/tools/build-cowork-brief.test.mjs
✖ R041 現行 voice profile 的 §13B 免責只在描述，不在口播收尾
✖ R041 週三週五 playbook 索引無秒數預設，上架免責註解指定載體
✖ EP55 口吻讀序分 phase：回看步驟先於動筆，且不認原對話、不覆寫 voice_profile
ℹ tests 3
ℹ pass 0
ℹ fail 3
exit 1
```

修正後同一指令：`tests 3 / pass 3 / fail 0 / exit 0`。

完整回歸與原件綁定：

```text
BINDING_RECEIPT_OUT=/Users/chenkuichen/app/test/docs/self-media/podcast/review/podcast-r041-repair-2026-09-14-binding.json node --test docs/self-media/podcast/tools/build-cowork-brief.test.mjs docs/self-media/podcast/tools/check-ep-deliverables.test.mjs
BINDING_REBUILD_PASS wed/research ep55 required_inputs=47 voice_inputs=2 checker_ok=true
BINDING_REBUILD_PASS wed/writing ep55 required_inputs=48 voice_inputs=2 checker_ok=true
BINDING_REBUILD_PASS fri/research ep55 required_inputs=40 voice_inputs=2 checker_ok=true
BINDING_REBUILD_PASS fri/writing ep55 required_inputs=43 voice_inputs=2 checker_ok=true
ℹ tests 181
ℹ pass 181
ℹ fail 0
exit 0
```

[綁定回執](podcast-r041-repair-2026-09-14-binding.json) 是隔離 fixture 用兩份真實 current 校準原件做 builder→write→checker 驗證，不是真實 EP55 行情交接。詞庫 `13744 bytes / b116635df541a57e2bcc8c981258b6ff8b9064a55475772b6ffc73c2c5913942` 四種組合都已驗到。未建立 production `ep55/`。

## 修改檔案 bytes／完整 SHA-256

| 檔案 | bytes | SHA-256 |
|---|---:|---|
| voice-profile-奎叔.md | 29898 | 712d15fb02da02dc3d0955034b62aa1c02875d78450b126bc34f120adb68b687 |
| EPISODE-PLAYBOOK.md | 74718 | f410b1848f1cad1adb2821669898472ac236c1b16440a9d863b06665fa27669f |
| audience-and-tone.md | 33776 | a2004667c8990fa0972d3e649119da4cd30d560266092f6b4343d203c173ffb4 |
| cowork-workflow.md | 54209 | 889d59f3b62bbc6b3b581576dae1b501cc54f4f4da8d2de05274b10b50cacb52 |
| tools/build-cowork-brief.mjs | 106643 | 30d1f9ed627631e984a8f420ad264302224cb10807afd9cfd14a219e426bc8e0 |
| tools/build-cowork-brief.test.mjs | 185607 | f6982d7656f853082a834630b1b345b688397401087d02e06e433a5c2b602e07 |

## 未動範圍與界線

Claude Code 已独立讀取最後版本、核對 R041／詞庫 SHA、重跑相關測試並回覆 **ACCEPT**；Codex 互讀原文後接受修法結論，並更正 reviewer 把266行新註解誤認為269行既有警告的定位錯誤。原文與更正留在 workspace `.tmp/podcast-r041-20260914/claude-review.md`。覆核回收後六份修改來源的 bytes／SHA 再次核對全部一致。這是文件與注入文案修復的驗收，不是9/16自然排程已成功的宣稱。

開工前後九檔 SHA 逐一相同：Cowork 詞庫、回看規範、三支 Python、owner-rulings.jsonl、episode-registry.json、EP54 draft 與 title。R041 原檔仍為 `934a7bec5771d5d36994ce52fb15c9ddd5da471ffa326196c6472cbeb6d0d023`。沒有操作 Notion、原生排程或採集器；沒有修改 Cowork 列為已乾淨的規範或 gate。

本輪不提交整批既有 dirty tree、不 push／部署。以上 SHA 是本輪驗收時當版；後續變更須重新驗，不沿用本回執。
