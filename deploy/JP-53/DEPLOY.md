# JP-53 收稿停止告警｜安裝與退回草稿

## 變更摘要

- `podcast/tools/run-drive-receive-tick.py` 在已通過 runtime contract 驗證的收件輪次停止時，使用合約的 Node 與 podcast 目錄呼叫既有 `send-ops-alert.mjs`。多輪交付取第一個停止理由，即使外層顯示已交付或已出時窗。等待、正常交付及驗證模式不送。
- 通知只帶固定標題、合約時區日期、階段、程式定義的代碼和允許的 Google 短碼。未碰憑證、通道設定、Drive 讀法、退路、收件時窗與排程。
- ops-alert 對相同訊息只去重一小時。收件端另用 `podcast/data/production-notify/ops-alert/receive-<理由>.lock` 逐理由上鎖，記錄最後成功日期。同日再遇到同理由回 `notification=deduped`，失敗留待下一輪重試。通知結果不改停止狀態或退出碼。合約驗證失敗時不執行未驗證的路徑，回 `notification=unverified_contract`。
- `podcast/tools/drive-receive-tick.test.py` 為離線測試。測試與這份文件都不部署。

**請 HA 在換版前確認告警邊界**

若 manifest、設定或主機身分驗證失敗，程式尚未取得可信的 Node 路徑與通知目錄，僅輸出停止 JSON 和退出碼 2。這類失敗須查收件程序日誌，不能靠本次 Telegram 告警發現。

## Manifest 差異

以 release 基準 `796abb0abc6ad575dfa2d81094dbfae3dc8a6afc` 計算。唯一變更的 manifest 項目為第一列。

| 路徑 | 原 SHA-256 | 新 SHA-256 |
| --- | --- | --- |
| `podcast/tools/run-drive-receive-tick.py` | `a3209dd64cc8dd6173a2eabf861fa9059c83bd9f56c57a0935270b01dc534151` | `ba1a8bf2cfa91bd3c7c38d81297e0c91712113ca8d2dc174f26aaf182a971ed5` |
| `deploy/vm-runtime-manifest.json`（本分支） | `72b6c9c6d415eb5405d698a560199cd9962c31b21d3c3e48db55f6a676661116` | `1cf997c51db80b9b1bd38ef86b74994252c59f364f21f1f40421299429b4e79a` |

正式根使用 manifest overlay。保留其他項目，以正式 manifest 只換第一列的 SHA 後重算整份 SHA-256。上表第二列僅供核對工作樹，不能直接當成正式 pin。

## 安裝草稿（HA 取得授權後）

1. 核對審查與 CI 均為同一個 head。避開週三、週五收件時窗與其他 lane 執行時間。依 [現行維護流程](../jp24/DEPLOY.md#3-換版步驟ha) 使用既有維護旗標，確認六條共用 pin 的 lane 都已結束，收件鎖無持有者。不要清鎖或中止程序。
2. 驗證正式 manifest 與 `PODCAST_VM_MANIFEST_SHA256` 一致，逐檔核對現有 pin，其中 `podcast/tools/send-ops-alert.mjs`、`podcast/tools/lib/telegram-channel-config.mjs` 與 `podcast/tools/lib/telegram-transport.mjs` 任一列缺漏就停止換版。確認收件程式與原 SHA 一致。若有漂移，停止換版。保留原程式、權限、原 manifest 及舊 pin 值。
3. 從已審查的 head 取出收件程式，驗新 SHA。以正式 manifest 製作候選檔，確認只改上述一筆。以同目錄暫存檔逐一原子替換程式、manifest，最後只更新共用的 manifest pin。讀回逐檔驗證。
4. 沿用正式環境入口，在正式根執行 `python3 podcast/tools/run-drive-receive-tick.py --runtime-contract "$PWD/deploy/drive-candidate-runtime.production.json" --verify-only`，須回 `VERIFIED_ONLY`。其餘五條 lane 依維護流程驗證同一新 pin。全部通過才解除本次維護，等自然排程。驗證不代表 Telegram 已送達。

## 退回草稿

任一項失敗就維持或重新進入維護，確認沒有執行中的 lane。核對備份後依序原子還原原程式、原 manifest、原 pin。重新核對雜湊，重跑六條 lane 的驗證。全部通過後才解除本次維護。失敗就保留維護並回報 HA。保留原有鎖、收件資料及通知紀錄。
