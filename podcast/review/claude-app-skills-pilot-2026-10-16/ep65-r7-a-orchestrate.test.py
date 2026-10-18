"""Real existing EP65 helpers over SYNTHETIC receipts; no native calls."""
import sys
sys.dont_write_bytecode = True
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

P = Path(__file__).resolve().parent
ENGINE = Path(os.environ.get('EP65_R7_A_ENGINE', '/home/chenkuichen/app/jcv-podcast.worktrees/ep65-flow-r6'))
PILOT = Path('podcast/review/claude-app-skills-pilot-2026-10-16')
CLI = P/'ep65-r7-a-orchestrate.py'

def module(name, path):
    s = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m

def sha(b): return hashlib.sha256(b).hexdigest()
def raw(v): return (json.dumps(v, ensure_ascii=False, sort_keys=True)+'\n').encode()

class OrchestrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name); self.run = self.base/'run'; self.out = self.base/'out'
        self.assertTrue(CLI.is_file(), 'missing controlled export/proof/reading orchestration CLI')
        self.m = module('orchestrate', CLI)
        self.f = module('fixture', ENGINE/'podcast/tools/ep65-package-proof.test.py')
        self.pins = self.base/'pins.json'
        self.pins.write_bytes(raw(self.m.source_pins(ENGINE)))
        self.frozen()
    def frozen(self, extra=None):
        seed = self.base/'seed'; self.f.build_run(seed, extra=extra or {'ep65/large.txt':b'x'*(800*1024)})
        doc = json.loads((seed/'native.json').read_bytes())
        doc['exported_at'] = '2026-10-21(Wed) 18:00:00 +0800'
        self.f.seal_run(seed, doc)
        op = module('operator', ENGINE/PILOT/'ep65-data-operator.py')
        self.run.mkdir()
        self.calls = []
        def invoke(source, label):
            self.calls.append(label)
            for suffix in ['.json','-transport.json']:
                target = self.run/(label+suffix); target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes((seed/(label+suffix)).read_bytes())
        op.collect_run(self.run, (seed/'export-source.py').read_bytes(), invoke)
        (self.run/'local-check.json').write_bytes(raw(doc['shared']))
        (self.run/'local-context.md').write_text('revision 68；state SHA256：'+'a'*64+'。\n')
        self.pin = sha((self.run/'manifest.json').read_bytes())
    def call(self, pin=None, run=None, output=None):
        return subprocess.run([sys.executable, str(CLI), '--source-root', str(ENGINE),
            '--source-pins', str(self.pins), '--output-root', str(output or self.out),
            '--run', str(run or self.run), '--expected-sha', pin or self.pin],
            capture_output=True, text=True, env={**os.environ, 'PYTHONDONTWRITEBYTECODE':'1'})
    def assert_blocked(self, c):
        self.assertEqual(c.returncode, 2, c.stdout+c.stderr)
        self.assertFalse((self.out/'ready.json').exists())
    def test_complete_actual_helpers_and_collect_all_chunks(self):
        before = {str(p.relative_to(self.run)):(sha(p.read_bytes()),p.stat().st_mtime_ns) for p in self.run.rglob('*') if p.is_file()}
        c = self.call(); self.assertEqual(c.returncode, 0, c.stdout+c.stderr)
        receipt = json.loads((self.out/'ready.json').read_bytes())
        self.assertEqual(receipt['status'], 'LOCAL_PACKAGE_READING_READY')
        self.assertFalse(receipt['recording_ready']); self.assertFalse(receipt['app_read_verified'])
        self.assertFalse(receipt['uploaded']); self.assertEqual(receipt['evidence_mode'], 'OFFLINE_RECEIPT_REPLAY')
        self.assertEqual(receipt['manifest_sha256'], self.pin)
        self.assertGreaterEqual(receipt['chunk_count'], 3)
        self.assertEqual(self.calls, ['native','chunks/0000','chunks/0001','chunks/0002','final'])
        self.assertTrue((self.out/'reading/reading-manifest.json').is_file())
        for row in receipt['evidence']:
            self.assertEqual(sha(Path(row['path']).read_bytes()), row['sha256'])
        after = {str(p.relative_to(self.run)):(sha(p.read_bytes()),p.stat().st_mtime_ns) for p in self.run.rglob('*') if p.is_file()}
        self.assertEqual(before, after)
    def test_five_mib_pdf_is_pinned_after_all_reading_checks(self):
        self.base = self.base/'pdf-case'; self.base.mkdir()
        self.run = self.base/'run'; self.out = self.base/'out'
        self.frozen({'ep65/evidence.pdf':b'%PDF-1.7\n'+b'x'*(5*1024*1024)})
        c = self.call(); self.assertEqual(c.returncode, 0, c.stdout+c.stderr)
        receipt = json.loads((self.out/'ready.json').read_bytes())
        attachments = list((self.out/'reading').glob('*.pdf'))
        self.assertEqual(len(attachments), 1)
        attachment = attachments[0]
        self.assertEqual(receipt['status'], 'LOCAL_PACKAGE_READING_READY')
        self.assertEqual(attachment.stat().st_size, 5*1024*1024+9)
        row = next(row for row in receipt['evidence'] if row['path'] == str(attachment))
        self.assertEqual(row['bytes'], attachment.stat().st_size)
        self.assertEqual(row['sha256'], sha(attachment.read_bytes()))
    def test_waiting_exit_zero_never_ready(self):
        waiting = P/'ep65-r5-a-evidence/run'
        c = self.call(run=waiting, pin=sha((waiting/'manifest.json').read_bytes()))
        self.assert_blocked(c)
        result = json.loads((self.out/'a3.json').read_bytes())
        self.assertTrue(result['native_read_verified']); self.assertFalse(result['frozen_package_verified'])
        self.assertEqual(result['exit_code'], 0)
        self.assertFalse((self.out/'reading').exists())
    def test_wrong_manifest_sha_no_projection(self):
        self.assert_blocked(self.call(pin='0'*64)); self.assertFalse((self.out/'reading').exists())
    def test_missing_final_chunk_and_core_fail_closed(self):
        for name in ['final.json','chunks/0000.json','sources/ep65/cowork/brief.writing.json']:
            p = self.run/name; saved = p.read_bytes(); p.unlink()
            output = self.base/('bad-'+str(len(list(self.base.iterdir()))))
            c = self.call(output=output)
            self.assertEqual(c.returncode,2,c.stdout+c.stderr); self.assertFalse((output/'ready.json').exists())
            p.write_bytes(saved)
    def test_tampered_payload_fail_closed(self):
        p = self.run/'sources/ep65/cowork/staged/research-pack.md'; p.write_bytes(b'drift')
        self.assert_blocked(self.call())
    def test_source_pin_mismatch_before_steps(self):
        pins=json.loads(self.pins.read_bytes()); key=next(iter(pins['files'])); pins['files'][key]='0'*64
        self.pins.write_bytes(raw(pins)); self.assert_blocked(self.call())
        self.assertFalse(self.out.exists())
    def test_missing_pins_cannot_admit_partial_toolset(self):
        pins=json.loads(self.pins.read_bytes()); pins['files'].pop(next(iter(pins['files'])))
        self.pins.write_bytes(raw(pins)); self.assert_blocked(self.call()); self.assertFalse(self.out.exists())
    def test_rerun_preserves_receipts_and_unknown_file(self):
        self.out.mkdir(); unknown=self.out/'owner.txt'; unknown.write_bytes(b'owner')
        self.assert_blocked(self.call()); self.assertEqual(unknown.read_bytes(),b'owner')
    def test_symlink_and_overlap_rejected(self):
        alias=self.base/'alias'; alias.symlink_to(self.base,target_is_directory=True)
        c=self.call(output=alias/'out'); self.assertEqual(c.returncode,2,c.stdout+c.stderr)
        c=self.call(output=self.run/'nested'); self.assertEqual(c.returncode,2,c.stdout+c.stderr)
    def test_collect_before_air_date_no_operator_or_output(self):
        from datetime import date
        with self.assertRaisesRegex(ValueError,'AIR_DATE_NOT_REACHED'):
            self.m.collect_native(ENGINE,self.base/'not-created',date(2026,10,18))
        self.assertFalse((self.base/'not-created').exists())
    def test_reading_drift_after_first_verify_before_final_proof_never_ready(self):
        from unittest.mock import patch
        original = subprocess.run
        mutated = []
        def during(*args, **kwargs):
            result = original(*args, **kwargs)
            command = list(map(str, args[0]))
            if not mutated and 'verify' in command and command[1].endswith('ep65-app-reading.py'):
                mutated.append(True)
                doc = next((self.out/'reading').glob('reading-*.txt'))
                doc.write_bytes(doc.read_bytes()+b'concurrent drift')
            return result
        with patch.object(self.m.subprocess, 'run', side_effect=during):
            with self.assertRaises(ValueError):
                self.m.execute(ENGINE,self.pins,self.out,self.run,self.pin)
        self.assertFalse((self.out/'ready.json').exists())
    def test_cli_never_exposes_arbitrary_command_or_date_switch(self):
        c=subprocess.run([sys.executable,str(CLI),'--help'],capture_output=True,text=True)
        self.assertEqual(c.returncode,0)
        self.assertNotIn('--command',c.stdout); self.assertNotIn('--today',c.stdout)

if __name__ == '__main__': unittest.main(verbosity=2)
