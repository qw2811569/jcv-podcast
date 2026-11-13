# 收稿離線檢查 acceptance-kit 1.0.0

寫稿端可直接檢查下載到本機的同一輪 outbox，取得 JSON 與一行總結；不用 VM、套件安裝、網路、Drive、Notion 或密鑰。需 Node >=22、Python >=3.12（介面相容 app 的 Node 22／Python 3.13；本次實跑版本另見回單）。這是候選稿的機械檢查，不確認本人交易、持倉、錄音或發布。

## 來源與版本

來源 commit 是隨包 `bundle-manifest.json` 的 `source_commit`，每個檔案都有 repo path／bytes／sha256。`lib/cowork-style.mjs`、`lib/public-style-rules.mjs`、fixed-units 1.0.1 與 episode-types.json 都是已提交的原 bytes；`lib/title-output.mjs` 是從同版 check-cowork-staged.mjs 原樣擷取的完整函式，manifest 記來源雜湊與 byte range。沒有另寫一套判準。完整檢查名稱、原本擋稿／警告與輸入列在 `checks.json`。

開發端在 repo 跑 `python3 podcast/tools/package-acceptance-kit.py --out <尚不存在的目錄>`。打包只讀已提交 Git bytes 並拒絕未提交差異，不上傳。ZIP 內固定路徑 `tools/acceptance-kit/v1.0.0/`；交付可把 ZIP 原 bytes 隨 ANS 提供，寫稿端在容器解開就會得到該路徑。改版另出 v1.0.1 等新目錄／檔名，不能覆蓋已交版本。保留 ZIP、manifest 與 SHA256SUMS 就能重跑舊版。

## 輸入與執行

outbox 需含同一輪的 `broadcast-script.md`、`title-and-description.md`、`candidate-review.md`。集數、輪次與星期別必須明傳；不猜日期、不讀 registry、不把別輪補成完整稿。每檔上限 4 MiB，拒絕 symlink、無效 UTF-8，檢查前後重讀比對 bytes。只讀這三個固定檔與指定 manifest，不執行稿件內任何命令。

```sh
cd tools/acceptance-kit/v1.0.0
sha256sum -c SHA256SUMS
node acceptance-kit-v1.0.0.mjs --outbox /path/to/outbox/r5 --episode ep71 --revision 5 --slot wed > /path/to/result.json
```

週五用 `--slot fri`。stdout 是唯一一份 JSON，stderr 是一行總結。也可用 `--output /path/to/result.json`，只建立新檔並拒絕寫進 outbox。exit 0＝本次已跑項目沒有警告，但仍有未跑項目；1＝有機械警告；2＝輸入／執行／雜湊錯誤。這些退出碼不授予錄音／發布資格。JSON 的 `checks` 原樣附回 candidate-review，保留 `formal_checks=NOT_RUN` 與「正式檢查未跑」。

可加 `--manifest /path/to/download-manifest.json`，格式為 `{"files":[{"name":"broadcast-script.md","bytes":123,"sha256":"64個小寫hex"}, ...]}`，必須恰有三稿各一列。只能比較已提供的本機宣告，不會自己連 Drive，不能冒稱 native 收件。未提供則 declared-receipt-bytes 標 NOT_RUN。本機檔案 fingerprint 始終輸出。candidate-review 的 SHA 是執行當下的原件；附結果後它會改版，請另存結果 JSON 並記錄先後，不虛構自我包含的 SHA。

## 已跑範圍與未跑範圍

已跑：三稿大小／SHA／UTF-8／非空與來源標記、既有候選稿 writing-style、標題敘述格式、固定單元 1.0.1，另有選用的本機宣告比對。現行 candidate diagnostics 將 writing-style／title／structure 問題列 WARN；收件不擋稿。staged／recording 入口另有正式 BLOCK，不能混為同一結果。

未跑項逐一寫入輸出（名稱、原因、輸入、原效果）：Drive 原生 metadata／同輪與舊輪保護、Notion readback、writing-structure、canonical staged/handoff、自審／voice revision、錄前契約與必備研究檔、重複論證、產業地圖、三段／週三週五正式固定單元、行情日期與盤勢來源、編輯時序與雙簽、focus／估值、完整 deliverable lint、週五事件／producer、完整 recording-ready。正式環境是否部署同一 commit 未查，沒有同輪正式執行收據，所以只證明可移植檢查對同版程式的局部一致，沒有宣稱整套正式結果一致。

數字逐筆對來源、完整簡中用語／去 AI 腔語意掃描仍由寫稿端做。候選診斷既有 style 規則只涵蓋已知禁句與排版；kit 不新增未經核准的詞表，也不把「有來源字樣」說成數據雙證。缺任何必要檢查都要如實列出。

## 已知答案樣本

```sh
node acceptance-kit-v1.0.0.mjs --outbox samples/ep70-r4 --episode ep70 --revision 4 --slot fri > /path/to/sample-result.json
```

預期 exit 1，fixed-units 的 missing 恰為 `大小事後來呢`、`每週台股大小事`；title-and-description 為 PASS；formal_checks 為 NOT_RUN。`samples/expected.json` 是比答案的欄位。口播稿是既有 tools/fixtures/fixed-units 的真 EP70 r4 原 bytes，SHA 為 `29ea560a961188ccc4e382ddd1947163ac8a9f57c9c454a3843ecdb96ed8a462`；原 Drive ID／bytes 在 provenance.json。標題與自審是明示合成的配套檔，不冒稱 EP70 完整原交件；未重新查行情或認證原稿數字。

## 交付與根目錄整理提案

寫稿端下載本包後自行放入 `tools/acceptance-kit/`；本包不會移動 Drive 檔。已回覆的 REQ／TOOL／ACK／ANS 可由 Claude app 主導版面，規劃搬至 `archive/YYYY-MM/`，保留原檔 ID、回單連結與索引。建議根目錄只留 README、能力表、分工頁與進行中索引。本輪不搬、不刪任何 Drive 檔。
