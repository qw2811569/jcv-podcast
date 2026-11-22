# HELD：正式transport唯讀盤點收束

正式transport仍UNKNOWN。本輪未執行任何遠端SSH/API/GCP/model/環境操作；先前唯一ssh -G是Root已允的本機metadata解析，沒有連線、讀private key或選用七個預設key。dispatcher不使用，沒有另造運維平台。

shared89正式identity：project=jcv-dev-joyce-20260605；name=jcv-dev；zone=asia-east1-b；id=6713727124463636319。project/name/id來自state.json的production vm；該VM物件沒有zone欄位，zone明載AI_CONTEXT.md:19「核心三台與專用 CI 皆在台灣 asia-east1-b」，不是猜值。共同native權威收據路徑與SHA見formal-identity-refresh-plan.json。

給Root的唯一固定native identity refresh是formal-identity-refresh.command.txt：gcloud compute instances describe jcv-dev --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --format=json(name,id,zone,selfLink)。只查identity、未執行；Root須據真native結果核instance id/project/zone，再判alias target/auth與是否執行inventory。

既有source SSH入口只到podcast/tools/lib/official-vm-transport.mjs:24：/usr/bin/ssh加BatchMode/ConnectTimeout10、jcv-dev、固定node -e官方fetch。沒有-i或具名SSH key設定。本機user ssh config缺，ssh-G hostname仍只是jcv-dev，不能綁定fresh正式instance；沒有驗得正式專用key/操作credential入口，不廣掃deploy或憑證、不從預設7key嘗試。

固定inventory文本仍是proposed-readonly-inventory.command.txt／remote-inventory-payload.js.txt，原件未改且未執行；只查SSH PATH rclone位置/版本、local remotes名稱/config路徑、相關env變數名及一個已具名P3 config候選的key paths/envFile路徑，不讀envFile/印secret值、不做Drive provider操作。不宣稱該候選已是正式canonical generic設定。

HELD精確缺項：fresh正式identity/alias綁定；正式rclone binary/version/remotes/config真readback；C08 generic exchange正式設定權威路徑與runtime環境綁定。development PATH沒有rclone不能推正式也沒有。原三步/Drive echo16不重做，未建新平台/排程、不代採用。
