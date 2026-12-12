# JP-39：drive-feed 只修正式機出過事的三件（部署卡草稿）

施工 base：`ha/qop28-a-drive-api` @ `d63b963e`（正式機 drive-feed 現行版）。本卡是草稿：12/17（四）手動安裝要本人同意，週三、週五 15:00–19:30 不安裝、不讀正式根。安裝方式照 [drive-feed-install.md](../drive-feed-install.md) 的 mac-mini 段，本卡只寫這次的差異。

## 改檔摘要

**憑證：沒碰。** 不新增、不複製、不印任何憑證或設定內容。唯一相關的是通知設定的「讀取位置」：Darwin 上 state 目錄沒有自己的 `telegram-channel.json` 時，改成**唯讀**正式根 `data/production-notify/telegram-channel.json`（既有檔，本票不改它、不複製它）；鎖、去重狀態、log 仍只寫在 state 目錄。

| 檔案 | 第幾件 | 改了什麼 |
|---|---|---|
| `podcast/tools/send-ops-alert.mjs`、`podcast/tools/lib/telegram-channel-config.mjs` | 1 | 加選用參數 `configDir`（預設＝`podcastDir`，舊呼叫不變）與 `configFd`：設定只從 `configDir` 讀，或只讀呼叫端交下的已驗證 FD（不再按路徑重開）；鎖／去重／log 仍寫 `podcastDir`。`configFd` 模式下 state 底下每層目錄必須是真目錄、檔案不跟隨連結，被導走時送出前就拒寫。設定內容的解讀規則抽成 `parseTelegramChannelConfig`（規則不變）。 |
| `podcast/tools/drive-cycle.py` | 1、2、3 | `alert_friday_stop`（名稱保留給 wrapper 與既有呼叫）改成週三、週五 STOP 都通知；設定位置 state 優先（安裝器建的連結也算）、Darwin 退回唯讀正式根，但正式根要先過 reader 的宿主／卷／clone 目錄 pin，再用 reader 自己的 `open_original` 描述符守門開檔，交同一個 FD 給 Node 讀；不合格記 `formal_config_untrusted:<代碼>` 不送；外接碟沒掛載記 `no_channel_volume_unmounted`；沒停的那輪用到 80% 發一則預警；STOP 優先、其他資訊讀不到不影響 STOP；`main()` 先送 STOP 通知，再做可能等 120 秒的 Drive 失敗收據，通知失敗不影響結果輸出。resume snapshot 上限 400→480 MiB，超過時報 `SOURCE_CAPACITY_EXCEEDED` 帶 MiB（不再混進 SHA 不符），並帶上時段走同一個 STOP 通知。圖卡列副檔名小寫後再比對 MIME。 |
| `deploy/drive-feed-launchd-wrapper.py` | 1 | preflight STOP 週三也通知（照舊只載入驗過的 release）；release 驗過後 state 的 cutover 檢查被拒（例如 `MAC_CUTOVER_MARKER_REQUIRED`）或讀不到（`MAC_CUTOVER_UNREADABLE`）也走同一個 preflight STOP＋通知；目錄 pin 在通知前交給 release 的 reader 守門。`TRUSTED_VOLUME_NOT_MOUNTED` 時不載入任何 release 程式，只在本機協調紀錄行與 `<key>.alert.json` 記 `no_channel_volume_unmounted`。 |
| `podcast/tools/lib/drive-session/formal-reader.py` | 2、3 | `MAX_TOTAL` 128→256 MiB；超限照樣停，理由 `SOURCE_CAPACITY_EXCEEDED: <路徑> (<實際>/<上限> MiB)`；snapshot 帶 `transport_usage`；`prev/published-calls.json` 存在時 required（不會因容量被跳過再當 `{}`），不存在照舊；副檔名一律小寫比對（add_raw、read_source_batch、collect、圖卡路徑）；brief 的 `.ppt/.pptx`（任何大小寫）先過原有路徑檢查，才不讀不傳；每週對帳單 data 原件只放寬副檔名大小寫（檔名、日期、路徑不變），封包與圖卡端同一規則。 |
| `podcast/tools/read-drive-formal-inputs.mjs` | 2 | 分塊計畫合計上限 224→352 MiB，超限訊息帶 MiB。 |
| `podcast/tools/wait-drive-session.py` | 2 | READY 指標多帶 snapshot 的 `transport_usage`（給 80% 預警用）。 |
| `podcast/tools/prepare-drive-session.mjs` | 3 | `extensionOf` 小寫；`.ppt/.pptx` 併入 `routedOutsidePacket`（drive-batch-plan 共用同一條規則，收據列 `NOT_TRANSPORTED`），產生 upload manifest 時同一條規則也擋（snapshot 裡就算有簡報 bytes 也不排入），並在 other_gaps 記一行「presentation original not transported (C-P4-01)」。 |
| `podcast/tools/lib/drive-session/card-materials.mjs` | 3 | 圖卡 HTML／圖片／JSON 判斷、deliverables.json 宣告的圖檔、系列目錄的 JSON／CSV 原件與 MIME 都用小寫副檔名。 |
| `deploy/vm-runtime-manifest.json` | — | 上面三個列在 VM manifest 的檔案的新 SHA。 |
| `deploy/drive-feed-install.md`、`deploy/install-drive-feed.py` | — | preflight STOP 段改成週三、週五都通知，加沒掛載的已知限制；通知設定的讀取順序與 `MAC_TELEGRAM_CHANNEL_NOT_CONFIGURED` 警告文字改成週三／週五共用、說明正式根 fallback。 |
| 測試 | — | 新增 `jp39-feed-three-fixes.test.py`、`jp39-feed-session.test.mjs`，補 `card-materials`、`send-ops-alert`、`friday-flow`、`install-drive-feed` 測試；CI 加跑兩個新檔。 |

不變：單檔 32 MiB、800 檔、圖卡 96 MiB；B 類守門（防重複上傳、UNKNOWN 不重送、SHA 讀回、日期／路徑／symlink 檢查、圖卡權威檔嚴格 `json()`）一處都沒放寬。

## 已知限制

- **外接碟沒掛載時通知不到人。** wrapper 不載入 SSD 上的程式（紅線），設定也在 SSD 上，所以只在本機留 `no_channel_volume_unmounted`（協調紀錄行＋`preflight/<key>.alert.json`），沒有第二套通知程式。
- 其他可信門失敗（卷不符、目錄 pin 不符、release 驗不過）一樣不載入 release，照舊只寫協調紀錄（`NOT_APPLICABLE`），通知不到人。
- 分塊計畫的 352 MiB 等於 reader 兩個上限（研究 256＋圖卡 96）相加，正常流程碰不到；真正會先擋下的是 collect 的 `SOURCE_CAPACITY_EXCEEDED`（帶 MiB，經可信的本機回報一路到 STOP 與通知）。352 只是後備守門，萬一觸發仍是 `LOCAL_SOURCE_RESULT_UNPROVED`。
- resume（本人手動續跑）只有容量拒絕會帶上時段並發 STOP 通知；其他 resume 拒絕照舊不發。
- 80% 預警只看研究原件（256 MiB）；圖卡 96 MiB 超量照舊只記圖卡缺口。週五兩次放料各自最多一則。
- brief 裡有簡報檔時，該輪會多一行 other_gaps，週五 `READY` 會變 `READY_PARTIAL`（照常上傳）。

## 安裝步驟（草稿，12/17 本人同意後才做）

1. 確認 PR 同 head CI 綠、Codex 審查 0 blocker／0 major，記下最終 head SHA（以下稱 `JP39_SHA`）。
2. 時間檢查：不是週三、週五 15:00–19:30。
3. 在乾淨的來源工作樹照 drive-feed-install.md 跑乾跑，`--release-sha JP39_SHA`、`--unit-output` 指到隔離目錄；比對新 plist 與現行 plist，只應有 release 路徑／pin、wrapper 內容、SUMS 的差異。
4. 備份現行 plist 與現行 release 目錄的 pin（`d63b963e…`），不要刪舊 release。
5. 由 HA 依 drive-feed-install.md 實裝新 release 與 plist（取得目錄身分 pin），再跑 wrapper `--probe-config`、`--probe-launch`，兩個都要 `OK`／`VERIFIED_ONLY`。
6. 通知設定不需另接：state 目錄沒有 `telegram-channel.json` 時會唯讀正式根的設定。若 state 已有自己的設定（例如安裝時用過 `--telegram-channel-config`），會用 state 那份。
7. 12/18（五）15:35 EP82 照常跑；跑完看 `~/.local/state/jcv-podcast/drive-feed/logs/` 的 stderr，若有 STOP 或預警，會有一行 `config_source` 與結果代碼。

## 退回步驟（草稿）

1. 時間檢查同上。
2. 把 plist 換回步驟 4 備份的 d63b963e 版本（release 路徑與 pin 一起回到舊值），`launchctl` 重新載入同一個 label。
3. 跑 `--probe-launch` 確認回到 `d63b963e` release。
4. state、runs、ledger 不動、不刪；新版已寫的 `preflight/*.alert.json` 與協調紀錄留著當紀錄。
