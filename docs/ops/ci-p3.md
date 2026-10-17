# P3 專用 CI runner

預設 route 為 `[self-hosted, jcv-ci-1, jcv-podcast]`；repo variable `CI_HOSTED_AVAILABLE=true` 切回 hosted。變更 variable 後需要重新產生 workflow run；既有 queued job 不會自動換標籤。

`jcv-ci-1-p3` 是此 repo 專屬、每 job 重建的 ephemeral runner，OS user `jcvp3ci`；`/opt/jcv-p3-ci`、`/srv/jcv-p3-ci/job`、`/var/lib/jcv-p3-ci` 獨立，job 不取得宿主 gh/gcloud token。各 repo 的 work/home/tmp/toolcache/browser/shm 和 credentials 都隔離。root supervisor 停完整 cgroup、驗 MainPID=0 與 cgroup.procs 空，再清 workspace/credentials。

P2/P3/P4 可各跑一個 job，合用 `jcvextras.slice`：CPU 6–7、合計最多 200% CPU / 6GiB memory，各 job memory max 4GiB。P1 runner/workflow 保留原 CPU 0–5 / 24GiB，未改其檔案；P5 共用 P1。這是資源上限，不是每個 repo 的保留容量；超過 shared slice 記憶體上限可能使額外 repo job OOM，P1 不共用此 slice。

開發機既有 `jcv-ci-wake.timer` / `wake.lock` 掃各 repo 自己的 queued job 和子 job，repo 故障僅寫 `p3-hold.json`，不擋 P1 admission。P1 原 supervisor 用全機 Runner.Worker 判斷 idle30，涵蓋四個 repo；新 runner admission 重設一次 idle，空 listener 不永久保溫。註冊時只向此 repo API 即時 mint registration token，驗 guest SHA/version/echo-off 後由 SSH stdin 傳入，不搬宿主 token。

新增 controller 模組在 `~/.local/share/jcv-ci-control/per-repo-20261017-g1/` 的完整版本目錄，先 stage，最後原子換 `wake.py`，原 P4 模組不覆寫。lane hold 在此版本目錄內，暫時錯誤也會保留，須由 owner 核 native/GitHub 後解除，不會自行重試。月累計 running >=200h 只停額外 repo admission，保留 P1 原 236.5h 門檻與額度；不把額外 repo 用量推成 P1 global HOLD。

Serial port2 保留 P1、port3 是 P4、port4 的固定 hub 管 P3/P2；P2 請求以 lane=p2 選固定模組，無任意 command/path。P2/P3 分享 root transport，低權限 runner/檔案與憑證仍分開。P3 hub 是 P2 control 的依賴，維護時需一起驗。

部署僅由環境 owner 在本人指定維護窗執行，native metadata CAS、stop/start、所有 guest SHA/audit 通過才原子換 wake。來源及可重建非秘密 bundle／原 startup/wake／完整回退在 P3 `podcast/review/formal-cutover-2026-10-15/ci-per-repo-evidence/`。先讀共用頁/check 和該輪 install receipt；不能拿舊 receipt 猜當前 VM。新的 generator 尚未另建跨 repo release 工具，不執行先前 serial-only p4-prepare。

回退：同一無 job 維護窗、原 wake.lock 內停 admission；先確認所有 cgroup 無 worker，再還原本輪 startup/wake/原 P4 bundle 和 pin，停用新增 P2/P3 units，移除新增 metadata，保留 P1 payload/control/runner21。不能覆蓋後續 owner 的 metadata 變更。真正上線與 PR job/wake/concurrency 證據以 native receipt 為準；source/test 通過本身不代表已切換。
