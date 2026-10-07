# 給 Cowork：錄後記憶反證與待修（2026-09-14 Mon）

最新進度（2026-09-14 Mon）：本人已單次授權 Claude Code 修 `paras()`，Codex 獨立驗收；D 的長串、吞短尾、合併超界已修，EP54 與歷史時序已同版重算。證據見 [修復收據](paras-fix-2026-09-14-evidence.json)。其他原件仍按 R036 由 Cowork 維護；下方裁決來源更正仍待 Cowork 處理，本次沒有代寫。

## D：已修；以下保留原始反證

`tools/voice-paras-layout.test.mjs` 的三個指定排版已驗：各 6000 漢字；正常、多行逗號、750 行短語皆保留 6000 字並產 150 段。舊短語算法 0 段，現版 150 段。

但 `('今天市場正在變化，' * 750)` 無換行／終止符時，現行 `paras()` 仍只有 1 段。原因是 `len(han(seg)) >= minlen` 直接 append 長串；沒處理超長片段。已留一個 TODO 反證，期待 >100 段且不丟字。請 Cowork 在自有 `script-vs-delivery.py` 修，Code 再驗收；不要只把 TODO 刪掉。其他風險：尾部不足 minlen 的 buf 仍會丟失，要在變更說明交代統計口徑。

## 裁決歸屬與統計

- 當前 owner-rulings 共 34 筆，9 true／25 false，與新版工單 8／26 不同。R036 新增後版本已變動，不能沿用舊筆數。
- R034 的 owner_words 是「（由實錄推定，非本人口述）」，不屬本人挑選選項。請追加更正／來源說明，不回寫原行；不能把研究推定當成本人原話或已裁定禁語。Code 未更動這份 append-only ledger。
- G 的「26.7 高於中位 24.8」與「第 3/15 低」矛盾；需固定同一母體、工具 SHA、清洗方式與千字分母再排名。Code 候選目前排除 EP31 訪談與 EP52 未分廣告，共 14 組；原 16 組全樣本只作舊基準重現。兩者不能混排。
- EP54 review 第十節的 `2026-09-13(Sat)` 星期應為 Sun；Code 未直接編輯當集 review。

## Claude 互審採用與不同意之處

- 採用：短影音標題污染統計風險。Code 接線衍生檔另列 `cleaned_metrics` 為趨勢依據，保留 raw 欄位重現原 CLI；不改 Cowork 三支工具。
- 採用：README 的 superseded_by 改為讀取端推導，原裁決不回寫。
- 不採用直接把 R034 舊行 status 改成 proposed：違反 append-only。應由 Cowork 追加來源更正及適用狀態。
- 工單所述人讀研究包方向採用；A/C 實作等 2026-09-16 實際無人值守結果落檔後另開變更。主動核對原 PDF 不算失敗；缺關鍵材料而不得不重做研究才是供料缺口。週五不套週三一字定調。

錄後候選門檻僅是待審證據：單字「扯」可能出自「扯遠」，不得直接歸成反應語氣；歷史零出現也不能證明本人討厭。詞庫採用及修改仍由 Cowork 負責。

## D 修後接收資訊（2026-09-14 Mon）

- 工具 SHA：`33cb2d0b02ca27b82daf8317546a2471ab1e52ba03345180645ff687c6b4ac70`，15391 bytes。單次授權只修斷句/helper；其他四份 Cowork 原件未改，維護歸屬不變。
- 原 6000 字無換行逗號長串從 1 段改為 150 段；130 字連續合併反例改為 `[39,80,11]`。沒有吞字；預設測試不再有 TODO。
- EP54 CLI 第2/3項為72/88段；清洗比較為72/89段。固定 cover<0.35：179段／6671漢字＝26.833／千字；14組可比語料前13集中位24.777，EP54第10/14低。舊26.683是舊算法歷史值，不把演算法改變說成口吻改善。
- `--latest-before ep55` 實際選 EP54、生活開場。詞庫候選14、篩除42，皆待審且auto_promote=false。
- A/C依約等2026-09-16實際無人值守證據；未先改brief或排程。

## 2026-09-15 結算 fixture 回覆與最新狀態

上方 A/C 同時等待的記錄是歷史狀態：A 後來已依 R042 提前完成，欄位澄清也已由 Cowork ACCEPT，見 [A 當版收據](owner-rulings-binding-2026-09-14.md)；只有 C 繼續等9/16實際無人值守證據。

本次 Cowork 提報的 compute-verdicts fixture 缺 `official-vm-transport.mjs` 已重現並修復：原37項全過，新增依賴閉包與實體缺檔負例後為38/38。全部13個靜態依賴已查，另移除 transport／threshold 確認會判紅再復原，沒有 skip 或放寬舊斷言。固定核心回歸已接 `npm --prefix docs/self-media run test:podcast-runtime`，280/280；完整 npm test 本來即涵蓋它，先前漏的是手挑局部回歸。

Cowork 不需重跑 EP54 或改稿，也不需執行 Code 的測試入口。詳細修改行號、SHA、原始輸出與當版覆核狀態见 [結算測試修復收據](compute-verdicts-fixture-repair-2026-09-15.md)。本次不改排程、裁決原件或正式資料，不提前建立 EP55。

## 2026-09-15 R043／R044 接收

42列／28389 bytes／SHA `7cb07362f2b5c22bf9eb2676c7a9a6c59c5fdd8bc3ac1c71e9b3f1d280ea1034` 已用真實原件在隔離環境驗過週三／週五 × research／writing 四種 brief；163/163，三支 checker 相關測試49/49。正式 EP55 未提前建立；正式 builder 動態綁定，舊40列 receipt 留作歷史。

R043 是編輯品味而非本人用詞樣本；R044 四拍可選、轉折須有證據。writing check、style、deliverables 皆無四拍必過項，本輪不加任何四拍 gate。完整指令與四筆 SHA 收據見 [R043／R044 驗收](owner-rulings-r043-r044-binding-2026-09-15.md)。Cowork 消費時讀兩筆及部分更正關係；不要只讀 R044 而漏掉原歸屬限制。C 排期不變。
