# 開發端 Drive feed unit（安裝前審查用）

本票只交 source；未安裝、enable、啟動 timer，未寫 Drive／Notion、未接觸正式機。
執行樹固定 `/mnt/data/worktrees/p3-v3-06-release`，不得指向缺少 #54 source 的舊主工作樹。
部署前須核該樹 HEAD 等於核准的整合 SHA、git status 乾淨、同 SHA CI 通過。

## 既有對應物

- PR #41：`https://github.com/qw2811569/jcv-podcast/pull/41`；EP68 transient
  `codex-p3-ep68-drive-upload-20261030` 沿 `.tmp/drive-session/timer-command.sh` 的
  P1 `launch-codex.sh`、`env -i`、HOME、Node v24.13.1 PATH、last-message。
  開發 user manager 原生讀回顯示 2026-10-30(Fri) 15:35 啟動，15:36:13 exit1；journal 為 at capacity。
  原件在主工作樹 `.tmp/codex39/ep68-transient-{readback,journal}.log`。
- `.tmp/drive-session/ep68/retry-upload.sh` 的模型順序可沿用，但不能依「沒有結果行」推定未寫入。
  直接沿用 #54 `drive-cycle.py` 的同 packet、每模型最多一次、持久 slot state／flock；
  只有全串結構化事件均無 item／tool、turn.failed 明示 at capacity，且無收據／last-message 才換模型。
  未知回覆、已執行、其他錯誤皆停止；不再採舊腳本的五次循環。
- `deploy/systemd-user/jcv-podcast-today@.service` 與 `today-postclose.timer`：沿用
  user oneshot、TZ/PATH、UMask=0077、KillMode=control-group、資源限制、AccuracySec=1s、Persistent=false。
  本 unit 使用 journal 收據及有限 TimeoutStartSec，沒有 infinity。
- `lib/market-closure.mjs` 是唯一休市來源，Python 透過 Node 直接呼叫 `confirmedDualMarketClosure`。
  只認既有已確認休市，不以 API 缺資料猜休市。新休市公告仍需沿既有程序更新。
- codebase-memory `jcv-podcast-tools-release-v3` generation 2026-10-30T22:35:53Z：
  main→execute_slot→slot_for；已核六個 evidence paths 的 coverage。deploy/ 不在索引，以檔案讀取補查。

## 固定行為與依賴

Asia/Taipei 週三／五 15:35；不補跑停機前 slot。正式資料只經既有唯讀 Bridge reader，
`wait-drive-session.py` 仍每五分鐘等待、16:30 絕對截止；完全沒研究原件便停止。
上傳沿 P1 launcher 的既有 identity opt-in 與 redaction；模型依序
`gpt-6.1-sol` → `gpt-6-sol` → `gpt-5.6-sol`，不另開製稿模型。

state/lock 固定主工作樹 `podcast/data/drive-feed/state/<YYYY-MM-DD>-<wed|fri>.{json,lock}`；
runs 固定 `podcast/data/drive-feed/runs`。休市／非週三五寫 `state/noops/<YYYY-MM-DD>.json`，不呼叫備料／uploader。
lock inode 不刪；DONE、STOPPED、未知 intent 都不能靠重啟重送。總 timeout 22500s，
涵蓋 preparation≤5700s + 3×uploader≤5400s；MemoryHigh=3G、MemoryMax=4G、CPUQuota=100%、TasksMax=256。

寫入只允許 inbox `1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`、method `1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW`。
brief 第三 folder `14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz` 僅供週評唯讀。
測試 inbox `1VU0wOKFfaPaPNpw1IZ3250recfAehnoV`、dryrun、outbox、root 皆禁寫；唯一 packet ID 沿原值最後更新。

## 唯讀驗證（不安裝／不寫 Drive）

```bash
cd /mnt/data/worktrees/p3-v3-06-release
python3 /home/chenkuichen/.config/jcv-development/shared-context.py check
XDG_RUNTIME_DIR=/run/user/1001 systemd-analyze --user verify deploy/systemd-user/jcv-podcast-drive-feed.service deploy/systemd-user/jcv-podcast-drive-feed.timer
TZ=Asia/Taipei systemd-analyze calendar 'Wed,Fri *-*-* 15:35:00 Asia/Taipei' --base-time='2026-11-04 00:00:00' --iterations=2
python3 podcast/tools/drive-cycle.py --verify-only --air-date 2026-11-04 --expected-episode ep69 --registry /home/chenkuichen/app/jcv-podcast/.tmp/codex15/registry.json --source-root /home/chenkuichen/app/jcv-podcast/.tmp/codex27/prod
```

`--dry-run` 是 `--verify-only` 的別名，只盤點本機既存快照，不讀 Bridge／正式機／Drive、不啟動模型，
不建 state／lock／run。日期只接受於此模式；實際 timer 一律使用真實台北時間及正式 active registry。
測試 fixture 證明日期 2026-11-04(Wed) 的 active ep69 會選 ep69；現存真快照只有 EP68，
故實測 `selected_episode=null`、`REGISTRY_TARGET_MISSING`，另列 EP69 brief、weekly-scorecard、sector-board 的缺件與正式原件路徑。
`VERIFIED_ONLY` 只代表盤點成功，必須另看 blockers／missing_inputs，不能當 EP69 已就緒。

## 待本人另案授權後才執行的安裝與啟用

先核開發 metadata 與上述 SHA／CI、既有 unit/drop-ins/重複 transient、in-flight 工作；
若目的 unit 已存在，先保存原 bytes／enabled/active 狀態並審差異，不能直接覆蓋。
確認 EP69 正式 registry 與原件 readiness 的原生讀回後，才於開發機本人 user session 執行：

```bash
install -d -m 700 /home/chenkuichen/.config/systemd/user
install -m 644 deploy/systemd-user/jcv-podcast-drive-feed.service deploy/systemd-user/jcv-podcast-drive-feed.timer /home/chenkuichen/.config/systemd/user/
systemctl --user daemon-reload
systemd-analyze --user verify /home/chenkuichen/.config/systemd/user/jcv-podcast-drive-feed.service /home/chenkuichen/.config/systemd/user/jcv-podcast-drive-feed.timer
systemctl --user enable --now jcv-podcast-drive-feed.timer
systemctl --user show jcv-podcast-drive-feed.timer --property=ActiveState,NextElapseUSecRealtime
systemctl --user cat jcv-podcast-drive-feed.service jcv-podcast-drive-feed.timer
```

啟用後自然 slot 會寫外部 Drive，需另案明確授權 packet／每檔一次額度及收據；不能只授權安裝就視為已授權寫入。

## 回退（本次沒有執行）

```bash
systemctl --user disable --now jcv-podcast-drive-feed.timer
systemctl --user stop jcv-podcast-drive-feed.service
rm -- /home/chenkuichen/.config/systemd/user/jcv-podcast-drive-feed.service /home/chenkuichen/.config/systemd/user/jcv-podcast-drive-feed.timer
systemctl --user daemon-reload
systemctl --user show jcv-podcast-drive-feed.timer --property=LoadState,ActiveState
```

停止 service 只處理本 unit 的 control-group。保留全部 state、lock inode、intent、runs、Drive 原件，
未知寫入先讀回、不重送。若替換過舊 unit，按安裝前收據還原原 bytes／drop-ins／原 enabled/active；
不在回退時刪 Drive、不重設已錄／發布狀態。
