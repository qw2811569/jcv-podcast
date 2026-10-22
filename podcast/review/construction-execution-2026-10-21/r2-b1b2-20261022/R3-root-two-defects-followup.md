Root independently reproduced BOTH Pi R3 findings in the actual NativeSession/backend/Git/FS/WAL consumer, synthetic manager only, not native mutation. Exact six production SHA stayed stable across each. Scope tamper at _timer_scope (unitProperties omitted consistently) sent StopUnit(recording-preflight), then OUTCOME_EFFECT_SCOPE. Restore _restore_spec decision consistently wrong sent StopUnit(recording-preflight), then RESTORE_SPEC_INVALID. Both seams reached twice (intent+preflight); both rootRejectedBeforeEffect=false and bugObserved=true. Evidence/probe paths under r2-b1b2-20261022/timer-envelope-*; scope/probe are on pushed WIP678255667183078bdba8c0e49583a33e38c6939e, decision receipt pending next evidence push. Do the already dispatched minimal decision and scope/before root checks; preserve these before receipts and rerun the same script after source repair. Do not stop/kill an existing test run or change its source bytes mid-run. Once C1's current run completes and its checkpoint is pushed, apply these corrections, run small affected selections, and then only the last final integrated matrix. Preserve any prior C1-only full matrix as that intermediate-source result rather than rerunning every delta. No new owner policy question is needed. Root maintenance completed without stopping this engineering task; cache timer6h is active and root has29GiB free.

Actual records:
[
  {
    "tier": "ACTUAL_SESSION_BACKEND_GIT_FS_WAL_SYNTHETIC_MANAGER",
    "formal": false,
    "mode": "scope",
    "injected": true,
    "tamperCount": 2,
    "sourceHead": "8ea5bf7a7c1da7c6631704d39ad6461936501b35",
    "source": {
      "native_entry.py": "0ac17a541b0a540ac5d9bbf766b9a3b1b46fc3e885ea9be9bd2cc317aeb5cf00",
      "native_transaction.py": "2f8e0840cbf76ab83572e64ac9582af488acb8a16db7552e1f4c22e01cd3592e",
      "native_systemd.py": "fe93e74f15d07ae7467bf533c22153542a1a96095ab4a5ee10904e749d1cb3bd",
      "native_capture.py": "907a9d540575e16c2a0d7eaced62087233380392d0e094f75e1fdb36ad200e65",
      "native_trust.py": "2bf1dedf6bf28460fe56bfc46f6f4b2d256e5b4b475880c68622bb5a4ca4fd0f",
      "native_adapter.py": "5e79aa5387b9b7d53079d0e70305366136d5945efff4618fe8dc5201a72bb605"
    },
    "callsBeforeTamper": 1,
    "result": {
      "status": "HELD_REQUIRES_OWNER",
      "transaction": "84ea2c0a225f6bdc64c358a70918efcd8cab11c7e5fd2b4633f41cebcaa37f0e"
    },
    "callsAfterTamper": [
      [
        "StopUnit",
        "jcv-podcast-recording-preflight.timer"
      ]
    ],
    "productionExceptions": [
      [
        "native_transaction.py",
        437,
        "_need",
        "OUTCOME_EFFECT_SCOPE"
      ],
      [
        "native_transaction.py",
        2456,
        "predict",
        "OUTCOME_EFFECT_SCOPE"
      ],
      [
        "native_transaction.py",
        2696,
        "step",
        "OUTCOME_EFFECT_SCOPE"
      ],
      [
        "native_adapter.py",
        671,
        "execute",
        "OUTCOME_EFFECT_SCOPE"
      ],
      [
        "native_transaction.py",
        437,
        "_need",
        "WAL_AMBIGUOUS_INTENT"
      ],
      [
        "native_transaction.py",
        3184,
        "_verified_history",
        "WAL_AMBIGUOUS_INTENT"
      ],
      [
        "native_adapter.py",
        591,
        "_restore_history",
        "WAL_AMBIGUOUS_INTENT"
      ],
      [
        "native_adapter.py",
        648,
        "_recover",
        "WAL_AMBIGUOUS_INTENT"
      ]
    ],
    "sourceStable": true,
    "rootRejectedBeforeEffect": false,
    "bugObserved": true,
    "pass": false
  },
  {
    "tier": "ACTUAL_SESSION_BACKEND_GIT_FS_WAL_SYNTHETIC_MANAGER",
    "formal": false,
    "mode": "decision",
    "injected": true,
    "tamperCount": 2,
    "sourceHead": "678255667183078bdba8c0e49583a33e38c6939e",
    "source": {
      "native_entry.py": "0ac17a541b0a540ac5d9bbf766b9a3b1b46fc3e885ea9be9bd2cc317aeb5cf00",
      "native_transaction.py": "2f8e0840cbf76ab83572e64ac9582af488acb8a16db7552e1f4c22e01cd3592e",
      "native_systemd.py": "fe93e74f15d07ae7467bf533c22153542a1a96095ab4a5ee10904e749d1cb3bd",
      "native_capture.py": "907a9d540575e16c2a0d7eaced62087233380392d0e094f75e1fdb36ad200e65",
      "native_trust.py": "2bf1dedf6bf28460fe56bfc46f6f4b2d256e5b4b475880c68622bb5a4ca4fd0f",
      "native_adapter.py": "5e79aa5387b9b7d53079d0e70305366136d5945efff4618fe8dc5201a72bb605"
    },
    "callsBeforeTamper": 11,
    "raised": "RESTORE_SPEC_INVALID",
    "callsAfterTamper": [
      [
        "StopUnit",
        "jcv-podcast-recording-preflight.timer"
      ]
    ],
    "productionExceptions": [
      [
        "native_transaction.py",
        437,
        "_need",
        "RESTORE_SPEC_INVALID"
      ],
      [
        "native_transaction.py",
        2565,
        "predict",
        "RESTORE_SPEC_INVALID"
      ],
      [
        "native_transaction.py",
        2696,
        "step",
        "RESTORE_SPEC_INVALID"
      ],
      [
        "native_transaction.py",
        2800,
        "restore_owned",
        "RESTORE_SPEC_INVALID"
      ],
      [
        "native_adapter.py",
        689,
        "restore",
        "RESTORE_SPEC_INVALID"
      ]
    ],
    "sourceStable": true,
    "rootRejectedBeforeEffect": false,
    "bugObserved": true,
    "pass": false
  }
]