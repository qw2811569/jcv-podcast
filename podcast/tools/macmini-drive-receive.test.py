"""JP-109: macOS Drive receive from a sealed, materialized runtime.

Real tick -> real read-only adapter/AppServer (stdio) -> loopback app-server stand-in serving the
tracked EP67 originals -> real discovery -> real Node 07 CLI -> local receipts. Only the external
Codex/Drive endpoint is a fixture. No network, credentials, Drive, Notion or notifications. On a
non-macOS host the offline host identity (hostname/darwin/arm64) is the single injected seam.
"""
import sys
sys.dont_write_bytecode = True
import hashlib, importlib.util, json, os, platform, shutil, socket, subprocess, tempfile, unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
FIXTURE = REPO/'podcast/tests/fixtures/codex55-lane1'
FAKE = REPO/'podcast/tests/fixtures/macmini-loopback/fake-codex-app-server.py'
NODE = shutil.which('node')
NATIVE_MAC = sys.platform == 'darwin' and platform.machine() == 'arm64'


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file)
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value


packager = load('jp109_packager', REPO/'deploy/build-macmini-runtime.py')


def git_objects_available():
    return all(subprocess.run(['git', 'cat-file', '-e', c + '^{commit}'], cwd=REPO, capture_output=True).returncode == 0
               for c in (packager.BASE, packager.TARGET))


@unittest.skipUnless(git_objects_available(), 'sealing needs the release base and v9 Git objects (full clone)')
class MacDriveReceive(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='jp109-drive-'); self.addCleanup(self.temp.cleanup)
        base = Path(os.path.realpath(self.temp.name))
        self.top = base/'Application Support'/'jcv-podcast'; self.top.mkdir(parents=True)
        result = packager.materialize(self.top, True, str(FAKE), NODE)
        self.assertEqual(result['status'], 'MATERIALIZED')
        self.rt = self.top/'runtime'
        self.host = socket.gethostname().split('.')[0]
        contract_path = self.rt/packager.MAC_CONTRACT
        contract = json.loads(contract_path.read_bytes())
        if self.host != contract['host']:
            # Synthetic host name for CI; re-seal the acceptance copy consistently.
            contract.update(host=self.host, identity={**contract['identity'], 'host': self.host})
            contract_path.write_bytes((json.dumps(contract, indent=2) + '\n').encode())
            manifest = json.loads((self.rt/packager.MAC_MANIFEST).read_bytes())
            for row in manifest['files']:
                if row['path'] == packager.MAC_CONTRACT: row['sha256'] = hashlib.sha256(contract_path.read_bytes()).hexdigest()
            (self.rt/packager.MAC_MANIFEST).write_bytes((json.dumps(manifest, indent=2) + '\n').encode())
        config = {'mode': 'production-macmini', 'writerHost': self.host, 'recordingNotionWriter': 'claude-app', 'enabledLanes': []}
        (self.rt/'.podcast-local.json').write_text(json.dumps(config) + '\n')
        (self.rt/'podcast/episode-registry.json').write_text(json.dumps({'active_episode': 'ep67', 'episodes': {
            'ep67': {'status': 'in_production', 'air_date': '2026-10-28'}}}))
        self.log = self.top/'fake-codex.jsonl'
        self.env = {'PODCAST_VM_CONFIG_SHA256': hashlib.sha256((self.rt/'.podcast-local.json').read_bytes()).hexdigest(),
                    'PODCAST_VM_MANIFEST_SHA256': hashlib.sha256((self.rt/packager.MAC_MANIFEST).read_bytes()).hexdigest()}
        os.environ['JP109_FAKE_CODEX_LOG'] = str(self.log)
        self.addCleanup(os.environ.pop, 'JP109_FAKE_CODEX_LOG', None)
        self.addCleanup(os.environ.pop, 'PODCAST_DRIVE_CODEX_BIN', None)
        self.tick = load('jp109_tick_' + str(id(self)), self.rt/'podcast/tools/run-drive-receive-tick.py')
        self.identity = lambda: {'host': self.host, 'platform': 'darwin', 'machine': 'arm64'}

    def deliver(self, argv):
        # Real 07 CLI from the materialized runtime; on non-mac CI only the offline identity is injected.
        if NATIVE_MAC: return self.tick.deliver_cli(argv)
        source = (self.rt/'podcast/tools/run-drive-candidate-delivery.mjs').as_uri()
        script = ('const argv=process.argv.slice(1);process.argv=[process.execPath];const {runDriveCandidateCli}=await import(' + json.dumps(source) + ');'
                  'const r=await runDriveCandidateCli({argv,readMacIdentity:async()=>(' + json.dumps(self.identity()) + ')});console.log(JSON.stringify(r))')
        child = subprocess.run([NODE, '--input-type=module', '-e', script, '--', *argv[2:]], capture_output=True, text=True, timeout=120)
        self.assertEqual(child.returncode, 0, child.stderr)
        value = json.loads(child.stdout); return {'status': value['status'], 'signature': value.get('signature')}

    def test_discovery_07_local_receipts_and_dedupe_from_sealed_runtime(self):
        contract_path = self.rt/packager.MAC_CONTRACT
        contract = self.tick.verify_release(contract_path, self.env, mac_host_identity=self.identity)
        self.assertEqual(contract['platform'], 'darwin-arm64')
        first = self.tick.run_tick(contract, contract_path, deliver=self.deliver)
        self.assertEqual(first['status'], 'DELIVERED', first)
        self.assertEqual(first['selected_revision'], 2)
        receipt = json.loads((self.rt/'podcast/data/drive-received/ep67/r2/receipt.json').read_bytes())
        self.assertTrue(receipt['complete'])
        candidate = self.rt/'podcast/data/drive-candidates/ep67/r2'
        for name in ('broadcast-script.md', 'title-and-description.md', 'candidate-review.md'):
            self.assertEqual((candidate/name).read_bytes(), (FIXTURE/name).read_bytes())
        calls = [json.loads(line) for line in self.log.read_text().splitlines()]
        self.assertTrue(calls)
        self.assertTrue({c['tool'] for c in calls} <= {'google_drive.list_folder', 'google_drive.get_file_metadata', 'google_drive.fetch'})
        before = {p: p.read_bytes() for p in sorted((self.rt/'podcast/data').rglob('*')) if p.is_file() and 'drive-' in str(p) and not p.name.endswith('.lock')}
        second = self.tick.run_tick(contract, contract_path, deliver=self.deliver)
        self.assertEqual(second['status'], 'DELIVERED')
        for p, raw in before.items():
            if 'drive-candidates' in str(p) or p.name in ('broadcast-script.md', 'title-and-description.md', 'candidate-review.md', 'delivery.json'):
                self.assertEqual(p.read_bytes(), raw, p)
        self.assertEqual(sorted(x.name for x in (self.rt/'podcast/data/drive-candidates/ep67').iterdir()), ['r2'])

    def test_sleep_guard_and_identity_and_formal_contract_rules(self):
        contract_path = self.rt/packager.MAC_CONTRACT
        contract = self.tick.verify_release(contract_path, self.env, mac_host_identity=self.identity)
        calls = []
        slept = self.tick.run_tick(contract, contract_path, deliver=lambda argv: calls.append(argv), awake=lambda: False)
        self.assertEqual(slept['status'], 'HOST_SLEPT'); self.assertEqual(calls, [])
        with self.assertRaisesRegex(ValueError, 'RUNTIME_FORMAL_HOST_REQUIRED'):
            self.tick.verify_release(contract_path, self.env, mac_host_identity=lambda: {**self.identity(), 'machine': 'x86_64'})
        with self.assertRaisesRegex(ValueError, 'RUNTIME_CONFIG_PIN_MISMATCH'):
            self.tick.verify_release(contract_path, {**self.env, 'PODCAST_VM_CONFIG_SHA256': '0' * 64}, mac_host_identity=self.identity)
        with self.assertRaisesRegex(ValueError, 'RUNTIME_MANIFEST_PIN_MISMATCH'):
            self.tick.verify_release(contract_path, {**self.env, 'PODCAST_VM_MANIFEST_SHA256': '0' * 64}, mac_host_identity=self.identity)
        formal = json.loads((REPO/packager.MAC_CONTRACT).read_bytes())
        self.assertEqual(formal['profile'], 'production'); self.assertEqual(formal['window'], self.tick.MAC_WINDOW)
        self.assertTrue(formal['podcast_dir'].startswith(packager.FORMAL_ROOT + '/runtime/'))

    def test_packager_seal_is_current_and_refuses_unsafe_roots(self):
        manifest, _ = packager.compose()
        self.assertEqual(packager.dump(manifest), (REPO/packager.MAC_MANIFEST).read_bytes())
        self.assertEqual(manifest['v9_pinned_sources'], {'podcast/tools/episode-types.json': 'v9', 'podcast/cowork-workflow.md': 'v9'})
        self.assertFalse(any(r['path'].startswith('node_modules/') or '/.venv/' in r['path'] for r in manifest['files']))
        with self.assertRaisesRegex(ValueError, 'FORMAL_ROOT_ONLY'): packager.materialize(self.top.parent/'other', False)
        with self.assertRaisesRegex(ValueError, 'ACCEPTANCE_NOT_ON_FORMAL_ROOT'): packager.materialize(Path(packager.FORMAL_ROOT), True)
        with self.assertRaisesRegex(ValueError, 'DESTINATION_EXISTS'): packager.materialize(self.top, True)


if __name__ == '__main__':
    unittest.main()
