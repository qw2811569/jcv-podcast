"""Bounded SYNTHETIC caller for original R17 transaction, lease and Git routes.

No native release issuer. Fresh full Captures remain comparison-only inputs.
"""
from __future__ import annotations
import copy
import hashlib
import importlib.util
import os
from pathlib import Path
import re
import stat
import sys
from journal_delta import original as journal_source

R = Path(__file__).resolve().parent.parent

def _load(name,path):
    if name in sys.modules:
        module=sys.modules[name]
        if Path(module.__file__).resolve()!=path.resolve():
            raise RuntimeError('MODULE_IDENTITY_DRIFT')
        return module
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec)
    sys.modules[name]=module
    spec.loader.exec_module(module)
    return module

_owned=_load('_r18_owned',R/'friday-r17-lease/lease_owned.py')
# coordinator.py imports lease_owned without qualification. Pin that import to the
# same module identity, then restore the original import table entry.
_previous_lease_module=sys.modules.get('lease_owned')
sys.modules['lease_owned']=_owned
try:
    _co=_load('_r18_coordinator',R/'friday-r17-lease/coordinator.py')
finally:
    if _previous_lease_module is None:sys.modules.pop('lease_owned',None)
    else:sys.modules['lease_owned']=_previous_lease_module
_routes=_load('_r18_current_git',R/'friday-r17-git-r2/routes.py')
OwnedLease=_owned.OwnedLease
ContextLease=_co.ContextLease

class Refused(RuntimeError): pass

def need(ok,reason):
    if not ok:raise Refused(reason)

class Caller:
    def __init__(self,backend,*,collector,journal,lease,release_check,source_subject):
        need(callable(release_check),'SYNTHETIC_RELEASE_CHECK_REQUIRED')
        need(type(source_subject) is str and re.fullmatch('[a-f0-9]{64}',source_subject),'SOURCE_SUBJECT_REQUIRED')
        self.backend=backend;self.collector=collector;self.journal=journal
        self.lease=lease;self.release_check=release_check
        self._subject=source_subject
        self._binding={'round':'R18','runAllowed':True,'target':backend.p.target,
            'manifest':backend.p.manifest_sha,'sourceSubject':source_subject,
            'evidence':'SYNTHETIC'}
        self._plan_binding=copy.deepcopy(backend.p.binding())
        # Original Coordinator constructor enforces same physical root before
        # attaching routes, calling release policy, or reading a fresh Capture.
        self.coordinator=_co.Coordinator(backend,guard=self.capture,lease=lease)
        self._installed=False
        self._initial=copy.deepcopy(journal.expected)
        self._initial_pin=journal_source.g._digest(journal_source.g._capture(self._initial))
        self._token=f'{os.getpid()}\n'.encode()
        self.acquisition_expected=None
        self._source_pins={path:hashlib.sha256(path.read_bytes()).hexdigest() for path in (
            R/'friday-r17-phase-r3/adapter.py',R/'friday-r17-phase/native_collector.py',
            R/'friday-r17-phase/journal.py',R/'friday-r18-paths/journal.py',
            R/'friday-r17-lease/coordinator.py',
            R/'friday-r17-lease/lease_owned.py',R/'friday-r17-git-r2/routes.py',
            Path(__file__).resolve(),Path(__file__).with_name('journal_delta.py'))}
        if backend.p.synthetic is True:
            need(collector.native is False and collector.repo==backend.p.root,'COLLECTOR_SYNTHETIC_ROOT_REQUIRED')
            need(backend.journal is journal,'PHASE_JOURNAL_IDENTITY')
            route=_routes.GitRoutes(backend.p.root,old_head=backend.p.old_head,
                target=backend.p.target,changed=tuple(journal.policy.document['changedPaths']),synthetic=True)
            route.bind_collector(collector);route.bind_backend(backend)
            self.routes=route
            self._journal_barrier=self.barrier
            journal.barrier=self._journal_barrier
            self._wiring=(release_check,journal,journal.read,journal.budgets,self._journal_barrier)
            self._binding_pin=journal_source.g._digest(self._binding)

    def _release_binding(self):
        if self.backend.p.synthetic is True:
            callback,journal,read,budgets,barrier=self._wiring
            need(self.release_check is callback and self.journal is journal and
                 self.backend.journal is journal and journal.read is read and
                 journal.budgets is budgets and journal.barrier is barrier,
                 'SYNTHETIC_WIRING_DRIFT')
            need(journal_source.g._digest(self._binding)==self._binding_pin,
                 'SYNTHETIC_BINDING_DRIFT')
        need(self.backend.p.binding()==self._plan_binding,'SYNTHETIC_PLAN_BINDING_DRIFT')
        need(all(hashlib.sha256(path.read_bytes()).hexdigest()==sha for path,sha in self._source_pins.items()),'SOURCE_PIN_DRIFT')
        need(self.release_check(copy.deepcopy(self._binding)) is True,'SYNTHETIC_RELEASE_BINDING_LOST')

    def barrier(self):
        self.coordinator._barrier()
        self._release_binding()
        self.coordinator._barrier()
        # Current-round closed authorization shape, derived only from
        # real original lease.barrier() and trusted SYNTHETIC release callback.
        return {'round':'R18','runAllowed':True,'leaseHeld':True,'state':'OWNED'}

    def _acquisition_budget(self):
        """Declare exactly original OwnedLease's marker, never adopt a Capture."""
        self.barrier()
        journal=self.journal
        need(journal_source.g._digest(journal_source.g._capture(journal.expected))==self._initial_pin,'ACQUISITION_BASELINE_DRIFT')
        owned=self.lease.owned
        marker=owned.podcast/'data/.production-tick.lock'
        key='repo:podcast/data/.production-tick.lock'
        need(key not in self._initial.private_catalog,'ACQUISITION_MARKER_ALREADY_PRESENT')
        need(owned.lease.token==self._token,'ACQUISITION_TOKEN_DRIFT')
        before=os.fstat(owned.lease.marker_fd)
        need(stat.S_ISREG(before.st_mode) and stat.S_IMODE(before.st_mode)==0o600 and
             before.st_uid==os.getuid() and before.st_gid==os.getgid() and
             before.st_size==len(self._token),'ACQUISITION_METADATA_DRIFT')
        # Original lease barrier proved token bytes, inode/path identity, exact
        # producer fd flock. Only that owned fd supplies the new inode binding.
        row={'type':'file','mode':0o600,'uid':os.getuid(),'gid':os.getgid(),
             'bytes':len(self._token),'sha256':hashlib.sha256(self._token).hexdigest(),
             'dev':before.st_dev,'ino':before.st_ino}
        exp=copy.deepcopy(self._initial)
        rel=key[5:]
        exp.private_catalog[key]=copy.deepcopy(row)
        exp.snapshot['runtime'][rel]=copy.deepcopy(row)
        exp.snapshot['dirty']['status'][rel]='??'
        exp.snapshot['dirty']['entries'][rel]=copy.deepcopy(row)
        exp.snapshot['dirty']['untracked']=sorted([*exp.snapshot['dirty']['untracked'],rel])
        exp.snapshot['writers']['locks']=sorted([*exp.snapshot['writers']['locks'],rel])
        exp.receipt['entries']=len(exp.private_catalog)
        journal_source.seal(exp)
        # Compare complete projected capture BEFORE installing it as journal's
        # expected value. Unrelated proc/flock/files/observations stay exact.
        journal_source.g.CaptureGuard(lambda:journal.read(journal.policy),exp,binding=journal.binding)()
        self.barrier()
        self.acquisition_expected=copy.deepcopy(exp)
        journal.expected=exp
        journal._expected_pin=journal_source.g._digest(journal_source.g._capture(exp))
        journal.events.append({'label':'owned-lease-acquire','status':'OWN_FD_BOUND','evidence':'SYNTHETIC'})
        self._installed=True

    def capture(self):
        self.barrier()
        if not self._installed:self._acquisition_budget()
        return self.journal()

    def execute(self):
        if self.backend.p.synthetic is not True:
            return self.coordinator.execute()
        # Release policy precedes acquisition as well as every subsequent phase.
        try:self._release_binding()
        except BaseException:
            return self.coordinator._result('REFUSED_BEFORE_MUTATION','SYNTHETIC_RELEASE_BINDING_LOST',observe=False)
        # Coordinator's runners already check the exact owned lease; this extra
        # wrapper binds every child boundary to the same round/source release.
        runner=self.backend.runner
        release=self.lease.release
        write_hook=self.backend.write_hook
        def checked_runner(args,*,cwd):
            self.barrier()
            value=runner(args,cwd=cwd)
            self.barrier()
            return value
        def checked_release():
            self.barrier()
            return release()
        def checked_write_hook(label,path,temp):
            self.barrier()
            if write_hook is not None:write_hook(label,path,temp)
            # The original Backend invokes this seam immediately before its
            # file CAS/replace. Loss inside the existing hook refuses replace.
            self.barrier()
        self.backend.runner=checked_runner;self.lease.release=checked_release
        self.backend.write_hook=checked_write_hook
        try:return self.coordinator.execute()
        finally:
            self.backend.runner=runner;self.lease.release=release
            self.backend.write_hook=write_hook
