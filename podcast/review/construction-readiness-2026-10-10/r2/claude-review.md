SUBJECT_SHA256=cd07340ce09e8289650ca3f0a6a145d1fba7bc0d799a016dbc58c63f4d3d687d
VERDICT=REVISE
BLOCKERS=0
P2=2

查核範圍：用 `../freeze-review.py` 的 `bundle()` 重算 r2 的七份檔，和父層七份逐 byte 相同。source-baseline 24 份加 supplement 9 份，共 33 份當版 SHA 全部相符。RULING-COVERAGE 60 列的 line、record SHA、id 也都對得上。原件讀了 R036／R041／R042／R045–R051／R053–R056／R059／R062（含 supersedes 和 scope 欄位），還有 10/1 feedback〈本人第二則回覆〉，以及 `author-job:62`、`notify:291`、`brief:1335`、`wednesday-market-projection.mjs:150–205`。本輪沒用 MCP，結構是直接讀 source；沒跑測試，也沒點原生頁。

P2-1：PROPOSAL §3 的時間預算和 R051 對不上。預算是工作 50 分鐘（10＋12＋24＋4）再加「餘量 10」，等於 16:30 才 ready 也算過關。但 R051 的原題就是「16:20 還沒審完時：延後錄」。所以可錄（雙方同版 ACCEPT、完整 gate、Notion 讀回）必須在 16:20 前完成。照現在的寫法，16:25 才 ready 的實驗會被算成「在預算內」，實際上已經觸發延後。週三還有另一層：resolver 在當日 pack 和正式榜出現前會回 `NOT_READY`，而 R059 原件記載 10/7 這兩份 16:15–16:17 才到，所以週三的關鍵路徑不是從 15:30 開始算。
修法：§3 改成「可錄 ≤16:20，也就是資料到手後 50 分鐘，工程餘量 0；16:20–16:30 是本人開錄準備，不是工程餘量」。時間實驗按每個錄音日資料實際就緒的時刻起算，並把週三 R059 的就緒時間列為 B0 必量項。

P2-2：START-HERE 第 2 步寫「hash 錯先停」，第 3 步卻寫「source drift 要分類，另存新 baseline」，兩步互相打架。`verify-package.py` 對 33 份 source 和 owner-rulings 的 coverage SHA 都是硬性 assert，而這些都是持續在變的現行檔（owner-rulings 每有新裁示就會追加）。新對話如果照字面執行，碰到正常的來源變動就會停下來回頭問本人，又踩到「重問」的老問題。
修法：第 2 步改成「SUBJECT、簽章、ARTIFACT 出錯才停；SOURCE_DRIFT 轉第 3 步，只停受影響的 batch」。verify-package 也要把「包本身完整」和「來源有變動」分開輸出，並用不同 exit code。

對方 R1 與父層處置：
- Codex 的 S01–S06：我抽查 `author:62` 和 `notify:291`，都屬實，父層照原意收進 CURRENT-GAPS。
- 不把 5/15/30 分鐘 ACK 寫成既定值是對的，因為本人沒批准過。
- Artifact 只當投影、不當交易入口，正確。
- 父層不採我 R1「Pi 沒 shell、只能唯讀」這個全稱說法，我接受。共用頁限制的是有界 worker，preview README 也有「Pi另行重算確認」的紀錄。
- R051 的 16:20 來自原題本身，不算偷換。R050、R062、R049、R044、R042、R054 的處置都和原件 scope 一致，沒有重問已定事項。

非阻擋項（留給 B0 處理）：
- `cowork-workflow.md:202` 還寫著 R036 的「五檔由 Cowork 維護」，和 R045／R049 衝突。B3 檔包要動 `script-vs-delivery.py` 之前，得先把這條權威衝突收掉。
- coverage 索引 60 列裡有 51 列用同一句 disposition，R045 那列漏了「工具程式歸誰維護」，所以這份索引只能當指引用。
- README 和 MUTUAL-REVIEW 是簽收後才產生的檔，要列進 manifest artifacts 才會被驗到。
- 工程告警由誰承接還沒指名，已放在 C 層門檻。

還沒驗的：原生頁實點、Telegram 雙向 auth、staging／live、自然交付、claude.ai 和手機上的歷史。這個 REVISE 只是 Claude 一方的結論，不代表三方共識。
