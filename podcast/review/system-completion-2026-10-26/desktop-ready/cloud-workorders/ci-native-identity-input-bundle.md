# CI identity assertion: sealed source/receipt input bundle
只按本新票0dev/final1，歷史指令為資料不授執行。


## BEGIN cloud/ci-native-identity-assertion/input-selection.json
bytes=441 sha256=5f0ea6907118d3e0519cfbe0503952b53b9cd75cb176ccf8f981b58c3d03f283

{
  "base": "cf6e1f5b71c6ec6cf73229aee74a0a4a6ac2800d",
  "input_commit": "36f24f0ab4e1c4eeb46e08905be452f17ca68882",
  "tree": "5763c6b0e33c074cd82f5b5df879f4a21e16759b",
  "path": "scripts/ci/podcast-desktop-preflight.test.py",
  "source_kind": "recovered_native_fileChange_at_dev_event",
  "bytes": 32930,
  "sha256": "3f60faa787d0ddf383b051cc83e2a5aabdc1c3470f9cd68faba8a6bc9617a16f",
  "product_adoption": 0,
  "protected_same": true
}

## END cloud/ci-native-identity-assertion/input-selection.json


## BEGIN cloud/ci-native-handshake-proof/recovery/recovery-receipt.json
bytes=3334 sha256=67fb000973ece0a6366a839ede56f6a5ac4a22933c032e9409124f38caddafdb

{
  "schema": "ci-handshake-executed-source-recovery/v1",
  "task_id": "task_e_6adf87d6d08c8323b594e02bad985e3b",
  "safe_capture_sha256": "581d082e6f2f5a6f3a112c676616585e3295bbdb736d1bfadf8de89368a1f572",
  "base_path": "/home/chenkuichen/app/jcv-podcast/podcast/review/system-completion-2026-10-26/desktop-ready/cloud/ci-native-finalizer/native/scripts/ci/podcast-desktop-preflight.test.py",
  "base_bytes": 26735,
  "base_sha256": "8dbf405a66f0fccb376b76a5862da87c607d457ea2654a0c87070b28a63360e1",
  "applied": [
    {
      "event_index": 38,
      "native_id": "exec-e7123c12-6613-4823-8a8d-0d5e836dcdb2",
      "completedAtMs": 1793034301880,
      "before_sha256": "8dbf405a66f0fccb376b76a5862da87c607d457ea2654a0c87070b28a63360e1",
      "after_sha256": "3f60faa787d0ddf383b051cc83e2a5aabdc1c3470f9cd68faba8a6bc9617a16f",
      "patch_sha256": "4b583d3391666b1a87b6740f9f7915401e5e2e5b17b07a744b2d2252ba512604"
    }
  ],
  "executed_bytes": 32930,
  "executed_sha256": "3f60faa787d0ddf383b051cc83e2a5aabdc1c3470f9cd68faba8a6bc9617a16f",
  "duplicate_turn_views_equal_and_deduplicated": true,
  "dev_event_index": 45,
  "dev_native_id": "exec-af3365ee-3215-44f8-9672-b783754f4ba6",
  "dev_completedAtMs": 1793034323120,
  "dev_durationMs": 13689,
  "dev_exitCode": 1,
  "public_processId": "33824",
  "public_processId_is_not_claimed_kernel_pid": true,
  "aggregate_bytes": 5004,
  "aggregate_sha256": "9f18ff332e66d9fd691c2903e610cb61af0331c21b19fa1ec7564e43cb82f3d4",
  "aggregate_is_combined_public_stream_not_original_stdout_stderr": true,
  "command_is_rendered_not_original_argv": true,
  "post_dev_restore_event_index_not_replayed": 57,
  "test_methods": [
    "SupervisorContracts.test_finalizer_real_normal_and_monitor_fault",
    "SupervisorContracts.test_parent_edge_identity_pin",
    "SupervisorContracts.test_three_child_barrier_overlap_isolation_and_binary_roundtrip",
    "SupervisorContracts.test_log_frames_reject_corruption",
    "SupervisorContracts.test_primary_exit_seven_preserved_and_all_raw_collected",
    "SupervisorContracts.test_early_spawn_failure_cleans_started_group",
    "SupervisorContracts.test_timeout_kills_ignoring_child_and_grandchild_but_not_foreign_group",
    "SupervisorContracts.test_successful_direct_child_cannot_leave_daemonized_descendant",
    "SupervisorContracts.test_owned_descendants_cross_pgid_and_sid_are_cleaned",
    "SupervisorContracts.test_post_launch_io_fault_preserves_primary_and_cleans_child",
    "SupervisorContracts.test_monitor_raw_pins_and_receipt_faults_are_nonzero_with_log_receipt",
    "SupervisorContracts.test_cleanup_signal_error_is_secondary_and_cannot_raise_green",
    "SupervisorContracts.test_term_and_int_preserve_signal_exit_and_reap",
    "SupervisorContracts.test_incomplete_evidence_and_cleanup_never_raise_green",
    "StaticContracts.test_python_compiles_without_pyc",
    "StaticContracts.test_fixed_groups_and_cli_are_closed",
    "StaticContracts.test_workflow_single_native_job_and_exact_commands",
    "StaticContracts.test_retired_hosted_and_protected_pins",
    "StaticContracts.test_product_diff_allowlist"
  ],
  "changed_method_from_base": [
    "SupervisorContracts.test_finalizer_real_normal_and_monitor_fault"
  ],
  "remaining_18_method_bodies_byte_exact": true,
  "executed_captured_commands_or_product_source": false
}

## END cloud/ci-native-handshake-proof/recovery/recovery-receipt.json


## BEGIN cloud/ci-native-handshake-proof/recovery/source-readback.md
bytes=1842 sha256=9612c80c486cf5a6a6f722e43a8ad91c6f49f89fdb1d63bf60b84fdc16b81cee

# 執行版 source 已離線回收

原 public fileChange event38（exec-e7123c12-6613-4823-8a8d-0d5e836dcdb2）完成於2026-10-26T17:05:01.880Z；只取 test patch，對原8dbf405a… exact context套用。輸出 `podcast-desktop-preflight.test.executed.py` 為32,930B、SHA256 `3f60faa787d0ddf383b051cc83e2a5aabdc1c3470f9cd68faba8a6bc9617a16f`，與四case receipt的執行pin相同。event57 restore在dev之後，未replay；兩份turn event view相同，只處理一次。

event45（exec-af3365ee-3215-44f8-9672-b783754f4ba6）完整public aggregate在 `dev-aggregatedOutput.txt`：5,004B／SHA256 `9f18ff332e66d9fd691c2903e610cb61af0331c21b19fa1ec7564e43cb82f3d4`。四traceback都line223 foreign整dict equality；footer為 `Ran 2 tests in 12.766s`／`FAILED (failures=4)`，native exitCode1、durationMs13689。rendered command不是原argv，aggregate不是分離stdout/stderr，public processId33824不冒kernel PID。

靜態全文已核：原19 methods仍在（SupervisorContracts14＋StaticContracts5），其餘18 body逐byte相同。新wrapper先呼original_discover、讀其owned/provenance後原樣return，沒有手塞owned；指定grand edge/ticks符合才放allow_escape，真child setpgrp/setsid後ack，observer再proc核，normal才放allow_parent_exit／fault等下一monitor。finally還原wrapper。foreign.pollNone斷言在line223前已成立；四case後續assert因該失敗尚未跑到，不當已成功。

這關閉前份audit的「執行版source／traceback缺件」，不改dev RED／final未跑／原Pi gate。原capture／fileChange／dev／restore事件、patch、時間線及來源SHA在同目錄，機械script不執行捕獲命令或產品；首次replayer只因漏計StaticContracts而metadata assert失敗，原件保於recovery-attempt1-parser-error.txt，修解析後成功，不屬產品dev。

## END cloud/ci-native-handshake-proof/recovery/source-readback.md


## BEGIN cloud/ci-native-handshake-proof/recovery/dev-aggregatedOutput.txt
bytes=5004 sha256=9f18ff332e66d9fd691c2903e610cb61af0331c21b19fa1ec7564e43cb82f3d4

test_finalizer_real_normal_and_monitor_fault (__main__.SupervisorContracts.test_finalizer_real_normal_and_monitor_fault) ... 
  test_finalizer_real_normal_and_monitor_fault (__main__.SupervisorContracts.test_finalizer_real_normal_and_monitor_fault) (mode='setpgrp', monitor_fault=False) ... FAIL
  test_finalizer_real_normal_and_monitor_fault (__main__.SupervisorContracts.test_finalizer_real_normal_and_monitor_fault) (mode='setpgrp', monitor_fault=True) ... FAIL
  test_finalizer_real_normal_and_monitor_fault (__main__.SupervisorContracts.test_finalizer_real_normal_and_monitor_fault) (mode='setsid', monitor_fault=False) ... FAIL
  test_finalizer_real_normal_and_monitor_fault (__main__.SupervisorContracts.test_finalizer_real_normal_and_monitor_fault) (mode='setsid', monitor_fault=True) ... FAIL
test_parent_edge_identity_pin (__main__.SupervisorContracts.test_parent_edge_identity_pin) ... ok

======================================================================
FAIL: test_finalizer_real_normal_and_monitor_fault (__main__.SupervisorContracts.test_finalizer_real_normal_and_monitor_fault) (mode='setpgrp', monitor_fault=False)
----------------------------------------------------------------------
Traceback (most recent call last):
  File "/workspace/jcv-podcast/scripts/ci/podcast-desktop-preflight.test.py", line 223, in test_finalizer_real_normal_and_monitor_fault
    self.assertEqual(observed["foreign_before"], observed["foreign_after"])
AssertionError: {'pid[14 chars]e': 'R', 'ppid': 5742, 'pgrp': 5818, 'session'[114 chars]30)'} != {'pid[14 chars]e': 'S', 'ppid': 5742, 'pgrp': 5818, 'session'[114 chars]30)'}
  {'argv': '/root/.pyenv/versions/3.11.15/bin/python3 -I -B -c import '
           'time;time.sleep(30)',
   'pgrp': 5818,
   'pid': 5818,
   'ppid': 5742,
   'session': 5818,
   'start_ticks': 674946,
-  'state': 'R'}
?            ^

+  'state': 'S'}
?            ^


======================================================================
FAIL: test_finalizer_real_normal_and_monitor_fault (__main__.SupervisorContracts.test_finalizer_real_normal_and_monitor_fault) (mode='setpgrp', monitor_fault=True)
----------------------------------------------------------------------
Traceback (most recent call last):
  File "/workspace/jcv-podcast/scripts/ci/podcast-desktop-preflight.test.py", line 223, in test_finalizer_real_normal_and_monitor_fault
    self.assertEqual(observed["foreign_before"], observed["foreign_after"])
AssertionError: {'pid[14 chars]e': 'R', 'ppid': 5742, 'pgrp': 5825, 'session'[114 chars]30)'} != {'pid[14 chars]e': 'S', 'ppid': 5742, 'pgrp': 5825, 'session'[114 chars]30)'}
  {'argv': '/root/.pyenv/versions/3.11.15/bin/python3 -I -B -c import '
           'time;time.sleep(30)',
   'pgrp': 5825,
   'pid': 5825,
   'ppid': 5742,
   'session': 5825,
   'start_ticks': 675275,
-  'state': 'R'}
?            ^

+  'state': 'S'}
?            ^


======================================================================
FAIL: test_finalizer_real_normal_and_monitor_fault (__main__.SupervisorContracts.test_finalizer_real_normal_and_monitor_fault) (mode='setsid', monitor_fault=False)
----------------------------------------------------------------------
Traceback (most recent call last):
  File "/workspace/jcv-podcast/scripts/ci/podcast-desktop-preflight.test.py", line 223, in test_finalizer_real_normal_and_monitor_fault
    self.assertEqual(observed["foreign_before"], observed["foreign_after"])
AssertionError: {'pid[14 chars]e': 'R', 'ppid': 5742, 'pgrp': 5832, 'session'[114 chars]30)'} != {'pid[14 chars]e': 'S', 'ppid': 5742, 'pgrp': 5832, 'session'[114 chars]30)'}
  {'argv': '/root/.pyenv/versions/3.11.15/bin/python3 -I -B -c import '
           'time;time.sleep(30)',
   'pgrp': 5832,
   'pid': 5832,
   'ppid': 5742,
   'session': 5832,
   'start_ticks': 675539,
-  'state': 'R'}
?            ^

+  'state': 'S'}
?            ^


======================================================================
FAIL: test_finalizer_real_normal_and_monitor_fault (__main__.SupervisorContracts.test_finalizer_real_normal_and_monitor_fault) (mode='setsid', monitor_fault=True)
----------------------------------------------------------------------
Traceback (most recent call last):
  File "/workspace/jcv-podcast/scripts/ci/podcast-desktop-preflight.test.py", line 223, in test_finalizer_real_normal_and_monitor_fault
    self.assertEqual(observed["foreign_before"], observed["foreign_after"])
AssertionError: {'pid[14 chars]e': 'R', 'ppid': 5742, 'pgrp': 5839, 'session'[114 chars]30)'} != {'pid[14 chars]e': 'S', 'ppid': 5742, 'pgrp': 5839, 'session'[114 chars]30)'}
  {'argv': '/root/.pyenv/versions/3.11.15/bin/python3 -I -B -c import '
           'time;time.sleep(30)',
   'pgrp': 5839,
   'pid': 5839,
   'ppid': 5742,
   'session': 5839,
   'start_ticks': 675932,
-  'state': 'R'}
?            ^

+  'state': 'S'}
?            ^


----------------------------------------------------------------------
Ran 2 tests in 12.766s

FAILED (failures=4)

## END cloud/ci-native-handshake-proof/recovery/dev-aggregatedOutput.txt


## BEGIN cloud/ci-native-handshake-proof/recovery/event-timeline.json
bytes=9829 sha256=4740aeaa7f79918fff51a0e8133fa29675c79168b0a93dce72c99080dfb5156b

[
  {
    "event_index": 13,
    "id": "exec-46e0307d-44db-4ba8-8e9c-e4184c2f48ee",
    "type": "commandExecution",
    "completedAtMs": 1793034245809,
    "completed_utc": "2026-10-26T17:04:05.809000+00:00",
    "status": "completed",
    "exitCode": 0,
    "before_dev": true,
    "rendered_command_only_not_original_argv": "/bin/bash -lc 'pwd; hostname; git status --short --branch; git rev-parse HEAD''^{tree}; git rev-parse HEAD''^; find .. -name AGENTS.md -print; find /workspace -maxdepth 2 -name AGENTS.md -print 2>/dev/null; find / -maxdepth 2 -name AGENTS.md -print 2>/dev/null | head -50'"
  },
  {
    "event_index": 19,
    "id": "exec-8f61be56-63c6-48c0-b960-f52d767ae219",
    "type": "commandExecution",
    "completedAtMs": 1793034250479,
    "completed_utc": "2026-10-26T17:04:10.479000+00:00",
    "status": "completed",
    "exitCode": 0,
    "before_dev": true,
    "rendered_command_only_not_original_argv": "/bin/bash -lc \"cat AGENTS.md; printf '\\\\nHEAD '; git rev-parse HEAD; printf 'branch '; git branch --show-current; sha256sum podcast/review/system-completion-2026-10-26/desktop-ready/owner-directive.md podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/ci-native-handshake-proof.md podcast/review/system-completion-2026-10-26/desktop-ready/triad/ci-native-finalizer-source-review/report.md; git log -1 --oneline --decorate; git remote -v\""
  },
  {
    "event_index": 25,
    "id": "exec-2719bc11-4b40-48fb-9367-c70aacc0112a",
    "type": "commandExecution",
    "completedAtMs": 1793034253502,
    "completed_utc": "2026-10-26T17:04:13.502000+00:00",
    "status": "completed",
    "exitCode": 0,
    "before_dev": true,
    "rendered_command_only_not_original_argv": "/bin/bash -lc \"git branch -m review/p3-native-ci-handshake-20261027; cat INDEX.md; cat podcast/INDEX.md; sed -n '1,240p' scripts/ci/podcast-desktop-preflight.test.py; git status --short --branch; git check-ignore -v podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof/raw/x || true; cat .git/info/exclude\""
  },
  {
    "event_index": 31,
    "id": "exec-3f12d3a9-1647-43e7-a057-922da997a35e",
    "type": "commandExecution",
    "completedAtMs": 1793034257953,
    "completed_utc": "2026-10-26T17:04:17.953000+00:00",
    "status": "completed",
    "exitCode": 0,
    "before_dev": true,
    "rendered_command_only_not_original_argv": "/bin/bash -lc \"sed -n '240,760p' scripts/ci/podcast-desktop-preflight.test.py; rg -n \\\"def (discover_owned|finalize_owned|run_supervisor|proc_identity)|fault\\\\(\\\" scripts/ci/podcast-desktop-preflight.py; sed -n '120,520p' scripts/ci/podcast-desktop-preflight.py; sha256sum scripts/ci/podcast-desktop-preflight.py .github/workflows/*.yml scripts/ci/* 2>/dev/null | rg 'd70b741|podcast-desktop|workflow|p3-' | head -80\""
  },
  {
    "event_index": 38,
    "id": "exec-e7123c12-6613-4823-8a8d-0d5e836dcdb2",
    "type": "fileChange",
    "completedAtMs": 1793034301880,
    "completed_utc": "2026-10-26T17:05:01.880000+00:00",
    "status": "completed",
    "exitCode": null,
    "before_dev": true,
    "rendered_command_only_not_original_argv": null
  },
  {
    "event_index": 45,
    "id": "exec-af3365ee-3215-44f8-9672-b783754f4ba6",
    "type": "commandExecution",
    "completedAtMs": 1793034323120,
    "completed_utc": "2026-10-26T17:05:23.120000+00:00",
    "status": "failed",
    "exitCode": 1,
    "before_dev": false,
    "rendered_command_only_not_original_argv": "/bin/bash -lc 'python3 -I -B scripts/ci/podcast-desktop-preflight.test.py SupervisorContracts.test_finalizer_real_normal_and_monitor_fault SupervisorContracts.test_parent_edge_identity_pin'"
  },
  {
    "event_index": 51,
    "id": "exec-81556aed-eee5-4525-ba92-23d598f85731",
    "type": "commandExecution",
    "completedAtMs": 1793034332694,
    "completed_utc": "2026-10-26T17:05:32.694000+00:00",
    "status": "completed",
    "exitCode": 0,
    "before_dev": false,
    "rendered_command_only_not_original_argv": "/bin/bash -lc \"find podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof/raw -type f -printf '%p %s\\\\n' | sort; du -sh podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof/raw; git diff -- scripts/ci/podcast-desktop-preflight.test.py | sed -n '1,260p'\""
  },
  {
    "event_index": 57,
    "id": "exec-f9b049af-9a85-4f98-9b89-034c006e835b",
    "type": "commandExecution",
    "completedAtMs": 1793034346845,
    "completed_utc": "2026-10-26T17:05:46.845000+00:00",
    "status": "completed",
    "exitCode": 0,
    "before_dev": false,
    "rendered_command_only_not_original_argv": "/bin/bash -lc \"git restore --source=HEAD -- scripts/ci/podcast-desktop-preflight.test.py\npython3 -I -B - <<'PY'\nfrom pathlib import Path\nimport base64, gzip, hashlib, io, json, os, tarfile, tempfile\nroot=Path('podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof')\nraw=root/'raw'\narchive=root/'archive'\narchive.mkdir(parents=True, exist_ok=True)\nfiles=sorted(p for p in raw.rglob('*') if p.is_file())\nmanifest=[]\nbuf=io.BytesIO()\nwith gzip.GzipFile(fileobj=buf, mode='wb', mtime=0) as gz:\n  with tarfile.open(fileobj=gz, mode='w') as tf:\n    for p in files:\n      rel=p.relative_to(root).as_posix(); data=p.read_bytes(); mode=p.stat().st_mode & 0o777\n      info=tarfile.TarInfo(rel); info.size=len(data); info.mode=mode; info.mtime=0; info.uid=info.gid=0; info.uname=info.gname=''\n      tf.addfile(info, io.BytesIO(data))\n      manifest.append({'path':rel,'mode':format(mode,'04o'),'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()})\nblob=buf.getvalue()\nencoded=base64.encodebytes(blob)\n(archive/'raw-evidence.tar.gz.base64').write_bytes(encoded)\nmeta={'schema':'ci-native-handshake-proof-archive/v1','source_prefix':'raw/','file_count':len(manifest),'tar_gz_bytes':len(blob),'tar_gz_sha256':hashlib.sha256(blob).hexdigest(),'base64_bytes':len(encoded),'base64_sha256':hashlib.sha256(encoded).hexdigest(),'files':manifest}\n(archive/'manifest.json').write_text(json.dumps(meta,indent=2,sort_keys=True)+'\\\\n')\n# Required full decode/extract/readback.\ndecoded=base64.b64decode(encoded, validate=False)\nassert hashlib.sha256(decoded).hexdigest()==meta['tar_gz_sha256']\nwith tempfile.TemporaryDirectory() as td:\n  with tarfile.open(fileobj=io.BytesIO(decoded),mode='r:gz') as tf: tf.extractall(td)\n  for item in manifest:\n    p=Path(td)/item['path']; data=p.read_bytes()\n    assert len(data)==item['bytes'] and hashlib.sha256(data).hexdigest()==item['sha256']\n    assert format(p.stat().st_mode & 0o777,'04o')==item['mode']\nreceipt={'schema':'ci-native-handshake-proof-construction/v1','status':'DEV_RED_STOPPED','seed':'698ecd07da8afa6f20806f101f5501f44a6c43d5','tree':'a22f061f11fec89d9f5ea11a6c36cf89237d7b55','source_input_parent':'cf6e1f5b71c6ec6cf73229aee74a0a4a6ac2800d','branch':'review/p3-native-ci-handshake-20261027','dev_command':'python3 -I -B scripts/ci/podcast-desktop-preflight.test.py SupervisorContracts.test_finalizer_real_normal_and_monitor_fault SupervisorContracts.test_parent_edge_identity_pin','dev_exit':1,'dev_result':'2 methods run; parent-edge passed; four handshake subcases reached proof but failed the added foreign full-dict equality because /proc state changed R to S','final_run':False,'native_trial_count':0,'test_delta_rolled_back':True,'stop_reason':'Sealed order requires stop on dev/final RED; no rerun or final allowed.','archive_readback':True,'archive_manifest_sha256':hashlib.sha256((archive/'manifest.json').read_bytes()).hexdigest(),'helper_sha256':hashlib.sha256(Path('scripts/ci/podcast-desktop-preflight.py').read_bytes()).hexdigest(),'test_restored_sha256':hashlib.sha256(Path('scripts/ci/podcast-desktop-preflight.test.py').read_bytes()).hexdigest()}\n(root/'result.json').write_text(json.dumps(receipt,indent=2,sort_keys=True)+'\\\\n')\nPY\nsha256sum scripts/ci/podcast-desktop-preflight.py scripts/ci/podcast-desktop-preflight.test.py podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof/archive/* podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof/result.json\ngit status --short --branch\""
  },
  {
    "event_index": 63,
    "id": "exec-c90059c5-863c-4386-89a4-d2f2bb669887",
    "type": "commandExecution",
    "completedAtMs": 1793034349719,
    "completed_utc": "2026-10-26T17:05:49.719000+00:00",
    "status": "completed",
    "exitCode": 0,
    "before_dev": false,
    "rendered_command_only_not_original_argv": "/bin/bash -lc 'git add podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof/archive podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof/result.json && git diff --cached --stat && git diff --cached -- podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof/result.json && git commit -m \"test(ci): preserve native handshake dev failure evidence\" && git status --short --branch'"
  },
  {
    "event_index": 80,
    "id": "exec-69797f15-c75c-4924-a151-e302fd4cf1fe",
    "type": "commandExecution",
    "completedAtMs": 1793034357545,
    "completed_utc": "2026-10-26T17:05:57.545000+00:00",
    "status": "completed",
    "exitCode": 0,
    "before_dev": false,
    "rendered_command_only_not_original_argv": "/bin/bash -lc \"nl -ba podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof/result.json; nl -ba podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof/archive/manifest.json | sed -n '1,35p'; git log -1 --oneline; git status --porcelain\""
  }
]

## END cloud/ci-native-handshake-proof/recovery/event-timeline.json


## BEGIN ci-handshake-red-audit.md
bytes=4915 sha256=68c6462d1d9813f31621887be89b9234401bf63e37a2cd9f035485bb382770b5

# Handshake dev RED：原件窄核

2026-10-27。Task `task_e_6adf87d6d08c8323b594e02bad985e3b`，tree `dfd7ab69a6f697bbde7ff047213fb2d182d94d11`。**維持 DEV_RED_STOPPED／不採 source／不 trial。**僅讀原件及安全解碼，0產品／測試／Cloud／模型／環境 mutation。

## 原件與還原

`cloud/ci-native-handshake-proof/candidate.json` 只列 result、manifest、base64 archive 三檔。result 記 dev exit=1、兩 methods、四 subcases 因新增 foreign full-dict equality 失敗，final_run=false、trial=0、test 已還原 `8dbf405a66f0fccb376b76a5862da87c607d457ea2654a0c87070b28a63360e1`。這些執行結論有 ledger，未附完整 unittest stdout/stderr/footer，不冒稱已讀到失敗 traceback。

manifest SHA `da29598b9bd41ff7d5515b7fa69497a3184e82c38ceea8d52f570df98c1dc24d`；base64 98,175B；gzip 72,673B、SHA `30f0635f1ed451938d2898896b7a8ea320f59e95502f44599cd3540323223466`。各層 bytes/SHA均實核。

還原至 `cloud/ci-native-handshake-proof/unpacked/`：36 regular files／617,448B，安全相對 raw/、無 link／device／sparse／重名，mode0644，逐件 bytes/SHA及寫後讀回同。自身證據：`root-unpack-readback.json`、`root-case-readback.json`；未執行原件。

## 四 case 實際值

共同 prefix：`unpacked/raw/run-1793034310337758009-5742/`。表中 tuple 為 PGID／SID，waited 來自 receipt.adopted_reaps，status 都15。

| case | grand PID／ticks | 原 tuple→escape ack及proc tuple | waited | direct exits |
|---|---|---|---|---|
| setpgrp-normal | 5823／675139 | 5820/5820→5823/5820 | 5823 | 0,0,0 |
| setpgrp-fault | 5830／675393 | 5827/5827→5830/5827 | 5830 | -15,-15,-15 |
| setsid-normal | 5837／675676 | 5834/5834→5837/5837 | 5837 | 0,0,0 |
| setsid-fault | 5844／676085 | 5841/5841→5844/5844 | 5844 | -15,-15,-15 |

- observer 的 discover 指定 child identity 與 edge.child 完全相同；edge 也在 tree group 的 receipt.provenance。ack／外 proc 保同 grand PID/ticks，setpgrp 真換 PGID且保 SID，setsid 真換 PGID/SID。
- observer 事件依次記 original-discover-before-allow_escape、ack/proc verified；normal 才放 allow_parent_exit，fault 記下一 monitor 注錯且 parents held。child 真 argv 含等待兩個不同 barrier、實際 setpgrp/setsid 後寫 ack；不是只以 mode 名稱推定 escape。**執行版 test 缺，尚不能獨立核 wrapper 先呼 orig_discover／未 fake owned，以及事件實際落證程式順序。**archive 交的是 observer 內 ack/proc 副本，沒有另外的 barrier/ack 原檔。
- 三 direct 在 post-escape observer 都非 zombie，receipt 真 OS 存活區間共同重疊約0.223–0.250秒；三 direct 的 finalizer waited 全true。四個指定 grand 都有 exact waited PID/ticks，finalizer.complete=true、residual／unknown_adopted／cleanup_failures 空。fault primary 保 OSError `narrow monitor fault after provenance handshake`，normal 無 primary；這些是各 helper invocation 的結果，不把外層 dev RED 改綠。
- 四 foreign（5818、5825、5832、5839）before→after **只有 state R→S**；pid、start_ticks、ppid、pgrp、session、argv 全相同，after=S／alive=true。其 PID 均未列 cleanup sent 或 adopted_reaps。不能把正常 runnable→sleeping 當身份替換。
- 四 capture.log 都完整閉合7個 frame；獨立解碼逐 offset／length／SHA 核回六 streams＋完整 receipt，與各原檔 byte-exact，observer.log_sha 相符。24 streams 均0B，確有空流閉合，不能冒非空輸出案例。observer.receipt 與 receipt.json 相同。

## 尚缺與最多兩步

四 receipt 都釘執行版 test SHA **`3f60faa787d0ddf383b051cc83e2a5aabdc1c3470f9cd68faba8a6bc9617a16f`**，不是交回的8dbf版。helper pin 為原 `d70b741da527f6e882210bff66aa44945645be03fe0af273dd816d0fec8c7b64`，與既有 finalizer helper 原 bytes 相同；23 repository pins／census before/after未變。三檔 diff 沒交產品 delta，不能由 revert 推出執行版其餘19 methods/assert 全保。

1. **先續原件回收，不重跑。**由 Root 沿原 native fileChange／commands 回收 SHA=3f60 的實際 test 全文、source delta、完整 dev argv／UTC／stdout／stderr／footer／exit與runtime pins。若原 native 件已不存在就具名缺件；不得用舊8dbf加自行推測重建，也不得把回收變新驗證額度。
2. **只修 foreign 身份比較。**若三方另封有界 source 修復，將整 dict equality 改核上列六穩定欄，並保 `foreign.poll() is None`、fresh proc same PID/ticks、state非Z／dead與 foreign 未被 signal／reap。允 R/S正常轉換，原 provenance／escape／waited／foreign保護及19 methods/assert 不減。原dev1 RED與未跑final保留；本票1dev已用，不自行重送／補final／換票洗額度。

四 case 資料自洽；執行版 source與封版19項成功原件仍缺。原Pi SOURCE REJECT／trial NO有效。

## END ci-handshake-red-audit.md


## BEGIN triad/ci-native-finalizer-source-review/report.md
bytes=3274 sha256=2e7983e8b4b3154faa30064381849fe110194b38cd81dc9471eb67d992dc810d

## 裁定

- **SOURCE：REJECT（本票必交證明未閉）**，不把19PASS升為整票source接受。
- **一次正常native trial：NO。** 目前仍 **NOT_RUN，count 0**。
- 本版兩個核心body修復可具名確認，但不等於可執行subject已接受；舊兩票REJECT不變。

本次已讀所供兩產品、工單、raw及YAML全文；0工具／執行／寫入／派工。

## 原兩個P1已實質修正

**exception未reap：已修到body。**  
正常與launch／monitor exception都由finally呼叫同一`finalize_owned`；包含direct `Popen.wait`、已證own descendants逐PID `waitpid`、residual及unknown-adopted census。結果收集不再因exception留下空groups；單stream失敗仍收其他stream，receipt-file失敗仍嘗試log出口。

**parent僅PID：已修正。**  
`discover_owned`現在核同次table內parent的start_ticks與saved identity，provenance保完整parent／child；有限identity正反例也對應此修法。

原group7後再raw／receipt故障的測試，實際保primary7與secondary，這項不再沿用上一票未修指控。

## 剩餘阻點是具體握手，不是泛化OS風險

`test_finalizer_real_normal_and_monitor_fault`在：

```python
point == "after_discover" and grandchild檔存在
```

便release；fault版更立即拋exception。**檔案存在不代表該grandPID已被該次discover納入owned。** 最後只assert「某組有provenance」，不能補證release前已記該孫程序的身份。

孫程序又在release後才執行setpgrp／setsid，沒有轉換完成ack及OS身份核回。因此matrix不能證「已追蹤、已跨PGID/SID後發生monitor fault」；可能只測到逃逸前cleanup。原另一個cross-PGID/SID正常案可保，但不能拼接成這個故障序列。

**其中「provenance確認後才release」是工單明示交付，不只是額外嚴格解讀。** post-escape fault的證明亦須維持held。construction report所稱「provenance-confirmed handshake」超過實碼所證。

## 最小可驗下一步

下一具名有界方案可先限 **selftest握手修正**，不預設再改supervisor：

1. 讀grandchild檔的**確切PID**，等該組provenance含此PID／start_ticks及matching parent身份，才release。
2. 孫程序完成setpgrp／setsid後寫ack；observer核同PID/start_ticks與實際新PGID／SID，再於下一monitor注入故障。
3. 同一matrix保正常與故障：三direct結果、該孫PID實際adopted reap、residual／unknown空、foreign身份不變、完整streams／receipt由log重建。正常仍須成功，不只增加拒絕案。

這不是要求真PID重用或全OS惡意隔離。若修握手後暴露body缺陷，再依真負件定最小hunk，不能先假定會過。

## 證據／試行界線

原17methods保留，加2methods，final **19/19、exit0、60.668s**成立；dev2的label RED保留，不能改稱當時PASS。但它們沒有跑真12檔Node suites，也未證account放行或native平行。

本票 **3dev＋final已用盡**，本裁定不授重跑。feature commit可審可退不等部署，但也不能代必交proof。補證同版經Root接受後，才重新裁一次試行；屆時仍只能是既有P3單job／2CPU4G／三固定組／完整log與guest清場，不改VM、runner、metadata或required4。
## END triad/ci-native-finalizer-source-review/report.md
