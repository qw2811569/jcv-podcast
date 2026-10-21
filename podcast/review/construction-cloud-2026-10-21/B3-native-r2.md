# B3-native r2 修正輪施工簡報

## 判定與證據邊界

本輪從指定 `f923de7345c7838ad40af69e11c749142135282a` 的 REJECT 原件施工，branch 為 `p3/cloud-b3-native-20261021`。修改範圍只有四個 B3 檔與本簡報；原 `SOURCE.json`、28 份 source、package/workflow/runtime manifest 均未修改。

這是 **source 修正，不是 EP65 圖卡完成，也不是 native host／staging 驗收**。Cloud 沒有正式 root/Pi 當版簽章、主機 metadata、完整 unit/drop-in、雙 host shared、root proc/fd/cgroup 或 loaded pins，因此 D1 仍待主責於真主機驗證。程式對缺少這些 observation、coverage false、contract gap 或未 provision host factory 均 fail closed，沒有用空物件或 `coverage:true` 補證據。

## 已修正

1. 刪除替代 `Plan`／`Permit`／`Capture`。adapter 以 immutable SHA pin 載入 R13 `Plan`、`Permit(bindings, expires_monotonic)`、`SNAPSHOT_KEYS`／`COVERAGE`，以及 R14 五欄 `Capture`；再以 R15 `_capture`／`_validate` 做完整 schema 驗證。R15 的 `CaptureGuard` 仍維持 SYNTHETIC authority，本輪沒有翻旗標或 monkeypatch。
2. `verify_source_closure()` 逐一核對 `SOURCE.json` 28 筆 path／bytes／SHA，且實際消費 `sourceRowsSha256`；`SOURCE.json` 的 `nativeAllowed:false`／`formal:false` 保持不變。
3. `authorize(request)` 只接受 trusted gate 回傳的 canonical Permit，要求 bindings byte-semantically 等於完整 request、有限 monotonic expiry 尚未過期；production source 不含自簽 `issue()`。
4. `capture_full()` 只接受 canonical 五欄、`NATIVE_READ_ONLY_UNREVIEWED`、無 contract gaps、完整且全真的 canonical coverage。fixture 的 untracked bytes 進 private catalog 與 receipt digest，反例已改成不同 subject。
5. `CheckedLease.check()` 以保存的 FD/path dev+inode+uid+gid 與 Linux `/proc/self/fdinfo` 的原 open-description flock 證據檢查，不再用第二次 `flock()` 偷渡重新取得。
6. phase barrier 永遠比較 caller 預測的同一 canonical Capture，不採 fresh actual 當 baseline；permit、source、lease、完整 capture 在 mutation 前後重驗。
7. generic 任意 `{path, content/delete}` 已移除。native backend 只能由 host-local composition 提供 canonical closed actions；`prepare()` 必須先回報 lossless backup 已驗證及 WAL 已 durable，否則不 mutation；recovery 只交給同一 backend 的 WAL/owned-CAS 路徑。
8. 固定 CLI 仍只有 `inspect/apply/restore` 與 `--plan/--plan-sha256/--release`。正常 `__main__` 會呼叫固定 `/usr/lib/jcv-podcast/friday_native_host.py` factory，並要求 root-owned、不可 group/world write、由固定 `/etc/jcv-podcast/friday-native-factory.sha256` pin；不是永遠傳 `session=None`，也沒有 env/CLI runner 或 trust 切換。Cloud 未 provision 時正確拒絕。

## 私有測試與尚待 D1

新增測試共 8 項：canonical class identity、exact Permit binding、替代/過期 Permit 拒絕、五欄 Capture、untracked bytes subject 反例、D1 gaps fail closed、28-file closure、真 Linux flock 與 pathname inode replacement，以及 fixed factory 未 provision 拒絕。fixture 明示為 private unit evidence；未冒充 native VM proof。

本輪沒有足以安全實作並宣稱驗收的 host backend：其責任包含真 root-parent 降到固定非零 UID/GID、同 filesystem reserve/capacity、全 catalog lossless backup/readback、逐 phase fsync WAL、三 unit/config/pins/systemd/11 lane 的封閉 action、crash/restart only-owned CAS restore。adapter 已把介面與 fail-closed 次序釘住，但必須由 root/Pi 以同輪真簽與當版 host factory 審核後接線；缺任一項不得 apply。

原 SYNTHETIC suite 另在 `/tmp` 私有 repo copy 以真 kernel `uid=65534(nobody) gid=65534(nogroup)` 執行，沒有 fake UID/GID、改 guard 或修改 28 source。其結果以實際命令 log 為準。
