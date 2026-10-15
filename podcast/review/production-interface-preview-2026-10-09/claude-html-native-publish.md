# 本人授權的新P3介面：原生Artifact真正發布

你現在由已存在、已在本機其他對話成功的Linux原生launcher啟動（真PTY，不是--print）。本人要求你看其他對話已成功的內部網頁接法並處理此預覽。歷史查核已完成在P3同目錄claude-conversation-route-report.md；這次請真正發布，不能再只寫調查。

雖launcher從P1 cwd啟動，你的工作scope只在P3：先cd /home/chenkuichen/app/jcv-podcast，讀AGENTS.md、共用AI_CONTEXT/check（應rev5/PASS）；不修改P1/P2/P4 checkout，不使用正式VM或部署。

## 目標
標題：「韭菜之聲｜主持人工作桌・互動預覽」
來源絕對路徑：/home/chenkuichen/app/jcv-podcast/podcast/review/production-interface-preview-2026-10-09/preview.html
source SHA256：74509480a723c3c9466c003132ed34b4c9f59571c3f4a2571364376761390fd5（先自行重驗）；29,113 bytes。

這是self-contained HTML/CSS/JS，四頁籤、四情境、示範交易表單、reset及使用說明。全部DEMO、無外部请求、無backend、無模型/API/Notion/交易/發布操作。新Doc說明頁已存在但它不是HTML Artifact：Doc ID 4d33d293-1418-4def-b464-0d839b2489e3；禁止改它。本次原生HTML作品標題不同。

## 真工具步驟
1. 查看你實際native Artifact能力，直接用原生Artifact工具；先list本人作品按完整標題查重，必要時翻頁。有唯一owned同名HTML才續用；多份、未知ownership或查重失敗就停，不盲新建。排除Docs同類不同標題、所有課程／週三作品。
2. 透過原生Artifact發布此existing HTML，指定完整標題，簡述「介面預覽／全DEMO／未接正式服務」。不帶backend capabilities，不公開催件、不操作share。建立預設private/Only you；回執需含owned／readable only you才宣稱private。
3. 立刻保存真正platform URL、ID、version及工具原文（不含token）到P3同目錄`native-html-receipt.json`，避免重複；後續只用此ID續作。
4. 原生read metadata與path=index.html/fullread，存此目錄`native-html-readback/`，檢查title、owned/private/version、四頁籤與DEMO警語。計量wrapper，不固定預期355/15；尋找source完整bytes出現次數1並驗core SHA。平台若轉換則記差異，不能稱byte identical。
5. 若工具有真正render/screenshot能力就驗首頁及使用說明；不能實際點擊就明寫native click未驗，原offlinePlaywright不冒稱native test。
6. 窄更新同目錄native-status.json的artifact_*／status，保留native_doc及之前歷史觀測；加native-html-report.md記成功路線、actual URL、同名查重、private/readback、render與未驗範圍。

## 邊界
只可寫P3此preview目錄的回執/status/readback/report，不改preview.html、已簽SPEC、EP、runtime、locks、registry、Notion、排程、GCP、正式VM。不讀或搬credentials、不新增API/credits/fallback、不再派模型、不建立server。禁止修改既有課程／週三Artifact與新Docs說明頁。

stdout先交actual原生HTML作品URL，然後ID/version/private/body比對與使用者viewer／點擊未驗。拿不到actual URL不能假稱已發布；若原生工具仍缺，記實際工具面及錯誤。完成後停在prompt即可，不自行退出或重開新session。
