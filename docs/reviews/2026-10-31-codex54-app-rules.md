# Codex-54：Claude app 規則投影 0.7.1 — REVIEW_READY

範圍：寫稿／圖卡規則搬到 Claude app 可讀的 Skill 與待同步 Drive method；不更新 Drive、不寫 Notion、不改正式機、不讀 token、不寫測試 inbox、不 force push。base：`release/p3-drive-flow-v3`，既有0.7.0來源 commit `2931452abbde90ee13b2c3ba5495e3eefca1402b`。Claude 尚未覆核，這不是已安裝或已接通驗收。

## 既有對應物

先用 codebase-memory 查專案與 manifest：主樹 graph generation `2026-10-07T03:37:38Z`，skills／owner ledger 未納索引，tools 是 excluded subtree；不以零命中宣稱沒有實作，改用 `git ls-tree`／`git grep`／現讀檔。主樹0.5.0落後於指定 release 的0.7.0，故從 release 建稀疏施工樹，不搬主樹 dirty 規則或舊集圖片。

| 唯讀 Claude Code 記憶條目 | 既有 Skill／repo／Drive 對應 | 0.7.1 處理 |
|---|---|---|
| card-win-rate-priority | repo R063／R065與card-format已有策略；Skill無圖卡規則，Drive method無圖卡檔 | app-card規則說明提高現行標準下勝率、不放隨機註記、不灌水；舊shadow程序以R065更正 |
| card-copy-no-filler | repo R067／R068與card-format已有刪字標準；app缺 | 投影必要字、刪歷史筆數／說明、內部原件留痕，不更動數字 |
| card-spec-is-fixed | 既有weekly-taiwan-watch系列／renderer／visual-lock、friday renderer及episode-types已鎖版；app缺 | 固定週三兩張、週五三組；公開名稱／legacy slug、檔名、尺寸／字型／色票、逐組對照及交件 |
| sector-card-is-story | repo card-format仍有舊carousel敘述；Drive五檔沒有圖卡規格 | 族群榜與對帳單限動、不做caption／不索網址；保關鍵證據 |
| score-despite-late-card-post | release ledger至R074；PR #64已有R075，未併入此base | 從 `origin/pr-64` 原樣取唯一R075 LF行（不重編裁示），投影入app-card並在方法加覆蓋說明 |
| valuation-v1-stations-friday | editorial-method已有v1算法及缺凍結資料不報價，Drive也有；Skill未含供料時點／公司行動注意事項 | 不重抄算法，app-writing補資料包名稱、凍結前供料、10.5%斷層注意事項、缺包不硬報價 |
| owner-questions-in-claude-app | 0.7.0 SKILL已含app直接問／前1–2集實錄 | 保留原段；reference只路由並補白話問決策規範，不另建收稿轉問流程 |
| notion-writer-is-claude-app | R074、0.7.0 SKILL與delivery-contract已完整 | 保留既有單writer、最大完整輪、保本人內容與圖卡、讀回；只補衝突優先序，不操作Notion |
| ig-account-self-lookup | repo editorial／cowork有帳號但仍留「查不到問網址」舊句 | app-card沿既有帳號自查；同一已裁示事項不重問，未知保留；R075不等IG |
| plain-decisions-for-owner | 0.7.0只有「卡在哪、誰接、下一步」 | app-writing補一句話說做法與結果、最多一句代價；不丟術語、不虛報勝率 |

條目來源目錄：`/home/chenkuichen/.claude/projects/-home-chenkuichen-app-jcv-podcast/memory/`；十份均唯讀。沒有改 Claude Code 記憶或把該目錄當 app 的必要依賴。既有研究／口吻／R073／R074仍沿原文，不複製到新reference全文。

## 衝突與裁定

1. card-win-rate記憶還要求R063先shadow；R065已明確取代②③④該程序。保留shadow背景，不讓app恢復舊前置門。
2. card-format §2與§3有週三開獎／top3／累積戰績，§4舊footer也含方法句。§3本就標舊制；當期以固定集型、逐檔contract與R068為準，不上歷史筆數、方法句或隨機註記。刪字不外推成刪事件內容或族群榜證據。
3. card-spec記憶稱三組之一「上週大小事開獎」；repo renderer公開名已是「大小事後來呢」，legacy目錄／檔名仍保留前者，不能拿記憶改回公開名。
4. 舊稿母體／晚發時序限制與R075衝突，以R075照錄音口徑入帳、不等IG；錄音與卡不同、缺契約或既有gate阻擋仍STOP。PR #64的既有EP66／EP68阻點未由本票解掉。
5. ig記憶允許查不到再問本人網址，與現行AGENTS同一事項不重問及R075不等IG衝突；新投影自行查並保留unknown，不重索。
6. owner-questions舊記憶要求程式收稿後同步Notion，已被R074取代；沿0.7.0現有app單writer。Skill與舊method衝突表補上R074／R075優先，不把R074當成舊writer實際停用證明。
7. 主樹及Drive方法均有舊環境／路徑／snapshot；以已讀release與最新owner裁示比對，只改本票相關覆蓋段，不回寫已錄／已發布或消費中的凍結方法。

## Drift 檢查與封裝

沿用 `references/source-manifest.json` 的version與sha256，補schema、12份repo權威SHA及11條裁示LF行SHA→reference heading綁定。全ledger SHA也釘住，因此追加裁示、改舊裁示、改規格或漏包reference都要求重新分類、對齊、覆核，再更新manifest；不是自動把hash重算就算審過。這只驗bytes、版本與引用存在，不能證明語意正確，Claude仍須審內容。

- `python3 podcast/tools/check-desktop-writer-sources.py`
- `python3 podcast/tools/check-desktop-writer-sources.test.py`（9項：真來源、追加／更改裁示、投影改動、binding遺失、漏列reference、版本、可重現ZIP、漂移禁封裝）
- `python3 podcast/tools/package-desktop-writer.py --output <zip>`

ZIP根只有 `SKILL.md` 與 `references/`，source-manifest不自含hash；程式以固定ZIP metadata重現。CI新增來源路徑觸發、上述drift與封裝測試。CI最多3次，實際run與封包SHA由本票 `.tmp/codex54/summary.md`／收據記錄。app開工前SHA比對仍凍結，不把repo檢查變成app新停工條件。

## Drive method 待 Claude 覆核後同步

本輪唯讀列出指定method folder `1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW`，共5檔，只有editorial／voice-profile／voice-lexicon／audience／pre-write；沒有card-format或兩份app補充。現行editorial原檔已下載保存，37270 bytes，SHA `232c3f3f1c46405772d352d7658d43c2530b928671b7673ab610578159f407be`。before raw在主樹 `.tmp/codex54/drive-before/editorial-method.md`，metadata同目錄；候選、diff及同步清單在 `.tmp/codex54/drive-candidates/`。現在Drive寫入0次，Claude覆核0次。

| Drive目標 | 既有ID／狀態 | 待核候選repo來源 |
|---|---|---|
| editorial-method.md | `1oAgYBRzhztv92gMhS6338bGHkIJuHKCY`，同ID更新 | `podcast/editorial-method.md` |
| card-format-system.md | 5檔listing中不存在，覆核後同folder新增 | `podcast/card-format-system.md` |
| app-card-rules.md | listing不存在，覆核後新增 | `podcast/skills/desktop-writer/references/app-card-rules.md` |
| app-writing-rules.md | listing不存在，覆核後新增 | `podcast/skills/desktop-writer/references/app-writing-rules.md` |

接手者先審exact diff／ZIP，再執行既有operator：重列folder及重抓before raw核對modified time／SHA（若有新同名檔先停並對齊），保存每一個被換檔的before；沿原ID更新／只對仍不存在的檔新增，不動其他四個方法。每檔raw readback比對候選SHA／bytes並記ID與原生收據，不用preview。候選若在覆核後又改，重審新版本，不拿舊簽認上傳。Skill上傳／安裝另留app實測原件，本票僅REVIEW_READY。
