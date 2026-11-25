# JP-78：錄音預檢為什麼每次都報失敗

**結論：預檢不可能成功，原因有三個，現在都修了；要部署才會生效。**

1. 排程太早。預檢在前一晚 20:00、當日 09:30、12:30 跑，候選稿多半當天下午 16 點以後才交，正式機 13:35 才開始收，所以每次都看不到稿。
2. 第 1 條要的收據（`owner-dependency.json`，記「本人要回答的事已確認」）沒有任何程式產生，所以永遠是 UNKNOWN。
3. 就算前兩條都補齊，程式在收到完整稿之後還會固定再加一條「尚待同版交接」，所以永遠到不了 READY。這是查的時候另外發現的。

修完之後：收稿到期（錄音日 18:30）前沒有稿，回 `NOT_DUE`（還沒到時間）、exit 0、不通知；到期後三稿齊全回 `READY`；到期後還缺稿照樣失敗並通知。`READY` 只表示「收到了、預檢項目齊」，不代表可錄。

**部署要注意一件事：** 只部署舊封包 d561f472（JP-58）會更吵。那版預檢會把缺收據變成「問本人持倉」，每集推一次手機（第 4 節有實跑）。建議本票跟下次部署一起上；要不要因此改部署順序，由本人決定。

## 1. 查證

行號：預檢程式的舊版以基底 `341463f0` 為準，正式機現裝以 `2f7dde62` 為準，其餘是本分支。沒有連正式機。

### 1.1 預檢該什麼時候跑

| 事實 | 出處 |
| --- | --- |
| 舊排程是週二、週四 20:00，週三、週五 09:30、12:30；正式機現裝同一份 | `deploy/systemd-user-formal/jcv-podcast-recording-preflight.timer:8-13`（`341463f0` 與 `2f7dde62` 相同） |
| 正式機收稿是週三、週五 13:35 到 20:55，每 5 分鐘；21:00 起不收 | `deploy/systemd-user-formal/jcv-podcast-drive-receive.timer:8-9`、`deploy/drive-candidate-runtime.production.json:15`、`podcast/tools/run-drive-receive-tick.py:29`、`:94` |
| 寫稿原料週三、週五 15:35 才放進 Drive | `deploy/systemd-user/jcv-podcast-drive-feed.timer:6-7` |
| 週五「本人通常 16:30–17:00 錄音」；實際錄音時刻沒有固定紀錄 | `podcast/tools/prepare-drive-session.mjs:306`、`docs/reviews/deploy-prep-20261112.md:242` |
| 「三稿候選收件」已有 18:30 的截止時點 | `podcast/tools/lib/lane-health-watch.mjs:167` |
| 但 11/2 快照裡正式機沒有安裝 lane-health，所以預檢是到期後唯一會喊「缺稿」的排程（本票沒有重驗現況） | `docs/runbooks/podcast-writer-led-codex70.md:132` |

實際交件時間（2026-11-25 唯讀查 Drive outbox 的 `delivery.json` 建立時間，台北；不是正式機收到的時間）：

| 集 | 播出日 | 第一份完整交件 | 最後一份 |
| --- | --- | --- | --- |
| EP69 | 11/04（三） | 19:13 | 19:47 |
| EP70 | 11/06（五） | 17:09 | 18:52 |
| EP71 | 11/11（三） | 16:43 | 18:19 |
| EP72 | 11/13（五） | 16:38 | 16:48 |
| EP73 | 11/18（三） | 00:47（前夜版）；當天 15:11 | 19:18 |
| EP74 | 11/20（五） | 16:24 | 17:28 |

結論：六集裡五集在 18:30 前交出第一份完整稿，只有 EP69 晚到 19:13。當天 12:30 之前的預檢只看得到 EP73 的前夜版，而且正式機那時還沒開始收。所以判準用既有的 18:30，不另造時刻。排程訂兩次：

- **18:52**：收稿一輪最多跑 20 分鐘（`deploy/systemd-user-formal/jcv-podcast-drive-receive.service:13`），18:30 那輪最晚 18:50 結束，所以 18:30 前交的稿這時通常收完了。例外有兩種：更早一輪跑很久、把 18:30 那輪擠掉；或撞到 production lock 回 `BUSY`（`run-drive-receive-tick.py:175`）。這時 18:52 會誤報一次，21:20 轉 `READY`。
- **21:20**：最後一輪收稿 20:55，最晚 21:15 結束，之後才是當天的最後結果。18:52 缺稿、後來補到的，這次會轉 `READY`。

取捨：週五本人常在 18:30 前就錄了。那時本人正在 Claude app 看著稿，程式再喊沒有幫助；提早到 16–17 點反而會在稿還沒寫完時誤報。前一晚與上午的磁碟預警也一起移到 18:52；會因磁碟停下的圖卡排程已由 G15 退休。

### 1.2 第 1 條收據該由誰產生

**現行流程沒有產生者，這條不再適用為必要條件。**

| 事實 | 出處 |
| --- | --- |
| 全 repo 只有預檢、它的測試和說明文件提到這個收據格式；沒有任何寫入它的程式 | `git grep recording-owner-dependency`；`podcast-recording-preflight.mjs:130`（`341463f0`） |
| 把這個字串放進預檢以外檔案的 commit 只有 `a7a5467f`（JP-6 的文件）和 `f8aa2aad`（合併） | `git log --all -S recording-owner-dependency/v1` |
| JP-6 自己寫明「不生成收據」；EP71 那份是當時的封存原件 | `docs/reviews/JP-6-recording-preflight.md:23-29` |
| 本人獨知的交易、持倉，由 Claude app 在對話直接問，不由 Claude Code 轉問 | `podcast/method/app-writing-rules.md:16`、`:115` |
| Notion 只由 Claude app 寫；程式只收件存檔與錄前檢查 | `podcast/cowork-workflow.md:3-5`（R074） |

### 1.3 第三個原因：READY 到不了

- 候選完整時，舊版仍固定 push 一條「候選尚待同版交接／錄前驗收」：`podcast-recording-preflight.mjs:188`（`341463f0`）。有任何一條就是 `CODE_ACTION_REQUIRED`（`:247`），exit 1（`:274`）。
- 那條是無條件加的：`ep<N>/draft.md` 跟候選逐 byte 相同（`PRESENT_UNVERIFIED`）也照樣擋。app 流程本來就沒有程式會把候選稿寫成 canonical。

### 1.4 吵是怎麼來的

預檢 exit 1，lane 收據就記 `COMMAND_FAILED`（`podcast/tools/run-temporary-vm-lane.mjs:120`）；`CODE_ACTION_REQUIRED` 會通知（`podcast/tools/lib/production-notify.mjs:89-95`），同狀態第二次起去重（`:637-638`），就是這次看到的 deduped。

## 2. 修法

| 改什麼 | 為什麼選這個 |
| --- | --- |
| 到期（錄音日 18:30）前沒有完整候選：`NOT_DUE`、exit 0、不通知、不寫 `latest.json` | 沿用全 repo 既有的 `NOT_DUE` 語意，通知分類與 lane 收據不用改。`app.candidate` 記 `NOT_RECEIVED`，不假裝備妥 |
| 到期前只放過「還沒收到」這一種；候選壞件、收件紀錄損壞、磁碟不足、收據明列待答，照樣失敗並通知 | 這些跟時間無關，放過就是漏報 |
| 到期後仍沒有完整候選：照舊失敗、通知一次；訊息帶集號與播出日 | 不放行真正缺稿。停播日會推算出同一個集號，不帶日期的話，下一次真缺稿會被通知去重壓掉 |
| 三稿任一是空白、零位元組或不是 UTF-8：失敗 | 收件端對空白只記警告、仍標完整（`podcast/tools/receive-drive-drafts.py:135`、`:152`）；`READY` 既然到得了，就不能讓空白稿過。口播稿和標題若不是 UTF-8，收件端本來就不會 `DELIVERED`（`drive-candidate-delivery.mjs:128-129`），這裡多擋一層，真正補到的是自審稿 |
| 失敗訊息帶原因代碼（沒收到、空白、壞件、缺原件、讀不懂） | 收到的人知道查哪裡；缺稿變成空白稿是新狀況，訊息不同才會再通知 |
| 有較新但不完整的輪次：仍以完整的舊輪為準，`notes` 與 `app.newer_incomplete` 明列輪次 | 選輪跟收件端一致；R074 要求較新 partial 要明列 |
| registry 讀不到：任何時點都失敗 | 判不出是哪一集，不能當成「還沒到時間」 |
| 沒有本人依賴收據：只記在 `notes`，`owner_dependency` 仍是 `UNKNOWN`，不擋也不問本人 | 沒有產生者；也不把「沒有收據」寫成「已確認」 |
| 收據存在但驗不過，或設定檔明指卻讀不到：照舊要 Code 處理 | 有人刻意放了卻是壞的，不能降級 |
| 候選完整時，canonical 沒採用只記 `notes`；只有部分稿仍失敗；`canonical_gate` 仍是 `NOT_RUN` | canonical 交接與可錄是另一道門，預檢不代跑 |
| claude-app 的通知下一步改成「核 Drive outbox 與 drive-receive 收件」 | 原句寫「15:00 前處理」，18:52 發出來是錯的 |
| `legacy` writer 的流程與通知文字不變 | 不在本票範圍 |

沒改：收稿程式、候選的 SHA／輪次檢查、開發機臨時 timer（`deploy/systemd-user/…today…`，已過期）、Mac 的 plist、canonical 交接與可錄檢查。

## 3. 要部署才生效的部分

本票沒有部署。**上正式機要跟下次部署一起，需本人核准。**

| 檔案 | 在正式 manifest 裡 | 部署時要做 |
| --- | --- | --- |
| `podcast/tools/podcast-recording-preflight.mjs` | 是（`deploy/vm-runtime-manifest.json:1461`） | 隨新 release 換 |
| `podcast/tools/lib/production-notify.mjs` | 是（`:1057`） | 隨新 release 換；多條 lane 共用，只多一個 claude-app 分支 |
| `deploy/systemd-user-formal/jcv-podcast-recording-preflight.timer` | 是（`:53`） | 隨新 release 換，**另外**要把這一份複製到 `~/.config/systemd/user/` |
| `deploy/vm-runtime-manifest.json` | 本身 | 上面三筆 SHA 已重釘；manifest 的 SHA 變了，`runtime-pin.conf` 與 `drive-receive-pins.env` 兩處 pin 要照既有流程換 |

改排程會動到 manifest，而且有三個坑：

1. **換 repo 裡的 timer 不等於排程變了。** systemd 讀的是 `~/.config/systemd/user/` 的複本（`docs/ops/RESTORE.md:131`、`:137`）。只複製這一個檔，不要用 `cp deploy/systemd-user-formal/*`，因為正式機刻意保留了別的舊 unit（`docs/reviews/deploy-prep-20261112.md:129`）。先另存現裝原檔（含權限、擁有者）供回退，再複製、`daemon-reload`、重啟這支 timer、讀回下次時間。
2. **現行部署控制器不會、也不准換 unit。** 它不安裝 unit（`deploy/prod-controller/controller.py:4`），恢復時若下次觸發時間變了就判失敗（`:550`）。所以 timer 要在控制器完成之後，當成獨立一步換。
3. **控制器目前釘死 d561f472**（`controller.py:16`），那個版本沒有本票，要建新封包。建議不要先單獨上 d561f472 的預檢（會推手機問本人）；JP-58 的操作單目前仍指向它，本票沒有改那份操作單，順序由本人決定。

如果只換了程式、忘了換 timer：舊時點會全部安靜回 `NOT_DUE`，到期後卻沒人檢查，等於缺稿沒人喊。兩個要一起上。

部署後看三件事：下次觸發是週三或週五 18:52；第一個錄音日 21:20 之後 `podcast/data/recording-preflight/<ep>/latest.json` 是 `READY`，或真的缺稿；`podcast/data/vm-runtime/recording-preflight/latest.json` 的 exit 跟它一致。

回退分兩種，本票只寫界線，實際步驟由部署 owner 在操作單定：

- **控制器 `resume` 之前**：照該次封包的 RUNBOOK 用控制器 `rollback`／`restore`。這時 timer 還沒換，不用管它。
- **`resume` 之後不要跑控制器 `rollback`。** 它會先停所有 timer（`controller.py:623`），再要求 `podcast/data`、`ep*` 每個檔都跟安裝當時一樣（`:642`，範圍 `:274-283`）；release timer 啟動 20 秒後就會寫 `podcast/data`（`jcv-podcast-release.timer:8`），所以必定判 `RESTORE_PROTECTED_DRIFT`，變成 `ROLLBACK_FAILED`、timer 全停（`:697`）。換過的 timer 也會判 `EXTERNAL_DRIFT`（`:442-444`，連權限和擁有者都比，`:125-131`）。要退程式，另建反向封包。
- **只退排程**：把換 timer 之前另存的原檔放回 `~/.config/systemd/user/`（bytes、權限、擁有者都要相同），`daemon-reload`、重啟這支 timer、讀回下次時間。新程式配舊時點會全部安靜回 `NOT_DUE`，所以只能當暫時措施，要記得當天沒有人檢查缺稿。

不刪任何預檢、收件或通知收據。

## 4. 驗證

真入口對照：各版本用 `git archive` 取出，經 `run-temporary-vm-lane.mjs recording-preflight` 跑，只換時鐘與合成 EP75；離線、沒有憑證、沒有對外通知。

| 情境 | 正式現裝 `2f7dde62` | 改前 `341463f0`（預檢同 d561f472） | 改後 |
| --- | --- | --- | --- |
| 09:30 沒收到稿 | `CODE_ACTION_REQUIRED` exit 1 通知 | `OWNER_INPUT_REQUIRED` exit 1，問本人 1 題 | `NOT_DUE` exit 0，不通知 |
| 18:52 沒收到稿 | `CODE_ACTION_REQUIRED` exit 1 | `OWNER_INPUT_REQUIRED` exit 1，問本人 1 題 | `CODE_ACTION_REQUIRED` exit 1，通知 |
| 21:20 仍沒收到 | 同上，去重 | 同上，去重 | 同上，去重 |
| 18:52 三稿齊全、沒有收據 | `CODE_ACTION_REQUIRED` exit 1 | `OWNER_INPUT_REQUIRED` exit 1，問本人 1 題 | `READY` exit 0 |

```bash
node --test podcast/tools/podcast-recording-preflight.test.mjs \
  podcast/tools/podcast-recording-preflight.app-candidate.test.mjs \
  podcast/tools/podcast-recording-preflight.auto-inputs.test.mjs \
  podcast/tools/podcast-recording-preflight.timing.test.mjs \
  podcast/tools/drive-candidate-handoff.test.mjs
python3 podcast/tools/runtime-manifest.test.py
node --test --test-name-pattern='recording weekdays agree' podcast/tools/finmind-research-guard.test.mjs
systemd-analyze calendar "Wed *-*-* 18:52:00 Asia/Taipei" "Fri *-*-* 21:20:00 Asia/Taipei"
```

- 新增 `podcast-recording-preflight.timing.test.mjs` 29 項，已接進 CI。其中 14 項是兩輪複審後補的（停播日去重、空白稿、較新不完整輪、registry 壞掉、收據路徑異常、缺稿變空白稿要再通知）；拿補之前的程式跑全紅。
- 舊測試有 6 個案例和 2 個共用檢查，斷言就是在鎖這次要改的行為（缺收據要問本人、收到完整稿不得 READY、timer 必須有 09:30／12:30），已改成新行為；`auto-inputs` 的預設時點改到週五 18:52，「缺稿／部分稿／未完成」三種負例才會落在到期後。候選壞件、舊輪、跨集、部分稿、收據驗不過的負例都保留，沒有放寬。

## 5. 還沒證明的

- 沒連正式機：11/24、11/25 的 exit 1 與 `latest.json` 內容來自工單；lane-health 現在是否已裝沒有重驗。
- 沒部署：新時點沒有自然跑過，手機通知也沒有實送。
- 停播或整集取消的日子，18:52 仍會報缺稿。這是原本的行為，本票沒改；寧可多報，也不放行缺稿。
- 預檢不看是否已錄：只收到部分稿就錄完的那一集，兩次都會報缺稿。收件端錄完後也不再收（`podcast/tools/lib/drive-candidate-delivery.mjs:81`），這種情況少見，本票沒改。
- 收稿「一輪最多 20 分鐘」是 unit 設定的上限，不是正式機實測時間。
- 預檢認的是「編號最大、三稿完整」的那一輪（R074），不看是哪天交的。若只有前夜版完整、當天版沒交（像 EP73 那種），會回 `READY`；較新的不完整輪會列輪次，但沒有列缺哪幾個檔。
- 回退段是讀控制器程式得出的，沒有實跑。
- 本機另有舊紅項，與本票無關：`finmind-research-guard.test.mjs` 的「recording-essential scorecard」在改檔前就因測試夾具 `fs is not defined` 失敗，不在本 repo CI。`test:ci` 有 15 項在基底同樣失敗：14 項是 `/tmp` 本身是 Git repo，換 `TMPDIR` 就過；1 項是本機沒裝瀏覽器。
