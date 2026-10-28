R4 已完成，未 commit／push／部署。2695 個既有受保護檔案 SHA 全部未變。

- **Warning reader**：綁定 R066 與原 issuance SHA，EP64 使用新五檔。`R4 warning reader`／`EP64 warning report` 等 3 項全過。
- **Q3 shadow**：用留存原件重播，對照仍為 4979／2449；公開 4979／6488 已另加 append-only 註記。`R4 Q3` 2 項全過。
- **股名規則**：兩個 disclosure producer 共用規則，能讀 `材料*-KY`；既有 EP62 的 null 保留。disclosure／freeze 2 項全過。
- **背景結算**：2449／6805／8021 沿用原尺，結果只寫獨立研究 JSONL。`R4 background` 3 項全過。

驗證：R4 **10/10**、讀者回歸 **106/106**、runtime **1547/1547**、Python **214/214**。

[完整修法與測試名](/home/chenkuichen/app/jcv-podcast/podcast/review/ep62-r066-reselection-2026-10-11/delivery.md:116)；[七個 runtime 檔與完整 SHA](/home/chenkuichen/app/jcv-podcast/podcast/review/ep62-r066-reselection-2026-10-11/r4-runtime-files-for-pin.json)。

背景入口於 **2026-10-16(Fri) 13:30** 後，在 repo root 執行：

```bash
node podcast/tools/settle-ep62-background.mjs --episode ep64
```

目前實跑為 `NOT_DUE`，尚未查詢或結算未來行情。