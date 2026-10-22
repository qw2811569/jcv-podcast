"""Trusted composition and orchestration for the native Friday operator."""
from __future__ import annotations
import copy, hashlib, json, math, os, re, time
from pathlib import Path
from types import ModuleType, SimpleNamespace

def _sha(raw): return hashlib.sha256(raw).hexdigest()
def need(ok, code):
    if not ok: raise Refused(code)
def _modules():
    m=globals().get('_PINNED_NATIVE_MODULES'); r=globals().get('_BOOTSTRAP_RECHECK')
    if type(m) is not dict or not callable(r) or not all(x in m for x in ('native_trust','native_capture','native_transaction','native_systemd')):
        raise RuntimeError('NATIVE_TRUST_WIRING_NOT_PROVISIONED')
    r(); return m
def _original(name, relative):
    bundle=globals().get('_VERIFIED_BUNDLE')
    raw=(bundle['source/'+relative] if bundle is not None else
         (Path(__file__).resolve().parent/'source'/relative).read_bytes())
    approved = {
        'friday-r13-operator/friday_operator.py': '3d8e255fb4208b291e483470adfbc83812a17a91a2ab2d00e90bdfdcd8251402',
        'friday-r14-collector/native_collector.py': '2763e6785bdf6b8efa5721f8e1fd5bc414d64a8b70a7b3ced07bdd9f553bd3c2',
        'friday-r15-bridge/capture_guard.py': '03a2d8b21e04ab05f1ec6aa425a6b41ce8f9d562f1d747e5df955133760bb800',
    }
    if _sha(raw) != approved.get(relative):
        raise RuntimeError('ORIGINAL_CONTRACT_SOURCE_DRIFT')
    import sys
    mod=ModuleType(name); mod.__file__='<verified:'+relative+'>'; sys.modules[name]=mod
    exec(compile(raw,mod.__file__,'exec'),mod.__dict__); return mod
_operator=_original('_b3_native_operator','friday-r13-operator/friday_operator.py')
_collector=_original('_b3_native_collector','friday-r14-collector/native_collector.py')
_guard=_original('_b3_native_guard','friday-r15-bridge/capture_guard.py')
Plan,Permit,Capture,Refused=_operator.Plan,_operator.Permit,_collector.Capture,_operator.Refused
SNAPSHOT_KEYS,COVERAGE=_operator.SNAPSHOT_KEYS,_operator.COVERAGE

def capture_document(value):
    if type(value) is dict:
        need(set(value) == _guard.CAPTURE_KEYS, 'FULL_CAPTURE_REQUIRED')
        value = Capture(**_guard._copy(value))
    doc=_guard._capture(value); _guard._validate(doc); return doc
def _freeze(value): return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=True,allow_nan=False).encode()
def _plan_dict(plan):
    need(isinstance(plan,Plan),'PLAN_TYPE'); d=copy.deepcopy(vars(plan)); d['changed_paths']=list(d['changed_paths']); return d

def _safe_path(path):
    return (type(path) is str and bool(path) and '\\' not in path and
            not any(c in path for c in ('\x00','\r','\n')) and
            all(p not in ('','.','..','.git') for p in path.split('/')))

def _complete(value):
    doc = capture_document(value)
    need(not doc['contract_gaps'] and
         set(doc['snapshot']['coverage']) == set(COVERAGE) and
         all(v is True for v in doc['snapshot']['coverage'].values()),
         'D1_CAPTURE_INCOMPLETE')
    return doc

def _phase(doc, release_id, sequence):
    need(type(sequence) is int and sequence >= 0, 'PHASE_SEQUENCE')
    s = doc['snapshot']
    return {'sequence':sequence, 'releaseId':release_id,
        'source':{'head':s['repo']['head'], 'summary':copy.deepcopy(s['source'])},
        'configSha256':s['config'], 'diskPins':copy.deepcopy(s['pins']['disk']),
        'loadedPins':copy.deepcopy(s['pins']['loaded']), 'unitBytes':copy.deepcopy(s['units']),
        'timerState':copy.deepcopy(s['timers']), 'lease':copy.deepcopy(s['lease']),
        'expectedCaptureSubject':_sha(_guard._semantic(doc).encode())}

def _phase_matches(doc, phase, release_id):
    need(type(phase) is dict and 'sequence' in phase and
         _freeze(phase) == _freeze(_phase(doc, release_id, phase['sequence'])),
         'EXPECTED_PHASE_BINDING')

def closed_actions(plan):
    """Independent root dispatch list; no release-selected command descriptors."""
    timers = plan.before['timers']
    result = [{'kind':'timer','lane':lane,'enabled':timers[lane]['enabled'],'active':False}
              for lane in _operator.OLD_LANES if timers[lane]['active']]
    result += [{'kind':'ff','target':plan.target}, {'kind':'config'}, {'kind':'pins'}]
    result += [{'kind':'unit','name':name} for name in _operator.INSTALL_UNITS]
    result += [{'kind':'timer','lane':_operator.DEADLINE,'enabled':plan.deadline_enabled,'active':False}]
    result += [{'kind':'reload'}]
    result += [{'kind':'verify','lane':lane} for lane in _operator.LANES]
    result += [{'kind':'timer','lane':lane,'enabled':timers[lane]['enabled'],
                'active':timers[lane]['active']} for lane in _operator.OLD_LANES]
    result += [{'kind':'timer','lane':_operator.DEADLINE,'enabled':plan.deadline_enabled,
                'active':plan.deadline_active}]
    return tuple(result)

def closed_apply_table(plan):
    """Complete root apply table: one fixed side effect per row.

    guard-acquire/guard-close only touch the producer flock; every RefUnit and
    UnrefUnit is its own row; the created unit's file CAS is followed by its
    own unit-reference-acquire; every holder is released before guard-close.
    """
    before=plan.before
    guards=sorted('jcv-podcast-'+lane+'.timer' for lane in _operator.OLD_LANES if before['timers'][lane]['active'])
    new_unit=_operator.INSTALL_UNITS[0] if _operator.DEADLINE not in before['timers'] else None
    rows=['guard-acquire',*({'kind':'guard-reference-acquire','unit':u} for u in guards),'prepare-backup','marker-publish']
    for action in closed_actions(plan):
        rows.append(action)
        if new_unit is not None and action=={'kind':'unit','name':new_unit}:
            rows.append({'kind':'unit-reference-acquire','unit':new_unit})
    rows+=['commit-seal','marker-release']
    if new_unit is not None: rows.append({'kind':'unit-reference-release','unit':new_unit})
    rows+=[{'kind':'guard-reference-release','unit':u} for u in guards]+['guard-close']
    return tuple(copy.deepcopy(rows))

def _cause(outcome): return {'sequence':outcome['sequence'],'intentSha256':outcome['intentSha256']}
# Owner activation-restore decision; fixed root authority for every restore-timer.
_RESTORE_ACTIVATION_DECISION='B3-RESTORE-ACTIVATION-20261021'
_ACQUIRE_KINDS=('guard-reference-acquire','unit-reference-acquire','restore-reference-acquire')
_REFERENCE_KINDS=_ACQUIRE_KINDS+('unit-reference-release','guard-reference-release','restore-reference-release')

def closed_restore_table(history, proven=()):
    """Root-derived complete restore table from authenticated immutable history.

    ``proven`` holds only outcomes the root itself already authenticated in
    this restore leg; leg-dependent causes stay None until proven.
    """
    outcomes=list(history['outcomes']); new_unit='jcv-podcast-'+_operator.DEADLINE+'.timer'
    need(history['state'] in ('COMMITTED','MUTATING','COMMITTING','NEW') and
         not any(str(x['kind']).startswith('restore-') for x in outcomes),'RESTORE_TABLE_STATE_INVALID')
    current=capture_document(history['expected']); original=capture_document(history['baseline'])
    acquired={}; released={}
    for x in outcomes:
        if x['kind'] in ('guard-reference-acquire','unit-reference-acquire'): acquired[x['proof']['unit']]=x
        elif x['kind'] in ('guard-reference-release','unit-reference-release'): released[x['proof']['unit']]=x
    lease_state=(current['snapshot'].get('lease') or {}).get('state')
    if history['state']=='COMMITTED':
        need(lease_state is None and set(acquired)==set(released) and
             all(released[u]['proof'].get('acquire')==_cause(acquired[u]) for u in released),'RESTORE_FRESH_GATE')
        mode='fresh'
    elif lease_state in ('guard','marker'):
        need(not released,'RESTORE_RELEASED_HOLDER_REQUIRES_OWNER'); mode='same-'+lease_state
    else:
        need(lease_state is None and not acquired,'RESTORE_UNGUARDED_REFERENCE'); mode='unguarded'
    creation=[x for x in outcomes if x['kind']=='unit' and x['proof'].get('creates') is True]
    activations=[x for x in outcomes if x['kind']=='timer' and x['proof'].get('unit')==new_unit and
                 x['proof'].get('activation') is not None]
    def ancestry(unit,role):
        rows=[acquired[unit]]+([released[unit]] if unit in released else [])
        if role=='unit': rows+=creation+activations
        return [_cause(x) for x in sorted(rows,key=lambda x:x['sequence'])]
    reversible={'config','pins','unit','ff'}
    def file_action(x): return {'kind':'restore-step','originalSequence':x['sequence'],'originalIntentSha256':x['intentSha256']}
    native=bool(acquired) or any(x['kind']=='reload' or x['kind']=='timer' and
        (x['proof'].get('activation') is not None or x['proof'].get('unitFile') is not None) for x in outcomes)
    prefix=['guard-acquire'] if mode in ('fresh','unguarded') else ['marker-release'] if mode=='same-marker' else []
    guards=[]; holder=None
    if mode=='fresh' and native:
        guards=sorted('jcv-podcast-'+lane+'.timer' for lane,row in current['snapshot']['timers'].items()
                      if row['active'] and lane!=_operator.DEADLINE)
        need(all(u in acquired and u in released for u in guards),'RESTORE_GUARD_ANCESTRY_MISSING')
        if new_unit in acquired and _operator.DEADLINE in current['snapshot']['timers']: holder=new_unit
        prefix+=[{'kind':'restore-reference-acquire','role':'guard','unit':u,'causes':ancestry(u,'guard'),'leg':[]} for u in guards]
        if holder: prefix.append({'kind':'restore-reference-acquire','role':'unit','unit':holder,
                                  'causes':ancestry(holder,'unit'),'leg':[]})
    elif mode.startswith('same'):
        guards=sorted(u for u,x in acquired.items() if x['kind']=='guard-reference-acquire')
        holder=new_unit if new_unit in acquired else None
    proven=list(proven)
    def release(role,unit):
        legs=[]
        if mode=='fresh':
            found=[x for x in proven if x['kind']=='restore-reference-acquire' and x['proof'].get('unit')==unit]
            legs=[_cause(found[-1])] if found else None
        if role=='unit' and legs is not None:
            legs=legs+[_cause(x) for x in proven if x['kind']=='restore-timer' and x['proof'].get('unit')==unit and
                       (x['proof'].get('activation') or {}).get('operation')=='StopUnit']
        return {'kind':'restore-reference-release','role':role,'unit':unit,'causes':ancestry(unit,role),'leg':legs}
    if not native:
        body=[file_action(x) for x in reversed(outcomes) if x['kind'] in reversible]
        return tuple(copy.deepcopy(prefix+body+[release('guard',u) for u in guards]+['guard-close']))
    mutations=[x for x in outcomes if x['kind'] in reversible|{'timer','reload'}]
    causes=[_cause(x) for x in mutations]; body=[]
    for lane in _operator.LANES:
        row=current['snapshot']['timers'].get(lane)
        if not row or not row['active']: continue
        need(any(x['kind']=='timer' and x['proof'].get('unit')=='jcv-podcast-'+lane+'.timer' for x in mutations),
             'RESTORE_UNOWNED_ACTIVE_TIMER')
        body.append({'kind':'restore-timer','stage':'quiesce','lane':lane,'causes':causes})
    for key in sorted({p['path'] for x in mutations if x['kind']=='timer' for p in x['effects']
                       if p['field']=='private_catalog' and p['path'].startswith('unit:')}):
        body.append({'kind':'restore-unit','role':'install-link','key':key,'causes':causes})
    for x in reversed(mutations):
        if x['kind']=='unit':
            keys=[p['path'] for p in x['effects'] if p['field']=='private_catalog' and p['path'].startswith('unit:')]
            need(len(keys)==1,'RESTORE_UNIT_PRESENTATIONS_UNSUPPORTED')
            role='retire' if original['private_catalog'].get(keys[0],{'type':'ABSENT'})=={'type':'ABSENT'} else 'fragment'
            body.append({'kind':'restore-unit','role':role,'key':keys[0],'causes':causes})
        elif x['kind'] in reversible: body.append(file_action(x))
    if any(x['kind']=='reload' for x in mutations): body.append({'kind':'restore-reload','causes':causes})
    if holder: body.append(release('unit',holder))
    for lane in _operator.LANES:
        row=original['snapshot']['timers'].get(lane)
        if row and row['active']: body.append({'kind':'restore-timer','stage':'resume','lane':lane,'causes':causes})
    return tuple(copy.deepcopy(prefix+body+[release('guard',u) for u in guards]+['guard-close']))

def validate_plan(plan, release, config):
    d=_plan_dict(plan)
    need(set(d)=={'before','target','package_sha','operator_sha','reviewed_plan_sha','target_config','unit_shas','changed_paths','backup_upper_bytes','lease_token','deadline_enabled','deadline_active'},'PLAN_FIELDS')
    need(type(plan.changed_paths) is tuple and bool(plan.changed_paths) and
         all(_safe_path(p) for p in plan.changed_paths) and
         len(set(plan.changed_paths)) == len(plan.changed_paths), 'PLAN_MUTATION_SCOPE')
    need(type(plan.backup_upper_bytes) is int and 0 < plan.backup_upper_bytes < 2**63,
         'BACKUP_BOUND_INVALID')
    need(plan.deadline_enabled is True and plan.deadline_active is True,
         'DEADLINE_SUCCESS_PLAN_REQUIRED')
    need(type(plan.target) is str and re.fullmatch('[a-f0-9]{40}',plan.target),
         'PLAN_TARGET_INVALID')
    need(all(type(d[k]) is str and re.fullmatch('[a-f0-9]{64}', d[k])
             for k in ('package_sha','operator_sha','reviewed_plan_sha','target_config')),
         'PLAN_BINDING_INVALID')
    need(type(d['unit_shas']) is dict and set(d['unit_shas']) == set(_operator.INSTALL_UNITS),
         'PLAN_UNIT_SCOPE')
    need(release['planDigest'] == _guard._digest(d), 'PLAN_DIGEST_BINDING')
    source=release['source']
    need(d['target']==source['head'],'PLAN_TARGET_BINDING')
    need(d['package_sha']==source['artifactRef']['sha256'],'PLAN_PACKAGE_BINDING')
    need(d['reviewed_plan_sha']==release['reviewedPlanRef']['sha256'],'PLAN_REVIEW_BINDING')
    need(d['target_config']==release['targetConfigRef']['sha256'],'PLAN_CONFIG_BINDING')
    need(d['unit_shas']=={k:v['sha256'] for k,v in release['unitRefs'].items()},'PLAN_UNIT_BINDING')
    candidates={r['sha256'] for r in source['nativeRows'] if r['path'].endswith('native_adapter.py')}
    need(d['operator_sha'] in candidates,'PLAN_OPERATOR_BINDING')
    base=_complete(release['baseline']); s=base['snapshot']
    need(_freeze(d['before'])==_freeze(s),'PLAN_BASELINE_BINDING')
    need(type(d['lease_token']) is str and
         re.fullmatch(r'[A-Za-z0-9._:-]{16,256}',d['lease_token']) is not None,'PLAN_NONCE_BINDING')
    need(s['identity'] == config['identity'] and s['repo']['root'] == config['repo'] and
         s['repo']['origin'] == config['origin'] and s['repo']['uid'] == config['owner']['uid'],
         'BASELINE_HOST_BINDING')
    need(type(config['owner']['uid']) is int and type(config['owner']['gid']) is int and
         config['owner']['uid'] > 0 and config['owner']['gid'] > 0, 'NONZERO_OWNER_REQUIRED')
    need(s['shared'] == {'check':'PASS', **config['shared']}, 'BASELINE_SHARED_BINDING')
    need(s['repo']['targetIsDescendant'] is True and s['repo']['head'] != plan.target,
         'NEWER_OR_UNINTEGRATED_HEAD_REQUIRES_ROOT')
    need(len(s['protected']) == 6 and s['protected'] == config['protected'],
         'SIX_PROTECTED_REQUIRED')
    need(not s['dirty']['aliases'], 'DIRTY_ALIAS_NEEDS_STAGE')
    for changed in plan.changed_paths:
        for dirty in (*s['dirty']['entries'], *s['protected']):
            need(changed != dirty and not changed.startswith(dirty+'/') and
                 not dirty.startswith(changed+'/'), 'DIRTY_OR_PROTECTED_OVERLAP')
    need(set(s['services']) == set(_operator.LANES) and
         set(s['timers']) in (set(_operator.OLD_LANES),set(_operator.LANES)),
         'BASELINE_LANE_SCOPE')
    for timer in s['timers'].values():
        need(type(timer) is dict and set(timer) == {'enabled','active','lastTrigger'} and
             type(timer['enabled']) is bool and type(timer['active']) is bool and
             type(timer['lastTrigger']) is str, 'TIMER_STATE_UNSUPPORTED')
    expected_pins = {'manifest':s['source']['manifest'],'config':s['config']}
    need(s['pins']['disk'] == expected_pins and set(s['pins']['loaded']) == set(_operator.LANES)
         and all(p == expected_pins for p in s['pins']['loaded'].values()), 'BASELINE_PINS_INVALID')
    need(all(s['source'][k] is True for k in
             ('liveCommittedExact','closureExact','observedIndexLiveExact')), 'BASELINE_SOURCE_INVALID')
    need(s['lease'] is None, 'EXISTING_LEASE')
    marker = str(Path(config['markerPath']).relative_to(config['repo']))
    need(base['private_catalog'].get('repo:'+marker,{}).get('type','ABSENT') == 'ABSENT',
         'PRODUCTION_MARKER_BUSY')
    need(s['freeBytes'] > _operator.RESERVE + plan.backup_upper_bytes, 'CAPACITY_INSUFFICIENT')
    _operator._idle(s)
    return d

class _Boundary:
    """Root boundary.  With a table it is also the mandatory per-INTENT gate.

    ``rows`` is a frozen tuple, or a pure callable of the root-proven outcome
    prefix (restore leg causes).  The backend may durably append an INTENT,
    but no preflight/mutation may follow until ``check_intent`` matched the
    exact root row AND the durable sealed INTENT; ``accept`` authenticates the
    single outcome before the cursor (and so the next mutation) can advance.
    """
    def __init__(self,session,rows=None,expected=None,phase=None,transaction=None,history=None):
        self.session=session
        # Authenticated immutable apply history (restore legs only).
        self._history=copy.deepcopy(history['outcomes']) if history is not None else None
        self._rows=(rows if callable(rows) or rows is None else
                    (lambda _proven,frozen=tuple(copy.deepcopy(tuple(rows))):frozen))
        self._expected,self._phase=expected,copy.deepcopy(phase)
        self._transaction=transaction; self._cursor=0; self._pending=None; self._proven=[]
    def bind(self,transaction):
        need(self._transaction is None and type(transaction) is str and
             re.fullmatch('[a-f0-9]{64}',transaction) is not None,'ROOT_TABLE_BINDING_INVALID')
        self._transaction=transaction
    def table(self):
        need(self._rows is not None,'CLOSED_ACTION_SEQUENCE_INVALID')
        return tuple(copy.deepcopy(self._rows(tuple(self._proven))))
    def next_row(self):
        rows=self.table(); need(self._pending is None and self._cursor<len(rows),'CLOSED_ACTION_SEQUENCE_INVALID')
        return copy.deepcopy(rows[self._cursor])
    def check_intent(self,intent):
        rows=self.table()
        need(self._transaction is not None and self._phase is not None and self._pending is None and
             self._cursor<len(rows),'CLOSED_ACTION_SEQUENCE_INVALID')
        expected=rows[self._cursor]; kind=expected if type(expected) is str else expected.get('kind')
        need(type(intent) is dict and intent.get('schema')=='friday-native-intent/v1' and
             intent.get('transaction')==self._transaction and
             intent.get('sequence')==self._phase['sequence']+1 and
             intent.get('beforeSubject')==self._phase['expectedCaptureSubject'] and
             intent.get('kind')==kind and _freeze(intent.get('action'))==_freeze(expected) and
             _guard._digest({k:v for k,v in intent.items() if k!='intentSha256'})==intent.get('intentSha256'),
             'CLOSED_ACTION_SEQUENCE_INVALID')
        # The object handed to root must be the durably sealed one itself.
        sealed=self.session.backend.read_intent({'id':self._transaction},intent['sequence'],intent['intentSha256'])
        need(_freeze(sealed)==_freeze(intent),'SEALED_INTENT_BINDING_INVALID')
        if kind in _REFERENCE_KINDS:
            # The sealed referenceSpec is what actually selects target, Ref vs
            # Unref, leg, pairing and GC.  Root re-derives it on its own and
            # refuses before the first manager call unless it matches exactly.
            spec=((intent.get('authority') or {}).get('desired') or {}).get('referenceSpec')
            need(type(spec) is dict and
                 _freeze(spec)==_freeze(self._reference_authority(expected,spec)),'REFERENCE_AUTHORITY_INVALID')
        elif kind in ('timer','restore-timer'):
            # The sealed timerSpec selects the actual unit, no-op, source and
            # file operation the backend sends; bind it to root's own row.
            desired=(intent.get('authority') or {}).get('desired') or {}
            if kind=='timer': spec=desired.get('timerSpec')
            else:
                restore=desired.get('restoreSpec')
                need(type(restore) is dict and set(restore)=={'decision','causes','timerAction','timerSpec'} and
                     restore['decision']==_RESTORE_ACTIVATION_DECISION and
                     _freeze(restore['causes'])==_freeze(expected.get('causes')),'TIMER_AUTHORITY_INVALID')
                spec=restore['timerSpec']
            action,authority=self._timer_authority(expected,spec)
            need(type(spec) is dict and _freeze(spec)==_freeze(authority) and
                 (kind=='timer' or (_freeze(restore['timerAction'])==_freeze(action) and
                                    not authority['noop'] and authority['fileOperation'] is None)),
                 'TIMER_AUTHORITY_INVALID')
            # The sealed effects are the mutation scope and before-images the
            # predictor later holds the outcome to; bind them before the job.
            need(_freeze((intent.get('authority') or {}).get('effects'))==_freeze(self._timer_effects(authority)),
                 'TIMER_AUTHORITY_INVALID')
        self._pending=(intent['sequence'],intent['intentSha256'])
    def _timer_authority(self,action,sealed):
        """Root's effective timer binding: the lane's fixed unit, the no-op or
        single operation the frozen Capture requires, the pinned helper source
        and, for a link change, the catalogued fragment (sealed text only after
        its bytes match the catalog row).  Never the backend's derivation."""
        helper=_contracts().native_systemd; doc=capture_document(self._expected); lane=action.get('lane')
        need(lane in _operator.LANES,'TIMER_AUTHORITY_INVALID')
        before=doc['snapshot']['timers'].get(lane); need(type(before) is dict,'TIMER_AUTHORITY_INVALID')
        if action['kind']=='restore-timer':
            need(action.get('stage') in ('quiesce','resume'),'TIMER_AUTHORITY_INVALID')
            action={'kind':'timer','lane':lane,'enabled':before['enabled'],'active':action['stage']=='resume'}
        unit='jcv-podcast-'+lane+'.timer'
        spec={'unit':unit,'noop':True,'sourceSha256':None,'fileOperation':None,'files':None}
        enable,activate=before['enabled']!=action['enabled'],before['active']!=action['active']
        if enable or activate:
            props=doc['private_observations']['unitProperties'].get(unit)
            need(helper is not None and not (enable and activate) and type(props) is dict,'TIMER_AUTHORITY_INVALID')
            spec.update(noop=False,sourceSha256=_sha(helper._source_bytes()))
        if enable:
            directory=Path(self.session.config['unitInstallDir']); prefix='unit:'+str(directory); path=directory/unit
            state={k[len(prefix)+1:] if k!=prefix else '':copy.deepcopy(v) for k,v in doc['private_catalog'].items()
                   if k==prefix or k.startswith(prefix+'/')}
            row=state.get(unit); link=state.get('timers.target.wants/'+unit)
            need(type(row) is dict and row.get('type')=='file','TIMER_AUTHORITY_INVALID')
            physical=type(link) is dict and link.get('type')=='symlink' and link.get('target')==str(path)
            if physical!=action['enabled']:
                text=(((sealed.get('files') if type(sealed) is dict else None) or {}).get('unit_file') or {}).get('text')
                need(type(text) is str and _sha(text.encode('utf-8'))==row.get('sha256') and
                     len(text.encode('utf-8'))==row.get('bytes'),'TIMER_AUTHORITY_INVALID')
                operation='EnableUnitFiles' if action['enabled'] else 'DisableUnitFiles'
                files={'unit_install_dir':str(directory),'unit_file':{'row':copy.deepcopy(row),'text':text},'file_state':state}
                helper._unit_file_policy(props,unit=unit,operation=operation,**files)
                spec.update(fileOperation=operation,files=files)
        return action,spec
    def _timer_effects(self,spec):
        """Root's fixed timer scope with each before-image from its frozen
        expected Capture: timers; unitProperties unless noop; and for a link
        change units, the lane's fixed wants link and aliases."""
        doc=capture_document(self._expected); pairs=[('snapshot','timers')]
        if not spec['noop']: pairs.append(('private_observations','unitProperties'))
        if spec['fileOperation'] is not None:
            link=Path(spec['files']['unit_install_dir'])/'timers.target.wants'/spec['unit']
            need(not link.is_relative_to(self.session.config['repo']),'TIMER_AUTHORITY_INVALID')
            pairs+=[('snapshot','units'),('private_catalog','unit:'+str(link)),('private_observations','aliases')]
        def before(field,path):
            if field=='private_catalog': return copy.deepcopy(doc['private_catalog'].get(path,{'type':'ABSENT'}))
            value=doc[field]
            for part in (x for x in path.split('/') if x): value=value[part]
            return copy.deepcopy(value)
        return [{'field':field,'path':path,'before':before(field,path)} for field,path in pairs]
    def _reference_authority(self,action,sealed):
        """Root's independent effective binding for one reference row.

        Inputs are only root state: the frozen expected Capture, the outcomes
        root itself accepted in this leg, the authenticated apply history (for
        restore), the approved release unit refs and the pinned helper's pure
        policy.  The backend's own spec derivation is never consulted; the
        sealed text is used only after its bytes match the approved digest.
        """
        helper=_contracts().native_systemd
        need(helper is not None,'REFERENCE_AUTHORITY_INVALID')
        kind=action['kind']; unit=action.get('unit'); restore=kind.startswith('restore-')
        doc=capture_document(self._expected); props=doc['private_observations']['unitProperties']
        new_unit='jcv-podcast-'+_operator.DEADLINE+'.timer'
        role=action.get('role') if restore else ('unit' if kind.startswith('unit-') else 'guard')
        need(type(unit) is str and type(props.get(unit)) is dict and role in ('guard','unit') and
             (role!='unit' or unit==new_unit) and (restore or self._history is None),'REFERENCE_AUTHORITY_INVALID')
        ledger=list(self._history or [])+list(self._proven); opened={}
        for x in ledger:
            if x['kind'] in _ACQUIRE_KINDS:
                need(x['proof'].get('unit') not in opened,'REFERENCE_AUTHORITY_INVALID')
                opened[x['proof']['unit']]=x
            elif x['kind'] in _REFERENCE_KINDS:
                u=x['proof'].get('unit')
                need(u in opened and x['proof'].get('acquire')==_cause(opened[u]),'REFERENCE_AUTHORITY_INVALID')
                del opened[u]
        spec={'kind':kind,'unit':unit,'leg':('restore-' if restore else 'apply-')+role,
              'before':copy.deepcopy(props[unit]),'after':copy.deepcopy(props[unit]),'policy':None,'gc':False,
              'acquire':None,'sourceSha256':_sha(helper._source_bytes())}
        if kind in _ACQUIRE_KINDS:
            need(unit not in opened,'REFERENCE_AUTHORITY_INVALID')
            if kind=='guard-reference-acquire':
                found=[x for x in self._proven if x['kind']=='guard-acquire']
                need(len(found)==1,'REFERENCE_AUTHORITY_INVALID'); spec['causes']=[_cause(found[0])]
            elif kind=='unit-reference-acquire':
                need(props[unit]==helper._MISSING_TIMER and _operator.DEADLINE not in doc['snapshot']['timers'],
                     'REFERENCE_AUTHORITY_INVALID')
                directory=Path(self.session.config['unitInstallDir']); path=str(directory/unit)
                last=self._proven[-1] if self._proven else {}
                need(last.get('kind')=='unit' and last['proof'].get('creates') is True and
                     last['proof'].get('file',{}).get('path')==path,'REFERENCE_AUTHORITY_INVALID')
                row=doc['private_catalog'].get('unit:'+path); ref=self.session.release['unitRefs'][unit]
                text=((sealed.get('policy') or {}).get('unit_file') or {}).get('text')
                need(type(row) is dict and row.get('type')=='file' and row.get('sha256')==ref['sha256'] and
                     row.get('bytes')==ref['bytes'] and type(text) is str and
                     _sha(text.encode('utf-8'))==ref['sha256'] and len(text.encode('utf-8'))==ref['bytes'],
                     'REFERENCE_AUTHORITY_INVALID')
                prefix='unit:'+str(directory)
                files={k[len(prefix)+1:] if k!=prefix else '':copy.deepcopy(v) for k,v in doc['private_catalog'].items()
                       if (k==prefix or k.startswith(prefix+'/')) and v.get('type')!='ABSENT'}
                policy={'unit_install_dir':str(directory),'unit_file':{'row':copy.deepcopy(row),'text':text},'file_state':files}
                spec.update(policy=policy,after=helper._unit_load_policy(props[unit],unit=unit,operation='LoadUnit',**policy),
                            causes=[_cause(last)])
        else:
            need(unit in opened,'REFERENCE_AUTHORITY_INVALID')
            acquire=opened[unit]; leg=acquire['proof'].get('leg')
            need(leg in ('apply-'+role,'restore-'+role) and (restore or leg=='apply-'+role),'REFERENCE_AUTHORITY_INVALID')
            spec['acquire']=_cause(acquire)
            spec['gc']=restore and role=='unit'
            if spec['gc']: spec['after']=copy.deepcopy(helper._MISSING_TIMER)
            if not restore: spec['causes']=[_cause(acquire)]
            else:
                # A fresh-leg release names its own restore acquire first; a
                # same-process release pairs the still-open apply acquire.
                legs=action.get('leg')
                need(type(legs) is list and (legs[:1]==[_cause(acquire)] if leg.startswith('restore-')
                     else _cause(acquire) in action.get('causes',[])),'REFERENCE_AUTHORITY_INVALID')
        if restore:
            if kind=='restore-reference-acquire':
                # Fresh holder only after the prior apply holder's proven release.
                released=[x for x in (self._history or []) if x['kind'] in ('guard-reference-release','unit-reference-release')
                          and x['proof'].get('unit')==unit]
                need(len(released)==1 and _cause(released[0]) in action.get('causes',[]) and action.get('leg')==[],
                     'REFERENCE_AUTHORITY_INVALID')
            spec['causes']=copy.deepcopy(action.get('causes'))
        return spec
    def accept(self,tx,result):
        need(type(tx) is dict and tx.get('id')==self._transaction and self._pending is not None and
             type(result) is dict and type(result.get('outcomes')) is list and len(result['outcomes'])==1,
             'CLOSED_ACTION_SEQUENCE_INVALID')
        outcome=result['outcomes'][0]
        need(type(outcome) is dict and (outcome.get('sequence'),outcome.get('intentSha256'))==self._pending,
             'CLOSED_ACTION_SEQUENCE_INVALID')
        expected,phase=self.session._replay(tx,self._expected,self._phase,result)
        self._expected,self._phase=expected,copy.deepcopy(phase)
        self._proven.append(copy.deepcopy(outcome)); self._cursor+=1; self._pending=None
        return expected,phase
    def state(self): return self._expected,copy.deepcopy(self._phase)
    def complete(self):
        need(self._pending is None and self._cursor==len(self.table()),'CLOSED_ACTION_SEQUENCE_INVALID')
    def check(self,expected,phase,permit,lease,stage,*,lease_mode):
        self.session._check_frozen(permit)
        document = _complete(expected)
        _phase_matches(document, phase, self.session.release['id'])
        if lease_mode in ('guard','marker'):
            need(document['snapshot']['lease'] is not None and
                 document['snapshot']['lease']['state'] == lease_mode, 'LEASE_PHASE_MISMATCH')
            need(lease.check(lease_mode == 'marker', expected) is True, 'LEASE_CHECK_NOT_PROVEN')
        elif lease_mode in ('none','released'):
            need(document['snapshot']['lease'] is None and
                 (lease is None or lease.fd is None and lease.marker_fd is None),
                 'LEASE_NOT_RELEASED')
            need(not os.path.lexists(self.session.config['markerPath']), 'PRODUCTION_MARKER_BUSY')
        else:
            raise Refused('LEASE_MODE_INVALID')
        actual=self.session.collector.observe(phase)
        actual_document = _complete(actual)
        need(_guard._semantic(actual_document)==_guard._semantic(document),'FULL_CAPTURE_DRIFT')
        # The canonical idle function remains untouched.  Feed it a private
        # view with only the independently proven, exact owned rows removed;
        # the complete documents above retain and compare every observation.
        idle=copy.deepcopy(actual_document['snapshot'])
        if lease_mode in ('guard','marker'):
            delta=getattr(lease,'guard_delta',None)
            need(type(delta) is dict and
                 actual_document['private_observations']['kernelLocks']==delta['afterKernel'],
                 'OWNED_IDLE_DELTA_INVALID')
            idle['lease']=None
            if lease_mode == 'marker':
                marker=getattr(lease,'marker_delta',None)
                need(type(marker) is dict and
                     actual_document['snapshot']['writers']==marker['afterWriters'],
                     'OWNED_IDLE_DELTA_INVALID')
                # Remove the marker FD row, then the guard row, in that order.
                idle['writers']=copy.deepcopy(marker['beforeWriters'])
                need(idle['writers']==delta['afterWriters'],'OWNED_IDLE_DELTA_INVALID')
            else:
                need(idle['writers']==delta['afterWriters'],'OWNED_IDLE_DELTA_INVALID')
            idle['writers']=copy.deepcopy(delta['beforeWriters'])
            idle['writers']['excludedOwnLease']=None
        _operator._idle(idle)
        self.session._check_frozen(permit)

class NativeSession:
    def __init__(self,*,config,release,plan,request,gate,collector,backend,operation='apply',monotonic=time.monotonic):
        self.config,self.release=config,release; self.plan,self.request=plan,copy.deepcopy(request)
        self.gate,self.collector,self.backend=gate,collector,backend; self.operation,self.monotonic=operation,monotonic
        self._plan_frozen=_freeze(_plan_dict(plan)); self._request_frozen=_freeze(request); self._release_frozen=_freeze(dict(release))
        self._config_frozen = _freeze(dict(config))
        self._issued = {}
    def _check_frozen(self,permit):
        need(_freeze(_plan_dict(self.plan))==self._plan_frozen and _freeze(self.request)==self._request_frozen and _freeze(dict(self.release))==self._release_frozen and _freeze(dict(self.config))==self._config_frozen,'SESSION_BINDING_MUTATED')
        need(isinstance(permit, Permit) and id(permit) in self._issued and
             _freeze(permit.bindings) == self._request_frozen and
             type(permit.expires_monotonic) in (int,float) and
             math.isfinite(permit.expires_monotonic) and
             permit.expires_monotonic == self._issued[id(permit)], 'RELEASE_PERMIT_INVALID')
        now = self.monotonic()
        need(type(now) in (int,float) and not isinstance(now,bool) and math.isfinite(now) and
             now < permit.expires_monotonic, 'PERMIT_EXPIRED')
        self.gate.revalidate(permit,self.request)
    def authorize(self):
        permit=self.gate.authorize(copy.deepcopy(self.request))
        need(isinstance(permit,Permit) and _freeze(permit.bindings)==self._request_frozen and type(permit.expires_monotonic) in (int,float) and not isinstance(permit.expires_monotonic,bool) and math.isfinite(permit.expires_monotonic),'RELEASE_PERMIT_INVALID')
        self._issued[id(permit)] = permit.expires_monotonic
        self._check_frozen(permit); return permit
    def capture_full(self,phase=None):
        phase=self.collector.initial_phase() if phase is None else copy.deepcopy(phase); cap=self.collector.observe(phase); doc=capture_document(cap)
        _complete(cap); _phase_matches(doc,phase,self.release['id'])
        return cap,phase
    def inspect(self): return self.collector.inspect()
    def _replay(self,tx,before,phase,result):
        need(type(result) is dict and set(result) == {'expected','phase','outcomes','status'} and
             result['status'] in ('DONE','HELD_REQUIRES_OWNER') and
             type(result['outcomes']) is list and
             (bool(result['outcomes']) or result['status']=='HELD_REQUIRES_OWNER'),
             'STEP_RESULT_INVALID')
        expected,projected,last=before,phase,phase['sequence']
        for outcome in result['outcomes']:
            need(type(outcome) is dict and set(outcome) == {'schema','transaction','sequence',
                 'intentSha256','kind','beforeSubject','effects','proof','status'} and
                 outcome['schema'] == 'friday-native-outcome/v1' and outcome['status'] == 'DONE',
                 'OUTCOME_SCHEMA_INVALID')
            need(type(outcome['sequence']) is int and outcome['sequence']==last+1,
                 'OUTCOME_SEQUENCE_INVALID')
            need(outcome['transaction'] == tx['id'] and
                 outcome['beforeSubject'] == projected['expectedCaptureSubject'],
                 'OUTCOME_BINDING_INVALID')
            intent=self.backend.read_intent(tx,outcome['sequence'],outcome['intentSha256'])
            need(type(intent) is dict and intent.get('schema') == 'friday-native-intent/v1' and
                 intent.get('transaction') == tx['id'] and intent.get('sequence') == outcome['sequence'] and
                 intent.get('kind') == outcome['kind'] and intent.get('beforeSubject') == outcome['beforeSubject'] and
                 intent.get('intentSha256') == outcome['intentSha256'] and
                 _guard._digest({k:v for k,v in intent.items() if k != 'intentSha256'}) == outcome['intentSha256'],
                 'SEALED_INTENT_BINDING_INVALID')
            expected,projected=self.backend.predict(expected,projected,intent,outcome); last+=1
            _complete(expected); _phase_matches(capture_document(expected),projected,self.release['id'])
        need(result['expected'] is not None and result['phase'] is not None and
             _freeze(capture_document(expected))==_freeze(capture_document(result['expected'])) and
             _freeze(projected)==_freeze(result['phase']),'STEP_REPLAY_MISMATCH')
        return expected,projected

    def _final(self, expected, phase):
        doc = _complete(expected); _phase_matches(doc,phase,self.release['id']); s=doc['snapshot']
        source=self.release['source']; pins={'manifest':source['manifestRef']['sha256'],
                                             'config':self.plan.target_config}
        need(s['repo']['head'] == self.plan.target and s['source']['manifest'] == pins['manifest']
             and s['source']['pins'] == source['pins'] and s['source']['exports'] == source['exports']
             and all(s['source'][k] is True for k in
                 ('liveCommittedExact','closureExact','observedIndexLiveExact')), 'FINAL_SOURCE_INVALID')
        need(s['config'] == self.plan.target_config and s['pins']['disk'] == pins and
             set(s['pins']['loaded']) == set(_operator.LANES) and
             all(v == pins for v in s['pins']['loaded'].values()), 'FINAL_PINS_INVALID')
        for name in _operator.INSTALL_UNITS:
            key='unit:'+str(Path(self.config['unitInstallDir'])/name)
            need(s['units'].get(key,{}).get('sha256') == self.plan.unit_shas[name], 'FINAL_UNIT_INVALID')
        need(set(s['timers']) == set(_operator.LANES) and
             all(s['timers'][lane] == self.plan.before['timers'][lane]
                 for lane in _operator.OLD_LANES) and
             s['timers'][_operator.DEADLINE]['enabled'] is self.plan.deadline_enabled and
             s['timers'][_operator.DEADLINE]['active'] is self.plan.deadline_active,
             'FINAL_TIMER_STATE_INVALID')
        need(s['protected'] == self.plan.before['protected'] and s['lease'] is None,
             'FINAL_PRESERVATION_INVALID')

    def _held(self, transaction):
        return {'status':'HELD_REQUIRES_OWNER','transaction':transaction}

    def _restore_binding(self, transaction):
        need(self.operation == 'restore' and type(transaction) is str and
             re.fullmatch('[a-f0-9]{64}', transaction) is not None and
             self.request.get('operation') == 'restore' and
             self.request.get('transaction') == transaction and
             self.request.get('releaseId') == self.release['id'] and
             self.request.get('planDigest') == self.release['planDigest'],
             'RESTORE_TRANSACTION_INVALID')

    def _restore_history(self, transaction):
        """Use authenticated original history, never a mutable checkpoint."""
        self._restore_binding(transaction)
        history = self.backend._verified_history(transaction)
        need(type(history) is dict and history.get('transaction') == transaction and
             history.get('releaseId') == self.release['id'] and
             history.get('planDigest') == self.release['planDigest'] and
             type(history.get('applyEnvelopeBytes')) is bytes and
             _sha(history['applyEnvelopeBytes']) == self.release['planFileSha256'],
             'RESTORE_RELEASE_BINDING')
        original = _complete(history['baseline'])
        approved = _complete(self.release['baseline'])
        need(_guard._semantic(original) ==
             _guard._semantic(approved) and
             _freeze(approved['snapshot']) == _freeze(self.plan.before),
             'RESTORE_BASELINE_BINDING')
        _phase_matches(_complete(history['expected']), history['phase'], self.release['id'])
        return history

    def _restore_boundary(self, transaction, history):
        return _Boundary(self,lambda proven:closed_restore_table(history,proven),
                         history['expected'],history['phase'],transaction,history)

    def _finish_restore(self, transaction, history, result, permit, lease, boundary=None):
        if (result.get('status') == 'HELD_REQUIRES_OWNER' and not result.get('outcomes') and
                result.get('expected') is None and result.get('phase') is None):
            return self._held(transaction)
        if boundary is None:
            expected, phase = self._replay({'id':transaction}, history['expected'],
                                           history['phase'], result)
        else:
            # Every outcome was already authenticated one by one; the batch
            # result must be exactly the root-proven state, never adopted.
            expected, phase = boundary.state()
            need(result.get('expected') is not None and
                 _freeze(capture_document(expected))==_freeze(capture_document(result['expected'])) and
                 _freeze(phase)==_freeze(result.get('phase')),'STEP_REPLAY_MISMATCH')
        if result['status'] != 'DONE': return self._held(transaction)
        if boundary is not None: boundary.complete()
        _Boundary(self).check(expected, phase, permit, lease, 'restored', lease_mode='released')
        target = self.backend.derive_restore_target(transaction, history)
        need(_guard._semantic(capture_document(expected)) ==
             _guard._semantic(capture_document(target)),
             'RESTORE_BASELINE_MISMATCH')
        self.backend.seal_restore(transaction, expected, history)
        self.backend.close_originals()
        return {'status':'RESTORED','transaction':transaction}

    def _recover(self, transaction, lease):
        """Acquire separate restoration authority; an apply Permit cannot restore."""
        try:
            modules=_modules(); trust=modules['native_trust']
            request=trust.derive_request(self.plan, plan_file_sha256=self.release['planFileSha256'],
                release=self.release, operation='restore', transaction=transaction,
                contracts=_contracts())
            session=NativeSession(config=self.config,release=self.release,plan=self.plan,
                request=request,gate=self.gate,collector=self.collector,backend=self.backend,
                operation='restore',monotonic=self.monotonic)
            session._restore_binding(transaction)
            permit=session.authorize()
            history=session._restore_history(transaction)
            boundary=session._restore_boundary(transaction,history)
            result=self.backend.recover({'id':transaction},permit,lease,boundary=boundary)
            return session._finish_restore(transaction,history,result,permit,lease,boundary)
        except Exception:
            return self._held(transaction)
    def execute(self):
        need(self.operation=='apply','SESSION_OPERATION_MISMATCH'); validate_plan(self.plan,self.release,self.config); permit=self.authorize()
        normal = closed_actions(self.plan)
        need(_freeze(list(self.backend.actions(self.plan))) == _freeze(list(normal)),
             'CLOSED_ACTION_SEQUENCE_INVALID')
        table = closed_apply_table(self.plan)
        need(_freeze(list(self.backend.apply_table(self.plan))) == _freeze(list(table)),
             'CLOSED_ACTION_SEQUENCE_INVALID')
        baseline,phase=self.capture_full(); need(_guard._semantic(capture_document(baseline))==_guard._semantic(capture_document(self.release['baseline'])),'APPROVED_BASELINE_DRIFT')
        boundary=_Boundary(self,table,baseline,phase); tx=None; lease=None
        try:
            boundary.check(baseline,phase,permit,None,'begin',lease_mode='none')
            tx=self.backend.begin(self.plan,baseline,{'apply':permit},boundary=boundary); owner=self.config['owner']
            boundary.bind(tx['id'])
            lease=self.backend.checked_lease(tx,self.plan,owner['uid'],owner['gid'],_guard._digest(self.release['source'])); expected=baseline
            for _ in table:
                self._check_frozen(permit); action=boundary.next_row()
                result=self.backend.step(tx,expected,phase,action,{'apply':permit},lease,boundary)
                expected,phase=boundary.accept(tx,result)
                if result['status'] != 'DONE': return self._held(tx['id'])
            boundary.complete()
            boundary.check(expected,phase,permit,lease,'final',lease_mode='released')
            self._final(expected,phase)
            self.backend.close_originals()
            return {'status':'COMMITTED','transaction':tx['id']}
        except Exception:
            transaction=tx['id'] if tx else self.backend.pending_transaction()
            if transaction is None: raise
            return self._recover(transaction,lease)
    def restore(self,transaction):
        self._restore_binding(transaction); permit=self.authorize(); owner=self.config['owner']
        history=self._restore_history(transaction)
        boundary=self._restore_boundary(transaction,history)
        boundary.table()  # root gates (fresh leg, holder ancestry) refuse before any new lease
        lease=self.backend.restore_lease(transaction,owner['uid'],owner['gid'],_guard._digest(self.release['source']))
        result=self.backend.restore_owned(transaction,permit,lease,boundary=boundary)
        return self._finish_restore(transaction,history,result,permit,lease,boundary)

def _contracts():
    modules=globals().get('_PINNED_NATIVE_MODULES',{})
    return SimpleNamespace(Plan=Plan,Permit=Permit,Capture=Capture,Refused=Refused,guard=_guard,
        collector=_collector,operator=_operator,native_systemd=modules.get('native_systemd'))
# First-baseline candidate (design bc90980f…, F1): the exact reserved inspect
# envelope.  The ID cannot match SAFE_ID, so it can never be a release.
FIRST_BASELINE_RELEASE='__FIRST_BASELINE_CANDIDATE__'
FIRST_BASELINE_ENVELOPE={'release':FIRST_BASELINE_RELEASE,'candidate':'friday-native-first-baseline/v1'}
def first_baseline_candidate(envelope_bytes):
    """Closed, read-only, UNREVIEWED acquisition.  Builds no gate, backend,
    Permit, WAL, NativeCapture or session; writes only the private sink."""
    need(type(envelope_bytes) is bytes and json.loads(envelope_bytes)==FIRST_BASELINE_ENVELOPE,'CANDIDATE_ENVELOPE_SCHEMA')
    modules=_modules(); contracts=_contracts(); trust=modules['native_trust']; cm=modules['native_capture']
    bundle=globals().get('_VERIFIED_BUNDLE') or {}; boot=globals().get('_BOOTSTRAP_PROVENANCE')
    need(boot is not None and set(boot)=={'bootstrap','artifactRoot','files'} and
         set(boot['files'])==set(bundle),'BOOTSTRAP_PROVENANCE_REQUIRED')
    policy=trust.load_capture_host_policy(contracts=contracts)
    target=trust.first_baseline_input(policy,contracts=contracts)
    collected=cm.collect_candidate(dict(policy),contracts,target)
    _modules()  # verified bootstrap closure unchanged across the acquisition
    trust.recheck_capture_policy(policy,contracts=contracts)
    trust.recheck_first_baseline_input(policy,target,contracts=contracts)
    provenance={'envelopeSha256':_sha(envelope_bytes),
                'policy':{'path':policy._private['path'],'rawSha256':policy._private['rawSha256'],
                          'witness':list(policy._private['witness']),'policySha256':policy._private['policySha256']},
                'bootstrap':{'path':boot['bootstrap']['path'],'rawSha256':boot['bootstrap']['rawSha256'],
                             'witness':list(boot['bootstrap']['witness']),'artifactRoot':boot['artifactRoot'],
                             'files':{name:{'sha256':row['sha256'],'witness':list(row['witness'])}
                                      for name,row in sorted(boot['files'].items())}},
                'closureSha256':_guard._digest({name:_sha(raw) for name,raw in sorted(bundle.items())})}
    return cm.seal_candidate(dict(policy),contracts,target,collected,provenance)
def host_session(release_id,plan_bytes,operation='apply',transaction=None):
    need(release_id!=FIRST_BASELINE_RELEASE,'CANDIDATE_NOT_A_RELEASE')
    modules=_modules(); contracts=_contracts(); trust=modules['native_trust']; cm=modules['native_capture']; tm=modules['native_transaction']
    config=trust.load_host_config(contracts=contracts)
    if operation=='restore':
        loaded=tm.NativeBackend.load_transaction(config,contracts,transaction)
        need(loaded['releaseId'] == release_id, 'RESTORE_RELEASE_BINDING')
        original=loaded['applyEnvelopeBytes']; release=trust.verify_release(config,release_id,original,contracts=contracts); plan_doc=json.loads(original)['plan']
    else:
        release=trust.verify_release(config,release_id,plan_bytes,contracts=contracts); plan_doc=json.loads(plan_bytes)['plan']
    plan=Plan(**{**plan_doc,'changed_paths':tuple(plan_doc['changed_paths'])})
    request=trust.derive_request(plan,plan_file_sha256=release['planFileSha256'],release=release,operation=operation,transaction=transaction,contracts=contracts)
    gate=trust.TrustedGate(config,contracts,release); collector=cm.NativeCapture(dict(config),contracts,dict(release)); backend=tm.NativeBackend(dict(config),contracts,release,collector)
    return NativeSession(config=config,release=release,plan=plan,request=request,gate=gate,collector=collector,backend=backend,operation=operation)
