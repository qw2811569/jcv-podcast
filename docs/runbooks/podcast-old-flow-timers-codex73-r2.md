# 三支舊排程停用／還原：Codex-73 r2／r3／r4

2026-11-02(Mon)，本人授權僅限 author、recording-refresh、recording-deadline。正式機只能走既有 production Bridge operator，正式使用者 chenkuichen 的 user manager；不要在開發機直接照貼。原件：`.tmp/codex73/r2/`。此文件待 **G1（g1-alerts）合併**，本票未 commit／合併／部署 runbook。

**r3 歷史結果為 STOPPED，當時三支已還原 enabled／active；該輪一次重做已用完。** 以下 r2 歷史負件保留，不能把 KEEP 驗收通過改報為三支停用完成。本文件僅待 G1（g1-alerts）合併，沒有提交或部署。

## 最新 r4：STOPPED，三支已還原；最後一次額度用完

2026-11-02(Mon) 02:58:34–02:58:35，沿既有 production Bridge operator，以 chenkuichen user manager 逐支執行一般 `stop`、一般 `disable`，沒有 `--no-reload`。六命令均 exit0，首次 after 三支均 inactive／disabled、五支日曆 KEEP 的絕對 next 不變、release 的 unit bytes 不變且 active、next 在300秒內（剩19.592秒）；該次 after 本來已符合 r4。

主控額外加入 fresh 確認，恰在 release 的 02:58:55.336776 自然觸發瞬間取樣；驗收時 next 比取樣結束早0.012169837951660156秒，嚴格 `0 < delta <= 300` 斷言失敗。此為額外驗收工具的取樣競態，並非停用指令失敗、設定漂移或日曆 next 改變；沒有用後續成功取樣覆蓋負件。依 r4 任何一條不符即回退，02:59:25–02:59:26 執行六個一般 `enable`／`start` 全exit0，確認三支全部 active／enabled、原wants links／unit bytes復原。**本票未完成永久停用，最終 STOPPED；不再重做。**

收稿始終 `2026-11-04(Wed) 13:35:00 +0800`；postclose、biaotai-preview、mainline-deadline、recording-preflight 的日曆 next 在 before／after／restored 相同。release 設定bytes始終相同；首次 after pass 與額外 fresh fail 分帳，最終協調行 `kept_next_unchanged=no`，不以還原後的取樣改判。本輪三支 service 操作前均 MainPID=ControlPID=0，recording-deadline 既有failed保留；未殺程序、停service、mask、刪unit、清鎖、reset-failed、改runtime state或內容。cards與mainline-preflight仍active／enabled，未停。

| r4 原件（`.tmp/codex73/r2/r4/`） | 用途 |
|---|---|
| `development-preflight.json`、`preflight.json` | 兩端live metadata、shared revision121／SHA一致PASS、唯讀預檢 |
| `execute-stop-three.py`、`single-execution-intent.json`、`execute-transport.json` | 唯一停用來源SHA、封定一次限制、Bridge session／native exit |
| `execute.json`、`before.json`、`after.json` | 六個一般stop／disable命令與首次after成功原件 |
| `final-readonly.py`、`final-readonly.json`、`final-readonly-transport.json` | 額外fresh取樣競態原始traceback，native exit1；不改寫 |
| `restore-after-fresh-failure.py`、`rollback.json`、`rollback-transport.json`、`restored.json` | 失敗後六還原命令、狀態／bytes／wants完整核回 |
| `validation.json`、`restore-three.sh`、`summary.md`、`previous-r3-summary.md` | 獨立離線核對、同operator還原指令、7行摘要、r3負件保留 |

兩支UNSURE都為「要先拆依賴」；沿本票 `investigation.md` 的具體檔案與正常鏈驗證另開票，不施工。正式release仍 b31af620e6fd1c458fff7be47de4dc270bb64a3e。若另票檢討驗收器，需保留跨自然tick取樣的區間與完整snapshot，不能在輸出原件前assert而只剩traceback；這是後續工具修正建議，不是再次停用授權。本文件交由 G1（g1-alerts）合併，本票不commit／merge。

## r3：修正驗收後的唯一一次重做（2026-11-02(Mon)）

開發／正式兩端 shared-context revision121、state SHA 一致 PASS；live metadata 分別核為 jcv-code-dev／jcv-dev，正式 release 仍為 `b31af620e6fd1c458fff7be47de4dc270bb64a3e`。透過既有 production Bridge operator 執行，不 SSH、不搬憑證、不主動叫模型。三支 service 在操作前 MainPID／ControlPID 皆為0；recording-deadline 的既有 failed 狀態保留，未 reset-failed。

02:53:16–02:53:17 只執行一輪，逐支 `stop`、`--no-reload disable` 共六命令皆 exit0。after 三個 wants symlink 已移除、timer 均 inactive，但 `systemctl show` 的 UnitFileState 仍回 enabled；驗收器因此未滿足 inactive＋disabled，立即執行六個還原命令並讀回。這是本輪選用 no-reload 後狀態讀回不符，並非 release next 又失敗。不能把 symlink 已移除單獨當完整驗收，亦不能在同票追加第二輪停用。

r3 規則獨立核對結果：

- 日曆型 drive-receive、postclose、biaotai-preview、mainline-deadline、recording-preflight 的絕對 next 及 numeric next 在 before／after／restored 相同。收稿維持 `2026-11-04(Wed) 13:35:00 +0800`。
- 週期型 release 的完整 effective unit bytes／regular unit hashes 不變，維持 active；300秒週期內的剩餘時間 before 252.119秒、after 251.593秒、restored 251.098秒。fresh 02:54:01讀回剩206.750秒，next `2026-11-02(Mon) 02:57:29.019013 +0800`。本輪 `kept_next_unchanged=yes` 代表符合 r3 分類規則，不冒稱所有週期型 next 必須固定。
- 還原六命令全 exit0；fresh `show`＋`is-enabled` 均確認三支 active／enabled，wants symlink 與 unit bytes 相對 before 完全還原。cards／mainline-preflight 保持 active／enabled，沒有停用。
- 未 mask、刪 unit、殺 service、清鎖、改 runtime state 或內容；除三支 wants symlink 的暫時移除與還原，沒有寫入正式檔案。沒有重送 mutation。

| r3 原件（位於 `.tmp/codex73/r2/r3/`） | 用途 |
|---|---|
| `development-preflight.json`、`preflight.json` | 開發與正式 live metadata／shared check；停用前唯讀資格檢查 |
| `execute-stop-three.py`、`single-execution-intent.json`、`execute-transport.json` | 唯一 mutation 來源／SHA、派送限制、Bridge session／native exit witness |
| `execute.json`、`before.json`、`after.json`、`restored.json` | 六停用命令、失敗斷言、六還原命令及完整快照 |
| `final-readonly.json`、`final-readonly-transport.json` | 02:54:01 fresh 最終 readback；只讀、沒有再停用 |
| `validation.json` | 獨立比較日曆／週期、unit bytes、symlink 與還原結果 |
| `restore-three.sh`、`summary.md`、`previous-r2-summary.md` | 本輪實際還原命令、7行摘要、未覆寫的舊r2摘要 |

後續具體修正只列方案、不執行：沿原 `disable` 允許 daemon-reload，依本人 r3 規則接受週期型相位自然重算；停用驗收同時保存 `is-enabled` 的檔案系統結果與 `show` 的 manager 結果，避免以 no-reload 後單一欄位判定。需要新的明確有界工單才可再停，不能以修改本驗收器重置本票一次額度。

兩支 UNSURE 均為「要先拆依賴」，本票不施工。cards 要接手 formal-reader／card-materials 的 owner 原件交接及純機械欠卡稽核；mainline-preflight 要先分流 release/raw scan、日曆與 deadline，保留歷史 settlement／compute typed profile。具體檔案、正常流程及負測見 `.tmp/codex73/r2/investigation.md`，採用來源仍為正式 b31af620；不以本票代證未來開獎。

## r2 歷史負件（未改判）

**r2 結果 STOPPED，三支當時已還原 enabled／active。** 三支 service 在操作前皆 MainPID=ControlPID=0，沒有等待中的執行，也沒有停 service／殺程序。02:42:05–02:42:07 依原案逐支 stop、disable 成功，after 三支均 inactive／disabled；但 KEEP release 的 monotonic next 改變，立即 enable／start 三支並讀回。未 mask、刪 unit、清鎖、改 state／內容或重啟其他服務。

| 原件 | 用途 |
|---|---|
| `before.json`、`after.json`、`restored.json` | 全11 timer 狀態、next、原始 list-timers、unit SHA、目標 service PID |
| `stop-three.json`、`stop-three-transport.json`、`executed-stop-three.py` | 完整命令／回退／Bridge session／exit witness／實際執行來源 SHA |
| `validation.json` | 逐欄比較；kept_next_unchanged=false；還原六命令 exit0；unit bytes 全復原 |
| `supplement-readonly.json`、`supplement-readonly-transport.json` | fresh 最終身分／shared PASS／狀態／source SHA；三支確為 enabled／active |
| `investigation.md` | cards／mainline-preflight 拆依賴方案，兩支未停 |

保留六支 KEEP：drive-receive、postclose、release、biaotai-preview、mainline-deadline、recording-preflight。receive next 始終 `2026-11-04(Wed) 13:35:00 +0800`；其餘四支日曆 next 也未變。release 的 `NextElapseUSecMonotonic` 從 `2w 6d 13h 28min 43.991314s` 變成 `2w 6d 13h 24min 58.221253s`，不是同一個 next；不可把 unit bytes 不變當 next 不變。

原因判讀：原 release.timer 有 `OnActiveSec=20s`＋`OnUnitActiveSec=300s`，`disable` 預設 reload manager；觀測時間仍距原 next 約247秒，disable／enable 期間 next 重新落在20秒後，fresh service 顯示02:42:28自然觸發。這支持 implicit daemon-reload 重算 monotonic 排程的判斷；本票沒有額外實驗或動 release。回退會重建 author 的十分鐘相位，並不能恢復 release 的舊絕對 next，已如實保留。

驗收器另有 `TimersMonotonic` 在純 calendar timer 不回傳時 KeyError 的 bug；本票沒有把 parser exception 當作授權失效，已用保存原件離線補完整比較，確定 **release 的真 next 也不符**。依本人「任何一項不符就還原並寫 STOPPED」停 A，沒有再次停用。第一個 root shared-check 失敗負件也保留，當次命令清單為空。

r2 當時候選修正：停 timer 後用 `systemctl --user --no-reload disable ...` 避免 enable/disable 隱含 reload；CLI 本機 help 明列此旗標（`systemctl-no-reload-help.txt`）。驗收前先驗 required next 欄位，optional 欄位比較 presence＋value；unit 本體 hash 與預期移除的 wants symlink 分開計。r2 當時未試；後續唯一 r3 的實際結果見上節，候選不能當成功。

## 還原指令

以下是 r1／r2 原始還原指令，必須由同一正式 operator 以 chenkuichen 身分執行；r2 已逐支執行並全部 exit0。r3 實際 rollback 的 enable 使用 `--no-reload`，六命令與完整讀回見 `.tmp/codex73/r2/r3/restore-three.sh`、`execute.json`；兩輪目前皆已完成還原，不要再次照貼。

```bash
systemctl --user enable jcv-podcast-author.timer
systemctl --user start jcv-podcast-author.timer
systemctl --user enable jcv-podcast-recording-refresh.timer
systemctl --user start jcv-podcast-recording-refresh.timer
systemctl --user enable jcv-podcast-recording-deadline.timer
systemctl --user start jcv-podcast-recording-deadline.timer
```

不可為恢復 next 清鎖、手改 timer／時間、停 release 或重寫既有失敗收據。A 的完成只驗停用與 KEEP 時刻；不得冒充收稿、手機、Notion、圖卡或正式內容完成。
