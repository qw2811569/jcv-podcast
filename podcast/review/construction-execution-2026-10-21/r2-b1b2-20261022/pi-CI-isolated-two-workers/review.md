# 窄審結果：ACCEPT_NARROW_CI_TWO_WORKERS

無阻擋本次兩檔差分的 source finding；不要求擴架構、增設 flags 或縮減測試選集。本結論不是新版 CI 全綠或部署驗收。

## 審查對象與方法

完整讀取 before/after source、test、`packet/exact.patch`、作者報告、診斷及本包驗證收據／log。僅做靜態審查及既有證據核對，未執行命令、測試或操作 VM／CI。

核對 after SHA256（task_read 回傳與收據一致）：

- `podcast/tools/test-isolated-runtime.mjs`：`1257b53a4a3f6acf531cf90f067e87733454286647514ae22845bd5c2e573452`
- `podcast/tools/test-isolated-runtime.test.mjs`：`439230854519bc755279a39affd084cab91d783466ae668f4e656f72fba01dea`
- `packet/exact.patch`：`e6dd7c438f1ac109cd0a95dc1c6b1dc8f36c0cdc08408efd7546641d9454a428`

差分為 source +3/-1、test +2/-1；唯一執行語意改動是 child argv 的 literal `--test-concurrency=2`。

## 核對結果

1. **Producer → Node consumer 正確。** `runIsolatedRuntime` 的同一個 group loop 直接呼叫 `runner(process.execPath, ['--test', '--test-concurrency=2', ...group.selection], options)`。flag 位於檔名之前、傳給兩個真正的 Node test child；不是只加在外層測試命令，也沒有依賴環境轉送。正式預設 runner 仍是 `spawnSync`，`shell:false` 不變。Root 的 Node v24.13.1 小型真 consumer 收據顯示 2 CPU affinity 下 default peak=1、explicit2 peak=2；此 probe 只證明 Node 接受並實施參數，不冒充完整 runtime。
2. **選集與環境不變。** core 62 加固定五項去重後共 66 檔；WITH 仍為 author、research-mainline、recording-deadline 三檔，WITHOUT 仍為其餘 63 檔。兩組依原序過濾、互斥且聯集完整。沒有新增 selector／skip／discovery／export／env／CLI／driver。環境白名單、PATH guards、dependency-local browser cache、WITH 兩個 workspace key 與 WITHOUT 完全不含這兩 key 均未改。
3. **Deadline／錯誤／cleanup 不變。** DEFAULT `600_000`、MAX `1_800_000` 與既有單一 monotonic deadline 計算原樣保留；setup、兩組 child 及組間 PGID cleanup 不會各重領全額。timeout 124、非零／signal／throw 不吞綠、第二組在剩餘預算內續跑、detached PGID SIGKILL、ESRCH 例外與 `finally` 移除 temp 都沒有改。`stdio:'inherit'` 與 main 對未知例外僅印固定錯誤碼也保留；本結論不是新增對任意 child 原輸出的秘密遮罩保證。
4. **Literal wire 測試能抓退化。** `test-isolated-runtime.test.mjs:242` 獨立逐次 deepEqual 完整 argv，含 literal flag 及該組所有 selector；最後仍要求 `calls===2`、兩次 kill、環境與 temp 清理。未與 producer 共用常數。Root Node24 完整既有單檔 suite 為 229 pass／0 fail／0 skip，4582.751586 ms，前後 source/test SHA 穩定。兩份實際 mutant log 分別呈現缺 flag、flag=1 的 argv 差異與 assertion failure；各是「選定 1 案、0 pass／1 fail」，不是 fullsuite。還原 SHA 與本次 source 相同。

## Failure set 與耗時證據界線

- `actual-CI600-before.json` 記錄舊版 fast job 失敗、wholeCIAccepted=false；600 s／124 的細節由包內診斷提供，該 JSON 本身不包含 timeout raw log。
- 診斷的 Cloud 原版 663.8 s 是為量測把 timeout 放至 1800 s 的結果，不能寫成原預設 600 s 正常跑完。
- 新版 `entry-argv.sh` 真走無 CLI 參數的原 main；`entry-meta.txt` 記錄 Node22、uid/gid 0、2 CPU affinity，elapsed 408.221293571 s、exit=1。兩組 metrics 分別為 192 案／191 pass／1 fail 與 2083 案／2050 pass／33 fail，0 skip；沒有將環境失敗變成全綠。
- `entry-failures-before.txt` 與 `entry-failures-after.txt` 的完整 34 筆名稱及編號相同，連檔案 SHA256 都相同：`97aaa9b0fd141931c8da67f0f9ba8bcdcb2d4222b34020342faef7292fe1d733`。支持「該次 Cloud 比較沒有新增失敗名稱」，不等於證明所有潛在 race 不存在。root UID／缺 Chromium 等成因來自作者診斷，本包未提供每案完整失敗 stack 供我獨立重判。
- `source-before.sha`／`source-after.sha` 是新版入口跑前／跑後收據，兩檔與 package SHA 相同；不要誤當成改版前後 source SHA 相同。

## 未解風險與主責後驗

尚缺同樹新版真 CI（Node24、2 CPU quota、4G）四個 jobs 的結果、隔離步驟實際耗時／memory，以及共用暫存 HOME／WITH workspace 的併行干擾證據。408.2 s 的 affinity-only Cloud 量測不能當成 quota CI 的性能或記憶體保證。這是 Root 已分配的後驗，不是目前最小差分的 source finding。

Native6／20 tests／SOURCE28／36 closure／507／M1 body 等廣域 bytes 未提供完整前後原件供本 worker 重算；本次僅確認兩檔 exact patch 未觸及它們，不冒稱另做全樹驗證。workflow 一字修正不在本包重審。

建議主責在既有受控開發／CI 流程、同一確定 source tree 跑：

```sh
node --version
sha256sum podcast/tools/test-isolated-runtime.mjs podcast/tools/test-isolated-runtime.test.mjs
node --test podcast/tools/test-isolated-runtime.test.mjs
/usr/bin/time -v node podcast/tools/test-isolated-runtime.mjs
```

使用 Node v24.13.1；最後一行不傳 timeout override，保留預設 600 s 與真正 exit code／完整 log。在既有 CI 入口完成 `fast`、`bug45`、`friday-cards`、`friday-operator` 四 jobs，收集同 HEAD/tree、runner 資源限制、耗時與 memory／cleanup 收據；本包缺該 workflow 的精確觸發命令，不另猜 dispatch 參數。未執行第二輪 CI，不宣稱全綠、staging 或正式驗收完成。
