# 兩項窄範圍審查

- **CI_WORKFLOW_ACCEPT**：接受本包 workflow 差分；不是 loaded50／完整 CI job 的 native 驗收。
- **PROC_DESIGN_ACCEPT**：接受 F6 最小修法設計；不是尚未交付的 production patch／完整 Capture／NativeSession 驗收。

本輪只讀封包，未執行程式、測試、shell 或 VM 操作，未重審 F1。Root／Pi 同屬 OpenAI，不構成跨 family 簽字。

## 1. CI loaded50 job witness

審查對象：`packet/friday-operator-ci.yml`（SHA256 `3b98303e8c2814bd7878f2827b420fe3b65878d00f73364347b10d84805f6bcc`）、inline、patch 與 preparation 收據。

未找到本差分的確切阻擋反例：

- YAML literal run block 的 heredoc 與 Python 縮排一致；step 無條件執行，位於原 contracts 前。失敗會阻止後續預設 success steps；原 negative contracts 未被刪除或改寫。
- `/usr/bin/busctl` 的顯式 `--address=unix:path=/run/dbus/system_bus_socket` 不採 ambient DBUS 路由。使用固定 unit 的 `GetUnit`，再向所得 object 取 typed properties；沒有 `LoadUnit`、設定 property、sudo 或修改 controller／metadata／Worker。
- loaded `RuntimeMaxUSec` 必須是整數 `3000000000`，不是從檔案推算或把期待值冒充讀值。另驗非零 jcvp3ci uid/gid、active、正 MainPID，以及自身 cgroup 等於／隸屬回傳 unit cgroup，不能只拿另一服務的 budget 作證。
- fragment／所有 drop-ins 均由 systemd 回傳路徑取讀：絕對且正規化、leaf no-follow、root-owned regular、不可 group/world writable；原 FD 的讀取長度、前後 metadata 及 pathname lstat identity 必須相同，再由實讀 bytes 計 hash。輸出先有 readback，再有成功 witness；錯誤不會印成功 witness。這是「loaded 值＋目前盤上來源」證據，不宣稱盤上 bytes 就是 manager 載入當時 bytes。
- 新邊界為固定 bus socket 連線與唯讀 DBus 呼叫、檔案讀取及 stdout；未見新的控制面 mutation。

**待真 job 核對，不能先判失敗：** runner 的實際帳號／gid、cgroup v2 `0::` 格式及 unit 歸屬、固定 socket 的可見性／讀權限、busctl JSON 支援、unit source 可讀且非 leaf symlink。這些 guards 沒有要求 interactive login、TTY 或 user-session bus，靜態上未見無意排斥一般 system service context；但包內沒有現場證據。若不符應保留原始失敗診斷，不以 sudo 或假讀值補通。

preparation 記錄 inline/parser 通過；brief 所述 trust42 PASS 亦僅引用主責紀錄，本輪未重跑且包內無其完整原件。實際 same-tree job、loaded50、完整後續 contracts／cleanup 仍 pending。

## 2. F6 proc enumeration 設計

審查對象：`packet/F6-proc-enumeration-work-order.md`、probe 與 root 收據，以及 `native_capture.py`、原 `native_collector.py`。collector 實檔 SHA256 與收據的 `2763e6785bdf6b8efa5721f8e1fd5bc414d64a8b70a7b3ced07bdd9f553bd3c2` 一致；capture 亦與收據的 `5a18ef90254811e11cd73c63c9bbb657e2f2314af52b136b4ec0a816b0ddf6fa` 一致。

- 原 `proc_audit` 只有 `type(b) is NativeBackend` 才 self-skip；`_RealReader` 不符合。materialized FD 名單保留已關的 enumeration FD，能解釋實際 Root self-only `FD_RACE`，不是把 owner euid1001 的 permission gap 誤當 root 結果。
- prototype 的 generator 在 `with os.scandir(self)` 內 yield；原 collector 的 `for fd in ...iterdir()` 不先 materialize。因此 consumer 做 readlink／fdinfo 時，generator 仍懸停於 with 內，包含最後一個 yield 的 enumeration FD 仍活著；迭代結束才關閉。path subclass 經 `/` 傳到 fd 子目錄，沒有換 reader type 或跳過自身 FD。
- root `/proc` 的 `sorted(...)` 仍只 materialize PID paths，不會預先耗盡各 PID 的 fd generator。沒有新增 PID／FD 過濾、catch、retry 或較鬆 scanner；其他 PID 的原 FD 迴圈、start/end startTicks 比較均保留。
- foreign FD 消失且 PID 仍活時仍走原 `FD_RACE`；原可觀測 PID reuse 仍走 `PID_REUSED`。整個 PID 已退出時原 collector 本來可能略過，此修法沒有新增或擴大此行為，也不把既有 audit 說成無競態的原子快照。consumer 的 gap/coverage 路徑必須原樣保留。
- 採用包內 euid=0 收據：self-only PID 根列舉是 **SYNTHETIC**，FD syscalls 是真 `/proc`；原路徑拒絕、prototype idle 接受 `[]`、同 PID 真 O_RDWR repo FD 被原 collector 捕獲。whole-host 原／prototype 都拒 `FD_RACE`；不能稱整機通過。

接受的最小交付仍限固定 `/proc` receiver 與 consumer tests，不准先將 fd iterator list/sort、加入 selfskip、偽裝 NativeBackend，或更動 SOURCE28／canonical schema／coverage。prototype 的 context 能保正常耗盡關閉；early-stop／exception 的及時釋放仍須測試證明，不能把 suspended generator 的 with 當無條件即時清理保證。

## 主責後續驗收與缺件

在授權的非正式工作樹、同一 frozen source 執行：

```sh
python3 -I -B scripts/friday-operator/test_native_capture.py
python3 -I -B scripts/friday-operator/test_native_trust.py
python3 -I -B scripts/friday-operator/test_native_adapter.py
python3 -I -B scripts/friday-operator/test_native_typed_restore_canonical.py
python3 -I -B scripts/friday-operator/run-checks.py
```

F6 必加：重複真 self idle、own RO／O_RDWR／close、真 foreign child writer、foreign FD 在 PID 活著時消失、PID-reuse 拒絕、iteration exception／early-stop 無 FD leak，以及原 phase／owned-lease writer row。限制 PID 根列舉的測試須標 SYNTHETIC；不得以整機背景 race 未消失為由吞錯。

本包未附新的 implementation／`test_native_capture.py`，尚不能審測試覆蓋或 production diff；capture47／adapter32／typed72 等計數須在最終同版重驗，不沿用舊數字宣稱完成。

CI 主責應取得 exact reviewed tree 的真 workflow run，再留存：

```sh
gh run view "$RUN_ID" --repo qw2811569/jcv-podcast --json headSha,event,status,conclusion,jobs
gh run view "$RUN_ID" --repo qw2811569/jcv-podcast --log
```

核對 head／checkout tree、job identity、兩種 witness 完整輸出、後續原 gates 與 cleanup。不得在一般開發帳號直接執行 inline 的必敗結果，冒充 self-hosted service context 已失敗。完整 native/session 與跨 family 差分簽字仍待原 gates，兩項 ACCEPT 均不授權部署。
