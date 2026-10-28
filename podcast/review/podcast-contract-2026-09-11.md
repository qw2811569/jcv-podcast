# 製作分工、錄音限制與90分鐘課程同步

日期：2026-09-11(Fri)。本紀錄的最新使用者裁定優先於先前討論。

## 使用者已確認

- 口吻已由本人與原生Cowork核對完成，沿用結果。這輪不重寫EP53、不再用舊集測口吻；ABF下一集提議尚未取得本人確認。
- Code與Claude Code負責完整原料、課程及每週三安排，先與本人核對當次主題；Cowork按已確認口吻產稿、標題敘述、自審與回報。Code負責圖卡，真音檔到位後才做逐字稿與短影音段落。
- 第一段沒有三分鐘硬上限。週三族群定調固定要有，至少兩個不同數據維度；證據不足明講「這週沒有主軸」。週五不適用此LOCK。
- 正文不需要MUST-SAY標籤。重要判斷仍須寫清楚，不能以缺少標籤判紅。
- **所有課程都是90分鐘。** 先前把私人備課150分鐘與產業地圖90分鐘分成兩種規格的假設已撤回；產業地圖與私人備課共同時程以 `產業地圖/course-plan.md` 為準。資料夾內既有財商入門／波段實戰招生版本保留其主題，時長同樣90分鐘，沒有僅因時長更正擅自把其他課程改題。

## 程式實作與驗證

移除 `tools/check-recording-ready.mjs` 的900字上限與專用字數函式，保留段落切分、來源完整性、固定單元與研究檢查。研究memo篇幅與主持人開場聚焦是不同規則，沒有一併刪除。

`tools/build-cowork-brief.mjs` 的研究／寫稿兩階段均交付無硬上限、沿用口吻、主題需確認與不強制標籤的規則；兩維定調僅套用週三。`editorial-method.md`、`production-guideline.md`、`cowork-workflow.md`、`episode-workflow.md`、`ep-planning-checklist.md` 與 `tools/episode-types.json` 已同步。

根據 `check-insight-spine.mjs` 原始碼，`must_say` 是句子內容的正規化比對，並非語意模型或標籤比對；此次保留。兩維度資料是否足以支持定調由原料核對與主筆自審判斷，程式未新增以幾個關鍵字代替研究判斷的檢查。

執行 `node --test tools/check-recording-ready.test.mjs tools/check-insight-spine.test.mjs tools/build-cowork-brief.test.mjs`：**205/205通過**。包含週三／週五長第一段無MUST-SAY標籤仍可通過、缺重要內容仍擋、兩階段政策與週五排除。Claude另獨立執行同三組，55＋17＋133全部通過。

實際本日EP54於凌晨唯讀檢查為 `INPUT_BLOCKED`（尚未有research brief，等待當日供料）。這不是盤後排程的成功證據，本輪沒有偽造本日收盤資料、重建舊集凍結原料或通知Cowork重寫。

追加 `prepare-cowork-materials.test.mjs` 與 `run-cowork-handoff.test.mjs`：52/52通過，包含主線／候補原料、未來週三接線、既有來源保護、失敗不放行。上述五組合計257/257；隔離fixture與stub測試不等同本日真實盤後供料完成。

## 跨模型互審

原文在 `.tmp/podcast-contract-20260911/code-review.md` 與 `root-review-response.md`。

- 採納Claude找到的 `episode-workflow.md`「機器驗第一段上限」殘留，改為段落切分。
- Codex反駁Claude「私人頁未修改、已提交」的結論：root repo忽略nested self-media，該頁在nested repo為untracked；缺少M不是未修改證據。`industry-current-prep` 是Codex在第一份審查之後新增，不能指責先前審查漏看後來才有的內容。
- 第一份報告將brief的範圍界線誤寫為使用者逐字要求，後續互審已指出歸屬錯誤。
- 私人頁與公開頁的90分鐘同步另由兩位Claude分工實作，Codex驗證時間總和、共用連結與呈現。

## 容量處理收據

刪除裁決由Claude（provider=anthropic）先獨立複審，原件 `disk-review.md`、`disk-review-manifest.json`。Codex沒有採用整包刪除研究暫存的建議，縮小實際處置：

1. `npm cache clean --force --cache /Users/chenkuichen/.npm`：清除約353MiB下載快取，可重新下載。沒有刪除npm設定、安裝套件或研究原件。
2. `.tmp/human-writing-integration/logs/` 中 `codex-A2.log`、`codex-4B.log`、`codex-fixB.log` 三份紀錄壓成同名 `.gz`，節省約70MiB；`gzip -t`三份皆通過，內容可用`gunzip`還原。未刪其他review文字或截圖。
3. 保留被引用的raw／唯一驗證環境、其他程序正在用的副本、Cowork資料、原始音檔與既有成品；未清空整個.tmp或系統服務快取。

觀測可用空間由約4.3GiB升至4.9GiB，受同機背景寫入與APFS回收影響，不能把差額全部歸於這次清理。仍使用98%，容量警戒尚未根治。

## 90分鐘收尾驗收

- Claude修改私人備課頁：正式總覽、各段小節、九段場控、提醒、頁首尾與導航；13:30–15:00，歷史深讀與長練習保留在延伸區。Codex驗實際DOM與瀏覽器行為。這支由Codex啟動的Claude CLI在檔案修改後由Codex中止並接手最後驗收，未取得它原先約定的`90min-review.md`；不宣稱該CLI正常交付了自審報告。未停止使用者原有Claude會話。
- 另一位Claude完成五份公開／規劃HTML，原文 `public-90min-review.md`。Codex接受「不同課綱不因90分鐘而擅自換題」反駁；另外修正財商規劃的總分階段1分鐘落差，使總覽邊界15／36分鐘與詳細表一致。
- 報名表設計與Lily轉傳文案改為90分鐘；歷史長版提案加上現行90分鐘版本連結與不再適用說明，保留沿革。
- `node 產業地圖/verify-course-timing-sync.mjs`：PASS。六頁不再有現行150分鐘口徑；私人總覽／場控與產業教案相符；兩份波段招生流程彼此相符、時間连续且合計90分鐘；無JS錯誤。
- 額外Playwright實測1366／390寬：私人頁无全頁橫向溢出、checklist勾選重新整理保留、場控tab可開、共用接棒連結可點到`#relayTitle`，全部PASS。不是僅搜尋文字。
- PDF技能：從當前HTML輸出 `lecture/新手投資講座/新手投資講座-招生簡章-90分鐘-2026-09-11.pdf`（2頁，2,730,721 bytes），檢查字型、圖片、兩頁呈現並修正主標斷行。來源SHA256 `6c3fb10f6c36a9366a06fa2ec1acfd6fb2d54cd007017640c8b080cb0b696e51`。原有兩份舊PDF保留作歷史，不冒充新版。
- 本輪沒有部署VM／公開網站，私人備課頁維持不要部署。沒有呼叫Cowork重寫稿或再做口吻測試。
- 收尾先觀測約4.7GiB，稍後再測約4.5GiB，npm內容快取僅228KiB；同機背景寫入仍在消耗空間，尚未根治容量警戒。
