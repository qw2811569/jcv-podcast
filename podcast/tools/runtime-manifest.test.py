#!/usr/bin/env python3
import importlib.util, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('closure', ROOT/'deploy/check-runtime-closure.py')
closure = importlib.util.module_from_spec(spec)
spec.loader.exec_module(closure)

class RuntimeClosureTest(unittest.TestCase):
    def test_legacy_workspace_paths_are_not_blanket_external_exceptions(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            caller=root/'podcast/tools/caller.py';caller.parent.mkdir(parents=True)
            legacy=str(Path('/legacy/app')/'test/foreign.py')
            caller.write_text('legacy = '+repr(legacy))
            result=closure.dependency_closure(root,['podcast/tools/caller.py'])
            self.assertEqual(result['unresolved_code'], ['podcast/tools/caller.py -> '+legacy])

    def test_card_blob_addresses_are_data_while_live_imports_still_require_closure(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            planner='podcast/tools/lib/drive-session/card-materials.mjs'
            sources={planner: "import '../previous-friday.mjs'\nconst REPO_TEMPLATE_ENTRIES = {\n role: 'tools/renderer.mjs',\n}\nconst catalog='vendor/fonts/SOURCE.json'",
                     'podcast/tools/lib/previous-friday.mjs': '',
                     'podcast/tools/renderer.mjs': "import './not-runtime.mjs'",
                     'podcast/vendor/fonts/SOURCE.json': '{}'}
            for rel,source in sources.items():
                p=root/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(source)
            result=closure.dependency_closure(root,[planner])
            self.assertEqual(set(result['files']),{planner,'podcast/tools/lib/previous-friday.mjs'})
            self.assertFalse(result['missing'])
            (root/'podcast/tools/lib/previous-friday.mjs').unlink()
            self.assertIn('podcast/tools/lib/previous-friday.mjs',closure.dependency_closure(root,[planner])['missing'])

    def test_transitive_imports_python_and_shell_calls_must_be_shipped(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            for rel, source in {
                'podcast/tools/start.sh': 'node "$PODCAST_DIR/tools/main.mjs"',
                'podcast/tools/main.mjs': "import './lib/voice.mjs'\nspawnSync('python3', [path.join(podcastDir, 'tools', 'reader.py')])",
                'podcast/tools/lib/voice.mjs': "export * from './leaf.mjs'\nnew URL('../rules.json', import.meta.url)",
                'podcast/tools/lib/leaf.mjs': '',
                'podcast/tools/reader.py': 'import helper',
                'podcast/tools/helper.py': '',
                'podcast/tools/rules.json': '{}',
            }.items():
                p=root/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(source)
            result=closure.dependency_closure(root, ['podcast/tools/start.sh'])
            self.assertEqual(set(result['files']), {
                'podcast/tools/start.sh','podcast/tools/main.mjs','podcast/tools/lib/voice.mjs',
                'podcast/tools/lib/leaf.mjs','podcast/tools/reader.py','podcast/tools/helper.py','podcast/tools/rules.json'})
            self.assertFalse(result['missing'])
            (root/'podcast/tools/lib/leaf.mjs').unlink()
            self.assertIn('podcast/tools/lib/leaf.mjs', closure.dependency_closure(root, ['podcast/tools/start.sh'])['missing'])
            (root/'podcast/tools/helper.py').unlink()
            (root/'podcast/tools/rules.json').unlink()
            missing=closure.dependency_closure(root, ['podcast/tools/start.sh'])['missing']
            self.assertIn('podcast/tools/helper.py', missing)
            self.assertIn('podcast/tools/rules.json', missing)

    def test_manifest_only_install_runs_every_lane_verify_only_and_writer_checks(self):
        result=closure.verify_manifest_install(ROOT)
        self.assertEqual(result['status'], 'PASS', result)
        self.assertEqual(set(result['lanes']), {'postclose','release','mainline-weekly','mainline-deadline','biaotai-preview','recording-preflight'})
        self.assertEqual(result['author'], 'SKIPPED')
        self.assertEqual(result['delivery'], 'SKIPPED')
        self.assertEqual(result['feed'], 'PASS')

if __name__=='__main__':unittest.main()
