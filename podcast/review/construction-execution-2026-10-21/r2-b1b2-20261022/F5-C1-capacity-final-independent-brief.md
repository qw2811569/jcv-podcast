Root已合入並push author f164c489a433d9b25af13a3e35a897fc889bbd4b到p3/b3-r2-completion-20261022，目前d619ba53f8661645d954024c0819b37a87d2f481。請fetch --no-auto-maintenance origin，承接你3bfb329容量R1+fixtureACCEPT，只審70eaf241→20e345f3唯一capacitydelta，source/test精確SHA如下，不變更production/pins/VM/CI，不另派agent，不重開N1–N6/T1T2。用git archive固定d619含Rootfixture，而非your stalebranch。請實證原兩counter+history滿載、兩childcalls _gap/room接線、有界gapreserve2/ordinary4096、history exactonce/purejobgate維持、未知/overflow/parse前綴。Root已重跑184PASS0skip28.682s及三舊counter和5語意點全通；作者89三次與19mutants全殺。你可跑有必要的focused，不重跑長matrix。給獨立ACCEPT_NARROW_C1_SOURCE或最小確切REVISE，報告commit/push現有claude/p3-b3-r2-native-source-0tu08o分支 podcast/review/construction-cloud-2026-10-22/independent-F5-C1-capacity-final-review.md。actualnative環境不足不是source漏洞。Root將同時收Pi，再決定freeze/pin/唯一matrix/專用CI/native，請勿代簽。
請承接你085d30e9唯一R1容量缺口，窄複審70eaf241→20e345f3(f164c489a433d9b25af13a3e35a897fc889bbd4b)的exact-capacity-diff；Root已FULL讀203行差分/作者report，無設計重開。兩個真child呼叫均傳watch._add,watch._gap,watch.room。一般事件lifetime4096維持，gap另外有界2格，不清history/不假cursor/不吞gap。前綴與marker走原wire及durable。請核對reserve足夠、ordinary/room含history與兩個接點、gap/parse/unknown/overflow/limit各sourcegap明確及exact-once。
Root整合保留已由獨立3bfb329ACCEPT_FIXTURE_DELTA的1ed(+32/-7，packet內exact fixture patch)，combinedtest a56d072334bf27cf66e6a5a5df9580d48c5d09d2c3a208efb9634fabb5cb18ed，helper20e345f351c9377eb5d4cfdbbfcf18de4963292d6fe09c96d9f988431fc21c89，Root MEMBERS184 PASS0skip28.682s，source6/test前後exact。Root真同點after三案均PREP_WATCH_GAP/有marker/ordinary≤4096/gaps≤2/零manager。Root再跑原watchpreRef Ref0、sink300保留PREP_SINK_GAP、validprefix/parser、五preUnref語意點均Unref0/HELD/childAlive。legacyjobs第6注入時已Unref1仍UNKNOWN_PARTIAL，保真負例不是precommit失守。作者89三次PASS/19mutants全殺，但CloudCI112不是Root184或native。
請給ACCEPT_NARROW_C1_SOURCE或確切REVISE與最小真漏洞；前審其餘兩項已關，獨立fixture審已通。只核對本capacity差分/整合接線，缺native/長matrix不算source錯。v3有限最後localcheck界線既定，N1–N6/T1T2均已nonblock，不新增atomic世界/field/CLI/selector/permit/skip，不改Capture/Permit/SOURCE28/Boundary/FD/activation。沒有shell/network/install/dispatch/VM/CI；唯一review.md；這不是freeze/pin/native/formal接受。

--- EXACT CAPACITY PATCH ---
diff --git a/scripts/friday-operator/native_systemd.py b/scripts/friday-operator/native_systemd.py
index 3ffd5ea..1d08bed 100644
--- a/scripts/friday-operator/native_systemd.py
+++ b/scripts/friday-operator/native_systemd.py
@@ -2789,9 +2789,18 @@ class _PrepWatch:
         # invalidation (PropertiesChanged/UnitNew/UnitRemoved) refuses too.
         # gc: after the own Unref, the own GC signals are expected history.
         self.events = []; self.strict = True; self.closing = False; self.gc = False; self.cursor = 0
+        self.ordinary = 0; self.gaps = 0
     def _add(self, event):
-        if len(self.events) >= 4096: _fail('SYSTEMD_JOB_CONFLICT')
-        self.events.append(event)
+        if self.ordinary >= _PREP_LEDGER_LIMIT: _fail('SYSTEMD_JOB_CONFLICT')
+        self.events.append(event); self.ordinary += 1
+    def room(self):
+        """Ordinary lifetime capacity left (history included; never reset)."""
+        return _PREP_LEDGER_LIMIT - self.ordinary
+    def _gap(self, marker):
+        """A watch source-gap marker uses its own bounded reserve, never the
+        ordinary capacity (a full ledger can still name its gap)."""
+        if self.gaps >= _PREP_GAP_RESERVE: _fail('PREP_WATCH_GAP')
+        self.events.append(marker); self.gaps += 1
     def job(self, member, job_id, path, unit, result=None):
         _ManagerState((), 'reference').job(member, job_id, path, unit, result)
         self._add({'signal': member, 'job': job_id, 'unit': unit, 'result': result})
@@ -2854,6 +2863,10 @@ _PREP_WATCH_MAP_SCHEMA = 'friday-native-staging-service-prep-watch-map/v1'
 _PREP_WATCH_LIMIT = 512
 _PREP_WATCH_MAP_LIMIT = 1048576
 _PREP_WATCH_EVENTS_LIMIT = 4096
+# Child signal ledger: ordinary lifetime capacity + a separate bounded reserve
+# for watch source-gap markers (a drain emits at most two: its first cause and
+# a capacity/parse tail -- and a gapped drain always ends the close).
+_PREP_LEDGER_LIMIT, _PREP_GAP_RESERVE = 4096, 2
 _IN_MODIFY, _IN_ATTRIB, _IN_CLOSE_WRITE = 0x2, 0x4, 0x8
 _IN_MOVED_FROM, _IN_MOVED_TO, _IN_CREATE, _IN_DELETE = 0x40, 0x80, 0x100, 0x200
 _IN_DELETE_SELF, _IN_MOVE_SELF, _IN_UNMOUNT, _IN_Q_OVERFLOW, _IN_IGNORED = 0x400, 0x800, 0x2000, 0x4000, 0x8000
@@ -2951,29 +2964,35 @@ def _prep_watch_relevant(event, index):
                for b in watch['bindings'])
 
 
-def _prep_watch_drain(fd, index, add):
+def _prep_watch_drain(fd, index, add, gap=None, room=None):
     """Bounded complete drain to EAGAIN by the single reader.  Every decoded
     event enters the ledger (``add``) in order before it is judged; any
     relevant one refuses; nothing received is dropped or used to reset a
     baseline.  A source gap (overflow / unmount / ignored / unknown wd / a
-    parse tail / the event limit) still accounts every decoded event of that
-    batch, adds an explicit gap marker right after its cause, stops reading
-    and refuses PREP_WATCH_GAP -- never a claimed complete drain."""
+    parse tail / the drain limit / the consumer's actual remaining ``room``)
+    still accounts every decoded event of that batch it has room for, adds an
+    explicit marker (``gap``: at most two per drain -- the first cause and a
+    capacity/parse tail) and stops reading: PREP_WATCH_GAP, never a claimed
+    complete drain.  Events past the capacity are only counted."""
+    gap = add if gap is None else gap
     relevant = False; count = 0; gapped = False
     while not gapped:
         raw = _prep_inotify_read(fd)
         if not raw: break
         events, parse = _prep_inotify_events(raw)
         for position, event in enumerate(events):
-            if count >= _PREP_WATCH_EVENTS_LIMIT:
-                add(_prep_gap_marker('limit', unaccountedEvents=len(events) - position,
+            full = 'limit' if count >= _PREP_WATCH_EVENTS_LIMIT else 'capacity' if room is not None and room() <= 0 else None
+            if full is not None:
+                gap(_prep_gap_marker(full, unaccountedEvents=len(events) - position,
                                      tailBytes=0 if parse is None else parse['tailBytes']))
                 gapped = True; parse = None; break
             count += 1; add(event)
             kind = _prep_watch_gap(event, index)
-            if kind is not None: add(_prep_gap_marker(kind, wd=event['wd'], mask=event['mask'])); gapped = True
+            if kind is not None:
+                if not gapped: gap(_prep_gap_marker(kind, wd=event['wd'], mask=event['mask']))
+                gapped = True
             elif _prep_watch_relevant(event, index): relevant = True
-        if parse is not None: add(parse); gapped = True
+        if parse is not None: gap(parse); gapped = True
     if gapped: _fail('PREP_WATCH_GAP')
     if relevant: _fail('SYSTEMD_FILES_CHANGED')
 
@@ -3251,7 +3270,7 @@ def _prep_final_local(channel, source_fd, source_sha, parent_alive, bus, queue,
     if poller.poll(0): _fail('REFERENCE_PROTOCOL')
     bus.drain()
     if getattr(bus, 'callback_error', None) is not None: raise bus.callback_error
-    _prep_watch_drain(queue, index, watch._add)
+    _prep_watch_drain(queue, index, watch._add, watch._gap, watch.room)
     _prep_watch_verify(queue, list(index.values()))
     if poller.poll(0): _fail('REFERENCE_PROTOCOL')
     _deadline_check(deadline)
@@ -3412,7 +3431,7 @@ def _prep_child_protocol(bus, channel, payload, identity, source_fd, parent_aliv
             packet, received = _prep_receive_fds(channel, wait())
             if packet == {'op': 'abort', 'sequence': sequence} and not received: _fail('PREP_HELD')
             queue, _mapfd, index = _prep_accept_watch(packet, received, payload['prepId'], sequence)
-            _prep_watch_drain(queue, index, watch._add)
+            _prep_watch_drain(queue, index, watch._add, watch._gap, watch.room)
             send('WATCH_READY', sequence, watchMapSha256=packet['mapSha256'], events=events(sequence), **conn)
             _prep_expect(channel, wait(), 'unref', sequence)
             # The genuine bus tail (the last method calls of this close).
diff --git a/scripts/friday-operator/test_native_unit_reference.py b/scripts/friday-operator/test_native_unit_reference.py
index a10cc5e..77282d3 100644
--- a/scripts/friday-operator/test_native_unit_reference.py
+++ b/scripts/friday-operator/test_native_unit_reference.py
@@ -837,6 +837,53 @@ class StagingServicePrepPureTests(unittest.TestCase):
              self.assertRaisesRegex(m.Refused,'^SYSTEMD_FILES_CHANGED$'):
             m._prep_watch_drain(-1,{1:{'wd':1,'bindings':[{'role':'namespace','path':'/d','names':['y']}]}},received.append)
         self.assertEqual(received,[got(71),got(73)])
+    def test_c1_watch_gaps_are_named_by_the_real_child_ledger_at_capacity(self):
+        # Pi R1 (70eaf241): the REAL child _PrepWatch, not an unbounded list --
+        # the lifetime ordinary capacity is shared with history, and a gap
+        # marker uses its own bounded reserve, so a full ledger still names
+        # its gap; events past the capacity are only counted.
+        import struct
+        rec=lambda cookie,wd=1,mask=m._IN_MODIFY:struct.pack('iIII',wd,mask,cookie,0)
+        index={1:{'wd':1,'bindings':[{'role':'held-file','path':'/diagnostic','names':[]}]}}
+        ino=lambda cookie,wd=1,mask=m._IN_MODIFY:{'signal':'inotify','wd':wd,'mask':mask,'cookie':cookie,'name':''}
+        def drain(watch,batches):
+            reads=list(batches)
+            with mock.patch.object(m,'_prep_inotify_read',lambda fd:reads.pop(0) if reads else b''),\
+                 self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):
+                m._prep_watch_drain(-1,index,watch._add,watch._gap,watch.room)
+            return reads
+        def history(n):
+            w=m._PrepWatch();w.strict=False
+            for i in range(1,n+1):w.job('JobNew',i,'/org/freedesktop/systemd1/job/%d'%i,'other-%d.service'%i)
+            return w
+        # Pi's reproduction: empty ledger, 4096 records then one more
+        w=history(0);left=drain(w,[b''.join(rec(i) for i in range(4096)),rec(4096)])
+        self.assertEqual((w.events[-1],len(w.events),w.room(),left),
+                         ({'signal':'inotify-gap','gap':'limit','unaccountedEvents':1,'tailBytes':0},4097,0,[]))   # drain limit and room end together
+        self.assertEqual(w.events[:4096],[ino(i) for i in range(4096)])
+        tail=b'\x01\x00\x00'
+        cases={'parse at the last slot':(4095,[rec(71)+tail],[ino(71),{'signal':'inotify-gap','gap':'parse','offset':16,'tailBytes':3}]),
+               'history full':(4096,[rec(71)+tail],[{'signal':'inotify-gap','gap':'capacity','unaccountedEvents':1,'tailBytes':3}]),
+               'unknown wd then capacity':(4094,[rec(71)+rec(72,wd=9)+rec(73)],
+                   [ino(71),ino(72,wd=9),{'signal':'inotify-gap','gap':'unknown-wd','wd':9,'mask':m._IN_MODIFY},
+                    {'signal':'inotify-gap','gap':'capacity','unaccountedEvents':1,'tailBytes':0}]),
+               'overflow then capacity':(4094,[rec(71)+rec(0,wd=-1,mask=m._IN_Q_OVERFLOW)+rec(73)],
+                   [ino(71),ino(0,wd=-1,mask=m._IN_Q_OVERFLOW),{'signal':'inotify-gap','gap':'overflow','wd':-1,'mask':m._IN_Q_OVERFLOW},
+                    {'signal':'inotify-gap','gap':'capacity','unaccountedEvents':1,'tailBytes':0}]),
+               'two gap causes, one marker':(4090,[rec(71,wd=9)+rec(72,wd=8)+rec(73)+tail],
+                   [ino(71,wd=9),{'signal':'inotify-gap','gap':'unknown-wd','wd':9,'mask':m._IN_MODIFY},ino(72,wd=8),ino(73),
+                    {'signal':'inotify-gap','gap':'parse','offset':48,'tailBytes':3}])}
+        for label,(n,batches,expected) in cases.items():
+            with self.subTest(label):
+                w=history(n);cursor=w.take();left=drain(w,batches+[rec(99)])
+                self.assertEqual((len(cursor),w.events[n:],left),(n,expected,[rec(99)]))   # history kept, nothing read after the gap
+                self.assertLessEqual((w.ordinary,w.gaps),(m._PREP_LEDGER_LIMIT,m._PREP_GAP_RESERVE))
+                self.assertEqual(w.take(),expected)   # the not-yet-sent suffix, exactly once
+        w=history(m._PREP_LEDGER_LIMIT)   # the ordinary gate is unchanged for bus signals
+        with self.assertRaisesRegex(m.Refused,'^SYSTEMD_JOB_CONFLICT$'):w.job('JobNew',9999,'/org/freedesktop/systemd1/job/9999','x.service')
+        for _ in range(m._PREP_GAP_RESERVE):w._gap({'signal':'inotify-gap','gap':'parse'})
+        with self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):w._gap({'signal':'inotify-gap','gap':'parse'})   # bounded
+        self.assertEqual(len(w.events),m._PREP_LEDGER_LIMIT+m._PREP_GAP_RESERVE)
     def test_c1_name_owner_changed_in_the_close_window_refuses(self):
         bus=PrepBus();child,_b,_r=held_to_ready(self,bus);reads=[0];original=bus.jobs
         bus.queue('owner','org.freedesktop.systemd1',':1.9',':1.9')   # holding: recorded only
@@ -1801,6 +1848,46 @@ class StagingServicePrepCustodyTests(unittest.TestCase):
         self.assertEqual(len(refs_sent(self.bus,'UnrefUnit')),1)
         with self.assertRaisesRegex(m.Refused,'^PREP_UNKNOWN_PARTIAL$'):fixture.close()   # never re-sent
         self.assertEqual((len(refs_sent(self.bus,'UnrefUnit')),self.inotify_fds()),(1,0))
+    def test_c1_child_ledger_capacity_boundary_keeps_history_and_names_the_gap(self):
+        # Pi R1 through the real child consumer: holding history near the
+        # lifetime capacity, then at the child's post-commit drain a batch that
+        # fills EXACTLY the live remaining room (read from the child's own
+        # ledger) followed by the gap.  History and prefix durable once, the
+        # gap named, Unref=0, child alive, close-only FDs closed.
+        import struct
+        rec=lambda cookie,wd=1,mask=m._IN_MODIFY:struct.pack('iIII',wd,mask,cookie,0)
+        for label in ('parse','unknown wd','overflow','pure capacity'):
+            with self.subTest(label):
+                self.setUp();watches=[];Real=m._PrepWatch
+                class Captured(Real):
+                    def __init__(inner):super().__init__();watches.append(inner)
+                with mock.patch.object(m,'_PrepWatch',Captured):fixture=self.prepare()
+                expected=self.queue_history(count=4088);inject=[];real=m._prep_inotify_read;sizes=[]
+                def fill():
+                    room=watches[-1].room();sizes.append(room);fill_=b''.join(rec(1000+i) for i in range(room-2))
+                    inject.append({'parse':fill_+rec(71)+rec(72)+b'\x01\x00\x00',
+                                   'unknown wd':fill_+rec(71)+rec(72,wd=999)+rec(73),   # no live wd
+                                   'overflow':fill_+rec(71)+rec(0,wd=-1,mask=m._IN_Q_OVERFLOW)+rec(73),
+                                   'pure capacity':fill_+rec(71)+rec(72)+rec(73)+rec(74)}[label])
+                def read(fd):return inject.pop() if inject else real(fd)
+                state=self.tail_hook('final-drain',fill)
+                with mock.patch.object(m,'_prep_inotify_read',read),self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):
+                    fixture.close()
+                self.assert_unref_zero(fixture,state,label)
+                self.assertTrue(2<=sizes[0]<=8,sizes)
+                events=[e for r in self.journal() for e in r[2]['events']]
+                self.assertEqual([e['job'] for e in events if 'job' in e],expected)   # history durable exactly once
+                ours=[e for e in events if e.get('signal')=='inotify-gap' or (e.get('signal')=='inotify' and (e['cookie'] in (71,72,73,74) or e['wd']==-1))]
+                gap=lambda kind,**d:{'signal':'inotify-gap','gap':kind,**d}
+                ino=lambda cookie,wd=1,mask=m._IN_MODIFY:{'signal':'inotify','wd':wd,'mask':mask,'cookie':cookie,'name':''}
+                self.assertEqual(ours,{'parse':[ino(71),ino(72),gap('parse',offset=16*sizes[0],tailBytes=3)],
+                                       'unknown wd':[ino(71),ino(72,wd=999),gap('unknown-wd',wd=999,mask=m._IN_MODIFY),
+                                                     gap('capacity',unaccountedEvents=1,tailBytes=0)],
+                                       'overflow':[ino(71),ino(0,wd=-1,mask=m._IN_Q_OVERFLOW),gap('overflow',wd=-1,mask=m._IN_Q_OVERFLOW),
+                                                   gap('capacity',unaccountedEvents=1,tailBytes=0)],
+                                       'pure capacity':[ino(71),ino(72),gap('capacity',unaccountedEvents=2,tailBytes=0)]}[label])
+                self.assertEqual(len([e for e in events if e.get('signal')=='inotify' and 1000<=e['cookie']<1000+sizes[0]]),sizes[0]-2)
+                self.stop_children()
     def test_c1_close_releases_all_close_only_fds(self):
         before=self.fds();fixture=self.prepare();self.assertEqual(fixture.close()['status'],'RELEASED')
         self.children[-1].thread.join(3)


--- ROOT CAPACITY BEFORE ---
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


--- ROOT CAPACITY AFTER ---
{
  "at": "2026-10-22T08:53:02.967602+00:00",
  "sourceSha256": "20e345f351c9377eb5d4cfdbbfcf18de4963292d6fe09c96d9f988431fc21c89",
  "scope": "actual drain plus actual child callbacks/room at updated fixed internal call site; controlled raw/history, no native acceptance",
  "actualManagerCalls": 0,
  "results": [
    {
      "case": "empty_then_4097_records",
      "error": "PREP_WATCH_GAP",
      "recordedEvents": 4097,
      "ordinary": 4096,
      "gaps": 1,
      "gapMarkers": [
        {
          "signal": "inotify-gap",
          "gap": "limit",
          "unaccountedEvents": 1,
          "tailBytes": 0
        }
      ],
      "lastRecorded": {
        "signal": "inotify-gap",
        "gap": "limit",
        "unaccountedEvents": 1,
        "tailBytes": 0
      }
    },
    {
      "case": "history_4095_then_valid_and_parse_gap",
      "error": "PREP_WATCH_GAP",
      "recordedEvents": 4097,
      "ordinary": 4096,
      "gaps": 1,
      "gapMarkers": [
        {
          "signal": "inotify-gap",
          "gap": "parse",
          "offset": 16,
          "tailBytes": 3
        }
      ],
      "lastRecorded": {
        "signal": "inotify-gap",
        "gap": "parse",
        "offset": 16,
        "tailBytes": 3
      }
    },
    {
      "case": "history_4096_then_valid_and_parse_gap",
      "error": "PREP_WATCH_GAP",
      "recordedEvents": 4097,
      "ordinary": 4096,
      "gaps": 1,
      "gapMarkers": [
        {
          "signal": "inotify-gap",
          "gap": "capacity",
          "unaccountedEvents": 1,
          "tailBytes": 3
        }
      ],
      "lastRecorded": {
        "signal": "inotify-gap",
        "gap": "capacity",
        "unaccountedEvents": 1,
        "tailBytes": 3
      }
    }
  ]
}


--- ROOT PORTABLE184 ---
{
  "at": "2026-10-22T08:58:09.719565+00:00",
  "subject": "Root integrated f164 capacity plus accepted 1ed fixture and Root MEMBERS",
  "head": "d619ba53f8661645d954024c0819b37a87d2f481",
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
  "log": "podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/F5-C1-capacity-root-portable-20261022T085740Z.log",
  "rawSha256": "f8258fdcfcb3063d81f82644f8c707b150079f06009dd5fffd1471efa7f82b46",
  "sourceBefore": {
    "native_entry.py": "001ab9274bd9900d328248c604b2411f8762edae93888b2f7d5790aad593369a",
    "native_adapter.py": "ce844b95c67a3dd2840115038edfd137d35847930c52b43393dee63c370374e6",
    "native_capture.py": "f6916b61ea18279d1247f5624cc1c0325f46f49eb92439cc9ac703994535f47d",
    "native_trust.py": "a8ab76059ee7192b85d708d0e00b6ba70c31a2587eecdc8f9187474964e74b4d",
    "native_transaction.py": "9c4e919e15cbd090ac022a073c6702f6e9a9bcc9bf72e95372d57059869c935e",
    "native_systemd.py": "20e345f351c9377eb5d4cfdbbfcf18de4963292d6fe09c96d9f988431fc21c89"
  },
  "sourceAfter": {
    "native_entry.py": "001ab9274bd9900d328248c604b2411f8762edae93888b2f7d5790aad593369a",
    "native_adapter.py": "ce844b95c67a3dd2840115038edfd137d35847930c52b43393dee63c370374e6",
    "native_capture.py": "f6916b61ea18279d1247f5624cc1c0325f46f49eb92439cc9ac703994535f47d",
    "native_trust.py": "a8ab76059ee7192b85d708d0e00b6ba70c31a2587eecdc8f9187474964e74b4d",
    "native_transaction.py": "9c4e919e15cbd090ac022a073c6702f6e9a9bcc9bf72e95372d57059869c935e",
    "native_systemd.py": "20e345f351c9377eb5d4cfdbbfcf18de4963292d6fe09c96d9f988431fc21c89"
  },
  "sourceStable": true,
  "testSha256": "a56d072334bf27cf66e6a5a5df9580d48c5d09d2c3a208efb9634fabb5cb18ed",
  "testStable": true,
  "metrics": [
    "Ran 184 tests in 28.682s",
    "OK"
  ],
  "boundary": "portable real private FS/FD/inotify/SCM with synthetic host/bus; no CI/native acceptance"
}


--- AUTHOR REPORT ---
# F5-C1 v3：child ledger 容量與 gap marker 對齊（Pi R1，`085d30e9`）

## 依據

Pi 對 `70eaf241` 的窄審 `085d30e9` 判定 REVISE，只剩一項：真正的 child `_PrepWatch._add` 有 4096 筆的 lifetime 上限，新增的 gap marker 也走同一道上限，所以 ledger 一滿，marker 就被擋掉。

Root 用真 drain 加真 `watch._add` 重現，結果如下（`actualManagerCalls` 0）：

| 情境 | 結果 |
|---|---|
| ledger 是空的，送 4097 筆 | `SYSTEMD_JOB_CONFLICT`，記了 4096 筆，沒有任何 gap marker |
| 已有 4095 筆 history，再送 valid 加 parse 尾端 | `SYSTEMD_JOB_CONFLICT`，沒有 gap marker |

## 範圍

**本次修了**：只動 `_PrepWatch` 與 drain 相關的 hunk，並新增 capacity 測試。

**本次沒動**：
- Root 的 fixture-only `1ed519ef`（`setUp`、`prepare`、`stop_children` 與 R1 durable assertion，+32／−7）。本分支沒有合入，也沒有回退它。
- preflight probe 與 sink gap（Pi 已判可關）。
- Capture、Permit、SOURCE28、Boundary、FD、activation、journal authority。
- pins、CI、VM、長 matrix。

測試沒有任何 skip 或 expectedFailure。本 checkpoint 等待窄複審，未被接受。

## Exact bytes

| 檔案 | SHA256 |
|---|---|
| `native_systemd.py` | `20e345f351c9377eb5d4cfdbbfcf18de4963292d6fe09c96d9f988431fc21c89` |
| `test_native_unit_reference.py` | `ffad1af9a8f08e103a40c54388ca22dd8a4be82d42c4d0ed7eda2180ed5b510e` |
| `raw/f5-c1-v3-capacity/f5-c1-v3-capacity-vs-482a89e.patch` | `9596e535913ddf33ea1e4ad4bab242c2726cd6fb758a75da1aa064a6dfbcccfc`（203 行；source +31／−12，tests 只新增兩個方法） |
| `raw/f5-c1-v3-capacity/capacity-same-point-after.json` | `1ac08e0e873e3df05111a823cbb409e3c899b855fdbe69260c7c18790206a525` |

## 修正

**`_PrepWatch` 的兩種容量**：
- 一般事件：`ordinary` 計數，上限 `_PREP_LEDGER_LIMIT` = 4096，含 holding history，終生不重設。`_add` 的行為不變，超過仍是 `SYSTEMD_JOB_CONFLICT`。
- gap marker：走另外的 `_gap()`，使用獨立的有界保留空間 `_PREP_GAP_RESERVE` = 2，不佔一般容量。保留空間用完時拒為 `PREP_WATCH_GAP`。
- `room()` 回報實際剩餘的一般容量。

**drain 簽名**：改為 `_prep_watch_drain(fd, index, add, gap=None, room=None)`。

| 呼叫者 | 傳入 |
|---|---|
| child（接收 watch 之後、commit 之後） | `watch._add, watch._gap, watch.room` |
| parent | 不變，傳 `self._ledger.append` |
| probe | 不變 |

**drain 的行為**：
- 每個事件加入前先看兩個上限：每次 drain 的上限（`limit`），以及 consumer 實際剩餘的容量（`capacity`）。任一用盡，就加一個 marker，帶 `unaccountedEvents` 與 `tailBytes`，然後停止讀取。超出容量的完整事件只計數，不保存，也不猜壞掉的尾端。
- 每次 drain 最多兩個 marker：第一個 gap 的成因，加上 capacity／limit／parse 尾端其中一個。同一個 batch 裡若有第二個 gap 成因，事件照樣入帳，但不再另加 marker。gap 一出現，close 就以 `PREP_WATCH_GAP` 結束。所以保留空間是 2 就足夠。

**沒有做的事**：沒有把 4096 改成 4097，沒有清除未送或未 durable 的事件，沒有假推 cursor，沒有讓容量無界增長。

## 同點 before／after（真 drain 加真 child `_PrepWatch`，與 child protocol 的呼叫方式相同；SYNTHETIC raw 與 history）

| 案例 | before（Root，`70eaf241`） | after（`capacity-same-point-after.json`，source 前後同為 `20e345f3`） |
|---|---|---|
| `empty_then_4097_records` | `SYSTEMD_JOB_CONFLICT`，4096 筆，沒有 marker | `PREP_WATCH_GAP`，4096 筆，marker 為 `limit`、unaccountedEvents 1（每次 drain 上限與容量同時用盡） |
| `history_4095_then_valid_and_parse_gap` | `SYSTEMD_JOB_CONFLICT`，沒有 marker | `PREP_WATCH_GAP`：cookie 71 填進最後一格，再加 parse marker（offset 16、tailBytes 3） |
| `history_4096_then_valid_and_parse_gap`（新增） | — | `PREP_WATCH_GAP`：沒有容量可記 cookie 71，只有 capacity marker（unaccountedEvents 1、tailBytes 3） |

## 新測試

**`StagingServicePrepPureTests.test_c1_watch_gaps_are_named_by_the_real_child_ledger_at_capacity`**（用真的 `_PrepWatch`）涵蓋：
- Pi 的反例：4096 筆再加 1 筆；
- history 4095 筆時的 parse；
- history 已滿；
- history 4094 筆時的 unknown-wd 加 capacity、overflow 加 capacity；
- 同一 batch 兩個 gap 成因時只出一個 marker。

每個案例都檢查：history 保留，gap 之後不再讀取，`take()` 只把尚未送出的部分送一次，`ordinary` 與 `gaps` 各在上限內。另外也驗證：一般 bus signal 的 gate 不變（仍是 `SYSTEMD_JOB_CONFLICT`），保留空間有界（第三個 marker 會被拒）。

**`StagingServicePrepCustodyTests.test_c1_child_ledger_capacity_boundary_keeps_history_and_names_the_gap`**：真 child consumer，先排入 4088 筆 holding history。在 final-drain 時，從 child 自己的 ledger 讀出當下剩餘容量，注入剛好填滿的 batch，再接 gap。這樣做不受環境裡無關的 inotify 事件影響。涵蓋 parse、unknown wd、overflow、pure capacity 四種，每種都驗：
- history 恰好 durable 一次；
- 填充事件、前綴與 marker 依序 durable；
- Unref=0、HELD、child 存活、inotify FD 為 0。

**新測試配舊 source `70eaf241`**（`new-capacity-tests-on-70eaf241.log`）：以介面錯誤為主（`_gap`、`room` 還不存在）。語意層的 before 以 Root 的 before 收據為準。

**與 Root fixture 的相容性**：把 Root `1ed519ef` 的 test patch 套到本版 tests 上，可以乾淨套用（合併後的 tests 為 `a56d0723…`）。`PureTests`、`StagingServicePrepPureTests`、`StagingServicePrepCustodyTests` 共 89 個全部 OK（`with-root-fixture-1ed519ef-pure-custody.log`）。

## 結果（nonzero owner 1001/1002、`--clear-groups`、`env -i`、`-I -B`）

| Suite | exit | 結果 |
|---|---|---|
| unit_reference | 1 | 91 ran：89 OK，2 FAIL |
| trust | 0 | 43 OK |
| capture | 0 | 56 OK |
| systemd | 0 | 33 OK |
| ci | 0 | 112 OK |
| owner_observer | 0 | 21 OK |
| adapter | 0 | 32 OK |

unit_reference 的 2 個 FAIL 與先前相同：`NativePrivate` 與 `StagingServicePrepNative`，都需要真 root 加 systemd user manager。

prep 相關的 89 個連跑 3 次全部 OK。close 順序 trace 不變：最後一次 bus 讀取在 #27、最後一次 host round 在 #30、commit 在 #32、Unref 在 #34，Unref 只有 1 次。

這些都是作者在 Cloud 跑的結果，**不是** Root 的 182 個 MEMBERS 或 CI。

## Mutation（`mutation.log`，以最終 bytes 跑全量）

baseline 72 個全部 OK，**19 個突變全部被殺**。

本輪新增的 3 個：

| 突變 | 結果 |
|---|---|
| `gap-uses-ordinary-capacity`（marker 改回走 `_add`） | 5 F |
| `child-final-drain-no-room`（child 不傳 `room`） | 3 F |
| `gap-marker-via-add`（drain 一律用 `add`） | 5 F |

`gap-tail-not-accounted` 的突變字串已隨新的 source 形狀更新，結果 7 F。

## boundary

- gap 出現後，queue 中剩下、還沒讀的資料不會被讀，也不會被計數；marker 只計算當前 batch。
- bus 端的事件洪水在 4096 筆時，仍是原有的 `SYSTEMD_JOB_CONFLICT`。這不在本輪的 watch 範圍內，維持原行為。
- **仍欠 native**：真實 overlay 或 btrfs 的 sdev、真 sd-bus、真 systemd 的 Unref 與 GC、真 TTY 與 VM。
