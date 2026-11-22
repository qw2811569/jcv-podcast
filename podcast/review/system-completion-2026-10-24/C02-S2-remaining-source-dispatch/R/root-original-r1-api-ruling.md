# R 原唯一 R1：同步 legacy 與 source-bound async 接口裁示

這是尚未啟動的原 R1 同 scope 接口裁示，非新的實作輪。原四產品／四測試、原初 Pi 全文與全部 Done／negative／normal／兩 OS／typed／92／43／90 門保留。Root 不寫產品，實作仍由真 Codex Cloud；執行沿 root-unspent-original-r1-execution-ruling.md 的三 dev＋freeze 後原完整 focused final 一次，final RED 即停，之後一次原 Pi。

## fixed ownership／接口

- `freeze-published-calls.mjs`、`selection-validation.mjs`、`prepare-friday-release.mjs`、`run-podcast-card-job.mjs` 及其四個既有測試仍為唯一 owner 集合。其他檔、K2/K3／fixture／legacy source readonly。不得新增產品模組、平台、任意 command/path，或超出既定 closed4 的外部 flags。
- 原沒有 source context 的同步 public API、返回值、錯誤與 CLI 行為逐項保留，不能為新 profile 把 legacy 一律變成 Promise、強制 flags 或加新來源鎖。
- `prepare-friday-release.mjs` 的 source-bound 路徑允許在**同一 owned module**提供獨立 guarded async branch／具名 async export，CLI 對此路徑真 await；原無 context 的同步 export 保持原語義。可以共用純計畫／原驗證 helper，但不可把整個原同步 runner 包進一個 leaf，也不可把新 async function 名稱當作已解決作用域的證據。

## child 與 leaf 的具體界線

原初 Pi 指出的 `sourceEffect(() => freezeRunner(...))` 會把 `spawnSync` 和 child 等待一起持 leaf；child 自己取同來源鎖時會 BUSY。source-bound runner 必須將**真同步啟動＋同步 PID bookkeeping**放同一次 fresh leaf，Promise／child completion 等待在 leaf 外；child 保 closed4、自己 fresh/checker。不能先啟動再檢查，也不能拿 stub spawn、預計 PID 或微任務之後才記帳冒真啟動。

K3 `startGuard` 本身的 leaf 已涵蓋 start，同步 `onSpawn` 不得再次取同 leaf。其 PID／reservation 記帳在該次 start leaf 內完成；後續等待、失敗分類、finally cleanup 均保原 critical error/cause，不把已開始 child 記成 spawn0，不抹合法 budget／effects 或另買 counter。

`defaultFreezeRunner`／既有 injected runner 的 legacy 同步契約可保留；source-bound default 必須走上面同 module 的真 async start/wait seam，不另造 callee 工作票。`defaultIssuanceFreezer` 的原同步本地寫入與後續 comparison child 要按真群分開；若 callee 已對本地 atomic 自取 leaf，caller 不再外包一層而形成 nested leaf。verify/comparison child、retire unlink、背景 append、acceptance／receipt／human readback／promotion 每個原 F 群仍依实际 effect 分別 fresh，不能以一個 entry check 覆蓋全次執行。

## 來源與回執不降級

四 API／CLI 的 required 判斷涵蓋自己的 immutable B/G、partial／sidecar／resume／early returns；closed descriptor 不受 key order 影響，duplicate/type/physical root、B selection_date、purpose 與實際 demand union 都實核。source-critical／K3 cleanup 先辨識並原物件上拋，不在 ordinary catch／finally 另寫 business failed state、receipt 或改錯誤。原 checked bytes pair、source refs、closed7、normal／partial／readback，以及完整 before/executed/after/raw/barrier/PID/effects 都是接受門；初票未交 raw 只記缺件，不推定沒跑，也不拿綠 footer 抵全部原義務。

這份只解除接口選擇歧義；新產品 bytes／raw 及 Pi 未驗前 R source 仍未接受。其他已用 R1 不因本裁示重置，原 92／43／90/fullK2/C14CI/native/formal 均 held。
