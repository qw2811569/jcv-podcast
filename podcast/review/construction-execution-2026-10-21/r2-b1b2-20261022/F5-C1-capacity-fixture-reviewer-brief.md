Root FULL讀你的73a39a4 ACCEPT70 narrow。先保留該報告歷史，不以它全包accept：Pi085d30e9在actual child _PrepWatch._add發現容量sourcegap marker被4096gate擋掉，Root已真同consumer重現SYSTEMD_JOB_CONFLICT/4096events/gapMarkers=[]（空history4097與history4095+valid malformed兩案），原不是普通jobs衝突。已交作者只窄修remaining capacity協調/有界gapslot，新source尚未到；不擴N1–N6或T1/T2為新gate。請先讀下actualcounter，自行實證後把此確切R1列追補，無需重做整包。待新source Root再給exactbytes做唯一容量delta審。
同時Root test-only commit1ed519efc6ed96d22eb50cd198f32a6a11e6797a可先審，四fixture組FD4→15→26→35→46證實oldcleanup只結束synthetic child但沒關自己holder/source/journal/parentFD，182 full Root test晚段EMFILE；又ambient CBM /tmp事件被正確完整記錄，oldassert錯要求all ledger僅2。Root只捕獲每次nested setUp自己的children/fixtures，assert後停自己fakechild，再清自己的opaque handle，已teardown者held={}不重關，絕不掃其他fixture/production；R1斷言保cookie71+parseGap exact once且加入真kernel無關sibling必被記錄。生產6bytes完全70/a8等不變、無FDlimit放寬。Root四輪FD4→4、182 PASS0skip27.843s exactsource/teststable，原182FAIL5保留。請窄判fixture差分ACCEPT_FIXTURE_DELTA或確切REVISE，report可寫新的independent-F5-C1-capacity-fixture-addendum.md；不變更code/pin/CI/VM、不另派模型、commit/push現有branch。

--- CAPACITY ACTUAL BEFORE ---
{
  "at": "2026-10-22T08:32:19.687704+00:00",
  "sourceSha256": "70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690",
  "scope": "actual drain plus actual child _PrepWatch._add; controlled raw/history, no kernel/manager acceptance",
  "actualManagerCalls": 0,
  "results": [
    {
      "case": "empty_then_4097_records",
      "error": "SYSTEMD_JOB_CONFLICT",
      "recordedEvents": 4096,
      "gapMarkers": [],
      "lastRecorded": {
        "signal": "inotify",
        "wd": 1,
        "mask": 2,
        "cookie": 4095,
        "name": ""
      }
    },
    {
      "case": "history_4095_then_valid_and_parse_gap",
      "error": "SYSTEMD_JOB_CONFLICT",
      "recordedEvents": 4096,
      "gapMarkers": [],
      "lastRecorded": {
        "signal": "inotify",
        "wd": 1,
        "mask": 2,
        "cookie": 71,
        "name": ""
      }
    }
  ]
}


--- FIXTURE DIFF ---
diff --git a/scripts/friday-operator/test_native_unit_reference.py b/scripts/friday-operator/test_native_unit_reference.py
index a10cc5e..ae7e1f2 100644
--- a/scripts/friday-operator/test_native_unit_reference.py
+++ b/scripts/friday-operator/test_native_unit_reference.py
@@ -1101,7 +1101,7 @@ class StagingServicePrepCustodyTests(unittest.TestCase):
             return raw,('SYNTHETIC',hashlib.sha256(raw).hexdigest())
         account=pwd.struct_passwd((OWNER.pw_name,'x',OWNER.pw_uid,OWNER.pw_gid,'',str(home),'/bin/sh'))
         real_getpwnam=pwd.getpwnam
-        self.metadata=[dict(m._PREP_IDENTITY)];self.spawned=[];self.children=[];self.recheck=[]
+        self.metadata=[dict(m._PREP_IDENTITY)];self.spawned=[];self.children=[];self.fixtures=[];self.recheck=[]
         self.bus=PrepBus(prep_expected(str(self.template),str(self.pin),self.man,self.cfg));self.child_timeout=1
         modules={'native_systemd':m,'native_trust':trust,'native_capture':capture,
                  'native_adapter':types.SimpleNamespace(_contracts=lambda:contracts)}
@@ -1132,7 +1132,9 @@ class StagingServicePrepCustodyTests(unittest.TestCase):
                      mock.patch.object(capture._RealReader,'__init__',reader_init)):
             item.start();self.addCleanup(item.stop)
         self.policy=trust.load_capture_host_policy(contracts=contracts)
-        self.addCleanup(self.stop_children)
+        # Nested subtests call setUp again: capture THIS host's lists rather
+        # than reading whichever lists the last setUp left on self.
+        self.addCleanup(self.cleanup_children,self.children,self.fixtures)
     def bootstrap_recheck(self):
         # SYNTHETIC closure recheck; ``bootstrap_drift`` models custody drift.
         if getattr(self,'bootstrap_drift',False):m._fail('PREP_NOT_VERIFIED')
@@ -1166,16 +1168,29 @@ class StagingServicePrepCustodyTests(unittest.TestCase):
         proc.child.thread.join(3)
         proc.child.child.close()   # a real child's socket end ends with its process
     def stop_children(self):
-        for fixture in list(m._PREP_HELD):m._PREP_HELD.remove(fixture)
-        for child in self.children:
+        self.cleanup_children(self.children,self.fixtures)
+    @staticmethod
+    def cleanup_children(children,fixtures):
+        # Assertions already checked the intentionally held connection. Only
+        # this test's synthetic children end here; then release its own RO
+        # custody/source/journal FDs. Never sweep another fixture's handles.
+        for child in children:
             try:child.parent.shutdown(socket.SHUT_RDWR)
             except OSError:pass
             child.thread.join(3)
             try:child.child.close()
             except OSError:pass
+        for fixture in fixtures:
+            if fixture in m._PREP_HELD:m._PREP_HELD.remove(fixture)
+            if fixture._host['held']:fixture._teardown(reap=False)
     def prepare(self,policy=None):
         with mock.patch.object(m.os,'getuid',return_value=0),mock.patch.object(m.os,'geteuid',return_value=0):
-            return m.prepare_staging_deadline_fixture(self.policy if policy is None else policy)
+            try:fixture=m.prepare_staging_deadline_fixture(self.policy if policy is None else policy)
+            except Exception as exc:
+                fixture=getattr(exc,'fixture',None)
+                if fixture is not None:self.fixtures.append(fixture)
+                raise
+            self.fixtures.append(fixture);return fixture
     def journal(self):
         rows=[]
         for f in sorted((self.vault/'staging-service-prep').iterdir()):
@@ -1668,12 +1683,22 @@ class StagingServicePrepCustodyTests(unittest.TestCase):
                 def read(fd,inject=inject,real=real):return inject.pop() if inject else real(fd)
                 if where=='parent':inject.append(raw);state={'fired':True}
                 else:state=self.tail_hook('final-drain',lambda:inject.append(raw))
-                with mock.patch.object(m,'_prep_inotify_read',read),self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):
+                handoff=m._PrepHostWatch.send
+                def send(watch,channel,packet):
+                    sibling=self.root/'unrelated-watch-sibling'
+                    sibling.write_bytes(b'noise');sibling.unlink()   # real unrelated namespace events, kept in ledger
+                    return handoff(watch,channel,packet)
+                with mock.patch.object(m._PrepHostWatch,'send',send),mock.patch.object(m,'_prep_inotify_read',read),\
+                        self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):
                     fixture.close()
                 self.assert_unref_zero(fixture,state,where)
                 durable=[e for r in self.journal() for e in r[2]['events'] if e.get('signal') in ('inotify','inotify-gap')]
-                self.assertEqual(durable,[{'signal':'inotify','wd':1,'mask':m._IN_MODIFY,'cookie':71,'name':''},
+                # Unrelated namespace activity is retained in the real ledger;
+                # this fault's decoded prefix and parse gap remain exact once.
+                target=[e for e in durable if e.get('cookie')==71 or e.get('signal')=='inotify-gap']
+                self.assertEqual(target,[{'signal':'inotify','wd':1,'mask':m._IN_MODIFY,'cookie':71,'name':''},
                                           {'signal':'inotify-gap','gap':'parse','offset':16,'tailBytes':3}])
+                if where=='child':self.assertTrue(any(e.get('name')=='unrelated-watch-sibling' for e in durable))
                 self.stop_children()
     def test_c1_precommit_second_close_intent_and_fallback_held_both_fail(self):
         # Pi R2: the second CLOSE_INTENT AND the fallback HELD fail -> explicit


--- FD AFTER ---
{
  "at": "2026-10-22T08:29:28.483921+00:00",
  "scope": "test-owned synthetic children and handles only; production unchanged",
  "rlimitNofile": [
    1048576,
    1048576
  ],
  "rows": [
    {
      "round": 0,
      "before": 4,
      "afterSyntheticCleanup": 4
    },
    {
      "round": 1,
      "before": 4,
      "afterSyntheticCleanup": 4
    },
    {
      "round": 2,
      "before": 4,
      "afterSyntheticCleanup": 4
    },
    {
      "round": 3,
      "before": 4,
      "afterSyntheticCleanup": 4
    }
  ]
}


--- ROOT182 AFTER ---
{
  "at": "2026-10-22T08:30:51.013723+00:00",
  "subject": "70eaf241 source with Root test-only owned fixture cleanup/noise regression",
  "command": [
    "sudo",
    "-n",
    "setpriv",
    "--reuid=1001",
    "--regid=1002",
    "--clear-groups",
    "--reset-env",
    "/usr/bin/env",
    "PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/bin:/bin",
    "/usr/bin/python3",
    "-I",
    "-B",
    "scripts/friday-operator/test_native_ci.py"
  ],
  "exit": 0,
  "log": "podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/F5-C1-fixture-root-portable-20261022T083022Z.log",
  "rawSha256": "0d7af2d1b0ba1ecb31a2f42a138dce8f5ea0d685b5b98c6a83db717ff269c508",
  "sourceBefore": {
    "native_entry.py": "001ab9274bd9900d328248c604b2411f8762edae93888b2f7d5790aad593369a",
    "native_adapter.py": "ce844b95c67a3dd2840115038edfd137d35847930c52b43393dee63c370374e6",
    "native_capture.py": "f6916b61ea18279d1247f5624cc1c0325f46f49eb92439cc9ac703994535f47d",
    "native_trust.py": "a8ab76059ee7192b85d708d0e00b6ba70c31a2587eecdc8f9187474964e74b4d",
    "native_transaction.py": "9c4e919e15cbd090ac022a073c6702f6e9a9bcc9bf72e95372d57059869c935e",
    "native_systemd.py": "70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690"
  },
  "sourceAfter": {
    "native_entry.py": "001ab9274bd9900d328248c604b2411f8762edae93888b2f7d5790aad593369a",
    "native_adapter.py": "ce844b95c67a3dd2840115038edfd137d35847930c52b43393dee63c370374e6",
    "native_capture.py": "f6916b61ea18279d1247f5624cc1c0325f46f49eb92439cc9ac703994535f47d",
    "native_trust.py": "a8ab76059ee7192b85d708d0e00b6ba70c31a2587eecdc8f9187474964e74b4d",
    "native_transaction.py": "9c4e919e15cbd090ac022a073c6702f6e9a9bcc9bf72e95372d57059869c935e",
    "native_systemd.py": "70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690"
  },
  "sourceStable": true,
  "testSha256": "79d11a06301901ba528caa13dc8a047e1d45c58f13c91b95f905e97026ed409e",
  "testStable": true,
  "metrics": [
    "Ran 182 tests in 27.843s",
    "OK"
  ],
  "boundary": "portable actual private kernel FS/FD/inotify/SCM, synthetic host/bus; no matrix/CI/native acceptance"
}
