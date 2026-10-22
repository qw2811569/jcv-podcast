請接續獨立Claude窄複審，不重開v3。作者已交482a89eee4f092857139dbe1ba61f8a956aeba59，helper70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690、tests1a7f68c237d10bfa8c61d07de64fa44840b355700ac6f60a33466ecc594d4e81。73a0c10→482只有三項source108行與tests120行，報告/330行exactpatch在construction-cloud-2026-10-22/F5-C1-v3-narrow-fix-report.md與raw/f5-c1-v3-narrow/。Root已FULL讀report/helperdiff，合隔離WIP做原consumerafter，見下文原件。你只擁有新report podcast/review/construction-cloud-2026-10-22/independent-F5-C1-narrow-review.md，不改source/test/pin/wf、不碰VM/CI，不派模型。
關閉你的R1 preflight（Ref前probe，faultRef0）/R2 sink（PREP_SINK_GAP帶reason/cause/sinkGap/同opaqueholder，postUnref仍UNKNOWN_PARTIAL）/R3readeronly已在73補且12mutation關閉/R4sink測試。Pi另R1有效raw prefix丟失：新parser保decoded prefix、明列sourcegap、unknown/overflow同batch尾端也保留；Root真同點已驗after。16mutants新全量全殺，87selected(owner1001/1002)三次PASS，無skip/xfail；作者CI112仍不含RootMEMBERS，Root真整合portable正在跑另回收，不冒作者為Root/完整CI。
承接你的59df和Pi d892窄REVISE，檢查三修閉合與回歸正負/FD清理/No Ref或Unref重送/完整ledger&cursor/SourceGap+SinkGap可見性。你的N1–N5維持nonblocking，已接受finite boundary不要求atomic世界；不新增driver/CLI/selector或Capture/Permit/SOURCE28/Boundary變動。給ACCEPT_NARROW_C1_SOURCE或具體REVISE，只抓真producer/consumer漏洞。缺native/長matrix不判source錯，接受後Root才能freeze/repin/唯一matrix。commit/push report及exactSHA。


--- ROOT F5-C1-narrow-root-gap-after.json ---
{
  "at": "2026-10-22T08:22:05.619499+00:00",
  "sourceBefore": "70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690",
  "sourceAfter": "70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690",
  "sourceStable": true,
  "scope": "actual prep protocol; synthetic host/bus and kernel/journal faults",
  "actualManagerCalls": 0,
  "nativeAccepted": false,
  "results": [
    {
      "case": "watch_unavailable_before_prepare",
      "prepareError": "PREP_WATCH_GAP",
      "armAttemptsBeforeRefReturned": 1,
      "refCount": 0,
      "unrefCount": 0,
      "closeError": null,
      "state": null
    },
    {
      "case": "journal_failure_during_refused_close",
      "errorReturned": "PREP_SINK_GAP",
      "sinkFailures": 1,
      "pendingReceivedEvents": 300,
      "state": "HELD_REQUIRES_OWNER",
      "unrefCount": 0,
      "childAlive": true,
      "durableStages": [
        "INTENT",
        "REF_ATTEMPTED",
        "READY",
        "CLOSE_INTENT"
      ]
    }
  ]
}

--- ROOT F5-C1-narrow-root-batch-after.json ---
{
  "at": "2026-10-22T08:22:05.234991+00:00",
  "sourceSha256": "70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690",
  "scope": "actual _prep_watch_drain with controlled raw input; synthetic fault seam, no kernel/manager acceptance",
  "actualManagerCalls": 0,
  "results": [
    {
      "case": "valid_only",
      "rawBytes": 16,
      "rawSha256": "f25644bcb0432885134c721f4d79b11d490f360a574bdcc84de240559d3a00ed",
      "error": "SYSTEMD_FILES_CHANGED",
      "receivedEvents": [
        {
          "signal": "inotify",
          "wd": 1,
          "mask": 2,
          "cookie": 71,
          "name": ""
        }
      ]
    },
    {
      "case": "valid_then_malformed_tail",
      "rawBytes": 19,
      "rawSha256": "740b16d62e7d36ccfe041e1b5da7660c61c3dabf696b715d139f3e281687e498",
      "error": "PREP_WATCH_GAP",
      "receivedEvents": [
        {
          "signal": "inotify",
          "wd": 1,
          "mask": 2,
          "cookie": 71,
          "name": ""
        },
        {
          "signal": "inotify-gap",
          "gap": "parse",
          "offset": 16,
          "tailBytes": 3
        }
      ]
    },
    {
      "case": "valid_unknown_valid",
      "rawBytes": 48,
      "rawSha256": "f1e63675bb4019b732c919559af4b9f2ab8828ef64f5b6b1ec7939d06527629d",
      "error": "PREP_WATCH_GAP",
      "receivedEvents": [
        {
          "signal": "inotify",
          "wd": 1,
          "mask": 2,
          "cookie": 71,
          "name": ""
        },
        {
          "signal": "inotify",
          "wd": 9,
          "mask": 2,
          "cookie": 72,
          "name": ""
        },
        {
          "signal": "inotify-gap",
          "gap": "unknown-wd",
          "wd": 9,
          "mask": 2
        },
        {
          "signal": "inotify",
          "wd": 1,
          "mask": 2,
          "cookie": 73,
          "name": ""
        }
      ]
    },
    {
      "case": "valid_overflow_valid",
      "rawBytes": 48,
      "rawSha256": "7aedb27b801135408947f6a0fe7d380ac8af332a24891d69734fb6fc637969dc",
      "error": "PREP_WATCH_GAP",
      "receivedEvents": [
        {
          "signal": "inotify",
          "wd": 1,
          "mask": 2,
          "cookie": 71,
          "name": ""
        },
        {
          "signal": "inotify",
          "wd": -1,
          "mask": 16384,
          "cookie": 72,
          "name": ""
        },
        {
          "signal": "inotify-gap",
          "gap": "overflow",
          "wd": -1,
          "mask": 16384
        },
        {
          "signal": "inotify",
          "wd": 1,
          "mask": 2,
          "cookie": 73,
          "name": ""
        }
      ]
    }
  ]
}

--- ROOT F5-C1-narrow-root-semantic-after.json ---
{
  "at": "2026-10-22T08:22:06.493151+00:00",
  "sourceBefore": "70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690",
  "sourceAfter": "70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690",
  "sourceStable": true,
  "tier": "REAL_PRIVATE_INOTIFY_SCM_RIGHTS_WITH_SYNTHETIC_HOST_BUS_AUTHORITY",
  "fixtureUmask": "0022",
  "actualManagerCalls": 0,
  "nativeAccepted": false,
  "results": [
    {
      "point": "legacy_jobs_6_config",
      "watch_ready": true,
      "injected": true,
      "jobs": 7,
      "unrefs_at_injection": 1,
      "state": "UNKNOWN_PARTIAL",
      "error": "PREP_UNKNOWN_PARTIAL",
      "status": null,
      "unrefCount": 1,
      "childAlive": false,
      "stages": [
        "INTENT",
        "REF_ATTEMPTED",
        "READY",
        "CLOSE_INTENT",
        "CLOSE_INTENT",
        "UNREF_SENT",
        "LOST"
      ],
      "trace": [
        {
          "event": "close",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 1,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 2,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 3,
          "unrefs": 0
        },
        {
          "event": "FENCE",
          "unrefs": 0
        },
        {
          "event": "WATCH_READY",
          "unrefs": 0
        },
        {
          "event": "unref",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 4,
          "unrefs": 0
        },
        {
          "event": "TAIL",
          "unrefs": 0
        },
        {
          "event": "commit",
          "unrefs": 0
        },
        {
          "event": "UNREF_SENT",
          "unrefs": 1
        },
        {
          "event": "ListJobs",
          "number": 5,
          "unrefs": 1
        },
        {
          "event": "ListJobs",
          "number": 6,
          "unrefs": 1
        },
        {
          "event": "INJECT",
          "point": "legacy_jobs_6_config",
          "unrefs": 1
        },
        {
          "event": "ListJobs",
          "number": 7,
          "unrefs": 1
        },
        {
          "event": "RELEASED",
          "unrefs": 1
        }
      ]
    },
    {
      "point": "tail_jobs_config",
      "watch_ready": true,
      "injected": true,
      "jobs": 4,
      "unrefs_at_injection": 0,
      "state": "HELD_REQUIRES_OWNER",
      "error": "SYSTEMD_FILES_CHANGED",
      "status": null,
      "unrefCount": 0,
      "childAlive": true,
      "stages": [
        "INTENT",
        "REF_ATTEMPTED",
        "READY",
        "CLOSE_INTENT",
        "HELD"
      ],
      "trace": [
        {
          "event": "close",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 1,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 2,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 3,
          "unrefs": 0
        },
        {
          "event": "FENCE",
          "unrefs": 0
        },
        {
          "event": "WATCH_READY",
          "unrefs": 0
        },
        {
          "event": "unref",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 4,
          "unrefs": 0
        },
        {
          "event": "INJECT",
          "point": "tail_jobs_config",
          "unrefs": 0
        },
        {
          "event": "TAIL",
          "unrefs": 0
        },
        {
          "event": "abort",
          "unrefs": 0
        },
        {
          "event": "ERROR",
          "unrefs": 0
        }
      ]
    },
    {
      "point": "tail_refs_config",
      "watch_ready": true,
      "injected": true,
      "jobs": 4,
      "unrefs_at_injection": 0,
      "state": "HELD_REQUIRES_OWNER",
      "error": "SYSTEMD_FILES_CHANGED",
      "status": null,
      "unrefCount": 0,
      "childAlive": true,
      "stages": [
        "INTENT",
        "REF_ATTEMPTED",
        "READY",
        "CLOSE_INTENT",
        "HELD"
      ],
      "trace": [
        {
          "event": "close",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 1,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 2,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 3,
          "unrefs": 0
        },
        {
          "event": "FENCE",
          "unrefs": 0
        },
        {
          "event": "WATCH_READY",
          "unrefs": 0
        },
        {
          "event": "unref",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 4,
          "unrefs": 0
        },
        {
          "event": "INJECT",
          "point": "tail_refs_config",
          "unrefs": 0
        },
        {
          "event": "TAIL",
          "unrefs": 0
        },
        {
          "event": "abort",
          "unrefs": 0
        },
        {
          "event": "ERROR",
          "unrefs": 0
        }
      ]
    },
    {
      "point": "TAIL_config",
      "watch_ready": true,
      "injected": true,
      "jobs": 4,
      "unrefs_at_injection": 0,
      "state": "HELD_REQUIRES_OWNER",
      "error": "SYSTEMD_FILES_CHANGED",
      "status": null,
      "unrefCount": 0,
      "childAlive": true,
      "stages": [
        "INTENT",
        "REF_ATTEMPTED",
        "READY",
        "CLOSE_INTENT",
        "HELD"
      ],
      "trace": [
        {
          "event": "close",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 1,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 2,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 3,
          "unrefs": 0
        },
        {
          "event": "FENCE",
          "unrefs": 0
        },
        {
          "event": "WATCH_READY",
          "unrefs": 0
        },
        {
          "event": "unref",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 4,
          "unrefs": 0
        },
        {
          "event": "TAIL",
          "unrefs": 0
        },
        {
          "event": "INJECT",
          "point": "TAIL_config",
          "unrefs": 0
        },
        {
          "event": "abort",
          "unrefs": 0
        },
        {
          "event": "ERROR",
          "unrefs": 0
        }
      ]
    },
    {
      "point": "commit_config",
      "watch_ready": true,
      "injected": true,
      "jobs": 4,
      "unrefs_at_injection": 0,
      "state": "HELD_REQUIRES_OWNER",
      "error": "SYSTEMD_FILES_CHANGED",
      "status": null,
      "unrefCount": 0,
      "childAlive": true,
      "stages": [
        "INTENT",
        "REF_ATTEMPTED",
        "READY",
        "CLOSE_INTENT",
        "CLOSE_INTENT",
        "HELD"
      ],
      "trace": [
        {
          "event": "close",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 1,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 2,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 3,
          "unrefs": 0
        },
        {
          "event": "FENCE",
          "unrefs": 0
        },
        {
          "event": "WATCH_READY",
          "unrefs": 0
        },
        {
          "event": "unref",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 4,
          "unrefs": 0
        },
        {
          "event": "TAIL",
          "unrefs": 0
        },
        {
          "event": "commit",
          "unrefs": 0
        },
        {
          "event": "INJECT",
          "point": "commit_config",
          "unrefs": 0
        },
        {
          "event": "ERROR",
          "unrefs": 0
        }
      ]
    },
    {
      "point": "commit_property",
      "watch_ready": true,
      "injected": true,
      "jobs": 4,
      "unrefs_at_injection": 0,
      "state": "HELD_REQUIRES_OWNER",
      "error": "SYSTEMD_PROPERTIES_CHANGED",
      "status": null,
      "unrefCount": 0,
      "childAlive": true,
      "stages": [
        "INTENT",
        "REF_ATTEMPTED",
        "READY",
        "CLOSE_INTENT",
        "CLOSE_INTENT",
        "HELD"
      ],
      "trace": [
        {
          "event": "close",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 1,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 2,
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 3,
          "unrefs": 0
        },
        {
          "event": "FENCE",
          "unrefs": 0
        },
        {
          "event": "WATCH_READY",
          "unrefs": 0
        },
        {
          "event": "unref",
          "unrefs": 0
        },
        {
          "event": "ListJobs",
          "number": 4,
          "unrefs": 0
        },
        {
          "event": "TAIL",
          "unrefs": 0
        },
        {
          "event": "commit",
          "unrefs": 0
        },
        {
          "event": "INJECT",
          "point": "commit_property",
          "unrefs": 0
        },
        {
          "event": "ERROR",
          "unrefs": 0
        }
      ]
    }
  ]
}
