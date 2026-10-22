原final-matrix70e88577 Root已FULL讀/回收，source6/test20/pins首尾exact，謝後續到此不要重跑。現在請獨立窄審Root自己CI workflow的一字interface修正；新CI不在你寫F5source範圍。窄審Root自己的CI一字修正，原e35 source固定不動；不重開Native6或M1正文。真正job119739075426/runner96在Get-property Unit.ControlGroup回Unknown interface/property退出，尚未到50min與selfcgroup斷言，負例完整raw及API metadata在包內。Root真Dev system-bus非loading GetUnit dbus.service同點讀回：Unit.ControlGroup exit1；Service.ControlGroup exit0，typed s、scalar /system.slice/dbus.service。這僅interface實證，不冒CI runtime50或完整native。
exact-correction.patch只有cgroup = prop('Unit', 'ControlGroup', 's')變成Service，其餘整file bytes一致，保留GetUnit不載入、RuntimeMaxUSec t且等於3000000000、selfPID/cgroup membership、root-owned/noFollow sourcefile SHA/DropInPaths、45min job、19原必要指令、M1fast workflow/policy/Native6/Source28/507全不動。新operatorWF d75325d73c2a37bc00626e7fd26c1cb40802e80e409615e640c84cbeb6c385dd；before8693a3492c60e6921733c6f297465497fc7c0a8fc7cbd8e42ed3b06bf7ff8a29。
請只回ACCEPT_NARROW_CI_INTERFACE或真source錯的最小REVISE；不要要求Native50未來證據當sourcefinding、不要放寬原檢查/新env/selector/skip/clock/CLI。這不是CI/native接受，實際新job還要跑。無shell/network/install/VM/CI/dispatch，唯一review.md。
不改production/tests/pins/VM/CI、不另派agent。用Git讀e35原WF，下方actual exactpatch和RootnativecomponentAPI收據。新增report podcast/review/construction-cloud-2026-10-22/independent-CI-controlgroup-interface-review.md，commit/push你原claude/p3-r2-c1-absence-uz7ct5供Root回收，Root不merge到仍執行中的e35 CI來源branch。

---EXACT DELTA---
--- a/.github/workflows/friday-operator-ci.yml
+++ b/.github/workflows/friday-operator-ci.yml
@@ -73,7 +73,7 @@
           dropins = prop('Unit', 'DropInPaths', 'as')
           active = prop('Unit', 'ActiveState', 's')
           main_pid = prop('Service', 'MainPID', 'u')
-          cgroup = prop('Unit', 'ControlGroup', 's')
+          cgroup = prop('Service', 'ControlGroup', 's')
           self_groups = [line.split(':', 2)[2] for line in pathlib.Path('/proc/self/cgroup').read_text().splitlines()
                          if line.startswith('0::')]
           print(json.dumps({'schema': 'p3-runner-budget-readback/v1', 'unit': unit,

---ACTUAL NEGATIVE---
{
  "at": "2026-10-22T09:33:36.407351+00:00",
  "status": "ACTUAL_CI_JOB_FAILED",
  "jobId": 119739075426,
  "runId": 39753342333,
  "name": "friday-operator",
  "conclusion": "failure",
  "head": "e35de7d6c688a95e5a614f61f996de4351c81c03",
  "runnerId": 96,
  "runnerName": "jcv-ci-1-p3",
  "failedSteps": [
    {
      "name": "Native P3 runner loaded budget and source",
      "status": "completed",
      "conclusion": "failure",
      "number": 5,
      "started_at": "2026-10-22T09:28:58Z",
      "completed_at": "2026-10-22T09:28:58Z"
    }
  ],
  "rawLogSha256": "ca16a65b3f4e264bfbdf7e8868a789d59b156a0957699eac8afcc71d75c7e435",
  "scope": "preserved actual negative; no checkout witness or CI acceptance inferred"
}

---ACTUAL DEV COMPONENT---
{
  "at": "2026-10-22T09:34:44.979769+00:00",
  "scope": "actual development system bus readonly property-interface component; not CI budget acceptance",
  "queriedUnit": "dbus.service",
  "GetUnit": {
    "type": "o",
    "data": [
      "/org/freedesktop/systemd1/unit/dbus_2eservice"
    ]
  },
  "results": [
    {
      "interface": "Unit",
      "command": [
        "/usr/bin/busctl",
        "--address=unix:path=/run/dbus/system_bus_socket",
        "--json=short",
        "get-property",
        "org.freedesktop.systemd1",
        "/org/freedesktop/systemd1/unit/dbus_2eservice",
        "org.freedesktop.systemd1.Unit",
        "ControlGroup"
      ],
      "exit": 1,
      "stdout": "",
      "stderr": "Failed to get property ControlGroup on interface org.freedesktop.systemd1.Unit: Unknown interface org.freedesktop.systemd1.Unit or property ControlGroup.\n"
    },
    {
      "interface": "Service",
      "command": [
        "/usr/bin/busctl",
        "--address=unix:path=/run/dbus/system_bus_socket",
        "--json=short",
        "get-property",
        "org.freedesktop.systemd1",
        "/org/freedesktop/systemd1/unit/dbus_2eservice",
        "org.freedesktop.systemd1.Service",
        "ControlGroup"
      ],
      "exit": 0,
      "stdout": "{\"type\":\"s\",\"data\":\"/system.slice/dbus.service\"}\n",
      "stderr": ""
    }
  ],
  "managerMutationRequested": false,
  "nativeCIFailureRawSha256": "ca16a65b3f4e264bfbdf7e8868a789d59b156a0957699eac8afcc71d75c7e435"
}
