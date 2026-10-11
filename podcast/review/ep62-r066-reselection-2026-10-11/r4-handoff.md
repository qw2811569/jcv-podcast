# EP62 R066 R4 接續

- 在做什麼：EP64 開獎前的 reader／disclosure／background research 入口；R4 程式交付完成，未 commit／部署。
- 定案：公開五檔 6672/4979/6488/4763/4915；Q3 experiment live 保留 4979/2449，現行公開 Q3 4979/6488 另以 append-only 註記；EP62 4763 disclosure name=null 保留。
- 裁示：R066 與本次 R4 brief；禁止改 owner rulings、entry、promotion、留存原件及已升格 EP62 活檔，不碰 P1/P2、不改尺／窗／基準。
- 證據入口：同目錄 delivery.md R4；r4-runtime-files-for-pin.json；r4-runtime-final.log；r4-python-final.log；r4-invariants-readback.json；r4-live-annotation-readback.json。
- 未完待辦：主責 pin 7 個 runtime；EP64 觀察窗截止 2026-10-16(Fri) 13:30 Asia/Taipei 後，實跑真實市場結算。本輪測試不是實際市場結果。
- 下一步：P3 root 執行 node podcast/tools/settle-ep62-background.mjs --episode ep64；研究只寫 data/strategy-evaluation/ep62-r066-background-settlements.jsonl，不接公開卡或 verdict。Q3 experiment 另跑 q3-confirmation-shadow.mjs settle --episode ep62，原配對不換。
