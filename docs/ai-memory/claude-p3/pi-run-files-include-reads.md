---
name: pi-run-files-include-reads
description: Pi run 目錄的 files/ 也放它讀過的參考檔快照；施工後比對只取 manifest writeFiles
metadata:
  node_type: memory
  type: project
  originSessionId: 0f9f8cb5-0112-4811-a9c9-08fffb8c18e5
  modified: 2026-10-15T11:09:22.655Z
---

`launch-pi.sh --local` 的 run 目錄（`/home/chenkuichen/app/test/.tmp/pi-tasks/<taskId>/<ts>/files/`）除了 Pi 寫的檔，還會放 readFiles 的快照（例如 `.tmp/a05-references/*`）。2026-10-15 A05 整合包的施工後比對腳本掃整個 files/，把這些快照當成「與參考施工不同」而誤停。

**Why:** 快照不在參考施工樹裡，掃全目錄必然誤報；真正要驗的只有 writeFiles。

**How to apply:** 寫 Pi 產物比對／複製腳本時，逐個 run 讀 `pi-manifest-<n>.json` 的 `writeFiles[].path`，只比對與複製這些路徑。另見 [[pi-fixture-layout]]、[[pi-no-time-limit]]。
