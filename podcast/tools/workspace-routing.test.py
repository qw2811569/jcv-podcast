#!/usr/bin/env python3
"""External paths use disposable workspaces; never invoke a host launcher."""
import importlib.util
import json
import os
import re
import shlex
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('mirror', ROOT/'podcast/tools/blocked-data-mirror.py')
mirror = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mirror)


class WorkspaceRoutingTest(unittest.TestCase):
    def test_clean_service_environment_preserves_explicit_paths(self):
        with tempfile.TemporaryDirectory() as temp:
            workspace=Path(temp)/'external workspace'
            env_file=Path(temp)/'fixture.env'
            values={'PODCAST_WORKSPACE_ROOT':str(workspace),'PODCAST_ENV_FILE':str(env_file)}
            for name in ('drive-feed','blocked-data-mirror'):
                with self.subTest(service=name):
                    source=(ROOT/f'deploy/systemd-user/jcv-podcast-{name}.service').read_text()
                    start=next(line.split('=',1)[1] for line in source.splitlines() if line.startswith('ExecStart='))
                    command=[re.sub(r'\$\{([A-Z_]+)\}',lambda m:values.get(m[1],''),arg)
                             for arg in shlex.split(start.replace('@SOURCE_ROOT@',str(ROOT)).replace('%h',temp))]
                    python=command.index('/usr/bin/python3')
                    code="""import importlib.util,json,os,sys
from pathlib import Path
spec=importlib.util.spec_from_file_location('roots',Path(sys.argv[1])/'tools/lib/workspace_roots.py')
roots=importlib.util.module_from_spec(spec);spec.loader.exec_module(roots)
print(json.dumps({'workspace':str(roots.resolve_workspace_root(Path(sys.argv[1]))),'envFile':os.environ.get('PODCAST_ENV_FILE')}))
"""
                    result=subprocess.run(command[:python+1]+['-B','-c',code,str(ROOT/'podcast')],env={**os.environ,**values},capture_output=True,text=True)
                    self.assertEqual(result.returncode,0,result.stderr)
                    self.assertEqual(json.loads(result.stdout),{'workspace':str(workspace),'envFile':str(env_file)})

    def test_python_matches_existing_node_workspace_configuration(self):
        helper = ROOT/'podcast/tools/lib/workspace_roots.py'
        spec = importlib.util.spec_from_file_location('workspace_roots', helper)
        roots = importlib.util.module_from_spec(spec);spec.loader.exec_module(roots)
        with tempfile.TemporaryDirectory() as temp:
            project = Path(temp)/'project'
            project.mkdir()
            podcast = project/'podcast'
            config_file = project/'.podcast-local.json'
            javascript = """import {resolveWorkspaceRoot} from './podcast/tools/lib/workspace-roots.mjs';
try { console.log(resolveWorkspaceRoot(process.argv[1], {env:JSON.parse(process.argv[2])})) }
catch (e) { console.log(e instanceof SyntaxError ? 'INVALID_JSON' : e.message) }
"""
            cases = [({}, {}), ({'workspaceRoot':str(project/'missing')}, {}),
                     ({'workspaceRoot':str(project/'missing')}, {'PODCAST_WORKSPACE_ROOT':str(project/'override')}),
                     ({'workspaceRoot':'relative'}, {}), ({'workspaceRoot':17}, {}), ({'workspaceRoot':[]}, {}), ({'workspaceRoot':{}}, {}),
                     ([], {}), (None, {}), ({'workspaceRoot':str(project)}, {'PODCAST_WORKSPACE_ROOT':'relative'})]
            for config, env in cases:
                config_file.write_text(json.dumps(config))
                node = subprocess.run(['node','--input-type=module','-e',javascript,str(podcast),json.dumps(env)],
                                      cwd=ROOT,capture_output=True,text=True,check=True).stdout.strip()
                try: python = str(roots.resolve_workspace_root(podcast,env=env))
                except ValueError as error: python = str(error)
                self.assertEqual(python,node)
            config_file.write_text('{invalid')
            with self.assertRaises(json.JSONDecodeError):roots.resolve_workspace_root(podcast,env={})
            config_file.unlink()
            with self.assertRaisesRegex(ValueError,'WORKSPACE_ROOT_UNSET'):roots.resolve_workspace_root(podcast,env={})

    def test_collect_reads_tracking_from_configured_workspace(self):
        with tempfile.TemporaryDirectory() as temp:
            workspace = Path(temp)/'workspace'
            tracking = workspace/'docs/podcast/tracking-universe.md'
            tracking.parent.mkdir(parents=True)
            tracking.write_text('fixture tracking')
            reads = []
            def companies(topic_stocks, actual_tracking, content_root, gaps=None, expect_episode=None):
                reads.append(actual_tracking)
                self.assertEqual(actual_tracking.read_text(), 'fixture tracking')
                return {'2330'}, [str(actual_tracking)]
            class Transport:
                def fetch(self, url, form=None):
                    return b'[]', {}
            with patch.dict(os.environ, {'PODCAST_WORKSPACE_ROOT':str(workspace)}), \
                 patch.object(mirror,'helper',side_effect=lambda mode,*args: {'is_trading_day':False} if mode=='calendar' else []), \
                 patch.object(mirror,'company_ids',side_effect=companies):
                mirror.collect(Path(temp)/'mirror',mirror.dt.datetime(2026,10,30,8,10,tzinfo=mirror.TAIPEI),Transport())
            self.assertEqual(reads,[tracking])

    def fake_uploader(self, calls):
        """JP-22: stands in for the Drive API uploader process; the real one must never run in tests."""
        run = subprocess.run
        def guarded_run(command, **kwargs):
            if command[0] == 'node':
                self.assertEqual(command[:3], ['node','--input-type=module','-e'])
                self.assertIn('workspace-roots.mjs', command[3])
                return run(command, **kwargs)
            self.assertEqual(command[1:4], ['-I', str(mirror.UPLOADER), 'upload'], 'never a model launcher')
            calls.append(command)
            batch = Path(command[5]).parent
            manifest = json.loads((batch/'manifest.json').read_text())
            rows = [{**r, 'mime_type':r['mime'], 'readback_sha256':r['sha256'],
                     'file_id':'fixture', 'parent_id':'fixture'} for r in manifest['files']]
            (batch/'upload-receipt.json').write_text(json.dumps({'status':'DONE','files':rows}))
            return subprocess.CompletedProcess(command, 0)
        return guarded_run

    def test_missing_launcher_no_longer_blocks_upload(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            batch = root/'batches/new';batch.mkdir(parents=True)
            cache = root/'data-cache';cache.mkdir()
            (cache/'new.json').write_text('{}')
            calls = []
            # HOME points at an empty folder: even a leaked real uploader would find no credentials.
            with patch.dict(os.environ, {'HOME':str(root/'home')}, clear=True), \
                 patch('subprocess.run', side_effect=self.fake_uploader(calls)):
                self.assertEqual(mirror.upload(root,batch)['status'], 'DONE')
            self.assertEqual(len(calls), 1)
            self.assertFalse((root/'coordination.md').exists())

    def test_upload_never_writes_session_coordination_wake_app(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            workspace = root/'workspace'
            coordination = workspace/'.tmp/session-coordination.md'
            coordination.parent.mkdir(parents=True)
            coordination.write_text('existing fixture\n')
            batch = root/'mirror/batches/new'
            batch.mkdir(parents=True)
            cache = root/'mirror/data-cache'
            cache.mkdir()
            (cache/'new.json').write_text('{}')
            mirror.save(batch/'collection.json', {'new_files':['new.json'], 'valid_originals':['new.json']})
            calls = []
            with patch.dict(os.environ, {'PODCAST_WORKSPACE_ROOT':str(workspace), 'HOME':str(root/'home')}), \
                 patch.object(mirror.platform, 'system', return_value='Linux'), \
                 patch('subprocess.run', side_effect=self.fake_uploader(calls)):
                result = mirror.upload(root/'mirror', batch)
                self.assertEqual(mirror.upload(root/'mirror', batch), result)
            self.assertEqual(result['status'], 'DONE')
            self.assertEqual(len(calls), 1)
            self.assertEqual(coordination.read_text(), 'existing fixture\n')

    def test_tracking_file_env_precedence_and_relative_rejection(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            explicit = root/'explicit.md'
            env_tracking = root/'formal/tracking-universe.md'
            self.assertEqual(mirror.resolve_tracking_file(explicit, env={'PODCAST_TRACKING_FILE': str(env_tracking)}), explicit)
            with patch.object(mirror, 'workspace_paths', side_effect=AssertionError('NO_WORKSPACE_ROOT_NEEDED')):
                self.assertEqual(mirror.resolve_tracking_file(None, env={'PODCAST_TRACKING_FILE': str(env_tracking)}), env_tracking)
            with self.assertRaisesRegex(ValueError, 'PODCAST_INVALID_TRACKING_FILE'):
                mirror.resolve_tracking_file(None, env={'PODCAST_TRACKING_FILE': 'relative/tracking.md'})

if __name__ == '__main__':
    unittest.main()
