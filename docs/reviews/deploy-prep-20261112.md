# 2026-11-12 部署前準備：EP72 新版與回退草案

部署前調查已完成，版本差異、檢查結果、部署與回退草案已整理；目前還不能把整個新版視為可直接執行的部署包。本人現在不用動手，等決定部署後，再由部署負責人依下列缺項封定操作包。

本報告只在開發機讀 Git 與既有本機收據，沒有連正式機、安裝、同步、更新設定或寫入業務資料。以下「現裝」指最近收據所記的版本，**不是本輪即時查驗**。runtime 是排程實際載入的程式集合；manifest 是列出這些檔案與雜湊的封條；pin 是消費端預期的固定雜湊，用來拒絕來源或設定漂移。SHA 是檔案或 Git 版本的指紋。

## 1. 結論與部署選項

- 正式 runtime 已於 11 月 8 日升到 `2f7dde62`，不是仍停在 `5ab3e9ff`。正式 Git HEAD 刻意保留另一個值，不能拿 HEAD 判斷現裝 runtime。
- 目標 `a7a5467f` 的開發工作樹閉包檢查通過；也就是靜態追到的執行依賴都有交齊。隔離安裝測試與預檢測試通過，但未證明正式機含真實資料時的閉包或 EP72 可錄。
- 整體升版包含 #118、#119、#120、#121 的額外變更。建議 EP72 錄音前優先評估**以現裝 `2f7dde62` 為底，只移植 #123 與 #127 預檢改動並重封 manifest 的窄版**；它尚無 commit，也沒有建包或驗收，須另張工程票完成，不能現在直接部署。
- #125 的同日 prepare STOP 續跑屬於**開發機 drive-feed**，即交原料給 app 的那條排程；只升正式機不會得到此功能。若要它生效，另依開發端 installer 切換 immutable source，不能裝到正式機，也不能用升版重設舊 intent／額度。
- 若本人選完整 `a7a5467f`，應接受下列額外 runtime 範圍並完成新的 controller 封版與驗收；controller 是備份、停排程、安裝與回退的既有控制工具。舊 controller 固定舊版本與日期，**不能原樣重跑**。這張只交計畫，不改工具。
- 若選週五手改設定，仍須核 EP72 最新完整收件與真實本人收據、同步兩處 config pin，再驗回。這是現裝舊版的單集替代，不會補上自動選路或新版 stale 診斷。部署與手改都尚未執行。

## 2. 最近收據記錄的現裝版本

| 項目 | 已查到的值與證據界線 |
| --- | --- |
| 正式 runtime release | `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`；11/8 `execution-result.json` 記 deployed，`tonight-native-closeout.json` 記 `PASS_READONLY_CLOSEOUT`／`DEPLOYED_VERIFIED`。 |
| 正式執行根目錄 | `/home/chenkuichen/app/jcv-podcast`；是原根目錄逐檔原子更新，沒有證據顯示使用 releases symlink。 |
| 正式 Git HEAD | `05e80e06458efb78c07e17915358c9bf1606d606`；11/8 部署及 11/12 00:35 EP71 第四輪收尾均保留。 |
| 現裝 manifest | `ae2d1ed68d8f706e2bb7718d4e3a02616308adbceda356a03698acc73ccea8e4`，465 筆；EP71 第三、四輪未改 source manifest。 |
| 最新正式 config | 第四輪 `5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5`；候選指 `ep71/r5`，本人依賴仍指 `ep71/owner-dependency.json`。兩處 config pin 皆驗回相符。 |
| pin 位置 | `~/.config/systemd/user/jcv-podcast@.service.d/runtime-pin.conf` 與 `~/.config/jcv-podcast/drive-receive-pins.env`；各含 manifest/config pin。不讀取或搬移主機秘密。 |
| 開發 drive-feed | 既有 EP71 診斷／第二輪記 source `6f468eac1f3a4c5a3b211354252c95de7e700b7f`；路徑 `~/.local/share/jcv-podcast/drive-feed/releases/<該完整 SHA>/`。正式機只有 drive-receive，沒有此 feed。 |
| 記憶中的 5ab3＋補丁 | 11/4 maintenance 記 baseline `5ab3e9ff9f8543238bd1729df225ffcca2f6fb37`、patch `edcfbbeaf61a6de9ff0c611cccfdf39143df40fe1ff010ec8dd9d1ac2214b0ad`；11/8 release 收據保留它作歷史欄位，不能將它當現裝 release。 |
| 現在仍未知 | 11/12 00:35 以後是否又部署／改 config、EP72 是否已註冊與收齊稿件、本人依賴收據與正在執行的 tick。依本票禁連線，留待獲准部署時讀 native metadata、release/pins、原件與程序狀態。 |

本輪另外從既有 `controller/runtime.tar.gz` 逐檔讀 bytes：465 個 runtime 檔加 manifest，共 466 個檔案，全部等於 Git `2f7dde62`，零差異；該 Git manifest 的 SHA 也正好是上述 `ae2d…`。所以可用 `2f7dde62` 作完整差異基準，而不是猜測一組「5ab3＋未知 dirty 補丁」。這仍是本機歷史包驗證，不替代正式機當下逐檔讀回。

Git 已確認祖先關係：`5ab3e9ff → 2f7dde62 → 6f468eac → a7a5467f`。其中 `6f468eac` 是較新的開發 feed source，也是目標分支的祖先；它不是正式機現裝版本。

## 3. 完整差異與閉包

### 3.1 正式 manifest 的全部變動

`git diff 2f7dde62 a7a5467f` 共 **73 個檔案，4,822 行新增／278 行刪除**。manifest 仍為 465 筆，新增 0、移除 0、改 SHA 7 筆；其餘 458 筆完全相同。以下七筆是正式 manifest 安裝會帶入的完整變動集合，另外還要替換 manifest 本身。

| runtime 檔案 | 內容／是否屬三修正 |
| --- | --- |
| `podcast/tools/podcast-recording-preflight.mjs` | #123 辨識 stale、保留完整輪並驗自審原件；#127 自動選當集與忽略別集 config。屬本次預檢目的。 |
| `package.json` | #118 加 `fixed-units.test.py` 到 CI 指令。額外範圍。 |
| `podcast/tools/episode-types.json` | #118 週三／週五固定單元與段落證據規則。額外範圍。 |
| `podcast/tools/lib/episode-contract.mjs` | #118 驗固定單元設定結構。額外範圍。 |
| `podcast/tools/lib/drive-session/card-materials.mjs` | #118 有上週台股大小事卡片原件時，不再把 event register 當同等必備。額外範圍。 |
| `podcast/tools/lib/drive-session/formal-reader.py` | #118 週五允許缺 research brief／引用，加入固定單元、持倉等材料及 absent anchor 查核。額外範圍。 |
| `podcast/tools/lib/lane-health-watch.mjs` | #118 週五研究期限由 19:35 提前至 16:00。額外範圍；是否被正式已裝 service 呼叫須另核 effective unit。 |

完整目標 manifest SHA：`76cbd18d22d678ceaae4d104ca59a246ce98e2649f3449d87687db22dd0ff242`。預檢檔本身 SHA：`35645c6eb58c6d879b07b2392448575c9fc109e40840906a3e4ac434593fd2da`。

### 3.2 非正式 manifest 的改動與分流

第一父系歷史只有下列七個合併點，沒有把它們混稱三個小修：

| 版本／PR | 現裝以後多出的範圍 | 部署判斷 |
| --- | --- | --- |
| `a9a70e04`／#118 | 固定單元規則、Friday 分批 feed、備料與等待策略、mirror 時段、formal-reader、健康期限及測試。 | 有六筆正式 runtime 變動，另外影響 feed／method；錄音前完整升版必須加驗。 |
| `6f468eac`／#119 | margin 原料上傳與 pending failure 行為。 | 已是開發 feed 的收據版本；正式 manifest 安裝不會自動切換 mirror／feed service。 |
| `cfcc93f7`／#120 | 11/8 本人補充規則、desktop-writer 0.9.0、method、固定單元 app 工具及裁示紀錄。 | 是較早的本人規則更新，不是 JP-1；不因正式 runtime 部署就代表 Drive method／app 已更新。 |
| `b5f2881e`／#121 | `podcast-episode` 緊急入口、候選診斷與 emergency recording-ready 工具。 | 額外 fallback 能力；兩支新工具不在正式 465 筆 manifest，不能宣稱本次 runtime 包已裝到。 |
| `29615a5b`／#123 | app 候選 stale／原件驗證、fixture、CI 與文件。 | 預檢修正。 |
| `27018a35`／#125 | `drive-cycle.py` 同日 prepare STOP 有界續跑及測試／runbook。 | 開發 feed 專屬；不是正式 manifest 的缺檔。 |
| `a7a5467f`／#127 | 當集自動選路、別集 config 註記、缺本人收據問句及測試。 | 預檢修正。 |

以現用開發 feed `6f468eac` 對目標逐一比較 installer 的 29 個 `FILES`，只有 `podcast/tools/drive-cycle.py` 不同。installer 另攜帶固定 Git blob 的圖卡模板，閉包檢查的 29 是入口來源數，不代表整個安裝目錄只有 29 檔。不要因它沒進正式 manifest 就把它硬塞進去；兩端有各自的封條與用途。

JP-1 本機 ref `origin/task/1-herdr-m5-podcast-episode`=`f83cdd51` 不是 `a7a5467f` 的祖先；相對 merge-base 的變更是 AGENTS、CLAUDE 與 skill 三檔，沒有進本次目標。未 fetch 遠端，不保證遠端目前分支沒再變。

**未驗的額外範圍：** 本輪沒有重跑 #118/#119 完整 Friday、mirror 或真實上傳驗收，也沒有執行 #120 method 更新或 #121 緊急製稿。已合併不等於這次正式環境驗過。窄版應只把 #123/#127 預檢程式與必要測試、該筆 manifest SHA 移植到 `2f7dde62`；不可直接 cherry-pick 後沿用在新基底會衝突或帶錯 hash 的 manifest，也不能宣稱已有窄版 SHA。開發 #125 則另從已安裝 `6f468eac` 核單檔差異、installer 與原 STOP 額度後處理。

### 3.3 本輪實跑結果

```text
python3 /home/chenkuichen/.config/jcv-development/shared-context.py check
PASS；revision=128；stateSha256=3172606cc9bee8933c39ceccfc5a714b60b6b8bd4f307e88f3e43671177eff2e

python3 deploy/check-runtime-closure.py
exit=0；status=PASS；formal files=465；feed FILES=29
formal/feed missing=[]；unshipped=[]；unresolved_code=[]；hash_mismatches=[]

python3 podcast/tools/runtime-manifest.test.py
exit=0；Ran 3 tests；OK

node --test podcast/tools/podcast-recording-preflight.test.mjs \
  podcast/tools/podcast-recording-preflight.app-candidate.test.mjs \
  podcast/tools/podcast-recording-preflight.auto-inputs.test.mjs
exit=0；tests=52；pass=52；fail=0
```

runtime 測試在臨時根目錄，使用合成設定與 registry，驗五個 lane 的 verify-only、模組載入及 feed 入口；不讀真主機設定，也不代表 native receiver／Drive／Notion 通過。預檢測試亦用隔離 fixture，不是正式 EP72 候選。測試沒有修改本工作樹的 `podcast/data` 或集數資料。沒有跑會注入歷史 ep/data 負例的全域 suite；本票只改文件，沒有用全套綠燈宣稱內容完成。

[runtime pins runbook](../runbooks/podcast-release-runtime-pins.md) 明記：若真環境存在 gitignored `podcast/data/industry-map/latest.json`，closure 可能報 `formal.unshipped`。本輪乾淨工作樹 PASS 不排除正式資料集合的負件；部署票必須在真根目錄重驗。若失敗就保留輸出並停下，下一張票修 producer／manifest／外部產物邊界，不刪資料、不臨時補 SHA 蒙混。

## 4. 部署步驟草案：獲准後才能執行

### 4.1 先封定操作包，不能照抄舊恢復命令

權威順序為 [收件部署 runbook](../runbooks/podcast-drive-receive-deploy.md)、[RESTORE](../ops/RESTORE.md)、現版 lane map，再參考 EP71 第三／四輪實際 pin 操作與 11/8 controller 的原子安裝／回退介面。

既有開發端參考 controller 位於 `/home/chenkuichen/app/jcv-podcast/.tmp/sat-deploy-r7-recover/controller/`。`controller.py` 的 `TARGET=2f7dde…`、`ATTEMPT=sat-2f7dde62-r7`，`recovery.py` 又限制 11/8 的恢復窗與舊備份。它不是接受任意 `--release-sha` 的正式 installer；**不能改命令參數就升到 a7，也不能拿這次回退去呼叫它**。本票未執行／修改此目錄。

後續部署票由原部署 owner 沿此工具封新的 attempt、target、before contract、manifest 包與 rollback，先在開發隔離環境證明安裝、未知狀態停止與正常回退。至少要解除舊日期／舊 config SHA／舊九門 EP68 等專用條件，改綁當次真實原件，不能偽造舊收據讓 gate 過。此處只列可核對的介面，`<新封版目錄>` 尚未存在：

```bash
# 以下均為未執行的草案；只有新操作包受審且本人授權後才可用。
python3 <新封版目錄>/controller.py preflight
python3 <新封版目錄>/controller.py backup --arg <本輪唯讀預檢收據.json>
python3 <新封版目錄>/controller.py quiesce
python3 <新封版目錄>/controller.py observe
# observe 必須回 DRAINED，才可繼續；仍忙就隔次觀測，不殺工作。
python3 <新封版目錄>/controller.py install
```

正式 source 目標固定 `a7a5467f116ce3ab38b0ecd4ba6fec1420d54ec4`；若選窄版，以上 SHA、manifest 及各項收據必須一起改成另票產生並驗過的完整 SHA，不能使用浮動分支名稱。

### 4.2 正式寫入前的觀測、備份與排空

1. 獲准連線後先做兩端 shared-context PASS／revision／SHA 比對、native 主機身分、磁碟與 Node executable。只沿既有 operator、該主機憑證與明確 project/account；本票沒有連線探測。
2. 讀 `~/.config/jcv-podcast/release.json`、兩處固定 pins、實際 source manifest 與每檔 SHA；before 若不再是本報告基準即重算差異，不能忽略漂移。保全 `.podcast-local.json` 原 bytes／mode 於正式機，不顯示內容或搬到開發機。
3. 新備份須含 465 筆 runtime、manifest、release 標記、config、受影響 units/drop-ins／enable links／pins 的原 bytes、mode、原本不存在的檔案清單，以及 timers enabled/active/next trigger。記 EP71/r5、EP72 已有原件及所有保護狀態的 SHA；備份不得還原業務內容來掩蓋失敗。新 attempt 路徑不能重用舊備份。
4. quiesce 是先停 timer 的新觸發、等現有 tick 自行結束。只暫停當下原 active 的 Podcast timers，**不 stop／kill service**。11/12 收據有六支 active：receive、postclose、recording-preflight、release、biaotai-preview、mainline-deadline；若現場多出別支就納入讀回與風險判斷，不批次 enable 所有範本。
5. 檢查 running／activating／deactivating services、MainPID／ControlPID、相關子程序、production lock holder。殘鎖看 liveness，即核 PID、程序啟動身分／時間與持有者是否還活著，不能只看鎖檔存在。`.production-tick.lock` 依 `lockHolderAlive`；producer／receiver 的 flock inode 保留，不 unlink。LIVE 就等；DEAD／未知身分交既有恢復契約處理，不能擅自刪鎖或把 PID 不存在當自動授權。
6. 比照 EP71 第三、四輪，在完全排空後取得原 producer／receiver advisory locks，寫前再核 before SHA。舊 controller 的 observation 不能代替這兩把鎖的互斥證據；新封版包必須明列其持有範圍與釋放方式。30 分鐘仍未排空，source 未改就恢復原 timer 狀態並停止；source 已改則保持停止新觸發、依回退流程排空，不能強殺。

### 4.3 安裝範圍、封條與雙 pin

1. 從核准完整 commit 的 manifest 打包 465 筆 source＋manifest，安裝前／後逐檔驗 SHA，保留檔案 mode。不得搬整個 checkout、歷史集數、config、credential、queue 或開發資料。既有流程保留正式 Git HEAD，不 `git checkout/reset` 正式工作樹。
2. **保留已裝 units 的差異。**11/8 刻意保留舊 `postclose.timer`（SHA `81b5acb1…`，沒有新加重試時段）及 `jcv-podcast@.service`（`71556e78…`，沒有新 lane-health hooks）。repo 的同名 source 與它們不同。本次預檢升版不順帶覆蓋、啟用 lane-health／postrecord、退休更多 unit，或增加 25 個 postclose retry slots。不能套 RESTORE 的萬用 `cp deploy/systemd-user-formal/*`。
3. 正式 config **預計完全不改**；新版會忽略 EP71 舊集路由，無需先改成猜測的 EP72/rN。讀當下 config bytes 算新 pin，預期仍為 `5db19995…`；若不同先查明，不以本報告值覆蓋現場設定。
4. 在同一排空窗口更新兩處 `PODCAST_VM_MANIFEST_SHA256=76cbd18d…` 與實際 `PODCAST_VM_CONFIG_SHA256`，保留 mode，原子寫入。正式用 host config pin，不改 manifest 內供臨時模式使用的 `configuration_sha256`。更新 release 記錄與當次備份指標，`daemon-reload` 後讀回 effective Environment／EnvironmentFile，核沒有其他 drop-in 覆蓋。
5. 不先恢復 timer，先完成下一節 verify-only。所有新封條／設定 pin 都通過才依 before 恢復原本 active 的 timer，再讀 enabled/active/NextElapse 與自然 journal。release timer 一恢復約 20 秒就可能跑，故所有檔案、pin、保護 hash 與回退包都要先備好。

### 4.4 開發 feed 的獨立步驟（若另獲准切換）

沿 [drive-feed-install](../../deploy/drive-feed-install.md) 的既有 installer，固定完整 SHA；本票**沒有執行**下面命令：

```bash
python3 deploy/install-drive-feed.py \
  --repository <含核准Git物件的開發repo絕對路徑> \
  --release-sha a7a5467f116ce3ab38b0ecd4ba6fec1420d54ec4 \
  --unit-output <本輪全新絕對路徑>/units
```

installer 會寫 immutable release 目錄，因此不是本票可做的「只讀預演」。後續須核既有 SHA256SUMS／source-manifest、生成 unit 的兩條 ExecStartPre、systemd 語法與舊狀態，等原 feed 自行結束後才切 service 指向；保留現用 `6f468eac…` 及回退 unit。#125 的 resume 仍需原 state SHA、同日 key、source pin、owner 與原累計額度，依 [prepare-resume runbook](../runbooks/podcast-drive-prepare-resume.md) 另行操作；新版安裝不授權自動重送、換日期／key／root 或清 STOP。

## 5. 部署後驗收與成功界線

### 5.1 先驗入口，暫不收稿或製作

使用**實際固定 consumer pins** 載入 shell；不可只現算現比、讓錯的固定 pin 被掩蓋。shell 帶的兩個值還要逐一比對 systemd effective Environment 與 receiver pins。以下五個 lane 每項都要 exit 0 且 JSON `ok:true`：

```bash
# cwd=/home/chenkuichen/app/jcv-podcast；環境已帶入核過的兩個固定 SHA。
node podcast/tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only recording-preflight
node podcast/tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only postclose
node podcast/tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only release
node podcast/tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only biaotai-preview
node podcast/tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only mainline-deadline
python3 podcast/tools/run-drive-receive-tick.py \
  --runtime-contract /home/chenkuichen/app/jcv-podcast/deploy/drive-candidate-runtime.production.json \
  --verify-only
```

Node 用 unit 既有 `/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node`，不能依 shell 偶然的 PATH。receiver 須 exit 0／`VERIFIED_ONLY`，無新 lock/state／Drive I/O。runtime closure checker 不在 465 筆正式安裝清單內；正式閉包驗證要沿新封版 controller 攜帶的受審 checker／policy 指向真根目錄，不能因該 CLI 沒裝就省略，也不能臨時把它寫進 source manifest。

### 5.2 EP72 自動選路

先在開發隔離驗收根目錄重跑正負案例，避免把假資料注入正式 data／ep 目錄。再於正式 11/12 或 11/13 真實時間、既有入口做一次有界檢查：

```bash
# cwd=/home/chenkuichen/app/jcv-podcast/podcast；同時沿用兩個既有通知停用旗標。
/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node tools/podcast-recording-preflight.mjs --no-notify
```

此 CLI **會寫該集 preflight/latest.json**，所以屬之後部署驗收的業務操作，不是本票已做的 verify-only。

| 驗收案例 | 必須看到的結果 |
| --- | --- |
| 真 registry／日期 | `episode=ep72`、`air_date=2026-11-13`；若仍是推算目標會有 `planned_episode=true`，不得說已完成正式 registry 登錄。集號不同就停查，不偽造時間。 |
| config 仍指 EP71/r5 及 EP71 owner 收據 | `notes` 兩項設定均列 `config 指別集已忽略（ep71 → ep72）`，不修改 config；改讀 EP72 固定候選根與 `ep72/owner-dependency.json`。 |
| 當集已收齊多輪 | 依數值選最大完整 `DELIVERED` revision，逐一驗口播稿、標題敘述、自審稿 SHA／bytes。較新 partial 不淘汰完整輪；最新完整輪壞掉不得回退舊輪來報成功。 |
| 同集明示舊輪 | 保留覆寫優先但回 `STALE_CANDIDATE`，列舊／新 revision；這不是「完全沒交稿」。 |
| EP72 本人收據不存在 | `owner_dependency=UNKNOWN`，`owner_asks` 有原持倉問句，整體 `OWNER_INPUT_REQUIRED`；先核既有本人對話再決定是否真的要問，不補造「沒有交易」。 |
| 真實同集同日 CONFIRMED 收據 | evidence 指向 EP72 原件、SHA 相符，不重問同題。有效 MISSING 沿收據問句；損壞／SHA 漂移交 Code，不把壞收據當缺本人回答。 |
| 只有完整候選，尚未正式採用 | `CANDIDATE_ONLY`／`canonical_gate=NOT_RUN`，整體可仍 exit 1／`CODE_ACTION_REQUIRED`；這是預期保守結果，不能為取得 exit 0 弱化 gate。 |

保存檢前後 config／原稿／來源／registry／錄音與發布狀態 SHA，確認只有預檢收據的預期寫入。只有依原流程完成同版交接與完整 `check-recording-ready` 才可標可錄；app 三稿不自動補齊舊 canonical 合約，#123 文件已列此缺口。Notion 仍僅由 Claude app 寫。通知送達、手機顯示、本人採用與錄音／發布各需各自真收據。

## 6. 回退方案

### 6.1 退回哪裡

本次升版的回退目標是**部署前那一刻的正式 `2f7dde62` runtime＋最新 config/pins/units**，不是 `5ab3e9ff`，也不是 Git HEAD `05e80e06`。

- 舊程式來源包：開發機 `/home/chenkuichen/app/jcv-podcast/.tmp/sat-deploy-r7-recover/controller/runtime.tar.gz`，本輪核對 466 檔與 `2f7dde62` 相同；包 SHA=`5e24109c1bbd41f0070abdc0db9a3fd1fd81c493a1d47e49a934ab194efa4876`。
- 正式執行路徑仍為 `/home/chenkuichen/app/jcv-podcast`，沒有可直接 `ln -s` 切回的舊 release 路徑。
- 舊部署紀錄的備份 `/home/chenkuichen/.local/state/jcv-podcast/deploy-backups/sat-2f7dde62-r7` 備的是**11/8 升版前**狀態；其恢復工具會退回更舊版本與 config。**不可當本次新版回退包使用**。
- 本次必須先新建 `/home/chenkuichen/.local/state/jcv-podcast/deploy-backups/<新attempt>/`，內含 current `2f7dde62` 與 EP71 第四輪以後的真實 config／pins／release 標記及 units。部署前確認 archive/inventory/blob SHA、mode、absence、恢復工具與正常回退測試都齊全；缺任一項就不能開始安裝。

### 6.2 退回指令草案與驗回

下列是既有 controller 的動作介面，**只適用未來重新封版、已綁本次新備份的操作包**；不是叫人執行 11/8 的 `rollback.sh`。現有 `request_rollback` 在已排空時會直接呼叫 `restore`，回傳可能已是 `ROLLED_BACK`，不能假定每次都先停在 `ROLLBACK_READY`。

```bash
python3 <新封版目錄>/controller.py rollback
python3 <新封版目錄>/controller.py status
```

先依實際回傳狀態分支，不串成無條件命令鏈：

- `ROLLBACK_DRAINING`：執行 `python3 <新封版目錄>/controller.py observe`；仍有 tick／holder 就繼續觀測，不強殺。
- `ROLLBACK_READY`：確認仍 idle，才執行 `python3 <新封版目錄>/controller.py restore`。
- `ROLLED_BACK`：已還原，不再等 `ROLLBACK_READY` 或重複 restore，直接核對還原收據與下列驗回項目。
- `ROLLBACK_FAILED`、未知或與封版 contract 不符的狀態：保存現場並停止，不重裝或盲重試。

**舊工具的已知順序與新包缺項：**現有 `restore` 在還原檔案後會先 `daemon-reload`、啟動原 timers，然後才做檔案／NEXT 讀回；它沒有「獨立 verify-only 完成前維持 timers 停止」的保護。因此，下面規劃的「還原 source/pins → timers 維持停止 → 五 lane／receiver verify-only → 恢復原排程」是**新封版包必須另行實作並驗收的行為變更**，不能由既有介面代證。本票只修正文義，沒有修改 controller；未證明該順序前，操作包不得當作具備此保護而放行部署。新包的狀態分支與驗收收據也要一起封定。

失敗或中斷先保存負件與未知外部 intent；停止新 timer 觸發、等工作結束。回退前逐檔核本次安裝後 SHA／受保護檔無外來漂移；若期間有人改 config 或其他消費者寫入就停交 owner，不能盲蓋。新封版回退必須以本輪 backup archive 原子恢復 source、manifest、config、雙 pins、release 標記、units/mode/links／absence；不可重跑 installer、`git reset` 或整樹覆回。

退回後逐檔驗 465 筆與 manifest=`ae2d…`，release=`2f7dde…`，config/pins 等於本次 before（若無新變動預期 `5db19995…`），Git HEAD 仍依 before。再跑五 lane／receiver verify-only，讀回 unit effective pins，恢復原 enabled/active，核固定 NEXT 與 release 週期。預檢回到舊版需要 EP72 人工路由的限制，不能稱自動選路仍生效。

保留本次新舊收據、preflight 失敗、drive-received／candidates／discovery、所有 lock inode、intent、EP71/r5、EP72 稿件、本人確認與錄音／發布事實；不隨 source 回退撤回業務內容、Drive 或 Notion。開發 feed 若也另行切換，回退只還原原 unit/drop-in 指向保留的 `6f468eac…`，先排空、不 stop 正在跑的 service，state/runs／額度與外部結果保留；不把已 resume 的 intent 當新嘗試。

## 7. 時程風險與建議窗口（Asia/Taipei）

以下依 repo 範本及本機 native 收據還原，不是 live `list-timers`。特別是正式 postclose 保留舊單位檔，不能把新版範本新增的重試算成已生效。

| 主機／工作 | 11/12（四）至 11/13（五）錄音前的碰撞點 |
| --- | --- |
| 正式 preflight | 週四 20:00；週五 09:30、12:30。需在週四 20:00 前完成才可讓首個自然檢查使用新版。 |
| 正式 postclose | 週四 18:30；週五 15:30、16:00、17:00、17:30、18:00。已裝舊 timer 沒有新版另加的 15:40/15:50 等重試；若之後另獲准換 unit，需重算。 |
| 正式 receive | 週五 13:35 起每五分鐘，至 20:55，21:00 起不再啟新收件。13:35 之後難找沒有 receiver 的長窗口。 |
| 正式 release／ledger | 全天週期，timer 啟動後約 20 秒首跑，後每五分鐘；會走日曆備料與圖卡 ledger 機械稽核／通知，即使內層 release `NOT_DUE` 也不能當整個 tick 無事。週五 20:00 起另進晚間 release／ledger 路徑，延伸到週六 02:00 前恢復窗。沒有找到獨立 ledger timer，不發明另一組時刻。 |
| 正式 biaotai-preview | 週五 16:10、16:40、17:10、17:40、18:10、18:25。 |
| 開發 drive-feed | 收據 pin 的週五 15:35 首批、18:40 補料；週四無自然 feed。每次可等資料／有外部 I/O，不能以「剛過觸發」推定已結束。 |
| 開發 mirror | MOPS 半小時；程式的自然 T86 收料截止 20:40，margin 截止 23:40。timer 後續觸發不表示 T86 仍收料。不是本票切換對象，不與正式服務混算。不得因本次準備就改它。 |
| 不應順帶開啟 | postrecord 收據為 disabled/inactive；lane-health 範本的每五分鐘也未由本次啟用。mainline-deadline 下一固定窗週六 00:05，已在本週五錄音之後；若錄音很晚仍須留意。 |

**建議：週四 11/12 14:00–16:00，且至少保留到 17:30 的回退餘裕。**這是預留兩小時操作與驗證、再留一個半小時回退緩衝的規劃值，不是實測升版工時。固定排程較少，但全天 release 仍要 quiesce。必須先完成窄版或完整操作包、獲授權且確認無製稿／錄音／活躍工作，才選窗；不能為趕窗口跳過阻點。

若該窗已錯過，下一候選為週五 08:00–09:00，保留到 09:30 preflight 前的恢復緩衝；到 09:00 仍未驗完就回退或維持停止新觸發並交代，不能拖到 12:30／13:35 收件開始。若操作包未備妥或本人不選升版，沿單集人工路由方案準備，避免 15:30 後 postclose＋feed＋receiver 交錯時首次升版。**本人實際錄音時刻未知**，未假定 18:30 一定能錄，也未替本人預約窗口。

## 8. 原件、重跑方式與未證明項

正式收據只讀自開發機，下列路徑均未執行其中的正式操作腳本：

- `/home/chenkuichen/app/jcv-podcast/.tmp/ep71-1111/prod-fix-result.md:161`（第三輪）、`:270`（第四輪），及同目錄 `r4-final-readback.json`、`r4-precheck.json`。
- `/home/chenkuichen/app/jcv-podcast/.tmp/sat-deploy-r7-recover/execution-result.json`、`tonight-native-closeout.json`、`summary.md`、`controller/runtime.tar.gz`。
- 同 controller 的 `controller.py:11` 固定版本、`:378` quiesce／observe、`:404` install、`:550` CLI；`recovery.py`／`restore.py` 僅讀原碼，不呼叫。
- `docs/runbooks/podcast-release-runtime-pins.md:33` 的真資料閉包負件；`docs/ops/RESTORE.md:141` 雙 pin 與 `:172` verify-only 界線。
- `podcast/tools/podcast-recording-preflight.mjs:78` 別集覆寫、`:99` 最新輪、`:122` 本人收據；`podcast/tools/run-podcast-release-job.mjs:134` 週期稽核鏈。

本輪可重跑的純 Git 查核：

```bash
git diff --name-status 2f7dde62532a54758a7dd4c31fc6d61fd06f42a7 a7a5467f116ce3ab38b0ecd4ba6fec1420d54ec4
git log --first-parent --oneline 2f7dde62..a7a5467f
git show 2f7dde62:deploy/vm-runtime-manifest.json
git show a7a5467f:deploy/vm-runtime-manifest.json
git merge-base --is-ancestor f83cdd51 a7a5467f
# 最後一條本輪 exit 1：本機 JP-1 ref 非目標的祖先，不是命令故障。
```

本輪指令輸出與 proof recipe 留在本工作樹 `.tmp/jp7-proof/`，不進 commit。codebase-memory 索引的 deploy/tools scope 為 excluded、generation 10/30，已改讀本工作樹原碼與 Git；沒有拿 graph 空結果宣稱不存在。

**尚未證明：**即時正式 release/config／程序狀態、含正式資料的完整閉包、新操作包與窄版正常安裝／回退、遠端 CI 本輪結果、開發 feed 切換／STOP 續跑、EP72 真候選與本人收據、正式預檢／可錄 gate、Notion／Drive／通知／手機、本人採用與錄音／發布。這些不是本報告完成即可代證的事項。

### 附錄：完整 Git 檔案差異（73 檔）

下表原樣保留 `git diff --name-status 2f7dde62 a7a5467f` 的全部結果；A 是新增，M 是修改。此清單是差異盤點，不是批准把全部檔案複製到正式機的清單。

```text
M	.claude/skills/podcast-episode/SKILL.md
M	.github/workflows/podcast-ci.yml
M	deploy/blocked-data-mirror.md
M	deploy/briefs/podcast-drive-feed.md
M	deploy/drive-feed-install.md
M	deploy/install-drive-feed.py
M	deploy/systemd-user/jcv-podcast-blocked-data-mirror.timer
M	deploy/systemd-user/jcv-podcast-drive-feed.service
M	deploy/systemd-user/jcv-podcast-drive-feed.timer
M	deploy/vm-runtime-manifest.json
A	docs/reviews/JP-3-recording-preflight.md
A	docs/reviews/JP-6-recording-preflight.md
A	docs/runbooks/podcast-drive-prepare-resume.md
M	docs/runbooks/podcast-drive-recurring-flow.md
M	package.json
A	podcast/app-tools/check-fixed-units/README.md
A	podcast/app-tools/check-fixed-units/SHA256SUMS
A	podcast/app-tools/check-fixed-units/check-fixed-units-v1.0.0.py
A	podcast/app-tools/check-fixed-units/check-fixed-units-v1.0.1.py
M	podcast/decisions/owner-rulings.jsonl
M	podcast/method/app-card-rules.md
M	podcast/method/app-writing-rules.md
M	podcast/method/delivery-contract.md
M	podcast/method/source-manifest.json
A	podcast/review/friday-flow-2026-11-06/README.md
M	podcast/skills/desktop-writer/SKILL.md
M	podcast/tools/blocked-data-mirror.py
A	podcast/tools/bridge-exec.test.mjs
M	podcast/tools/check-desktop-writer-sources.test.py
A	podcast/tools/check-emergency-recording-ready.mjs
A	podcast/tools/check-emergency-recording-ready.test.mjs
M	podcast/tools/ci-workflow-shape.test.mjs
M	podcast/tools/dev-channel-tools.test.py
A	podcast/tools/diagnose-emergency-candidate.mjs
A	podcast/tools/diagnose-emergency-candidate.test.mjs
M	podcast/tools/drive-agent-route.test.py
M	podcast/tools/drive-cycle.py
M	podcast/tools/drive-cycle.test.py
M	podcast/tools/drive-session.test.mjs
M	podcast/tools/episode-types.json
A	podcast/tools/fixed-units.test.py
A	podcast/tools/fixtures/fixed-units/ep68-r3.md
A	podcast/tools/fixtures/fixed-units/ep69-r2.md
A	podcast/tools/fixtures/fixed-units/ep70-r4.md
A	podcast/tools/fixtures/fixed-units/provenance.json
A	podcast/tools/fixtures/friday-flow/MI_MARGN-20261105.json
A	podcast/tools/fixtures/friday-flow/MI_MARGN-20261105.json.meta.json
A	podcast/tools/fixtures/recording-preflight/README.md
A	podcast/tools/fixtures/recording-preflight/ep71-r1-delivery-state.json
A	podcast/tools/fixtures/recording-preflight/ep71-r5-delivery-state.json
A	podcast/tools/friday-flow.test.py
M	podcast/tools/install-drive-feed.test.py
M	podcast/tools/lane-health-watch.test.mjs
M	podcast/tools/lib/drive-session/bridge-exec.mjs
M	podcast/tools/lib/drive-session/card-materials.mjs
M	podcast/tools/lib/drive-session/formal-reader.py
M	podcast/tools/lib/drive-session/formal-reader.test.py
M	podcast/tools/lib/episode-contract.mjs
M	podcast/tools/lib/episode-contract.test.mjs
M	podcast/tools/lib/friday-release-route.test.mjs
M	podcast/tools/lib/lane-health-watch.mjs
M	podcast/tools/lib/previous-friday.test.mjs
A	podcast/tools/package-fixed-units.py
A	podcast/tools/podcast-recording-preflight.app-candidate.test.mjs
A	podcast/tools/podcast-recording-preflight.auto-inputs.test.mjs
M	podcast/tools/podcast-recording-preflight.mjs
M	podcast/tools/podcast-recording-preflight.test.mjs
M	podcast/tools/prepare-drive-session.mjs
M	podcast/tools/previous-friday-inventory.json
M	podcast/tools/read-drive-formal-inputs.mjs
M	podcast/tools/read-drive-formal-inputs.test.mjs
M	podcast/tools/wait-drive-session.py
M	podcast/tools/wait-drive-session.test.py
```
