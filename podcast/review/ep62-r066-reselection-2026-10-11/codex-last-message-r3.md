R3 已完成，真實 `--check` **PASS，未執行升格**，待 Claude 接手。登記 entry、31 個受保護活檔與 59 份留存原件均無漂移；runtime pin 清單已更新。

以下 SHA 縮寫為前 12 碼，完整值與操作方式見 [delivery.md](/home/chenkuichen/app/jcv-podcast/podcast/review/ep62-r066-reselection-2026-10-11/delivery.md)。JSON 位於 `ep62/`，卡片檔位於 `ep62/下週族群風向/`。

| 升格檔案 | 舊 SHA → 新 SHA |
|---|---|
| forecast-contracts.json | `36ea90416a16 → fbe369787bf7` |
| frozen-calls.json | `fb4d6397b887 → 536a2dc6397d` |
| published-calls.json | `85fbfc449c18 → 884c83b91bf1` |
| r066-preflight.json | 新增 → `b8190f70e152` |
| selection-validation-issuance.json | `95a8033019c7 → 59b8e8759a7c` |
| 01 封面 PNG | `5d50d8c68aac → 5d50d8c68aac` |
| 02 上週開獎 PNG | `a963232787c3 → a963232787c3` |
| 03 籌碼矩陣 PNG | `8456517fe2db → 90ba20f4ee1a` |
| 04 排行 PNG | `5fd21988aaa0 → 204f8ce5bf73` |
| HTML | `43440f44467a → 8decf398e300` |
| card-data.json | `2d90f3cd278e → 5e16fe89aa06` |

測試：Node **1538/1538**、Python **214/214** 全過。R066 共 **42 項**，其中 R3 新增 **13 項**，涵蓋 promotion check、所有活檔／原件／紀錄竄改 BLOCK、安全重試、四個實際 reader、formal checker；完整測試名稱及 red／green 證據已列於交付。

19 支直接讀者狀態如下；四個指定 reader 已實跑，其餘為源碼核對：

- **自動正確（11）**：biaotai-disclosure、scan_biaotai、render-friday-carousel-draft、build-cowork-brief、sync-notion-calls-db、open-loops、check-biaotai-card-disclosure、check-research-mainline-strategy、lint-deliverable、card-output-applicability、friday-fixed-units。EP64 仍需正常重建新 SHA 的 lock／brief。
- **仍需改（2）**：selection-validation 不接受 R066 issuance schema；q3-confirmation-shadow 須用留存原件重播舊 experiment，另註記新 live 名單。
- **不相關（6）**：biaotai-legacy-comparison、podcast-recording-deadline、check-biaotai-disclosure（現行 frozen scope）、check-roster-coverage、prepare-ep58-friday-release、backtest_biaotai_q34（歷史結算）。

兩個可選項都未做：Q3 live 註記與背景三檔結算入口。後續做法已寫入交付；沒有改 issuance／population，也沒有發布、Notion 寫入或部署。

