#!/usr/bin/env python3
"""JP-105 offline drill: rebuild the OLD sealed v9 package from Git (#191 914b51c9) and reproduce the 2026-11-28
failure on a fake HOME, then run the NEW package beside that kept ROLLBACK_FAILED attempt.

Real: both controllers, closure, sealed archives, atomic writes, flock locks, Node lane gates and receiver verify.
Synthetic: systemd (fixture rows shaped like the 06:55 readback), hostname/metadata, host config, the nine receipt
contents and modes (only presence/type is known). No production access, no production data, nothing in Git.

  python3 deploy/prod-controller/simulate_jp105.py <out dir inside this work tree>
Prints one JSON summary; writes receipts under <out dir>/receipts.
"""
import sys
sys.dont_write_bytecode = True
import contextlib, fcntl, hashlib, importlib, io, json, os, pathlib, shutil, subprocess, time
P = pathlib.Path
HERE = P(__file__).resolve().parent
OLD_COMMIT = '914b51c9e97a26b297ee0e67742cdcd927497671'
OLD_SEAL = '88d2ddaca5438c8eb2050e0112f9d0d023191fd604e93b9aec2ce51d086db09e'
# PACKAGE-SHA256SUMS of the delivered old package (c4ea4766...a74a1b9f), controller/ entries.
OLD_ARTIFACTS = {
    'baseline-runtime.tar.gz': '0dfef8f4b3bcea7735e1a0dc30d4b81f07f2381d3e9f616cfbc39fc823d86000',
    'closure.py': '8ebdcf213fba5ea71aebe301190fc41d4f0b13b440c40fedc41a134271f1575d',
    'controller.py': '7eea225ad73eea24b2420b91262ca168565b0fd6746b1b22d98d343e8436f6f4',
    'runtime-external-inputs.json': '9b79449942f1f4bb61536cf9d011c653396ca4c881cdfa20ccc94d9278f10eed',
    'runtime.tar.gz': '4a32f877caaa8ed2d52cfec784503eb381d924aa084de429f0728aee6d2c331f',
    'seal.json': OLD_SEAL,
    'test_controller.py': '9c6a426c478ac17e2d6d0240bee21e2038df0cd8f0c09dde689e6adc6e0dbcd5',
}
SOURCES = ('controller.py', 'closure.py', 'test_controller.py', 'runtime-external-inputs.json', 'build_package.py')
# 06:55 readback (結果（排程重開）): five calendar NEXT values; release is monotonic (OnActiveSec=20s, OnUnitActiveSec=300s).
CALENDAR = {'postclose': 'Tue 2026-12-01 18:30:00 CST', 'recording-preflight': 'Tue 2026-12-01 20:00:00 CST',
            'drive-receive': 'Wed 2026-12-02 13:35:00 CST', 'biaotai-preview': 'Fri 2026-12-04 16:10:00 CST',
            'mainline-deadline': 'Sat 2026-12-05 00:05:00 CST'}
SIX = ['jcv-podcast-'+x+'.timer' for x in [*CALENDAR, 'release']]
NINE = ['podcast/.cache/official/tpex_master.json', 'podcast/.tmp/post-close/cowork-handoff-latest.json',
        'podcast/.tmp/post-close/latest.json', 'podcast/.tmp/weekly-scorecard/last-attempt.json',
        'podcast/data/author-jobs/ep64/latest.json', 'podcast/data/card-jobs/ep64/latest.json',
        'podcast/data/industry-map/latest.json', 'podcast/data/notion-sync-state.json',
        'podcast/data/vm-runtime/postclose/latest.json']


def sha(p): return hashlib.sha256(P(p).read_bytes()).hexdigest()
def git(*a): return subprocess.run(['git', '-C', str(HERE), *a], stdout=subprocess.PIPE, check=True).stdout


def build(src, out):
    r = subprocess.run([sys.executable, '-B', '-c', 'import sys;sys.path.insert(0,".");import build_package;print(build_package.build(sys.argv[1]))', str(out)],
                       cwd=src, stdout=subprocess.PIPE, text=True, check=True)
    return r.stdout.strip()


def load_pair(pkg):
    """Import controller + test_controller of one package under their own module objects."""
    for m in ('controller', 'test_controller'): sys.modules.pop(m, None)
    sys.path.insert(0, str(pkg))
    try:
        c = importlib.import_module('controller'); t = importlib.import_module('test_controller')
    finally:
        sys.path.remove(str(pkg))
    for m in ('controller', 'test_controller'): sys.modules.pop(m, None)
    return c, t


def realistic(b):
    """Six timers shaped like the real readback plus the disabled postrecord timer; start keeps calendar NEXT."""
    for lane, nxt in CALENDAR.items():
        b.rows['jcv-podcast-'+lane+'.timer'].update(NextElapseUSecRealtime=nxt, TimersCalendar='{ OnCalendar=synthetic ; next_elapse='+nxt+' }', TimersMonotonic='')
    b.rows['jcv-podcast-release.timer'].update(NextElapseUSecRealtime='', TimersCalendar='', TimersMonotonic='{ OnActiveSec=20s ; OnUnitActiveSec=5min }')
    b.rows['jcv-podcast-postrecord.timer'] = {'Id': 'jcv-podcast-postrecord.timer', 'LoadState': 'loaded', 'ActiveState': 'inactive', 'SubState': 'dead', 'UnitFileState': 'disabled',
                                              'FragmentPath': str(b.units/'jcv-podcast-postrecord.timer'), 'DropInPaths': '', 'Triggers': 'jcv-podcast-postrecord.service',
                                              'NextElapseUSecRealtime': '', 'TimersCalendar': '{ OnCalendar=synthetic ; next_elapse=n/a }', 'TimersMonotonic': ''}
    b.rows['jcv-podcast-postrecord.service'] = {'Id': 'jcv-podcast-postrecord.service', 'LoadState': 'loaded', 'ActiveState': 'inactive', 'SubState': 'dead', 'UnitFileState': 'static',
                                                'FragmentPath': str(b.units/'jcv-podcast-postrecord.service'), 'DropInPaths': '', 'MainPID': '0', 'ControlPID': '0', 'Triggers': '',
                                                'NextElapseUSecRealtime': '', 'TimersCalendar': '', 'TimersMonotonic': ''}
    for name in ('jcv-podcast-postrecord.timer', 'jcv-podcast-postrecord.service'): (b.units/name).write_text('# installed, disabled (synthetic)\n')
    bind_ctl(b)


def bind_ctl(b):
    b.__dict__.pop('ctl', None); plain = type(b).ctl
    def ctl(*args):
        if args and args[0] in ('start', 'stop'):
            b.events.append({'at': time.time(), 'systemctl': list(args)})
            for name in args[1:]:
                assert name.endswith('.timer'), 'NEVER_STOP_SERVICE'
                row = b.rows[name]; row['ActiveState'] = 'active' if args[0] == 'start' else 'inactive'
                lane = name[len('jcv-podcast-'):-len('.timer')]
                if lane in CALENDAR:
                    nxt = CALENDAR[lane] if args[0] == 'start' else 'n/a'
                    row.update(NextElapseUSecRealtime=nxt, TimersCalendar='{ OnCalendar=synthetic ; next_elapse='+nxt+' }')
            if args[0] == 'start' and b.on_timer_start: b.on_timer_start()
            return ''
        return plain(b, *args)
    b.ctl = ctl


# 11/28 07:44 READ_ONLY receipt (done-jcv-podcast-jp105-v9-readonly.md): all nine regular files, no symlink; modes below.
# Contents, sizes, uid/gid and link count are not reproduced (link count still pending); contents here are synthetic.
NINE_MODES = {'podcast/data/card-jobs/ep64/latest.json': 0o644}
PARENT_MODES = {'podcast/.cache/official': 0o700, 'podcast/.tmp/post-close': 0o700, 'podcast/data/author-jobs/ep64': 0o700,
                'podcast/data/vm-runtime/postclose': 0o700, 'podcast/.tmp/weekly-scorecard': 0o775, 'podcast/data/card-jobs/ep64': 0o775,
                'podcast/data/industry-map': 0o775, 'podcast/data': 0o775}


def place_nine(b):
    for rel in NINE:
        p = b.root/rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_text('{"synthetic":true}\n'); p.chmod(NINE_MODES.get(rel, 0o600))
    for rel, mode in PARENT_MODES.items(): (b.root/rel).chmod(mode)


def run_cli(c, b, action, *args):
    out = io.StringIO(); t = time.time()
    with contextlib.redirect_stdout(out): rc = c.main([action, *map(str, args)], backend=b)
    return rc, json.loads(out.getvalue()), round(time.time()-t, 2)


class Drill:
    def __init__(self, out, old, new):
        self.out = out; self.old_c, self.old_t = old; self.new_c, self.new_t = new; self.log = []
        for t in (self.old_t, self.new_t): t.ROOT = out/'fixtures'; t.RECEIPTS = out/'receipts'
    def step(self, scenario, c, b, action, *args, want_rc=0, want=None):
        rc, result, sec = run_cli(c, b, action, *args)
        row = {'scenario': scenario, 'controller': 'old' if c is self.old_c else 'new', 'action': action, 'rc': rc, 'status': result.get('status'), 'reason': result.get('reason'), 'seconds': sec}
        self.log.append(row)
        assert rc == want_rc and (want is None or result.get('status') == want or result.get('reason') == want), row
        return result
    def old_failure(self, name):
        """The 06:44 sequence with the old package: install ok, verify and rollback FORMAL_CLOSURE_FAILED, then the owner's six starts."""
        c = self.old_c; b = self.old_t.Fixture(name); realistic(b); place_nine(b); self.old_t.card_job_links(b)
        pre = self.step(name, c, b, 'preflight', want='PREFLIGHT_READY'); receipt = b.home/'preflight-20261128-0644.json'; receipt.write_bytes(c.raw_json(pre))
        for action, want in [('backup', 'BACKED_UP'), ('quiesce', 'DRAINING'), ('observe', 'DRAINED'), ('install', 'INSTALLED')]:
            self.step(name, c, b, action, *(['--arg', receipt] if action == 'backup' else []), want=want)
        self.step(name, c, b, 'verify', want_rc=2, want='FORMAL_CLOSURE_FAILED')
        verify_obs = c.load(b.backup/'state.json')['closure_observation']
        status = self.step(name, c, b, 'status', want='INSTALLED'); assert status['resume_unchanged']['allowed'] is False
        self.step(name, c, b, 'rollback', want_rc=2, want='FORMAL_CLOSURE_FAILED')
        s = c.load(b.backup/'state.json')
        assert s['status'] == 'ROLLBACK_FAILED' and s.get('restore_wrote') is True and [x['action'] for x in s['error_history']] == ['verify', 'rollback'], s['status']
        assert all(b.rows[t]['ActiveState'] == 'inactive' for t in SIX)
        c.checked_manifest(b.root, c.BASE_MANIFEST); assert all(not (b.root/x).exists() for x in c.NEW_FILES)
        b.ctl('start', *SIX)  # owner-authorized systemctl --user start of the six timers (not the controller)
        return b, {'verify_closure_observation': verify_obs, 'rollback_closure_observation': s['closure_observation'], 'status': s['status'],
                   'verify_matches_nine': verify_obs['unshipped'] == NINE and not verify_obs['missing'] and not verify_obs['unresolved_code'],
                   'rollback_matches_nine': s['closure_observation']['unshipped'] == NINE and not s['closure_observation']['missing'] and not s['closure_observation']['unresolved_code']}
    def attach(self, old_b):
        new_t, new_c = self.new_t, self.new_c
        b = new_t.Fixture.__new__(new_t.Fixture); b.__dict__.update(old_b.__dict__)
        b.backup = b.home/'.local/state/jcv-podcast/deploy-backups'/new_c.ATTEMPT; b.controllers_live = []; b.jobs_live = []; b.clock0 = time.time()
        b.session_only = True  # production rule: forward steps only inside one session process
        bind_ctl(b)
        new_c.BASE_CONFIG = new_c.digest(b.root/'.podcast-local.json')
        return b
    def kept(self, b):
        d = b.backup.parent; lock = (d/'p3-120da3cd-v9.command.lock').stat()
        return {'tree': self.new_c.tree_fingerprint(d/'p3-120da3cd-v9'), 'lock': [lock.st_ino, lock.st_size, lock.st_mtime_ns]}
    def timers(self, b):
        return {t: (b.rows[t]['ActiveState'], b.rows[t].get('NextElapseUSecRealtime')) for t in [*SIX, 'jcv-podcast-postrecord.timer']}
    def gates(self, b, q=600, i=900, r=1200, end=1500, reserve=180):
        import datetime
        at = lambda sec: (b.now()+datetime.timedelta(seconds=sec)).strftime('%H%M%S')
        return ['--quiesce-by', at(q), '--install-by', at(i), '--resume-by', at(r), '--window-end', at(end), '--rollback-reserve', str(reserve)]
    def new_flow(self, name, b, want='DEPLOYED_VERIFIED', want_rc=0, gates=None):
        c = self.new_c; pre = self.step(name, c, b, 'preflight', want='PREFLIGHT_READY')
        receipt = b.home/('preflight-'+name+'.json'); receipt.write_bytes(c.raw_json(pre))
        result = self.step(name, c, b, 'session', '--arg', receipt, *(gates or self.gates(b)), want_rc=want_rc, want=want)
        self.log[-1]['session_steps'] = result.get('steps'); return pre, result


def main(out):
    out = P(out).resolve(); out.mkdir(parents=True)
    summary = {'scope': 'Linux offline drill; real controllers/closure/archives/locks/Node gates, synthetic systemd/metadata/config/receipt contents; no production access or data'}
    # 1. old package from Git, byte-identical to the delivered one
    old_src = out/'old-src'; old_src.mkdir()
    for name in SOURCES: (old_src/name).write_bytes(git('show', OLD_COMMIT+':deploy/prod-controller/'+name))
    t = time.time(); seal = build(old_src, out/'old-pkg/controller'); summary['old_package'] = {'seal': seal, 'build_seconds': round(time.time()-t, 1)}
    got = {n: sha(out/'old-pkg/controller'/n) for n in OLD_ARTIFACTS}; assert got == OLD_ARTIFACTS, got
    summary['old_package']['artifacts_equal_delivered'] = True
    # 2. new package from the committed sources here
    committed = git('rev-parse', 'HEAD').decode().strip(); prefix = git('rev-parse', '--show-prefix').decode().strip()
    for name in SOURCES: assert git('show', 'HEAD:'+prefix+name) == (HERE/name).read_bytes(), 'UNCOMMITTED_SOURCE '+name
    t = time.time(); seal = build(HERE, out/'new-pkg/controller')
    summary['new_package'] = {'commit': committed, 'seal': seal, 'build_seconds': round(time.time()-t, 1),
                              'artifacts': {n: sha(out/'new-pkg/controller'/n) for n in sorted(os.listdir(out/'new-pkg/controller'))}}
    d = Drill(out, load_pair(out/'old-pkg/controller'), load_pair(out/'new-pkg/controller')); new_c = d.new_c
    # 3. old package reproduces the failure (verify and rollback separately)
    b_old, summary['old_reproduction'] = d.old_failure('a-old-repro')
    # 4. new package beside the kept attempt: positive, one session process
    b = d.attach(b_old); before = d.kept(b); timers = d.timers(b); seen = []
    lockfile = b.backup.parent/'p3-120da3cd-v9.command.lock'; old_main_seen = []
    real_verify = b.verify
    def verify_with_intruders(expected):
        # mid-session: an old command cannot take its lock, and the real old controller refuses without writing its state
        with lockfile.open('a') as f:
            try: fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB); seen.append('ACQUIRED')
            except BlockingIOError: seen.append('REFUSED')
        old_b = d.old_t.Fixture.__new__(d.old_t.Fixture); old_b.__dict__.update(b.__dict__); old_b.backup = b.backup.parent/'p3-120da3cd-v9'; bind_ctl(old_b)
        state_before = sha(old_b.backup/'state.json')
        for action in ('status', 'rollback', 'resume-unchanged'):
            rc, out, _ = run_cli(d.old_c, old_b, action); old_main_seen.append([action, rc, out.get('reason'), sha(old_b.backup/'state.json') == state_before])
        return real_verify(expected)
    # the real old package also sits in ~/.local/share (as on the host): accepted only because its seal and controller.py are byte-identical
    shutil.copytree(out/'old-pkg/controller', b.home/'.local/share/jcv-podcast-v9/controller')
    b.verify = verify_with_intruders; t = time.time()
    pre, res = d.new_flow('b-new-positive', b); summary['new_positive'] = {
        'full_seconds': round(time.time()-t, 2), 'session_steps': res['steps'], 'closure_gate': pre['read_inventory']['closure_gate'],
        'runtime_state_kinds': [x['kind'] for x in pre['read_inventory']['runtime_state']], 'peer_attempts': sorted(pre['peer_attempts']),
        'closure_observations': [{k: x[k] for k in ('action', 'missing', 'unresolved_code', 'unshipped')} for x in new_c.load(b.backup/'state.json')['closure_observations']],
        'old_lock_during_session': seen, 'old_controller_during_session': old_main_seen,
        'prior_kept_identical': d.kept(b) == before, 'timers_equal_before': d.timers(b) == timers, 'timers': d.timers(b),
        'prior_status': new_c.load(b.backup.parent/'p3-120da3cd-v9/state.json')['status']}
    assert summary['new_positive']['prior_kept_identical'] and summary['new_positive']['timers_equal_before'] and seen == ['REFUSED']
    assert all(rc == 2 and same for _, rc, _, same in old_main_seen), old_main_seen
    # 5. verify fails once -> no resume -> the session's single rollback -> ROLLED_BACK after full BASE + checks + six timers
    b = d.attach(d.old_failure('c-rollback-old')[0]); before = d.kept(b); timers = d.timers(b); calls = []; real_verify = b.verify
    def flaky(expected):
        calls.append(1)
        if len(calls) == 1: raise RuntimeError('SYNTHETIC_VERIFY_FAILURE')
        return real_verify(expected)
    b.verify = flaky; _, res = d.new_flow('c-new-rollback', b, want='ROLLED_BACK', want_rc=2)
    new_c.checked_manifest(b.root, new_c.BASE_MANIFEST); s = new_c.load(b.backup/'state.json')
    summary['new_rollback'] = {'status': s['status'], 'session_steps': res['steps'], 'base_manifest_ok': True, 'new_files_absent': all(not (b.root/x).exists() for x in new_c.NEW_FILES),
                               'closure_observations': [x['action'] for x in s['closure_observations']], 'timers_equal_before': d.timers(b) == timers,
                               'prior_kept_identical': d.kept(b) == before}
    assert summary['new_rollback']['timers_equal_before'] and summary['new_rollback']['prior_kept_identical'] and summary['new_rollback']['new_files_absent']
    # 5b. restore verification fails -> stays ROLLBACK_FAILED (never reported ROLLED_BACK), timers held
    b = d.attach(d.old_failure('c2-restore-fails-old')[0]); before = d.kept(b); b.fail_receiver = True
    d.new_flow('c2-restore-fails', b, want='ROLLBACK_FAILED', want_rc=2); s = new_c.load(b.backup/'state.json')
    summary['new_restore_verify_fails'] = {'status': s['status'], 'timers_inactive': all(b.rows[x]['ActiveState'] == 'inactive' for x in SIX), 'prior_kept_identical': d.kept(b) == before}
    assert s['status'] == 'ROLLBACK_FAILED' and summary['new_restore_verify_fails']['timers_inactive']
    # 5c. history changes after timers stopped and TARGET installed: forward refuses, rollback completes and keeps the evidence
    b = d.attach(d.old_failure('c3-history-old')[0]); timers = d.timers(b); real_verify = b.verify
    def history_change(expected):
        f = b.backup.parent/'p3-120da3cd-v9/state.json'; f.write_bytes(f.read_bytes()+b' '); return real_verify(expected)
    b.verify = history_change; _, res = d.new_flow('c3-history-after-install', b, want='ROLLED_BACK', want_rc=2); s = new_c.load(b.backup/'state.json')
    new_c.checked_manifest(b.root, new_c.BASE_MANIFEST)
    summary['history_change_after_install'] = {'status': s['status'], 'errors': [x['reason'] for x in s['error_history']], 'peer_drift': s.get('peer_drift'),
                                               'timers_equal_before': d.timers(b) == timers, 'base_manifest_ok': True}
    assert s['status'] == 'ROLLED_BACK' and s['peer_drift'] and summary['history_change_after_install']['timers_equal_before']
    # 6. refusals, each on a home that first reproduced the old failure
    neg = {}
    def fresh(name):
        b = d.attach(d.old_failure(name+'-old')[0]); b.attached_at = time.time(); return b, d.kept(b)
    def untouched(b, before):
        return d.kept(b) == before and not [e for e in b.events if e.get('systemctl', [''])[0] == 'stop' and e['at'] > b.attached_at]
    b, before = fresh('d1-unknown'); rel = 'podcast/.tmp/shorts-analysis/trio-review.md'; (b.root/rel).parent.mkdir(parents=True); (b.root/rel).write_text('x\n')
    r = d.step('d1-unknown', new_c, b, 'preflight', want_rc=2, want='PREFLIGHT_BLOCKED')
    neg['unknown_runtime_file'] = {'blocked': [x['path'] for x in r['blocked_paths']], 'untouched': untouched(b, before) and not b.backup.exists()}
    b, before = fresh('d2-symlink'); p = b.root/'podcast/data/industry-map/latest.json'; p.unlink(); p.symlink_to(b.root/'package.json')
    r = d.step('d2-symlink', new_c, b, 'preflight', want_rc=2, want='PREFLIGHT_BLOCKED')
    neg['symlink_receipt'] = {'blocked': [x.get('error') for x in r['blocked_paths']], 'untouched': untouched(b, before) and not b.backup.exists()}
    b, before = fresh('d3-old-lock-held')
    with lockfile.__class__(b.backup.parent/'p3-120da3cd-v9.command.lock').open('a') as held:
        fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB); d.step('d3-old-lock-held', new_c, b, 'preflight', want_rc=2, want='PEER_ATTEMPT_LOCK_HELD p3-120da3cd-v9.command.lock')
    neg['old_lock_held'] = {'untouched': untouched(b, before) and not b.backup.exists()}
    b, before = fresh('d4-single-step-refused'); pre = d.step('d4-single-step-refused', new_c, b, 'preflight', want='PREFLIGHT_READY')
    receipt = b.home/'pre.json'; receipt.write_bytes(new_c.raw_json(pre))
    d.step('d4-single-step-refused', new_c, b, 'backup', '--arg', receipt, want_rc=2, want='SESSION_REQUIRED')
    neg['single_forward_step_outside_session'] = {'untouched': untouched(b, before) and not b.backup.exists()}
    b, before = fresh('d5-release-tick')
    pre = d.step('d5-release-tick', new_c, b, 'preflight', want='PREFLIGHT_READY'); receipt = b.home/'pre.json'; receipt.write_bytes(new_c.raw_json(pre))
    b.rows['jcv-podcast-release.timer']['LastTriggerUSec'] = 'tick between preflight and backup'
    d.step('d5-release-tick', new_c, b, 'session', '--arg', receipt, *d.gates(b), want_rc=2, want='PREFLIGHT_DRIFT')
    neg['release_tick_between_preflight_and_backup'] = {'untouched': untouched(b, before) and not b.backup.exists()}
    from unittest.mock import patch
    def after_backup(name, change, want):
        b, before = fresh(name); real = new_c.Controller.backup
        def wrapped(obj, pre): out = real(obj, pre); change(b); return out
        with patch.object(new_c.Controller, 'backup', wrapped): _, res = d.new_flow(name, b, want=want, want_rc=2)
        return {'status': res['status'], 'error': res.get('error'), 'untouched': untouched(b, before)}
    neg['release_tick_during_backup_writes'] = after_backup('d5b-tick-after-backup', lambda b: b.rows['jcv-podcast-release.timer'].update(LastTriggerUSec='tick during backup'), 'BACKED_UP')
    neg['job_queued_after_backup'] = after_backup('d5c-job-after-backup', lambda b: setattr(b, 'jobs_live', ['7 jcv-podcast@release.service start waiting']), 'BACKED_UP')
    neg['external_drift_after_backup'] = after_backup('d6-external-drift', lambda b: (b.root/'package.json').write_text((b.root/'package.json').read_text()+' '), 'BACKED_UP')
    assert neg['external_drift_after_backup']['error'].startswith('EXTERNAL_DRIFT')
    neg['quiesce_deadline_passed'] = None
    b, before = fresh('d8-late'); _, res = d.new_flow('d8-late', b, want='BACKED_UP', want_rc=2, gates=d.gates(b, q=-5))
    neg['quiesce_deadline_passed'] = {'error': res.get('error'), 'untouched': untouched(b, before)}
    b, before = fresh('d7-calendar-next'); fired = []
    def once():
        if not fired: fired.append(1); b.rows['jcv-podcast-postclose.timer'].update(NextElapseUSecRealtime='Tue 2026-12-08 18:30:00 CST')
    b.on_timer_start = once; _, res = d.new_flow('d7-calendar-next', b, want='ROLLED_BACK', want_rc=2)
    neg['calendar_next_changed_at_resume'] = {'status': res['status'], 'error': res.get('error'), 'session_steps': [x['step'] for x in res['steps']], 'timers_equal_before_end': all(b.rows[x]['ActiveState'] == 'active' for x in SIX)}
    # 08:15 READ_ONLY followup: the real deploy-backups also holds unsealed attempts (one DRAINED, one more ROLLBACK_FAILED),
    # unreadable dirs and a different lock naming. Names/kinds only; contents synthetic. The new package must refuse before anything.
    b, before = fresh('d9-real-deploy-backups'); dd = b.backup.parent
    # names per the 09:14 legacy inventory (done-jcv-podcast-jp105-legacy-attempt-inventory.md); root-only dirs made unreadable
    for x in ['codex43-80bcd244', 'codex76-5ab3e9ff', *('codex'+n for n in ('45', '46', '48', '49', '60', '68', '68r4', '68r5', '69')), 'prod-data-recovery-20261104-edcfbbea', 'sat-2f7dde62-r7', 'sat-2f7dde62-r7-recover']: (dd/x).mkdir()
    for x in ('codex43-80bcd244', 'codex76-5ab3e9ff'): (dd/x).chmod(0)
    for x, st in [('jp58-d561f472-v5', 'ROLLBACK_FAILED'), ('preflight-narrow-20261112-2ce3ba0c-v3', 'DRAINED')]:
        (dd/x).mkdir(); (dd/x/'state.json').write_bytes(new_c.raw_json({'attempt': x, 'status': st, 'synthetic': True}))
    for x in ['jp58-d561f472-v4.command.lock', 'jp58-d561f472-v5.command.lock', 'preflight-narrow-20261112-2ce3ba0c-v3.command.lock', 'sat-2f7dde62-r7.controller-lock']: (dd/x).touch()
    r = d.step('d9-real-deploy-backups', new_c, b, 'preflight', want_rc=2, want='PREFLIGHT_BLOCKED')
    neg['real_deploy_backups_shape'] = {'refused': r['reason'].split(' | '), 'untouched': untouched(b, before) and not b.backup.exists()}
    for x in ('codex43-80bcd244', 'codex76-5ab3e9ff'): (dd/x).chmod(0o755)
    assert r['reason'].startswith('PEER_ENTRIES_REFUSED ') and len(neg['real_deploy_backups_shape']['refused']) == 20, r['reason']
    b, before = fresh('d10-tampered-old-package'); pkg = b.home/'.local/share/jcv-podcast-v9/controller'; shutil.copytree(out/'old-pkg/controller', pkg)
    (pkg/'controller.py').write_bytes((pkg/'controller.py').read_bytes()+b'\n# changed\n')
    r = d.step('d10-tampered-old-package', new_c, b, 'preflight', want_rc=2, want='PREFLIGHT_BLOCKED')
    neg['tampered_old_package_copy'] = {'reason': r['reason'], 'untouched': untouched(b, before) and not b.backup.exists()}
    assert r['reason'] == 'CONTROLLER_PACKAGE_IDENTITY '+str(pkg)+' bytes', r['reason']
    assert all(v.get('untouched', True) for v in neg.values() if v), neg
    summary['refusals'] = neg
    summary['steps'] = d.log
    (out/'receipts').mkdir(exist_ok=True); (out/'receipts'/'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2)+'\n')
    print(json.dumps(summary, ensure_ascii=False, indent=2)); print('SIMULATION_PASS')


if __name__ == '__main__':
    assert len(sys.argv) == 2, 'USAGE: simulate_jp105.py <new out dir>'
    main(sys.argv[1])
