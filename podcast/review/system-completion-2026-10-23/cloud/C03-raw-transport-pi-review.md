# C03 governed raw transport：獨立反證

## 結論：REJECT

原 task：`task_e_6adb0570f87483238fee1602b73ec78f`。threadId：本 harness 未提供，不能以 task ID 冒充。
base／目前 HEAD：`2cf743515e3c09f7bbe012ea97e09977aa6063ae`。
原 `C03-raw-transport/report.md`／`result.json` 的 ACCEPT 是實作者 self-report，不是本次 acceptance；原件完整保留。

## 最小 RED 與精確位置

### R1：缺少新 governed source 的 typed transport binding，能降格成 legacy

`podcast/tools/lib/research-news-sources.mjs:126–131,189–195` 只在 descriptor 自述有 `transport_ref` 時才驗 body；`:169,200–205` 產生／比對的 source metadata 一律是 `provenance: content-addressed_pin`，未標出新 governed 型別，故不能強制保留 transport chain。

重現：先用真 P1 query、原 native Response/json、真 collector 產生成功 manifest。保留原件，另存只刪除 `transport_ref` 的 descriptor，機械性更新 descriptor 的 content-address SHA/bytes/path 與 source/row 引用；不改 identity、日期、rows、governed request receipt。既有 `validateSupplementalSources` 接受且只回一份 descriptor receipt；pin-only reader `complete=true`，沒有 raw body 證據仍能承接原 governed source。

證據：`C03-raw-transport-pi-review/G2.stdout` 的 `RED_transport_ref_downgrade_without_typed_source_binding`。這是工單明列的刪 ref 降格反例，**不宣稱突破原 immutable pin／consumed brief 的 SHA**；若保持原 descriptor SHA，改 bytes 當然會拒。問題是產物根本沒有獨立於 optional descriptor 欄位的新來源型別約束，尚未 freeze 前即無法區分 legacy 與新 governed。

### R2：collector 快取未接入新增 transport 原件完整性

`podcast/tools/collect-research-news.mjs:455–466` 的 cache intact 只查 RSS `source_receipts`。成功收集後，在 `/tmp` 的 transport body 尾加一 byte，不改任何 manifest/pin，再以相同參數呼叫 collector：`cacheHit=true, complete=true`，零額外 RSS／FinMind fetch；同一個回傳 manifest 交既有 validator 則 `SUPPLEMENTAL_RAW_DRIFT`。

證據：G2 `RED_collector_cache_ignores_transport_body_drift`。下游 checker 仍拒，沒有宣稱它被繞過；RED 是新增 raw chain 沒串進 producer 的既有 cache 完整性判斷，collector 自己仍回完整成功。

### R3：clone 無 reader 的支線未受 8 秒 timeout 約束

`podcast/tools/lib/research-news-sources.mjs:46–49` 在 timer 建立前直接 `await clone.arrayBuffer()`；`:151` 等待其結果。故障 fixture 使用真正 original Response/native json，僅令 clone 的無 reader 支線 `arrayBuffer()` 永不 settle。真 query 已讀成功，但 8500ms 後 collector promise 仍 pending，而非 `RAW_CAPTURE_*` gap；只有一次 base fetch，無 unhandled rejection。

證據：G1 `RED_unbounded_arrayBuffer_fallback`。明確是 clone 邊界故障注入，不是 stock native Response.clone 的一般行為，更不是 mock query 成 PASS。原生 stream reader 支線的 8 秒 timeout 正常，此反例針對程式主動支援的 fallback。

## 已驗到的窄正證據

- 真 P1 snapshot governor／registry／error／abort 原 bytes 在新 `/tmp` 原路徑重建，Node 24.13.1 child `registerHooks` 只替換 silentDrop I/O sink 與 unused throwing datetime export。沒有 import 外部 P1 checkout，沒有 fake query。
- BOM、whitespace、Unicode 原 119-byte body SHA `dc71a14c42711b39e042c283a2a0f8aed5b211aad594fbe148388d32556f8f6d` 完全保存，不是 rows stringify。真 query 回原 rows；成功 empty/null/omitted data 保持合法空結果。
- HTTP402、429、payload402、invalid JSON、schema error：baseline 真 query 與 capture 路徑的 sanitized silentDrop error `code/status/message` 全等，P3 gap 保留原錯誤優先。402／429／payload402 後 cached block 各為 query attempt 1、base fetch 0。已 abort 直接真 query 保留同一 error object、token 1600、fetch 0。
- 2MiB 超限、clone throw、clone stream fail、stream timeout，在 original query 成功後均 `complete=false` 的 P3 raw gap，沒有額外 fetch、tee cancellation hang 或 unhandled。
- 真 collector 保存 body→descriptor→manifest，真 offline pin reader 零 governor import／query／fetch，event candidates 相同，既有 checker 回兩份 receipt；body 增一 byte 時 reader/checker 正確拒絕。
- immutable writer：same bytes 保持同 inode（NOOP）；既有同地址 drift 不覆寫；descriptor path 故障保留 body orphan、manifest `complete=false`、不追加 query/fetch。允許寫 partial manifest，不把 manifest 存在當成功。
- 週三、週五、任一 registry 今日 airdate、missing/bad JSON/no episodes，均在 governor import/query/capture 前拒；default budget0 無 query/fetch。實際今天週五，所有 governed 成功案例日期均為明標 local fixture 的週一，不是當日 live 授權。

## 執行與隔離

入口：`python3 podcast/review/system-completion-2026-10-23/cloud/C03-raw-transport-pi-review/run.py`。兩個 child 的完整 argv/stdout/stderr/exit 均在同名 review 目錄。

| 組 | 實際結果 | 計數說明 |
|---|---|---|
| G1 | exit 0；15 cases，包含一個已重現 RED；stderr 空 | transport query attempts 17（14 次 fetch＋3 cached block）；baseline 真 query 5 次 fetch；另 direct aborted query 1 次、fetch 0。共 23 query、19 injected base fetch；14 silentDrop spy calls |
| G2 | exit 1；15 cases，兩個已重現 RED，1 個 harness permission gap；stderr 空 | 真 governed query 4、base fetch 4、RSS fixture fetch 4；offline 與 blocked probes 均 0；silentDrop 0 |

G1 JSON summary 的 `baseCalls=13` 只計 runCase 注入，另有明列 local fallback fetch 1 與 baseline fetch 5；不是全域 wire counter。G2 summary `baseCalls=4,rssCalls=4`。兩組 `unhandled=[], networkTripwire=0`。**process exit 0 代表 probe 執行成功，不代表 source ACCEPT。**

child 使用乾淨 env（沒有繼承 token/account config），Node permission 限寫全新 `/tmp`；Linux x86_64 seccomp 禁 socket/connect/socketpair，兩組各一次 loopback socket 自檢皆 EPERM，未發出 network。`unshare` 因 uid_map 權限不可用，沒有使用；未更動 `/dev/null` 權限。初次 runner 因 `/usr/bin/node` 不存在在 Node 執行前 exit1，僅修 reviewer 自己的路徑解析，詳 `harness-preflight.txt`；不是 source RED。

G2 symlink fixture 的 `fs.symlinkSync` 被 Node 限權擋住：`ERR_ACCESS_DENIED: fs.symlink API requires full fs.read and fs.write permissions.` 發生在被測 collector 前，**此 case 未驗證，不算 source failure**。遵守最多兩組 probe，不為補綠重跑／放寬權限。

## 完整性與來源 pins

shared-context check：`PASS` revision84，state SHA `a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0`。physical cwd 為指定 worktree，host `jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。

56027-byte full diff 已讀，SHA `d7c16a3dd94a5a17f1ebff2f9ebdb4aa0dae24ac1b91e15d93895df8bd92aa02`；snapshot manifest SHA `b4f85f14a6f30ff66792cbb14d72d0e5d42b7752f9b5b328e11656825062b0e1`；六份 snapshot 各按 manifest 核 bytes/SHA 後才複製。

| 檔案（均 podcast/tools 下） | before = after SHA256 |
|---|---|
| lib/research-news-sources.mjs | b67c7e3493491c5b94ab7e25e145629ec2122d262bdfe87b75905e3e8f5c9d00 |
| collect-research-news.mjs | 10412abcdab2f048ccc5db8d307635fa5e8db1b43cf616863887262960cfb2d8 |
| lib/research-news-sources.test.mjs | 6c7a3159395e59fbf68077c5613e4a5414df5af53b945c91a864a7854d674521 |
| collect-research-news.test.mjs | 9d61d03c42eb187aba206d99686138d9b87f30e2cda56ca2eddbd2532409db49 |

`before.json`／`after.json` 核 80 個 source／snapshot／原 C03 raw-diff／report/result／既有 C03 證據，完全相同，兩者 SHA 均 `48b0363e2e0d167b36a148c336f8bedc546402c49efb1e322d6f120a5836ae19`。未將 root／其他 agent 新增 C05／CI 報告算成 raw drift。未實作、未自修 production、未 Git 寫入、未派模型。

## 未跑／不升格

未重跑兩個 owned suites（self-report 的 43 tests 不是本審獨立證據）；未跑舊 N1/R1/CLI 全封版 probe／全 repo／CI。未另跑 transport identity/date/SHA 每一變體、body.data 不等值、原網路錯誤、unsafe root/ancestor 與 symlink 實測、consumed pin 反例、原 RSS/O2 全矩陣；舊 acceptance/RED 均保留，沒有重新宣稱全部通過。沒有缺 dependency 安裝或更改任何 checker。

Live FinMind 0、真 upstream/network 0、模型 0、VM/GCP/credentials 0。這是 fake response body 的本地 producer-consumer 反證，不是 HTTP/TLS wire、新聞來源全面擴充、web 接線、formal 或 EP66 recording-ready。Controller 若使用一次精準修正，應依以上原件同點處理；reviewer 未修任何被測 source。
