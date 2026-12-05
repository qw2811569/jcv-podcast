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
                    '--release-sha', sha, '--unit-output', str(base/'agents'),
                    '--workspace-root', str(base/'workspace'), '--dry-run']
            result = subprocess.run(args, text=True, capture_output=True, check=True,
                                    env={**os.environ, 'HOME': str(base/'home')})
            approved = '/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases'
            receipt = json.loads(result.stderr.splitlines()[-1])
            self.assertEqual(receipt['source_root'], approved + '/' + sha)
            for extra, code in [(['--releases-root', str(base/'releases')], 'MAC_RELEASES_ROOT_NOT_APPROVED'),
                                (['--releases-root', str(Path.home()/'.local/share/jcv-podcast/drive-feed/releases')], 'MAC_RELEASES_ROOT_NOT_APPROVED')]:
                refused = subprocess.run(args + extra, text=True, capture_output=True, env={**os.environ, 'HOME': str(base/'home')})
                self.assertEqual(refused.returncode, 2); self.assertIn(code, refused.stderr)
            import pwd as _pwd
            agents = Path(_pwd.getpwuid(os.getuid()).pw_dir)/'Library/LaunchAgents'
            for unit in ([], ['--unit-output', str(agents)], ['--unit-output', 'relative/dir']):
                command = [a for a in args if a not in ('--unit-output', str(base/'agents'))] + unit
                refused = subprocess.run(command, text=True, capture_output=True, env={**os.environ, 'HOME': str(base/'home')})
                self.assertEqual(refused.returncode, 2); self.assertIn('MAC_UNIT_OUTPUT_MUST_BE_ISOLATED', refused.stderr)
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
            # argv, WorkingDirectory and the SUMS pin all name the one approved SSD release.
            self.assertEqual(agent['ProgramArguments'][4], approved + '/' + sha)
            self.assertEqual(agent['WorkingDirectory'], approved + '/' + sha)
            self.assertEqual(agent['ProgramArguments'][5], receipt['sums_sha256'])
            self.assertEqual(agent['EnvironmentVariables']['PODCAST_WORKSPACE_ROOT'], str(base/'workspace'))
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
            mac_cmd = [x for x in ['macos' if x == 'systemd' else x for x in command]
                       if x not in ('--releases-root', str(base/'releases'))] + ['--dry-run', '--workspace-root', str(base/'workspace')]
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
    """TEST-ONLY: fixture home, a fixture stand-in for the SSD and an isolated notification sink.
    The config entry is opened by this identity but never read, copied, printed or hashed."""

    def home(self, base):
        home = base/'home'; entry = home/'.config/jcv/portfolio-dashboard/portfolio-runtime.env'
        entry.parent.mkdir(parents=True); entry.parent.chmod(0o700)
        entry.write_bytes(b'NOT-A-SECRET-FIXTURE'); entry.chmod(0o600)
        return home, entry

    def wrapper(self, **rebind):
        module = runpy.run_path(str(ROOT/'deploy/drive-feed-launchd-wrapper.py'))
        module['config_entry_report'].__globals__.update(rebind)
        return module

    def patches(self, home):
        import pwd
        from unittest.mock import patch
        return patch.object(pwd, 'getpwuid', lambda uid: type('P', (), {'pw_dir': str(home)})())

    def test_config_report_separates_path_physical_metadata_acl_and_open(self):
        from unittest.mock import patch
        wrapper = self.wrapper()
        report = wrapper['config_entry_report']
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            env = {'HOME': str(home), 'PODCAST_ENV_FILE': str(entry)}
            native_read, native_os_open, native_close, entry_fds, entry_opens = os.read, os.open, os.close, set(), []
            def tracking_open(path, *a, **k):
                fd = native_os_open(path, *a, **k)
                if str(path) == str(entry): entry_fds.add(fd); entry_opens.append(fd)
                return fd
            def tracking_close(fd):
                entry_fds.discard(fd)
                return native_close(fd)
            def guarded_read(fd, n):
                if fd in entry_fds: raise AssertionError('entry bytes must not be read')
                return native_read(fd, n)
            with self.patches(home), patch.object(os, 'open', tracking_open), patch.object(os, 'read', guarded_read), patch.object(os, 'close', tracking_close), \
                    patch.object(Path, 'read_bytes', side_effect=AssertionError('entry bytes must not be read')):
                ok = report(env)
                self.assertEqual((len(entry_opens), entry_fds), (1, set()))  # opened by this identity, closed unread
                self.assertEqual({k: ok[k] for k in ('status', 'path', 'physical', 'metadata', 'acl', 'open')},
                                 {'status': 'OK', 'path': 'CANONICAL', 'physical': 'MATCH', 'metadata': 'OK', 'acl': 'NONE', 'open': 'OPENED'})
                self.assertEqual(ok['identity']['euid'], os.geteuid())
                self.assertNotIn('NOT-A-SECRET-FIXTURE', json.dumps(ok))
                for label, change, field, code in [
                        ('other path', {'PODCAST_ENV_FILE': str(home/'app/test/.env.local')}, 'path', 'MAC_CONFIG_ENTRY_NOT_CANONICAL'),
                        ('ssd candidate', {'PODCAST_ENV_FILE': '/Volumes/JCV-Projects/runtime-config/portfolio-dashboard/portfolio-runtime.env'}, 'path', 'MAC_CONFIG_ENTRY_NOT_CANONICAL'),
                        ('home steer', {'HOME': str(base/'other')}, 'path', 'MAC_HOME_MISMATCH')]:
                    with self.subTest(label):
                        r = report({**env, **change}); self.assertEqual((r['status'], r[field]), (code, code))
                entry.chmod(0o640); r = report(env); self.assertEqual((r['status'], r['metadata']), ('MAC_CONFIG_ENTRY_UNSAFE',) * 2)
                entry.chmod(0o600); entry.parent.chmod(0o755); r = report(env); self.assertEqual(r['metadata'], 'MAC_CONFIG_ENTRY_UNSAFE')
                entry.parent.chmod(0o700)
                with patch.dict(wrapper['config_acl'].__globals__, {'config_acl': lambda p: 'PRESENT'}):
                    r = report(env); self.assertEqual((r['status'], r['acl'], r['open']), ('MAC_CONFIG_ENTRY_ACL_PRESENT', 'PRESENT', None))
                with patch.dict(wrapper['config_acl'].__globals__, {'config_acl': lambda p: 'UNKNOWN'}):
                    self.assertEqual(report(env)['status'], 'MAC_CONFIG_ENTRY_ACL_UNKNOWN')
                denied = OSError(13, 'Permission denied')
                native_open = os.open
                def refuse(path, *a, **k):
                    if str(path) == str(entry): raise denied
                    return native_open(path, *a, **k)
                with patch.object(os, 'open', refuse):
                    r = report(env); self.assertEqual((r['status'], r['open']), ('MAC_CONFIG_ENTRY_UNREADABLE', 'DENIED'))
                real = base/'real.env'; entry.rename(real); entry.symlink_to(real)
                r = report(env); self.assertEqual((r['status'], r['physical']), ('MAC_CONFIG_ENTRY_UNSAFE',) * 2)
                entry.unlink()
                r = report(env); self.assertEqual((r['status'], r['metadata']), ('MAC_CONFIG_ENTRY_MISSING',) * 2)
            self.assertEqual(real.read_bytes(), b'NOT-A-SECRET-FIXTURE')

    def test_probe_config_needs_no_release_clone_or_state(self):
        from unittest.mock import patch
        wrapper = self.wrapper()
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            missing = base/'no-such-release'
            with self.patches(home), patch.dict(os.environ, {'HOME': str(home), 'PODCAST_ENV_FILE': str(entry)}, clear=True), \
                    patch('sys.stdout', new_callable=__import__('io').StringIO) as out:
                self.assertEqual(wrapper['main'](missing, '0'*64, base/'no-state', '--probe-config'), 0)
                receipt = json.loads(out.getvalue())
            self.assertEqual((receipt['probe'], receipt['status'], receipt['open'], receipt['writes']), ('config-entry', 'OK', 'OPENED', 0))
            self.assertFalse(missing.exists()); self.assertFalse((base/'no-state').exists())

    def test_installer_seam_and_canonical_entry(self):
        installer = runpy.run_path(str(ROOT/'deploy/install-drive-feed.py'))
        wrapper = runpy.run_path(str(ROOT/'deploy/drive-feed-launchd-wrapper.py'))
        self.assertEqual(installer['MAC_RELEASES_ROOT'], wrapper['MAC_RELEASES_ROOT'])
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            self.assertEqual(installer['mac_config_entry'](home), entry)
            self.assertEqual(installer['check_config_entry'](entry), 'OK')
            entry.chmod(0o644)
            with self.assertRaisesRegex(ValueError, 'MAC_CONFIG_ENTRY_UNSAFE'): installer['check_config_entry'](entry)
            sha = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
            mac = dict(home=home, python=Path('/usr/bin/python3'), runtime_path='/usr/bin:/bin',
                       workspace=base/'workspace', env_file=entry)
            with self.assertRaisesRegex(ValueError, 'MAC_RELEASES_ROOT_NOT_APPROVED'):
                installer['materialize'](ROOT, sha, base/'releases', base/'agents', mac=mac, dry_run=True)
            with self.assertRaisesRegex(ValueError, 'MAC_CONFIG_ENTRY_NOT_CANONICAL'):
                installer['materialize'](ROOT, sha, base/'releases', base/'agents', mac={**mac, 'env_file': base/'x.env'},
                                         dry_run=True, approved_releases_root=base/'releases')
            if subprocess.check_output(['git', '-C', str(ROOT), 'status', '--porcelain'], text=True):
                self.skipTest('clean worktree required by the real installer')
            with self.assertRaisesRegex(ValueError, 'MAC_CONFIG_ENTRY_UNSAFE'):
                installer['materialize'](ROOT, sha, base/'releases', base/'agents', mac=mac, approved_releases_root=base/'releases')
            self.assertFalse((base/'releases').exists())

    def fixture_clone(self, base):
        volume = base/'Volumes/JCV-Projects'; clone = volume/'runtime/jcv-podcast'; root = clone/'podcast'
        root.mkdir(parents=True)
        subprocess.run(['git', 'init', '-q', str(clone)], check=True,
                       env={'PATH': '/usr/bin:/bin', 'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_CONFIG_NOSYSTEM': '1', 'HOME': str(base)})
        for p in (volume, volume/'runtime', clone, root): p.chmod(0o755)
        return volume, clone, root

    def test_generated_plist_runs_launcher_verify_reader_and_consumer(self):
        """Normal flow from the generated plist: installer (import API, fixture releases root) →
        plist argv/WorkingDirectory → embedded wrapper --probe-launch (SUMS, state, cutover, config,
        release reader) → the same release's collector and prepare. TEST-ONLY relocation."""
        import uuid
        from unittest.mock import patch
        if subprocess.check_output(['git', '-C', str(ROOT), 'status', '--porcelain'], text=True):
            self.skipTest('clean worktree required by the real installer')
        installer = runpy.run_path(str(ROOT/'deploy/install-drive-feed.py'))
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            volume, clone, root = self.fixture_clone(base)
            releases = clone/'.host-runtime/share/jcv-podcast/drive-feed/releases'
            sha = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
            mac = dict(home=home, python=Path(sys.executable), runtime_path='/usr/bin:/bin',
                       workspace=base/'workspace', env_file=entry)
            result = installer['materialize'](ROOT, sha, releases, base/'agents', mac=mac, approved_releases_root=releases)
            agent = plistlib.loads((base/'agents/jcv-podcast-drive-feed.plist').read_bytes())
            argv = agent['ProgramArguments']
            self.assertEqual(argv[4], str(releases/sha)); self.assertEqual(agent['WorkingDirectory'], argv[4])
            self.assertEqual(argv[5], result['sums_sha256'])
            # Original reader bytes in the fixture formal clone.
            registry = {'active_episode': 'ep80', 'episodes': {'ep80': {'episode': 80, 'air_date': '2026-12-11', 'slot_type': 'fri', 'status': 'in_production'},
                        'ep78': {'episode': 78, 'air_date': '2026-12-04', 'slot_type': 'fri', 'status': 'published'}}}
            def put(rel, value):
                target = root/rel; target.parent.mkdir(parents=True, exist_ok=True); target.write_text(json.dumps(value))
                return target.read_bytes()
            put('episode-registry.json', registry)
            put('ep78/published-calls.json', {'episode': 'ep78', 'source': 'owner-ruled-card', 'verdict_source': 'recorded'})
            original = 'ep80/editorial-intake-sources/research/research-news.json'
            raw = put(original, {'episode': 'ep80', 'synthetic': True})
            put('ep80/cowork/brief.research.json', {'episode': 'ep80', 'air_date': '2026-12-11', 'slot_type': 'fri', 'phase': 'research',
                'required_inputs': [{'path': original, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}]})
            state = home/'.local/state/jcv-podcast/drive-feed'
            host, vol = uuid.UUID(int=1), uuid.UUID(int=2)
            native_run, native_mount = runpy.run_path, os.path.ismount
            def rebound_reader(path, run_name=None):
                module = native_run(path, run_name=run_name)
                g = module['source_context'].__globals__  # run_path returns a copy
                g.update(MAC_FORMAL_VOLUME=volume, MAC_FORMAL_CLONE=clone, MAC_FORMAL_ROOT=root,
                         MAC_FORMAL_HOST_UUID_SHA256=hashlib.sha256(host.bytes).hexdigest(),
                         MAC_FORMAL_VOLUME_UUID_SHA256=hashlib.sha256(vol.bytes).hexdigest(),
                         require_mac_host=lambda h: host,
                         mac_volume_facts=lambda v: {'mount_point': str(volume), 'filesystem': 'apfs', 'ownership_enabled': True,
                                                     'volume_uuid_sha256': hashlib.sha256(vol.bytes).hexdigest()})
                g['platform'] = type('P', (), {'system': staticmethod(lambda: 'Darwin')})
                return g
            wrapper = {'__name__': 'wrapper'}; exec(argv[3], wrapper)
            wrapper.update(MAC_FORMAL_CLONE=clone, MAC_RELEASES_ROOT=releases)
            env = {'HOME': str(home), 'PODCAST_ENV_FILE': str(entry), 'PATH': os.environ['PATH']}
            os.chdir(agent['WorkingDirectory'])
            try:
                with self.patches(home), patch.dict(os.environ, env, clear=True), patch.object(runpy, 'run_path', rebound_reader), \
                        patch.object(os.path, 'ismount', lambda p: Path(p) == volume or native_mount(p)), \
                        patch('sys.stdout', new_callable=__import__('io').StringIO) as out:
                    self.assertEqual(wrapper['main'](Path(argv[4]), argv[5], Path(argv[6]), '--probe-launch'), 0)
                    probe = json.loads(out.getvalue())
                    self.assertEqual((probe['status'], probe['formal_root'], probe['config_entry']), ('VERIFIED_ONLY', str(root), 'OK'))
                    reader = rebound_reader(str(Path(argv[4])/'podcast/tools/lib/drive-session/formal-reader.py'))
                    snapshot = reader['collect']({'episode': 'auto', 'air_date': '2026-12-11', 'slot': 'fri', 'require_active': True}, mac_local=True)
            finally:
                os.chdir(ROOT)
            row = next(r for r in snapshot['files'] if r['path'] == original)
            self.assertEqual((row['bytes'], row['sha256']), (len(raw), hashlib.sha256(raw).hexdigest()))
            self.assertEqual(row['readback']['path'], str(root/original))
            snapshot_path = base/'snapshot.json'; snapshot_path.write_text(json.dumps(snapshot))
            consumer = ('import fs from "node:fs";import {buildSession} from ' + json.dumps((Path(argv[4])/'podcast/tools/prepare-drive-session.mjs').as_uri())
                        + ';const r=buildSession({snapshot:JSON.parse(fs.readFileSync(process.argv[1])),out:process.argv[2],macLocal:true,'
                        + 'dataAsOf:"2026-12-11",formalRoot:process.argv[3]});console.log(JSON.stringify({core_ready:r.core_ready,status:r.status}))')
            done = subprocess.run(['node', '--input-type=module', '-e', consumer, str(snapshot_path), str(base/'packet'), str(root)],
                                  capture_output=True, text=True)
            self.assertEqual(done.returncode, 0, done.stderr)
            self.assertTrue(json.loads(done.stdout)['core_ready'])
            emitted = next(r for r in json.loads((base/'packet/upload-manifest.json').read_text())['files'] if r['source'] == original)
            self.assertEqual(Path(emitted['local_path']).read_bytes(), raw)
            self.assertEqual(entry.read_bytes(), b'NOT-A-SECRET-FIXTURE')

    def test_release_and_state_locations_are_enforced(self):
        wrapper = runpy.run_path(str(ROOT/'deploy/drive-feed-launchd-wrapper.py'))
        self.assertEqual(wrapper['MAC_RELEASES_ROOT'],
                         Path('/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases'))
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            releases = base/'releases'; good = releases/('a'*40); good.mkdir(parents=True)
            g = wrapper['verify_release_location'].__globals__
            g.update(MAC_RELEASES_ROOT=releases, MAC_FORMAL_CLONE=base/'clone')
            g['verify_release_location'](good)
            for bad in (base/('a'*40), releases/'not-a-sha', Path.home()/'.local/share/jcv-podcast/drive-feed/releases'/('a'*40)):
                with self.subTest(str(bad)), self.assertRaisesRegex(ValueError, 'RELEASE_LOCATION_NOT_APPROVED'):
                    g['verify_release_location'](bad)
            link = releases/('b'*40); link.symlink_to(good)
            with self.assertRaisesRegex(ValueError, 'RELEASE_LOCATION_NOT_APPROVED'): g['verify_release_location'](link)
            with self.patches(home):
                g['verify_state_location'](home/'.local/state/jcv-podcast/drive-feed')
                for bad in (base/'clone/state', home/'app/jcv-podcast/podcast/state'):
                    with self.subTest(str(bad)), self.assertRaisesRegex(ValueError, 'STATE_INSIDE_FORMAL_RUNTIME'):
                        g['verify_state_location'](bad)

    def test_scheduled_slot_with_bad_entry_stops_once_with_a_slot_correlated_receipt(self):
        import datetime as dt
        from unittest.mock import patch
        wrapper = runpy.run_path(str(ROOT/'deploy/drive-feed-launchd-wrapper.py'))
        stop = wrapper['preflight_stop']
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            state = base/'state'; (state/'logs').mkdir(parents=True)
            sink = []
            def isolated_sink(command, **kwargs):
                sink.append(command[-1])  # the de-identified body; never a real channel
                return subprocess.CompletedProcess(command, 0, stdout='{"status":"SENT_TO_TEST_SINK"}', stderr='')
            friday = dt.datetime(2026, 12, 11, 7, 35, tzinfo=dt.timezone.utc)   # Fri 15:35 Taipei
            first = stop(ROOT, state, friday, 'MAC_CONFIG_ENTRY_MISSING', runner=isolated_sink)
            self.assertEqual((first['key'], first['reason'], first['stage']), ('2026-12-11-fri-1', 'MAC_CONFIG_ENTRY_MISSING', 'preflight'))
            self.assertEqual(first['alert']['notification'], {'status': 'SENT_TO_TEST_SINK'})
            self.assertEqual(len(sink), 1); self.assertIn('2026-12-11-fri-1 stage=preflight reason=MAC_CONFIG_ENTRY_MISSING', sink[0])
            # Same slot again: no second alert, no overwrite.
            self.assertIsNone(stop(ROOT, state, friday, 'MAC_CONFIG_ENTRY_MISSING', runner=isolated_sink))
            self.assertEqual(len(sink), 1)
            marker = json.loads((state/'preflight/2026-12-11-fri-1.STOPPED.json').read_text())
            self.assertEqual(marker['key'], '2026-12-11-fri-1')
            wednesday = dt.datetime(2026, 12, 9, 7, 35, tzinfo=dt.timezone.utc)
            wed = stop(ROOT, state, wednesday, 'MAC_CONFIG_ENTRY_UNREADABLE', runner=isolated_sink)
            self.assertEqual((wed['key'], wed['alert']), ('2026-12-09-wed', {'coordination': 'APPENDED'}))
            self.assertEqual(len(sink), 1)
            lines = (state/'logs/session-coordination.md').read_text().splitlines()
            self.assertEqual(len(lines), 2)
            self.assertTrue(all(line.startswith('podcast:drive-feed STOPPED ') for line in lines))
            self.assertNotIn('NOT-A-SECRET-FIXTURE', (state/'logs/session-coordination.md').read_text() + json.dumps(marker))

if __name__=='__main__':unittest.main()
