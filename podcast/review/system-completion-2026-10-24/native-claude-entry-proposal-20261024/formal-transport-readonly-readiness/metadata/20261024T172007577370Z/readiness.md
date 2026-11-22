# 正式 transport 唯讀盤點入口

狀態：KNOWN_SSH_SOURCE_ROUTE_FOUND_FORMAL_IDENTITY_BINDING_UNVERIFIED。本輪只有本機source/config metadata與一次ssh -G；0遠端SSH連線/API/GCP/dispatch/模型/credential值/外checkout修改。正式機rclone的存在、版本、remotes與generic exchange設定尚未查，不能由development PATH沒有rclone推正式也沒有。

bridge-remote-dispatch.sh是模型worker派送器：:95組agent/brief/taskId/callback，:97–101 POST ${remote_url}/api/workers/dispatch；:109–112只是該task狀態GET。usage列codex/qwen/gemini，但client沒有agent enum白名單；不能據usage缺Claude就推server不支援Claude。此入口不能當無模型運維查詢使用。resolve-bridge-url.sh只規整傳入AGENT_BRIDGE_REMOTE_URL與/agent-bridge前綴，沒有機器身份解析/SSH/環境探測。

已找到的非模型source route是P3 official-vm-transport.mjs:18–27：本機/usr/bin/ssh、BatchMode=yes、ConnectTimeout=10、host字串jcv-dev，remote是PATH上的node -e固定TPEx public fetch程式。fetchViaOfficialRelay本身限TPEx URL，不是generic shell API；後附inventory僅規劃重用既有SSH transport/alias，不呼叫該provider fetch、不繞成模型dispatch。

shared-context check revision89 PASS，正式角色是jcv-dev，project jcv-dev-joyce-20260605，instanceId 6713727124463636319；開發是另一project/instance。這是共同權威快照，不是本輪fresh native身份查詢。

本機/home/chenkuichen/.ssh/config不存在。已窄讀/etc/ssh/ssh_config與其50-cloudimg-settings.conf，未見Match exec/CanonicalizeHostname動作，然後依Root允許做一次local /usr/bin/ssh -G -o BatchMode=yes jcv-dev。輸出只有user=chenkuichen、hostname=jcv-dev與七個預設IdentityFile路徑，無ProxyJump；未讀private keys、未連線。短名相同不能證明目前會抵達shared89正式instance；目前exact missing是fresh正式identity與alias target/SSH auth綁定，Root後續refresh後才判遠端執行，不猜IP/hostname/credential。

## 固定後續query（本輪未執行）

proposed-readonly-inventory.command.txt是完整固定argv；remote-inventory-payload.js.txt是可逐字審的Node payload；planned-ssh-argv.json記所有planned args與SHA。仍HELD，不能直接當已驗正式入口。

query只列當次SSH PATH中的rclone實體path、version首行、local listremotes名稱、config file路徑；另只列相關env變數名稱及一個已具名P3 config候選/home/chenkuichen/app/jcv-podcast/.podcast-local.json的exchange/drive/rclone/remote/envFile/workspaceRoot key paths及envFile pathname。該候選path在正式是否canonical尚未證實，缺檔如實記；不掃home、不讀envFile內容、不印任何token/secret/env值、不做Drive列檔/下載/上傳。stderr不輸出，以免config解析錯誤洩漏值。PATH找不到也只表示這個SSH環境，不排除服務專用PATH或非PATH安裝。

已知舊EP65欄位名稱rclone_binary/rclone_config/remote/folder_id，operator變數EP65_EXISTING_RCLONE_BINARY、EP65_EXISTING_RCLONE_CONFIG；backup有PODCAST_RAW_REMOTE。這些不是已建立的C08 generic exchange設定。bounded source沒有封定C08 generic設定的正式權威路徑；inventory key discovery也不證明one-writer request→grant/headless Drive接通。

## 範圍與依據

codebase-memory：P1 project jcv-code-dev-app-test/index2026-10-05；兩script窄查3functions完整pagination。resolver coverage parse_partial46，已全文source fallback；P3 official-vm-transport在jcv-podcast-temp-review/index10-07 tools excluded/nottracked，已全文source fallback。沒有新index，沒有因graph缺口判API不存在；沒有泛掃外checkout。

原native排程/手機選擇、三步與Drive echo16完成保持，不重做、不代採用、不宣稱新排程或正式transport驗收。只新增本metadata資料夾，其他dirty保留。
