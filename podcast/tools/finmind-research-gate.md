# FinMind 研究共用閘 v1

範圍是開發機同一 user／host／pool 的批准研究入口。R13 B_trial 是有界風險試驗，不是 provider 剩餘容量的安全保證。錄音必要的 weekly-scorecard／preflight 不經本閘；封存 v1-superseded 未改，仍屬已知缺口。

## 狀態與操作

實際 FinMind 只使用 `~/.local/state/jcv-finmind-research/`。入口不應各建自己的帳本。`init` 僅能在從未存在的目錄執行一次；建立固定 inode lock／ledger、fsync 檔案及目錄。之後缺檔、換 inode、半行、hash chain 壞掉或 config 漂移即拒絕，不重建、不截斷。

`config.json` 保存 cap、owner UID、host、pool、R13 approval、批准 entry 的 sourcePath／SHA 與初始 `PROPOSED_NOT_ACTIVE`。activation／expiry／pause／resume 以同一本 append-only ledger 的事件為權威；`status` 提供 effective config，避免在兩個檔案之間更新狀態產生裂縫。config 綁定 genesis digest，啟用後直接編 config 會封鎖；本版未提供修改批准檔案清單、換 pool 或延長試驗的指令，不能刪帳另開來繞過。

`init` stdin 範例結構：

```json
{
  "pool": "owner-approved-pool-name",
  "cap": 2000,
  "httpTimeoutMs": 30000,
  "lockTimeoutMs": 10000,
  "entries": [{
    "entry": "P4:relative/path/collector.py",
    "sourcePath": "/absolute/reviewed/path/collector.py",
    "sourceSha256": "64 lowercase hex characters from the reviewed file"
  }]
}
```

本輪未 init 或 activate 真帳本。以下是介面說明，不代表現在已獲 activation 授權：

```bash
node /absolute/path/podcast/tools/finmind-research-gate.mjs init < approved-config.json
node /absolute/path/podcast/tools/finmind-research-gate.mjs status </dev/null
node /absolute/path/podcast/tools/finmind-research-gate.mjs activate --expiry 2026-10-30T12:00:00+08:00 --operator OWNER --reason R13_APPROVED </dev/null
node /absolute/path/podcast/tools/finmind-research-gate.mjs pause --operator OWNER --reason REVIEW_REQUIRED </dev/null
node /absolute/path/podcast/tools/finmind-research-gate.mjs resume --operator OWNER --reason REVIEW_COMPLETED </dev/null
node /absolute/path/podcast/tools/finmind-research-gate.mjs export </dev/null
```

activation 記錄 `consensus.md:R13:B_trial`，expiry 必須在操作當下之後、至多七個日曆日；Asia/Taipei 無 DST，實作上限是七個 24 小時。只能 activation 一次。resume 不延長 expiry、不清 debit、不復活原 attempt。operator／自由文字原因保存 digest 與固定 reasonClass，避免手貼憑證進帳；UID／host／approval 與事件時間仍可直接讀取。稽核者需保留自己的非秘密操作理由原件供 digest 對照。

同 boot 以第一筆事件的固定 wall／monotonic anchor 檢查累積偏差；容差五秒，普通 checkpoint 不重設 anchor。rolling debit 必須在 wall 與同 boot monotonic 都滿 60 分鐘才自然退出。reboot 要人工 review／resume；unknown 即使已滿 60 分鐘仍 pause。損毀或不可信時鐘不由 resume 自動修補，需另案受審修復，不能刪檔重置。

## 穩定 JSON CLI

`node /absolute/path/podcast/tools/finmind-research-gate.mjs COMMAND [--state-dir PATH]`：stdin 一個 JSON object 或空輸入，stdout 一行 JSON；不混入上游錯誤、URL、headers 或 stderr。flags 支援 `--expiry`、`--operator`、`--reason`、`--approval`，同名 flag 優先於 stdin。helper 不讀 envFile、不搜尋憑證；caller 沿原 loader 取得後只放在 request 的 headers／query／body。

`send` stdin：

```json
{
  "entry": "P4:relative/path/collector.py",
  "sourceSha256": "64 lowercase hex characters from the reviewed file",
  "runId": "stable-job-id",
  "attemptId": "attempt-1",
  "retry": 0,
  "url": "https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=2330",
  "method": "GET",
  "headers": {"Authorization": "Bearer <caller-owned-credential>"},
  "bodyBase64": null,
  "timeoutMs": 20000
}
```

`entry`／SHA 必須已批准，helper 在 debit 前及 HTTP 前自行核對批准的 sourcePath bytes。這是工程防誤用，不是同 user 的身分安全隔離，也不能證明呼叫者沒有自行修改程序。runId／attemptId 的組合是永久 spent key；換 token／午夜／重啟不清除。retry 為 0–100 的整數，每個 retry 必須使用新 attemptId、重新呼叫 CLI；helper 不做 retry，caller 不得在錯誤後透明重送原 attempt。URL 只接受 HTTPS 443、api.finmindtrade.com／api.web.finmindtrade.com 的 /api/v4/data 或 /v4/data；禁止 redirect。GET／POST 與 base64 body 受大小限制，HTTP 最長 45 秒、鎖最長 45 秒；request timeout 可縮短 config 上限。

成功：`{"version":1,"ok":true,"status":200,"headers":{},"bodyBase64":"..."}`。上游 HTTP 4xx／5xx 通常仍 exit 0 並回傳 status，由 caller 決定是否另開一次有界 attempt；HTTP／JSON body 的 402 或 429 會 durable pause 並 exit 42。未知 outcome／timeout 也 pause，整個 body 讀取都在持鎖及 deadline 內。上限 32 MiB response；超過視為 unknown，不偷重送。

拒絕：`{"version":1,"ok":false,"code":"RESEARCH_FINMIND_BLOCKED","reason":"..."}`，exit **42**，一律不自動 retry。輸入格式、init 或指令錯誤：`code=GATE_INPUT_OR_STATE_INVALID`，exit **43**，同樣不自動 retry。reason 是給操作者看的診斷，不是 caller 用來放行的 permit。`status` 回 state／activation／expiry／cap／approval／rollingDebits／unknown；`export` 回 records。記帳使用 run／attempt／descriptor digest，URL 僅記固定 endpoint ID；dataset 只輸出內建已知名稱，其餘標 UNRECOGNIZED 並留 descriptor digest。

每週日台北時間 00:00 起至 07:00 前，FinMind 維護中。研究工具先讀既有 cache／pin；需要連線時才查維護窗。錄音日拒收仍優先。每次請求或重試都過共用閘；連線就緒後，仍要在交付 HTTP 前重查時窗、到期與批准。維護拒絕帶 `reasonCode=FINMIND_MAINTENANCE`，不自動補跑。若 debit 已落盤，但程式確知還沒把 HTTP 交給連線，帳本附加 `not_sent`，保留原拒絕原因及已用過的嘗試識別碼，不計額度、不暫停。交付後結果不明，仍記 `unknown` 並暫停。

Python 以 `subprocess.run([node, gate, 'send'], input=json.dumps(payload), text=True, capture_output=True, timeout=95)` 呼叫；先驗 returncode 與 ok，再 base64 decode。P3 的 `research_urlopen()` 已提供這層相容 adapter。Node 可用 `gateCommand('send', payload)` 或 `researchFetchFor(import.meta.url)`；既有 researchFetch／research_urlopen／日期 assert API 仍存在，日期 assert 單獨不構成發送許可。FinMind 的舊 fetchImpl 注入點由 gate 內建 transport 取代；非 FinMind 仍沿原 fetchImpl。

## 測試 override

`--state-dir`／`JCV_FINMIND_RESEARCH_STATE` 只供測試；自訂 root 的 config **必須**有 `testReceiver: "http://127.0.0.1:PORT"`，helper 強制把 request 送到該 loopback receiver。自訂 root 不可能直接送實際 FinMind。正式 default root 禁止 testReceiver。測試仍須用 synthetic credential 與禁外網 namespace；不能把 loopback 模式當正式 pool 已收口。

P4／P1(P5) 接線時只呼叫同一個已審 CLI，不 init 第二本帳、不設定自己的實送 root；先把批准 entry/sourcePath/SHA 納入主責整合的初始化清單，再由另案 activation 授權決定是否啟用。未 activation／缺依賴一律保持研究 0，沿既有 cache／pin 工作。
