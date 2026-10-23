# C14 當前 CI admission 診斷

**目前阻點是單一 P3 runner 被既有舊版 operator job 佔用。** 14:31–14:33（Asia/Taipei）原生查得四個 `ec73290ba667d5dfaa6628ea28c4aaa46f10b555` PR jobs 尚未獲派 runner；同 repo runner 127 已 online/busy，正在執行另一個舊 head 的 operator job。VM 原生 RUNNING，controller 上次執行成功。這份唯讀診斷不是最後同樹 CI 接受，最終 source 尚未凍結。

## 原生 GitHub 證據

查詢時間 2026-10-23 06:31:55–56Z；兩個 requested run 都 attempt1／queued／conclusion=null，head 均為上述 ec73290b：

| job | run ID | job ID | status | runner_id | steps |
| --- | --- | --- | --- | ---: | --- |
| bug45 | 39910936665 | 120273544127 | queued | 0 | `[]` |
| fast | 39910936665 | 120273544387 | queued | 0 | `[]` |
| friday-cards | 39910936665 | 120273544473 | queued | 0 | `[]` |
| friday-operator | 39910936582 | 120273534111 | queued | 0 | `[]` |

[podcast-ci run](https://github.com/qw2811569/jcv-podcast/actions/runs/39910936665)／[operator run](https://github.com/qw2811569/jcv-podcast/actions/runs/39910936582)。四 job 的 labels 均為 `self-hosted,jcv-ci-1,jcv-podcast`；`runner_id=0/steps=[]` 表示尚無目標測試執行證據。

repo runners 原生 total_count=1：`127 / jcv-ci-1-p3 / online / busy=true / 2.338.0`。隨後只展開原生 in_progress 列表內唯一 run，再核其 jobs，對上同 runner127：

- [舊 operator job](https://github.com/qw2811569/jcv-podcast/actions/runs/39904772925/job/120254064175)：run `39904772925`、job `120254064175`、head `b761ef09ee05fbce12b46bb62d1fa2ffe76d917c`，started_at `06:20:32Z`。
- 06:33:35Z 仍 in_progress：step21 `Native full typed restore and primitive boundary contracts` 自 06:24:16Z 執行中；step22 完整 checkout/tree witness 尚 pending。只列當下階段，不宣稱 hang、錯誤或已通過整包。

## Controller、admission 與 VM 各自的證據

先讀本 repo `docs/ops/ci-p3.md` 與 shared context，`shared-context.py check` 本輪 PASS revision84、state SHA `a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0`。physical cwd 是 integration P3；目前 host 是 `jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。runbook 明載 P3 每 job ephemeral、同時一個 P3 lane；不從其他 repo runner 或正式機借 lane。

| 層 | 實讀結果 | 能證明與限制 |
| --- | --- | --- |
| controller user timer | `jcv-ci-wake.timer` loaded/active/waiting；last trigger 14:31:03 CST | 已載入並排程；未 start/stop 任何 unit。 |
| controller oneshot service | inactive/dead；`Result=success`、`ExecMainStatus=0`、14:31:49 CST 結束 | 與 timer 等待下輪相符，不能把正常 oneshot inactive 當故障。 |
| 已知 admission hold | `wake-stop.json`、version 目錄 `p3-hold.json` 均不存在 | 只證這兩個已知入口未 hold；未清鎖／重設狀態。 |
| controller 近四次 poll | 06:26:17、06:28:12、06:29:58、06:31:49Z 都有 `p3-runner-active`，demand12，含本次四 jobs | controller 已看見需求，保留現有 active worker；未展開其他八筆需求或推定精確排隊順序。 |
| CI VM 原生 describe | `jcv-ci-1`、project `jcv-code-dev-20261005`、zone `asia-east1-b`、instance ID `955611109486997079`、`RUNNING`，exit0 | 原生 VM 電源狀態；不是 guest 全健康、全部 timeout 或 cgroup 簽收。 |
| read permissions | GitHub 原生 GET 與明確 account/project/zone 的 gcloud describe 均 exit0 | 本輪未遇 read-auth 失敗；未 mint runner token／測 serial/SSH 或 successor 註冊。 |

JSON 留全部實際 argv、時間、exit/stdout/stderr；GitHub run/job/runner 原回應及必要原生 projection 都保留。controller log 只保存最後8筆明列非秘密 status/count 欄位及每原行 bytes/SHA，不列 token、env 或整份憑證。runbook/workflow/controller unit/source 的當時 bytes/SHA 亦列出；本機 source 快照不冒 remote job checkout witness。

## 下一個合法步驟與 missing

保持既有 queue 與 worker，等待舊 operator 自然收尾；CI owner 接著唯讀核對四個目標 job 是否獲派 runner 及逐步執行。這次不取消、不重跑、不開機、不 restart、不換 route、不移 hold/lock。如果超過既有受審預算或收尾後仍不釋出，先取得 exact job/controller/guest 新證據，再由原 CI owner 判斷下一案；本票沒有授權環境修復或 job mutation。

仍缺四個目標 job 的完整結果、直接 guest systemd/cgroup/worker/budget/boot 回讀及下一次 ephemeral admission 能力；目前不能保證順序或 ETA。step5 顯示成功但這次未抓其 raw log，不能藉此補簽 loaded budget。queued 本身不等於無 runner，也不等於 CI VM 故障。

**最終 source 尚未凍結。未來仍需在 root 封存的 exact 最終同樹完成四個 required jobs 與 checkout/tree witness；不可混用 ec73290b、b761ef09 或別次綠燈。** 本操作只有兩組唯讀證據：GitHub admission/runner；controller＋明確 VM。未跑 suite／模型、未網路 research、未 Git/index、未碰外 repo checkout／持倉看板，未改 source、環境、credentials 或原紀錄。

