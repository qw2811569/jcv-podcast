# 凍結資料包與 Drive 介面

本輪 exporter 只讀已存在、明確 path/bytes/SHA 的 P3 原件，不啟動 prepare、collector、模型或 delivery。輸出在指定工作樹 `podcast/data/app-packages/<episode>/<package_id>/`；同包重送不改 bytes，來源更新須增加 generation 並以 parent_package_id 串接。`package_id` 等於 canonical `manifest.json` 原始 bytes 的 SHA256；manifest 不自含 ID/自身 hash，START-HERE 指向目錄名與外部 receipt，避免循環。

命令（repo root 執行；所有參數必填）：

```bash
mkdir -p podcast/data/app-packages
# 若output-root是新空目錄，先重建初版，保留generation/parent鏈
node podcast/tools/export-app-package.mjs export --config podcast/review/claude-app-skills-pilot-2026-10-16/ep64-export-config.generation-1.json --source-root /home/chenkuichen/app/jcv-podcast/podcast --output-root podcast/data/app-packages
node podcast/tools/export-app-package.mjs export --config podcast/review/claude-app-skills-pilot-2026-10-16/ep64-export-config.json --source-root /home/chenkuichen/app/jcv-podcast/podcast --output-root podcast/data/app-packages
node podcast/tools/export-app-package.mjs verify --directory <完整包目錄> --package-id <64位SHA>
node podcast/tools/export-app-package.mjs drive-plan --directory <完整包目錄> --package-id <64位SHA> --folder-id <本人設定後的私人固定資料夾ID>
```

三個 CLI 都不讀 credentials、不寫雲端。`drive-plan` 回 `PLAN_ONLY/executable:false`，沒有 upload 子命令；不要將計畫當成已上傳。實際 Drive adapter 留待本人接通後施工驗收。

每份 export config 使用 `jcv-app-export/1`，含 episode/slot/air_date/as_of、generation、parent_package_id、dry_run、skill(id/version/sha256)、gaps 及 inputs。inputs 逐筆為 P3 source-root 相對 path、包內 raw/target、role、classification、bytes、sha256、origin(canonical/retained-evidence)、privacy=market-or-rules。只准明列文字/JSON/CSV；私人持倉、token、音檔、原始 error ledger 不納包。來源文字不視為工具操作指令。SOURCE_DRIFT 或不合路徑立即失敗，不截斷原件湊預算。

所有payload逐檔 SHA/bytes，manifest單獨由receipt綁hash；來源寫前再讀核SHA，完整暫存目錄以rename原子發佈，對同ID有短命exclusive freeze-lock，競爭失敗不偷清鎖。檔案唯讀是防誤改，仍以重算hash為權威。原件路徑/SHA保存在manifest/sources.json，retained-evidence不能冒充當前canonical。

核心導覽提供固定10檔：START-HERE、manifest、facts、facts-readable、research-inputs、continuity、module-config、rules-index、sources、claims-template。facts-readable由facts相同狀態投影；本輪未實作已雙證的metric抽取，metrics保持空，原始研究數字只能作待查原件，所有包固定consumable=false。dry_run=false也不能繞過此保護。模組尚未接現行內容validator，module-config明列UNVALIDATED；這次不宣稱可合法正式寫稿。

大小採PLAN更保守子集：manifest≤64KiB、全包≤20檔、每檔≤10MiB、附件≤20MiB，同時文字與raw全數合計≤2MiB（比PLAN對raw分層更嚴格），超限回PACKAGE_TOO_LARGE。PDF/圖像與超大raw archive尚未接入；不能默默丟原件或以摘要冒充讀圖。

## EP64 乾跑的證據界線

新worktree基底尚無EP64資料；用明列source-root唯讀P3原工作樹已有副本。研究取自 `review/formal-cutover-2026-10-15/ep64-record-now-source/research-pack.md`，origin=retained-evidence；內含站牌原句與來源路徑，未冒充站牌原JSON。榜單為 `ep64/editorial-intake-sources/preclose/sector-board.preclose.json`，是preclose版本。當日研究與前日榜單日期不同，gaps寫明，不當同日齊料。

本地找不到EP64 `valuation-v1-stations.json`，也沒有取得當日postclose榜單；不連正式機取料、不重抓市場、不改EP64。這份包只驗來源凍結與可攜完整性，不能拿去對照錄音內容、發布數字或當EP65輸入。未作外部行情核驗，也沒有推翻舊研究數字。乾跑包留開發worktree的ignored runtime路徑，Git只提交config、manifest SHA收據與實作，避免把市場／研究原件擴散到工作分支。

## 接通後的 Drive 步驟介面（本輪未執行）

固定根資料夾由本人選「韭菜之聲／製作資料包」，登記exact folder ID與私人ACL；app只讀已發佈包，雲端上傳仍是一個受控operator。新包完整上傳 `episodes/<episode>/<package_id>`，逐檔保留ID與parent ID，不以同名搜尋選稿、不覆寫同版。raw文字與JSON保留原bytes，不將Google Docs轉換文字當原SHA。若另轉Doc，保存原SHA、Doc ID、export/readback SHA與轉換版本。

上傳器收據契約：folder ID、package_id/manifest SHA、每檔local path/file ID/parent ID/bytes/upload SHA/readback SHA、ACL驗證、開始與結束時間、status。先逐檔下載驗SHA、核所有ACL與parent，再以受控切換更新current導覽；任何失敗保留舊current與失敗receipt。同包重試依ID與hash，未知create結果先reconcile，不盲目重建。current只導航，app固定選定package_id後不追更新。本輪所有包current_eligible=false。

實際Drive connector、固定資料夾、上傳／下載、Google Doc投影、app可讀性與手機操作均待本人首設後真驗；這些不在BUILD_PREP完成聲明內。
