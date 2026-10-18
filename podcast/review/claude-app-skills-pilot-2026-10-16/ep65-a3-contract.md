# EP65 A3 唯讀驗證契約

2026-10-18(Sun)，A3。沿用 A2 `ep65-frozen-export/v1` 與 `ep65-bounded-chunks/v1`，不改 exporter、operator 或 B proof 封包契約。既有 operator 是唯一正式讀取入口，native exporter 只 stdout；僅既有 `check-cowork-brief --check` 和 shared-context check 可執行，不備料、不呼叫模型、不行情抓取。

新增本地 `ep65-a3-verify.py RUN --output RESULT.json`：離線重驗當次 native、transport、source-manifest、manifest、兩端 profile revision/state SHA/identity/repo pins；正式全包委由既有 B helper 驗所有 chunk/final，A3 不自造另一份 FROZEN proof。WAITING_SOURCE 只代表經 native 證明缺件，不能拿空包進候選稿流程。輸出 JSON 必須分開 `native_read_verified`、`frozen_package_verified`、`status`、`missing`、`blockers` 及限制，不以 exit0 冒稱資料就緒。驗證失敗 exit2；成功核對 WAITING_SOURCE exit0，但 frozen_package_verified=false。

所有 A3 輸出在本 pilot `ep65-a3-*`；原 operator 自建 `ep65-data/run-*` 是既有授權收據路徑。不覆寫舊 run，不將 EP63/EP64 改名 EP65。全 chunk/native 時長只能等真 EP65 source ready，合成容量不得替代。10/20 備料操作次序由實際 producer/caller trace 另交 D3，所有有寫入的命令僅列清單供主責處理，A3 不執行。

A3 native 實跑根因（2026-10-18(Sun) 09:40）：正式端目前 check PASS r69，而開發 r70；原 export 正確 SHARED_CONTEXT_DRIFT/exit1。不能換成 r69 強行過。新增 `--diagnostic-prefix PREFIX` 可驗同既有 operator 取得之 `PREFIX.json`、`PREFIX-transport.json`、`PREFIX-sealed.py`；sealed 必須 exact 等於當版 exporter 去 main 的安全讀取函式＋本線 `ep65-a3-native-read.py`。此純唯讀診斷核身份、profile內部一致與六個CORE存在性，既不產資料，也不替代 frozen proof。診斷證實缺件可輸出 `status:WAITING_SOURCE`，但 export_status 必須是 `BLOCKED_CONTEXT_DRIFT`、profile_aligned=false、frozen_package_verified=false，CLI exit2；正常同版 WAITING_SOURCE 才exit0。不宣稱當前r70正式export完成。

驗證工具重算收據鏈完整性，並非遠端簽章或防同UID偽造；不能把歷史證據當目前live。每次正式操作仍先跑現行shared-context check。新介面尚待下述RED→GREEN實作與測試。
