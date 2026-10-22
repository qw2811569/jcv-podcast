CI窄修工單：UMask0077令FF私有fixture index0600。你只擁有本次private before/after的一個source檔 `.github/workflows/friday-operator-ci.yml` 及交付報告/raw；你不是唯一工作者，不覆蓋其他修改。Root分支6db目前CI第四輪仍跑fast，禁止碰Root/CI host/VM/metadata、production Native6、原20tests、SOURCE28/closure36/runtime507、M1fast、service f604（包括UMask0077）。
實際固定base6dbfd958b15e9caa116cb55dcdbc94f8466c13f2/tree d335096b9ef9245b5066b49448a28c6843c3de61。第四輪operator119817517576真新identity/source/budget步驟成功、synthetic79/trust51/capture56/transaction31/adapter32/timer33/aggregate184/owned7/observer21/backup2皆過；step16 FFcanonical原3案中2ERROR FF_MODE_POLICY_UNSUPPORTED，native_transaction.py1346只允許index0644/0664。後續五suite未執行，負例保留不作通過。Root以實際uid1001/gid1002/groups[]/Git2.43原test同點重現umask0077→index0600，3案2ERROR；僅process umask0022→index0644，原3案PASS/0skip，所有source/tests未改。
最小候選：只把下面六個既有workflow run改成block，直接在原literal `python3 -I -B ...` 前明示 `umask 0022`。不要造新wrapper/runner/BASH_ENV／移轉service全域權限，不能擴native mode guard，不能chmod正在被驗證的fixture或mock getter，也不准skip。六個是ff_canonical、git_ff、git_undo、marker_git、restore_canonical、typed_restore_canonical。其餘步驟及原named步驟順序、19commands、45min/50min、NativeBudget heredoc、Source6/20/28/36/507、M1 allbytes保持。若source追蹤確有另一個同類必要suite，先提出具體證據，別泛改全job。
交付方式沿既有：native git archive base6db到private tree，原件before/after放podcast/review/construction-cloud-2026-10-22/raw/ci-ff-fixture-umask/{before,after}/.github/workflows/friday-operator-ci.yml，生產工作樹檔不要覆寫；附唯一source patch／fullSHA與報告CI-ff-fixture-umask-report.md，自己commit/push。
驗證：1 before exact0077 FFcanonical實測失敗／after用workflow實際body的umask，原3全通；原foreignsamebytesinode負例不能刪。2 guard9與trust51、_workflow_jobs namedstep/19commands/M1解析保持，workflow only delta真6blocks。3 為避免下一輪才發現後續5個skip suite環境問題，請在Cloud對這六個原suite各完整一次，uid非0/groups[]、真all5caps0/NNP1（setpriv同採用版flag；service scope仍0077，直接workflow umask0022），實際Node22.22.0如實標示，不能冒CI Node24；原typed72不可-k/改load_tests/重開重複。前五套可正常連續、最後typed72維持原PID完整跑；先交source+前五結果checkpoint到Git方便Root/Pi審，typed完再交既有完整raw terminal，不必等25分鐘才首交。
4 原20tests/source6/pins之前之後逐byte hash；每套完整合併stdout/stderr/argv/實際uidgidgroups capsNNP umask indexmode/Node版本/exit/time/SHA；來源6及tests20必須exact。Drop umask回0077的實際mutant至少FFcanonical會原樣抓到，不需全六重跑。多suite計數不加成unique/native coverage。
若Cloud擁有真systemd255 sandbox，可用真實環境；沒有就明確label僅credentials/caps/NNP/file-policy component，不能假CI proof。不要安裝新系統或寫新的driver，現有shell私有執行即可。這是source/CI fixture修正，CI5仍須完整四jobs，不能用Cloudfocused替代。
Root真repro收據如下（不是Cloud證明）：
{
  "at": "2026-10-22T12:47:45.137910+00:00",
  "originalTestSha256": "bb1ee401e6eab6d88c30baa810a1f768435fb30709898a47ba0eea21e41ae630",
  "sourceOrTestsChanged": false,
  "actualOwner": 1001,
  "clearGroups": true,
  "results": [
    {
      "case": "before-0077",
      "exit": 1,
      "elapsedSec": 0.933,
      "rawSha256": "6484a5279b6eab0fdbf7b4feac0e611fb8f73e39a6c5d36e2ac398788540d4fd",
      "tail": "^^^\n  File \"/home/chenkuichen/app/jcv-podcast/.tmp/ci-groups-root-source-20261022/scripts/friday-operator/native_transaction.py\", line 1257, in _ff_preflight\n    try: return self._ff_projection(expected,target)\n                ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^\n  File \"/home/chenkuichen/app/jcv-podcast/.tmp/ci-groups-root-source-20261022/scripts/friday-operator/native_transaction.py\", line 1346, in _ff_projection\n    self._need(index_mode in (0o644,0o664),\"FF_MODE_POLICY_UNSUPPORTED\")\n  File \"/home/chenkuichen/app/jcv-podcast/.tmp/ci-groups-root-source-20261022/scripts/friday-operator/native_transaction.py\", line 476, in _need\n    if not condition: raise self.Refused(code)\n                      ^^^^^^^^^^^^^^^^^^^^^^^^\n_b3_native_operator.Refused: FF_MODE_POLICY_UNSUPPORTED\n\n----------------------------------------------------------------------\nRan 3 tests in 0.545s\n\nFAILED (errors=2)\n",
      "probe": [
        "{\"uid\": 1001, \"gid\": 1002, \"groups\": [], \"umask\": \"0o77\", \"actualFreshIndexMode\": \"0o600\"}"
      ]
    },
    {
      "case": "after-0022",
      "exit": 0,
      "elapsedSec": 1.593,
      "rawSha256": "1e14d1ce58710746775d1763da21f30167e858d1e2ed1f668a2ab1c62f9ee398",
      "tail": "{\"uid\": 1001, \"gid\": 1002, \"groups\": [], \"umask\": \"0o22\", \"actualFreshIndexMode\": \"0o644\"}\ntest_predictor_cannot_adopt_foreign_dirty_state (__main__.CanonicalFF.test_predictor_cannot_adopt_foreign_dirty_state) ... ok\ntest_same_bytes_foreign_index_inode_refuses_before_sealing (__main__.CanonicalFF.test_same_bytes_foreign_index_inode_refuses_before_sealing) ... ok\ntest_sealed_ff_replay_matches_independent_complete_canonical_private_capture (__main__.CanonicalFF.test_sealed_ff_replay_matches_independent_complete_canonical_private_capture) ... ok\n\n----------------------------------------------------------------------\nRan 3 tests in 1.190s\n\nOK\n",
      "probe": [
        "{\"uid\": 1001, \"gid\": 1002, \"groups\": [], \"umask\": \"0o22\", \"actualFreshIndexMode\": \"0o644\"}"
      ]
    }
  ],
  "scope": "real ordinary private Git/FD fixture; CI service itself unchanged; no native policy relaxation"
}

