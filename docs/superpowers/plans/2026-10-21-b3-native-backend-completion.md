# B3 真原生 backend 補完派工

原施工單：`2026-10-20-p3-completion.md` B3。本人續作及雲端平行派工原話在 `podcast/review/construction-execution-2026-10-21/cloud-parallel-dispatch.md`。主責與 Pi 審核，Cloud 子對話實作；不重問授權。

## 必須補完的缺口

Cloud r2 已載入 canonical Plan／Permit／五欄 Capture，但 `host_session()` 把全部實作交給未提供的 `/usr/lib/jcv-podcast/friday_native_host.py`。collector、trusted gate、lossless backup、WAL、closed action、root→owner、CAS recovery 均仍需程式；不把它們稱為只缺部署設定。

此外 `native_entry` 的 JSON 需要 release 欄位，卻把它原封傳給只接受 plan/authorization 的 execute；authorization 未從實際 plan 推導，且沿 R13 固定舊 target 的 validator。這些由主責整合修復，不能靠外部 factory 遮蓋。

原 SOURCE.json／28 檔 bytes、nativeAllowed:false、formal:false 全保留。canonical Plan、Permit(bindings,expires_monotonic)、Capture 五欄與 snapshot/COVERAGE 不另造。新增三個實作模組屬原計畫要求的「兩個 native production 檔及實際 import 閉包」；全部進 NATIVE-SOURCE 與 runtime pins，移除不存在的外部 code factory。程式碼不從 config、plan、CLI 或 env 動態指定。

## 分工與固定介面

共同介面以候選工作樹的 `scripts/friday-operator/NATIVE-INTEGRATION.md` 第 8–10 節為最終權威；下文 r2 methods 是需求索引，不覆蓋統一 step／sealed-intent readback／phase schema。Pi 三輪原件保留，最後唯一 accessor 缺口按 Pi 明示最小修法由主責補齊並接受派工；未將 REJECT 原文改成 ACCEPT。

主責擁有 native_adapter.py、native_entry.py、test_native_adapter.py、NATIVE-SOURCE.json、package／workflow／runtime manifest、來源合版與所有 VM 操作。三線各擁有以下單一模組及同名 test；不得改別線或外部 checkout。

共通 constructor 輸入 `config`（host-local 受信任設定的已驗物件）、`contracts`（主責提供的既有 canonical modules/classes）、`release`（已驗同版 artifact／plan／CI／review 描述）。modules 不 import native_adapter，不建立不同身分的 canonical classes；主責 factory 傳相同的 contracts。

1. **Trust 線**：`scripts/friday-operator/native_trust.py`、`test_native_trust.py`。交 `load_host_config()`、`verify_release(config, release_id, plan_bytes)`、`derive_request(plan, *, plan_file_sha256, release)`、`TrustedGate(...).authorize(request)->Permit`。固定 root-owned data trust store，不讀任意 code module。逐一驗當版 source/tree/artifact／runtime manifest／plan bytes 與 reviewed-plan／root/Pi 真原文 hash／完整 CI receipt；拒 REJECT、過期、來源不同、request 自稱已通過。實際同模型 review 不冒跨模型，原政策所需的 family 證據缺少就拒 production。Permit 全欄綁定實際 plan，monotonic expiry 每 phase 重驗；不接受獨立的 caller authorization 代替 plan binding。
2. **Capture 線**：`scripts/friday-operator/native_capture.py`、`test_native_capture.py`。交 `NativeCapture(config, contracts, release).__call__()->Capture`、`inspect()`（可報 truthful gaps）。真 metadata／同 revision+SHA shared check、physical repo/origin/HEAD/index與staged delta、tracked/dirty/untracked/ignored/父目錄碰撞／aliases／全部 EP+runtime／六保護／全部適用 units/templates/dropins／disk+loaded pins／root proc/fd/cgroup／locks／filesystem與free bytes，採既有 collector/schema。原件只輸出 hash/metadata，private catalog 留本機。每次 fresh，漏 scope／race／permission 就 gap/refuse；不能空物件或硬寫 coverage=true。Git 在任何可能觸發 helper 前拒 filters/fsmonitor/hooks／外來 index/env，並以固定非零 owner執行封閉命令。
3. **Transaction 線**：`scripts/friday-operator/native_transaction.py`、`test_native_transaction.py`。交 `NativeBackend(config, contracts, release, collector)`，依 r2 既有 methods：checked_lease、prepare、actions、predict、mutate、commit、recover、restore_lease、restore_owned。必須真實實作，不回傳待別人實作的 callback。使用實際 P3 production lock 協定，原 open-description／inode／token／PID／owner／source 綁定；check 不重新 acquire。不刪既有鎖、不停止 active writer，busy 等自然收尾或拒絕。

## 交易與完整比較

- 先取得批准的完整 baseline、驗 artifact、容量及 lossless backup/readback＋durable WAL，才做任何 lease marker／timer／code/config/unit 副作用。若 kernel guard acquisition 不改檔，可在 backup 前僅持 FD；marker 等自有新增效果另有 WAL。
- lease 取得不吸收新 fresh baseline。主責把 canonical 原型的 acquisition effect 規則接回：只准可證的本交易 marker/FD/inode delta，其餘完整 Capture 必須仍等於已批 baseline。
- 固定 actions：hold 原先 active 的未來 timers（不 stop service）、驗 source artifact／必要 Git objects、ff-only、既定 config append/pins、固定三 unit install、daemon reload、實際適用 lanes verify-only、原 timer enabled/active 精確恢復與新 deadline 狀態。封閉 argv，沒有任意 shell/content/delete/module。
- predict 只依既定 action 與可證 owned syscall result 更新預期 Capture；不可把 collector fresh actual 當新 baseline。parent/child、replace、unit、verify、resume、restore 各邊界完整 release+lease+Capture 比較。
- 4GiB reserve 加真 backup upper bound／同 filesystem headroom，gzip/archive bounded streaming、每筆型別/bytes/hash/mode/uid/gid/symlink target/raw index、完整 write+fsync+directory fsync，備份可讀回再動作。原件與秘鑰不傳出主機。
- Git ff 保留原 dirty/staged/untracked/ignored，拒覆蓋碰撞。WAL 記 exact owned outcome。CAS rollback 每一檔/HEAD/index/config/unit/timer 都先比自己的 after state；任何後續他人改動保留並拒盲蓋。不能 reset --hard 或整個 runtime restore。父目錄與暫存檔也只清自己可證的新增物。
- 捕捉/比較使用既有 semantic 規則；不刪 required private observations 來讓 digest 相同。自然 volatile 欄位只照原契約處理，自身 kernel/lease delta 逐項宣告。

## 主責整合

- factory 寫在 native_adapter 內，固定載入三個 repo modules 與 root-owned data config；逐檔驗所有 native import closure、原 SOURCE/28 檔。沒有 `/usr/lib/...` 隱藏第四個實作。
- native_entry 嚴格解析固定 CLI、整個 JSON bytes SHA 及 release；把 envelope 與 canonical Plan 分開，從實際 plan＋受信任 release 推 request，拒多餘 authorization／runner／code 欄位。inspect 可唯讀報 gap，apply/restore 必須完整有效。
- 新 validator 以當版 trusted release 動態 target/tree/manifest/counts 作 exact binding；不改原型 TARGET/MANIFEST、不 monkeypatch synthetic，不沿 34975bb／0e84 等舊 anchor。
- 新來源固定後補 runtime closure pins、operator CI membership；保完整 M1 和 Friday 各 suite、無新 skip。專機 CI 無額外 root privilege；unprivileged CI 驗正確 refusal＋純 FS/Git 交易元件，root→非零 owner 的真 kernel 正例另在 Cloud 私有 FS及 D1 同入口實證，不以假 UID/GID或 CI sudo 授權代替。

## 驗證與 Done

各線實作前先 RED；交精確 source SHA、命令、退出碼、完整 raw log 與最小 report。主要正反例：跨 plan 借 Permit／錯 tree／缺或過期雙簽；完整 catalog 漏檔與外來 untracked bytes/mode/owner/symlink／source/filters/index；原 lease FD/path/inode/source 失效；reserve/backup drift；每 phase 外來 drift；partial write/child timeout/crash restart／only-owned CAS 保全；同一 production CLI 正例及未 provision/錯主機拒絕。

各線分別執行：

```bash
python3 -I -B scripts/friday-operator/test_native_trust.py
python3 -I -B scripts/friday-operator/test_native_capture.py
python3 -I -B scripts/friday-operator/test_native_transaction.py
```

整合後再跑 test_native_adapter.py 與原 run-checks.py，原 79 項 SYNTHETIC 保留。私有 VM/FS fixture 不冒 native metadata/systemd 真證據；D1 真 staging 單獨驗 unit/config/完整 capture/restore，完成或失敗都停機讀 TERMINATED。

工程 Done 是三個實作與固定 factory／entry 確實存在、正反例與 source review、完整 same-tree CI；不能以三份介面或沒 provision 為完成。D1/D2 仍按原 DAG，缺真人／日期／真跨模型或 P2 原生交付不代簽。

回退：保持 r1/r2 退件 worktree／diff，三線只寫自己的新檔；主責未接受前不合 M2。Source 退件保原失敗與最小具體缺口，改的是確切壞掉的元件，不再自動疊未知 factory。
