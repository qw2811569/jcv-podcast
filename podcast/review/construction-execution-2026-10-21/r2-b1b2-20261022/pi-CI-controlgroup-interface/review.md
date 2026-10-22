# ACCEPT_NARROW_CI_INTERFACE

## 審查標的

僅審 `.github/workflows/friday-operator-ci.yml` 的 ControlGroup interface 修正：

```diff
-          cgroup = prop('Unit', 'ControlGroup', 's')
+          cgroup = prop('Service', 'ControlGroup', 's')
```

工具回報的封包 SHA256：
- before：`8693a3492c60e6921733c6f297465497fc7c0a8fc7cbd8e42ed3b06bf7ff8a29`
- after：`d75325d73c2a37bc00626e7fd26c1cb40802e80e409615e640c84cbeb6c385dd`

## 判斷依據

- 已完整閱讀 before、after、exact-correction.patch 與四份負例／interface 證據。文字比對僅見上述替換；工具回報大小由 7830 增至 7833 bytes，與替換相符。未自行執行 byte comparison 或測試。
- `actual-CI-job.json` 與 raw log 一致：run `39753342333`／job `119739075426`／runner `96` 在 `Unit.ControlGroup` 讀取時 exit 1，錯誤為 Unknown interface/property。API head 為 `e35de7d6c688a95e5a614f61f996de4351c81c03`；raw checkout 是 PR merge `7fa9291b8ca0d4110d26debab281ea3a3137538b`，不混稱兩者。
- raw log 的工具回報 SHA256 `ca16a65b3f4e264bfbdf7e8868a789d59b156a0957699eac8afcc71d75c7e435` 與兩份相關 JSON 引用一致。
- Root 的 development system-bus 收據在同一 GetUnit 所得 dbus.service object 上，Unit.ControlGroup exit 1，Service.ControlGroup exit 0，回傳 `{"type":"s","data":"/system.slice/dbus.service"}`。此 scalar 字串符合既有 `prop(..., 's')` 的使用方式，支持這項 interface 修正；不是 CI runner runtime 證明。
- after 保留非 loading `GetUnit`、明確 system-bus 位址、錯誤即退出、RuntimeMaxUSec signature `t` 與精確值 `3000000000`、MainPID 正整數與 active 檢查、self cgroup 等於或屬於該 cgroup 的斷言，以及 FragmentPath／DropInPaths 的 root-owned、不可群組／其他人寫入、O_NOFOLLOW、檔案身分一致性與 SHA256 讀取。
- 45 分鐘 job、既有全部 19 個 run 指令、selector、env、CLI 與步驟控制均未改，未加入 skip／fallback 或放寬斷言。本輪不重審 Native6、M1 正文或其他未提供原件，也不宣稱已驗其全 repo bytes。

## 界線與主責驗收

未發現此一字修正的 source finding；無 REVISE。這不是 CI／Native50／完整 native 接受。既有失敗停在後續 runtime 與 self-cgroup 斷言之前；缺修正後新 job 的 loaded 50min、membership、sourcefile witness 與完整指令成功證據。這些是後續驗收，不構成本次 source finding。

本 worker 僅寫本檔，未執行 shell、測試、網路或 CI。建議主責在既有 repo 執行：

```sh
git diff --check
sha256sum .github/workflows/friday-operator-ci.yml
git diff -- .github/workflows/friday-operator-ci.yml
```

核對 after SHA 與唯一替換，沿既有授權流程跑修正後 workflow 原全部 19 個 run 指令，保留新 job API metadata、完整 raw log 及 witness；不改 env／selector／skip／clock／CLI，也不以 Dev dbus.service 收據替代 CI 驗收。
