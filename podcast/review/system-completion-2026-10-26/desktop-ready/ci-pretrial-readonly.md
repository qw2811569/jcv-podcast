# H1 前門：18:43–18:44 UTC 只讀現況

2026-10-26。shared-context **revision94／PASS**，physical `/home/chenkuichen/app/jcv-podcast`、host jcv-code-dev。沿Git84 `docs/ops/ci-p3.md`及原installed manager讀取；沒有wake／dispatch／register／audit／清HOLD／改VM、metadata、權限或外部checkout。native trial仍0，這份資料不代Root source／原Pi採用。

原件在 [ci-pretrial-readonly](ci-pretrial-readonly/)：只保允許的metadata。未讀／印／存token或私鑰值；失敗stderr只留分類，不保存未知文字。持續運轉的原timer可能自然更新自己的狀態，本輪不干預。

## 目前可核的前門

| 項目 | 本次實際讀回 |
|---|---|
| VM身分 | GCE describe：jcv-ci-1／jcv-code-dev-20261005、instance955611109486997079、t2d-standard-8、**RUNNING**；lastStart=2026-10-26T13:05:07.846Z。未由runner0猜VM |
| owner timer | jcv-ci-wake.timer enabled/active；service inactive、MainPID0、ExecMainStatus0；last trigger18:42:13Z |
| HOLD／保溫 | global wake-stop、P2/P3/P4 hold、witness-until均absent，未刪除任何檔 |
| P3 GitHub | queued／in_progress／pending／waiting各total_count0、repo runners0。各讀均完整首頁且count0；非全機無工作 |
| 月時計算 | 原spend config 53區間，只在記憶體沿原算法裁當月：**158.371770143h**；P3/peer admission門200h、P1原門236.5h，config monthlyHourCap240。當下低於兩門；未寫config，非實際帳單／信用餘額 |
| 成本配置 | CI hourlyUsd0.391328；該project配置於old-test-ci pool，budgetUsd300／warn50。不是CI獨占300元或餘額300元；原113美元模型不由此重算改門 |
| CI磁碟 | GCE原disk3379757425205947991，100GB pd-balanced／READY；P3 live status freeBytes **92,085,035,008**，大於原admission30GiB=32,212,254,720 |
| P3 loaded profile | live service inactive、MainPID0、ControlGroup空；AllowedCPUs6-7、MemoryMax4,294,967,296（4GiB）、CPUWeight10；job quota infinity受兩CPU與extras slice限制 |
| shared extras | P2/P4亦inactive/MainPID0；jcvextras.slice AllowedCPUs6-7、CPUQuotaPerSecUSec2s（200%）、MemoryMax6GiB。這是共用總上限，非每lane保留容量 |
| P1獨立運作 | **active／MainPID1714981**、Allowed/EffectiveCPUs0-5、MemoryMax24GiB；沒有停止或改動，不稱全VM quiet |

P3 fixed serial `status` 真回時間18:44:42Z，guest control SHA `6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb`、wrapper SHA `e0b6451b1975b4d754764ff18c161e035a91f5ffe5bf82b30b2c5d36e67b734f`、runner2.338.0／commit197ca027…已由原入口核對。只呼status，未mint／傳registration token。

## Admission與不能先push的原因

原P3入口：`~/.local/share/jcv-ci-control/per-repo-20261017-g1/p3-wake.py`。固定repo，匹配queued job：必含self-hosted／jcv-ci-1／jcv-podcast，額外只允linux／x64。該原路徑沒有workflow名／job名／head SHA或job ID allowlist；四種run狀態下列出合labels jobs，無HOLD且月時未到200就交原admit。

因此timer開著時，合法feature push產queue就可能自然註冊／啟動；不能先推再假設有人工job-ID HOLD。**先Root source／原Pi採用與H1排程允許，後feature push**。這次無queue，也未執行會DELETE舊runner／mint token／reset idle的admit。

`wake.py --status`不是純讀：main先呼spend()覆寫config，status又append log。本輪明確未跑它；只用已核fixed `p3.serial(known,'status')`，月時另純記憶體計算。`guarded_demand`錯誤會寫hold，也未執行。

## 真缺欄位，沒有擴probe補造

現行P3 public fixed ops只有status／register／audit；status snapshot沒有 **RuntimeMaxUSec、MemoryHigh、fresh credential存在性、fresh scratch數量或current cgroup.procs／整個P3 UID殘留census**。現有fresh資料只證P3 service inactive/MainPID0，不能代以上全項。

recentReceipts最後cleanup-after是 **13:05:40Z**，當時mainPid0／credentialsRemoved=true／scratchEmpty=true；它是歷史原件，不把18:44取回時間倒填成fresh清場。audit會真寫probe／清scratch，register會啟runner，均不為補只讀證而呼叫。沒有改probe／guest／metadata或用SSH注key取得任意root shell。

若原owner已有另行核准的root只讀通道，所需**下一命令**是：

```bash
systemctl show jcv-p3-ci-runner.service \
  -p ActiveState -p MainPID -p ControlGroup -p AllowedCPUs \
  -p MemoryHigh -p MemoryMax -p RuntimeMaxUSec
```

另需只查 `/opt/jcv-p3-ci/runner/{.runner,.credentials,.credentials_rsaparams,.env,.path}` 是否存在、`/srv/jcv-p3-ci/job/{work,home,diag,tmp,toolcache,browsers}` 件數，以及實際ControlGroup的cgroup.procs。**這些尚未執行；原fixed status不能帶任意command/path，也沒有可假填的新readback op。**原owner無合法既有通道時保UNKNOWN，交Root／Pi裁是否可在已接受H1 job內沿既有source-readback補欄位；本文件不替它簽已過。

所有數字是上述UTC快照。Source/Pi尚未採、CI job尚未啟、原版完整cleanup或loaded50min新讀回未取得；H1推前如有時間／狀態漂移，Root仍沿原入口重讀，不用本次HOLD absent永久放行。
