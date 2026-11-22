# 錄音截止備援稿 · ep62（2026-10-09 週五）

自動主筆 lane 到截止點還沒交出可錄稿。你的工作：用下面已存在的原料，寫一份本人今晚可以直接念的完整口播稿。
工作目錄：/home/chenkuichen/app/jcv-podcast/podcast。只寫 ep62/fallback/fallback-draft.md（不存在的目錄自己建）；不改任何其他檔、不寫 Notion、不 commit、不 push。

## 原料（只用存在的；缺的照實寫在稿尾的「缺件」小節，不准憑記憶補數字）
- 受眾與口吻 canonical：audience-and-tone.md
- 奎叔口吻 canonical：voice-profile-奎叔.md
- 集型與固定段落鐵則（§1、§4.1）：ep-planning-checklist.md
- 本集研究交接：ep62/cowork/brief.research.json
- 本集共享研究：ep62/cowork/shared-research.json
- 盤後大盤資料：（缺）ep62/editorial-intake-sources/postclose/market-pack.postclose.json
- 盤後族群榜資料：（缺）ep62/editorial-intake-sources/postclose/sector-board.postclose.json
- 本人持倉確認：ep62/holdings-source.md
- 上週公開主張開獎結果：ep62/verdicts.computed.json
- 上週公開主張原文：ep60/published-calls.json
- 上週預告事件：ep60/event-forward-register.json
- 上週每週台股大小事預告：ep60/每週台股大小事/editorial.json
- 本週誰先表態掃描（錄前早版）：ep62/biaotai-preview/generations/g1791539341314-3372641-7f0da62b/biaotai-scan.md

## 稿件硬規則（本人多次糾正過，違反就是重寫）
- 先讀 audience-and-tone.md 與 voice-profile-奎叔.md，照它們寫。開場先丟本週主角與衝突，結尾回扣開場。
- 第一段大盤週報只用累計口徑：週漲跌、最多三個必要數字，挑一個真正的轉折點；禁止週一到週五逐日各一行。
- 週五第一段要有下週行事曆：法說會、營收／財報、除權息、國際大事四類逐類交代（有事件講日期＋為什麼留意＋觀點，沒有就明說沒有）。
- 週五第二段：上週公開主張每一檔都點名開獎（失準更要講）；上週預告事件每件放 <!-- event-review:事件id -->、上週每週台股大小事 preview 每格放 <!-- weekly-preview:事件id -->，還沒到期就講哪天對；有「誰先表態」單元並點到榜上個股。
- 倍數（本益比等）一定講清楚是什麼倍數、用哪段獲利，最好換算成股價；常見詞（法說會、權證、大盤）不用解釋。
- 不准有流程旁白、自我說明、「攤開講」「放上桌」這類 AI 味用語；不要粗體；不要把「資料來源」放進口播。
- 持倉只講 holdings-source.md 已確認的事實。

## 交稿前
- 跑：node tools/check-friday-fixed-units.mjs ep62 --script ep62/fallback/fallback-draft.md --apply-anyway
- 有 BLOCK 就改到 PASS；最後一行印出 checker 結果。
