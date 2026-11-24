# JP-75 JP-58 部署包 v6：preflight 補「目錄可寫」檢查，runbook 版本寫死 d561f472：交付紀錄

**結論：11/24 那種失敗，v6 會在 preflight 就擋下（還沒備份、還沒停任何 timer），並列出是哪個目錄、誰擁有、權限多少、建議的最小指令；用同一個情境重播，v5 照樣失敗、v6 擋下。控制器測試 40 項全過。正式機沒碰，部署仍要本人另行核准，而且要先做完兩件另案的事：`drive-session/` 改回 chenkuichen、6 支 timer 恢復。** 封包只在開發機主 checkout 的 `.tmp/`，不進 Git。

## 在哪裡

- 封包：`/home/chenkuichen/app/jcv-podcast/.tmp/deploy-jp58-d561f472-v6/`（從 v5 複製；v5 51 個檔開工前後逐檔 SHA256 相同）
- 照抄操作卡：同目錄 `RUNBOOK.md`
- 證據：同目錄 `evidence/`（索引在 `REPORT.md`）、`receipts/jp75-full-1/`
- 控制器沒有 repo 內正本；正本就是封包 `controller/`。和 v5 的差異全文：`/home/chenkuichen/app/jcv-podcast/.tmp/deploy-jp58-d561f472-v6/evidence/controller-v5-to-v6.diff`，SHA256 `c8c3504df8053b67b6b18090acebc847cd0ffe16a32b6aacae3ef746ffa42693`（測試差異 `test-v5-to-v6.diff`，SHA256 `94a095787e58ebfb0750795dfbb52db61d9d95940c7f8450ca6cb02803cdf741`）

## 身分

| 項目 | 值 |
| --- | --- |
| attempt | `jp58-d561f472-v6` |
| BASE | `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`／manifest `ae2d1ed6…`／config `5db19995…`（不變） |
| TARGET | `d561f472fe049b7b918fdd888c7bd19e2088a7dc`／manifest `07a28ae3…`（不變；`runtime.tar.gz`、`baseline-runtime.tar.gz`、`closure.py`、`runtime-external-inputs.json` 和 v5 逐 byte 相同） |
| `controller/controller.py` SHA256 | `c6a7f4d34fc6337767c54c190eb30bab62e96f940941344fafc78824a7a02638` |
| `controller/seal.json` SHA256 | `273acf7d7752de90d3cfbd7d7d09775f31fe303485cca49e083e990aa697ae81` |
| `PACKAGE-SHA256SUMS` SHA256 | `fabb2b105e0937457b1b150d2345c14506af72babea7ea14d13b190b45466756`（8 行全 `OK`、`SEALED_PACKAGE_OK`） |
| CONTAINS_JP58 | 通過 |

## 11/24 失敗時間線（摘自收據 `/home/chenkuichen/app/jcv-podcast/.tmp/jp58-deploy-20261124/receipt.md`）

| 時間 | 發生什麼 |
| --- | --- |
| 23:14:43 | v5 preflight：`PREFLIGHT_READY`、blocked 空 |
| 23:16–23:17:43 | backup `BACKED_UP`、quiesce `DRAINING`、observe `DRAINED`（6 支 timer 停） |
| 23:17:56 | install（只跑一次）rc=2：`[Errno 13] Permission denied: '…/podcast/tools/lib/drive-session/card-materials.mjs.jp58-d561f472-v5.263b473f8e5c493b.pending'` |
| 23:18:56 | status：`INSTALLING`、`install_started` true，不能走 resume-unchanged |
| 23:19:10 | rollback（一次）rc=2，同一個 Permission denied；23:20 status `ROLLBACK_FAILED` |
| 23:2x | 唯讀盤點：28 個要換的檔，23 個既有檔全等於 BASE 備份、5 個新檔都不存在、`.pending` 殘檔 0 個。程式樹沒被改到，只有 6 支 timer 停著 |

原因：`podcast/tools/lib/drive-session/` 是 `root:root 755`，檔案本身是 chenkuichen 644。控制器換檔的方式是「在同一個目錄寫一個暫存檔，再改名蓋過去」，所以檔案讀得到沒用，**目錄**要能寫才行；v5 preflight 只核「檔案讀得到」和「5 個新檔的上層目錄可寫」，沒核要換的舊檔的上層目錄。

## v5 → v6 改了什麼

1. `read_inventory()` 多算一份「install 和 rollback 會寫的目錄」（`write_dirs()`）：要換的舊檔、5 個新檔、兩個指紋檔、`release.json` 的上層目錄，加上放 state 的 `deploy-backups`。rollback 還原或刪除的就是同一批檔，所以是同一組目錄。只算**真的會寫**的：用和 install 同一個比對（內容有變才換），不會因為不相干的 root 目錄（例如 `podcast/review/drive-writing`）誤擋。這一版是 9 個目錄、29 個檔（28 個要換／新增的檔＋state.json；28 和 11/24 收據的 planned 筆數相同）。
2. 每個目錄（`writable_dir()`）：看 `os.access` 讀寫進入權限，再真的建一個暫存檔、寫 1 byte、刪掉，並開目錄 fsync（install 換檔時也會做這幾步）。建或寫失敗都不留殘檔；萬一刪不掉，那一列會寫出殘檔路徑。
3. 不可寫就進 `blocked_paths`，preflight 回 `PREFLIGHT_BLOCKED`：目錄、`owner:group`、mode、原因、`fix`。`fix` 只列那一個目錄、沒有 `-R`：擁有者不是執行者時給 `sudo chown <執行者>:<群組> <目錄>`；擁有者已經是執行者、只是少了寫權限時，chown 沒有用，改給 `chmod u+rwx <目錄>`；兩者都不是（磁碟滿、唯讀掛載）就不給指令，只給原因。
4. 目錄不可寫和檔案讀不到，會在同一次 preflight 一起列出來，不用分兩個窗口才看到。
5. 連控制器的鎖檔都建不起來（state 目錄不可寫）時，也回 `PREFLIGHT_BLOCKED` 並列出那個目錄；v5 只會列一個不存在的檔。
6. 只檢查、不改：程式裡沒有 chown／chmod／sudo 的呼叫，`fix` 只是文字。唯一的痕跡是暫存檔建刪造成的目錄修改時間。
7. attempt 改 `jp58-d561f472-v6`。install、verify、resume、rollback 的程式一行沒改。

## 操作卡（封包 `RUNBOOK.md`）改了什麼

- 開工前多核兩件：`drive-session` 已是 `chenkuichen:chenkuichen 755`；6 支 timer 都是 active。**後者是新發現的前提**：控制器只恢復「preflight 當下 active 的 timer」，11/24 停住的 timer 若沒先恢復就跑 v6，做完會回 `DEPLOYED_VERIFIED`，但 timer 一支都不會起來。
- 第 2 步多兩段讀回：9 個目錄逐行 `True`、`FOREIGN_OWNER []`（見下面「尚未證明／已知缺口」）。
- 更正 v5 卡的日期筆誤：它寫「週四 2026-11-27」，但 11/27 是週五錄音日。JP-56 核過的慣例窗口是週四 23:10–23:50 與週六 07:00–09:30，最近是 11/26（四）與 11/28（六）；刪掉已過期的 11/23 那一節。

## 操作單 `jp58-prod-transcript-notion-runbook.md`（+7／−4 行）

- §3.1 `$SHA` 寫死 `d561f472fe049b7b918fdd888c7bd19e2088a7dc`，並寫明理由（這一版之後 JP-68 `79cb3b4f` 又改了那支程式 2 行，而且標明不部署）。§3 開頭那句 `$SHA` 的定義跟著改。
- §4.0 第 2 點：加一行 11/24 經過，封包路徑改指 v6；v5 那行拿掉「4.1 改照該封包做」。
- 實跑 §3.1（只把輸出目錄換到暫存區、略過 fetch）：寫死的 SHA 印 `CONTAINS_JP58`，runtime 包 SHA256 `ca24795107ab67ab66f00a3781b71c7cd22349227dc243f613253b9b6d15706b`、manifest `07a28ae3…`，和 11/24 收據逐字相同；換回 release head `122bc2f1` 就印 `MISSING_JP58 podcast/tools/sync-transcript-to-notion.mjs`。

## 測試結果

- **重播（同一支腳本，舊壞新擋）**：把 `drive-session/` 設成不可寫、裡面的檔讀得到。v5：`PREFLIGHT_READY` → `BACKED_UP` → `DRAINING` → `DRAINED` → install `Permission denied …card-materials.mjs….pending` → rollback 同樣錯 → `ROLLBACK_FAILED`，6 支 timer 全停、程式樹沒變、沒有殘檔——和 11/24 收據同一個檔、同一個順序。v6：preflight exit 2、`PREFLIGHT_BLOCKED`，剛好列這一個目錄，6 支 timer 都還 active。
- **完整控制器測試**：40 項全過（原 33 項＋新 7 項），9 分 25 秒，exit 0。用標準庫 `python3 -m unittest`（v5 用的 pytest 隔離環境已不在開發機）；同一份測試檔。
- **新 7 項**（測試 34–40，用 `chmod 555` 模擬，不用 root）：
  - 34 目錄唯讀、檔案可讀 → 擋，欄位逐一核；恢復後同一個 fixture 回 READY。
  - 35 全部可寫 → READY；並攔下 install 與 rollback 每一次寫檔／刪檔，證明實際寫的路徑和 preflight 檢查的**完全相同**（不多不少），沒有殘檔，重跑 preflight 一字不差（backup 需要）。
  - 36 rollback 要寫的目錄不可寫也擋：指紋 drop-in、`~/.config/jcv-podcast`、`drive-session`、新檔目錄、state 目錄，以及控制器還沒能開鎖檔就被拒的兩種情況。
  - 37 以真的建檔為準：`os.access` 說可以、實際建不了 → 擋；寫到一半磁碟滿 → 擋且沒有殘檔；刪不掉 → 列出殘檔路徑；目錄是捷徑 → 擋。
  - 38 真的 `root:root 755` 目錄（開發機 `/usr/lib/python3`，和正式機同一種形狀）→ `fix` 是 `sudo chown chenkuichen:chenkuichen /usr/lib/python3`、沒有 `-R`，什麼指令都沒執行，目錄沒變。
  - 39 目錄不可寫和檔案讀不到一起列出。
  - 40 install 不會寫的目錄不可寫 → 不擋。
- **新測試真的抓得到**：同一批新測試在 v5 控制器上 7 項全紅；另外把 v6 故意改壞 5 種（不列入 blocked、不真的建檔、檢查全部目錄、漏 state 目錄、漏開鎖檔前那段），每一種都至少一項變紅。
- 操作卡第 2 節的讀回指令，拿 fixture 的 preflight 結果（放行、被擋各一）實跑過。
- 秘密掃描：gitleaks 8.30.1（官方 release、checksum 相符）掃整個 v6 封包與本票 commit，`no leaks found`。

## 尚未證明／已知缺口

- 正式機 v6 preflight 的實際結果；verify、resume 在正式機的行為。fixture 的 systemd／metadata／主機設定是模擬，檔案、鎖、Node gate、receiver 是真跑。
- **已知缺口（本票範圍外，沒改控制器）**：要換的舊檔本身若不是 chenkuichen 擁有（或群組不同），目錄可寫的話 preflight 仍放行，install 換完擁有者會變，verify 與 rollback 都停在 `EXTERNAL_DRIFT`、變成 `ROLLBACK_FAILED`（開發機用換群組實測，`evidence/foreign-group-known-gap.txt`）。先用操作卡第 2 步 `FOREIGN_OWNER []` 人工擋；要不要寫進控制器由本人／部署工具 owner 決定。
- preflight 之後、install 之前若有人又把目錄改成不可寫，install 仍會失敗（install 一行沒改）；backup 會重跑一次 preflight，空窗只剩 quiesce／observe 那幾分鐘。
- `drive-session/` 的 chown、6 支 timer 恢復、v5 attempt 的收尾，都是另案。

## 獨立審查

Claude 唯讀 1 輪，結果記在 Herdr 任務 JP-75 的 review 紀錄與 PR。
