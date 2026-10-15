---
name: pi-fixture-layout
description: Pi 照抄大型 fixtures 時會抄錯一行裡的長串結尾括號；CASES 要排成每成員一行
metadata:
  node_type: memory
  type: feedback
  originSessionId: 0f9f8cb5-0112-4811-a9c9-08fffb8c18e5
  modified: 2026-10-14T04:16:20.515Z
---

A05 施工包的 fixtures 由主責產生、Pi 逐 byte 照抄。2026-10-14 的 producer 包（87KB、CASES 一案一行），Pi 連三次（含 xhigh）都在同一種深層巢狀 `{"arr":[{"arr":[…]}]}}` 後多抄一組 `]}`；改成每個成員一行、不縮排（只含原始值的陣列／物件留一行，字串外每行最多一個結尾括號）後第一次就逐 byte 正確。

**Why:** 長串重複結尾括號是 Pi 抄寫的固定盲點，重派或提高思考等級都沒用，只會白燒 20 分鐘一輪；改排版要動到 D0 審過的參考檔，得多耗一輪 D0。

**How to apply:** 新包的 `reference-make.mjs` 一開始就用「每成員一行」的 `layout()` 產生 CASES（範本見 `podcast/review/construction-execution-2026-10-10/a05-recording-producer/work/reference-make.mjs`），送 D0 前先數字串外每行結尾括號數。相關：[[pi-no-time-limit]]

**總量上限（2026-10-14 late-start-asof 包）：** Pi 單次工作有「讀加寫」總量上限：P18 一次讀寫約 280KB 成功；單檔 162KB（讀寫約 410KB）回報輸出容量不足，拆成兩個 84KB 案例檔但仍在同一次工作（約 410KB）也只寫了四檔就收工。設計階段（送 D0 前）就估算每次 Pi 工作的讀＋寫總量，壓在約 280KB 內；超過就把 CASES 拆成資料檔，並把 Pi 施工拆成多次（每次各自的 manifest／說明），不要等 Pi 失敗後再改（改設計要重開 D0）。
