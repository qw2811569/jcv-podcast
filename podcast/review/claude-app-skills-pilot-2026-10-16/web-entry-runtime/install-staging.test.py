#!/usr/bin/env python3
"""只用暫存檔與 stub 驗證失敗回退；不連線、不改系統或執行安裝。"""

import base64
import pathlib
import tempfile
import unittest
from unittest.mock import Mock, patch


SOURCE = pathlib.Path(__file__).with_name("install-staging.py")


class RollbackSnippetSafetyTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="podcast-installer-test-")
        self.addCleanup(self.temp.cleanup)
        root = pathlib.Path(self.temp.name)
        self.namespace = {"__name__": "installer_rollback_test_target"}
        exec(compile(SOURCE.read_text(), str(SOURCE), "exec"), self.namespace)
        self.paths = {name: root / name.lower() for name in ("SITE", "SNIPPET", "AUTH", "UNIT")}
        self.commands = Mock(return_value=b"")
        self.link_check = Mock()
        include = b"\n    include " + str(self.paths["SNIPPET"]).encode() + b";\n"
        replacement = {**self.paths, "INCLUDE": include, "command": self.commands, "assert_site_link": self.link_check}
        self.patcher = patch.dict(self.namespace, replacement)
        self.patcher.start()
        self.addCleanup(self.patcher.stop)
        self.original = b"server { location / { return 404; } }\n"
        self.installed = b"server {\n" + self.namespace["INCLUDE"] + b"}\n"
        self.paths["SITE"].write_bytes(self.installed)
        managed = {}
        for name in ("SNIPPET", "AUTH", "UNIT"):
            data = ("sandbox " + name).encode()
            self.paths[name].write_bytes(data)
            managed[str(self.paths[name])] = self.namespace["digest"](data)
        self.receipt = {
            "managed": managed,
            "started": True,
            "siteBeforeBase64": base64.b64encode(self.original).decode(),
            "siteBeforeSha256": self.namespace["digest"](self.original),
            "siteAfterSha256": self.namespace["digest"](self.installed),
        }

    def rollback(self):
        return self.namespace["rollback_changes"](self.receipt)

    def assert_kept(self, errors, conflict):
        self.assertTrue(self.paths["SNIPPET"].exists(), "site still includes snippet: its file must survive")
        self.assertIn("SNIPPET_KEPT_SITE_STILL_INCLUDES", errors)
        self.assertIn(conflict, errors)
        # AUTH 和 UNIT 應繼續各自按 CAS 撤除；不擴大保留範圍。
        self.assertFalse(self.paths["AUTH"].exists())
        self.assertFalse(self.paths["UNIT"].exists())

    def test_site_cas_conflict_keeps_included_snippet(self):
        self.paths["SITE"].write_bytes(self.installed + b"# competing edit\n")
        self.assert_kept(self.rollback(), "SITE_CAS_CONFLICT")

    def test_first_link_failure_keeps_included_snippet(self):
        self.link_check.side_effect = RuntimeError("test: initial link changed")
        self.assert_kept(self.rollback(), "SITE_LINK_CAS_CONFLICT")

    def test_second_link_failure_is_recorded_and_keeps_snippet(self):
        self.link_check.side_effect = [None, RuntimeError("test: second link changed")]
        self.assert_kept(self.rollback(), "SITE_LINK_CAS_CONFLICT")

    def test_unreadable_site_conservatively_keeps_snippet(self):
        self.paths["SITE"].unlink()
        self.link_check.side_effect = RuntimeError("test: site disappeared")
        self.assert_kept(self.rollback(), "SITE_LINK_CAS_CONFLICT")

    def test_restored_site_allows_snippet_removal(self):
        errors = self.rollback()
        self.assertEqual(errors, [])
        self.assertEqual(self.paths["SITE"].read_bytes(), self.original)
        self.assertFalse(any(path.exists() for name, path in self.paths.items() if name != "SITE"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
