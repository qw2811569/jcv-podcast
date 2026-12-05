"""Real git-object installation and the actual rendered systemd start gates."""
import sys
sys.dont_write_bytecode = True
import datetime, hashlib, json, os, plistlib, runpy, shlex, shutil, subprocess, tempfile, time, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
FILES = ['podcast/tools/lib/workspace_roots.py', 'podcast/tools/lib/workspace-roots.mjs',
    'podcast/tools/lib/feed-status.py',
    'podcast/tools/lib/codex_refusal.py',
    'podcast/tools/lib/drive-session/bridge-local-config.mjs', 'podcast/tools/episode-types.json', 'podcast/tools/drive-cycle.py', 'podcast/tools/wait-drive-session.py',
    'podcast/tools/read-drive-formal-inputs.mjs', 'podcast/tools/prepare-drive-session.mjs',
    'podcast/tools/lib/drive-session/bridge-exec.mjs', 'podcast/tools/lib/drive-session/formal-reader.py',
    'podcast/tools/lib/drive-session/ig-patrol-reader.py',
    'podcast/tools/lib/card-registry-source.mjs',
    'podcast/tools/send-ops-alert.mjs', 'podcast/tools/lib/telegram-transport.mjs',
    'podcast/tools/lib/telegram-channel-config.mjs',
    'podcast/tools/lib/drive-session/card-materials.mjs',
    'podcast/tools/lib/friday-release-route.mjs', 'podcast/tools/lib/workspace-roots.mjs',
    'podcast/tools/lib/drive-native-adapter.py', 'podcast/tools/lib/drive-session/readonly-apps-client.py',
    'podcast/tools/lib/market-closure.mjs', 'podcast/tools/lib/previous-friday.mjs', 'deploy/briefs/podcast-drive-feed.md',
    'deploy/systemd-user/jcv-podcast-drive-feed.service', 'deploy/systemd-user/jcv-podcast-drive-feed.timer',
    *['podcast/'+n for n in ['editorial-method.md','voice-profile-奎叔.md','voice-lexicon-奎叔.md','audience-and-tone.md','pre-write-transcript-review.md']],
    *['podcast/method/'+n for n in ['app-card-rules.md','app-writing-rules.md','delivery-contract.md']]]

class InstallTest(unittest.TestCase):
    def test_timeout_kills_detached_orphan_after_intermediate_parent_exits(self):
        with tempfile.TemporaryDirectory() as tmp:
            pidfile = Path(tmp)/'orphan.pid'
            unrelated = subprocess.Popen(['/bin/sleep', '15'])
            try:
                code = '''import pathlib, runpy, subprocess, sys, time
m=runpy.run_path(sys.argv[1]); pidfile=sys.argv[2]
grandchild="import os,pathlib,sys,time; pathlib.Path(sys.argv[1]).write_text(str(os.getpid())); time.sleep(30)"
middle="import subprocess,sys; subprocess.Popen([sys.executable,'-c',sys.argv[1],sys.argv[2]], start_new_session=True)"
def work():
    subprocess.run([sys.executable,'-c',middle,grandchild,pidfile], check=True)
    time.sleep(30)
# Force the initial scan to miss the intermediary. Before cleanup, wait for
# the grandchild PID witness and prove its actual parent is init/launchd.
def orphan_only(*args, **kwargs):
    if kwargs.get('marked'):
        return discover(*args, **kwargs)
    file=pathlib.Path(pidfile)
    if file.exists():
        pid=file.read_text()
        parent=subprocess.check_output(['/bin/ps','-o','ppid=','-p',pid],text=True).strip()
        if parent == '1': print('ORPHAN_WITNESSED', flush=True)
    return {}
discover=m['supervise'].__globals__['discover']
m['supervise'].__globals__['discover']=orphan_only
sys.exit(m['supervise'](work,time.monotonic()+1.8))'''
                result = subprocess.run([sys.executable, '-c', code, str(ROOT/'deploy/drive-feed-launchd-wrapper.py'),
                                         str(pidfile)], capture_output=True, text=True, timeout=8)
                self.assertEqual(result.returncode, 124, result.stderr)
                self.assertIn('ORPHAN_WITNESSED', result.stdout)
                pid = pidfile.read_text()
                for _ in range(20):
                    state = subprocess.run(['/bin/ps', '-o', 'state=', '-p', pid], capture_output=True, text=True).stdout.strip()
                    if not state or state.startswith('Z'): break
                    time.sleep(.05)
                else: self.fail('orphan was not terminated')
                self.assertIsNone(unrelated.poll())
            finally:
                unrelated.terminate(); unrelated.wait()

    def test_cutover_allows_first_run_but_rejects_lost_or_lock_only_state(self):
        wrapper = runpy.run_path(str(ROOT/'deploy/drive-feed-launchd-wrapper.py'))
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'cutover.json').write_text('{"schema":"drive-feed-cutover/v1"}')
            (root/'runs').mkdir()
            wrapper['verify_cutover'](root)
            (root/'runs/2026-11-27-fri-1').mkdir()
            with self.assertRaisesRegex(ValueError, 'MAC_FEED_STATE_MISSING_AFTER_RUN'):
                wrapper['verify_cutover'](root)
            (root/'state').mkdir()
            with self.assertRaisesRegex(ValueError, 'MAC_FEED_STATE_MISSING_AFTER_RUN'):
                wrapper['verify_cutover'](root)
            (root/'state/drive-writer.lock').touch()
            with self.assertRaisesRegex(ValueError, 'MAC_FEED_STATE_MISSING_AFTER_RUN'):
                wrapper['verify_cutover'](root)
            (root/'state/2026-11-27-fri-1.json').write_text('{"status":"DONE"}')
            wrapper['verify_cutover'](root)

    def test_channel_target_uses_only_explicit_file_and_never_replaces_existing(self):
        installer = runpy.run_path(str(ROOT/'deploy/install-drive-feed.py'))
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            source = home/'opaque-channel.json'; source.write_text('not read')
            get = installer['mac_channel_target']
            target = get(home, None)
            self.assertEqual(get(home, source), target)
            with self.assertRaisesRegex(ValueError, 'ABSOLUTE_REGULAR_CONFIG'):
                get(home, Path('relative'))
            target.parent.mkdir(parents=True)
            target.symlink_to(source)
            self.assertEqual(get(home, source).readlink(), source)
            target.unlink(); target.write_text('already configured')
            with self.assertRaisesRegex(ValueError, 'ALREADY_CONFIGURED'):
                get(home, source)

    def test_timeout_includes_work_before_feed_and_kills_detached_grandchild(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'pid'
            code = '''import os, runpy, subprocess, sys, time
m=runpy.run_path(sys.argv[1]); started=time.monotonic()
def work():
    # This is earlier than exec of feed (same budget as hash verification).
    cmd="import os, pathlib, sys, time; pathlib.Path(sys.argv[1]).write_text(str(os.getpid())); time.sleep(30)"
    subprocess.Popen([sys.executable, '-c', cmd, sys.argv[2]], start_new_session=True)
    time.sleep(30)
sys.exit(m['supervise'](work, started+1))'''
            result = subprocess.run([sys.executable, '-c', code, str(ROOT/'deploy/drive-feed-launchd-wrapper.py'),
                                     str(path)], timeout=6, capture_output=True, text=True)
            self.assertEqual(result.returncode, 124, result.stderr)
            self.assertIn('DRIVE_FEED_TIMEOUT', result.stderr)
            pid = path.read_text()
            for _ in range(20):
                state = subprocess.run(['/bin/ps', '-o', 'state=', '-p', pid], capture_output=True, text=True).stdout.strip()
                if not state or state.startswith('Z'): break
                time.sleep(.05)
            else:
                self.fail('detached grandchild was not terminated')

    def test_cutover_records_source_without_resetting_state(self):
        installer = runpy.run_path(str(ROOT/'deploy/install-drive-feed.py'))
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp); path = home/'.local/state/jcv-podcast/drive-feed'
            (path/'state').mkdir(parents=True)
            with self.assertRaisesRegex(ValueError, 'EXISTING_MAC_STATE_REQUIRES_CUTOVER_REVIEW'):
                installer['prepare_mac_state'](home, 'a'*40)
            (path/'state').rmdir()
            installer['prepare_mac_state'](home, 'a'*40)
            marker = path/'cutover.json'; original = marker.read_bytes()
            self.assertFalse(json.loads(original)['old_state_copied'])
            self.assertIn('jcv-code-dev 已停機', json.loads(original)['source'])
            (path/'state/intent').write_text('preserve')
            installer['prepare_mac_state'](home, 'b'*40)
            self.assertEqual(marker.read_bytes(), original)
            self.assertEqual((path/'state/intent').read_text(), 'preserve')

    def test_mac_dry_run_and_release_hash_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            installer = ROOT/'deploy/install-drive-feed.py'
            sha = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
            args = [sys.executable, str(installer), '--platform', 'macos', '--repository', str(ROOT),
                    '--release-sha', sha, '--releases-root', str(base/'releases'), '--unit-output', str(base/'agents'),
                    '--workspace-root', str(base/'workspace'), '--dry-run']
            result = subprocess.run(args, text=True, capture_output=True, check=True,
                                    env={**os.environ, 'HOME': str(base/'home')})
            self.assertIn('MAC_TELEGRAM_CHANNEL_NOT_CONFIGURED', result.stderr)
            self.assertEqual(json.loads(result.stderr.splitlines()[-1])['config_entry'], 'MAC_CONFIG_ENTRY_MISSING')
            self.assertEqual(list(base.iterdir()), [])
            canonical = str(base/'home/.config/jcv/portfolio-dashboard/portfolio-runtime.env')
            explicit = subprocess.run(args + ['--env-file', canonical], text=True, capture_output=True,
                                      env={**os.environ, 'HOME': str(base/'home')})
            self.assertEqual((explicit.returncode, explicit.stdout), (0, result.stdout))
            for other in (str(base/'config-path'), str(base/'home/app/test/.env.local'),
                          '/Volumes/JCV-Projects/runtime-config/portfolio-dashboard/portfolio-runtime.env'):
                refused = subprocess.run(args + ['--env-file', other], text=True, capture_output=True,
                                         env={**os.environ, 'HOME': str(base/'home')})
                self.assertEqual(refused.returncode, 2)
                self.assertIn('MAC_CONFIG_ENTRY_NOT_CANONICAL', refused.stderr)
            self.assertEqual(list(base.iterdir()), [])
            agent = plistlib.loads(result.stdout.encode())
            pinned = subprocess.check_output(['git', 'show', sha+':deploy/drive-feed-launchd-wrapper.py'], text=True, cwd=ROOT)
            self.assertEqual(agent['ProgramArguments'][3], pinned)
            self.assertEqual(agent['StartCalendarInterval'], [{'Weekday': 3, 'Hour': 15, 'Minute': 35},
                {'Weekday': 5, 'Hour': 15, 'Minute': 35}, {'Weekday': 5, 'Hour': 18, 'Minute': 40}])
            self.assertNotIn('RunAtLoad', agent)
            self.assertEqual(agent['Umask'], 0o077)
            self.assertEqual(set(agent['EnvironmentVariables']),
                {'HOME', 'TZ', 'PATH', 'PODCAST_WORKSPACE_ROOT', 'PODCAST_ENV_FILE', 'NODE_OPTIONS'})
            self.assertEqual(agent['EnvironmentVariables']['TZ'], 'Asia/Taipei')
            self.assertEqual(agent['EnvironmentVariables']['PODCAST_ENV_FILE'], canonical)
            wrapper = {'__name__': 'wrapper'}
            exec(agent['ProgramArguments'][3], wrapper)
            self.assertEqual(wrapper['MAX_SECONDS'], 22500)
            taipei = datetime.timezone(datetime.timedelta(hours=8))
            for day, hour, minute in [(25, 15, 35), (27, 15, 35), (27, 18, 40)]:
                self.assertTrue(wrapper['on_schedule'](datetime.datetime(2026, 11, day, hour, minute, tzinfo=taipei)))
                self.assertFalse(wrapper['on_schedule'](datetime.datetime(2026, 11, day, hour, minute+1, tzinfo=taipei)))
            target = base/'entry'; target.write_bytes(b'original')
            digest = lambda raw: hashlib.sha256(raw).hexdigest()
            sums = base/'SHA256SUMS'; sums.write_text(digest(b'original') + '  entry\n')
            pin = digest(sums.read_bytes())
            wrapper['verify_release'](base, pin)
            target.write_bytes(b'drift')
            with self.assertRaisesRegex(ValueError, 'RELEASE_FILE_MISMATCH'):
                wrapper['verify_release'](base, pin)
            sums.write_text(digest(b'drift') + '  entry\n')
            with self.assertRaisesRegex(ValueError, 'RELEASE_SUMS_MISMATCH'):
                wrapper['verify_release'](base, pin)

    def test_pins_committed_bytes_survive_checkout_deletion_and_start_gate_rejects_drift(self):
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp); repo=base/'checkout'; repo.mkdir()
            for rel in FILES:
                p=repo/rel; p.parent.mkdir(parents=True,exist_ok=True); p.write_bytes((ROOT/rel).read_bytes())
            def git(*args): return subprocess.check_output(['git','-C',str(repo),*args],stderr=subprocess.DEVNULL,text=True).strip()
            git('init')
            objects=subprocess.check_output(['git','-C',str(ROOT),'rev-parse','--path-format=absolute','--git-path','objects'],text=True).strip()
            (repo/'.git/objects/info/alternates').write_text(objects+'\n')
            git('add','.');git('-c','user.name=fixture','-c','user.email=fixture@example.test','commit','-qm','fixture')
            sha=git('rev-parse','HEAD')
            # Dirty checkout must not contaminate the installed release.
            (repo/'podcast/tools/drive-cycle.py').write_text('uncommitted drift')
            command=[sys.executable,str(ROOT/'deploy/install-drive-feed.py'),'--repository',str(repo),
                '--platform','systemd','--release-sha',sha,'--releases-root',str(base/'releases'),'--unit-output',str(base/'units')]
            mac_cmd = ['macos' if x == 'systemd' else x for x in command] + [
                '--dry-run', '--workspace-root', str(base/'workspace')]
            dirty = subprocess.run(mac_cmd, capture_output=True, text=True, env={**os.environ, 'HOME': str(base/'home')})
            self.assertIn('MAC_INSTALL_REQUIRES_CLEAN_WORKTREE', dirty.stderr)
            r=subprocess.run(command,capture_output=True,text=True)
            self.assertEqual(r.returncode,0,r.stderr)
            pinned=base/'releases'/sha
            self.assertEqual((pinned/'podcast/tools/drive-cycle.py').read_bytes(),(ROOT/'podcast/tools/drive-cycle.py').read_bytes())
            manifest=json.loads((pinned/'source-manifest.json').read_text())
            self.assertEqual(manifest['release_sha'],sha)
            pinned_paths={row['path'] for row in manifest['files']}
            self.assertTrue(set(FILES) < pinned_paths)
            self.assertTrue(all(p.startswith('repo-standard/') for p in pinned_paths-set(FILES)))
            for row in manifest['files']:
                raw=(pinned/row['path']).read_bytes()
                self.assertEqual((len(raw),hashlib.sha256(raw).hexdigest()),(row['bytes'],row['sha256']))
            unit=(base/'units/jcv-podcast-drive-feed.service').read_text()
            self.assertNotIn(str(repo),unit)
            self.assertNotIn('@SOURCE_',unit)
            self.assertNotIn('/mnt/data/worktrees',unit)
            gates=[line.split('=',1)[1] for line in unit.splitlines() if line.startswith('ExecStartPre=')]
            self.assertEqual(len(gates),2)
            def gate():
                for gate in gates:
                    result=subprocess.run(shlex.split(gate),cwd=pinned,capture_output=True)
                    if result.returncode:return result.returncode
                return 0
            repo.rename(base/'retired-checkout')
            self.assertEqual(gate(),0)
            # Actual module load from the installed closure after source retirement.
            result=subprocess.run(['node','--input-type=module','-e',
                "const m=await import('./podcast/tools/prepare-drive-session.mjs');"
                "if(m.METHOD_SOURCES.length!==8)process.exit(2);"],cwd=pinned,capture_output=True,text=True)
            self.assertEqual(result.returncode,0,result.stderr)
            # Load both read-only transport modules from the installed tree without
            # constructing a client, contacting Drive or reading host credentials.
            result=subprocess.run([sys.executable, '-c',
                "import runpy; runpy.run_path('podcast/tools/lib/drive-native-adapter.py'); "
                "runpy.run_path('podcast/tools/lib/drive-session/readonly-apps-client.py')"],
                cwd=pinned,capture_output=True,text=True)
            self.assertEqual(result.returncode,0,result.stderr)
            for name in ['app-card-rules.md','app-writing-rules.md','delivery-contract.md']:
                relative='podcast/method/'+name
                self.assertEqual((pinned/relative).read_bytes(),(ROOT/relative).read_bytes())
                self.assertTrue((pinned/relative).read_text().startswith('<!-- jcv-method-version: '))
            # No Git/checkout is available to the isolated feed runtime.
            code="""import {planCardMaterials} from './podcast/tools/lib/drive-session/card-materials.mjs';
                import {createHash} from 'node:crypto';
                const raw=Buffer.from(JSON.stringify({active_episode:'ep69',episodes:{ep69:{episode:69,air_date:'2026-11-04',slot_type:'wed',status:'in_production'}}}));
                const s={episode:'ep69',identity:{'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'},files:[{path:'episode-registry.json',bytes:raw.length,sha256:createHash('sha256').update(raw).digest('hex'),base64:raw.toString('base64')}]};
                const plan=planCardMaterials({snapshot:s});
                if(!plan.files.some(f=>f.template_source==='repo-standard'))throw Error('NO_PINNED_TEMPLATE');
                console.log(JSON.stringify({templates:plan.files.filter(f=>f.template_source==='repo-standard').length}));"""
            isolated=subprocess.run([shutil.which('node'),'--input-type=module','-e',code],cwd=pinned,
                env={'PATH':'/no-git','HOME':str(base/'empty-home')},capture_output=True,text=True)
            self.assertEqual(isolated.returncode,0,isolated.stderr)
            registry=base/'registry.json';registry.write_text(json.dumps({'active_episode':'ep69','episodes':{
                'ep69':{'episode':69,'air_date':'2026-11-04','slot_type':'wed','status':'in_production'}}}))
            verify=subprocess.run([sys.executable,str(pinned/'podcast/tools/drive-cycle.py'),'--verify-only',
                '--air-date','2026-11-04','--registry',str(registry),'--source-root',str(pinned/'podcast')],
                capture_output=True,text=True)
            self.assertEqual(verify.returncode,0,verify.stderr)
            self.assertEqual(json.loads(verify.stdout)['status'],'VERIFIED_ONLY')
            target=pinned/'podcast/tools/drive-cycle.py'
            target.chmod(0o644);target.write_text('drift')
            self.assertNotEqual(gate(),0)
            target.write_bytes((ROOT/'podcast/tools/drive-cycle.py').read_bytes())
            sums=pinned/'SHA256SUMS'; sums.chmod(0o644); original=sums.read_bytes()
            sums.write_text('forged list')
            self.assertNotEqual(gate(),0)
            sums.write_bytes(original)
            target.write_text('drift')
            # Reinstall must refuse an altered existing pin, never overwrite it.
            command[command.index('--repository')+1]=str(base/'retired-checkout')
            result=subprocess.run(command,capture_output=True,text=True)
            self.assertNotEqual(result.returncode,0)
            self.assertEqual(target.read_text(),'drift')
            for directory in sorted(pinned.rglob('*'),reverse=True):
                if directory.is_dir():directory.chmod(0o755)
            pinned.chmod(0o755)


class MacConfigEntryAndProbeTest(unittest.TestCase):
    """TEST-ONLY: fixture home and SSD stand-in; lstat checks only, the entry is never opened."""

    def home(self, base):
        home = base/'home'; entry = home/'.config/jcv/portfolio-dashboard/portfolio-runtime.env'
        entry.parent.mkdir(parents=True); entry.parent.chmod(0o700)
        entry.write_bytes(b''); entry.chmod(0o600)
        return home, entry

    def test_wrapper_accepts_only_the_canonical_lstat_safe_entry(self):
        wrapper = runpy.run_path(str(ROOT/'deploy/drive-feed-launchd-wrapper.py'))
        verify = wrapper['verify_config_entry']
        import pwd
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            env = {'HOME': str(home), 'PODCAST_ENV_FILE': str(entry)}
            with patch.object(pwd, 'getpwuid', lambda uid: type('P', (), {'pw_dir': str(home)})()), \
                    patch.object(Path, 'read_bytes', side_effect=AssertionError('entry must not be read')), \
                    patch('builtins.open', side_effect=AssertionError('entry must not be opened')):
                verify(env)
                for label, change, code in [
                        ('other path', {'PODCAST_ENV_FILE': str(home/'app/test/.env.local')}, 'MAC_CONFIG_ENTRY_NOT_CANONICAL'),
                        ('ssd candidate', {'PODCAST_ENV_FILE': '/Volumes/JCV-Projects/runtime-config/portfolio-dashboard/portfolio-runtime.env'}, 'MAC_CONFIG_ENTRY_NOT_CANONICAL'),
                        ('home steer', {'HOME': str(base/'other')}, 'MAC_HOME_MISMATCH')]:
                    with self.subTest(label), self.assertRaisesRegex(ValueError, code):
                        verify({**env, **change})
                entry.chmod(0o640)
                with self.assertRaisesRegex(ValueError, 'MAC_CONFIG_ENTRY_UNSAFE'): verify(env)
                entry.chmod(0o600); entry.parent.chmod(0o755)
                with self.assertRaisesRegex(ValueError, 'MAC_CONFIG_ENTRY_UNSAFE'): verify(env)
                entry.parent.chmod(0o700); real = base/'real.env'; entry.rename(real); entry.symlink_to(real)
                with self.assertRaisesRegex(ValueError, 'MAC_CONFIG_ENTRY_UNSAFE'): verify(env)
                entry.unlink()
                with self.assertRaisesRegex(ValueError, 'MAC_CONFIG_ENTRY_MISSING'): verify(env)

    def test_installer_requires_the_entry_for_a_real_mac_install(self):
        installer = runpy.run_path(str(ROOT/'deploy/install-drive-feed.py'))
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            self.assertEqual(installer['mac_config_entry'](home), entry)
            self.assertEqual(installer['check_config_entry'](entry), 'OK')
            entry.chmod(0o644)
            with self.assertRaisesRegex(ValueError, 'MAC_CONFIG_ENTRY_UNSAFE'): installer['check_config_entry'](entry)
            sha = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
            mac = dict(home=home, python=Path('/usr/bin/python3'), runtime_path='/usr/bin:/bin',
                       workspace=base/'workspace', env_file=entry)
            if subprocess.check_output(['git', '-C', str(ROOT), 'status', '--porcelain'], text=True):
                self.skipTest('clean worktree required by the real installer')
            with self.assertRaisesRegex(ValueError, 'MAC_CONFIG_ENTRY_UNSAFE'):
                installer['materialize'](ROOT, sha, base/'releases', base/'agents', mac=mac)
            self.assertFalse((base/'releases').exists())
            with self.assertRaisesRegex(ValueError, 'MAC_CONFIG_ENTRY_NOT_CANONICAL'):
                installer['materialize'](ROOT, sha, base/'releases', base/'agents', mac={**mac, 'env_file': base/'x.env'}, dry_run=True)

    def test_verify_only_probe_reaches_the_pinned_reader_without_side_effects(self):
        import pwd, uuid
        from unittest.mock import patch
        wrapper = runpy.run_path(str(ROOT/'deploy/drive-feed-launchd-wrapper.py'))
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            release = base/'release'; rel = 'podcast/tools/lib/drive-session/formal-reader.py'
            (release/rel).parent.mkdir(parents=True); shutil.copyfile(ROOT/rel, release/rel)
            raw = (release/rel).read_bytes()
            (release/'SHA256SUMS').write_text(hashlib.sha256(raw).hexdigest()+'  '+rel+'\n')
            pin = hashlib.sha256((release/'SHA256SUMS').read_bytes()).hexdigest()
            state = base/'state'; state.mkdir(); (state/'cutover.json').write_text('{"schema":"drive-feed-cutover/v1"}')
            volume = base/'Volumes/JCV-Projects'; clone = volume/'runtime/jcv-podcast'
            (clone/'.git/objects').mkdir(parents=True); (clone/'podcast').mkdir()
            native_run, native_mount = runpy.run_path, os.path.ismount
            def rebound(path, run_name=None):
                module = native_run(path, run_name=run_name)
                module = module['source_context'].__globals__  # run_path returns a copy
                module.update(MAC_FORMAL_VOLUME=volume, MAC_FORMAL_CLONE=clone, MAC_FORMAL_ROOT=clone/'podcast',
                              require_mac_host=lambda h: uuid.UUID(int=1))
                module['platform'] = type('P', (), {'system': staticmethod(lambda: 'Darwin')})
                return module
            env = {**os.environ, 'HOME': str(home), 'PODCAST_ENV_FILE': str(entry)}
            before = sorted(str(p) for p in base.rglob('*'))
            with patch.object(pwd, 'getpwuid', lambda uid: type('P', (), {'pw_dir': str(home)})()), \
                    patch.dict(os.environ, env, clear=True), patch.object(runpy, 'run_path', rebound), \
                    patch.object(os.path, 'ismount', lambda p: Path(p) == volume or native_mount(p)), \
                    patch('sys.stdout', new_callable=__import__('io').StringIO) as out:
                self.assertEqual(wrapper['main'](release, pin, state, '--verify-only'), 0)
                receipt = json.loads(out.getvalue())
                self.assertEqual((receipt['status'], receipt['formal_root'], receipt['writes']),
                                 ('VERIFIED_ONLY', str(clone/'podcast'), 0))
                (clone/'.git/objects/info').mkdir(); (clone/'.git/objects/info/alternates').write_text('/elsewhere\n')
                with self.assertRaisesRegex(ValueError, 'FORMAL_MAC_CLONE_NOT_INDEPENDENT'):
                    wrapper['main'](release, pin, state, '--verify-only')
                (clone/'.git/objects/info/alternates').unlink(); (clone/'.git/objects/info').rmdir()
                with self.assertRaisesRegex(ValueError, 'RELEASE_SUMS_MISMATCH'):
                    wrapper['main'](release, '0'*64, state, '--verify-only')
                with self.assertRaisesRegex(ValueError, 'UNKNOWN_WRAPPER_MODE'):
                    wrapper['main'](release, pin, state, '--run-now')
            self.assertEqual(sorted(str(p) for p in base.rglob('*')), before)

if __name__=='__main__':unittest.main()
