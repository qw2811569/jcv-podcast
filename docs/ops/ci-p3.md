# P3 CI 專用 lane

podcast-ci/fast 保留原 runtime tests 與 6 分鐘 timeout。預設 labels 為 `self-hosted,jcv-ci-1,jcv-podcast`；只有 repo variable `CI_HOSTED_AVAILABLE=true` 使用 `ubuntu-latest`。

獨立 OS user `jcvp3ci`、runner `jcv-ci-1-p3`、`/opt/jcv-p3-ci`、`/srv/jcv-p3-ci/job`、`/var/lib/jcv-p3-ci`、serial port4。每 job 都是 ephemeral，root supervisor 在 cgroup 退出後清 scratch 與 runner credentials；不注入 P1 Git cache。sandbox audit 同時核 P1/P4 私有目錄、metadata、私有網路、IPv6、IPC/shm 與 secret environment。

開發端既有 wake controller 在原 wake.lock 內載入 p3-wake.py；P1/P4 queued demand 優先，P3 active 時不新增其他 lane。P3 的錯誤僅寫 p3-hold.json，不寫全域 HOLD；無法證明 P3 inactive 時暫緩 admission。既有 monthly cap 與 idle30 不變。registration token 由 P3 repo endpoint 即時取得，hash/version/echo-off 檢查後走 stdin，不落檔或寫 log。

環境 owner 需依核准空窗在既有 startup/metadata 入口部署，不直接 SSH 繞 protocol。P1 queue 空或已暫停、沒有 job 執行且 runner idle 後，公告至少10分鐘；取得 wake.lock 後重新核三條件、metadata fingerprint 與來源SHA，任一漂移退出。只新增 P3 metadata bundle 與 startup suffix，原 P1/P4 bytes 保留。失敗恢復舊 wake/startup，停用自有 P3 units，不能移除 runner21 或修改 P1 workflow。

固定 `retire` protocol 會清自有 P3 runner 並停用 P3 units，供 owner 回退使用。正式服務部署另案，本 CI lane 不操作 jcv-dev。安裝、native audit、GitHub PR job、cleanup、共用profile refresh 各自讀回；本機 tests 或檔案存在不代表上述各步已驗收。

P3 runner 的 systemd RuntimeMaxSec=10min（workflow 6 分鐘加清理餘裕），取消排隊工作也不能留下無限 listener。共用累積 runtime 達200小時後停止新增P3需求，保留P1原236.5h admission閘門；P3不因此觸發全域HOLD。
