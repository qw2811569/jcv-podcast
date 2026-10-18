# B3 distribution 契約（已實作，驗收界線見report）

唯一程式 ownership：新 `podcast/tools/ep65-distribution.py` 與 `.test.py`；不改 proof/importer/D。圖譜2026-10-07 excluded/not_tracked，依實際 source。

## 固定配置與命令

- `configure --output CONFIG --remote REMOTE_NAME --folder-url OWNER_DRIVE_FOLDER_URL --owner-reference OWNER_DECISION_REFERENCE --rclone-bin ABS_EXISTING_BINARY_PATH --rclone-config ABS_EXISTING_CONFIG_PATH [--candidate-database-id OWNER_DB_UUID]`：只寫非秘密目的地設定，create-only、同值重送 NOOP；不能自建 OAuth 或讀印 token。Drive URL 必須本人「韭菜之聲／製作資料包」真正 folder URL，不能以同名搜尋替代。CLI 未知參數（含 formal/production/任意 destination）拒絕。
- `prepare --package-dir RUN --package-sha SHA --config CONFIG --config-sha SHA --output-root EMPTY_OWNED_LOCAL_DIR`：零網路，先用同repo原 `verify_frozen_run` 全鏈驗證，再產 deterministic `package.zip` 與 `plan.json`，原manifest bytes保留，不正規化。明確 pin 原包／設定／helper／template／bundle SHA；只封 manifest、sources、native、transport、source-manifest、exporter、宣告的chunks/final，忽略operator logs。archive不是新原料包身分。
- `upload --prepared-dir DIR --plan-sha SHA --config CONFIG --config-sha SHA`：只有這個命令可寫私人Drive。先驗整份準備產物與所有pins、archive重播proof、現有provider及固定目的地；同remote + `--drive-root-folder-id` 只寫固定folder下 content-addressed ep65 ZIP，不sync/delete/link/public-share，不觸Notion。已存在先下載完整逐byte SHA驗證，吻合只NOOP；不吻合拒覆寫；新檔以immutable copyto，完成下載讀回SHA＋ID再留收據。斷線失敗不報成功；重試不叫模型、不換包、不清鎖。
- `notion-config --config CONFIG --config-sha SHA`：只輸出D `writer.candidateDatabaseId` patch；不含enabled/host、不執行writer。DB未填明報缺件；正式DB `2f241c31-5276-80b9-aacb-dec0a438b0a8` 禁用作候選。

配置與plan hash為 operator pins，不是人類授權或遠端簽章。使用者必須在實際本機環境保管設定與既有provider，工具不移動憑證。prepared目錄不得放入run內或canonical podcast；拒symlink、目錄互套／未列檔及plan漂移。重試持久本機flock只序列同 prepared root；Drive非跨主機原子create-only/WORM，不宣稱跨writer競爭安全，需沿現有單writer操作。

flock持有directory fd，不建立或刪除業務lock。成功前必須在網路I/O後再次驗plan、ZIP、全native/source proof、helper/template與config pins；copy已嘗試但未完成驗收時回`uploaded:null`、`remote_write_may_have_occurred:true`，不斷言遠端沒寫。成功收據是當次完整下載驗證，不能拿舊receipt跳過之後的遠端查驗。

## 與 D3 對接

沿既有 D `operator.json.writer.candidateDatabaseId`；本人指定候選DB後才出patch，與正式DB不同。B3不寫operator.json、不啟用writer；D3保留兩候選真gate、本人選定、正式root gate與既有P3 Notion writer。待缺資料短檔 `ep65-b3-owner-setup.md`，交主責統一詢問。

驗收：完整package/sidecar SHA、非frozen拒絕、formal參數拒絕、錯folder/config/path、prepare/remote重試冪等與遠端既存衝突、斷線不假綠。全部合成provider測試須明標，未登入不得冒成功。
