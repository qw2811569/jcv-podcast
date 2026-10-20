# A3：給主責／D3 的備料與取包清單

目前：`WAITING_SOURCE`，另有 `BLOCKED_CONTEXT_DRIFT`。這份清單是開發端 source trace 與正式唯讀觀察；沒有在正式執行任何備料或模型命令。日期為節目日曆日期，未宣稱未來交易所一定開市。

| 時點 | 先走哪個既有入口／真實 caller | 會產什麼／不能取代什麼 |
|---|---|---|
| 2026-10-20(Tue) 18:00 前 | 先備好操作頁、Drive／Notion候選設定與版本／缺件提示 | 這是本人指定操作清單期限；既有第一輪 T−1 timer 在18:30，不能承諾18:00前已有完整凍結包 |
| 2026-10-20(Tue) 18:30、20:30 | `jcv-podcast-postclose.timer` → `jcv-podcast@postclose.service` → `run-temporary-vm-lane.mjs --mode production-vm postclose` → `post-close-trigger.sh` | 先在 producer lock 內對帳 RSS、`ensure-production-episode --today <真當日> --write`，正常逐集初始化 EP65；前集狀態保留。T−1 分支準備對帳單及 `editorial-intake.preclose.json`，重跑只驗既有凍結底，寫 `preclose-latest.json` 後離開；**不寫 T 日 witness、不跑 research prepare、recording／release** |
| 2026-10-21(Wed) 15:01 起既有 postclose 各時槽 | 同一 postclose lane 的當日分支 | 真當日資料與市場雙證、postclose delta或合法late-start、recording／release收料；先有 READY witness 才 `prepare_cowork` → `run-cowork-handoff --episode ep65 --phase research --mode prepare` → research brief。未齊就等待，不能拿昨天或偽造交易日放行 |
| 2026-10-21(Wed) author 窗口 | `jcv-podcast-author.timer` → `run-temporary-vm-lane author` → `podcast-friday-author-trigger.sh`（舊檔名，同時服務週三）→ `run-podcast-author-job.mjs` | runner要求本日active、slot與狀態相符及有效window。`INPUT_BLOCKED`只寫WAITING_SOURCE，不扣研究模型輪次。先凍結research brief／method snapshots／source-freeze，主筆交staged research-pack、checker過，runner才呼叫writing prepare並建writing brief，再整稿／自審。不是先手寫writing brief補洞 |
| 完整真 source ready 後 | 開發端既有 `ep65-data-operator.py` | native metadata index → 所有 bounded chunks → final重驗 → local manifest；任何caller／source／revision／SHA漂移都拒，保留失敗原件，不自動續接或改pin |
| 同一包 A／B 比較 | D既有capture-author／B app intake | A來自正常author的SELF_REVIEWED_DRAFT，另核兩brief/output SHA；A capture不是source producer。B只用同一個已核frozen manifest hash，兩稿同版真gate、本人選定、最多一次內容修訂；不自造交易或決定 |

`run-cowork-handoff` 的 research prepare 是**有寫入副作用的 producer**：IMAP freeze（適用時先等料）→ tracking sync／witness check → industry-week prepare → materials → shared-research write/publish → build research brief。writing prepare 先 staged research checker、再 build writing brief；週五才有friday-event promotion。**不能把prepare當唯讀診斷或在A線執行。** EP65是否被IMAP policy啟用、前集逐字稿選定與其他前置 gate仍以當版真來源為準；A未替本人選定或更改policy。

查閱位置：`tools/post-close-trigger.sh:166,587,600,654,449,492`；`tools/run-cowork-handoff.mjs:144,151,198,235,248`；`tools/run-podcast-author-job.mjs:438,444,650,883,905,927`；`deploy/systemd-user-formal/jcv-podcast-postclose.timer`、`jcv-podcast-author.timer`、`jcv-podcast@.service`；D的 `tools/ep65-flow.mjs` 之 `captureAuthor`。各source實際SHA在`ep65-a3-source-trace.json`。這是本機當版trace，尚未逐檔核正式部署bytes，timer設定也不等於自然觸發成功。

## 主責重跑取包（A本輪未繼續執行）

1. 由共用環境owner修復現有autosync缺件／symlink來源，留下native收據並驗兩端同revision／state SHA；A3不改P1冷儲存、profile或正式設定。2026-10-18(Sun) 09:43主責已在互助板找到autosync nonregular-source原因，見`ep65-r3-autosync-diagnosis.json`。
2. 到真製作日，由既有正式writer完成上表各前置。來源缺件、未到日或雙證未齊時停在WAITING_SOURCE；不手寫brief、不抓新行情補本線。
3. 在開發機P3根目錄執行既有operator（此命令會依原設計在本地另建新run）：

```bash
PYTHONDONTWRITEBYTECODE=1 python3 podcast/review/claude-app-skills-pilot-2026-10-16/ep65-data-operator.py
```

4. 保存operator印出的新run；用新增A3 verifier離線核鏈，output用尚不存在的新檔名：

```bash
PYTHONDONTWRITEBYTECODE=1 python3 podcast/review/claude-app-skills-pilot-2026-10-16/ep65-a3-verify.py \
  /absolute/new-run --output /absolute/new-a3-verification.json
```

5. WAITING_SOURCE可驗收「真缺件讀取」，不交app寫當集稿。只有`frozen_package_verified=true`且共享B helper逐source/chunk/final核對成功，才交B/D；這仍不證行情雙證／內容簽核、Drive上傳、Notion、可錄或本人選稿。
6. 全chunk native收集目前**不可驗**：真EP65未登錄、兩brief/source-freeze/method snapshot/research-pack全缺，且正式profile仍落後。A2 143檔80,740,352bytes／206chunks／208calls是本地fake transport容量證據，不是native。實際總耗時、約200個Bridge session可靠性與重跑成本要等真包實跑；不要把歷史EP63改名驗收，也不以合成小包補交native成功。

## 本輪證據重驗（純本地，預期exit2）

```bash
PYTHONDONTWRITEBYTECODE=1 python3 ep65-a3-verify.py \
  ep65-data/run-20261018T013958Z-996524d9 \
  --diagnostic-prefix ep65-a3-native-read \
  --output /absolute/new-a3-drift-verification.json
```

原export失敗與診斷成功是兩次不同session；verifier保留兩條收據鏈。`native_read_verified=true`僅指診斷metadata／profile與CORE盤點的receipt完整性，`profile_aligned=false`、`export_status=BLOCKED_CONTEXT_DRIFT`、`frozen_package_verified=false`不可省略。沒有成功的EP65 manifest，本輪也沒有把診斷另造為manifest。
