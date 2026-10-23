# EP66-U30-IG-Claude-readonly — Cloud 公開 IG 唯讀查核結果

- ticket：EP66-U30-IG-Claude-readonly（單一、獨立、唯讀來源查核；非 C08 審查／修正、非 EP66 腳本 I3、非部署或來源驗收）
- base：`a5d11be8a10076a549f5e312b196e825bb7bc35d`（p3/system-completion-20261023）
- branch：`claude/ep66-u30-ig-readonly-ru4l1s`
- 本人原話：U30「腳本裡下週誰先表態怎麼沒有對這週的命中」；U31「去看我的ig 我到底要每週重複貼幾次你們才會記得」
- 已知帳號：https://www.instagram.com/jiucaivoice/（不向本人要連結）
- 查核目標：2026-10-16 EP64「下週誰先表態」公開貼文

## 結果狀態

**`CLOUD_TRANSPORT_BLOCKED` / `SOURCE_GAP` / `TARGET_NOT_IDENTIFIED`**

Cloud 環境出口代理（agent proxy, 127.0.0.1:42705）對 `CONNECT www.instagram.com:443` 回 **HTTP 403 Forbidden**，curl exit 56「CONNECT tunnel failed, response 403」。代理自身狀態記錄為 `connect_rejected`：「gateway answered 403 to CONNECT (policy denial or upstream failure)」，host `www.instagram.com:443`。

- 這是**傳輸層代理／環境網路政策阻擋**，TLS 隧道未建立，請求**從未抵達 Instagram**。
- **不是** Instagram 的 HTTP 403／429／登入牆；不能據此推論 IG 有無限流，也**不能推論目標貼文不存在**。
- 依讀取邊界：遇環境 CONNECT／防火牆阻擋即停止取得來源，未重試、未換路徑／UA／代理／IP、未登入、未用 cookie、未猜 post ID 或 API。

## 觀測數量

| 項目 | 值 |
|---|---|
| IG profile 讀取次數 | 1（失敗，未取得任何 IG 位元組） |
| 發現的貼文 permalink | 0 |
| 讀到的 caption | 0 |
| 發佈時間 | 未取得 |
| 輪播張數 | 未知（未讀取；不假設為 4） |
| 讀到的卡面 | 0 張；未下載任何原圖、未有瀏覽器截圖 |
| 觀測到的個股名稱／主張 | 無 |

未使用 repo／本地 PNG、草稿、published-calls 佔位或 caption 代替公開卡面。

## 原生證據（raw/）

- `profile-fetch.argv.txt`：工具、argv、URL、嘗試次數
- `profile-fetch.start_utc` / `end_utc`：2026-10-23T09:00:48.388Z → 09:00:48.641Z
- `profile-fetch.exit`：`exit=56`
- `profile-fetch.curl-writeout.txt`：`000 0 https://www.instagram.com/jiucaivoice/`（無 IG HTTP 狀態，下載 0 bytes）
- `profile-fetch.proxy-connect-response-headers.txt`：代理對 CONNECT 的 403 回應標頭
- `profile-fetch.curl-verbose-stderr.txt`：完整 curl -v stderr（含 CONNECT 交換）
- `agentproxy-status-after-fetch.json`：代理自我狀態（僅診斷，非 IG 讀取）

未存任何 cookie、授權標頭或憑證。各檔 SHA256／bytes 見 `manifest.json`。

## 限制說明

- Cloud 環境無 controller shared-context：列為環境限制，未虛構 PASS。
- 先前開發機觀測（IG profile HTTP429、Chrome 0-byte HTTP_FAILURE、OpenCLI 未連線）僅為背景，非本 Cloud 結果。
- 本結果不構成 EP64 每週命中率對錯的證明，也不構成 EP66 腳本或 C08 的任何判斷。
- 若要讀取此公開頁，需在允許 `www.instagram.com` 出站的環境（或調整本 Cloud 環境網路政策）另開唯讀票；本票不自行變更。
