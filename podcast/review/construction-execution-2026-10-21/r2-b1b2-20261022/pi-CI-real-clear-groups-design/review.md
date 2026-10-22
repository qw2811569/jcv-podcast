# ACCEPT_DESIGN_NARROW_P3_REAL_GROUPS

## 範圍與結論

已完整讀取 packet 內 16 份檔案；僅作靜態設計複核，未執行命令、測試、VM／metadata 操作或修改 source。未發現阻擋此窄設計的實際問題。

接受的唯一 unit 差異是 `exact.patch` 的固定 ExecStart：

```ini
ExecStart=!/usr/bin/setpriv --reuid=jcvp3ci --regid=jcvp3ci --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs -- /opt/jcv-p3-ci/runner/bin/Runner.Listener run --once
```

- baseline `before-runner.service`：`c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47`
- candidate `after-runner.service`：`f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e`
- patch：`bf5ba64eabd1b5235ef78fb8bbb61b5bd2f392bc012924e1b0aac55c9153d6a1`

這不是部署授權、CI host loaded 驗收、四 job 通過或尚未寫出的 CAS operator 簽字。

## 判斷依據

1. **修環境而非假造 groups 正確。** `observer-original.py` 的 `dispatch()` 在替換 synthetic bus 之前先要求真 `os.getgroups()==[]`；`typed-original.py` 的 `setUp()` 同樣要求空清單。`native-transaction.py` 的 `_ff_sealed_child()` 獨立讀取 kernel credentials，非 root 路徑不會再替自己清 groups。因此 observer mock 不能修正 real FF。三份原件 SHA 分別為 `df33666792729a6cd262bcc36e02f3ba33a21fc31c192798fe4614d7f19efb41`、`b17bf0a8466b71d9ddbc7328dcce56f0afec24bac34ba0c92d5d49e0859e80a4`、`9c4e919e15cbd090ac022a073c6702f6e9a9bcc9bf72e95372d57059869c935e`。
2. **fail-closed 與特權界線合理。** `!` 不是 `+`；特權階段只允許可信 `/usr/bin/setpriv` 及其必要 loader／library 執行，無 shell、可變 argv 或 root wrapper。依設計引用的 util-linux 順序，是 keepcaps → uid → gid → clear groups → caps 清理 → exec，不是先清 groups 再降 uid。任何必要降權步驟失敗都不得執行 Listener。五組 caps 最終全零仍需在 exec 後量測，不能把三個 caps 旗標解讀為 setpriv 尚未 exec 時所有 capabilities 已清零。
3. **sandbox／資源沒有被一行差異移除。** 前後 unit 的其餘內容相同；保留 NNP、mount／namespace、peer inaccessible paths、ReadWritePaths、UMask、control-group cleanup、CPU6–7、4G MemoryMax、50min deadline。MemoryHigh 實際為 **2G**，不是 4G；shared6G slice 與 workflow45min 必須保持。`!` 不應被視為允許 root job；可信 setpriv 的固定降權才是關鍵。
4. **帳號環境與 primary gid 存取不必放寬。** `User=`／`Group=`、明示 HOME／PATH 等 Environment 與 WorkingDirectory 保留；setpriv 未要求 reset-env，也不會經 nologin shell。`p3-install.sh` 的兩個 root:jcvp3ci 0750 目錄可由保留的 primary gid 存取，無須把 primary gid 再塞回 supplementary groups。仍須 fresh 證明帳號、home、runner 路徑與必要存取，不從 install 腳本推定現場狀態。
5. **負證據未被改寫。** `actual-third-negative.json` 記錄 HEAD `19d9da8610152a845991db1d6875d6239f261cb4` 的 operator job `119792023655` 在 observer step 失敗；本地 negative log 的五次失敗都停在 invocation 前置條件。它們不是 typed72 或完整 CI 已跑完的證據。
6. **Root 元件證據支持語意，但不跨界。** raw SHA `789641526ab4fb13d62180874ff567f7bf6a83b9bf2e0b5bd3a73e7bb1ecbf69` 與 audit SHA `e8d84c5ae5c503b5e6f26f58c119afb3a414b10c9ef23f17938e01af86c9ed2c` 相符：before CapInh=`0000000000200100`、13 groups；after 同非 root uid/gid、groups=[]、五 caps=0、NNP=1，且 readonly/home/private-tmp probes 保留。baseline raw 的 FAILED 源自把 after 目標錯套 baseline；分開 audit 而不重寫 raw 是正確處理。這是單一 UUID 下 before／after 兩個私有 systemd255 unit；其 SHA `2d0c3f54…`／`bcf78562…` 均不是 CI candidate `f604…`，也未覆蓋完整 CI sandbox／slice／Listener。

## 最小實作約束（不新增框架）

- 按 Root 已收窄的方案，只改 unit 一行、既有 operator 前置 witness、既有 P3 guard test；不採 `bb1449d` fixture，不改原20 tests／Native6／28／36／507、M1 fast body 或既有19 commands。
- 前置 witness 必須 fail-fast 檢查實際 uid/euid、gid/egid 與 passwd primary gid 一致且非零、真 groups=[]、CapInh/Prm/Eff/Bnd/Amb **全部**為零、NNP=1；不能只印值或只檢四組 caps。unit bytes 要與 checkout 的受審 source SHA 相等。
- guard test 應鎖定唯一有效 ExecStart、固定完整 argv 與 User/Group；不能讓只存在註解中的字串取代有效設定。
- candidate 固定使用名稱解析；若現場帳號或 binary 不符就停止，數字 uid/gid 替代也屬新的 exact bytes，不能自動改掉後沿用本簽字。

## 剩餘 native 證明與操作邊界

1. **變更前**：目前四 jobs 全終局；fresh ALLLANES workers/listeners 與 all-repo demand 全 idle；持有既有 controller nonblocking lock。不取消或停止他人 job。
2. **另審 operator exact packet**：server fingerprint CAS、metadata before/after、C9 exact 回退；只允許 P3 bundle 內 unit 與 startup 唯一 bundle hash 改動，其他 metadata／bundle 成員全部 byte-exact。依既有授權只在 idle CI 窗停機、確認 TERMINATED 與回讀，再自然開機；本報告不批准未提供的實作。
3. **可信執行鏈**：fresh host systemd／setpriv 版本、`jcvp3ci` passwd/group 與非零身份；setpriv 及其路徑／依賴為 root 控制且 worker 不可改寫。root 執行階段的環境不得受 job 注入。packet 未提供 CI host 的這些 live 收據，也沒有 systemd/util-linux 上游完整原始碼，本審不冒稱已獨立核過上游各行。
4. **自然新 boot／新 Listener**：分開保存 source、persistent metadata、installed 與 loaded 證據。FragmentPath bytes=`f604…`、無非預期 drop-ins、NeedDaemonReload=no；有效 ExecStart／旗標讀回必須證明 setpriv 與 no-setuid，不能只靠磁碟 SHA 或 RuntimeMax50 推論。保存 invocation／MainPID／self cgroup 與實際 credentials/caps、50min／CPU／memory／sandbox readback。
5. **同一受審 tree 的完整四 jobs**：原 observer、typed72 與 real FF 全走原入口且零 skip；保留完整 checkout-tree／source witness、原19 commands、45/50min、cleanup 與其他 lanes 不變證據。Root 私有 probe 或 guest 的一般 User= audit 都不能代替它。

### 建議主責驗收命令

僅在上述授權與窗口成立後，由主責在正確 repo／CI host 執行；本 worker 未執行：

```sh
python3 -I -B scripts/ci/test_p3_ci.py
systemctl --version
/usr/bin/setpriv --version
getent passwd jcvp3ci
id jcvp3ci
systemctl show jcv-p3-ci-runner.service -p FragmentPath -p DropInPaths -p NeedDaemonReload -p ExecStart -p ExecStartEx -p RuntimeMaxUSec -p MainPID -p ControlGroup -p AllowedCPUs -p MemoryHigh -p MemoryMax -p Slice
sha256sum /etc/systemd/system/jcv-p3-ci-runner.service
```

完整 native 驗收沿原四-job workflows 與既有19 commands，不另造替代 suite。尚缺：新 witness／guard test／CAS operator exact source，以及 CI host fresh installed/loaded/credentials 和同樹完整四-job 收據。
