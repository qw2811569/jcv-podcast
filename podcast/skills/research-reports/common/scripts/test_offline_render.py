"""Offline diagnostics and PDF fallback contracts; no network or installation."""
import contextlib
import io
import json
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch, MagicMock

import env_check
import render


class OfflineCheck(unittest.TestCase):
    def check(self, weasy=True, engine=False):
        def module(name):
            if name == 'weasyprint' and not weasy:
                raise ImportError(name)
            return types.SimpleNamespace()
        output = io.StringIO()
        with patch.object(env_check.importlib, 'import_module', side_effect=module), \
             patch.object(render, 'import_playwright', return_value=engine) as pw, \
             patch.object(env_check, 'probe', side_effect=AssertionError('network forbidden')) as net, \
             patch.object(env_check.shutil, 'which', return_value=None), \
             patch.object(render.subprocess, 'run', side_effect=AssertionError('install forbidden')), \
             contextlib.redirect_stdout(output):
            code = env_check.main(['--offline'])
        net.assert_not_called()
        pw.assert_called_once_with(allow_install=False)
        return code, output.getvalue()

    def test_offline_fallback_ready_with_gaps_not_network_ready(self):
        code, out = self.check()
        self.assertEqual(code, 0)
        self.assertIn('SKIPPED', out)
        self.assertEqual(out.splitlines()[-1], 'READY-WITH-GAPS')

    def test_no_pdf_engine_is_fatal(self):
        code, out = self.check(weasy=False)
        self.assertEqual(code, 1)
        self.assertEqual(out.splitlines()[-1], 'NOT-READY')

    def test_missing_font_is_fatal(self):
        with tempfile.TemporaryDirectory() as td, patch.object(env_check, 'ROOT', Path(td)):
            code, out = self.check()
        self.assertEqual(code, 1)
        self.assertIn('請重新上傳', out)

    def test_missing_playwright_never_installs(self):
        with patch.dict(sys.modules, {'playwright': None, 'playwright.sync_api': None}), \
             patch.object(render.subprocess, 'run', side_effect=AssertionError('install forbidden')):
            self.assertFalse(render.import_playwright(allow_install=False))

    def test_missing_chromium_never_installs(self):
        p = MagicMock()
        p.chromium.launch.side_effect = RuntimeError('browser missing')
        with patch.object(render, 'chromium_candidates', return_value=[]), \
             patch.object(render.subprocess, 'run', side_effect=AssertionError('install forbidden')):
            with self.assertRaisesRegex(RuntimeError, 'Chromium'):
                render.launch(p, allow_install=False)

    def test_existing_browser_works_without_install(self):
        p = MagicMock()
        browser, engine = render.launch(p, allow_install=False)
        self.assertIs(browser, p.chromium.launch.return_value)
        self.assertEqual(engine, 'playwright-bundled')


class Fallback(unittest.TestCase):
    def run_render(self, args=(), texts=('研究測試',), failed_browser=False, fail_weasy=False):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            html = root / 'report.html'
            html.write_text('<html><body>研究測試</body></html>')
            def write_pdf(_html, dest, **kwargs):
                if fail_weasy:
                    raise RuntimeError('WeasyPrint unavailable')
                dest.write_bytes(b'%PDF-fixture')
            fake = types.ModuleType('playwright.sync_api')
            fake.sync_playwright = MagicMock()
            with patch.object(sys, 'argv', ['render.py', str(html), '--no-install', *args]), \
                 patch.object(render, 'sync_assets'), patch.object(render.qa_report, 'lint_html', return_value=([], [])), \
                 patch.object(render, 'import_playwright', return_value=failed_browser), \
                 patch.dict(sys.modules, {'playwright.sync_api': fake}), \
                 patch.object(render, 'launch', side_effect=RuntimeError('browser missing')), \
                 patch.object(render, 'render_weasy', side_effect=write_pdf) as weasy, \
                 patch.object(render, 'pdf_text', return_value=list(texts)), \
                 contextlib.redirect_stdout(io.StringIO()):
                code = render.main()
            qa = json.loads((root / 'exports/render-qa.json').read_text())
            return code, qa, weasy.call_count

    def test_missing_playwright_routes_to_fallback(self):
        code, qa, calls = self.run_render()
        self.assertEqual((code, calls), (0, 1))
        self.assertIn('weasyprint', qa['engine'])

    def test_browser_launch_failure_routes_to_fallback(self):
        code, qa, calls = self.run_render(failed_browser=True)
        self.assertEqual((code, calls), (0, 1))
        self.assertTrue(any('Chromium 啟動失敗' in x for x in qa['warnings']))

    def test_explicit_chromium_does_not_silently_fallback(self):
        code, qa, calls = self.run_render(['--engine', 'chromium'])
        self.assertEqual((code, calls), (1, 0))

    def test_weasy_failure_has_receipt_and_nonzero(self):
        code, qa, _ = self.run_render(fail_weasy=True)
        self.assertEqual(code, 1)
        self.assertTrue(any('輸出失敗' in x for x in qa['errors']))

    def test_requested_images_are_not_claimed_delivered(self):
        for flag in ['--png', '--contact', '--raster-pdf']:
            with self.subTest(flag=flag):
                code, qa, _ = self.run_render([flag])
                self.assertEqual(code, 1)
                self.assertTrue(any('圖片成品' in x for x in qa['errors']))

    def test_fallback_page_mismatch_fails(self):
        code, qa, _ = self.run_render(['--expect-pages', '2'])
        self.assertEqual(code, 1)
        self.assertTrue(any('PDF 頁數' in x for x in qa['errors']))

    def test_empty_pdf_text_fails(self):
        self.assertEqual(self.run_render(texts=('',))[0], 1)

    def test_pdf_model_residue_fails(self):
        self.assertEqual(self.run_render(texts=('Claude',))[0], 1)


if __name__ == '__main__':
    unittest.main(verbosity=2)
