# EP68 Drive agent 備料與收件

本路線在開發機取得正式 P3 原件，以 Codex agent 的 Google Drive 工具上傳；程式只產生本機檔案，不實作上傳認證。Skill 契約為 `665ba4f6` 的 desktop-writer 0.5.0。三份候選稿的接收、可錄、Notion、圖卡、發布各自驗收。

## 原料與執行位置

正式 registry 的 `active_episode`、`air_date`、`slot_type`、`status` 是當集權威。`read-drive-formal-inputs.mjs` 沿既有 `desktop-ready/bridge-exec.mjs` 的 operator terminal 執行純讀 Python；遠端先核 metadata 的 name/id/project，回傳原 bytes／SHA，結束前再核 registry 沒變。此路線不啟動 P3 lane、不寫正式檔案。

既有 Bridge operator 會在執行時讀 P1 `.env.local` 的 `AGENT_BRIDGE_REMOTE_*`、`AGENT_BRIDGE_DASHBOARD_PIN`，以原 token/PIN 換取 operator 連線；這是 EP67 與 Codex-14 已使用的認證通道。新工具不直接讀該設定、不複製認證，也不輸出值。這與禁止的 `live_auth`／讀 `auth.json` 路線不同；後者完全未使用。Bridge helper 為既有在地依賴，此 PR 不變更它。

正式原料包含本集 research source tree、同期間 sector-board／weekly-scorecard 原件，及週五 reveal 原件、上一週五事件前瞻／published-calls／frozen-calls／forecast-contracts。PDF 隨 source map 取回，超過單檔4MiB／總量24MiB／800檔會列缺件，不靜默稱齊。只有 registry 的本集 `in_production` 且核心原件日期一致時產生可上傳 packet。最近實錄可得就帶；缺實錄保留警告，不拿交付稿冒充。

## 本機操作

以下 `TOOLS` 指 Claude 覆核過的本 PR source 的 `podcast/tools` 絕對路徑；未 merge 時可使用保留的稀疏工作樹，不要求切換 dirty 主樹。

```bash
node "$TOOLS/read-drive-formal-inputs.mjs" --bridge-exec "$BRIDGE" --out "$SNAPSHOT" --episode ep68 --air-date 2026-10-30 --slot fri
node "$TOOLS/prepare-drive-session.mjs" --snapshot "$SNAPSHOT" --out "$PACKET_DIR" --data-as-of 2026-10-30 --method-root /home/chenkuichen/app/jcv-podcast/podcast
```

缺核心原件：builder exit 3、寫 `readiness.json`，不產生 packet／manifest。正式來源錯集、傳輸失敗或 hash 不符是 ERROR，停止該次作業，不當成 not-ready 反覆重試。

`wait-drive-session.py` 在2026-10-30(Fri)以既有唯讀通道取得原料，NOT_READY 每5分鐘再查，最多2小時；只在 READY 回傳 manifest 路徑。每次獨立收據保留於 `<root>/<UTC>/`。此工具沒有 Drive 寫入／模型呼叫／排程功能。

## 上傳（只由 Codex agent 做）

固定 inbox：`1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`；method：`1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW`。拒絕測試 inbox `1VU0wOKFfaPaPNpw1IZ3250recfAehnoV`、outbox 及其他目的地。演練只寫 `_dryrun-20261029`：`1lxGit_nmxJlCJLGUStGBbEFN8jRNrMDF`。

1. 讀 manifest，確認 `ready=true`、`dryrun=false`、ep68、每個 local bytes／SHA 與目的 ID。資料原件以原 MIME 上傳，`file_uri` 使用本機絕對路徑，不轉 Google Docs。
2. 原件採 episode＋來源路徑＋內容 SHA 命名。同名檔為零才 upload；唯一同名檔先讀回，bytes相同才 reuse；多個或 bytes不同即 STOP，不覆寫原件、不以再 upload 解衝突。
3. method 五檔列在 `method_candidates`：列資料夾定位唯一現存同名檔，raw SHA 相同就略過，確實不同才 update **同一 ID**，保留舊 raw 備份。缺檔或同名多份則 STOP，不建立猜測入口。
4. `START-HERE-EP68.md` 是唯一說明入口，原件全數驗證後建立或更新同一 ID；先備份舊內容，絕不建立第二個同名說明檔。說明列出本集實際原件名稱，舊 EP67 原件保留。
5. packet 固定更新既有 **`1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt`**。先列完整 inbox，確認恰有一個 `session-packet.json` 且 ID／parent／MIME正確，備份舊 EP67 raw。所有原料、method、說明驗證後，最後才 update 此 ID。五欄以外不加資訊，永不新增第二個 packet。
6. 每筆 write 後先 metadata 核 ID／parent／name／MIME，再 `fetch(download_raw_file=true)`，用真正 raw bytes 比對完整 SHA256／size；記 intent→ID→讀回 SHA 收據。signed download URL／base64 不寫 log。API 回錯或 timeout 結果未知時先查同名與原 ID，不盲目重送 mutation。

逐檔上傳不是 Drive 多檔交易。packet 最後才更新可避免新集提早曝光；不宣稱跨工具 atomic，已讀取舊 packet 的 Claude session 也不會自動換集。任何失敗保留現場與收據，不刪檔、不自行重寫 packet 回退，交主控處理。

## 收件（只有 readonly Drive）

```bash
python3 "$TOOLS/receive-drive-drafts.py" --episode ep68 \
  --broadcast-script-id "$SCRIPT_ID" --title-and-description-id "$TITLE_ID" \
  --candidate-review-id "$REVIEW_ID" --revision-folder-id "$REVISION_FOLDER_ID" \
  --output-root /home/chenkuichen/app/jcv-podcast/podcast/review/drive-writing
```

輸入以 Claude 回報的三個檔案 ID 為主。缺 ID／讀取失敗／格式或來源標記異常都只警告，其他檔照存；清單只做一次旁證，不據此換 ID。每輪寫新的 `podcast/review/drive-writing/<episode>/<UTC>/`、receipt、warnings。保留原 bytes，不改 canonical／registry／Notion，不主張已錄或發布。readonly app-server client 沿 EP67 的既有實證，無 model turn、新 OAuth、token 檔讀取或 Drive mutation。演練加 `--dryrun`，不可標三稿到齊。

## 計時與退回

預備 timer 在2026-10-30(Fri)15:35台北啟動，晚於 postclose 15:30首格，允許原料在16:30 author前後逐步備齊，最晚17:35結束 not-ready 等待。15:30／16:30來自 `deploy/systemd-user-formal/jcv-podcast-{postclose,author}.timer`，是推定時間，不是資料已備好的證據。timer **先不執行**，Claude 審 source、演練與 brief 後才能啟用；舊 packet 目前仍EP67，不能在新 packet 未驗證前宣稱EP68已可寫。

回退是保持新入口未啟用；若已啟用，只停這個 transient unit，保留 Drive 原件及本機候選稿。無部署、merge、force 或正式 timer 變更。
