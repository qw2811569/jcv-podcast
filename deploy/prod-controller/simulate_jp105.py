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


def place_nine(b, mode=0o644):
    for rel in NINE:
        p = b.root/rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_text('{"synthetic":true}\n'); p.chmod(mode)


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
        b.backup = b.home/'.local/state/jcv-podcast/deploy-backups'/new_c.ATTEMPT; b.controllers_live = []; bind_ctl(b)
        new_c.BASE_CONFIG = new_c.digest(b.root/'.podcast-local.json')
        return b
    def kept(self, b):
        d = b.backup.parent; lock = (d/'p3-120da3cd-v9.command.lock').stat()
        return {'tree': self.new_c.tree_fingerprint(d/'p3-120da3cd-v9'), 'lock': [lock.st_ino, lock.st_size, lock.st_mtime_ns]}
    def timers(self, b):
        return {t: (b.rows[t]['ActiveState'], b.rows[t].get('NextElapseUSecRealtime')) for t in [*SIX, 'jcv-podcast-postrecord.timer']}
    def new_flow(self, name, b, upto='resume'):
        c = self.new_c; pre = self.step(name, c, b, 'preflight', want='PREFLIGHT_READY')
        receipt = b.home/('preflight-'+name+'.json'); receipt.write_bytes(c.raw_json(pre))
        for action, want in [('backup', 'BACKED_UP'), ('quiesce', 'DRAINING'), ('observe', 'DRAINED'), ('install', 'INSTALLED'), ('verify', 'VERIFIED'), ('resume', 'DEPLOYED_VERIFIED')]:
            self.step(name, c, b, action, *(['--arg', receipt] if action == 'backup' else []), want=want)
            if action == upto: break
        return pre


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
    # 4. new package beside the kept attempt: positive
    b = d.attach(b_old); before = d.kept(b); timers = d.timers(b); t = time.time()
    pre = d.new_flow('b-new-positive', b); summary['new_positive'] = {
        'full_seconds': round(time.time()-t, 2), 'closure_gate': pre['read_inventory']['closure_gate'],
        'runtime_state_kinds': [x['kind'] for x in pre['read_inventory']['runtime_state']], 'peer_attempts': sorted(pre['peer_attempts']),
        'closure_observations': [{k: x[k] for k in ('action', 'missing', 'unresolved_code', 'unshipped')} for x in new_c.load(b.backup/'state.json')['closure_observations']],
        'prior_kept_identical': d.kept(b) == before, 'timers_equal_before': d.timers(b) == timers, 'timers': d.timers(b),
        'prior_status': new_c.load(b.backup.parent/'p3-120da3cd-v9/state.json')['status']}
    assert summary['new_positive']['prior_kept_identical'] and summary['new_positive']['timers_equal_before']
    # 5. forced verify failure -> no resume -> rollback -> ROLLED_BACK only after full BASE + checks + six timers
    b = d.attach(d.old_failure('c-rollback-old')[0]); before = d.kept(b); timers = d.timers(b)
    d.new_flow('c-new-rollback', b, upto='install'); b.fail_receiver = True
    d.step('c-new-rollback', new_c, b, 'verify', want_rc=2, want='SYNTHETIC_RECEIVER_FAILURE')
    assert all(b.rows[x]['ActiveState'] == 'inactive' for x in SIX), 'no resume after failed verify'
    b.fail_receiver = False; d.step('c-new-rollback', new_c, b, 'rollback', want='ROLLED_BACK')
    new_c.checked_manifest(b.root, new_c.BASE_MANIFEST)
    s = new_c.load(b.backup/'state.json')
    summary['new_rollback'] = {'status': s['status'], 'base_manifest_ok': True, 'new_files_absent': all(not (b.root/x).exists() for x in new_c.NEW_FILES),
                               'closure_observations': [x['action'] for x in s['closure_observations']], 'timers_equal_before': d.timers(b) == timers,
                               'prior_kept_identical': d.kept(b) == before}
    assert summary['new_rollback']['timers_equal_before'] and summary['new_rollback']['prior_kept_identical'] and summary['new_rollback']['new_files_absent']
    # 5b. restore verification fails -> stays ROLLBACK_FAILED (never reported ROLLED_BACK), timers held
    b = d.attach(d.old_failure('c2-restore-fails-old')[0]); before = d.kept(b)
    d.new_flow('c2-restore-fails', b, upto='install'); b.fail_receiver = True
    d.step('c2-restore-fails', new_c, b, 'rollback', want_rc=2, want='SYNTHETIC_RECEIVER_FAILURE')
    s = new_c.load(b.backup/'state.json')
    summary['new_restore_verify_fails'] = {'status': s['status'], 'timers_inactive': all(b.rows[x]['ActiveState'] == 'inactive' for x in SIX), 'prior_kept_identical': d.kept(b) == before}
    assert s['status'] == 'ROLLBACK_FAILED' and summary['new_restore_verify_fails']['timers_inactive']
    # 6. refusals, each on a home that first reproduced the old failure
    neg = {}
    def fresh(name):
        b = d.attach(d.old_failure(name+'-old')[0]); return b, d.kept(b)
    def untouched(b, before):
        return not b.backup.exists() and d.kept(b) == before and not [e for e in b.events if e.get('systemctl', [''])[0] == 'stop' and e['at'] > b.attached_at]
    def mark(b): b.attached_at = time.time(); return b
    b, before = fresh('d1-unknown'); mark(b); rel = 'podcast/.tmp/shorts-analysis/trio-review.md'; (b.root/rel).parent.mkdir(parents=True); (b.root/rel).write_text('x\n')
    r = d.step('d1-unknown', new_c, b, 'preflight', want_rc=2, want='PREFLIGHT_BLOCKED')
    neg['unknown_runtime_file'] = {'blocked': [x['path'] for x in r['blocked_paths']], 'untouched': untouched(b, before)}
    b, before = fresh('d2-symlink'); mark(b); p = b.root/'podcast/data/industry-map/latest.json'; p.unlink(); p.symlink_to(b.root/'package.json')
    r = d.step('d2-symlink', new_c, b, 'preflight', want_rc=2, want='PREFLIGHT_BLOCKED')
    neg['symlink_receipt'] = {'blocked': [x.get('error') for x in r['blocked_paths']], 'untouched': untouched(b, before)}
    b, before = fresh('d3-old-lock-held'); mark(b)
    with (b.backup.parent/'p3-120da3cd-v9.command.lock').open('a') as held:
        fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB); d.step('d3-old-lock-held', new_c, b, 'preflight', want_rc=2, want='PEER_ATTEMPT_LOCK_HELD p3-120da3cd-v9.command.lock')
    neg['old_lock_held'] = {'untouched': untouched(b, before)}
    b, before = fresh('d4-old-ctl-between'); mark(b)
    pre = d.step('d4-old-ctl-between', new_c, b, 'preflight', want='PREFLIGHT_READY'); receipt = b.home/'pre.json'; receipt.write_bytes(new_c.raw_json(pre))
    d.step('d4-old-ctl-between', new_c, b, 'backup', '--arg', receipt, want='BACKED_UP')
    old_b = d.old_t.Fixture.__new__(d.old_t.Fixture); old_b.__dict__.update(b.__dict__); old_b.backup = b.backup.parent/'p3-120da3cd-v9'; bind_ctl(old_b)
    d.step('d4-old-ctl-between', d.old_c, old_b, 'rollback', want_rc=2, want='PHASE_ROLLBACK_STOP')  # old controller still writes error_history
    d.step('d4-old-ctl-between', new_c, b, 'quiesce', want_rc=2, want='PEER_ATTEMPT_DRIFT')
    neg['old_controller_write_between_commands'] = {'new_refused_before_stop': not [e for e in b.events if e.get('systemctl', [''])[0] == 'stop' and e['at'] > b.attached_at]}
    b, before = fresh('d5-release-tick'); mark(b)
    pre = d.step('d5-release-tick', new_c, b, 'preflight', want='PREFLIGHT_READY'); receipt = b.home/'pre.json'; receipt.write_bytes(new_c.raw_json(pre))
    b.rows['jcv-podcast-release.timer']['TimersMonotonic'] = '{ OnActiveSec=20s ; OnUnitActiveSec=5min ; last_trigger=tick }'
    d.step('d5-release-tick', new_c, b, 'backup', '--arg', receipt, want_rc=2, want='PREFLIGHT_DRIFT')
    neg['release_tick_between_preflight_and_backup'] = {'untouched': untouched(b, before)}
    b, before = fresh('d6-external-drift'); mark(b); d.new_flow('d6-external-drift', b, upto='backup')
    (b.root/'package.json').write_text((b.root/'package.json').read_text()+' ')
    d.step('d6-external-drift', new_c, b, 'quiesce', want_rc=2)
    neg['external_drift_after_backup'] = {'reason': d.log[-1]['reason'], 'stopped_timers': [e['systemctl'] for e in b.events if e.get('systemctl', [''])[0] == 'stop' and e['at'] > b.attached_at]}
    assert d.log[-1]['reason'].startswith('EXTERNAL_DRIFT')
    b, before = fresh('d7-calendar-next'); mark(b); d.new_flow('d7-calendar-next', b, upto='verify')
    b.on_timer_start = lambda: b.rows['jcv-podcast-postclose.timer'].update(NextElapseUSecRealtime='Tue 2026-12-08 18:30:00 CST')
    d.step('d7-calendar-next', new_c, b, 'resume', want_rc=2, want='CALENDAR_NEXT_CHANGED jcv-podcast-postclose.timer')
    neg['calendar_next_changed_at_resume'] = {'status': new_c.load(b.backup/'state.json')['status'], 'timers_inactive_after': all(b.rows[x]['ActiveState'] == 'inactive' for x in SIX)}
    assert all(v.get('untouched', True) for v in neg.values()), neg
    summary['refusals'] = neg
    summary['steps'] = d.log
    (out/'receipts').mkdir(exist_ok=True); (out/'receipts'/'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2)+'\n')
    print(json.dumps(summary, ensure_ascii=False, indent=2)); print('SIMULATION_PASS')


if __name__ == '__main__':
    assert len(sys.argv) == 2, 'USAGE: simulate_jp105.py <new out dir>'
    main(sys.argv[1])
