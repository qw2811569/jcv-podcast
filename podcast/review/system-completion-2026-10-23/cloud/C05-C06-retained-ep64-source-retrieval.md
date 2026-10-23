# C05/C06 EP64 retained source 單檔取回

最終結果為 **ENTRYPOINT_NOT_RETAINED**（2026-10-23T15:07:57.947867+08:00）。已確認舊 native metadata 的指定路徑、bytes、SHA 全部吻合；尚未取得 exact bytes。兩組窄查皆未得已驗證的既有 operator-terminal caller，本輪未連線正式端。這是 readback 入口紀錄遺漏，不能推論原件不存在。

- 唯一目標：`ep64/editorial-intake-sources/preclose/sector-board.preclose.json`；expected SHA256 `0ddf1a36f600b2cd6857cc8f3fe86912e4bc5089f868b0b36988194e94f877c6`；1,741,145 bytes。
- 唯一檔案讀回上限：2 MiB。不得執行原 extractor 的 dependency queue／42 檔 request；不得改 extractor 原件、全域限制、formal、packet。
- 本票不重做 Pi 的 packet／canonical 盤點；不判定 policy 損壞或正式發行可接受。

## 已有證據

`ep66-source-readback-native.json` → JSON pointer `/documents/ep64~1editorial-intake-sources~1preclose~1sector-board.preclose.json`：2026-10-23T12:45:16.575069+08:00，metadata 身分為 `jcv-dev / jcv-dev-joyce-20260605`。目標 `exists=true`、`bytes=1741145`、SHA exact；mtime `2026-10-15T23:18:53.293702+08:00`。原擷取明列 `per_file_1MiB_limit`，沒有 base64。因此能證當時原件存在及其指紋，不能從 metadata 還原 exact bytes。

R2 既有 native pack 未含此 path；本輪不重建或拼湊。兩份 transport 都記錄 `closedObserved=true`、`exitCode=0`、`dashboardLoginStatus=200`，token/PIN/cookie 未輸出。方法是 `existing authenticated production Bridge operator terminal`；receipt 留有歷史 base、sessionId 與 payload SHA，但未附可重用 caller／完整 request contract。

## 可重用部分與界線

既有 remote payload：`ep66-source-readback-probe.py`、`ep66-source-readback-probe-r2.py`。它們透過 GCP metadata 查 `instance/name`、`project/project-id`，assert 正式 `jcv-dev / jcv-dev-joyce-20260605`；固定 root `/home/chenkuichen/app/jcv-podcast/podcast`，拒絕 absolute／`..`／symlink，讀 regular file 後回傳 path、bytes、SHA、mtime、base64。此為已留存的抽取協定，不是 transport 的可呼叫端點。

來源權威是 shared context revision 84（check PASS；state SHA `a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0`）。本機 physical cwd `/home/chenkuichen/app/jcv-podcast`、host `jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`、project `serious-courage-498515-g0`；正式是 `jcv-dev / jcv-dev-joyce-20260605`。頁內 project 管理帳號 `joyce.lee@cctech-support.com`；這不是新的登入或權限證明，本票未呼叫 gcloud、未讀憑證。

## 目前缺口與停止條件

`ENTRYPOINT_NOT_RETAINED`：在限定的 extractor／transport／request／本輪工作單及原派送／回收入口核對中，未找到可執行的既有 authenticated operator-terminal caller。歷史 IP/base/sessionId 不足以猜 HTTP route 或重建協定。

第 1 組定位及 root／desktop_contract 第 2 組原入口窄查均已完成，沒有已驗 caller；本票以具名缺口封存，不開第三組、不新增權限、不掃描 P2 或其他候選。Root 已確認停止本票連線與擴查；後續若從原成功 toolcall 精準恢復既有 caller，可另續唯一 target 的讀回，仍需核 metadata 身分及 expected SHA，放同 prefix 子目錄、不覆 packet。若正式目前檔案 SHA 已變，只報 mismatch，不重建來源。

同團隊第 2 組回報（本代理未重讀外部 checkout）：`/home/chenkuichen/app/test/scripts/bridge-remote-dispatch.sh:100` 的 `/api/workers/dispatch` 是 bearer worker dispatch；`resolve-bridge-url.sh:3` 只正規化 base；`extract-bridge-auth-token.mjs` 是 podcast-cron htpasswd 用途，均不可替代 operator-terminal caller，也未被用來連線。`capture-coercion-receipt.mjs`、`vm-deploy-release.mjs`、`validate-local-llm-stack.sh` 只是未讀候選，不宣稱可用；shared page 已知 P2 root 亦未再讀。

最終 remote request 為 0，從正式下載 0 bytes，exact raw 未取回；未新增 raw 子目錄或重建原件。未修改 formal/source/packet、未執行 VM lifecycle／model／tests／ASR／FinMind／Notion／Git 寫入。

## 原件指紋

| 原件 | bytes | SHA256 |
| --- | ---: | --- |
| `podcast/review/system-completion-2026-10-23/ep66-source-readback-probe.py` | 5157 | `99f11b684e4e1c05b8ecf85840e7f9739fca6f36ae4945f27380d55812a12c5b` |
| `podcast/review/system-completion-2026-10-23/ep66-source-readback-probe-r2.py` | 5360 | `38824c3f0c7ff97fb39e2185fe448187da113f9545ba101be1e8040b73e2b88d` |
| `podcast/review/system-completion-2026-10-23/ep66-source-readback-native.json` | 7057873 | `a0f5860d499f4a549efece68559bb375b15369aff1208639d231ae6c750cc6a5` |
| `podcast/review/system-completion-2026-10-23/ep66-source-readback-native-transport.json` | 621 | `fec58ad0be806b804dbf6789c2068c4f9e743889fa1e7de69f6edc1a1bc82537` |
| `podcast/review/system-completion-2026-10-23/ep66-source-readback-native-r2-transport.json` | 627 | `a8f4c5300bf9d12a24da332df7d593c843beacf8fe36591f7a5ac50d860ecbe5` |
| `podcast/review/system-completion-2026-10-23/ep66-source-readback-request-r2.json` | 3760 | `80252a3857fe136eddbf111133ab11115bdb2a295b882a54902998861bc4a22f` |
