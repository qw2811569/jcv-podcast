"""Real git-object installation and the actual rendered systemd start gates."""
import sys
sys.dont_write_bytecode = True
import datetime, hashlib, json, os, plistlib, runpy, shlex, shutil, subprocess, tempfile, time, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
FILES = ['podcast/tools/lib/workspace_roots.py', 'podcast/tools/lib/workspace-roots.mjs',
    'podcast/tools/lib/pinned-python.json', 'podcast/tools/lib/pinned_python.py',
    'podcast/tools/lib/pinned-python.mjs', 'podcast/tools/check-pinned-python-tls.py',
    'podcast/tools/lib/feed-status.py',
    'podcast/tools/lib/codex_refusal.py',
    'podcast/tools/lib/drive_api_uploader.py',
    'podcast/tools/drive-batch-receipt.py', 'podcast/tools/drive-batch-plan.mjs',
    'podcast/tools/lib/drive-session/bridge-local-config.mjs', 'podcast/tools/episode-types.json', 'podcast/tools/drive-cycle.py', 'podcast/tools/wait-drive-session.py',
    'podcast/tools/read-drive-formal-inputs.mjs', 'podcast/tools/prepare-drive-session.mjs',
    'podcast/tools/lib/drive-session/bridge-exec.mjs', 'podcast/tools/lib/drive-session/formal-reader.py',
    'podcast/tools/lib/drive-session/ig-patrol-reader.py',
    'podcast/tools/lib/card-registry-source.mjs',
    'podcast/tools/lib/tls-alert-hint.mjs',
    'podcast/tools/send-ops-alert.mjs', 'podcast/tools/lib/telegram-transport.mjs',
    'podcast/tools/lib/telegram-channel-config.mjs',
    'podcast/tools/lib/drive-session/card-materials.mjs',
    'podcast/tools/lib/drive-session/start-here-gaps.mjs',
    'podcast/tools/lib/research-mainline-statuses.mjs',
    'podcast/tools/lib/friday-release-route.mjs', 'podcast/tools/lib/workspace-roots.mjs',
    'podcast/tools/lib/drive-native-adapter.py', 'podcast/tools/lib/drive-session/readonly-apps-client.py',
    'podcast/tools/lib/market-closure.mjs', 'podcast/tools/lib/previous-friday.mjs', 'deploy/briefs/podcast-drive-feed.md',
    'podcast/tools/build-ambush-data.py',
    'podcast/tools/lib/shared_rules.py', 'podcast/tools/lib/shared-rules.json',
    'podcast/tools/lib/emergency-closures.json', 'podcast/tools/lib/emergency-closures.mjs',
    'podcast/tools/lib/calendar-date.mjs',
    'podcast/tools/lib/episode-artifacts.mjs',
    'podcast/tools/lib/sha256.mjs',
    'podcast/tools/lib/scorecard-window.mjs',
    'podcast/tools/lib/twse-holiday-schedule/holidaySchedule-2026.json',
    'podcast/tools/lib/twse-holiday-schedule/holidaySchedule-2027.json',
    'podcast/tools/strategy-brain/jcv_brain.py', 'podcast/tools/weekly_groups_official.py', 'podcast/tools/weekly-groups.py',
    'podcast/data/ordinary-share-rule.json',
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

    def _make_fake_python(self, directory, version='3.14.11', fail=False):
        shim = Path(directory) / f'fake-python-{version}'
        if fail:
            shim.write_text('#!/bin/sh\nexit 1\n', encoding='utf-8')
        else:
            shim.write_text(
                '#!/bin/sh\n'
                'if [ "$1" = "-I" ] && [ "$2" = "-c" ]; then\n'
                '  case "$3" in *version_info*) echo "' + version + '"; exit 0;; esac\n'
                'fi\n'
                f'exec {shlex.quote(sys.executable)} "$@"\n',
                encoding='utf-8',
            )
        shim.chmod(0o755)
        return shim

    def _copy_installer_repo(self, dest):
        repo = Path(dest) / 'inst-repo'
        for rel in (
            'deploy/install-drive-feed.py',
            'deploy/drive-feed-launchd-wrapper.py',
            'podcast/tools/lib/pinned_python.py',
            'podcast/tools/lib/pinned-python.json',
            'podcast/tools/lib/tls-alert-hint.mjs',
            'podcast/tools/send-ops-alert.mjs',
        ):
            target = repo / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes((ROOT / rel).read_bytes())
        return repo

    def test_mac_dry_run_and_release_hash_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            fake_py = self._make_fake_python(base, '3.14.11')
            installer = ROOT/'deploy/install-drive-feed.py'
            sha = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
            args = [sys.executable, str(installer), '--platform', 'macos', '--repository', str(ROOT),
                    '--release-sha', sha, '--unit-output', str(base/'agents'),
                    '--workspace-root', str(base/'workspace'), '--dry-run']
            cli_env = {**os.environ, 'HOME': str(base/'home'), 'PODCAST_PYTHON_BIN': str(fake_py)}
            result = subprocess.run(args, text=True, capture_output=True, check=True, env=cli_env)
            approved = '/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases'
            receipt = json.loads(result.stderr.splitlines()[-1])
            self.assertEqual(receipt['source_root'], approved + '/' + sha)
            for extra, code in [(['--releases-root', str(base/'releases')], 'MAC_RELEASES_ROOT_NOT_APPROVED'),
                                (['--releases-root', str(Path.home()/'.local/share/jcv-podcast/drive-feed/releases')], 'MAC_RELEASES_ROOT_NOT_APPROVED')]:
                refused = subprocess.run(args + extra, text=True, capture_output=True, env=cli_env)
                self.assertEqual(refused.returncode, 2); self.assertIn(code, refused.stderr)
            import pwd as _pwd
            agents = Path(_pwd.getpwuid(os.getuid()).pw_dir)/'Library/LaunchAgents'
            for unit in ([], ['--unit-output', str(agents)], ['--unit-output', 'relative/dir']):
                command = [a for a in args if a not in ('--unit-output', str(base/'agents'))] + unit
                refused = subprocess.run(command, text=True, capture_output=True, env=cli_env)
                self.assertEqual(refused.returncode, 2); self.assertIn('MAC_UNIT_OUTPUT_MUST_BE_ISOLATED', refused.stderr)
            self.assertIn('MAC_TELEGRAM_CHANNEL_NOT_CONFIGURED', result.stderr)
            self.assertEqual(json.loads(result.stderr.splitlines()[-1])['config_entry'], 'MAC_CONFIG_ENTRY_MISSING')
            self.assertEqual([p.name for p in base.iterdir()], [fake_py.name])
            canonical = str(base/'home/.config/jcv/portfolio-dashboard/portfolio-runtime.env')
            explicit = subprocess.run(args + ['--env-file', canonical], text=True, capture_output=True, env=cli_env)
            self.assertEqual((explicit.returncode, explicit.stdout), (0, result.stdout))
            for other in (str(base/'config-path'), str(base/'home/app/test/.env.local'),
                          '/Volumes/JCV-Projects/runtime-config/portfolio-dashboard/portfolio-runtime.env'):
                refused = subprocess.run(args + ['--env-file', other], text=True, capture_output=True, env=cli_env)
                self.assertEqual(refused.returncode, 2)
                self.assertIn('MAC_CONFIG_ENTRY_NOT_CANONICAL', refused.stderr)
            self.assertEqual([p.name for p in base.iterdir()], [fake_py.name])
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
            # Directory identities come from the trusted installer at real install; a dry run is pending.
            self.assertEqual((agent['ProgramArguments'][7], receipt['directory_pins']), ('PENDING_HA_INSTALL',) * 2)
            self.assertEqual(agent['EnvironmentVariables']['PODCAST_WORKSPACE_ROOT'], str(base/'workspace'))
            self.assertEqual(agent['EnvironmentVariables']['PODCAST_ENV_FILE'], canonical)
            wrapper = {'__name__': 'wrapper'}
            exec(agent['ProgramArguments'][3], wrapper)
            self.assertEqual(wrapper['MAX_SECONDS'], 22500)
            taipei = datetime.timezone(datetime.timedelta(hours=8))
            for day, hour, minute in [(25, 15, 35), (27, 15, 35), (27, 18, 40)]:
                self.assertTrue(wrapper['on_schedule'](datetime.datetime(2026, 11, day, hour, minute, tzinfo=taipei)))
                self.assertFalse(wrapper['on_schedule'](datetime.datetime(2026, 11, day, hour, minute+1, tzinfo=taipei)))
            self.assertFalse(wrapper['on_schedule'](datetime.datetime(2026, 11, 27, 17, 20, tzinfo=taipei)))
            self.assertFalse(wrapper['on_schedule'](datetime.datetime(2026, 11, 25, 17, 20, tzinfo=taipei)))
            self.assertNotIn((4, 17, 20), wrapper['SLOT_KEYS'])
            self.assertEqual(wrapper['SLOT_KEYS'], {
                (2, 15, 35): ('wed', None), (4, 15, 35): ('fri', 1), (4, 18, 40): ('fri', 2),
            })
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

    def test_pinned_python_missing_unrunnable_wrong_version_and_lazy_read(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            inst_repo = self._copy_installer_repo(base)
            installer = inst_repo / 'deploy/install-drive-feed.py'
            alert_log = base / 'alerts.log'
            fake_node = base / 'fake-node.sh'
            fake_node.write_text(f'#!/bin/sh\nprintf "%s\\n" "$*" >> "{alert_log}"\nexit 0\n', encoding='utf-8')
            fake_node.chmod(0o755)
            old_plist_dir = base / 'agents'
            old_plist_dir.mkdir()
            old_plist = old_plist_dir / 'jcv-podcast-drive-feed.plist'
            old_bytes = b'<plist>OLD-9999</plist>\n'
            old_plist.write_bytes(old_bytes)
            sha = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
            home = base / 'home'
            entry = home / runpy.run_path(str(installer))['MAC_CONFIG_ENTRY']
            entry.parent.mkdir(mode=0o700, parents=True)
            entry.touch(mode=0o600)
            clone = base / 'clone'
            releases = clone / '.host-runtime/share/jcv-podcast/drive-feed/releases'
            subprocess.run(['git', 'init', '-q', str(clone)], check=True)
            objects = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse',
                                                '--path-format=absolute', '--git-path', 'objects'])
            (clone / '.git/objects/info/alternates').write_bytes(objects)
            # Exercise main and the real writer. Only the account home and approved root are isolated.
            driver = """
import functools, pwd, runpy, sys, types
from pathlib import Path
sys.argv = sys.argv[1:]
root = Path(sys.argv.pop(1))
pwd.getpwuid = lambda uid: types.SimpleNamespace(pw_dir=str(Path.home()))
main = runpy.run_path(sys.argv[0])['main']
g = main.__globals__
g['MAC_RELEASES_ROOT'] = root
g['materialize'] = functools.partial(g['materialize'], approved_releases_root=root)
sys.exit(main())
"""
            base_args = [
                sys.executable, '-I', '-c', driver, str(installer), str(releases),
                '--platform', 'macos', '--repository', str(clone),
                '--release-sha', sha, '--unit-output', str(old_plist_dir),
                '--workspace-root', str(base / 'workspace'),
            ]
            # Reject retired third source (--python CLI flag).
            flag_res = subprocess.run(base_args + ['--python', sys.executable], text=True, capture_output=True)
            self.assertEqual(flag_res.returncode, 2)
            self.assertEqual(old_plist.read_bytes(), old_bytes)

            clean_env = {
                k: v for k, v in os.environ.items()
                if k not in ('PODCAST_PYTHON_BIN', 'PODCAST_DISABLE_TELEGRAM_ALERT', 'PODCAST_NODE_BIN')
            }
            clean_env.update(HOME=str(base / 'home'), PODCAST_NODE_BIN=str(fake_node))
            missing_py = base / 'missing-python3.14'
            non_exec = base / 'not-executable'
            non_exec.touch(mode=0o600)
            (base / 'bad').mkdir()
            unrunnable_py = self._make_fake_python(base / 'bad', '3.14.11', fail=True)
            wrong_ver_py = self._make_fake_python(base, '3.14.5')
            for label, override, want_code in (
                ('missing', str(missing_py), 'PINNED_PYTHON_MISSING'),
                ('non_exec', str(non_exec), 'PINNED_PYTHON_MISSING'),
                ('unrunnable', str(unrunnable_py), 'PINNED_PYTHON_UNRUNNABLE'),
                ('wrong_version', str(wrong_ver_py), 'PINNED_PYTHON_VERSION_MISMATCH'),
            ):
                for disabled in (False, True):
                    with self.subTest(case=label, disabled=disabled):
                        alert_log.unlink(missing_ok=True)
                        env = {**clean_env, 'PODCAST_PYTHON_BIN': override}
                        if disabled:
                            env['PODCAST_DISABLE_TELEGRAM_ALERT'] = '1'
                        res = subprocess.run(base_args, text=True, capture_output=True, env=env)
                        self.assertEqual(res.returncode, 2, res.stdout + res.stderr)
                        self.assertIn(want_code, res.stderr)
                        self.assertEqual(old_plist.read_bytes(), old_bytes)
                        calls = alert_log.read_text(encoding='utf-8').splitlines() if alert_log.exists() else []
                        self.assertEqual(len(calls), 0, calls)

            # Corrupt/delete pinned-python.json -> the release engine owns notifications.
            cfg_path = inst_repo / 'podcast/tools/lib/pinned-python.json'
            cfg_path.unlink()
            for disabled in (False, True):
                alert_log.unlink(missing_ok=True)
                env = dict(clean_env)
                if disabled:
                    env['PODCAST_DISABLE_TELEGRAM_ALERT'] = '1'
                res = subprocess.run(base_args, text=True, capture_output=True, env=env)
                self.assertEqual(res.returncode, 2)
                self.assertIn('PINNED_PYTHON_MISSING', res.stderr)
                self.assertEqual(old_plist.read_bytes(), old_bytes)
                calls = alert_log.read_text(encoding='utf-8').splitlines() if alert_log.exists() else []
                self.assertEqual(len(calls), 0, calls)

            self.assertFalse(releases.exists())
            self.assertEqual(list(old_plist_dir.iterdir()), [old_plist])
            # Lazy read: with PODCAST_PYTHON_BIN pointing to valid 3.14.11 shim, missing json still succeeds (0 alerts).
            alert_log.unlink(missing_ok=True)
            good_py = self._make_fake_python(base, '3.14.11')
            new_dir = base / 'candidates'
            base_args[base_args.index('--unit-output') + 1] = str(new_dir)
            ok_res = subprocess.run(base_args, text=True, capture_output=True, env={**clean_env, 'PODCAST_PYTHON_BIN': str(good_py)})
            self.assertEqual(ok_res.returncode, 0, ok_res.stderr)
            self.assertEqual(json.loads(ok_res.stdout)['status'], 'PREPARED_ONLY')
            self.assertTrue((releases / sha / 'SHA256SUMS').is_file())
            self.assertEqual(plistlib.loads((new_dir / old_plist.name).read_bytes())['ProgramArguments'][0], str(good_py))
            self.assertEqual(old_plist.read_bytes(), old_bytes)
            self.assertFalse(alert_log.exists())

    def test_pins_committed_bytes_survive_checkout_deletion_and_start_gate_rejects_drift(self):
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp); repo=base/'checkout'; repo.mkdir()
            fake_py = self._make_fake_python(base, '3.14.11')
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
            dirty = subprocess.run(mac_cmd, capture_output=True, text=True, env={**os.environ, 'HOME': str(base/'home'), 'PODCAST_PYTHON_BIN': str(fake_py)})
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
            brain=pinned/'podcast/tools/strategy-brain/jcv_brain.py'
            self.assertEqual(hashlib.sha256(brain.read_bytes()).hexdigest(),'9daed0a1250be39f6803b06c94c22752a362edb627248fb885b7f4f8028bbab1')
            current=base/'current'; current.symlink_to(pinned)
            wgo_help=subprocess.run([sys.executable,'-I',str(current/'podcast/tools/weekly_groups_official.py'),'--help'],
                capture_output=True,text=True)
            self.assertEqual(wgo_help.returncode,0,wgo_help.stderr)
            wg_help=subprocess.run([sys.executable,'-I',str(current/'podcast/tools/weekly-groups.py'),'--help'],
                capture_output=True,text=True)
            self.assertEqual(wg_help.returncode,0,wg_help.stderr)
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
                self.assertEqual({k: ok[k] for k in ('status', 'path', 'physical', 'metadata', 'filesystem', 'acl', 'open')},
                                 {'status': 'OK', 'path': 'CANONICAL', 'physical': 'MATCH', 'metadata': 'OK',
                                  'filesystem': 'HOME_VOLUME', 'acl': 'NONE', 'open': 'OPENED'})
                # ACL is checked on the file and every directory between the home and it.
                self.assertEqual(set(ok['acl_chain']), {'.config', '.config/jcv', '.config/jcv/portfolio-dashboard',
                                                        '.config/jcv/portfolio-dashboard/portfolio-runtime.env'})
                native_acl = wrapper['config_acl']
                parent_acl = lambda path: 'PRESENT' if path == home/'.config/jcv' else native_acl(path)
                with patch.dict(native_acl.__globals__, {'config_acl': parent_acl}):
                    r = report(env); self.assertEqual((r['status'], r['acl_chain']['.config/jcv']), ('MAC_CONFIG_ENTRY_ACL_PRESENT', 'PRESENT'))
                native_ismount = os.path.ismount
                with patch.object(os.path, 'ismount', lambda path: Path(path) == home/'.config/jcv' or native_ismount(path)):
                    r = report(env); self.assertEqual((r['status'], r['filesystem']), ('MAC_CONFIG_ENTRY_NOT_HOME_VOLUME',) * 2)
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
                self.assertEqual(wrapper['main'](missing, '0'*64, base/'no-state', 'PENDING_HA_INSTALL', '--probe-config'), 0)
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
            fake_py = base / 'fake-python-3.14.11'
            fake_py.write_text('#!/bin/sh\nif [ "$1" = "-I" ] && [ "$2" = "-c" ]; then\n  case "$3" in *version_info*) echo "3.14.11"; exit 0;; esac\nfi\nexec ' + shlex.quote(sys.executable) + ' "$@"\n', encoding='utf-8')
            fake_py.chmod(0o755)
            mac = dict(home=home, python=fake_py, runtime_path='/usr/bin:/bin',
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
            entry.chmod(0o600)
            clone = base/'Volumes/JCV-Projects/runtime/jcv-podcast'
            releases = clone/'.host-runtime/share/jcv-podcast/drive-feed/releases'
            # The formal clone is installed by HA first; the installer never pre-creates it.
            with self.assertRaisesRegex(ValueError, 'MAC_FORMAL_CLONE_MISSING'):
                installer['materialize'](ROOT, sha, releases, base/'agents', mac=mac, approved_releases_root=releases)
            self.assertFalse(clone.exists())
            clone.mkdir(parents=True)
            result = installer['materialize'](ROOT, sha, releases, base/'agents', mac=mac, approved_releases_root=releases)
            pins = f'release={(releases/sha).lstat().st_ino},clone={clone.lstat().st_ino}'
            agent = plistlib.loads((base/'agents/jcv-podcast-drive-feed.plist').read_bytes())
            self.assertEqual((result['directory_pins'], agent['ProgramArguments'][7]), (pins, pins))

    def fixture_clone(self, base):
        volume = base/'Volumes/JCV-Projects'; clone = volume/'runtime/jcv-podcast'; root = clone/'podcast'
        root.mkdir(parents=True)
        subprocess.run(['git', 'init', '-q', str(clone)], check=True,
                       env={'PATH': '/usr/bin:/bin', 'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_CONFIG_NOSYSTEM': '1', 'HOME': str(base)})
        for p in (volume, volume/'runtime', clone, root): p.chmod(0o755)
        return volume, clone, root

    def gate_fixture(self, base, home):
        """Fixture volume/clone/release plus an allowlist; returns wrapper globals rebound to it.
        TEST-ONLY: the volume, its diskutil plist and ioreg are stand-ins; lstat/realpath are real."""
        import uuid
        volume = base/'Volumes/JCV-Projects'; clone = volume/'runtime/jcv-podcast'
        releases = clone/'.host-runtime/share/jcv-podcast/drive-feed/releases'; release = releases/('c'*40)
        release.mkdir(parents=True); (clone/'podcast').mkdir()
        host, vol = uuid.UUID(int=7), uuid.UUID(int=8)
        allow = home/'.config/jcv-podcast/dev-hosts.json'; allow.parent.mkdir(parents=True, exist_ok=True)
        allow.write_text(json.dumps({'mac_io_platform_uuids': [str(host)]})); allow.chmod(0o600)
        wrapper = runpy.run_path(str(ROOT/'deploy/drive-feed-launchd-wrapper.py'))
        g = wrapper['trust_gate'].__globals__
        native_output, native_mount = subprocess.check_output, os.path.ismount
        state = {'uuid': vol, 'ioreg': host, 'mount': True, 'file_mounts': {}, 'df_fails': False}
        def output(command, **kwargs):
            if command[0] == g['DISKUTIL']:
                mount = command[-1]
                if mount != str(volume):
                    return plistlib.dumps({'MountPoint': mount, 'FilesystemType': 'apfs', 'VolumeUUID': str(uuid.UUID(int=55))})
                return plistlib.dumps({'MountPoint': str(volume), 'FilesystemType': 'apfs',
                                       'GlobalPermissionsEnabled': False, 'VolumeUUID': str(state['uuid'])})
            if command[0] == g['DF']:
                # TEST-ONLY volume answer for each file (real df on the native chain run).
                if state['df_fails']: raise subprocess.CalledProcessError(1, command)
                rows = [f'/dev/fixture 100 1 99 1% {state["file_mounts"].get(path, str(volume))}' for path in command[2:]]
                return 'Filesystem 512-blocks Used Available Capacity Mounted on\n' + '\n'.join(rows) + '\n'
            if command[0] == g['IOREG']:
                return f'"IOPlatformUUID" = "{state["ioreg"]}"\n'
            if sys.platform != 'darwin' and command[:2] == ['/bin/ls', '-ld']:
                return native_output(command, **kwargs)
            return native_output(command, **kwargs)
        g.update(MAC_FORMAL_VOLUME=volume, MAC_FORMAL_CLONE=clone, MAC_RELEASES_ROOT=releases,
                 MAC_FORMAL_VOLUME_UUID_SHA256=hashlib.sha256(vol.bytes).hexdigest())
        from unittest.mock import patch
        patches = [patch.object(subprocess, 'check_output', output),
                   patch.object(os.path, 'ismount', lambda p: (state['mount'] and Path(p) == volume) or native_mount(p))]
        pins = f'release={release.lstat().st_ino},clone={clone.lstat().st_ino}'
        return wrapper, g, patches, state, volume, clone, release, pins

    def test_trust_gate_runs_before_any_ssd_code(self):
        import contextlib, uuid
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            wrapper, g, patches, state, volume, clone, release, pins = self.gate_fixture(base, home)
            with self.patches(home), contextlib.ExitStack() as stack:
                for item in patches: stack.enter_context(item)
                self.assertEqual(g['trust_gate'](release, pins), ({'release': release.lstat().st_ino, 'clone': clone.lstat().st_ino}, volume.lstat().st_dev))
                def expect(code, raw=pins, target=release):
                    with self.assertRaisesRegex(ValueError, '^' + code + '$'): g['trust_gate'](target, raw)
                expect('TRUSTED_DIRECTORY_PIN_PENDING', 'PENDING_HA_INSTALL')
                expect('TRUSTED_DIRECTORY_PIN_INVALID', 'release=1')
                expect('TRUSTED_DIRECTORY_PIN_MISMATCH', f'release={release.lstat().st_ino},clone={clone.lstat().st_ino + 1}')
                state['ioreg'] = uuid.UUID(int=99); expect('TRUSTED_HOST_REQUIRED'); state['ioreg'] = uuid.UUID(int=7)
                state['uuid'] = uuid.UUID(int=98); expect('TRUSTED_VOLUME_MISMATCH'); state['uuid'] = uuid.UUID(int=8)
                state['mount'] = False; expect('TRUSTED_VOLUME_NOT_MOUNTED'); state['mount'] = True
                moved = release.with_name('d'*40); release.rename(moved); release.symlink_to(moved)
                expect('TRUSTED_PATH_REDIRECTED'); release.unlink(); moved.rename(release)
                expect('TRUSTED_DIRECTORY_MISSING', target=release.with_name('e'*40))
                # A same-named replacement release directory has another identity.
                release.rename(release.with_name('f'*40)); release.mkdir()
                expect('TRUSTED_DIRECTORY_PIN_MISMATCH')

    def test_normal_entry_stops_at_the_gate_without_executing_release_code(self):
        """run_feed (normal scheduled entry, not a probe): an untrusted volume never loads the
        release; a config refusal after trust and SUMS uses the verified release's STOP path."""
        import contextlib, datetime as dt, uuid
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            wrapper, g, patches, state, volume, clone, release, pins = self.gate_fixture(base, home)
            # Release content that would prove execution if anything loaded it.
            trap = release/'podcast/tools/drive-cycle.py'; trap.parent.mkdir(parents=True)
            trap.write_text('raise SystemExit("RELEASE_CODE_EXECUTED")\n')
            sums = release/'SHA256SUMS'; sums.write_text(hashlib.sha256(trap.read_bytes()).hexdigest() + '  podcast/tools/drive-cycle.py\n')
            pin = hashlib.sha256(sums.read_bytes()).hexdigest()
            st = home/'.local/state/jcv-podcast/drive-feed'; (st/'logs').mkdir(parents=True); (st/'cutover.json').write_text('{"schema":"drive-feed-cutover/v1"}')
            friday = dt.datetime(2026, 12, 11, 7, 35, tzinfo=dt.timezone.utc)
            class Clock(dt.datetime):
                @classmethod
                def now(cls, tz=None): return friday.astimezone(tz)
            g['dt'] = type('DT', (), {'datetime': Clock, 'timezone': dt.timezone, 'timedelta': dt.timedelta})
            loaded, executed = [], []
            env = {'HOME': str(home), 'PODCAST_ENV_FILE': str(entry), 'PATH': '/usr/bin:/bin', 'TZ': 'Asia/Taipei',
                   'PODCAST_WORKSPACE_ROOT': str(base/'ws'), 'NODE_OPTIONS': '', 'JCV_DRIVE_FEED_RUN_ID': 'x'}
            with self.patches(home), contextlib.ExitStack() as stack:
                for item in patches: stack.enter_context(item)
                stack.enter_context(patch.dict(os.environ, env, clear=True))
                stack.enter_context(patch.object(runpy, 'run_path', lambda *a, **k: loaded.append(a) or (_ for _ in ()).throw(AssertionError('loaded'))))
                stack.enter_context(patch.object(os, 'execve', lambda *a: executed.append(a)))
                state['uuid'] = uuid.UUID(int=98)  # not the approved volume
                self.assertEqual(g['run_feed'](release, pin, st, pins), 1)
                self.assertEqual((loaded, executed), ([], []))
                stop = json.loads((st/'preflight/2026-12-11-fri-1.STOPPED.json').read_text())
                self.assertEqual((stop['reason'], stop['notification']), ('TRUSTED_VOLUME_MISMATCH', 'NOT_APPLICABLE'))
                # Trusted volume, valid SUMS, then a missing config entry on the 18:40 slot: the verified
                # release's existing Friday STOP is used (here through an isolated sink).
                state['uuid'] = uuid.UUID(int=8); entry.unlink()
                friday = dt.datetime(2026, 12, 11, 10, 40, tzinfo=dt.timezone.utc)
                sink = []
                def verified_release_alert(path, run_name=None):
                    loaded.append(path)
                    return {'alert_friday_stop': lambda result, **kw: sink.append((result, kw['coordination'])) or {'notification': {'status': 'TEST_SINK'}}}
                stack.enter_context(patch.object(runpy, 'run_path', verified_release_alert))
                self.assertEqual(g['run_feed'](release, pin, st, pins), 1)
                self.assertEqual((loaded, executed), ([str(trap)], []))
                self.assertEqual(sink[0][0]['reason'], 'MAC_CONFIG_ENTRY_MISSING')
                alert = json.loads((st/'preflight/2026-12-11-fri-2.alert.json').read_text())
                self.assertEqual(alert['outcome'], 'ATTEMPTED_RECEIPT')
                # Trusted, config OK: exec of the verified release with the HA directory pin handed down.
                entry.write_bytes(b'NOT-A-SECRET-FIXTURE'); entry.chmod(0o600)
                cwd = os.getcwd()
                try: self.assertIsNone(g['run_feed'](release, pin, st, pins))
                finally: os.chdir(cwd)
                self.assertEqual(executed[0][2]['JCV_FEED_FORMAL_DIRECTORY_PIN'], f'clone={clone.lstat().st_ino}')

    def release_files(self, release):
        files = {'podcast/tools/drive-cycle.py': b'raise SystemExit("RELEASE_CODE_EXECUTED")\n',
                 'podcast/tools/lib/feed-status.py': b'# loaded by drive-cycle\n'}
        for rel, raw in files.items():
            (release/rel).parent.mkdir(parents=True, exist_ok=True); (release/rel).write_bytes(raw)
        sums = release/'SHA256SUMS'
        sums.write_text(''.join(hashlib.sha256(raw).hexdigest() + '  ' + rel + '\n' for rel, raw in sorted(files.items())))
        return hashlib.sha256(sums.read_bytes()).hexdigest()

    def test_every_release_file_is_inside_the_pinned_root_and_on_the_approved_volume(self):
        """R4 B2: realpath inside the pinned release root, regular, same device, hashed from the
        opened descriptor, and the volume actually holding each file has the HA UUID."""
        import contextlib, uuid
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            wrapper, g, patches, state, volume, clone, release, pins = self.gate_fixture(base, home)
            pin = self.release_files(release)
            target = release/'podcast/tools/drive-cycle.py'
            with self.patches(home), contextlib.ExitStack() as stack:
                for item in patches: stack.enter_context(item)
                _, device = g['trust_gate'](release, pins)
                verified = g['verify_release_on_volume'](release, pin, device)
                self.assertEqual(set(verified), {'podcast/tools/drive-cycle.py', 'podcast/tools/lib/feed-status.py'})
                self.assertEqual(g['recheck_entry']('podcast/tools/drive-cycle.py', verified, device), target)
                def expect(code, fn=lambda: g['verify_release_on_volume'](release, pin, device)):
                    with self.assertRaisesRegex(ValueError, '^' + code + '$'): fn()
                # The file actually lives on another mount (df) -> refused before anything runs.
                state['file_mounts'] = {str(target): '/System/Volumes/Data'}; expect('RELEASE_FILE_VOLUME_MISMATCH'); state['file_mounts'] = {}
                state['df_fails'] = True; expect('RELEASE_FILE_VOLUME_UNVERIFIABLE'); state['df_fails'] = False
                state['uuid'] = uuid.UUID(int=98); expect('RELEASE_FILE_VOLUME_MISMATCH'); state['uuid'] = uuid.UUID(int=8)
                expect('RELEASE_FILE_VOLUME_MISMATCH', lambda: g['verify_release_on_volume'](release, pin, device + 1))
                # realpath outside the root (same bytes elsewhere) and an in-root redirect.
                raw = target.read_bytes(); outside = base/'outside.py'; outside.write_bytes(raw)
                target.unlink(); target.symlink_to(outside); expect('RELEASE_PATH_ESCAPES_ROOT')
                target.unlink(); (release/'alias.py').write_bytes(raw); target.symlink_to(release/'alias.py'); expect('RELEASE_PATH_ESCAPES_ROOT')
                target.unlink(); target.write_bytes(raw)
                # Same bytes, replaced after verification: the entry recheck refuses before running.
                verified = g['verify_release_on_volume'](release, pin, device)
                # New inode allocated while the old one still exists, then swapped in (rename).
                swap = release/'podcast/tools/.swap'; swap.write_bytes(raw); os.replace(swap, target)
                expect('RELEASE_ENTRY_CHANGED', lambda: g['recheck_entry']('podcast/tools/drive-cycle.py', verified, device))
                (release/'SHA256SUMS').write_text(hashlib.sha256(raw).hexdigest() + '  ../outside.py\n')
                expect('RELEASE_SUMS_MISMATCH')

    def test_both_start_paths_refuse_unverified_release_files_without_loading_them(self):
        import contextlib, datetime as dt
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            wrapper, g, patches, state, volume, clone, release, pins = self.gate_fixture(base, home)
            pin = self.release_files(release)
            target = release/'podcast/tools/drive-cycle.py'
            st = home/'.local/state/jcv-podcast/drive-feed'; (st/'logs').mkdir(parents=True); (st/'cutover.json').write_text('{"schema":"drive-feed-cutover/v1"}')
            when = [dt.datetime(2026, 12, 11, 7, 35, tzinfo=dt.timezone.utc)]
            class Clock(dt.datetime):
                @classmethod
                def now(cls, tz=None): return when[0].astimezone(tz)
            g['dt'] = type('DT', (), {'datetime': Clock, 'timezone': dt.timezone, 'timedelta': dt.timedelta})
            loaded, executed = [], []
            env = {'HOME': str(home), 'PODCAST_ENV_FILE': str(entry), 'PATH': '/usr/bin:/bin', 'TZ': 'Asia/Taipei',
                   'PODCAST_WORKSPACE_ROOT': str(base/'ws'), 'NODE_OPTIONS': '', 'JCV_DRIVE_FEED_RUN_ID': 'x'}
            with self.patches(home), contextlib.ExitStack() as stack:
                for item in patches: stack.enter_context(item)
                stack.enter_context(patch.dict(os.environ, env, clear=True))
                stack.enter_context(patch.object(runpy, 'run_path', lambda path, **k: loaded.append(path) or {'alert_friday_stop': lambda r, **kw: {'notification': {'status': 'TEST_SINK'}}}))
                stack.enter_context(patch.object(os, 'execve', lambda *a: executed.append(a)))
                # Normal path: the entry file sits on another volume -> STOP, nothing loaded or executed.
                state['file_mounts'] = {str(target): '/System/Volumes/Data'}
                self.assertEqual(g['run_feed'](release, pin, st, pins), 1)
                self.assertEqual((loaded, executed), ([], []))
                self.assertEqual(json.loads((st/'preflight/2026-12-11-fri-1.STOPPED.json').read_text())['reason'], 'RELEASE_FILE_VOLUME_MISMATCH')
                state['file_mounts'] = {}
                # Friday config refusal: the entry is swapped after verification -> the alert path does not
                # load it and does not fall into another branch that would.
                entry.unlink(); when[0] = dt.datetime(2026, 12, 11, 10, 40, tzinfo=dt.timezone.utc)
                native_recheck = g['recheck_entry']
                def swapped(rel, verified, device):
                    swap = target.with_name('.swap'); swap.write_bytes(target.read_bytes()); os.replace(swap, target)
                    return native_recheck(rel, verified, device)
                g['recheck_entry'] = swapped
                self.assertEqual(g['run_feed'](release, pin, st, pins), 1)
                g['recheck_entry'] = native_recheck
                self.assertEqual((loaded, executed), ([], []))
                alert = json.loads((st/'preflight/2026-12-11-fri-2.alert.json').read_text())
                self.assertEqual((alert['outcome'], alert['reason']), ('NOT_SENT_ENTRY_UNVERIFIED', 'RELEASE_ENTRY_CHANGED'))
                # Everything verified: the plist-pinned interpreter runs the verified entry path.
                entry.write_bytes(b'NOT-A-SECRET-FIXTURE'); entry.chmod(0o600)
                when[0] = dt.datetime(2026, 12, 9, 7, 35, tzinfo=dt.timezone.utc)
                cwd = os.getcwd()
                try: self.assertIsNone(g['run_feed'](release, pin, st, pins))
                finally: os.chdir(cwd)
                self.assertEqual(executed[0][1][:3], [sys.executable, '-I', str(target)])
                self.assertEqual(executed[0][0], sys.executable)
                self.assertNotIn('--mainline-only', executed[0][1])
                when[0] = dt.datetime(2026, 12, 11, 9, 20, tzinfo=dt.timezone.utc)
                self.assertEqual(g['run_feed'](release, pin, st, pins), 0)
                self.assertEqual(len(executed), 1)
                when[0] = dt.datetime(2026, 12, 11, 10, 40, tzinfo=dt.timezone.utc)
                try: self.assertIsNone(g['run_feed'](release, pin, st, pins))
                finally: os.chdir(cwd)
                self.assertEqual(executed[1][1][:3], [sys.executable, '-I', str(target)])
                self.assertNotIn('--mainline-only', executed[1][1])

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

    def test_preflight_stop_is_atomic_deduplicated_and_never_claims_an_unknown_alert(self):
        import datetime as dt
        wrapper = runpy.run_path(str(ROOT/'deploy/drive-feed-launchd-wrapper.py'))
        g = wrapper['preflight_stop'].__globals__
        # The verified-entry record for the worktree's drive-cycle (TEST-ONLY volume answer for df).
        cycle = ROOT/'podcast/tools/drive-cycle.py'; info = cycle.stat()
        verified = {'podcast/tools/drive-cycle.py': (cycle, hashlib.sha256(cycle.read_bytes()).hexdigest(), (info.st_dev, info.st_ino))}
        g['file_mounts'] = lambda paths: [str(g['MAC_FORMAL_VOLUME'])] * len(paths)
        import functools
        stop = functools.partial(wrapper['preflight_stop'], verified=verified, device=info.st_dev)
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve(); home, entry = self.home(base)
            g['MAC_FORMAL_CLONE'] = base/'clone'
            podcast = g['MAC_FORMAL_CLONE']/'podcast'
            podcast.mkdir(mode=0o700, parents=True)
            state = base/'state'; (state/'logs').mkdir(parents=True)
            sink = []
            def isolated_sink(command, **kwargs):
                self.assertEqual(command[-2], str(podcast))
                sink.append(command[-1])  # the de-identified body; never a real channel
                return subprocess.CompletedProcess(command, 0, stdout='{"action":"sent"}', stderr='')
            friday = dt.datetime(2026, 12, 11, 7, 35, tzinfo=dt.timezone.utc)   # Fri 15:35 Taipei
            first = stop(ROOT, state, friday, 'MAC_CONFIG_ENTRY_MISSING', runner=isolated_sink)
            self.assertEqual((first['key'], first['reason'], first['stage']), ('2026-12-11-fri-1', 'MAC_CONFIG_ENTRY_MISSING', 'preflight'))
            self.assertEqual(sink, ['unknown 2026-12-11-fri-1 reason=MAC_CONFIG_ENTRY_MISSING'])
            self.assertEqual(json.loads((state/'preflight/2026-12-11-fri-1.alert.json').read_text())['outcome'], 'ATTEMPTED_RECEIPT')
            self.assertIsNone(stop(ROOT, state, friday, 'MAC_CONFIG_ENTRY_MISSING', runner=isolated_sink))
            self.assertEqual(len(sink), 1)
            # Interruption after the STOP is published and before the alert outcome: the STOP record is
            # complete (never empty), the alert stays UNKNOWN and the slot never alerts again.
            late = dt.datetime(2026, 12, 11, 10, 40, tzinfo=dt.timezone.utc)
            def interrupted(command, **kwargs): raise KeyboardInterrupt
            with self.assertRaises(KeyboardInterrupt):
                stop(ROOT, state, late, 'MAC_CONFIG_ENTRY_UNREADABLE', runner=interrupted)
            record = json.loads((state/'preflight/2026-12-11-fri-2.STOPPED.json').read_text())
            self.assertEqual((record['status'], record['notification'], record['reason']), ('STOPPED', 'PENDING', 'MAC_CONFIG_ENTRY_UNREADABLE'))
            self.assertFalse((state/'preflight/2026-12-11-fri-2.alert.json').exists())
            err = __import__('io').StringIO()
            with __import__('contextlib').redirect_stderr(err):
                self.assertIsNone(stop(ROOT, state, late, 'MAC_CONFIG_ENTRY_UNREADABLE', runner=isolated_sink))
            self.assertEqual(json.loads(err.getvalue())['notification'], 'UNKNOWN')
            self.assertEqual(len(sink), 1)
            self.assertEqual([p.name for p in (state/'preflight').iterdir() if p.name.startswith('.')], [])
            # Without a verified entry the Friday alert path never loads release code.
            unverified = wrapper['preflight_stop'](ROOT, state, dt.datetime(2026, 12, 18, 7, 35, tzinfo=dt.timezone.utc),
                                                    'MAC_CONFIG_ENTRY_MISSING', runner=isolated_sink)
            self.assertEqual(len(sink), 1)
            self.assertEqual(json.loads((state/'preflight/2026-12-18-fri-1.alert.json').read_text())['outcome'], 'NOT_SENT_ENTRY_UNVERIFIED')
            wednesday = dt.datetime(2026, 12, 9, 7, 35, tzinfo=dt.timezone.utc)
            wed = stop(ROOT, state, wednesday, 'MAC_CONFIG_ENTRY_UNREADABLE', runner=isolated_sink)
            self.assertEqual((wed['key'], wed['alert']['notification']), ('2026-12-09-wed', {'action': 'sent'}))
            self.assertIsNone(stop(ROOT, state, wednesday, 'MAC_CONFIG_ENTRY_UNREADABLE', runner=isolated_sink))
            self.assertEqual(len(sink), 2)
            self.assertEqual(sink[1], 'unknown 2026-12-09-wed reason=MAC_CONFIG_ENTRY_UNREADABLE')
            text = (state/'logs/session-coordination.md').read_text()
            self.assertTrue(all(line.startswith('podcast:drive-feed STOPPED ') for line in text.splitlines()))
            self.assertNotIn('NOT-A-SECRET-FIXTURE', text)

if __name__=='__main__':unittest.main()
