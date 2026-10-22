只審 Root c685c1a876fd7ee4a7ff3c9445d440a21384dee4 的以下4檔小差分，給 CI_CLEANUP_RESERVE_ACCEPT/REVISE，新報告 podcast/review/construction-cloud-2026-10-22/independent-CI-cleanup-reserve-review.md，commit/push現有branch。不要改source/pins/CI/VM，也不另派工。
Root發現原runner固定50min、operator workflow也50，原5min清場buffer被吃掉，而老admission只檢podcast第一job。現只operator50→45，trust同固定45，測試負例operator50/49/20與other50仍拒，admission guard查兩workflow所有job最大值。19commands/全部suite/M1fastbody/G1raw witness/loaded50斷言/runnerunit與VM/controller全保持。Root actual51trust+9admission PASS0skip，raw/sourceBeforeAfter在same commit r2-b1b2-20261022/CI-cleanup-reserve-root-after.json、CI-cleanup-reserve-before.json。此為一般來源一致性修正，不開新設計gate或新VM操作，不重開G1/F6/C1設計；F5-C1 source仍由作者實作。
Pi正做同範圍複審。請核實原件、source穩定，允許縮短jobdeadline保留cleanup，所有原測試仍保留。只簽此source差分，不native/同版CI。

diff --git a/.github/workflows/friday-operator-ci.yml b/.github/workflows/friday-operator-ci.yml
index aadc20e..783d611 100644
--- a/.github/workflows/friday-operator-ci.yml
+++ b/.github/workflows/friday-operator-ci.yml
@@ -32,7 +32,7 @@ permissions:
 jobs:
   friday-operator:
     runs-on: [self-hosted, jcv-ci-1, jcv-podcast]
-    timeout-minutes: 50
+    timeout-minutes: 45
     steps:
       - uses: actions/checkout@v4
         with:
diff --git a/scripts/ci/test_p3_ci.py b/scripts/ci/test_p3_ci.py
index db67863..26012e1 100644
--- a/scripts/ci/test_p3_ci.py
+++ b/scripts/ci/test_p3_ci.py
@@ -44,8 +44,10 @@ class Admission(unittest.TestCase):
    self.assertFalse((pathlib.Path(root)/'wake-stop.json').exists())
  def test_runner_hard_deadline_covers_workflow_and_cleanup(self):
   import re
-  workflow=(BASE.parent.parent/'.github/workflows/podcast-ci.yml').read_text()
-  workflow_minutes=int(re.search(r'^    timeout-minutes: (\d+)$',workflow,re.M).group(1))
+  workflows=[(BASE.parent.parent/'.github/workflows'/name).read_text()
+             for name in ('podcast-ci.yml','friday-operator-ci.yml')]
+  workflow_minutes=max(int(minutes) for workflow in workflows
+                       for minutes in re.findall(r'^    timeout-minutes: (\d+)$',workflow,re.M))
   unit=(BASE/'jcv-p3-ci-runner.service').read_text()
   runtime_minutes=int(re.search(r'^RuntimeMaxSec=(\d+)min$',unit,re.M).group(1))
   self.assertGreaterEqual(runtime_minutes,workflow_minutes+5,'runner must allow the full GitHub deadline and cleanup')
diff --git a/scripts/friday-operator/native_trust.py b/scripts/friday-operator/native_trust.py
index c7bbe94..58681b5 100644
--- a/scripts/friday-operator/native_trust.py
+++ b/scripts/friday-operator/native_trust.py
@@ -758,7 +758,7 @@ def _workflow_jobs(raw, contracts):
         body = text[start:end]
         _need(not re.search(r"(?m)^\s{4}(?:if|continue-on-error):", body), contracts,
               "CI_WORKFLOW_BYPASS")
-        timeout = "50" if name == "friday-operator" else "45"
+        timeout = "45"  # The loaded 50-minute runner retains five minutes for cleanup.
         _need(name not in REQUIRED_JOBS or
               re.search(r"(?m)^    timeout-minutes:\s*" + timeout + r"\s*$", body) is not None,
               contracts, "CI_WORKFLOW_TIMEOUT")
diff --git a/scripts/friday-operator/test_native_trust.py b/scripts/friday-operator/test_native_trust.py
index 7f6834c..9ac9637 100644
--- a/scripts/friday-operator/test_native_trust.py
+++ b/scripts/friday-operator/test_native_trust.py
@@ -710,11 +710,11 @@ class CompleteValidatorTests(unittest.TestCase):
         self.rows[1] = self.row(".github/workflows/friday-operator-ci.yml", raw)
         self.source["rows"] = self.rows
 
-    def test_f4_policy_requires_all_fifteen_native_commands_and_operator_timeout_50(self):
+    def test_f4_policy_requires_all_fifteen_native_commands_and_operator_timeout_45(self):
         self.assertEqual({c for c in trust.REQUIRED_COMMANDS if "/test_native_" in c},
                          {"python3 -I -B scripts/friday-operator/test_native_%s.py" % n for n in NATIVE_CI_SUITES})
         raw = self.workflows[1]
-        self.assertIn(b"timeout-minutes: 50", raw)          # the cherry-picked root workflow itself
+        self.assertIn(b"timeout-minutes: 45", raw)          # five minutes remain in the 50-minute runner
         for name in NATIVE_CI_SUITES[6:]:
             self.assertIn(("run: python3 -I -B scripts/friday-operator/test_native_%s.py" % name).encode(), raw)
         self.verify_ci(self.ci_fixture())
@@ -757,9 +757,9 @@ class CompleteValidatorTests(unittest.TestCase):
         original = self.workflows[1]
         podcast = self.workflows[0]
         variants = {
-            "operator 20 (pre-A4 workflow)": (1, original.replace(b"timeout-minutes: 50", b"timeout-minutes: 20")),
-            "operator 49": (1, original.replace(b"timeout-minutes: 50", b"timeout-minutes: 49")),
-            "operator 45": (1, original.replace(b"timeout-minutes: 50", b"timeout-minutes: 45")),
+            "operator 20 (pre-A4 workflow)": (1, original.replace(b"timeout-minutes: 45", b"timeout-minutes: 20")),
+            "operator 49": (1, original.replace(b"timeout-minutes: 45", b"timeout-minutes: 49")),
+            "operator 50 (no cleanup reserve)": (1, original.replace(b"timeout-minutes: 45", b"timeout-minutes: 50")),
             "other job 50": (0, podcast.replace(b"timeout-minutes: 45", b"timeout-minutes: 50", 1)),
         }
         for label, (index, raw) in variants.items():
