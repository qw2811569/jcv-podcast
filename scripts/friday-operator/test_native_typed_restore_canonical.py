#!/usr/bin/env python3
"""Typed private apply/restore through the original NativeSession and Guard.

The host/shared approval, issuer, systemd replies and fixed verification argv
are explicitly SYNTHETIC. Git FF, filesystem/inodes, custody FDs, flock, WAL,
Boundary, projection, native witness persistence and restore planning are real.
This is not a native manager, whole-host D1, VM or deployment acceptance.
"""
from __future__ import annotations

import copy
import importlib.util
import json
import os
import shlex
from pathlib import Path
import stat
import subprocess
import sys
import time
from types import MappingProxyType, SimpleNamespace
import unittest
from unittest.mock import patch

_base_spec = importlib.util.spec_from_file_location('typed_restore_canonical_base',
    Path(__file__).resolve().with_name('test_native_restore_canonical.py'))
base = importlib.util.module_from_spec(_base_spec)
sys.modules[_base_spec.name] = base
_base_spec.loader.exec_module(base)

n, capture, transaction = base.n, base.capture, base.transaction
trust, systemd, contracts = base.trust, base.systemd, base.contracts
HERE, digest = base.HERE, base.digest


def timer_name(lane):
    return 'jcv-podcast-'+lane+'.timer'


def service_name(lane):
    return 'jcv-podcast@'+lane+'.service'


def timer_text(lane, description):
    return ('[Unit]\nDescription='+description+'\n[Timer]\nUnit='+service_name(lane)+
            '\nPersistent=false\nOnActiveSec=1h\n[Install]\nWantedBy=timers.target\n')


class FullUnitPrivateCapture(base.IndependentPrivateCapture):
    """Read the real complete unit tree, never a backend expected capture."""
    def read(self):
        value = super().read()
        doc = n.capture_document(value)
        catalog, observed, snapshot = doc['private_catalog'], doc['private_observations'], doc['snapshot']
        directory = Path(self.config['unitInstallDir'])
        catalog.update({'unit:'+str(directory/relative) if relative else 'unit:'+str(directory):row
                        for relative,row in contracts.collector.inventory(directory).items()})
        for path in {directory, directory/'timers.target.wants', Path(self.config['pinFile']).parent}:
            st = os.lstat(path)
            if not stat.S_ISDIR(st.st_mode):
                raise n.Refused('PRIVATE_UNIT_PARENT_NOT_PHYSICAL')
            catalog['parent:'+str(path)] = {'type':'directory', 'mode':stat.S_IMODE(st.st_mode),
                'uid':st.st_uid, 'gid':st.st_gid, 'dev':st.st_dev, 'ino':st.st_ino}
        snapshot['units'] = {key:row for key,row in catalog.items() if key.startswith('unit:')}
        observed['aliases'] = {key:row for key,row in catalog.items() if row.get('type')=='symlink'}
        processes, kernel = self._audit(catalog)
        snapshot['writers']['proc'] = processes
        observed['kernelLocks'] = kernel
        doc['receipt'].update(snapshotSha256=contracts.guard._digest(snapshot),
            catalogSha256=contracts.guard._digest({'catalog':catalog, **observed}), entries=len(catalog))
        value = n.Capture(**doc)
        n._complete(value)
        return value

    def initial_phase(self):
        return n._phase(n.capture_document(self.read()), self.release['id'], 0)


class SyntheticOwnerBus:
    """SYNTHETIC owner manager bus over the fixture manager (GetUnit has an
    object only for a loaded or referenced unit); ListUnitFiles is the REAL
    unit directory.  Only the protocol _canonical_observation consumes."""
    def __init__(self, case):
        self.case, self.calls = case, []
    def _present(self):
        refs = self.case.synthetic.refs
        return {name for name,props in self.case.manager['properties'].items()
                if props['LoadState'] == 'loaded' or refs.get(name)}
    def manager_owner(self):
        return self.case.synthetic.epoch
    def list_units(self):
        return [(name, systemd._load_object_path(name)) for name in sorted(self._present())]
    def list_unit_files(self):
        directory = Path(self.case.config['unitInstallDir']); wants = directory/'timers.target.wants'
        return [(str(directory/entry.name), 'enabled' if (wants/entry.name).is_symlink() else
                 'static' if '@' in entry.name else 'disabled')
                for entry in sorted(directory.iterdir(), key=lambda e: e.name)
                if entry.name.startswith('jcv-podcast') and not entry.is_dir() and
                entry.name not in self.case.hidden_unit_files]
    def get_unit(self, name):
        self.calls.append(('GetUnit', name))
        return systemd._load_object_path(name) if name in self._present() else None
    def get_property(self, path, interface, prop, signature):
        name = next(x for x in self._present() if systemd._load_object_path(x) == path)
        self.calls.append(('Get', name, prop))
        if prop == 'Environment':
            pins = self.case.manager['loaded'].get(name[len('jcv-podcast@'):-len('.service')], {})
            return [systemd._PIN_KEYS[key]+'='+value for key,value in sorted(pins.items())]
        value = self.case.manager['properties'][name][prop]
        if signature == 's': return value
        if signature == 'u': return int(value or '0')
        if signature == 'as': return shlex.split(value)
        if signature == 'ay': return bytes.fromhex(value)
        if value: raise AssertionError('SYNTHETIC bus cannot reverse finite timestamp '+prop)
        return 0


class ObserverChainCapture(FullUnitPrivateCapture):
    """Unit rows come through the REAL owner observer, parent validator and
    _RealReader._units (allowance, witness, cached-fragment projector) with
    the root-approved phase and the approved baseline; only the bus is fake."""
    def observe(self, phase):
        self.reading_phase = copy.deepcopy(phase)
        try:
            return super().observe(phase)
        finally:
            self.reading_phase = None

    def read(self):
        value = super().read()
        case = self.case; doc = n.capture_document(value)
        catalog, observed, snapshot = doc['private_catalog'], doc['private_observations'], doc['snapshot']
        bus = SyntheticOwnerBus(case); source = digest(systemd._source_bytes())
        c1 = hasattr(capture._RealReader, '_absence_allowance')   # False only for the pre-C1 RED run
        def observe_owner_units(owner, home, names, absent=None):
            proof = (systemd._canonical_observation(bus, names, absent) if c1 else
                     systemd._canonical_observation(bus, names))
            proof.update(pid=2, startTicks=3, sourceSha256=source, uid=owner['uid'], gid=owner['gid'], groups=[])
            proof = (systemd._validate_observer_proof(proof, names, owner, source, 2, 3, absent) if c1 else
                     systemd._validate_observer_proof(proof, names, owner, source, 2, 3))
            case.chain_observations.append({'phase':getattr(self, 'reading_phase', None),
                'absence':copy.deepcopy(proof.get('absence')), 'calls':len(case.synthetic.calls),
                'row':copy.deepcopy(proof['units'].get(case.new_unit))})
            return proof
        injected = SimpleNamespace(Capture=contracts.Capture, Refused=contracts.Refused,
            collector=contracts.collector, guard=contracts.guard,
            native_systemd=SimpleNamespace(observe_owner_units=observe_owner_units,
                                           _missing_observation=systemd._missing_observation))
        reader = capture._RealReader(self.config, injected, self.release)
        baseline = self.release.get('baseline')
        props, loaded, timers, services, _epoch = (
            reader._units(catalog, getattr(self, 'reading_phase', None), baseline) if c1 else reader._units(catalog))
        observed['unitProperties'] = props
        snapshot.update(timers=timers, services=services)
        snapshot['pins']['loaded'] = loaded
        snapshot['units'] = {key:row for key,row in catalog.items() if key.startswith('unit:')}
        observed['aliases'] = {key:row for key,row in catalog.items() if row.get('type')=='symlink'}
        doc['receipt'].update(snapshotSha256=contracts.guard._digest(snapshot),
            catalogSha256=contracts.guard._digest({'catalog':catalog, **observed}), entries=len(catalog))
        value = n.Capture(**doc)
        n._complete(value)
        return value


class SyntheticVerifyBackend(transaction.NativeBackend):
    """Only the root-fixed verification command is a synthetic subprocess edge."""
    def _child(self, argv, timeout=30):
        fixed = ('node', 'podcast/tools/run-temporary-vm-lane.mjs', '--mode',
                 'production-vm', '--verify-only')
        if (tuple(argv[:-1]) != fixed or argv[-1] not in n._operator.LANES or timeout != 120):
            raise n.Refused('UNEXPECTED_SYNTHETIC_VERIFY_ARGV')
        self.synthetic_verify_calls = getattr(self, 'synthetic_verify_calls', []) + [tuple(argv)]
        return {'argv':list(argv), 'exit':0, 'startedMonotonicNs':time.monotonic_ns(),
                'stdoutSha256':digest(b'SYNTHETIC fixed verification reply'), 'stderrSha256':digest(b'')}


class SyntheticHolder:
    """SYNTHETIC connection identity on a SYNTHETIC manager; backend ownership is real.

    Models the v2 holder lifecycle: one RefUnit (which itself loads a missing
    unit), read-only checks against the CURRENT sealed properties, and one own
    UnrefUnit after which the manager may garbage-collect the unit.
    """
    def __init__(self, manager, owner, unit, before, after, branch):
        self.manager, self.live, self.sequence, self.unit = manager, True, 0, unit
        manager.serial += 1
        self.sender = ':1.%d' % manager.serial
        manager.refs.setdefault(unit, []).append(self.sender)
        self.proof = {'schema':'friday-native-unit-reference/v2', 'operation':'RefUnit',
            'sequence':0, 'status':'HELD', 'branch':branch, 'before':copy.deepcopy(before),
            **manager.subject(), 'unit':unit, 'uid':owner['uid'], 'gid':owner['gid'], 'groups':[],
            'calls':[{'method':'RefUnit', 'unit':unit}], 'properties':copy.deepcopy(after), 'foreignJobs':[],
            'objectPath':systemd._load_object_path(unit), 'sender':self.sender, 'managerEpoch':manager.epoch,
            'managerUid':owner['uid'], 'bus':{'fd':3, 'dev':7, 'ino':manager.serial},
            'refs':list(manager.refs[unit])}

    def check(self, expected):
        if not self.live:
            raise systemd.Refused('SYNTHETIC_REFERENCE_LOST')
        if self.manager.state['properties'][self.unit] != expected:
            raise systemd.Refused('SYSTEMD_PROPERTIES_CHANGED')
        if self.manager.refs.get(self.unit, []).count(self.sender) != 1:
            raise systemd.Refused('REFERENCE_NOT_OWNED')
        return True

    def close(self, *, deadline_monotonic=None, expected=None, gc=False):
        self.manager.deadline(deadline_monotonic)
        self.check(expected)
        self.live = False
        self.sequence += 1
        self.manager.calls.append(('UnrefUnit', self.unit))
        self.manager.refs[self.unit].remove(self.sender)
        removed = None; gone = 0; after = None; refs_after = None
        if gc:
            if not self.manager.collectable(self.unit):
                raise systemd.Refused('REFERENCE_GC_UNOBSERVED')
            self.manager.state['properties'][self.unit] = copy.deepcopy(systemd._MISSING_TIMER)
            self.manager.sync()
            self.manager.serial += 1
            removed = {'sender':self.manager.epoch, 'headerPath':'/org/freedesktop/systemd1', 'name':self.unit,
                       'objectPath':systemd._load_object_path(self.unit), 'cookie':self.manager.serial}
            gone = 2
        else:
            after = copy.deepcopy(self.manager.state['properties'][self.unit])
            refs_after = list(self.manager.refs[self.unit])
        return {'schema':'friday-native-unit-reference-release/v2', 'operation':'UnrefUnit',
            'sequence':self.sequence, 'status':'RELEASED', 'expected':copy.deepcopy(expected), 'gc':gc,
            'removed':removed, 'noSuchUnit':gone, 'after':after, 'refsAfter':refs_after,
            **{key:self.proof[key] for key in ('pid','startTicks','sourceSha256','unit','uid','gid','groups',
                                              'sender','managerEpoch','objectPath')},
            'calls':[{'method':'UnrefUnit', 'unit':self.unit}], 'connectionClosed':True}


class SyntheticTypedManager:
    """Explicit fake manager; fixed syscall disk changes and pure validators are real."""
    def __init__(self, testcase):
        self.case, self.state, self.calls, self.holders = testcase, testcase.manager, [], []
        self.serial = 700000
        self.epoch, self.refs, self.wanted = ':1.9', {}, set()
        self.proof_attack = None
        self.before_mutation = None
        self.after_mutation = None

    def subject(self):
        self.serial += 1
        return {'pid':self.serial, 'startTicks':self.serial+100,
                'sourceSha256':digest(systemd._source_bytes())}

    def deadline(self, value):
        if type(value) not in (int,float) or time.monotonic() >= value:
            raise systemd.Refused('AUTHORITY_EXPIRED')

    def before(self, operation, unit, before, deadline):
        self.deadline(deadline)
        if self.before_mutation:
            self.before_mutation(operation, unit)
        self.case.assertEqual(self.state['properties'][unit], before, 'SYNTHETIC manager before-image')

    def finish(self, operation, unit, proof):
        self.calls.append((operation, unit))
        self.sync()
        if self.after_mutation:
            self.after_mutation(operation, unit)
        if self.proof_attack:
            self.proof_attack(operation, unit, proof)
        return proof

    def sync(self):
        timers, services = {}, {}
        for lane in n._operator.LANES:
            props = self.state['properties'][timer_name(lane)]
            if props['LoadState'] == 'loaded':
                timers[lane] = {'enabled':props['UnitFileState']=='enabled',
                    'active':props['ActiveState']=='active', 'lastTrigger':props['LastTriggerUSec']}
            props = self.state['properties'][service_name(lane)]
            services[lane] = {'active':props['ActiveState'] not in ('inactive','failed'),
                'pid':int(props['MainPID'] or '0'), 'cgroupPids':[],
                'invocation':props['InvocationID'], 'properties':copy.deepcopy(props)}
        self.state['timers'], self.state['services'] = timers, services

    def collectable(self, unit):
        """SYNTHETIC GC model (A1/A2 are native validation gates): an
        unreferenced inactive unit with no in-memory Wants= dependency."""
        props = self.state['properties'][unit]
        return (not self.refs.get(unit) and unit not in self.wanted and
                (props['ActiveState'], props['SubState']) == ('inactive', 'dead'))

    def reference(self, owner, home, unit, before, *, deadline_monotonic=None, policy=None, **kwargs):
        self.before('RefUnit', unit, before, deadline_monotonic)
        after = copy.deepcopy(before); branch = 'loaded'
        if policy is not None:
            # The single RefUnit loads the fragment the file-only CAS wrote.
            self.case.assertEqual(contracts.collector.inventory(policy['unit_install_dir']), policy['file_state'])
            after = systemd._unit_load_policy(before, unit=unit, operation='LoadUnit', **policy)
            self.state['properties'][unit] = copy.deepcopy(after); branch = 'missing'
            self.sync()
        holder = SyntheticHolder(self, owner, unit, before, after, branch)
        self.holders.append(holder)
        return self.finish('RefUnit', unit, holder)

    def timer(self, owner, home, operation, unit, before, *, deadline_monotonic=None, **kwargs):
        self.before(operation, unit, before, deadline_monotonic)
        props = copy.deepcopy(before)
        if operation == 'StartUnit':
            props.update(ActiveState='active', SubState='waiting',
                InvocationID=format(self.serial+1, '032x'), NextElapseUSecRealtime='')
        else:
            props.update(ActiveState='inactive', SubState='dead', NextElapseUSecRealtime='')
        subject = self.subject()
        proof = {'schema':'friday-native-systemd-job/v1', 'operation':operation, 'unit':unit,
            'jobPath':'/org/freedesktop/systemd1/job/'+str(self.serial), 'jobId':self.serial,
            'result':'done', 'properties':props, **subject, 'foreignJobs':[]}
        projected = systemd.project_timer_activation(before, proof, unit=unit,
            operation=operation, source_sha256=subject['sourceSha256'])
        self.state['properties'][unit] = projected
        return self.finish(operation, unit, proof)

    def files(self, owner, home, operation, unit, before, *, unit_install_dir, unit_file,
              file_state, deadline_monotonic=None, **kwargs):
        self.before(operation, unit, before, deadline_monotonic)
        self.case.assertEqual(contracts.collector.inventory(unit_install_dir), file_state)
        directory, target, link = systemd._unit_file_policy(before, unit=unit, operation=operation,
            unit_install_dir=unit_install_dir, unit_file=unit_file, file_state=file_state)
        path = Path(directory)/link
        old = copy.deepcopy(file_state.get(link, {'type':'ABSENT'}))
        self.deadline(deadline_monotonic)
        if operation == 'EnableUnitFiles':
            os.symlink(target, path)
        else:
            path.unlink()
        after = contracts.collector.inventory(directory)
        proof = {'schema':'friday-native-unit-files/v1', 'operation':operation, 'unit':unit,
            'result':'done', 'properties':copy.deepcopy(before),
            'changes':[['symlink',str(path),target]] if operation=='EnableUnitFiles' else [['unlink',str(path),'']],
            'fileState':after, 'fileChanges':[{'path':str(path), 'before':old,
                'after':copy.deepcopy(after.get(link, {'type':'ABSENT'}))}],
            'carriesInstallInfo':True if operation=='EnableUnitFiles' else None,
            'signals':['UnitFilesChanged'], **self.subject(), 'foreignJobs':[]}
        systemd.project_unit_file_change(before, proof, unit=unit, operation=operation,
            source_sha256=proof['sourceSha256'], unit_install_dir=directory,
            unit_file=unit_file, file_state=file_state)
        self.case.assertEqual(proof['properties'], before, 'UnitFileState cache stays unchanged until Reload')
        return self.finish(operation, unit, proof)

    def reload(self, owner, home, before, *, unit_install_dir, unit_files, pin_file,
               loaded_pins, disk_pins, file_state=None, held=None, deadline_monotonic=None, **kwargs):
        self.deadline(deadline_monotonic)
        self.case.assertEqual({name:self.state['properties'][name] for name in before}, before)
        for name,props in (held or {}).items():
            self.case.assertEqual(self.state['properties'][name], props)
        self.case.assertEqual(contracts.collector.inventory(unit_install_dir), file_state)
        for path,ref in unit_files.items():
            self.case.assertEqual(contracts.collector.inventory(path)[''], ref['row'])
            self.case.assertEqual(Path(path).read_text(), ref['text'])
        policy = dict(unit_install_dir=unit_install_dir, unit_files=unit_files, pin_file=pin_file,
                      loaded_pins=loaded_pins, disk_pins=disk_pins, file_state=file_state)
        if held is not None: policy['held'] = held
        loaded = systemd._reload_policy(before, **policy)
        props = systemd._reload_disk_properties(before, unit_install_dir, unit_files, file_state)
        props.update(systemd._held_reload_policy(held, unit_install_dir, file_state))
        # Reload rebuilds in-memory Wants= from the install links on disk.
        self.wanted = {name for name in props if name.endswith('.timer') and
                       'timers.target.wants/'+name in (file_state or {})}
        self.deadline(deadline_monotonic)
        proof = {'schema':'friday-native-manager-reload/v1', 'operation':'Reload', 'result':'done',
            'properties':props, 'loadedPins':loaded,
            'files':{path:copy.deepcopy(ref['row']) for path,ref in unit_files.items()},
            'fileState':copy.deepcopy(file_state), 'fileChanges':[], 'signals':[True,False],
            **self.subject(), 'foreignJobs':[]}
        systemd.project_manager_reload(before, proof, source_sha256=proof['sourceSha256'], **policy)
        self.state['properties'].update(copy.deepcopy(props))
        for lane in n._operator.LANES:
            self.state['loaded'][lane] = copy.deepcopy(loaded[service_name(lane)])
        return self.finish('Reload', None, proof)

    def load(self, owner, home, operation, unit, before, *, unit_install_dir, unit_file,
             file_state, retire_activation=None, deadline_monotonic=None, **kwargs):
        # Tripwire: the accepted R2 path has no LoadUnit/RetireUnit compound.
        self.calls.append(('FORBIDDEN-'+operation, unit))
        raise AssertionError('LoadUnit/RetireUnit compound helper must not be called')
        self.before(operation, unit, before, deadline_monotonic)
        self.case.assertEqual(contracts.collector.inventory(unit_install_dir), file_state)
        policy = dict(unit_install_dir=unit_install_dir, unit_file=unit_file,
                      file_state=file_state, retire_activation=retire_activation)
        props = systemd._unit_load_policy(before, unit=unit, operation=operation, **policy)
        path = systemd._load_object_path(unit)
        proof = {'schema':'friday-native-unit-load/v1', 'operation':operation, 'unit':unit,
            'objectPath':path, 'result':'done', 'properties':props,
            'calls':[{'method':method, 'unit':unit, 'path':path} for method in
                (('LoadUnit','RefUnit','UnrefUnit') if operation=='LoadUnit' else ('LoadUnit',))],
            'signals':[{'stage':'load', 'member':'UnitNew' if operation=='LoadUnit' else 'PropertiesChanged',
                'unit':unit, 'path':path, 'interface':'' if operation=='LoadUnit' else 'org.freedesktop.systemd1.Unit'}],
            'foreignJobs':[], 'fileState':copy.deepcopy(file_state), **self.subject()}
        if retire_activation is not None:
            proof['retireActivationSha256'] = systemd._retire_activation_sha256(retire_activation)
        systemd.project_unit_load(before, proof, unit=unit, operation=operation,
            source_sha256=proof['sourceSha256'], **policy)
        self.state['properties'][unit] = props
        return self.finish(operation, unit, proof)


class TypedCanonicalRestoreTests(base.CanonicalRestoreTests):
    capture_class = FullUnitPrivateCapture

    def setUp(self):
        self.chain_observations, self.hidden_unit_files = [], set()
        self.assertEqual(os.getgroups(), [],
            'Real FF requires the documented owner invocation with setpriv --clear-groups')
        super().setUp()
        # The base provides real private Git history. Rebind every Capture,
        # release reference, plan, backend and original FD to the typed fixture.
        self.close_resources()
        self.original_fds = {}
        self.vault = self.root/'typed-vault'
        (self.vault/'transactions').mkdir(parents=True, mode=0o700)
        self.config['vaultRoot'] = str(self.vault)
        self.pin_file.unlink()
        self.pin_file = self.units/'jcv-podcast@.service.d/pins.conf'
        self.pin_file.parent.mkdir()
        self.config['pinFile'] = str(self.pin_file)
        self.new_unit = timer_name(n._operator.DEADLINE)
        (self.units/self.new_unit).unlink()
        self.wants = self.units/'timers.target.wants'
        self.wants.mkdir()
        (self.wants/'unrelated-sentinel').write_bytes(b'original directory must survive\n')
        (self.units/'unrelated-sentinel').write_bytes(b'full inventory sibling\n')
        template = self.units/'jcv-podcast@.service'
        template.write_text('[Unit]\nDescription=Private template\n[Service]\nType=oneshot\nExecStart=/usr/bin/true\n')
        pins = copy.deepcopy(self.baseline.snapshot['pins']['disk'])
        self.pin_file.write_text('[Service]\n'+''.join(
            'Environment='+systemd._PIN_KEYS[key]+'='+pins[key]+'\n' for key in systemd._PIN_KEYS))
        self.old_active = n._operator.OLD_LANES[0]
        props = {}
        for index,lane in enumerate(n._operator.LANES):
            unit = timer_name(lane)
            if lane == n._operator.DEADLINE:
                props[unit] = copy.deepcopy(systemd._MISSING_TIMER)
            else:
                (self.units/unit).write_text(timer_text(lane, 'Private original '+lane))
                active, enabled = lane==self.old_active, index%2==0
                if enabled:
                    os.symlink(str(self.units/unit), self.wants/unit)
                props[unit] = dict(zip(systemd.PROPS, ('loaded','active' if active else 'inactive',
                    'waiting' if active else 'dead','enabled' if enabled else 'disabled','','',
                    str(self.units/unit),'',format(100+index,'032x') if active else '',
                    'success','','')))
            props[service_name(lane)] = dict(zip(systemd.PROPS, ('loaded','inactive','dead','static','0','',
                str(template),str(self.pin_file),'','success','','')))
        self.manager = {'loaded':{lane:copy.deepcopy(pins) for lane in n._operator.LANES},
                        'timers':{}, 'services':{}, 'properties':props}
        self.synthetic = SyntheticTypedManager(self)
        self.synthetic.sync()
        self.release['id'] = 'SYNTHETIC-PRIVATE-TYPED-RESTORE'
        refs = {}
        for name in n._operator.INSTALL_UNITS:
            path = self.root/('target-'+name)
            path.write_text(timer_text(name[len('jcv-podcast-'):-len('.timer')], 'Private reviewed target '+name))
            refs[name] = {'path':str(path), 'bytes':path.stat().st_size, 'sha256':digest(path.read_bytes())}
        self.release['unitRefs'] = refs
        raw_systemd, raw_transaction = (HERE/'native_systemd.py').read_bytes(), (HERE/'native_transaction.py').read_bytes()
        self.source_shas = {'native_systemd.py':digest(raw_systemd), 'native_transaction.py':digest(raw_transaction),
                           'native_adapter.py':digest((HERE/'native_adapter.py').read_bytes())}
        self.patch_attr(systemd, '_VERIFIED_BUNDLE', MappingProxyType({'native_systemd.py':raw_systemd}))
        self.patch_attr(transaction, '_VERIFIED_BUNDLE', MappingProxyType({'native_transaction.py':raw_transaction}))
        self.patch_attr(n, '_PINNED_NATIVE_MODULES', {'native_trust':trust, 'native_capture':capture,
            'native_transaction':transaction, 'native_systemd':systemd})
        self.patch_attr(n, '_BOOTSTRAP_RECHECK', lambda:None)  # SYNTHETIC bootstrap approval.
        self.patch_attr(contracts, 'native_systemd', systemd)
        for name,method in [('run_unit_reference',self.synthetic.reference), ('run_timer_job',self.synthetic.timer),
                            ('run_unit_file_change',self.synthetic.files), ('run_manager_reload',self.synthetic.reload),
                            ('run_unit_load',self.synthetic.load)]:
            self.patch_attr(systemd, name, method)
        self.observer = self.capture_class(self.config, self.release, self.manager)
        self.observer.case = self
        self.baseline = self.observer.read()
        self.plan = n.Plan(before=copy.deepcopy(self.baseline.snapshot), target=self.release['source']['head'],
            package_sha='1'*64, operator_sha='2'*64, reviewed_plan_sha='3'*64,
            target_config=digest(self.target_file.read_bytes()), unit_shas={key:value['sha256'] for key,value in refs.items()},
            changed_paths=('source.txt',), backup_upper_bytes=1024*1024,
            lease_token='private-typed-restore-fixture-0001', deadline_enabled=True, deadline_active=True)
        raw = n._freeze({'release':self.release['id'], 'plan':n._plan_dict(self.plan)})
        self.release.update(baseline=n.capture_document(self.baseline),
            planDigest=contracts.guard._digest(n._plan_dict(self.plan)), planFileSha256=digest(raw),
            baselineSemanticSha256=digest(contracts.guard._semantic(n.capture_document(self.baseline)).encode()),
            hostConfigSha256=contracts.guard._digest(self.config), configIdentity=copy.deepcopy(self.config['identity']),
            configRepo=str(self.repo), configOwner=copy.deepcopy(self.config['owner']))
        self.release._private['planBytes'] = raw
        self.backend = SyntheticVerifyBackend(self.config, contracts, self.release, self.observer)
        self.backends.append(self.backend)
        self.observer.backend = self.backend
        self.apply_session = self.session('apply')
        self.tx, self.lease, self.permit = None, None, None
        self.expected, self.phase = self.baseline, n._phase(n.capture_document(self.baseline), self.release['id'], 0)
        self.original_paths = {}
        self.original_absent = set()
        for key,row in self.baseline.private_catalog.items():
            path = self.backend._catalog_path(key)
            if row['type']=='ABSENT':
                self.original_absent.add(path)
            elif row['type'] in ('file','symlink'):
                self.original_paths[path] = {key:copy.deepcopy(value) for key,value in row.items() if key!='pathSha256'}
        self.original_fds = {path:os.open(path,
            (os.O_PATH if row['type']=='symlink' else os.O_RDONLY)|os.O_NOFOLLOW|os.O_CLOEXEC)
            for path,row in self.original_paths.items()}
        self.original_bytes = {path:os.pread(self.original_fds[path],row['bytes'],0)
                               for path,row in self.original_paths.items() if row['type']=='file'}
        self.originals = {path:(row['dev'],row['ino'],row.get('sha256')) for path,row in self.original_paths.items()}
        self.production_exceptions = []
        self.boundary_differences = []

    def patch_attr(self, target, name, value):
        context = patch.object(target, name, value, create=True)
        context.start()
        self.addCleanup(context.stop)

    def run_traced(self, callback):
        traced_modules = {n.__name__, transaction.__name__, systemd.__name__}
        def trace(frame, event, arg):
            if event=='call' and frame.f_globals.get('__name__') not in traced_modules:
                return None
            if event=='exception' and isinstance(arg[1], (n.Refused, systemd.Refused)):
                filename = Path(frame.f_code.co_filename)
                if filename.name.startswith('native_'):
                    self.production_exceptions.append((filename.name, frame.f_lineno, frame.f_code.co_name, str(arg[1])))
                    if filename.name=='native_adapter.py' and frame.f_code.co_name=='check' and str(arg[1])=='FULL_CAPTURE_DRIFT':
                        left = json.loads(contracts.guard._semantic(frame.f_locals['document']))
                        right = json.loads(contracts.guard._semantic(frame.f_locals['actual_document']))
                        def compare(expected, actual, path=''):
                            if type(expected) is dict and type(actual) is dict:
                                for key in sorted(set(expected)|set(actual)):
                                    if key not in expected or key not in actual:
                                        self.boundary_differences.append((path+'/'+key, expected.get(key), actual.get(key)))
                                    else:
                                        compare(expected[key], actual[key], path+'/'+key)
                            elif expected != actual:
                                self.boundary_differences.append((path,expected,actual))
                        compare(left,right)
                        self.boundary_differences.append(('stage', frame.f_locals['stage']))
            return trace
        previous = sys.gettrace()
        sys.settrace(trace)
        try:
            return callback()
        finally:
            sys.settrace(previous)

    def _apply_full_base(self):
        result = self.run_traced(self.apply_session.execute)
        self.tx = {'id':result['transaction']}
        self.assertEqual(result['status'], 'COMMITTED',
            json.dumps({'result':result, 'productionExceptions':self.production_exceptions,
                        'boundaryDifferences':self.boundary_differences,
                        'sourceSha256':self.source_shas,
                        'pureIoAttempts':getattr(self,'pure_io_attempts',[])}, sort_keys=True))
        self.history = self.backend._verified_history(self.tx['id'])
        self.expected, self.phase = self.history['expected'], self.history['phase']
        self.lease = self.backend._leases[self.tx['id']]
        return self.history

    def begin_typed(self):
        self.permit = self.apply_session.authorize()
        self.boundary = n._Boundary(self.apply_session)
        self.tx = self.backend.begin(self.plan, self.baseline, {'apply':self.permit}, boundary=self.boundary)
        self.boundary = None
        owner = self.config['owner']
        self.lease = self.backend.checked_lease(self.tx, self.plan, owner['uid'], owner['gid'],
                                               contracts.guard._digest(self.release['source']))

    def assert_original_rows(self):
        for path,row in self.original_paths.items():
            self.assertEqual(contracts.collector.inventory(path)[''], row, str(path))
            st = os.fstat(self.original_fds[path])
            self.assertEqual((st.st_dev,st.st_ino), (row['dev'],row['ino']), str(path))
            if row['type']=='file':
                self.assertEqual(os.pread(self.original_fds[path],row['bytes'],0), self.original_bytes[path])
        for path in self.original_absent:
            self.assertFalse(os.path.lexists(path), str(path))

    def assert_restore_refused_without_product_change(self, pattern, *, wal_unchanged=True):
        before, manager = self.product_state(), copy.deepcopy(self.manager)
        calls = list(self.synthetic.calls)
        wal = (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes()
        with self.assertRaisesRegex(n.Refused, pattern):
            self.fresh_restore().restore(self.tx['id'])
        self.assertEqual(self.product_state(), before)
        self.assertEqual(self.manager, manager)
        self.assertEqual(self.synthetic.calls, calls)
        after_wal = (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes()
        if wal_unchanged:
            self.assertEqual(after_wal, wal)
        else:
            added = [json.loads(row) for row in after_wal[len(wal):].splitlines()]
            self.assertEqual(len(added), 1)
            self.assertEqual((added[0]['state'],added[0]['intent']['kind']), ('INTENT','guard-acquire'))
            self.assertIsNone(added[0]['after'])
        self.assertFalse(self.backend._leases.get(self.tx['id']) and self.backend._leases[self.tx['id']].fd)

    def witness(self, kind, *, activation=None):
        found = [row for row in self.history['outcomes'] if row['kind']==kind and
                 (activation is None or (row['proof'].get('activation') or {}).get('operation')==activation)]
        self.assertTrue(found)
        return self.backend._txdir(self.tx['id'])/('native-witness-'+str(found[-1]['sequence'])+'.json')

    def test_full_typed_apply_fresh_restore_keeps_original_inodes_and_derived_activation(self):
        original_predict = transaction.NativeBackend.predict
        self.pure_predictions = []
        self.pure_io_attempts = []
        def predict_without_io(backend, expected, phase, intent, outcome):
            self.pure_predictions.append(intent['kind'])
            def unexpected_io(*_args, **_kwargs):
                frame, stack = sys._getframe(1), []
                for _ in range(8):
                    if frame is None: break
                    stack.append((frame.f_code.co_filename, frame.f_lineno, frame.f_code.co_name))
                    frame = frame.f_back
                self.pure_io_attempts.append((intent['kind'], stack))
                raise AssertionError('predict must use frozen evidence without I/O')
            with patch.object(backend, '_records', unexpected_io), \
                 patch.object(backend, '_verified_history', unexpected_io), \
                 patch.object(Path, 'read_bytes', unexpected_io), \
                 patch.object(os, 'open', unexpected_io), \
                 patch.object(os, 'stat', unexpected_io), \
                 patch.object(os, 'lstat', unexpected_io), \
                 patch.object(subprocess, 'run', unexpected_io):
                return original_predict(backend, expected, phase, intent, outcome)
        self.patch_attr(transaction.NativeBackend, 'predict', predict_without_io)
        # Actual capacity may change between approval and begin. This private
        # file is outside the captured product; only the existing freeBytes
        # semantic normalization may account for it, never a fresh baseline.
        capacity_file = self.root/'outside-product-capacity.bin'
        with capacity_file.open('wb') as stream:
            stream.write(b'private capacity regression\n' * 131072)
            stream.flush()
            os.fsync(stream.fileno())
        history = self.apply_full()
        self.assertNotEqual(history['baseline'].snapshot['freeBytes'], self.plan.before['freeBytes'])
        old_unit = timer_name(self.old_active)
        original_id = self.baseline.private_observations['unitProperties'][old_unit]['InvocationID']
        applied_id = history['expected'].private_observations['unitProperties'][old_unit]['InvocationID']
        self.assertNotEqual(applied_id, original_id)
        self.assertEqual(len(self.backend.synthetic_verify_calls), len(n._operator.LANES))
        apply_kinds = [row['kind'] for row in history['outcomes']]
        self.assertIn('ff', apply_kinds)
        self.assertIn('reload', apply_kinds)
        ff = next(row['proof']['child'] for row in history['outcomes'] if row['kind']=='ff')
        self.assertNotEqual(ff['pid'], os.getpid())
        self.assertGreater(ff['startTicks'], 0)
        self.assertEqual(ff['sourceSha256'], self.source_shas['native_transaction.py'])
        self.assertEqual(len([row for row in history['outcomes'] if row['kind']=='unit' and row['proof']['creates']]), 1)
        self.assertEqual([row['proof']['unit'] for row in history['outcomes'] if row['kind']=='unit-reference-acquire'],
                         [self.new_unit])
        kinds = [row['kind'] for row in history['outcomes']]
        self.assertEqual(kinds.index('unit-reference-acquire'),
                         1+max(i for i,row in enumerate(history['outcomes']) if row['kind']=='unit' and row['proof']['creates']))
        self.assertLess(kinds.index('guard-reference-release'), kinds.index('guard-close'))
        self.assertFalse(any(call[0].startswith('FORBIDDEN-') or call[0] in ('LoadUnit','RetireUnit')
                             for call in self.synthetic.calls))
        self.assertEqual(self.manager['properties'][self.new_unit]['UnitFileState'], 'enabled')
        before_restore = len(self.synthetic.calls)
        restore = self.fresh_restore()
        result = self.run_traced(lambda:restore.restore(self.tx['id']))
        self.assertEqual(result, {'status':'RESTORED', 'transaction':self.tx['id']},
            json.dumps({'result':result, 'productionExceptions':self.production_exceptions,
                        'boundaryDifferences':self.boundary_differences,
                        'sourceSha256':self.source_shas}, sort_keys=True))
        final = self.backend._verified_history(self.tx['id'])
        target = self.backend.derive_restore_target(self.tx['id'], final)
        actual = self.observer.read()
        self.assertEqual(contracts.guard._semantic(n.capture_document(actual)),
                         contracts.guard._semantic(n.capture_document(target)))
        self.assertEqual(contracts.guard._semantic(n.capture_document(final['expected'])),
                         contracts.guard._semantic(n.capture_document(target)))
        self.assert_original_rows()
        props = self.manager['properties']
        self.assertEqual(props[self.new_unit], systemd._MISSING_TIMER)
        self.assertNotIn(n._operator.DEADLINE, self.manager['timers'])
        self.assertNotEqual(props[old_unit]['InvocationID'], applied_id)
        self.assertNotEqual(props[old_unit]['InvocationID'], original_id)
        self.assertEqual(props[old_unit]['LastTriggerUSec'],
                         self.baseline.private_observations['unitProperties'][old_unit]['LastTriggerUSec'])
        self.assertEqual(final['state'], 'RESTORED')
        self.assertFalse(self.backend._original_fds)
        self.assertFalse(self.backend._original_parent_fds)
        self.assertTrue(all(not holder.live for holder in self.synthetic.holders))
        calls = self.synthetic.calls[before_restore:]
        self.assertFalse(any(call[0].startswith('FORBIDDEN-') for call in calls))
        # Fresh leg: new restore-owned holders, never a resurrected apply FD.
        self.assertEqual(calls[:2], [('RefUnit', old_unit), ('RefUnit', self.new_unit)])
        self.assertIn(('Reload', None), calls)
        # A1: the created unit's own release follows the restore reload.
        self.assertLess(calls.index(('Reload',None)), calls.index(('UnrefUnit',self.new_unit)))
        self.assertLess(calls.index(('UnrefUnit',self.new_unit)), calls.index(('StartUnit',old_unit)))
        self.assertEqual(calls[-1], ('UnrefUnit', old_unit))
        self.assertEqual([c for c in calls if c[0] in ('RefUnit','UnrefUnit')],
                         [('RefUnit',old_unit),('RefUnit',self.new_unit),('UnrefUnit',self.new_unit),('UnrefUnit',old_unit)])
        self.assertEqual(self.git('symbolic-ref','HEAD').decode().strip(), 'refs/heads/'+self.branch)
        self.assertEqual(self.git('rev-parse','HEAD').decode().strip(), self.plan.before['repo']['head'])
        self.assertTrue(any(phase['lease'] and phase['lease']['state']=='marker' for phase in self.observer.seen))
        self.assertTrue({'guard-close', 'restore-unit', 'restore-timer', 'restore-reload', 'restore-step'} <=
                        set(self.pure_predictions))

    def test_foreign_lasttrigger_refuses_full_scope_without_normalization(self):
        self.apply_full()
        self.manager['properties'][timer_name(self.old_active)]['LastTriggerUSec'] = 'foreign-trigger'
        self.synthetic.sync()
        self.assert_restore_refused_without_product_change('FULL_CAPTURE_DRIFT', wal_unchanged=False)
        self.assertEqual(self.manager['properties'][timer_name(self.old_active)]['LastTriggerUSec'], 'foreign-trigger')

    def test_foreign_service_property_outside_restore_timer_scope_is_preserved(self):
        self.apply_full()
        unit = service_name(n._operator.OLD_LANES[-1])
        self.manager['properties'][unit]['Result'] = 'foreign-result'
        self.synthetic.sync()
        self.assert_restore_refused_without_product_change('FULL_CAPTURE_DRIFT', wal_unchanged=False)
        self.assertEqual(self.manager['properties'][unit]['Result'], 'foreign-result')

    def test_missing_timer_event_witness_refuses_before_any_restore_change(self):
        self.apply_full()
        self.witness('timer', activation='StartUnit').unlink()
        self.assert_restore_refused_without_product_change('NATIVE_WITNESS_MISSING')

    def test_reload_witness_illegal_source_proof_refuses_immutable_history(self):
        self.apply_full()
        path = self.witness('reload')
        document = json.loads(path.read_bytes())
        document['proof']['sourceSha256'] = 'f'*64
        path.write_bytes(n._freeze(document))
        self.assert_restore_refused_without_product_change('NATIVE_WITNESS_MISMATCH')

    def test_retained_lease_lost_original_reference_never_fresh_reacquires(self):
        self.begin_typed()
        table = n.closed_apply_table(self.plan)
        prefix = table[:table.index(n.closed_actions(self.plan)[0])+1]
        self.assertEqual(prefix[:2], ('guard-acquire', {'kind':'guard-reference-acquire','unit':timer_name(self.old_active)}))
        self.declare(*table)
        for action in prefix:
            self.step(action)
        unit = timer_name(self.old_active)
        holder = self.backend._unit_references[self.tx['id']][unit]
        holder.live = False  # SYNTHETIC manager connection loss, original lease remains real.
        original_bindings = copy.deepcopy(self.lease.reference_bindings)
        fds = self.lease.fd, self.lease.marker_fd
        custody = self._custody_descriptors()
        before, calls = self.product_state(), list(self.synthetic.calls)
        wal = (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes()
        result = self.apply_session._recover(self.tx['id'], self.lease)
        self.assertEqual(result, {'status':'HELD_REQUIRES_OWNER','transaction':self.tx['id']})
        self.assertEqual(self.product_state(), before)
        self.assertEqual(self.synthetic.calls, calls)
        self.assertEqual(self.backend._unit_references[self.tx['id']][unit], holder)
        self.assertEqual(self.lease.reference_bindings, original_bindings)
        self.assertEqual((self.lease.fd,self.lease.marker_fd), fds)
        self.assertEqual(self._custody_descriptors(), custody)
        self.assertEqual((self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes(), wal)
        for fd in fds:
            os.fstat(fd)
        self.assertEqual(self.gate.issued[-1].bindings['operation'], 'restore')

    def test_expired_permit_at_actual_boundary_preserves_reference_and_product(self):
        self.begin_typed()
        table = n.closed_apply_table(self.plan)
        self.declare(*table)
        for action in table[:table.index('marker-publish')+1]:
            self.step(action)
        before, calls = self.product_state(), list(self.synthetic.calls)
        self.observer.after_read = lambda phase:setattr(self, 'clock_value', self.clock_value+1000)
        with self.assertRaisesRegex(n.Refused, 'PERMIT_EXPIRED'):
            self.step(table[table.index('marker-publish')+1])
        self.assertEqual(self.product_state(), before)
        self.assertEqual(self.synthetic.calls, calls)
        self.assertTrue(self.lease.check(True))

    # ---- R2 single-primitive consumer matrix (actual NativeSession/Backend) ----

    def wal_rows(self):
        return [json.loads(row) for row in (self.backend._txdir(self.tx['id'])/'wal.jsonl').read_bytes().splitlines()]

    def execute_with(self, before_step=None, wrap_intent=None):
        """Run the real execute; ``before_step(action)`` runs just before the
        backend step for that root row (an attack/cutpoint seam)."""
        original_step, original_intent = self.backend.step, self.backend.intent
        def step(tx, expected, phase, action, permits, lease, boundary):
            if before_step is not None: before_step(action)
            return original_step(tx, expected, phase, action, permits, lease, boundary)
        self.backend.step = step
        if wrap_intent is not None:
            self.backend.intent = lambda tx, expected, phase, action: wrap_intent(original_intent, tx, expected, phase, action)
        try:
            result = self.run_traced(self.apply_session.execute)
        finally:
            self.backend.step, self.backend.intent = original_step, original_intent
        self.tx = {'id':result['transaction']}
        return result

    def manager_calls(self, start=0):
        return [c for c in self.synthetic.calls[start:] if c[0] in
                ('RefUnit','UnrefUnit','StartUnit','StopUnit','Reload','LoadUnit','RetireUnit',
                 'EnableUnitFiles','DisableUnitFiles') or c[0].startswith('FORBIDDEN-')]

    def test_tampered_returned_sealed_intent_stops_before_first_ref(self):
        # Root RED on 0bd0463: a tampered returned beforeSubject let RefUnit run.
        def wrap(original, tx, expected, phase, action):
            intent = original(tx, expected, phase, action)
            if intent['kind'] == 'guard-reference-acquire':
                intent = copy.deepcopy(intent); intent['beforeSubject'] = 'f'*64
            return intent
        result = self.execute_with(wrap_intent=wrap)
        self.assertEqual(result['status'], 'HELD_REQUIRES_OWNER')
        self.assertEqual(self.manager_calls(), [])
        rows = self.wal_rows()
        ref = [r for r in rows if (r.get('intent') or {}).get('kind') == 'guard-reference-acquire']
        self.assertEqual([(r['state'], r['after']) for r in ref], [('INTENT', None)])
        self.assertTrue(any('CLOSED_ACTION_SEQUENCE_INVALID' == e[3] for e in self.production_exceptions))

    def test_backend_substituted_apply_unit_never_reaches_mutation(self):
        # A backend whose OWN table later admits a foreign unit seals that
        # INTENT durably; only the root row stops it before the RefUnit.
        foreign = timer_name(n._operator.OLD_LANES[-1])
        legit = self.backend.apply_table
        calls = []
        def apply_table(plan):
            calls.append(True)
            table = list(legit(plan))
            if len(calls) > 1:   # first call is root's pre-begin equality check
                table = [{**row, 'unit':foreign} if type(row) is dict and row['kind'] == 'guard-reference-acquire'
                         else row for row in table]
            return tuple(table)
        self.patch_attr(self.backend, 'apply_table', apply_table)
        def wrap(original, tx, expected, phase, action):
            if type(action) is dict and action.get('kind') == 'guard-reference-acquire':
                action = {**action, 'unit':foreign}
            return original(tx, expected, phase, action)
        result = self.execute_with(wrap_intent=wrap)
        self.assertEqual(result['status'], 'HELD_REQUIRES_OWNER')
        self.assertEqual(self.manager_calls(), [])
        sealed = [r['intent'] for r in self.wal_rows() if r['state'] == 'INTENT' and
                  r['intent']['kind'] == 'guard-reference-acquire']
        self.assertEqual([i['action']['unit'] for i in sealed], [foreign])
        self.assertTrue(any(e[3] == 'CLOSED_ACTION_SEQUENCE_INVALID' for e in self.production_exceptions))

    def test_restore_backend_table_attacks_refuse_with_zero_mutation(self):
        self.apply_full()
        before, manager = self.product_state(), copy.deepcopy(self.manager)
        def attacks(table):
            rows = list(table)
            first = next(i for i,row in enumerate(rows) if type(row) is dict and row['kind'] == 'restore-reference-acquire')
            yield 'insert', rows[:first]+[{'kind':'restore-timer','stage':'resume','lane':self.old_active,
                                           'causes':rows[first]['causes']}]+rows[first:]
            yield 'reorder', rows[:first]+[rows[first+1], rows[first]]+rows[first+2:]
            yield 'duplicate', rows[:1]+rows[:1]+rows[1:]
            yield 'foreign-unit', rows[:first]+[{**rows[first], 'unit':timer_name(n._operator.OLD_LANES[-1])}]+rows[first+1:]
            yield 'foreign-cause', rows[:first]+[{**rows[first], 'causes':rows[first]['causes'][:1]}]+rows[first+1:]
        for name, attack in attacks(n.closed_restore_table(self.history)):
            with self.subTest(attack=name):
                calls = len(self.synthetic.calls)
                session = self.fresh_restore()
                self.patch_attr(self.backend, 'undo_actions', lambda ref, attack=attack: tuple(copy.deepcopy(attack)))
                with self.assertRaises(n.Refused):
                    session.restore(self.tx['id'])
                self.assertEqual(self.manager_calls(calls), [])
                self.assertEqual(self.product_state(), before)
                self.assertEqual(self.manager, manager)
                lease = self.backend._leases.get(self.tx['id'])
                if lease is not None and lease.fd is not None:
                    os.close(lease.fd); lease.fd = None
                break_restore = [r for r in self.wal_rows() if r['state'] in ('RESTORING','RESTORED')]
                self.assertEqual([r['after']['kind'] for r in break_restore if r.get('after')],
                                 ['guard-acquire']*len([r for r in break_restore if r.get('after')]))
                # Each attempt leaves only its own durable INTENT; clear it so
                # the next variant starts from the same COMMITTED history.
                path = self.backend._txdir(self.tx['id'])/'wal.jsonl'
                path.write_bytes(b''.join(n._freeze(r)+b'\n' for r in self.history_rows))

    def apply_full(self):
        history = self._apply_full_base()
        self.history_rows = self.wal_rows()
        return history

    def test_original_after_file_cas_foreign_injection_holds_without_ref(self):
        foreign = self.repo/'podcast/data/foreign.json'
        replayed = []
        original_unit, original_replay = self.backend._unit, self.apply_session._replay
        def unit(expected, action, spec, tx):
            result = original_unit(expected, action, spec, tx)
            if spec['creates']:
                foreign.write_bytes(b'foreign runtime write right after the file-only CAS\n')
                self.injected = (len(self.synthetic.calls), self.identity(foreign))
            return result
        def replay(tx, before, phase, result):
            replayed.append([o['kind'] for o in result['outcomes']])
            return original_replay(tx, before, phase, result)
        self.patch_attr(self.backend, '_unit', unit)
        self.patch_attr(self.apply_session, '_replay', replay)
        result = self.execute_with()
        self.assertEqual(result['status'], 'HELD_REQUIRES_OWNER')
        calls, identity = self.injected
        self.assertEqual(self.manager_calls(calls), [])          # zero Load/Ref/Unref after drift
        self.assertEqual(self.identity(foreign), identity)      # foreign bytes AND inode kept
        held = [r for r in self.wal_rows() if r['state'] == 'HELD_REQUIRES_OWNER']
        self.assertEqual(len(held), 1)
        self.assertEqual((held[0]['after']['kind'], held[0]['after']['proof']['creates']), ('unit', True))
        self.assertTrue(Path(self.units/self.new_unit).is_file())  # first file outcome is durable
        self.assertEqual(replayed[-1], ['unit'])                # root replayed the HELD prefix
        self.assertEqual(self.manager['properties'][self.new_unit], systemd._MISSING_TIMER)

    def cutpoint(self, kind, attack, *, expect_calls):
        def before_step(action):
            if (action if type(action) is str else action.get('kind')) == kind and not getattr(self, 'cut', False):
                self.cut = True; self.cut_calls = len(self.synthetic.calls); attack(action)
        result = self.execute_with(before_step)
        self.assertEqual(result['status'], 'HELD_REQUIRES_OWNER')
        self.assertTrue(self.cut)
        self.assertEqual(self.manager_calls(self.cut_calls), expect_calls)
        return result

    def test_drift_before_guard_ref_acquire_has_zero_ref(self):
        unit = timer_name(self.old_active)
        def drift(_action):
            self.manager['properties'][unit]['LastTriggerUSec'] = 'foreign-trigger'; self.synthetic.sync()
        self.cutpoint('guard-reference-acquire', drift, expect_calls=[])
        self.assertEqual(self.manager['properties'][unit]['LastTriggerUSec'], 'foreign-trigger')

    def test_expiry_at_guard_ref_boundary_has_zero_ref(self):
        def expire(_action):
            self.observer.after_read = lambda phase: setattr(self, 'clock_value', self.clock_value+1000)
        self.cutpoint('guard-reference-acquire', expire, expect_calls=[])

    def test_replaced_guard_inode_before_unit_ref_has_zero_ref(self):
        def replace(_action):
            fresh = self.root/'replacement-producer'; fresh.write_bytes(b''); fresh.replace(self.producer)
        self.cutpoint('unit-reference-acquire', replace, expect_calls=[])
        self.assertEqual(self.manager['properties'][self.new_unit], systemd._MISSING_TIMER)

    def test_changed_invocation_before_unit_release_has_zero_unref(self):
        def change(_action):
            self.manager['properties'][self.new_unit]['InvocationID'] = 'e'*32; self.synthetic.sync()
        self.cutpoint('unit-reference-release', change, expect_calls=[])
        self.assertTrue(any(h.live and h.unit == self.new_unit for h in self.synthetic.holders))

    def test_changed_result_before_guard_release_has_zero_unref(self):
        unit = timer_name(self.old_active)
        def change(_action):
            self.manager['properties'][unit]['Result'] = 'foreign-result'; self.synthetic.sync()
        self.cutpoint('guard-reference-release', change, expect_calls=[])

    def test_lost_holder_before_guard_release_has_zero_unref_and_no_reacquire(self):
        unit = timer_name(self.old_active)
        def lose(_action):
            self.backend._unit_references[self.tx_id()][unit].live = False
        self.tx_id = lambda: next(iter(self.backend._unit_references))
        self.cutpoint('guard-reference-release', lose, expect_calls=[])

    def test_unknown_partial_own_unref_is_never_resent(self):
        def partial(_action):
            holder = next(h for h in self.synthetic.holders if h.unit == self.new_unit and h.live)
            close = holder.close
            def lost_receipt(**kwargs):
                close(**kwargs)
                raise systemd.Refused('REFERENCE_HELD')
            holder.close = lost_receipt
        self.cutpoint('unit-reference-release', partial, expect_calls=[('UnrefUnit', self.new_unit)])
        rows = self.wal_rows()
        release = [r for r in rows if (r.get('intent') or {}).get('kind') == 'unit-reference-release']
        self.assertEqual([r['state'] for r in release], ['INTENT'])
        # The unknown partial stays an unadopted INTENT: recovery refuses the
        # ambiguous history and writes nothing, so no Unref is ever resent.
        self.assertEqual(rows[-1]['intent']['kind'], 'unit-reference-release')
        # (Its missing native witness is itself refused first; either way the
        # recovery cannot authenticate the history and stays HELD.)
        self.assertTrue(any(e[2] == '_verified_history' and e[3] in ('WAL_AMBIGUOUS_INTENT','NATIVE_WITNESS_MISSING')
                            for e in self.production_exceptions), self.production_exceptions)

    def failure_after(self, kind):
        """Inject a non-WAL failure right after ``kind`` was proven."""
        seen = []
        def before_step(action):
            if seen:
                self.cut_calls = len(self.synthetic.calls)
                raise n.Refused('INJECTED_AFTER_PROVEN_RELEASE')
            if (action if type(action) is str else action.get('kind')) == kind: seen.append(action)
        result = self.execute_with(before_step)
        self.assertEqual(result['status'], 'HELD_REQUIRES_OWNER')
        self.assertEqual(self.manager_calls(self.cut_calls), [])
        self.assertTrue(any(e[3] == 'RESTORE_RELEASED_HOLDER_REQUIRES_OWNER' for e in self.production_exceptions))

    def test_failure_after_unit_release_holds_without_reacquire(self):
        self.failure_after('unit-reference-release')

    def test_failure_after_guard_release_holds_without_reacquire(self):
        self.failure_after('guard-reference-release')

    def test_missing_or_tampered_reference_witness_refuses_fresh_restore(self):
        self.apply_full()
        row = next(r for r in self.history['outcomes'] if r['kind'] == 'guard-reference-acquire')
        path = self.backend._txdir(self.tx['id'])/('native-witness-'+str(row['sequence'])+'.json')
        raw = path.read_bytes()
        document = json.loads(raw); document['proof']['reference']['sender'] = ':1.666'
        path.write_bytes(n._freeze(document))
        self.assert_restore_refused_without_product_change('NATIVE_WITNESS_MISMATCH|REFERENCE_')
        path.write_bytes(raw); path.unlink()
        self.assert_restore_refused_without_product_change('NATIVE_WITNESS_MISSING')

    def test_lost_fresh_restore_holder_is_never_reacquired(self):
        self.apply_full()
        session = self.fresh_restore()
        original_step = self.backend.step
        def step(tx, expected, phase, action, permits, lease, boundary):
            if type(action) is dict and action['kind'] == 'restore-reference-release' and action['role'] == 'unit':
                self.backend._unit_references[tx['id']][action['unit']].live = False
                self.cut_calls = len(self.synthetic.calls)
            return original_step(tx, expected, phase, action, permits, lease, boundary)
        self.patch_attr(self.backend, 'step', step)
        with self.assertRaises(n.Refused):
            session.restore(self.tx['id'])
        self.assertEqual(self.manager_calls(self.cut_calls), [])
        self.assertEqual([c for c in self.synthetic.calls if c == ('RefUnit', self.new_unit)], [('RefUnit', self.new_unit)]*2)

    # ---- Pi B1: legal action + sealed digest, backend-consistent WRONG authority ----

    def tamper_spec(self, kind, mutate, role=None):
        """Make the backend's OWN spec derivation consistently wrong for one
        row (both the sealed INTENT and its preflight agree), so only root's
        independent binding can stop it before the manager call."""
        backend = self.backend; original = backend._reference_spec; state = {}
        def derive(ref, expected, action):
            spec = original(ref, expected, action)
            if action['kind'] == kind and (role is None or action.get('role') == role):
                state.setdefault('calls', len(self.synthetic.calls))
                spec = copy.deepcopy(spec); mutate(spec, expected)
            return spec
        self.patch_attr(backend, '_reference_spec', derive)
        return state

    def assert_authority_refused(self, state, code='REFERENCE_AUTHORITY_INVALID'):
        self.assertIn('calls', state, 'tampered row was never reached')
        self.assertEqual(self.manager_calls(state['calls']), [])
        self.assertTrue(any(e[0] == 'native_adapter.py' and e[3] == code
                            for e in self.production_exceptions), self.production_exceptions)

    def props_of(self, expected, unit):
        return copy.deepcopy(n.capture_document(expected)['private_observations']['unitProperties'][unit])

    def b1_apply(self, kind, mutate):
        state = self.tamper_spec(kind, mutate)
        result = self.execute_with()
        self.assertEqual(result['status'], 'HELD_REQUIRES_OWNER')
        self.assert_authority_refused(state)
        return state

    def test_b1_guard_acquire_wrong_target_refused_before_ref(self):
        # Pi B1 exact counterexample: was RefUnit(postclose) before REFERENCE_SPEC_INVALID.
        wrong = timer_name(next(l for l in n._operator.OLD_LANES if l != self.old_active))
        def mutate(spec, expected):
            spec['unit'] = wrong; spec['before'] = spec['after'] = self.props_of(expected, wrong)
        self.b1_apply('guard-reference-acquire', mutate)
        self.assertNotIn(('RefUnit', wrong), self.synthetic.calls)

    def test_b1_guard_acquire_wrong_leg_refused_before_ref(self):
        self.b1_apply('guard-reference-acquire', lambda spec, _e: spec.update(leg='restore-guard'))

    def test_b1_guard_acquire_missing_cause_refused_before_ref(self):
        self.b1_apply('guard-reference-acquire', lambda spec, _e: spec.update(causes=[]))

    def test_b1_guard_acquire_foreign_cause_refused_before_ref(self):
        self.b1_apply('guard-reference-acquire',
                      lambda spec, _e: spec.update(causes=[{'sequence':1,'intentSha256':'0'*64}]))

    def test_b1_guard_acquire_wrong_source_binding_refused_before_ref(self):
        self.b1_apply('guard-reference-acquire', lambda spec, _e: spec.update(sourceSha256='f'*64))

    def test_b1_unit_acquire_wrong_after_refused_before_ref(self):
        def mutate(spec, _expected):
            spec['after'] = {**spec['after'], 'UnitFileState':'enabled'}
        self.b1_apply('unit-reference-acquire', mutate)
        self.assertEqual(self.manager['properties'][self.new_unit], systemd._MISSING_TIMER)

    def test_b1_unit_release_operation_flipped_to_ref_refused(self):
        def mutate(spec, _expected):
            spec['acquire'] = None; spec['causes'] = []
        self.b1_apply('unit-reference-release', mutate)
        self.assertEqual([c for c in self.synthetic.calls if c == ('RefUnit', self.new_unit)], [('RefUnit', self.new_unit)])

    def test_b1_unit_release_wrong_pairing_refused_before_unref(self):
        def mutate(spec, _expected):
            guard = next(x for x in self.backend._reference_prefixes[self.tx_now()][0]
                         if json.loads(x)['kind'] == 'guard-acquire')
            other = json.loads(guard)
            spec['acquire'] = {'sequence':other['sequence'], 'intentSha256':other['intentSha256']}
            spec['causes'] = [spec['acquire']]
        self.tx_now = lambda: next(iter(self.backend._unit_references))
        self.b1_apply('unit-reference-release', mutate)

    def test_b1_unit_release_wrong_gc_refused_before_unref(self):
        def mutate(spec, _expected):
            spec['gc'] = True; spec['after'] = copy.deepcopy(systemd._MISSING_TIMER)
        self.b1_apply('unit-reference-release', mutate)

    def test_b1_guard_release_wrong_target_refused_before_unref(self):
        def mutate(spec, expected):
            spec['unit'] = self.new_unit; spec['before'] = spec['after'] = self.props_of(expected, self.new_unit)
        self.b1_apply('guard-reference-release', mutate)

    def b1_fresh_restore(self, kind, mutate, role=None):
        self.apply_full()
        session = self.fresh_restore()
        before = self.product_state()
        state = self.tamper_spec(kind, mutate, role)
        with self.assertRaises(n.Refused):
            self.run_traced(lambda: session.restore(self.tx['id']))
        self.assert_authority_refused(state)
        return state

    def test_b1_fresh_restore_acquire_wrong_target_refused_before_ref(self):
        wrong = timer_name(n._operator.OLD_LANES[-1])
        def mutate(spec, expected):
            spec['unit'] = wrong; spec['before'] = spec['after'] = self.props_of(expected, wrong)
        self.b1_fresh_restore('restore-reference-acquire', mutate, 'guard')
        self.assertNotIn(('RefUnit', wrong), self.synthetic.calls)

    def test_b1_fresh_restore_unit_release_without_gc_refused_before_unref(self):
        def mutate(spec, expected):
            spec['gc'] = False; spec['after'] = copy.deepcopy(spec['before'])
        self.b1_fresh_restore('restore-reference-release', mutate, 'unit')

    def test_b1_fresh_restore_release_wrong_pairing_refused_before_unref(self):
        def mutate(spec, _expected):
            # Pair the fresh-leg release with the APPLY guard acquire of the same
            # unit (a real, authenticated outcome) instead of this leg's acquire.
            apply = next(r for r in self.history['outcomes'] if r['kind'] == 'guard-reference-acquire'
                         and r['proof']['unit'] == spec['unit'])
            spec['acquire'] = {'sequence':apply['sequence'], 'intentSha256':apply['intentSha256']}
        self.b1_fresh_restore('restore-reference-release', mutate, 'guard')

    def test_b1_fresh_restore_acquire_wrong_leg_refused_before_ref(self):
        # Restore spec causes are copied from the sealed action by intent/step,
        # so the backend-reachable cause/leg tamper is the spec's own leg.
        self.b1_fresh_restore('restore-reference-acquire', lambda spec, _e: spec.update(leg='apply-unit'), 'unit')

    def interrupt_before(self, kind):
        def before_step(action):
            if (action if type(action) is str else action.get('kind')) == kind:
                raise n.Refused('INJECTED_BEFORE_'+kind.upper())
        return before_step

    def test_same_process_recovery_with_open_holders_restores_and_releases_own(self):
        # Positive: apply interrupted after every Ref, before commit; the SAME
        # process releases its original holders (no new acquisition).
        calls = len(self.synthetic.calls)
        result = self.execute_with(self.interrupt_before('commit-seal'))
        self.assertEqual(result['status'], 'RESTORED',
                         json.dumps({'exceptions':self.production_exceptions}, default=str))
        refs = [c for c in self.synthetic.calls[calls:] if c[0] in ('RefUnit','UnrefUnit')]
        self.assertEqual(refs, [('RefUnit', timer_name(self.old_active)), ('RefUnit', self.new_unit),
                                ('UnrefUnit', self.new_unit), ('UnrefUnit', timer_name(self.old_active))])
        self.assertEqual(self.manager['properties'][self.new_unit], systemd._MISSING_TIMER)
        self.assert_original_rows()

    def test_b1_same_process_release_wrong_pairing_refused_before_unref(self):
        original_recover = self.apply_session._recover
        def recover(transaction, lease):
            self.tamper_state = self.tamper_spec('restore-reference-release',
                lambda spec, _e: spec.update(acquire={'sequence':1, 'intentSha256':'0'*64}), 'guard')
            return original_recover(transaction, lease)
        self.patch_attr(self.apply_session, '_recover', recover)
        result = self.execute_with(self.interrupt_before('commit-seal'))
        self.assertEqual(result['status'], 'HELD_REQUIRES_OWNER')
        self.assert_authority_refused(self.tamper_state)
        self.assertNotIn(('UnrefUnit', timer_name(self.old_active)), self.synthetic.calls)


    # ---- R3: legal timer action + sealed digest, backend-consistent WRONG timerSpec ----

    def tamper_timer(self, lane, active, mutate):
        backend = self.backend; original = backend._timer_spec; state = {}
        def derive(expected, action):
            spec = original(expected, action)
            if action['lane'] == lane and action['active'] is active:
                state.setdefault('calls', len(self.synthetic.calls))
                spec = copy.deepcopy(spec); mutate(spec, expected)
            return spec
        self.patch_attr(backend, '_timer_spec', derive)
        return state

    def r3_apply(self, lane, active, mutate):
        state = self.tamper_timer(lane, active, mutate)
        result = self.execute_with()
        self.assertEqual(result['status'], 'HELD_REQUIRES_OWNER')
        self.assert_authority_refused(state, 'TIMER_AUTHORITY_INVALID')
        return state

    def test_r3_resume_wrong_unit_refused_before_start(self):
        # Root's exact counterexample: approved recording-preflight resume,
        # backend spec consistently names the inactive postclose timer.
        wrong = timer_name('postclose')
        self.assertFalse(self.manager['timers'].get('postclose', {}).get('active', False))
        self.r3_apply(self.old_active, True, lambda spec, _e: spec.update(unit=wrong))
        self.assertNotIn(('StartUnit', wrong), self.synthetic.calls)

    def test_r3_resume_noop_swallowing_start_refused(self):
        self.r3_apply(self.old_active, True, lambda spec, _e: spec.update(
            noop=True, sourceSha256=None, fileOperation=None, files=None))

    def test_r3_quiesce_wrong_source_refused_before_stop(self):
        self.r3_apply(self.old_active, False, lambda spec, _e: spec.update(sourceSha256='f'*64))

    def test_r3_quiesce_extra_file_operation_refused_before_any_call(self):
        unit = timer_name(self.old_active)
        def mutate(spec, expected):
            prefix = 'unit:'+str(self.units)
            state = {k[len(prefix)+1:] if k != prefix else '':copy.deepcopy(v)
                     for k,v in n.capture_document(expected)['private_catalog'].items()
                     if k == prefix or k.startswith(prefix+'/')}
            spec.update(fileOperation='DisableUnitFiles', files={'unit_install_dir':str(self.units),
                'unit_file':{'row':state[unit], 'text':(self.units/unit).read_text()}, 'file_state':state})
        self.r3_apply(self.old_active, False, mutate)
        self.assertTrue((self.wants/unit).is_symlink())

    def test_r3_fresh_restore_timer_wrong_unit_refused_before_job(self):
        self.apply_full()
        session = self.fresh_restore()
        wrong = timer_name('postclose')
        state = self.tamper_timer(n._operator.DEADLINE, False, lambda spec, _e: spec.update(unit=wrong))
        with self.assertRaises(n.Refused):
            self.run_traced(lambda: session.restore(self.tx['id']))
        self.assert_authority_refused(state, 'TIMER_AUTHORITY_INVALID')
        self.assertNotIn(('StopUnit', wrong), self.synthetic.calls)


    # ---- R3 correction (Pi R3-1/R3-2/Q1): wrapper decision, sealed effects, true enable policy ----

    def assert_no_outcome_for_last(self, kind, lane):
        rows = self.wal_rows()
        sealed = [r['intent'] for r in rows if r['state'] == 'INTENT' and r['intent']['kind'] == kind and
                  r['intent']['action'].get('lane') == lane]
        self.assertTrue(sealed, 'tampered row was never durably sealed')
        sha = sealed[-1]['intentSha256']
        self.assertEqual([r['state'] for r in rows if (r.get('intent') or {}).get('intentSha256') == sha and
                          r.get('after') is not None], [])

    def tamper_backend(self, name, match, mutate):
        backend = self.backend; original = getattr(backend, name); state = {}
        def derive(*args):
            value = original(*args)
            if match(*args):
                state.setdefault('calls', len(self.synthetic.calls))
                value = copy.deepcopy(value); mutate(value)
            return value
        self.patch_attr(backend, name, derive)
        return state

    def r3_fresh_restore(self, name, match, mutate):
        self.apply_full()
        session = self.fresh_restore()
        state = self.tamper_backend(name, match, mutate)
        with self.assertRaises(n.Refused):
            self.run_traced(lambda: session.restore(self.tx['id']))
        self.assert_authority_refused(state, 'TIMER_AUTHORITY_INVALID')
        self.assert_no_outcome_for_last('restore-timer', n._operator.DEADLINE)
        self.assertTrue((self.wants/self.new_unit).is_symlink())

    def r3_apply_backend(self, name, match, mutate, kind='timer', lane=None, **kwargs):
        state = self.tamper_backend(name, match, mutate) if name else kwargs['state']
        result = self.execute_with(**{k:v for k,v in kwargs.items() if k != 'state'})
        self.assertEqual(result['status'], 'HELD_REQUIRES_OWNER')
        self.assert_authority_refused(state, 'TIMER_AUTHORITY_INVALID')
        self.assert_no_outcome_for_last(kind, lane or self.old_active)
        return state

    def test_r3_apply_wrong_sealed_before_image_refused_before_job(self):
        # The backend seals effects whose before-image comes from a different
        # (consistently used) expected Capture; the action/spec stay legal.
        unit = timer_name(self.old_active); state = {}
        def wrap(original, tx, expected, phase, action):
            if (type(action) is dict and action.get('kind') == 'timer' and action['lane'] == self.old_active and
                    action['active'] is False and 'calls' not in state):
                state['calls'] = len(self.synthetic.calls)
                doc = n.capture_document(expected)
                doc['private_observations']['unitProperties'][unit]['LastTriggerUSec'] = 'sealed-other-before'
                expected = n.Capture(**doc)
            return original(tx, expected, phase, action)
        self.r3_apply_backend(None, None, None, state=state, wrap_intent=wrap)
        self.assertNotIn(('StopUnit', unit), self.synthetic.calls)


def _deadline_restore(ref, expected, action):
    return action['kind'] == 'restore-timer' and action['lane'] == n._operator.DEADLINE


def _deadline_quiesce(expected, action, *spec):
    return action['lane'] == n._operator.DEADLINE and action['active'] is False


_PROPS_SCOPE = ('private_observations', 'unitProperties')
_SCOPE_CHANGES = {
    'missing_unit_properties':lambda scope: [x for x in scope if tuple(x) != _PROPS_SCOPE],
    'extra_item':lambda scope: list(scope)+[('snapshot', 'config')],
    'duplicate_item':lambda scope: list(scope)+[list(scope)[0]],
}


def _r3_apply_scope(change):
    def test(self):
        self.r3_apply_backend('_timer_scope',
            lambda expected, action, spec: action['lane'] == self.old_active and action['active'] is False,
            lambda scope: scope.__setitem__(slice(None), change(scope)))
        self.assertNotIn(('StopUnit', timer_name(self.old_active)), self.synthetic.calls)
    return test


def _r3_restore_scope(change):
    # _restore_scope is used only for restore rows (the apply-history replay
    # uses _timer_scope), so this alters exactly the sealed restore effects.
    def test(self):
        self.r3_fresh_restore('_restore_scope',
            lambda expected, action, spec, ref=None: _deadline_restore(ref, expected, action),
            lambda scope: scope.__setitem__(slice(None), change(scope)))
    return test


def _extra_disable(self, spec):
    # A well-formed DisableUnitFiles policy for the deadline's real fragment.
    unit = spec['timerSpec']['unit']; state = contracts.collector.inventory(self.units)
    spec['timerSpec'].update(fileOperation='DisableUnitFiles', files={'unit_install_dir':str(self.units),
        'unit_file':{'row':state[unit], 'text':(self.units/unit).read_text()}, 'file_state':state})


_RESTORE_WRAPPER = {
    'wrong_decision':lambda self, spec: spec.update(decision='B3-SOMETHING-ELSE'),          # Pi R3-1
    'wrong_timer_action':lambda self, spec: spec['timerAction'].update(enabled=not spec['timerAction']['enabled']),
    'timer_spec_noop':lambda self, spec: spec['timerSpec'].update(noop=True, sourceSha256=None),
    'timer_spec_extra_file_operation':_extra_disable,
}


def _r3_restore_wrapper(mutate):
    def test(self):
        self.r3_fresh_restore('_restore_spec', _deadline_restore, lambda spec: mutate(self, spec))
    return test


def _r3_restore_source(self):
    self.r3_fresh_restore('_timer_spec', _deadline_quiesce, lambda spec: spec.update(sourceSha256='f'*64))


def _files(key, value):
    def mutate(spec):
        spec['files'][key] = value(spec) if callable(value) else value
    return mutate


_ENABLE_POLICY = {
    'file_operation_removed':lambda spec: spec.update(fileOperation=None, files=None),
    'file_operation_flipped':lambda spec: spec.update(fileOperation='DisableUnitFiles'),
    'directory':_files('unit_install_dir', '/nonexistent-elsewhere'),
    'catalog_row':lambda spec: spec['files']['unit_file']['row'].update(ino=1),
    'text':lambda spec: spec['files']['unit_file'].update(text=spec['files']['unit_file']['text']+'#'),
    'file_state':lambda spec: spec['files']['file_state'].pop('unrelated-sentinel'),
}


def _r3_enable_policy(mutate):
    # Pi Q1: the deadline row that really needs EnableUnitFiles reaches root's
    # enable branch; every policy component is bound before the file change.
    def test(self):
        def change(spec):
            self.assertEqual(spec['fileOperation'], 'EnableUnitFiles')
            mutate(spec)
        self.r3_apply_backend('_timer_spec', _deadline_quiesce, change, lane=n._operator.DEADLINE)
        self.assertFalse(os.path.lexists(self.wants/self.new_unit))
        self.assertNotIn(('EnableUnitFiles', self.new_unit), self.synthetic.calls)
    return test


for _label, _change in _SCOPE_CHANGES.items():
    setattr(TypedCanonicalRestoreTests, 'test_r3_apply_scope_'+_label+'_refused_before_job', _r3_apply_scope(_change))
    setattr(TypedCanonicalRestoreTests, 'test_r3_fresh_restore_scope_'+_label+'_refused_before_job', _r3_restore_scope(_change))
for _label, _mutate in _RESTORE_WRAPPER.items():
    setattr(TypedCanonicalRestoreTests, 'test_r3_fresh_restore_'+_label+'_refused_before_job', _r3_restore_wrapper(_mutate))
TypedCanonicalRestoreTests.test_r3_fresh_restore_timer_spec_wrong_source_refused_before_job = _r3_restore_source
for _label, _mutate in _ENABLE_POLICY.items():
    setattr(TypedCanonicalRestoreTests, 'test_r3_true_enable_'+_label+'_refused_before_file_change', _r3_enable_policy(_mutate))

class ObserverChainTypedTests(TypedCanonicalRestoreTests):
    """C1 consumer: the same typed fixture with every unit observation
    through the real observer -> validator -> Reader chain (SYNTHETIC bus).
    Owner decision B3-MANAGER-ABSENCE-20261022."""
    capture_class = ObserverChainCapture
    # Inherited covering cases re-run on the chain (not the whole matrix).
    INHERITED = ('test_full_typed_apply_fresh_restore_keeps_original_inodes_and_derived_activation',
                 'test_same_process_recovery_with_open_holders_restores_and_releases_own',
                 'test_original_after_file_cas_foreign_injection_holds_without_ref',
                 'test_b1_unit_acquire_wrong_after_refused_before_ref',
                 'test_b1_fresh_restore_unit_release_without_gc_refused_before_unref',
                 'test_r3_resume_wrong_unit_refused_before_start')

    def n_absences(self):
        return [o for o in self.chain_observations if o['absence']]

    def test_c1_file_only_after_boundary_passes_on_real_observer_before_single_ref(self):
        history = self.apply_full()
        refs = [i for i,c in enumerate(self.synthetic.calls) if c == ('RefUnit', self.new_unit)]
        self.assertEqual(len(refs), 1)
        absences = self.n_absences()
        self.assertTrue(absences, 'the approved file-only cut was never observed')
        for seen in absences:
            self.assertEqual(set(seen['absence']), {self.new_unit})
            self.assertEqual(seen['absence'][self.new_unit]['getUnit'], 'NoSuchUnit')
            self.assertEqual(seen['absence'][self.new_unit]['fragmentPath'], str(self.units/self.new_unit))
            self.assertEqual(seen['row'], systemd._MISSING_TIMER)
            self.assertIn('unit:'+str(self.units/self.new_unit), seen['phase']['unitBytes'])
        # The cut is observed (after-Boundary of the file CAS and before-Boundary
        # of the Ref) strictly before the single RefUnit; never after it in apply.
        self.assertTrue(all(seen['calls'] <= refs[0] for seen in absences))
        kinds = [row['kind'] for row in history['outcomes']]
        self.assertEqual(kinds[kinds.index('unit')+1], 'unit-reference-acquire')
        self.assertEqual(self.manager['properties'][self.new_unit]['LoadState'], 'loaded')

    def c1_held_before_ref(self, attack):
        def unit(expected, action, spec, tx):
            result = original(expected, action, spec, tx)
            if spec['creates']:
                self.cut_calls = len(self.synthetic.calls); attack()
            return result
        original = self.backend._unit
        self.patch_attr(self.backend, '_unit', unit)
        result = self.execute_with()
        self.assertEqual(result['status'], 'HELD_REQUIRES_OWNER')
        self.assertEqual(self.manager_calls(self.cut_calls), [])
        self.assertNotIn(('RefUnit', self.new_unit), self.synthetic.calls)
        self.assertEqual(self.manager['properties'][self.new_unit], systemd._MISSING_TIMER)
        return result

    def test_c1_foreign_drift_of_n_bytes_never_grants_absence(self):
        path = self.units/self.new_unit
        self.c1_held_before_ref(lambda: path.write_bytes(path.read_bytes()+b'# foreign\n'))
        self.assertEqual(self.n_absences(), [])
        self.assertTrue(any(e[3] == 'UNIT_NOT_LOADED' for e in self.production_exceptions), self.production_exceptions)

    def test_c1_missing_nosuchunit_witness_refuses(self):
        self.c1_held_before_ref(lambda: self.hidden_unit_files.add(self.new_unit))
        self.assertEqual(self.n_absences(), [])
        self.assertTrue(any(e[3] == 'UNIT_NOT_LOADED' for e in self.production_exceptions), self.production_exceptions)

    def test_c1_unexpected_known_fragment_still_refuses(self):
        other = self.units/'jcv-podcast-lane-health.timer'
        self.c1_held_before_ref(lambda: other.write_text(timer_text('lane-health', 'foreign known fragment')))
        self.assertTrue(any(e[3] == 'UNIT_NOT_LOADED' for e in self.production_exceptions), self.production_exceptions)
        self.assertTrue(other.is_file())

    def test_c1_baseline_and_loaded_rows_are_actual_typed_reads(self):
        doc = n.capture_document(self.baseline); props = doc['private_observations']['unitProperties']
        self.assertEqual(props[self.new_unit], systemd._MISSING_TIMER)
        for lane in n._operator.OLD_LANES:
            self.assertEqual(props[timer_name(lane)], self.manager['properties'][timer_name(lane)])
            self.assertEqual(props[service_name(lane)], self.manager['properties'][service_name(lane)])
        self.assertEqual(doc['snapshot']['pins']['loaded'], self.manager['loaded'])
        self.assertEqual(self.n_absences(), [])          # no allowance without a root phase


def load_tests(loader, tests, pattern):
    # Subclass reuse must not silently rerun the base's separately owned suite.
    suite = unittest.TestSuite(TypedCanonicalRestoreTests(name) for name in
        sorted(name for name in TypedCanonicalRestoreTests.__dict__ if name.startswith('test_')))
    suite.addTests(ObserverChainTypedTests(name) for name in ObserverChainTypedTests.INHERITED +
        tuple(sorted(name for name in ObserverChainTypedTests.__dict__ if name.startswith('test_'))))
    return suite


if __name__ == '__main__':
    unittest.main()
