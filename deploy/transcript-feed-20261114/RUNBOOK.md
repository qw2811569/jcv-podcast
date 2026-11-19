# 每日逐字稿與週五放料修正：窄版部署操作卡

窄版包與回退步驟已準備，可供部署負責人在獲准後執行；本票沒有連正式機或部署。本人目前不用操作，下一步只需批准部署；批准前不得執行下列正式寫入步驟。若現場唯讀核對不符，負責人保留收據並停止，不由本人重抄設定。

manifest 是逐檔內容指紋清單；pin 是程式入口預期的固定指紋；runtime 是排程載入的程式集合；timer 是定時啟動工作的排程器；SHA 是內容或 Git 版本的指紋。窄版表示只更換指定檔案，其餘清單逐筆保留。

## 交付與固定來源

- 本票目錄：工作樹 `.tmp/deploy-transcript-feed-20261114/`，內有本卡副本、`package-final/`、`receipts/`、`isolated-r3-approved-final/`。接受本票後也須保留這個目錄；它不進 Git，proof 留可下載副本。
- 已提交的重建入口：`deploy/prepare-transcript-feed.py`、`deploy/check-transcript-feed-package.py`、本卡；只讀 Git 物件、寫全新隔離輸出，不連線、不呼叫 installer、不啟 timer。
- 基底：`2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`。
- 每日逐字稿來源：#139 `44a02b28189c9f73afcf0ed50c4152a278c572d6`。
- 週五修正來源：#137 `bdfa22bb90dc9b9334b90f4d2aab19f752a6cb9c`。
- 新 manifest：`b48283957738987197b4e836d2b9c183f29c25b40c298777b73b991ce18b5d2c`（預設 05:00 版）。不能改用浮動分支或直接安裝完整 release HEAD。
- 原 manifest：`ae2d1ed68d8f706e2bb7718d4e3a02616308adbceda356a03698acc73ccea8e4`。
- 這是 **2f7 基底＋指定變更的混合窄版**，不是完整 44a02b28。部署紀錄要同時記本票最終提交 SHA、base/source/patch SHA、新 manifest、seal SHA；不得只寫「release 已升到 44a」。

重建命令（只在本票工作樹，全新輸出；不要覆寫既有收據）：

```bash
mkdir -p /var/tmp/jp37-20261114
python3 deploy/prepare-transcript-feed.py --output .tmp/deploy-transcript-feed-20261114/package-new --start-taipei 05:00
TMPDIR=/var/tmp/jp37-20261114 python3 deploy/check-transcript-feed-package.py --package .tmp/deploy-transcript-feed-20261114/package-new --scratch .tmp/deploy-transcript-feed-20261114/check-new
```

`--start-taipei HH:MM` 可調每日開始時間，時區固定 Asia/Taipei，預設 05:00；重建後 timer／manifest／seal 指紋都會變，必須重新驗包並核准該包。它是開始時間，不能承諾 06:00 前交完。工單提供 EP71 開發試轉約 59 分 28 秒、尾差 1.64 秒；本票不重轉、不當正式效能證據。第一次若補兩集，序列 ASR 可能約兩小時加下載／上傳，正式資源不同，沒有準時完成保證。

## 最近正式紀錄：只讀開發機收據，並非今日 live

| 項目 | 最近查到的值／原件 |
| --- | --- |
| runtime release | 11/8 成功裝 `2f7dde62…`；11/13 08:05 收尾仍相同。來源：既有 JP-7 報告、JP-8 `deploy-result-r2.md` 與 `execution-receipts-r2/final-protected-readback.json`。 |
| Git HEAD | `05e80e06458efb78c07e17915358c9bf1606d606`，與 runtime 分開；不能拿 HEAD 當現裝版。 |
| manifest | 上述 `ae2d…`，465 筆，11/13 重新逐檔核對無 drift。記憶中的 `5ab3e9ff`＋緊急補丁已被 11/8 收據取代。 |
| config | `5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5`，11/13 前後不變；內容不搬到開發機。 |
| 固定 pin 消費端 | `~/.config/systemd/user/jcv-podcast@.service.d/runtime-pin.conf`、`~/.config/jcv-podcast/drive-receive-pins.env`，各有 manifest/config pin；11/13 兩處相符。新增 service 沿後者。現場須枚舉其他 effective 消費端。 |
| 上次安裝 | v3 install 1/1 失敗，`install_started=false`；不可因未換檔而重設額度。錯誤是既有業務保護檔 root:root 600 不可讀。 |
| 既有六 timer | 11/13 08:05：receive／postclose／recording-preflight／release／biaotai-preview／mainline-deadline 均 enabled、inactive、NEXT 空白。不能假定今天已恢復，也不能借這票直接恢復舊 v3 現場。 |
| v4 | `.tmp/deploy-preflight-narrow-20261113-v4/` 的操作卡、seal、24 項本機測試收據可讀；本輪未找到它已部署的 native 收據，不能當現裝版。 |
| 仍未知 | 11/13 後新 release/config/units、postrecord timer、模型、Apps 能力、lock/state 與 feed 現裝來源。全部列於下節。 |

原件根目錄（唯讀）：`/home/chenkuichen/app/jcv-podcast/.tmp/deploy-preflight-narrow-20261112/`、同層 `deploy-preflight-narrow-20261113-v4/`。本票 `receipts/history.json` 記取證時原件 SHA、時間與安全欄位；不把未讀到的內容補成已確認。

## 窄版檔案與兩端生效邊界

原 465 筆中 **3 筆更換、462 筆逐筆相同、0 筆移除；新增 5 筆，合計 470 筆**。`manifest-diff.json` 完整列每筆 before/after SHA，包括全部 462 筆相同項；頂層 `configuration_sha256` 保留基底值，它是舊臨時模式欄位，不能代替正式 host config pin。

| 檔案 | 變動與來源 |
| --- | --- |
| `podcast/tools/run-postrecord-transcript.py` | 更換；#139 exact bytes，增加 Drive 專用驗證而保留原 Notion 分流開關。 |
| `podcast/tools/lib/card-registry-source.mjs` | 更換；#137 exact bytes。 |
| `podcast/tools/lib/drive-session/formal-reader.py` | 更換；舊版只加入 #137 函式與 guard。#118 的 `required_inputs` 規則維持舊 `required=True`，不帶整個新 reader。原 PR patch 與實際 narrow patch 皆留檔。 |
| `podcast/tools/run-postrecord-drive.py`、`podcast/tools/lib/transcript-drive-adapter.py` | 新增；#139 exact bytes。 |
| `deploy/postrecord-drive.example.json` | 新增；只供產生設定片段，不能覆蓋整份 host config。 |
| `deploy/systemd-user-formal/jcv-podcast-transcript-drive.service` | 新增；#139 exact bytes。CPU 400%、MemoryMax 8G、TimeoutStartSec 6h；須先核現場資源。 |
| `deploy/systemd-user-formal/jcv-podcast-transcript-drive.timer` | 新增；只把 #139 的 06:00 改為可調預設 05:00，`Persistent=false`。 |

`runtime.tar.gz` 是 470 筆＋manifest（471 個普通檔），僅供隔離 staging／逐檔驗證；**不可整包解壓覆蓋正式根目錄**。正式只用 `formal-delta.tar.gz` 的 8 筆差異＋manifest（9 檔），排空後逐檔原子換檔、保留既有 mode。已裝 unit 另從兩個新範本安裝，不能整批複製 `systemd-user-formal/*`。

既有 `transcribe.py`／vendor／prompt／RSS／NativeDrive／readonly Apps client 保留基底 bytes；隔離測試實際載入它們。未帶入新搜尋、#118 固定單元、#123/#127 預檢或 vm-wakeup 改動；不宣稱這些也部署了。

**週五 feed 的完整修正不能只靠正式機換檔。**producer 在開發機的 immutable feed source；它還要 #137 的 `prepare-drive-session.mjs` 與 installer 依賴表。`development-feed-pr137.patch` 完整保留該四檔的原 PR diff，供既有開發部署 owner 核目前 source 後使用；本票不執行 installer、不切 source、不碰 drive-feed／vm-wakeup runtime。這份 patch 不是完整可安裝 feed release，不可直接覆蓋現役目錄。若正式部署批准僅含正式機，11/20 feed 全鏈驗收仍待開發 feed owner 的既定修正版切換收據；不得報整條 #137 已生效，也不以正式 `formal-reader` 更新代證。

## 上線前先做唯讀核對：任何未知／不符就停

本票沒有執行本節。獲准部署後，先確認兩端 shared-context PASS/revision/SHA、native host/project/帳號與 disk。身份必須是共用頁的正式 jcv-dev；不在開發機以正式模式跑 worker。只用既有授權，不新增／搬移秘密；憑證只記入口路徑、變數名和是否可用，不開值。

1. **before 契約**：讀 release.json、manifest bytes 和每一筆 SHA、host config SHA、Git HEAD、有效 pin 消費端。全部等於本卡歷史基底才沿本包；若新增了 JP-8 預檢或其他窄修，停止並重新算差異，不覆蓋它。config 可以因合法業務變動不同，但須查明並以當下 bytes 作備份及重 pin，不拿歷史 config 覆寫。
2. **讀取權限（JP-14 教訓）**：在 backup／停 timer 前，枚舉 runtime、外部閉包、全部要保護的業務檔、config/release/pins、effective units/drop-ins/links、封包與恢復工具，記 uid/gid/mode、R_OK 及實開一 byte 成敗但不輸出內容。兩把既有 producer/receiver advisory lock 另以實際 `r+` 開檔核能力，預檢不寫、不取鎖、不建鎖；不可讀、不可遍歷、symlink 逃逸就停。生成備份檔另列 generated，不冒充已讀。保留 root:root 600 的舊負件，不追加 chown/chmod 或 sudo。
3. **Python／Node／Apps**：`/usr/bin/python3` 是 service 外層；ASR Python 預期 `/home/chenkuichen/app/jcv-podcast/.venv/bin/python3`，Node 預期 `/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node`，Apps client 固定 `/home/chenkuichen/.local/bin/codex`。現場用 `readlink -f`、`--version` 與該 venv import `faster_whisper`／`opencc`／`av` 核實，不依 shell 偶然 PATH，不下載安裝。記實際 executable／版本／SHA，不印環境秘密。
4. **large-v3**：從現有模型快取／既有設定找到絕對 snapshot 路徑；不填 `large-v3` 模型名稱，不用 turbo 取代。遞迴列全部模型檔相對路徑、link 目標與實檔 bytes/SHA256，至少 config.json／model.bin／tokenizer.json，vocabulary／preprocessor／其他檔一併 pin。拒絕斷鏈、逃出已核快取的未知指向、缺檔或舊收據漂移。沒模型就停；RESTORE 的首次自動下載不適用本次部署。
5. **Drive 能力**：JP-57 起正式機改用 `backend=service_account` 直寫共用雲端硬碟（說明見 `docs/runbooks/podcast-transcript-drive.md`），前提是 JP-56 的共用雲端硬碟、Drive API 與 VM `drive` scope 都已完成；下列 Apps file_uri 檢查只適用舊 `apps_connector` 預設。服務帳號模式同樣先以獲准測試檔做 create→同 ID update→raw bytes 讀回，任一具名停止代碼出現就停。舊模式：只讀快取 folder `1ltyzc0kflbXpT1b-7QyjGjf63-IfLfUQ` 的 title/parent、完整 listing、重名、metadata/raw readback，列 EP71/EP72 現存四件組。唯讀看原生 Apps schema 是否支援 `upload_file`／`update_file` 的正式機 local absolute file_uri；不開 model turn。唯讀不能證明寫入能力，須查既有同 host、同授權真寫入收據；沒有就標待證。批准部署後、啟 timer 前，以該階段明確涵蓋的無秘密測試檔做 create→同 ID update→raw bytes 讀回才可驗真能力；未含這項測試權限或不支援就停，不能靠 fake 放行。測試檔留存原 ID、不改分享。
6. **timer/競爭 writer**：唯讀 `systemctl --user list-timers --all`、`list-unit-files`、逐個 show/cat（只擷取安全欄位）。核 `jcv-podcast-postrecord.timer` 的 enabled/active/next、effective ExecStart/pins，舊 relay 是否現役、逐字稿新 timer 是否已存在。既有 postrecord 若會寫 Notion，不能假設每日 Drive 新線已取代它；有衝突就停並由部署 owner 先釐清既有權限，不順手啟停舊線。本票不啟用舊 postrecord、不改 notion_append_enabled。
7. **lock/state**：production tick、producer/receiver flock、實際 `state_root/worker.lock` 的存在、inode、持有者 PID／start time、子程序與 cgroup；舊 postrecord-jobs、transcript-drive state/attempts 與各 stage 次數、上次錯誤。production lock 以 PID 啟動時間與 lock mtime 判斷 liveness，不能字串比時間、只看檔案存在或 PID 號。LIVE 等自然結束；DEAD/reused/unknown 保留交既有恢復 owner，不刪 inode、不清 state、不重設額度。
8. **外部閉包／資源**：在真正式 root 跑現有 closure 及各 lane verify-only，辨認 managed external inputs（registry、產業地圖產物等）的當下存在與實際 SHA。隔離 placeholder 不是真資料。任何 formal.unshipped／missing／unresolved／hash drift 就停，不補一個目前 SHA 蒙混。核 disk 可容模型、兩集 audio、備份與 rollback；核 RAM/CPU／工作窗口，不能把 6h service timeout 當成功 SLA。

原生唯讀命令需由部署 owner 在正式帳號內跑；不貼可在開發機誤執行的 SSH 指令，也不把含秘密的 `Environment` 全文回傳。

## 批准後的安裝順序：每步有收據才往下

這張包沒有新 native controller。沿 JP-8／JP-14 的備份→排空→原子換檔→pin→驗證契約，由部署 owner 逐步執行；**不能直接跑舊 v3/v4 controller**，它們固定 465 筆、舊 target/config、禁止 config/unit 安裝，也不能遷移舊 attempt。下列是本次人工操作順序，沒有委任工具自動套舊票。

1. 定本次全新 attempt（批准後首次執行才建立），記完整本票提交 SHA、source/base/manifest/seal SHA 與批准範圍；先驗 seal 每個 artifact，stage 解到全新目錄，逐檔核 SHA，取得正式前置唯讀收據。任何 before 不符先停；不消耗／重置舊 v3 安裝次數。
2. **備份先完成**：在正式機的既有 deploy-backups 根下建該 attempt，記 Git HEAD、完整 runtime/manifest、host config、release.json、所有 pin、有效 units/drop-ins/enable links 的 bytes/mode/uid/gid/存在或不存在，與 timers enabled/active/next 的原狀。還原包與 blob 重讀驗 SHA；備份含 config 留正式機，不搬回、不輸出內容。記業務保護快照但不將業務資料納入程式 rollback。建立受限 write-set：9 個 runtime 差異檔、host config、release 紀錄、實際 pin consumers、2 個新 units 及 timer enable link；其餘寫入一律不允許。
3. **設定只合併片段**：在正式機 staging 讀原 `.podcast-local.json`，新增唯一 `postrecord_drive`；若已存在則先對帳，不覆蓋。填 `python`、`model`、全部 `model_files`、Git tree 外 `state_root=/home/chenkuichen/.local/state/jcv-podcast/transcript-drive`、`backend=service_account` 與本人建好的共用雲端硬碟 cache_folder_id（JP-57；不得沿用舊 My Drive 資料夾）、first_auto_episode=71、max_audio_bytes=268435456。初始 enabled=false。除該 key 外，解析後逐 key 比原設定相同；保留 recordingNotionWriter=claude-app、舊 postrecord 及所有 lane/路由。先產配置候選與 SHA，不能把範例整份 cp 過去。
4. **排空**：只 stop 原本 active 的 Podcast timers，阻止新觸發，不 stop/kill service，不 disable 所有 timers。輪詢 active/activating/deactivating、MainPID/ControlPID、子程序、兩把 advisory lock 與 production liveness；忙就等，不以 timeout 判空。30 分鐘仍未排空且未換檔，核完整 before 與業務快照後僅恢復本次停的原 active 集合；有未知/drift 保持停止並交原 owner。原先 inactive 六 timer 不因這票順手 start。
5. 排空後沿既有 producer/receiver advisory locks 取得互斥，額外確定實際 `state_root/worker.lock` 的 inode、持鎖 PID／啟動時間及所有繼承鎖的 ASR 子程序均已排空；寫前再次核 before。只將差異檔以同目錄 temporary＋fsync＋rename＋directory fsync 換入，既存 mode 保留、新 source/unit 0644；manifest 最後換。不要 full tar 解壓正式 root，不改 Git HEAD，不改業務資料。
6. 原子裝入合併 config 候選，將所有有效消費端的 manifest/config pins 同步為實際新 SHA，保留其餘文字與 mode；兩個新 units 裝到使用者 unit 目錄，尚不 enable/start。release 紀錄保留原版追溯欄位，新增本次 package provenance 與 manifest/config SHA，不冒稱完整 release HEAD。`daemon-reload`，核 effective pins/paths，確認沒有 drop-in 覆蓋。內部 release 格式若拒絕混合版 provenance，停止並回退，不隨意偽裝完整 release。
7. **啟用前驗證**：逐筆重算 470 筆＋manifest，確認 462 筆保留、0 額外變更；核真 root closure、5 個 lane verify-only、receiver verify-only、unit syntax/calendar、所有 pin 消費端和業務保護前後比對。receiver verify-only 仍需原生 metadata；不在開發假裝通過。先以 enabled=false 設定驗原系統，再把片段 enabled=true、重新原子寫及重算全部 config pins。此時以 worker `verify_runtime(repo,target='drive')`、`settings_check` 的唯讀函式核真模型/來源/host，不呼叫 main/tick（disabled 階段預期回 POSTRECORD_NOT_CONFIGURED）。
8. Drive 真能力與前置 gates 都通過後，釋放互斥；只對新 `jcv-podcast-transcript-drive.timer` 做 enable/start，不 start service、不手動 --tick。恢復本次停的原 active 集合；原本 inactive/disabled 的維持原狀。讀回 enabled/active/NextElapse、installed timer bytes、05:00 Asia/Taipei、Persistent=false；若已過當日 05:00，下一次是次日，沒有 catch-up。任何錯誤先停止新觸發，依下節處理，不能再試 install/清 error。

手動原子換檔仍需逐項記錄 planned-before/planned-after、開始換檔與 exit；沒有紀錄就不算可復原。需要自動控制器時，必須先讓既有 owner 擴充並隔離驗過本次 config/unit write-set，不能直接改舊固定 controller 常數後執行。

## 回退與失敗分流

- 未開始換檔：保留錯誤和本次 attempt；核備份、before 全檔/pins/unit/業務快照、實際 lock/service idle 及原 active 集合全部相同，才允許一次受控恢復本次停止的 timers。不得以新 v4 的 resume-unchanged 呼叫舊 v3 現場；不能把恢復舊排程當新部署成功。
- 已開始換檔：先停新 timer 及本次恢復的原 timers 新觸發，讓現有服務／ASR child 自然結束；service timeout 若自行 kill 也留實際 exit/錯誤，不清鎖。重新排空並核實際 `state_root/worker.lock` 的 inode、持鎖 PID／啟動時間及繼承鎖子程序已結束，取既有作業互斥後，逐檔只接受 before 或本次 planned-after 兩種 SHA/mode，外來 drift 拒絕覆蓋。
- 用同一次備份原子恢復原 runtime 檔、manifest、host config、全部 pin、release 記錄及兩個新 unit 的原存在狀態。原本沒有的新增檔，只有目前等於本次 planned-after 才移除；原有 unit/drop-in/link 依備份還原，不能批次覆寫所有 units。移除本次新 enable link、daemon-reload，再驗完整 before manifest/closure/有效 pins/5 lane/receiver verify-only/業務保護快照。通過才恢復原 active 集合並驗 enabled/active/next；未知／失敗保持停止，交原 owner，不換 attempt 重裝。
- 保留 transcript-drive 的全部 state/audio/log/intent/retry/receipt、已花 stage 額度與 Drive 部分／完整交件。程式回退不刪或改 Drive 檔、不寫 Notion、不改 registry/ep/data。後續未知結果沿同 ID／同 bytes 對帳；不因回退而自動重交。
- 回退目標是當次部署前核實的 2f7 窄基底＋現場最新 config/pins/units 狀態，不是 5ab3、不拿 Git HEAD 做 checkout/reset。開發 feed 本票沒切換，所以沒有對開發 runtime 執行回退的理由。

## 第一次自然執行如何驗收

**逐字稿**：在批准部署、啟用後的第一個自然 05:00，保存 timer LastTrigger、service InvocationID/開始/結束/exit/資源，對上本機 attempt/status 時間。觀察開始不等於交件成功；6h 到時仍未完成須據實失敗。若變更時間，以受驗包參數為準。本票 calendar 實算的下一次是 2026-11-15 05:00，但不是部署承諾。

- 正式 Firstory 上架音檔→正式本機 pinned large-v3→非空 SRT→每集尾差嚴格小於 60 秒→四件 Drive raw bytes/SHA/metadata fresh readback，同資料夾 transcript-status.json 對應結果。開發機不可提供 SRT／audio／搬輸出代跑；保守 meta 的 production_independent=false 不手改成 true，另附正式獨立執行收據。
- EP71／EP72 若未有合格四件組，從 first_auto_episode=71 連續掃描，由 RSS 即使 registry 缺項也能發現；預期兩集各 `epNN-audio.srt`、`epNN-correction-input.txt` 及兩份 `.meta.json`，共八件，加固定 status。先前已合格的應顯示「已有」，不重下載／ASR／上傳；下一個自然日需再次驗這點。
- 無音檔顯示「沒音檔」；provider／模型／pin／重名／部分未知交件／尾差錯誤顯示「失敗」並留原文，不能算補件完成。已上架由工單引用 JP-34 RSS 收據支持，本票沒有重新連 Firstory 驗證；現場須唯讀刷新，不修改 registry。只交未人工聽校機器初稿，不等於本人採用或 Notion 已更新。

**週五 feed**：下一個自然週五窗口是 2026-11-20。先取得開發 feed owner 的修正版 source/依賴清單/units/pins 切換收據；沒有就將本項列待驗，正式部署不能補這個前提。依實際 timer calendar 觀測 15:35／18:40 等既有窗口，不手動造一個 published 變更當自然證據。

- 真實同集 Friday brief 建立後，前一個週三集若晚翻 published，必須只接受該 status 單欄變更；保留 brief 原始 pin，snapshot/transport/packet 綁目前 registry 的真 bytes/SHA，完整交出 feed packet 並有真正上傳/readback收據，不能整窗 STOP。若自然日沒發生晚翻事件，照實記「正常放料已觀察，晚翻分支未自然命中」，不造 registry。
- 日期、持倉、另一集、空白、bytes／SHA、其他來源變動仍拒絕；本票隔離正負測試覆蓋這些 guard，不在正式／開發 registry 注入負例。
- feed 生產、Drive 上傳、正式收件、Claude app 寫頁、可錄與本人錄音各自驗收。週五正常放料不代證逐字稿自然日，反之亦然。

## 本票已驗與尚未證明

已驗：固定 Git blobs、3/5/462 逐筆差異、manifest-only 471 檔安全解包及 SHA、五 lane 載入／verify-only、依賴閉包、29 項逐字稿離線測試、2 項窄 reader＋packet 原件串接測試、9 項封包與暫存邊界測試、7 檔語法檢查與 systemd calendar。修正版整輪由 Assistant 在 worker 沙箱外執行 `RUN-FINAL-CHECKS.sh`，使用 `TMPDIR=/var/tmp/jp37-20261114`，exit 0；新收據為 `receipts/*-r3-accepted.*`，執行者、受測程式 commit 與逐檔指紋見 `receipts/r3-accepted-provenance.json`。本 worker 只讀回核結果與 SHA，沒有冒稱親跑。

第二輪提出的測試子程序回落 `/tmp` 已修正：兩個子程序都強制 `tempfile.tempdir`，不可寫就停止；第九項 regression 用真正子程序與受限替代目錄驗證，不碰 `/tmp`。worker 另親跑真實唯讀 `/var/tmp` 負例，確認原路徑 errno 30、沒有回落。兩輪舊 finding、舊成功收據及失敗原件保留；Assistant 已追加第三輪，最終放行須由該輪原報告與 Herdr reviewed 紀錄核實，不能由本段文字代證。

測試 ASR/Drive/metadata 是 fake；只有檔案、hash、模組載入與隔離 stage/state/retry 是本輪真實執行。registry／產業地圖 managed input 用合成 placeholder 供 resolver 分類，沒有證明正式動態內容可用。

尚未證明：今日正式版/pins/權限、large-v3 模型與套件、正式 Apps 真寫入、原 postrecord timer 競爭、native systemd/lock/rollback、第一個 05:00 交件、EP71/72 正式補件、開發 feed 切換與 11/20 自然晚翻、Notion／通知／本人採用／錄音發布。本票不得因 Ready 或 release 合併移除這些待驗。
