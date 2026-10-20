# EP65 私人 Drive 操作

已交付可執行CLI；目前沒有真凍結包、本人folder/候選DB及已登入Drive證據，未上傳。以下變數全部須由主責填真值。程式只使用Python標準函式庫與同repo原 `ep65-package-proof.py`；upload另需同主機既有已授權的rclone，不安裝／建立OAuth／搬token。先整合同版helper與export template；缺件或pin漂移會拒絕。

在P3 repo root執行。`EP65_DIST_CONFIG`須是新設定檔，父目錄已存在；`EP65_DIST_DIR`是新的專用本機目錄，不能放canonical ep65/data或run裡，建議pilot下 `ep65-b3-artifacts`。設定與plan的SHA均讀原bytes，不貼固定範例hash。更換目的地必須新設定檔＋重新prepare，不能修改舊plan後沿用收據。

```bash
python3 podcast/tools/ep65-distribution.py configure \
  --output "$EP65_DIST_CONFIG" \
  --remote "$EP65_EXISTING_RCLONE_REMOTE" \
  --folder-url "$EP65_OWNER_DRIVE_FOLDER_URL" \
  --owner-reference "$EP65_OWNER_DECISION_REFERENCE" \
  --rclone-bin "$EP65_EXISTING_RCLONE_BINARY" \
  --rclone-config "$EP65_EXISTING_RCLONE_CONFIG"
```

`configure`只存非秘密設定，尚不證明登入／資料夾存在。若本人已指定候選DB，可加`--candidate-database-id "$EP65_OWNER_CANDIDATE_DB_UUID"`；DB未定時先不填。兩個rclone路徑須為現有physical path，工具不讀印config內容。設定成功stdout回`config_sha256`，主責另用以下命令取得原bytes SHA：

```bash
sha256sum "$EP65_DIST_CONFIG"
python3 podcast/tools/ep65-distribution.py prepare \
  --package-dir "$EP65_PACKAGE_DIR" --package-sha "$EP65_PACKAGE_SHA" \
  --config "$EP65_DIST_CONFIG" --config-sha "$EP65_DIST_CONFIG_SHA" \
  --output-root "$EP65_DIST_DIR"
sha256sum "$EP65_DIST_DIR/plan.json" "$EP65_DIST_DIR/package.zip"
```

prepare零網路。先驗A完整native/chunks/final/CORE/source/方法SHA，再把exact `manifest.json`、`sources/`與proof sidecars封進deterministic ZIP；不帶operator logs。保留A原manifest身分，ZIP只當傳輸容器。原資料限額不變；封包另限2048 members／解包總768MiB／單檔16MiB。再次prepare同包同設定回`PREPARED_NOOP`且不重寫。`plan_sha256`來自prepare stdout或原plan bytes，設定為`EP65_DIST_PLAN_SHA`。

主責審閱plan的原包SHA、固定folder設定、file inventory與bundle SHA後，可在已有授權provider的同一主機執行：

```bash
python3 podcast/tools/ep65-distribution.py upload \
  --prepared-dir "$EP65_DIST_DIR" --plan-sha "$EP65_DIST_PLAN_SHA" \
  --config "$EP65_DIST_CONFIG" --config-sha "$EP65_DIST_CONFIG_SHA"
```

唯一遠端寫入為rclone `copyto --immutable --checksum`，指向設定中remote並明設`--drive-root-folder-id`。檔名固定`ep65-<原manifest SHA>-<bundle SHA>.zip`，直接放本人指定folder，不建其他目錄，不sync/delete/改分享。provider須是`drive` backend；config/binary不存在、未登入、folder無權限、根目錄錯置均exit2。已存在同名先完整下載重算SHA，內容相同回`REMOTE_VERIFIED_NOOP`；不同大小／同大小不同SHA／重複Drive同名都拒絕，不覆寫。

新傳成功後亦需完整下載SHA與ID讀回、metadata穩定、整包及當版helper/template/設定終讀，才寫`upload-receipt.json`，回`UPLOADED_VERIFIED`及file URL。斷線沒有成功收據；已嘗試copy但未驗完時回`uploaded:null`、`remote_write_may_have_occurred:true`，遠端可能已存在檔案。同指令重試會先查遠端，不重做模型／原料。`DISTRIBUTION_BUSY`代表同prepared目錄正被另一程序使用，等原程序結束再重試；工具用directory fd flock，不建立或刪除既有業務鎖。中斷若留下不完整prepare，保留現場改用新的專用output，不刪鎖硬過。

本機receipt只證明該次遠端讀回，不證明永久留存；下次upload仍重新下載核SHA，舊receipt不能跳驗。rclone/Drive非跨主機原子create-only或WORM，須維持單writer。rclone根目錄`lsjson --stat`不回真folder ID；本工具以本人原URL/id pin及固定root參數約束目的地，不冒稱已遠端驗出中文資料夾名稱。檔案ID才由逐檔metadata讀回。

手機／Mac可沿成功收據的私人Drive file URL下載ZIP並解開；保留完整run交主責proof重驗，將`sources/`內真原料按既有Skill交Claude app。這不證明Claude app的Drive connector能直接讀ZIP，也未驗手機解壓／Project匯入。要自動索引Drive原料樹須另案實測，不將本次上傳說成app已讀取。

## Notion候選DB交D

```bash
python3 podcast/tools/ep65-distribution.py notion-config \
  --config "$EP65_DIST_CONFIG" --config-sha "$EP65_DIST_CONFIG_SHA"
```

DB未設定回`CANDIDATE_DATABASE_NOT_CONFIGURED`。有設定只輸出`operator_patch.writer.candidateDatabaseId`，不含enabled/hostname，不改operator.json、不呼叫Notion。D沿現有`ep65-flow.mjs`/`syncRecordingNotion`受控writer、真gate與本人選定接續；正式writer仍須主責另審部署／排窗。不可用connector直接寫集數頁。

官方參考（2026-10-18(Sun)核對）：[rclone copyto](https://rclone.org/commands/rclone_copyto/)、[Drive root_folder_id](https://rclone.org/drive/#root-folder-id)、[lsjson](https://rclone.org/commands/rclone_lsjson/)、[listremotes](https://rclone.org/commands/rclone_listremotes/)、[root stat實際source](https://github.com/rclone/rclone/blob/master/fs/operations/lsjson.go)。測試使用合成provider，不能取代真登入／目的地／手機／app／Notion驗收。
