Root已在獨立Dev私有copy完成精確兩檔候選，並用真uid1001/gid1002/groups[]/5caps0/NNP1/outer77、Node24.13.1驗guard9/trust51 PASS、實際FF block22原3案PASS。Root為了節省等待，現已送Pi＋獨立014審這組exact bytes；目前仍無WTsource變更。
候選WF SHA311807dcbbf0ad55daa74a284cea81da1d6ce466ca105f501177057706098c94，testNativeTrust SHA2acf7986e87103acc6c9b2432ea9cb4adf1182a940c3ca6e43c6a00777b58339。Root修改僅以下patch；你不需另發一組不同格式的候選，若你已做不同版本先回報差異，不覆蓋其他worker。請繼續原typed72 PID、不重跑/不kill，原typed執行tree保持immutable；Root新candidate在另一private tree中，typed body仍與你原6block中的typed兩行完全相同，19份其他test/source6不變。交付重點是完整typed終局raw與before/after實際SHA，清楚區分typed原tree和新two-file candidate，不能說全部20byteexact。RootNativeSource6/19tests invariants已核。
你可直接核Rootpatch、如實列本source是Root整合並在raw交付符合此hash的after（不必再跑已跑的完整六套），sourceRoot当前6db不動。以下exact patch（路徑為DEV transport，請依相對repo path對齊）：
```diff
diff --git a/home/chenkuichen/app/jcv-podcast/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-ff-umask-root-candidate/before/.github/workflows/friday-operator-ci.yml b/home/chenkuichen/app/jcv-podcast/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-ff-umask-root-candidate/after/.github/workflows/friday-operator-ci.yml
index 35bd7db..22e1444 100644
--- a/home/chenkuichen/app/jcv-podcast/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-ff-umask-root-candidate/before/.github/workflows/friday-operator-ci.yml
+++ b/home/chenkuichen/app/jcv-podcast/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-ff-umask-root-candidate/after/.github/workflows/friday-operator-ci.yml
@@ -201,17 +201,27 @@ jobs:
       - name: Native bounded backup streaming contracts
         run: python3 -I -B scripts/friday-operator/test_native_backup_streaming.py
       - name: Native canonical fast-forward contracts
-        run: python3 -I -B scripts/friday-operator/test_native_ff_canonical.py
+        run: |
+          umask 0022
+          python3 -I -B scripts/friday-operator/test_native_ff_canonical.py
       - name: Native Git metadata fast-forward contracts
-        run: python3 -I -B scripts/friday-operator/test_native_git_ff.py
+        run: |
+          umask 0022
+          python3 -I -B scripts/friday-operator/test_native_git_ff.py
       - name: Native owned Git metadata undo contracts
-        run: python3 -I -B scripts/friday-operator/test_native_git_undo.py
+        run: |
+          umask 0022
+          python3 -I -B scripts/friday-operator/test_native_git_undo.py
       - name: Native marker and Git race contracts
         run: python3 -I -B scripts/friday-operator/test_native_marker_git.py
       - name: Native canonical restore contracts
-        run: python3 -I -B scripts/friday-operator/test_native_restore_canonical.py
+        run: |
+          umask 0022
+          python3 -I -B scripts/friday-operator/test_native_restore_canonical.py
       - name: Native full typed restore and primitive boundary contracts
-        run: python3 -I -B scripts/friday-operator/test_native_typed_restore_canonical.py
+        run: |
+          umask 0022
+          python3 -I -B scripts/friday-operator/test_native_typed_restore_canonical.py
       - name: Actual checkout and complete source tree
         env:
           P3_CHECK_RUN_ID: ${{ job.check_run_id }}
diff --git a/home/chenkuichen/app/jcv-podcast/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-ff-umask-root-candidate/before/scripts/friday-operator/test_native_trust.py b/home/chenkuichen/app/jcv-podcast/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-ff-umask-root-candidate/after/scripts/friday-operator/test_native_trust.py
index 9ac9637..4e141fd 100644
--- a/home/chenkuichen/app/jcv-podcast/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-ff-umask-root-candidate/before/scripts/friday-operator/test_native_trust.py
+++ b/home/chenkuichen/app/jcv-podcast/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-ff-umask-root-candidate/after/scripts/friday-operator/test_native_trust.py
@@ -716,7 +716,11 @@ class CompleteValidatorTests(unittest.TestCase):
         raw = self.workflows[1]
         self.assertIn(b"timeout-minutes: 45", raw)          # five minutes remain in the 50-minute runner
         for name in NATIVE_CI_SUITES[6:]:
-            self.assertIn(("run: python3 -I -B scripts/friday-operator/test_native_%s.py" % name).encode(), raw)
+            command = "python3 -I -B scripts/friday-operator/test_native_%s.py" % name
+            declaration = ("run: |\n          umask 0022\n          " + command
+                           if name in ("ff_canonical", "git_ff", "git_undo", "restore_canonical",
+                                       "typed_restore_canonical") else "run: " + command)
+            self.assertIn(declaration.encode(), raw)
         self.verify_ci(self.ci_fixture())
 
     def test_f4_missing_new_suite_in_log_required_list_or_workflow_refuses(self):
@@ -743,7 +747,9 @@ class CompleteValidatorTests(unittest.TestCase):
                     self.verify_ci(ci)
         original = self.workflows[1]
         step = (b"      - name: Native full typed restore and primitive boundary contracts\n"
-                b"        run: python3 -I -B scripts/friday-operator/test_native_typed_restore_canonical.py\n")
+                b"        run: |\n"
+                b"          umask 0022\n"
+                b"          python3 -I -B scripts/friday-operator/test_native_typed_restore_canonical.py\n")
         self.assertIn(step, original)
         try:
             self.use_operator_workflow(original.replace(step, b""))

```
