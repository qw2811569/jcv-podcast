#!/usr/bin/env python3
"""Development-only raw mirror and manifest producer; the Drive API uploader (JP-21) uploads, no model."""
import sys
sys.dont_write_bytecode = True
import argparse
import base64
from contextlib import contextmanager
import datetime as dt
import fcntl
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import platform
import re
import socket
import stat
import subprocess
import tempfile
import uuid

REPO = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('twse_fetch', REPO/'podcast/app-tools/twse-fetch/twse-fetch-v1.0.2.py')
market = importlib.util.module_from_spec(spec); spec.loader.exec_module(market)
spec = importlib.util.spec_from_file_location('codex_refusal', Path(__file__).parent/'lib/codex_refusal.py')
refusal = importlib.util.module_from_spec(spec); spec.loader.exec_module(refusal)
spec = importlib.util.spec_from_file_location('mirror_telegram_alert', Path(__file__).parent/'lib/mirror_telegram_alert.py')
telegram_alert = importlib.util.module_from_spec(spec); spec.loader.exec_module(telegram_alert)
TAIPEI = market.TAIPEI
# MI_INDEX and T86 keep their independent collection windows and final cutoffs.
COLLECTION_WINDOWS = {'weekly': ((18, 20), (20, 50)), 'T86': ((18, 10), (20, 40))}


def collection_cutoff(source, day):
    hour, minute = COLLECTION_WINDOWS[source][1]
    return dt.datetime.combine(dt.date.fromisoformat(day), dt.time(hour, minute), TAIPEI)


def in_collection_window(source, now):
    now = now.astimezone(TAIPEI)
    start, end = COLLECTION_WINDOWS[source]
    return start <= (now.hour, now.minute) <= end


CACHE_ID = '1VyvBe_EbxINykSCosZ7PgX8FB5_FJgyE'
MAX_BATCH_UPLOAD_ATTEMPTS = 3
# JP-22: uploads go through the standard-library Drive API uploader of this same release; no model, no launcher.
UPLOADER = REPO/'podcast/tools/lib/drive_api_uploader.py'
UPLOADER_EXIT_NOT_WRITTEN = 2
UPLOADER_EXTRA_ARGS = ()  # tests only (loopback fake Drive); production passes nothing, credentials stay at the uploader default
UPLOAD_TIMEOUT_SECONDS = 5400
# Proven zero-write outcomes: retried by the next slot, never counted toward MAX_BATCH_UPLOAD_ATTEMPTS.
RETRYABLE_REASONS = ('USAGE_LIMIT_BEFORE_UPLOAD', 'API_NOT_WRITTEN')
CALENDAR = 'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule'
# OpenAPI rolls to next year every November; the website serves the same table per year.
CALENDAR_BY_YEAR = 'https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json&date={year}0101'
CALENDAR_OTHER_YEAR_EXIT = 3
MOPS = 'https://mopsov.twse.com.tw/server-java/FileDownLoad'
MOPS_LIST = 'https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1'


def require_development_host():
    if platform.system() == 'Darwin':
        # Use JP-90's actual gate, not a second allowlist implementation.
        spec = importlib.util.spec_from_file_location('feed_host_gate', Path(__file__).with_name('drive-cycle.py'))
        feed = importlib.util.module_from_spec(spec); spec.loader.exec_module(feed)
        feed.require_development_host()
    elif socket.gethostname().split('.')[0] != 'jcv-code-dev':
        raise ValueError('DEVELOPMENT_HOST_REQUIRED')


_CUTOVER = None


def cutover_module():
    # Lazy: only Mac cutover roots carry this file; systemd pins need it only if a record exists.
    global _CUTOVER
    if _CUTOVER is None:
        spec = importlib.util.spec_from_file_location('mirror_cutover', Path(__file__).parent/'lib/mirror_cutover.py')
        module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
        _CUTOVER = module
    return _CUTOVER


def require_upload_cutover(root):
    if platform.system() == 'Darwin':
        cutover_module().verify_marker(root)


@contextmanager
def shared_lock(root, inherited=None):
    path = root/'mirror.lock'
    fd = inherited if inherited is not None else os.open(path, os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW|os.O_NONBLOCK, 0o600)
    with os.fdopen(fd, 'rb') as lock:
        if not stat.S_ISREG(os.fstat(fd).st_mode) or not os.path.samestat(os.fstat(fd), path.lstat()):
            raise ValueError('UNSAFE_MIRROR_LOCK')
        os.set_inheritable(fd, False)
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            yield False
        else:
            yield True  # close, never unlock the supervisor's shared file description


def workspace_paths(content_root):
    """Use the canonical JS resolver, including env precedence and fail-closed config."""
    resolver = REPO/'podcast/tools/lib/workspace-roots.mjs'
    script = ('import {resolveWorkspaceRoot} from '+json.dumps(resolver.as_uri())+';'
              'console.log(JSON.stringify(resolveWorkspaceRoot(process.argv[1])))')
    result = subprocess.run(['node','--input-type=module','-e',script,str(content_root)],
                            capture_output=True,text=True,timeout=30,check=True)
    workspace = Path(json.loads(result.stdout))
    return {'workspace':workspace,
            'tracking':workspace/'docs/podcast/tracking-universe.md'}


def resolve_tracking_file(tracking_file=None, content_root=None, *, env=None):
    """Prefer explicit CLI/PODCAST_TRACKING_FILE over legacy PODCAST_WORKSPACE_ROOT."""
    if tracking_file is not None:
        return Path(tracking_file)
    source_env = os.environ if env is None else env
    raw = source_env.get('PODCAST_TRACKING_FILE')
    if raw:
        if not Path(raw).is_absolute():
            raise ValueError('PODCAST_INVALID_TRACKING_FILE')
        return Path(os.path.normpath(raw))
    return workspace_paths(content_root or REPO/'podcast')['tracking']


ALERT_CODE_RE = re.compile(r'^([A-Z][A-Z0-9_]{2,99})\b')


def extract_error_code(error):
    """Extract leading uppercase error token or exception class name for safe alert logs."""
    match = ALERT_CODE_RE.match(str(error).strip())
    return match.group(1) if match else type(error).__name__


def alert_failure(root, stage, reason, detail='', *, job='blocked-data-mirror', dedup_key=None, now=None):
    """Send a best-effort Telegram failure alert without raising."""
    return telegram_alert.safe_notify_failure(
        root, job=job, stage=stage, reason=reason, detail=detail, dedup_key=dedup_key, now=now)


def alert_cutover_failure(root_path, error, *, job='blocked-data-mirror', now=None):
    """Only persist cutover alert state when root exists, is not a symlink, and already has cutover.json."""
    code = extract_error_code(error)
    cutover_marker = root_path / 'cutover.json'
    if (root_path.is_symlink() or not root_path.is_dir()
            or cutover_marker.is_symlink() or not cutover_marker.is_file()):
        print(f'{job}: CUTOVER_FAILED {code}', file=sys.stderr, flush=True)
        return {'action': 'skipped_pre_cutover', 'error': code}
    return alert_failure(root_path, 'cutover', code, str(error), job=job, now=now)


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary=path.with_name(path.name+'.tmp')
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+'\n')
    temporary.replace(path)


def digest(raw): return hashlib.sha256(raw).hexdigest()


def immutable(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        if path.read_bytes() == raw: return path
        path = path.with_name(path.stem + '-sha256-' + digest(raw) + path.suffix)
    try:
        with path.open('xb') as stream: stream.write(raw)
    except FileExistsError:
        if path.read_bytes() != raw: raise ValueError('IMMUTABLE_FILE_COLLISION')
    return path


def stable_receipt(value):
    """Fetch time and transport attempts do not change the artifact identity."""
    if isinstance(value, dict):
        return {k:stable_receipt(v) for k,v in value.items()
                if k not in ('fetched_at','attempts','raw_file')}
    if isinstance(value, list): return [stable_receipt(v) for v in value]
    return value


def mime_for(name):
    return {'.pdf':'application/pdf','.json':'application/json'}.get(Path(name).suffix.lower(),'text/plain')


def sidecar_paths(path):
    meta = path.with_name(path.name + '.meta.json')
    return [meta, *sorted(meta.parent.glob(meta.stem + '-sha256-*' + meta.suffix))]


def record(root, relative, raw, receipt, error=None, new_files=None, valid_originals=None):
    """Return a stable meta path. Failures stay local and never mint versions."""
    receipt = {**receipt, 'error': error or receipt.get('error')}
    receipt.setdefault('fetched_at', market.timestamp())
    for field in ('source_endpoint','http_status','bytes','sha256'):receipt.setdefault(field,None)
    path = root / relative
    if raw is not None: receipt.update(bytes=len(raw), sha256=digest(raw))
    if receipt['error']:
        failed = path.with_name(path.name+'.error-body.txt')
        if raw is not None:
            failed.parent.mkdir(parents=True,exist_ok=True)
            if not failed.exists() or failed.read_bytes()!=raw: failed.write_bytes(raw)
            receipt['error_body_file']=str(failed.relative_to(root))
        meta=path.with_name(path.name+'.meta.json')
        if not meta.exists() or stable_receipt(json.loads(meta.read_bytes()))!=stable_receipt(receipt):
            save(meta,receipt)
        return str(meta.relative_to(root))
    if raw is None: raise ValueError('VALID_RECORD_REQUIRES_BYTES')
    target=path
    if path.exists() and path.read_bytes()!=raw:
        target=path.with_name(path.stem+'-sha256-'+digest(raw)+path.suffix)
    raw_created=not target.exists()
    path = immutable(path,raw)
    candidates = sidecar_paths(path)
    meta = candidates[0]
    for previous in candidates:
        if previous.exists() and stable_receipt(json.loads(previous.read_bytes())) == stable_receipt(receipt):
            return str(previous.relative_to(root))
    rendered=(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n').encode()
    target_meta=meta if not meta.exists() else meta.with_name(meta.stem+'-sha256-'+digest(rendered)+meta.suffix)
    meta_created=not target_meta.exists()
    meta=immutable(meta,rendered)
    if new_files is not None:
        if raw_created:new_files.append(str(path.relative_to(root)))
        if meta_created:new_files.append(str(meta.relative_to(root)))
    if valid_originals is not None and raw_created: valid_originals.append(str(path.relative_to(root)))
    return str(meta.relative_to(root))


def load_state(path):
    return json.loads(path.read_bytes()) if path.exists() else {}


def without_list_sha(value):
    if isinstance(value,dict):return {k:without_list_sha(v) for k,v in value.items() if k!='list_sha256'}
    if isinstance(value,list):return [without_list_sha(v) for v in value]
    return value


def valid_original_file(file, raw):
    if '.meta' in file.name:return False
    if file.name.startswith('universe') and file.suffix=='.json':
        try:return json.loads(raw).get('status')!='EPISODE_INPUT_STALE'
        except (ValueError,AttributeError):return False
    return True


def requires_sidecar(relative):
    path = Path(relative)
    if '.meta' in path.name or '.superseded' in path.name:
        return False
    top = path.parts[0] if len(path.parts) >= 2 else ''
    return (top in ('twse', 'tpex') and path.suffix.lower() == '.json') or (top == 'mops' and path.suffix.lower() == '.pdf')


def has_matching_sidecar(file, raw, sha):
    # Same strictness as podcast/app-tools/twse-fetch/twse-fetch-v1.1.2.py::collect(): any corrupt sidecar rejects.
    candidates = sidecar_paths(file)
    primary, matched = candidates[0], False
    for sidecar in candidates:
        if not sidecar.exists() and not sidecar.is_symlink(): continue
        if sidecar.is_symlink() or not sidecar.is_file(): return False
        try: sidecar_raw = sidecar.read_bytes(); meta = json.loads(sidecar_raw)
        except (OSError, ValueError): return False
        if not isinstance(meta, dict): return False
        if sidecar != primary and sidecar.name != f'{primary.stem}-sha256-{digest(sidecar_raw)}{primary.suffix}':
            return False
        if (not meta.get('error') and meta.get('sha256') == sha
                and type(meta.get('bytes')) is int and meta['bytes'] == len(raw)):
            matched = True
    return matched


def append_unattributed_gaps(gaps, upload_state):
    for gap in upload_state.get('gaps', []):
        if gap.get('error') == 'UNATTRIBUTED_ORIGINAL' and gap not in gaps:
            gaps.append(gap)


ABANDON_RECORD = 'readback-abandoned.json'
ABSENT_STATUSES = ('FILE_ABSENT', 'PARENT_ABSENT')
APPROVAL_KEYS = {'batch', 'manifest_sha256', 'intent_sha256', 'approved_at', 'source', 'quote'}


def canonical_digest(value):
    return digest(json.dumps(value, sort_keys=True, ensure_ascii=False).encode())


def require_owner_approval(approval, cutover):
    """An operator-entered record of the owner's ruling for the pinned batch only."""
    if (not isinstance(approval, dict) or set(approval) != APPROVAL_KEYS
            or (approval['batch'], approval['manifest_sha256'], approval['intent_sha256'])
            != (cutover.BATCH, cutover.MANIFEST_SHA256, cutover.INTENT_SHA256)
            or any(not isinstance(approval[k], str) or not approval[k].strip() for k in ('approved_at', 'source', 'quote'))):
        raise ValueError('OWNER_APPROVAL_REQUIRED_FOR_EXACT_BATCH')
    if dt.datetime.fromisoformat(approval['approved_at']).utcoffset() is None:
        raise ValueError('OWNER_APPROVAL_TIMESTAMP_REQUIRES_TIMEZONE')


def suppressed_rows(files):
    return [{'relative_path': row['relative_path'], 'bytes': row['bytes'], 'sha256': row['sha256']} for row in files]


def all_absent(report, files):
    """Every manifest row, in order, is a definite absence from one complete listing."""
    rows = report.get('files') if isinstance(report, dict) else None
    paths = [row['relative_path'] for row in files]
    return (bool(files) and isinstance(rows, list) and len(set(paths)) == len(paths)
            and [row.get('relative_path') for row in rows] == paths
            and all(row.get('status') in ABSENT_STATUSES and row.get('sha256') == source['sha256']
                    and row.get('bytes') == source['bytes'] for row, source in zip(rows, files))
            and report.get('verified_files') == 0 and report.get('verified_rows_not_a_receipt') == []
            and report.get('readback_basis') == 'KEEP_UNKNOWN' and report.get('folder_id') == CACHE_ID)


def check_abandon_record(record, batch, cutover):
    """Validate an abandonment record against the untouched intent/manifest bytes; raise otherwise."""
    receipt = batch/'upload-receipt.json'
    manifest_sha, intent_sha = cutover.sha(batch/'manifest.json'), cutover.sha(batch/'upload-intent.json')
    manifest = load_state(batch/'manifest.json'); files = manifest.get('files') or []
    report = record.get('readback_report') if isinstance(record, dict) else None
    try:require_owner_approval(record.get('owner_approval'), cutover)
    except (AttributeError, TypeError, ValueError) as error:raise ValueError('ABANDON_RECORD_INVALID') from error
    if (batch.name != cutover.BATCH or receipt.exists() or receipt.is_symlink()
            or (manifest_sha, intent_sha) != (cutover.MANIFEST_SHA256, cutover.INTENT_SHA256)
            or load_state(batch/'upload-intent.json').get('manifest_sha256') != manifest_sha
            or manifest.get('allowed_root') != CACHE_ID
            or record.get('schema') != cutover.ABANDON_SCHEMA or record.get('status') != cutover.ABANDONED
            or record.get('batch') != cutover.BATCH
            or record.get('manifest_sha256') != manifest_sha or record.get('intent_sha256') != intent_sha
            or record.get('readback_report_sha256') != canonical_digest(report)
            or not all_absent(report, files) or record.get('suppressed') != suppressed_rows(files)):
        raise ValueError('ABANDON_RECORD_INVALID')
    return record['suppressed']


def abandoned_rows(root):
    """Exact relative path + SHA of the one owner-approved abandoned batch, or none."""
    records = sorted((root/'batches').glob('*/'+ABANDON_RECORD))
    if not records:
        return []
    cutover = cutover_module()
    if records != [root/'batches'/cutover.BATCH/ABANDON_RECORD] or records[0].is_symlink() or not records[0].is_file():
        raise ValueError('ABANDON_RECORD_UNSUPPORTED_BATCH')
    return check_abandon_record(load_state(records[0]), records[0].parent, cutover)


def pending_uploads(root):
    """Recover committed cache bytes even if collection died before its report/intent."""
    path=root/'state/uploads.json'
    state=load_state(path)
    state.setdefault('pending',{});state.setdefault('done',{})
    gaps=[g for g in state.get('gaps',[]) if g.get('error')!='UNATTRIBUTED_ORIGINAL']
    # Never rescan the abandoned old batch; scoped to its exact paths and SHAs, not dates.
    abandoned={row['relative_path']:row['sha256'] for row in abandoned_rows(root)}
    # Adopt older verified batches too; a crash after DONE must not replay them.
    for receipt_path in (root/'batches').glob('*/upload-receipt.json'):
        manifest=load_state(receipt_path.with_name('manifest.json'))
        receipt=load_state(receipt_path)
        if manifest.get('files') and validate_upload(receipt,manifest['files'],gaps):
            for row in manifest['files']:state['done'][row['relative_path']]=row
    for file in sorted((root/'data-cache').rglob('*')):
        if not file.is_file() or file.name.endswith('.tmp'):continue
        if file.is_symlink() or not file.resolve().is_relative_to((root/'data-cache').resolve()):
            raise ValueError('MANIFEST_PATH_ESCAPE')
        relative=str(file.relative_to(root/'data-cache'))
        raw=file.read_bytes()
        sha=digest(raw)
        if state['done'].get(relative,{}).get('sha256')==sha or abandoned.get(relative)==sha:
            state['pending'].pop(relative,None)
            continue
        if requires_sidecar(relative) and not has_matching_sidecar(file,raw,sha):
            state['pending'].pop(relative,None)
            gaps.append({'source':'DATA_CACHE_SCAN','error':'UNATTRIBUTED_ORIGINAL',
                         'relative_path':relative,'sha256':sha,'bytes':len(raw),'valid_original':False})
            continue
        row={'relative_path':relative,'local_path':str(file.resolve()),'bytes':len(raw),
             'sha256':sha,'mime':mime_for(relative),'valid_original':valid_original_file(file,raw)}
        state['pending'][relative]=row
    if gaps:state['gaps']=gaps
    else:state.pop('gaps',None)
    save(path,state)
    return state


def seed_upload_state(root, receipts):
    """Adopt explicitly supplied raw readbacks, including pre-MIME r1/r2 receipts."""
    verified={}
    for receipt_path in receipts:
        receipt=load_state(receipt_path)
        if receipt.get('status') not in ('DONE','VERIFIED_RAW_SHA','RAW_SHA_BYTES_PARENT_MIME_VERIFIED'):
            raise ValueError('SEED_REQUIRES_VERIFIED_READBACK')
        for row in receipt.get('files',[]):
            relative=row['relative_path'];file=root/'data-cache'/relative
            if file.is_symlink() or not file.resolve().is_relative_to((root/'data-cache').resolve()):
                raise ValueError('MANIFEST_PATH_ESCAPE')
            raw=file.read_bytes();sha=digest(raw)
            readback=row.get('readback_sha256')
            if receipt['status']=='RAW_SHA_BYTES_PARENT_MIME_VERIFIED':readback=row.get('sha256')
            if (readback!=sha or row.get('sha256',sha)!=sha or
                row.get('bytes')!=len(raw) or not row.get('file_id') or not row.get('parent_id')):
                raise ValueError('SEED_READBACK_MISMATCH: '+relative)
            verified[relative]={'relative_path':relative,'local_path':str(file.resolve()),
                'sha256':sha,'bytes':len(raw),'mime':mime_for(relative),
                'valid_original':'.meta' not in file.name,'seed_receipt':str(receipt_path),
                'file_id':row['file_id'],'parent_id':row['parent_id']}
    state=load_state(root/'state/uploads.json')
    state.setdefault('done',{}).update(verified);state.setdefault('pending',{})
    save(root/'state/uploads.json',state)
    state=pending_uploads(root)
    return {'status':'SEEDED','verified_files':len(verified),'pending':len(state['pending'])}


def acknowledge_upload(root, files, receipt):
    if not validate_upload(receipt,files):raise ValueError('UPLOAD_RAW_READBACK_INCOMPLETE')
    state=pending_uploads(root)
    for row in files:
        state['done'][row['relative_path']]=row
        pending=state['pending'].get(row['relative_path'])
        if pending and pending['sha256']==row['sha256']:state['pending'].pop(row['relative_path'])
    save(root/'state/uploads.json',state)


def final_failure(root, relative, meta, error):
    """One fixed public sidecar, no original, no versions and no wake."""
    path=root/'data-cache'/(relative+'.meta.json')
    if path.exists():
        previous=load_state(path)
        if (previous.get('status')=='final_failure' and
            stable_receipt(previous.get('event'))==stable_receipt(meta.get('event'))):return True
        return False
    previous=load_state(root/'state/failures'/(relative+'.meta.json'))
    value=without_list_sha({**previous,**meta})
    value.update(status='final_failure',error=error,bytes=None,sha256=None)
    value.setdefault('fetched_at',market.timestamp());value.setdefault('http_status',None)
    save(path,value)
    pending_uploads(root)
    return True


def pdf_failure_relative(event, name):
    identity=[event.get('event_id'),event['end_date'],event.get('time')]
    suffix=digest(json.dumps(identity,ensure_ascii=False).encode())
    file=Path(name or 'presentation-unavailable.pdf')
    return f'mops/{event["end_date"]}/{event["stock_id"]}-{file.stem}-event-{suffix}{file.suffix}'


def pdf_state_path(root,event,name):
    identity=[event.get('event_id'),event['stock_id'],event['end_date'],event.get('time'),name]
    return root/'state'/('pdf-'+digest(json.dumps(identity,ensure_ascii=False).encode())+'.json')


def failure_state(path, now, previous, error, deadline=None):
    attempts=previous.get('attempts',0)+1
    # 30/60/120 minute backoff; the same official host is retried, never bypassed.
    delay=min(30 * 2**min(attempts-1,2),120)
    next_at=now+dt.timedelta(minutes=delay)
    if deadline is not None: next_at=min(next_at,deadline)
    value={'status':'pending','attempts':attempts,'error':error,'last_attempt_at':now.isoformat(),
           'next_attempt_at':next_at.isoformat()}
    save(path,value);return value


def due(state,now):
    return state.get('status') not in ('success','final_failure') and (
        not state.get('next_attempt_at') or now>=dt.datetime.fromisoformat(state['next_attempt_at']))


def event_start(event):
    time=event.get('time')
    if not isinstance(time,str) or not re.fullmatch(r'\d{2}:\d{2}',time):
        raise ValueError('MOPS_EVENT_TIME_UNAVAILABLE')
    return dt.datetime.fromisoformat(event['end_date']+'T'+time).replace(tzinfo=TAIPEI)


def helper(mode, file, arg):
    result = subprocess.run(['node',str(REPO/'podcast/tools/blocked-data-calendar.mjs'),mode,str(file),arg],
                            capture_output=True,text=True,timeout=30,check=True)
    return json.loads(result.stdout)


def trading_calendar(root, transport, now, day, calendar_file):
    """Same-year official original only: OpenAPI, the per-year endpoint, then the archived bytes."""
    def read(file):
        try:return helper('calendar',file,day)
        except subprocess.CalledProcessError as error:
            if error.returncode!=CALENDAR_OTHER_YEAR_EXIT:raise
    calendar=read(calendar_file)
    if calendar:return {**calendar,'calendar_source':CALENDAR}
    year=day[:4];url=CALENDAR_BY_YEAR.format(year=year)
    raw,meta=transport.fetch(url)
    # An HTML answer is the site refusing, same as the producer's content-type check.
    if raw is not None and not meta.get('error') and 'html' not in str(meta.get('content_type') or '').lower():
        calendar=read(immutable(root/'inputs'/f'holidaySchedule-{year}-by-year-{now.date().isoformat()}.json',raw))
        if calendar:return {**calendar,'calendar_source':url}
    try:return {**helper('archived-calendar','-',day),'calendar_source':'archived-original:'+year}
    except subprocess.CalledProcessError as error:
        raise ValueError('CALENDAR_YEAR_UNAVAILABLE: '+year+'; '+url+' '+str(meta.get('error') or 'returned another year')+'; '
                         +(error.stderr or '').strip()) from error


# Episode intake, in this order. The producer (collect-editorial-intake.mjs) writes either
# preclose (+ later postclose-delta) or, for an episode that missed the preclose window,
# late-start; it never writes the canonical name, kept for a hand-built root. The mirror only
# reads stock codes for the topic universe, so any one is enough, labelled by its own phase:
# a late-start (built after 15:01) is never relabelled as preclose, nor the reverse.
INTAKE_ORDER = (('editorial-intake.json',None),
                ('editorial-intake.late-start.json','late_start'),
                ('editorial-intake.preclose.json','preclose'))


def intake_phase(name):
    """'canonical'/'late_start'/'preclose' for an intake path, else None."""
    base=Path(name).name
    return next(('canonical' if phase is None else phase for file,phase in INTAKE_ORDER if file==base),None)


def intake_phase_problem(name, value):
    """A named-phase intake must say the same phase inside; None when it does."""
    expected=dict(INTAKE_ORDER).get(Path(name).name)
    if expected and value.get('phase')!=expected:
        return 'INTAKE_PHASE_MISMATCH: '+Path(name).name+' phase='+str(value.get('phase'))
    return None


def missing_intake_reason(episode):
    return 'NO_INTAKE: tried '+', '.join(episode+'/'+file for file,_ in INTAKE_ORDER)


def episode_inputs(content_root, expect_episode=None):
    sources=[];gaps=[];inputs=[]
    registry=content_root/'episode-registry.json'
    def gap(path,reason,blocking=True):
        gaps.append({'source':'P3 active episode input','error':'EPISODE_INPUT_MISSING',
                     'path':str(path.relative_to(content_root)),'reason':reason,'blocking':blocking})
    try:
        episode=json.loads(registry.read_bytes()).get('active_episode')
        if not isinstance(episode,str) or not re.fullmatch(r'ep[1-9][0-9]*',episode):
            raise ValueError('INVALID_ACTIVE_EPISODE')
        if expect_episode and episode!=expect_episode:
            raise ValueError('EPISODE_MISMATCH: expected '+expect_episode+' got '+episode)
    except (OSError,ValueError,AttributeError) as error:
        gap(registry,('OS_ERROR_'+str(error.errno)) if isinstance(error,OSError) else str(error));return [],sources,gaps
    intake=next((content_root/episode/file for file,_ in INTAKE_ORDER if (content_root/episode/file).is_file()),None)
    if intake is None:
        gap(content_root/episode/INTAKE_ORDER[0][0],missing_intake_reason(episode))
        intake=()
    else:intake=((intake,True),)
    for file,required in ((content_root/episode/'audience-brief.json',False),*intake):
        try:
            value=json.loads(file.read_bytes())
            if not isinstance(value,dict):raise ValueError('EPISODE_INPUT_NOT_OBJECT')
            problem=intake_phase_problem(file,value) if required else None
            if problem:raise ValueError(problem)
            inputs.append(value);sources.append(str(file))
        except (OSError,ValueError) as error:gap(file,('OS_ERROR_'+str(error.errno)) if isinstance(error,OSError) else str(error),required)
    return inputs,sources,gaps


# Formal snapshot identities the producer emits (formal-reader.py source_context and
# card-materials.mjs isFormalIdentity): the VM, or mac-local/v1 on either Mac formal root.
VM_FORMAL_IDENTITY = {'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'}
MAC_LOCAL_SOURCE = 'mac-local/v1'
MAC_FORMAL_ROOT_HOME = '/Users/chenkuichen/app/jcv-podcast/podcast'          # c362fa8f
MAC_FORMAL_ROOT_SSD = '/Volumes/JCV-Projects/runtime/jcv-podcast/podcast'    # b97bfab1, after A
MAC_FORMAL_ROOTS = (MAC_FORMAL_ROOT_HOME, MAC_FORMAL_ROOT_SSD)
HEX64 = re.compile(r'[0-9a-f]{64}')


def local_host_uuid_sha256():
    """sha256(IOPlatformUUID bytes), the producer's host_uuid_sha256; None when not verifiable here."""
    if platform.system()!='Darwin':return None
    try:
        raw=subprocess.check_output(['/usr/sbin/ioreg','-rd1','-c','IOPlatformExpertDevice'],
                                    text=True,timeout=5,stderr=subprocess.DEVNULL)
        matches=re.findall(r'^\s*"IOPlatformUUID"\s*=\s*"([0-9A-Fa-f-]+)"\s*$',raw,re.M)
        if len(matches)!=1:return None
        return hashlib.sha256(uuid.UUID(matches[0]).bytes).hexdigest()
    except (OSError,subprocess.SubprocessError,ValueError):
        return None


def formal_identity_problem(identity):
    """None for a trusted formal identity, else a short reason (never echoes the host hash)."""
    if not isinstance(identity,dict):return 'IDENTITY_NOT_OBJECT'
    if 'kind' not in identity:
        if any(identity.get(key)!=value for key,value in VM_FORMAL_IDENTITY.items()):return 'VM_IDENTITY_MISMATCH'
        return None
    if identity['kind']!=MAC_LOCAL_SOURCE:return 'IDENTITY_KIND_UNKNOWN'
    host=identity.get('host_uuid_sha256')
    if not isinstance(host,str) or not HEX64.fullmatch(host):return 'MAC_HOST_FORMAT'
    root=identity.get('root')
    if not isinstance(root,str) or root not in MAC_FORMAL_ROOTS:return 'MAC_ROOT_NOT_ALLOWED'
    volume=identity.get('volume_uuid_sha256')
    if 'volume_uuid_sha256' in identity and (not isinstance(volume,str) or not HEX64.fullmatch(volume)):
        return 'MAC_VOLUME_FORMAT'
    if root==MAC_FORMAL_ROOT_SSD and volume is None:return 'MAC_VOLUME_REQUIRED'
    local=local_host_uuid_sha256()
    if local is None:return 'MAC_HOST_UNVERIFIABLE'
    if host!=local:return 'MAC_HOST_MISMATCH'
    return None


def snapshot_inputs(snapshot, expect_episode):
    if not isinstance(snapshot,dict) or snapshot.get('schema')!='drive-formal-snapshot/v1':
        raise ValueError('FORMAL_SNAPSHOT_SCHEMA_UNSUPPORTED')
    problem=formal_identity_problem(snapshot.get('identity'))
    if problem:raise ValueError('FORMAL_SNAPSHOT_IDENTITY_UNTRUSTED: '+problem)
    if snapshot.get('episode')!=expect_episode or snapshot.get('active_episode')!=expect_episode:
        raise ValueError('FORMAL_SNAPSHOT_EPISODE_MISMATCH')
    names={row.get('path') for row in snapshot.get('files',[])}
    intake=next((expect_episode+'/'+file for file,_ in INTAKE_ORDER if expect_episode+'/'+file in names),None)
    if intake is None:raise ValueError('EPISODE_INPUT_MISSING: '+missing_intake_reason(expect_episode))
    selected=['episode-registry.json',intake]
    audience=expect_episode+'/audience-brief.json'
    if audience in names:selected.append(audience)
    blobs={}
    for name in selected:
        rows=[r for r in snapshot.get('files',[]) if r.get('path')==name]
        if len(rows)!=1:raise ValueError('EPISODE_INPUT_MISSING: '+name)
        row=rows[0];raw=base64.b64decode(row['base64'],validate=True)
        if len(raw)!=row['bytes'] or digest(raw)!=row['sha256']:raise ValueError('SNAPSHOT_RAW_BINDING_MISMATCH')
        value=json.loads(raw)
        if not isinstance(value,dict):raise ValueError('EPISODE_INPUT_NOT_OBJECT')
        if name==intake:
            problem=intake_phase_problem(name,value)
            if problem:raise ValueError(problem)
        blobs[name]=raw
    if json.loads(blobs['episode-registry.json']).get('active_episode')!=expect_episode:
        raise ValueError('SNAPSHOT_REGISTRY_MISMATCH')
    return blobs


def materialize_snapshot(snapshot_file, content_root, expect_episode):
    """Extract only byte-bound episode inputs from the existing formal reader receipt."""
    snapshot=json.loads(snapshot_file.read_bytes());blobs=snapshot_inputs(snapshot,expect_episode)
    content_root.mkdir(parents=True,exist_ok=False)
    for name,raw in blobs.items():
        path=content_root/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(raw)
    inputs,sources,gaps=episode_inputs(content_root,expect_episode)
    if any(gap['blocking'] for gap in gaps):raise ValueError('EPISODE_INPUT_MISSING: '+json.dumps(gaps))
    receipt={'schema':'mirror-content-snapshot/v1','episode':expect_episode,'source':str(snapshot_file.resolve()),
             'snapshot_sha256':digest(snapshot_file.read_bytes()),'snapshot_at_utc':snapshot['at_utc'],'gaps':gaps,
             'intake':next({'path':name,'phase':intake_phase(name)} for name in blobs if intake_phase(name)),
             'files':[{'path':name,'sha256':digest(raw),'bytes':len(raw)} for name,raw in blobs.items()]}
    save(content_root/'snapshot-source.json',receipt)
    return receipt


def verify_snapshot_root(content_root, expect_episode):
    receipt=load_state(content_root/'snapshot-source.json')
    if receipt.get('schema')!='mirror-content-snapshot/v1' or receipt.get('episode')!=expect_episode:
        raise ValueError('CONTENT_SNAPSHOT_RECEIPT_MISMATCH')
    snapshot_file=Path(receipt['source']);snapshot=json.loads(snapshot_file.read_bytes())
    if digest(snapshot_file.read_bytes())!=receipt['snapshot_sha256']:
        raise ValueError('SNAPSHOT_RAW_BINDING_MISMATCH')
    blobs=snapshot_inputs(snapshot,expect_episode)
    inputs,sources,gaps=episode_inputs(content_root,expect_episode)
    if any(gap['blocking'] for gap in gaps):raise ValueError('EPISODE_INPUT_MISSING')
    for file in sources:
        name=str(Path(file).relative_to(content_root))
        if name not in blobs:raise ValueError('UNBOUND_EPISODE_INPUT: '+name)
    for name,raw in blobs.items():
        if (content_root/name).read_bytes()!=raw:raise ValueError('SNAPSHOT_RAW_BINDING_MISMATCH: '+name)
    return receipt


def latest_feed_slot(now):
    local=now.astimezone(TAIPEI)
    slots=[]
    for offset in range(8):
        day=local.date()-dt.timedelta(days=offset)
        if day.weekday() not in (2,4):continue
        for hour,minute in ([(15,35)] if day.weekday()==2 else [(15,35),(18,40)]):
            slot=dt.datetime.combine(day,dt.time(hour,minute),tzinfo=TAIPEI)
            if slot<=local:slots.append(slot)
    return max(slots)


def refresh_feed_content(feed_runs, content_base, now, audit=None):
    """Consume exactly the formal snapshot bound by the newest natural feed packet."""
    audit={} if audit is None else audit
    ignored=[];candidates=[];audit['ignored_candidates']=ignored
    for path in feed_runs.glob('*/*/ready.json'):
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}-(wed|fri)(?:-[12])?',path.parent.parent.name):
            ignored.append({'ready':str(path),'reason':'NOT_NATURAL_FEED_RUN'});continue
        try:
            ready=load_state(path);captured=dt.datetime.fromisoformat(ready['captured_at'])
            if captured.tzinfo is None or captured>now:raise ValueError('INVALID_READY_CAPTURED_AT')
            candidates.append((captured,path,ready))
        except (OSError,ValueError,KeyError,TypeError) as error:
            ignored.append({'ready':str(path),'reason':type(error).__name__+':INVALID_READY_CAPTURED_AT'})
    if not candidates:raise ValueError('LATEST_FEED_SNAPSHOT_MISSING')
    candidates.sort(key=lambda item:(item[0],str(item[1])))
    captured_at,ready_file,ready=candidates[-1]
    ignored.extend({'ready':str(path),'captured_at':captured.isoformat(),'reason':'OLDER_CAPTURED_AT'}
                   for captured,path,_ in candidates[:-1])
    audit.update(ready=str(ready_file),captured_at=captured_at.isoformat())
    run=ready_file.parent.resolve()
    def bound_path(name,sha):
        path=Path(ready[name])
        if path.is_symlink() or not path.resolve().is_relative_to(run):raise ValueError('FEED_SOURCE_PATH_ESCAPE')
        raw=path.read_bytes()
        if digest(raw)!=ready[sha]:raise ValueError('FEED_SOURCE_SHA_MISMATCH')
        return path,json.loads(raw)
    snapshot_file,snapshot=bound_path('formal_snapshot','formal_snapshot_sha256')
    manifest_file,manifest=bound_path('manifest','manifest_sha256')
    rows=[row for row in manifest.get('files',[]) if row.get('publish_last')]
    if len(rows)!=1 or manifest.get('dryrun') or ready.get('status') not in ('READY','READY_PARTIAL'):
        raise ValueError('FEED_PACKET_BINDING_REQUIRED')
    row=rows[0];packet_file=Path(row['local_path']);packet_raw=packet_file.read_bytes()
    if (packet_file.is_symlink() or not packet_file.resolve().is_relative_to(run) or
        len(packet_raw)!=row['bytes'] or digest(packet_raw)!=row['sha256']):raise ValueError('FEED_PACKET_SHA_MISMATCH')
    packet=json.loads(packet_raw);episode=packet.get('episode')
    if episode!=ready.get('episode') or episode!=manifest.get('episode'):
        raise ValueError('FEED_EPISODE_MISMATCH')
    snapshot_inputs(snapshot,episode)
    slot=latest_feed_slot(now)
    captured=dt.datetime.fromisoformat(snapshot['at_utc'])
    if captured!=captured_at:raise ValueError('FEED_READY_SNAPSHOT_CAPTURE_MISMATCH')
    expected_kind='wed' if slot.weekday()==2 else 'fri'
    first_slot=slot.replace(hour=15,minute=35)
    retained_first=(slot.weekday()==4 and packet.get('feed_number')==1 and captured.tzinfo is not None
                    and captured>=first_slot and packet.get('air_date')==slot.date().isoformat())
    if (captured.tzinfo is None or (captured<slot and not retained_first) or captured>now or
        packet.get('air_date')!=slot.date().isoformat() or packet.get('slot')!=expected_kind or
        ready_file.parent.parent.name not in {packet['air_date']+'-'+expected_kind, packet['air_date']+'-'+expected_kind+'-'+str(packet.get('feed_number',1))}):
        raise ValueError('LATEST_FEED_SLOT_STALE: '+slot.strftime('%Y-%m-%d(%a) %H:%M%z'))
    content_root=content_base/ready['formal_snapshot_sha256']/'podcast'
    if not content_root.exists():
        content_root.parent.mkdir(parents=True,exist_ok=True)
        stage=Path(tempfile.mkdtemp(prefix='.content-',dir=content_root.parent))
        materialize_snapshot(snapshot_file,stage/'podcast',episode)
        (stage/'podcast').rename(content_root);stage.rmdir()
    verify_snapshot_root(content_root,episode)
    return {'content_root':content_root,'episode':episode,'ready':str(ready_file),
            'snapshot_sha256':ready['formal_snapshot_sha256'],'packet_sha256':row['sha256'],
            'captured_at':captured_at.isoformat(),'ignored_candidates':ignored,
            'feed_freshness':'FIRST_FEED_RETAINED' if retained_first and captured<slot else 'LATEST_FEED'}


def supersede_failure(root, failed_relative, event, original_relative, raw):
    """Append a resolution for this exact failure; preserve every historical byte."""
    failed=root/'data-cache'/(failed_relative+'.meta.json')
    previous=load_state(failed)
    if previous.get('status')!='final_failure':return None
    original=root/'data-cache'/original_relative
    if original.read_bytes()!=raw:
        original=original.with_name(original.stem+'-sha256-'+digest(raw)+original.suffix)
    marker=failed.with_name(failed.name+'.superseded.json')
    value={'status':'superseded',
           'supersedes':{'relative_path':str(failed.relative_to(root/'data-cache')),'sha256':digest(failed.read_bytes())},
           'resolved_by':{'relative_path':str(original.relative_to(root/'data-cache')),'sha256':digest(raw),'bytes':len(raw)}}
    marker=immutable(marker,(json.dumps(value,ensure_ascii=False,sort_keys=True,indent=2)+'\n').encode())
    return str(marker.relative_to(root/'data-cache'))


def company_ids(topic_stocks, tracking, content_root, gaps=None, expect_episode=None):
    # Never use a partial or mismatched episode as a complete topic universe.
    ids = {row['stock_id'] for row in helper('tracking',tracking,'')}
    sources=[str(tracking)]
    inputs,episode_sources,missing=episode_inputs(content_root,expect_episode)
    sources.extend(episode_sources)
    if gaps is not None:gaps.extend(missing)
    if not any(gap['blocking'] for gap in missing):
        def visit(value):
            if isinstance(value,dict):
                for key,item in value.items():
                    if key in ('stock_id','code') and re.fullmatch(r'\d{4}',str(item)): ids.add(str(item))
                    else:visit(item)
            elif isinstance(value,list):
                for item in value:visit(item)
        for value in inputs:visit(value)
    ids.update(topic_stocks)
    if not ids:raise ValueError('EMPTY_CANONICAL_COMPANY_UNIVERSE')
    return ids,sources


MARGIN_ENDPOINTS = {
    'twse': ('https://www.twse.com.tw/rwd/zh/marginTrading/MI_MARGN', 'twse/MI_MARGN-'),
    'tpex': ('https://www.tpex.org.tw/openapi/v1/tpex_mainboard_margin_balance', 'tpex/tpex_mainboard_margin_balance-'),
}


def margin_date(value):
    compact = str(value).replace('/', '').replace('-', '')
    if re.fullmatch(r'\d{7}', compact):
        return dt.date(int(compact[:3])+1911, int(compact[3:5]), int(compact[5:])).isoformat()
    if re.fullmatch(r'\d{8}', compact):
        return dt.date(int(compact[:4]), int(compact[4:6]), int(compact[6:])).isoformat()
    raise ValueError('MARGIN_DATE_INVALID')


def validate_margin(kind, raw, day):
    """Validate the whole response date and usable balances before adopting any raw."""
    value = json.loads(raw)
    if kind == 'twse':
        value = market.twse_json(raw, day)
        tables = value.get('tables') or [value]
        # The stock-detail table deliberately repeats financing/short-sale columns.
        # Validate the official credit summary only; never collapse duplicate fields.
        summaries = [t for t in tables if '信用交易統計' in t.get('title','')]
        if len(summaries) != 1: raise ValueError('MARGIN_SUMMARY_MISSING_OR_AMBIGUOUS')
        rows = market.table_rows(summaries[0])
        balance = [row.get('今日餘額') for row in rows]
        # MI_MARGN also publishes a summary with category and today's balance.
        if not rows or not balance: raise ValueError('MARGIN_BALANCE_EMPTY')
        numbers = [market.number(v) for v in balance]
    else:
        if not isinstance(value,list) or not value or any(not isinstance(row,dict) for row in value):
            raise ValueError('MARGIN_ROWS_EMPTY')
        if any(margin_date(row.get('Date')) != day for row in value):
            raise ValueError('MARGIN_DATE_MISMATCH: '+market.label(day))
        numbers = [market.number(row.get('MarginPurchaseBalance')) for row in value]
    if not numbers or any(v is None or not math.isfinite(v) or v < 0 for v in numbers):
        raise ValueError('MARGIN_BALANCE_INVALID')
    return value


def margin_path(relative):
    return relative.startswith(('twse/MI_MARGN-', 'tpex/tpex_mainboard_margin_balance-'))


def collect_margin(root, now, transport, day, trading):
    """Bounded same-day collection; validated bytes join the existing mirror upload."""
    cache = root/'data-cache'; gaps=[]; records=[]
    if not trading: return {'records':records,'gaps':gaps}
    cutoff=dt.datetime.fromisoformat(day+'T23:40:00').replace(tzinfo=TAIPEI)
    if now < dt.datetime.fromisoformat(day+'T18:10:00').replace(tzinfo=TAIPEI):
        return {'records':records,'gaps':gaps}
    # Close missed deadlines from earlier trading days without fetching a different date.
    for path in (root/'state').glob('margin-*-pending.json'):
        prior=load_state(path)
        if prior.get('status')=='pending' and prior.get('data_date','') < day:
            save(path,{**prior,'status':'final_failure','error':'MARGIN_DEADLINE_MISSED','finalized_at':now.isoformat()})
            meta={**prior,'status':'final_failure','error':'MARGIN_DEADLINE_MISSED','finalized_at':now.isoformat()}
            immutable(cache/(prior['relative_path']+'.deadline.meta.json'),(json.dumps(meta,ensure_ascii=False,indent=2)+'\n').encode())
            gaps.append({'source':prior.get('relative_path') or path.name,'error':'MARGIN_DEADLINE_MISSED','data_date':prior.get('data_date'),'status':'final_failure'})
    for kind,(endpoint,prefix) in MARGIN_ENDPOINTS.items():
        path=root/'state'/('margin-'+kind+'-'+day+'-pending.json')
        state=load_state(path)
        if not due(state,now): continue
        relative=prefix+day.replace('-','')+'.json'
        url=endpoint+('?'+market.urllib.parse.urlencode({'date':day.replace('-',''),'selectType':'ALL','response':'json'}) if kind=='twse' else '')
        raw=None
        meta={'source_endpoint':url,'fetched_at':now.isoformat(),'http_status':None,
              'data_date':day,'date_label':market.label(day)}
        error='MARGIN_DEADLINE_MISSED' if now>=cutoff+dt.timedelta(minutes=1) else None
        if error and state.get('error'):meta['last_fetch_error']=state['error']
        if not error:
            raw,receipt=transport.fetch(url);meta.update(receipt);error=receipt.get('error')
            try:
                if error:raise ValueError(error)
                validate_margin(kind,raw,day)
            except (ValueError,TypeError,KeyError) as problem:error=str(problem)
        meta.update(bytes=len(raw) if raw is not None else None,sha256=digest(raw) if raw is not None else None)
        if error:
            final=now>=cutoff
            updated=failure_state(path,now,state,error,cutoff)
            meta.update(error=error,status='final_failure' if final else 'pending',valid_original=False,attempts=updated['attempts'])
            if final:
                meta['finalized_at']=now.isoformat()
                if state.get('error'):meta['last_fetch_error']=state['error']
            record(root/'state/failures',relative,raw,meta,error)
            # Pending retries stay local; only one terminal sidecar enters the upload queue.
            if final:final_failure(root,relative,meta,error)
            save(path,{**updated,'status':meta['status'],'data_date':day,'relative_path':relative,
                       'source_endpoint':url,'date_label':market.label(day),'finalized_at':now.isoformat() if final else None})
            gaps.append({'source':kind+' margin','error':error,'date_label':market.label(day),'status':meta['status']})
        else:
            records.append(record(cache,relative,raw,{**meta,'error':None,'valid_original':True}))
            save(path,{'status':'success','data_date':day,'relative_path':relative,'sha256':digest(raw),
                       'attempts':state.get('attempts',0)+1,'fetched_at':meta['fetched_at']})
    return {'records':records,'gaps':gaps}


def collect(root, now, transport, manual_date=None, topic_stocks=(), tracking=None, content_root=None, expect_episode=None, episode_gap=None):
    day = manual_date or now.date().isoformat()
    market.label(day)
    pending=[]; gaps=[]; new_files=[]; valid_originals=[]
    cache=root/'data-cache'
    pending_uploads(root)
    def success(relative,raw,meta):
        before=len(new_files)
        result=record(cache,relative,raw,meta,new_files=new_files,valid_originals=None if meta.get('gap_only') else valid_originals)
        pending_uploads(root)
        if len(new_files)>before: pending.append(result)
    def failure(relative,raw,meta,error,status='pending'):
        record(root/'state/failures',relative,raw,without_list_sha({**meta,'status':status}),error)
        if status=='final_failure' and not final_failure(root,relative,meta,error):
            gaps.append({'source':'FINAL_FAILURE','file':relative,'error':'FINAL_FAILURE_COLLISION','status':'pending'})
            return False
        return True
    content_root=content_root or REPO/'podcast'
    tracking=resolve_tracking_file(tracking, content_root)
    if episode_gap:
        ids={row['stock_id'] for row in helper('tracking',tracking,'')};sources=[str(tracking)];gaps.append(episode_gap)
    else:
        ids,sources=company_ids(topic_stocks,tracking,content_root,gaps,expect_episode)
        if expect_episode and not any(gap.get('blocking',True) for gap in gaps):
            try:verify_snapshot_root(content_root,expect_episode)
            except (OSError,ValueError,KeyError) as error:
                gaps.append({'source':'P3 active episode input','error':'EPISODE_INPUT_STALE','path':'snapshot-source.json',
                             'reason':('OS_ERROR_'+str(error.errno)) if isinstance(error,OSError) else str(error),'blocking':True})
        if any(gap.get('blocking',True) for gap in gaps):
            ids={row['stock_id'] for row in helper('tracking',tracking,'')};sources=[str(tracking)]
    # A missed final slot is closed on the next weekday run, including Monday.
    for prior_retry in (root/'state').glob('T86-????-??-??-pending.json'):
        prior=load_state(prior_retry);prior_day=prior_retry.name[4:14]
        cutoff=collection_cutoff('T86', prior_day)
        if prior.get('status')=='pending' and now>cutoff and not manual_date:
            relative='twse/T86-'+prior_day.replace('-','')+'.json'
            meta=load_state(root/'state/failures'/(relative+'.meta.json'))
            if not failure(relative,None,meta,prior['error'],'final_failure'):continue
            save(prior_retry,{**prior,'status':'final_failure','finalized_at':now.isoformat()})
            gaps.append({'source':'T86','data_date':prior_day,'error':prior.get('error') or 'T86_DEADLINE_MISSED','status':'final_failure'})
    calendar_raw,calendar_meta=transport.fetch(CALENDAR)
    calendar_file=root/'inputs'/('holidaySchedule-'+now.date().isoformat()+'.json')
    if calendar_raw is None or calendar_meta.get('error'):
        raise ValueError('CALENDAR_UNAVAILABLE: '+str(calendar_meta.get('error')))
    calendar_file=immutable(calendar_file,calendar_raw)
    calendar=trading_calendar(root,transport,now,day,calendar_file)
    margin=collect_margin(root,now,transport,day,calendar['is_trading_day'])
    gaps.extend(margin['gaps']);pending.extend(margin['records']);pending_uploads(root)
    mark=root/'state'/('T86-'+day+'.json')
    retry=root/'state'/('T86-'+day+'-pending.json')
    state=load_state(retry)
    # Only successful validated T86 gets a completion mark. Retry every slot to 20:40.
    if calendar['is_trading_day'] and (manual_date or in_collection_window('T86', now)) and not mark.exists() and state.get('status')!='final_failure':
        compact=day.replace('-','')
        url=market.BASE+'fund/T86?'+market.urllib.parse.urlencode({'date':compact,'selectType':'ALLBUT0999','response':'json'})
        raw,meta=transport.fetch(url); error=meta.get('error')
        try:
            if error: raise ValueError(error)
            market.table_rows(market.twse_json(raw,day))
        except (ValueError,TypeError) as problem: error=str(problem)
        meta.update(data_date=day,date_label=market.label(day),calendar=calendar)
        relative='twse/T86-'+compact+'.json'
        if error:
            updated=failure_state(retry,now,state,error)
            final=not manual_date and now>=collection_cutoff('T86', day)
            recorded=failure(relative,raw,meta,error,'final_failure' if final else 'pending')
            if final and recorded:save(retry,{**updated,'status':'final_failure','finalized_at':now.isoformat()})
            gaps.append({'source':'T86','error':error,'status':'final_failure' if (final and recorded) else 'pending'})
        else:
            success(relative,raw,meta)
            save(mark,{'status':'success','fetched_at':meta.get('fetched_at'),'sha256':digest(raw)})
            save(retry,{'status':'success','attempts':state.get('attempts',0)+1})
    anchor=dt.date.fromisoformat(day)
    monday=anchor-dt.timedelta(days=anchor.weekday());sunday=monday+dt.timedelta(days=6)
    # Include the previous 48h across week/month boundaries; future current-week events are discovered too.
    earliest=min(anchor,now.date())-dt.timedelta(days=2)
    months={(d.year,d.month) for d in (earliest,monday,sunday)}
    events_by_id=load_state(root/'state/events.json')
    for year,month in sorted(months):
        for listed in ('sii','otc'):
            form={'encodeURIComponent':'1','step':'1','firstin':'ture','off':'1','TYPEK':listed,
                  'year':str(year-1911),'month':f'{month:02d}','co_id':''}
            raw,receipt=transport.fetch(MOPS_LIST,form)
            if receipt.get('error') or not raw:
                error=receipt.get('error') or 'NO_LIST'
                gaps.append({'source':'MOPS_LIST','market':listed,'error':error})
                failure(f'mops/{day}/{listed}-{year}{month:02d}-conference-list.json',raw,receipt,error)
                continue
            file=immutable(root/'inputs'/f'mops-{listed}-{year}{month:02d}-{digest(raw)}.html',raw)
            try: events=helper('conferences',file,listed)
            except (subprocess.CalledProcessError,ValueError) as problem:
                message=problem.stderr if isinstance(problem,subprocess.CalledProcessError) else str(problem)
                gaps.append({'source':'MOPS_LIST','market':listed,'error':message})
                failure(f'mops/{day}/{listed}-{year}{month:02d}-conference-list.json',raw,receipt,message)
                continue
            for event in events:
                event_day=dt.date.fromisoformat(event['end_date'])
                if event['stock_id'] not in ids or not earliest<=event_day<=sunday: continue
                key=event.get('event_id') or '|'.join([listed,event['stock_id'],event['end_date'],event.get('time') or ''])
                events_by_id[key]={'event':event,'list_sha256':receipt.get('sha256'),'list_source':MOPS_LIST}
    save(root/'state/events.json',events_by_id)
    # Public weekly universe is stable data, without host paths or a per-run timestamp.
    universe_paths={}
    weeks={monday}
    for item in events_by_id.values():
        event_day=dt.date.fromisoformat(item['event']['end_date'])
        if event_day<=sunday:weeks.add(event_day-dt.timedelta(days=event_day.weekday()))
    for week in sorted(weeks):
        relative=f'mops/{week.isoformat()}/universe.json'
        public_sources=[{'source':'P1 canonical tracking universe','path':'docs/podcast/tracking-universe.md'}]
        public_sources += [{'source':'P3 active episode input','path':'podcast/'+Path(name).parent.name+'/'+Path(name).name,
                            **({'intake_phase':intake_phase(name)} if intake_phase(name) else {})} for name in sources[1:]]
        public_sources += [gap for gap in gaps if gap.get('error') in ('EPISODE_INPUT_MISSING','EPISODE_INPUT_STALE')]
        universe={'week_start':week.isoformat(),'date_label':market.label(week.isoformat()),'company_ids':sorted(ids),
                  'sources':public_sources,'explicit_topic_stocks':sorted(topic_stocks),
                  'conferences':[{'event':item['event'],'list_source':MOPS_LIST} for item in events_by_id.values()
                    if week<=dt.date.fromisoformat(item['event']['end_date'])<=week+dt.timedelta(days=6)]}
        if any(gap.get('blocking',True) for gap in gaps if gap.get('error') in ('EPISODE_INPUT_MISSING','EPISODE_INPUT_STALE')):
            universe['status']='EPISODE_INPUT_STALE'
        raw=(json.dumps(universe,ensure_ascii=False,sort_keys=True,indent=2)+'\n').encode()
        success(relative,raw,{'source_endpoint':MOPS_LIST,'data_date':week.isoformat(),'date_label':market.label(week.isoformat()),
                             'fetched_at':market.timestamp(),'universe_sources':[relative],'gap_only':universe.get('status')=='EPISODE_INPUT_STALE'})
        # Versioned universe name when the same week's input changes; meta always points at the real file.
        candidate=cache/relative
        universe_paths[week]=relative if candidate.read_bytes()==raw else str(
            candidate.with_name(candidate.stem+'-sha256-'+digest(raw)+candidate.suffix).relative_to(cache))
    for item in events_by_id.values():
        event=item['event'];event_day=dt.date.fromisoformat(event['end_date'])
        if event_day>sunday or event['stock_id'] not in ids:continue
        week=event_day-dt.timedelta(days=event_day.weekday());universe_source=universe_paths[week]
        try:start=event_start(event)
        except ValueError as problem:
            gaps.append({'source':'MOPS_PDF','event':event,'error':str(problem)});continue
        if now<start:continue
        deadline=start+dt.timedelta(hours=48)
        files=event.get('presentation_files_zh',[])+event.get('presentation_files_en',[])
        # An event without published filenames is itself pending until the same deadline.
        if not files:files=[None]
        for name in files:
            if name is not None and not re.fullmatch(r'\d{12}[ME]\d{3}\.pdf',name):
                gaps.append({'source':'MOPS_PDF','error':'INVALID_OFFICIAL_FILENAME','name':name});continue
            key=name or (event['stock_id']+'-'+event['end_date']+'-missing')
            done=pdf_state_path(root,event,name);state=load_state(done)
            # Keep legacy successful receipts; migrate retries into event-specific identity.
            legacy=load_state(root/'state'/('pdf-'+key+'.json'))
            if not state and legacy:state=legacy
            relative=f'mops/{event["end_date"]}/{event["stock_id"]}-'+(name or 'presentation-unavailable.pdf')
            failed_relative=pdf_failure_relative(event,name)
            provenance={'source_endpoint':MOPS,'event':event,**{k:v for k,v in item.items() if k!='event'},
                        'universe_sources':[universe_source],'data_date':event['end_date'],'date_label':market.label(event['end_date']),
                        'target_at':(start+dt.timedelta(hours=2)).isoformat(),'deadline_at':deadline.isoformat(),
                        'time_basis':'MOPS official start time (end time unavailable)'}
            if state.get('status')=='success' or (not state.get('status') and state.get('sha256') and not state.get('error')):
                # r1 receipts remain intact; publish a new provenance sidecar for an existing raw PDF.
                local=cache/relative
                meta_file=local.with_name(local.name+'.meta.json')
                if local.is_file() and meta_file.is_file():
                    prior=json.loads(meta_file.read_bytes())
                    if not state.get('provenance_upgraded') and any(str(source).startswith('/') for source in prior.get('universe_sources',[])):
                        upgraded={**prior,**provenance}
                        # record() finds the same version on subsequent slots, without uploading twice.
                        rendered=(json.dumps(upgraded,ensure_ascii=False,indent=2)+'\n').encode()
                        version=meta_file.with_name(meta_file.stem+'-sha256-'+digest(rendered)+meta_file.suffix)
                        if not version.exists():success(relative,local.read_bytes(),upgraded)
                        save(done,{**state,'provenance_upgraded':str(version.relative_to(cache))})
                continue
            if state.get('status')=='final_failure':
                if not final_failure(root,failed_relative,provenance,state.get('error') or 'PRESENTATION_NOT_AVAILABLE_WITHIN_48H'):
                    gaps.append({'source':'FINAL_FAILURE','file':failed_relative,'error':'FINAL_FAILURE_COLLISION','status':'pending'})
                    state={**state,'status':'pending','error':'FINAL_FAILURE_COLLISION'}
                    save(done,state)
                else:continue
            # First slot after 48h still attempts the known PDF once (e.g. Monday).
            expired=now>=deadline
            if not expired and not due(state,now):continue
            if name is None:
                error='OFFICIAL_PRESENTATION_FILENAME_PENDING'
                updated=failure_state(done,now,state,error,deadline)
                recorded=failure(failed_relative,None,provenance,error,'final_failure' if expired else 'pending')
                if expired and recorded:save(done,{**updated,'status':'final_failure','finalized_at':now.isoformat()})
                gaps.append({'source':'MOPS_PDF','file':None,'error':error,'status':'final_failure' if (expired and recorded) else 'pending'});continue
            form={'step':'9','filePath':'/home/html/nas/STR/','fileName':name,'functionName':'t100sb02_1'}
            raw,meta=transport.fetch(MOPS,form);error=meta.get('error')
            if not error and (not raw or not raw.startswith(b'%PDF-')):error='NOT_PDF: '+(raw or b'').decode('utf-8',errors='replace')
            meta.update(provenance)
            if error:
                updated=failure_state(done,now,state,error,deadline)
                recorded=failure(failed_relative,raw,meta,error,'final_failure' if expired else 'pending')
                if expired and recorded:save(done,{**updated,'status':'final_failure','finalized_at':now.isoformat()})
                gaps.append({'source':'MOPS_PDF','file':name,'error':error,'status':'final_failure' if (expired and recorded) else 'pending'})
            else:
                success(relative,raw,meta)
                superseded=supersede_failure(root,failed_relative,event,relative,raw)
                if superseded:
                    pending_uploads(root)
                    if superseded not in new_files:new_files.append(superseded)
                save(done,{'status':'success','attempts':state.get('attempts',0)+1,'fetched_at':meta.get('fetched_at'),'sha256':digest(raw)})
    append_unattributed_gaps(gaps, pending_uploads(root))
    return {'data_date':day,'date_label':market.label(day),'calendar':calendar,'records':pending,'gaps':gaps,'margin':margin,
            'new_files':sorted(set(new_files)),'valid_originals':sorted(set(valid_originals)),
            'universe_sources':sorted(universe_paths.values()),'company_ids':sorted(ids)}


def legacy_mime(value, files):
    return value.get('status')=='DONE' and any(not source.get('mime') for source in files)


def validate_upload(value, files, gaps=None):
    if legacy_mime(value,files):
        gap={'source':'UPLOAD_READBACK','error':'LEGACY_MANIFEST_MIME_MISSING'}
        if gaps is not None and gap not in gaps:gaps.append(gap)
        return False
    rows=value.get('files',[])
    expected={r['relative_path']:r for r in files}
    if value.get('status')!='DONE' or len(rows)!=len(files):return False
    if {r.get('relative_path') for r in rows}!=set(expected):return False
    for row in rows:
        source=expected[row['relative_path']]
        if (row.get('readback_sha256')!=source['sha256'] or row.get('sha256')!=source['sha256'] or
            row.get('bytes')!=source['bytes'] or row.get('mime_type')!=source.get('mime') or
            not row.get('file_id') or not row.get('parent_id')):return False
    return True


def require_readback(value, files, batch):
    if any(not row.get('mime_type') for row in value.get('files',[])):
        raise ValueError('READBACK_INCOMPLETE: missing mime_type; preserve intent and file IDs; '
                         'read metadata and raw bytes for the SAME batch, then --upload-batch '+str(batch))
    if not validate_upload(value,files):raise ValueError('EXISTING_RECEIPT_NOT_EXACT_MANIFEST')


USAGE_LIMIT_RECEIPT = 'usage-limit-reclassified.json'


def counted_attempts(value):
    # Zero-write usage-limit attempts are not counted; older intents counted every attempt.
    counted = value.get('counted_attempts', value.get('attempt_count'))
    return counted if type(counted) is int else None


def retryable_intent(intent):
    if intent.is_symlink() or not intent.is_file():
        return False
    value = load_state(intent)
    manifest = intent.with_name('manifest.json')
    total, counted = value.get('attempt_count'), counted_attempts(value)
    return (value.get('status') == 'RETRYABLE' and value.get('reason') in RETRYABLE_REASONS
            and type(total) is int and total >= 1 and counted is not None
            and 0 <= counted <= total and counted < MAX_BATCH_UPLOAD_ATTEMPTS
            and not manifest.is_symlink() and manifest.is_file()
            and value.get('manifest_sha256') == digest(manifest.read_bytes()))


def zero_write_usage_limit(attempt):
    """Evidence (types and counts only) that one attempt hit the usage limit before any item or tool; else None."""
    log, last = attempt/'launcher.jsonl', attempt/'last-message.md'
    if attempt.is_symlink() or not attempt.is_dir() or log.is_symlink() or not log.is_file():
        return None
    if last.is_symlink() or (last.exists() and (not last.is_file() or last.stat().st_size)):
        return None
    raw = log.read_bytes()
    # Same strict parser as the live path: any item/tool, unknown or trailing event, or bad JSON is no proof.
    if refusal.pre_execution_refusal(raw) != 'USAGE_LIMIT':
        return None
    types = [json.loads(line)['type'] for line in raw.splitlines() if line.strip()]
    counts = {}
    for name in types:
        counts[name] = counts.get(name, 0) + 1
    return {'attempt': attempt.name, 'launcher_jsonl_sha256': digest(raw), 'launcher_jsonl_bytes': len(raw),
            'event_types': types, 'event_type_counts': counts, 'error_kind': 'USAGE_LIMIT',
            'item_or_tool_events': 0, 'last_message_bytes': last.stat().st_size if last.exists() else None,
            'verdict': 'USAGE_LIMIT_BEFORE_ANY_ITEM_OR_TOOL'}


def reclassify_usage_limit(intent):
    """Unstick a batch escalated only because zero-write usage-limit attempts were counted."""
    batch = intent.parent
    if intent.is_symlink() or not intent.is_file():
        return False
    value = load_state(intent)
    if value.get('status') != 'UNKNOWN_REVIEW_REQUIRED' or value.get('reason') != 'BATCH_UPLOAD_ATTEMPT_LIMIT':
        return False
    receipt, manifest = batch/'upload-receipt.json', batch/'manifest.json'
    if receipt.exists() or receipt.is_symlink() or manifest.is_symlink() or not manifest.is_file():
        return False
    if value.get('manifest_sha256') != digest(manifest.read_bytes()):
        return False
    attempts = sorted(batch.glob('upload-attempt-*'))
    count = value.get('attempt_count')
    # Every recorded attempt must have its own evidence; a missing or extra attempt is not proof.
    if type(count) is not int or count < 1 or len(attempts) != count or value.get('attempt') not in {a.name for a in attempts}:
        return False
    evidence = [zero_write_usage_limit(attempt) for attempt in attempts]
    if not all(evidence):
        return False
    save(batch/USAGE_LIMIT_RECEIPT, {
        'schema': 'blocked-data-mirror/usage-limit-reclassified/v1', 'reclassified_at': market.timestamp(),
        'batch': batch.name, 'manifest_sha256': value['manifest_sha256'],
        'from': {'status': value['status'], 'reason': value['reason'], 'attempt_count': count},
        'to': {'status': 'RETRYABLE', 'reason': 'USAGE_LIMIT_BEFORE_UPLOAD', 'counted_attempts': 0},
        'rule': ('every upload-attempt-*/launcher.jsonl is exactly thread.started, turn.started, usage-limit error '
                 'events, then a usage-limit turn.failed; no item or tool event; last-message.md empty; no receipt'),
        'attempts': evidence})
    save(intent, {**value, 'status': 'RETRYABLE', 'reason': 'USAGE_LIMIT_BEFORE_UPLOAD', 'counted_attempts': 0,
                  'usage_limit_attempts': count, 'reclassified_from': 'BATCH_UPLOAD_ATTEMPT_LIMIT',
                  'reclassification_receipt': USAGE_LIMIT_RECEIPT})
    return True


def check_prior_batches(root):
    retry = []
    for intent in sorted((root/'batches').glob('*/upload-intent.json')):
        receipt=intent.with_name('upload-receipt.json')
        abandon=intent.with_name(ABANDON_RECORD)
        if abandon.exists() or abandon.is_symlink():
            # Raises unless this is the pinned batch's valid record; never a retry or upload.
            abandoned_rows(root)
            continue
        if not receipt.exists() and not receipt.is_symlink() and (
                retryable_intent(intent) or (reclassify_usage_limit(intent) and retryable_intent(intent))):
            retry.append(intent.parent)
            continue
        files=load_state(intent.with_name('manifest.json')).get('files',[])
        value=load_state(receipt)
        if receipt.exists() and legacy_mime(value,files):
            pending_uploads(root)
            continue
        if receipt.exists() and value.get('status')=='DONE':require_readback(value,files,intent.parent)
        else:raise ValueError('UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED: '+str(intent.parent))
    if len(retry) > 1:
        # Old versions may already have forked retries. Don't guess the remaining budget.
        raise ValueError('MULTIPLE_RETRYABLE_BATCHES_REVIEW_REQUIRED')
    return retry[0] if retry else None


ERROR_CODE_RE = re.compile(r'^[A-Z][A-Z0-9_]{0,99}$')


def uploader_error(attempt, stopped):
    """The uploader's error code (never its detail): STOPPED receipt, else stdout summary, else stderr line."""
    candidates = [stopped.get('error')] if isinstance(stopped, dict) else []
    for name, parse in (('uploader.stdout.log', lambda line: json.loads(line).get('error')),
                        ('uploader.stderr.log', lambda line: line.split()[1] if line.startswith('drive-api-uploader: ') else None)):
        try:
            lines = (attempt/name).read_text(errors='replace').splitlines()
        except OSError:
            continue
        for line in reversed(lines):
            try:
                candidates.append(parse(line))
            except (ValueError, AttributeError, IndexError):
                pass
    return next((code for code in candidates if isinstance(code, str) and ERROR_CODE_RE.match(code)), 'UNKNOWN_ERROR_CODE')


def not_written_receipt(receipt):
    """A STOPPED receipt that proves nothing was created; None when absent; False when it proves anything else."""
    if receipt.is_symlink():
        return False
    if not receipt.exists():
        return None
    if not receipt.is_file():
        return False
    try:
        value = json.loads(receipt.read_bytes())
    except ValueError:
        return False
    files = value.get('files') if isinstance(value, dict) else None
    # Rows already verified before the stop can only be REUSED ones (no write); anything created means not NOT_WRITTEN.
    if (isinstance(value, dict) and value.get('status') == 'STOPPED' and value.get('write_state') == 'NOT_WRITTEN'
            and isinstance(files, list) and all(isinstance(row, dict) and row.get('operation') == 'REUSED' for row in files)
            and value.get('created') == [] and value.get('unknown_write') is None):
        return value
    return False


def upload(root, batch, paths=None):
    """Upload one manifest with the JP-21 Drive API uploader; the same receipt contract, no model."""
    receipt=batch/'upload-receipt.json'
    if receipt.exists():
        value=json.loads(receipt.read_bytes())
        if value.get('status')!='DONE':raise ValueError('PREVIOUS_UPLOAD_NOT_DONE_READBACK_REQUIRED')
    intent=batch/'upload-intent.json'
    retry = False
    if (intent.exists() or intent.is_symlink()) and not receipt.exists():
        retry = not receipt.is_symlink() and retryable_intent(intent)
        if not retry:raise ValueError('UNKNOWN_PRIOR_UPLOAD_READBACK_REQUIRED')
    if receipt.exists():
        files=load_state(batch/'manifest.json').get('files',[])
        if not validate_upload(value,files):
            if legacy_mime(value,files):
                pending_uploads(root)
                return {'status':'GAP_READBACK_NOT_ADOPTED','error':'LEGACY_MANIFEST_MIME_MISSING'}
            require_readback(value,files,batch)
        acknowledge_upload(root,files,value)
        return value
    prior = check_prior_batches(root)
    if prior is not None and prior.resolve() != batch.resolve():
        raise ValueError('RETRY_EXISTING_BATCH_REQUIRED: '+str(prior))
    pending = pending_uploads(root)['pending']
    files = load_state(batch/'manifest.json')['files'] if retry else list(pending.values())
    if retry and any(pending.get(row['relative_path']) != row for row in files):
        raise ValueError('RETRY_BATCH_NO_LONGER_EXACTLY_PENDING')
    for row in files:
        p=Path(row['local_path']).resolve()
        if not p.is_relative_to((root/'data-cache').resolve()):raise ValueError('MANIFEST_PATH_ESCAPE')
        if digest(p.read_bytes())!=row['sha256']:raise ValueError('PENDING_BYTES_CHANGED')
    if not files:return {'status':'NO_NEW_FILES'}
    if not UPLOADER.is_file():raise ValueError('DRIVE_API_UPLOADER_MISSING')
    if retry:
        # Resume the SAME manifest bytes (its SHA is pinned in the intent); never re-collect or rewrite it.
        manifest=load_state(batch/'manifest.json')
        if (manifest.get('allowed_root')!=CACHE_ID or not isinstance(manifest.get('receipt'),str)
                or Path(manifest['receipt']).resolve()!=receipt.resolve()):
            raise ValueError('RETRY_MANIFEST_NOT_THIS_BATCH')
    else:
        save(batch/'manifest.json',{'allowed_root':CACHE_ID,'files':files,'receipt':str(receipt)})
    attempt = Path(tempfile.mkdtemp(prefix='upload-attempt-', dir=batch))
    prior = load_state(intent) if retry else {}
    count = prior['attempt_count'] + 1 if retry else 1
    counted = counted_attempts(prior) if retry else 0
    # Counted until proven zero-write: a crash or unknown outcome keeps this attempt on the books.
    record = {'started_at':market.timestamp(),'manifest_sha256':digest((batch/'manifest.json').read_bytes()),
              'attempt': attempt.name, 'attempt_count': count, 'counted_attempts': counted + 1,
              'uploader': 'drive-api',
              **{k: prior[k] for k in ('usage_limit_attempts', 'reclassification_receipt', 'api_not_written_attempts')
                 if k in prior}}
    save(intent,record)
    command=[sys.executable,'-I',str(UPLOADER),'upload','--manifest',str(batch/'manifest.json'),
             '--receipt',str(receipt),*UPLOADER_EXTRA_ARGS]
    with (attempt/'uploader.stdout.log').open('w') as output, (attempt/'uploader.stderr.log').open('w') as errors:
        result=subprocess.run(command,stdin=subprocess.DEVNULL,stdout=output,stderr=errors,timeout=UPLOAD_TIMEOUT_SECONDS)
    stopped = not_written_receipt(receipt) if result.returncode == UPLOADER_EXIT_NOT_WRITTEN else False
    if stopped is not False:
        # Proven zero-write (exit 2, receipt says NOT_WRITTEN or none written): not counted toward
        # MAX_BATCH_UPLOAD_ATTEMPTS. Keep the STOPPED receipt as evidence in the attempt and free the receipt
        # path; the next scheduled slot resumes this batch once; there is no retry loop inside a slot.
        code = uploader_error(attempt, stopped)
        if stopped is not None:
            os.replace(receipt, attempt/'upload-receipt.not-written.json')
        value = {'status': 'RETRYABLE', 'reason': 'API_NOT_WRITTEN', 'error': code}
        save(intent, {**record, **value, 'counted_attempts': counted,
                      'api_not_written_attempts': prior.get('api_not_written_attempts', 0) + 1})
        kind = 'DRIVE_API_CREDENTIALS_ERROR' if code.startswith('CREDENTIALS_') else 'DRIVE_API_NOT_WRITTEN'
        print(f'blocked-data-mirror: {kind} {code} batch={batch.name} (nothing written; next slot retries)',
              file=sys.stderr, flush=True)
        return value
    if result.returncode or not receipt.exists():
        # Exit 3 (partial/unknown write) or anything unexpected: review and read back, never resend blindly.
        try:
            left = json.loads(receipt.read_bytes()) if receipt.is_file() and not receipt.is_symlink() else None
        except (OSError, ValueError):
            left = None
        code = uploader_error(attempt, left)
        save(intent, {**record, 'status': 'UNKNOWN_REVIEW_REQUIRED', 'reason': 'API_UPLOAD_READBACK_REQUIRED',
                      'uploader_exit': result.returncode, 'error': code})
        print(f'blocked-data-mirror: DRIVE_API_UPLOAD_UNKNOWN {code} batch={batch.name} exit={result.returncode} '
              '(read back before any retry)', file=sys.stderr, flush=True)
        raise ValueError('UPLOAD_UNKNOWN_PRESERVE_INTENT_NO_RETRY: '+code)
    value=json.loads(receipt.read_bytes())
    require_readback(value,files,batch)
    acknowledge_upload(root,files,value)
    return value


def upload_with_report(root, batch, report, paths=None):
    """Persist named margin delivery failures even when upload raises or is partial."""
    upload_state=pending_uploads(root)
    files=(load_state(batch/'manifest.json').get('files',[])
           if (batch/'upload-intent.json').exists() or (batch/'upload-receipt.json').exists()
           else list(upload_state['pending'].values()))
    if any(g.get('error')=='UNATTRIBUTED_ORIGINAL' for g in upload_state.get('gaps',[])):
        append_unattributed_gaps(report.setdefault('gaps',[]),upload_state)
    margin_files=[row for row in files if margin_path(row['relative_path'])]
    report['margin_upload']={'status':'NO_NEW_FILES','files':[row['relative_path'] for row in margin_files]}
    try:
        value=upload(root,batch,paths)
        report['upload']=value
        if value.get('status') == 'RETRYABLE':
            if margin_files:report['margin_upload'].update(value)
            return value
        if margin_files:
            margin_receipt={**value,'files':[row for row in value.get('files',[]) if margin_path(row.get('relative_path',''))]}
            if not validate_upload(margin_receipt,margin_files):
                raise ValueError('MARGIN_UPLOAD_READBACK_INCOMPLETE')
            report['margin_upload']['status']='DONE'
        return value
    except (OSError,ValueError,subprocess.SubprocessError) as error:
        report['upload']={'status':'FAILED','reason':str(error)}
        if margin_files:report['margin_upload'].update(status='FAILED',reason=str(error))
        raise
    finally:
        save(batch/'report.json',report)


def resume_scheduled_upload(root, paths=None):
    """Check every prior intent before collection. Resume only the pinned batch."""
    batch = check_prior_batches(root)
    if batch is None:
        return None
    report = load_state(batch/'report.json') or load_state(batch/'collection.json')
    return {'batch': str(batch), 'upload': upload_with_report(root, batch, report, paths)}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,required=True)
    parser.add_argument('--date',help='Manual first batch date YYYY-MM-DD; scheduled execution uses Taipei today')
    parser.add_argument('--topic-stocks',default='')
    parser.add_argument('--tracking-file',type=Path)
    parser.add_argument('--expect-episode',help='Required expected active episode, e.g. ep68')
    parser.add_argument('--feed-runs-root',type=Path,help='Natural feed run root; scheduled execution resolves episode per run')
    parser.add_argument('--snapshot',type=Path,help='Materialize only byte-bound formal-reader episode inputs, no network/upload')
    parser.add_argument('--content-root',type=Path,help='Read-only current episode inputs and host-local workspace config; required for collection/upload')
    parser.add_argument('--seed-readback',type=Path,nargs='+',help='Adopt verified r1/r2 raw readbacks before first installation; no network')
    parser.add_argument('--upload',action='store_true')
    parser.add_argument('--supervised-lock-fd',type=int,help=argparse.SUPPRESS)
    parser.add_argument('--upload-batch',type=Path,help='Readback/reuse an existing prepared batch; never refetch')
    args=parser.parse_args()
    try:require_development_host()
    except ValueError as error:parser.error(str(error))
    now=dt.datetime.now(TAIPEI)
    if args.upload or args.upload_batch:
        try:
            require_upload_cutover(args.root.absolute())
        except Exception as error:
            alert_cutover_failure(args.root.absolute(), error, job='blocked-data-mirror', now=now)
            raise
    root=args.root.resolve();root.mkdir(parents=True,exist_ok=True)
    with shared_lock(root,args.supervised_lock_fd) as acquired:
        if not acquired:
            print('BUSY_SHARED_MIRROR_LOCK');return 1
        stage = 'init'
        try:
            if args.seed_readback:
                stage = 'seed_readback'
                print(json.dumps(seed_upload_state(root,args.seed_readback),ensure_ascii=False));return
            if args.content_root is None:parser.error('--content-root is required for collection/upload')
            if args.snapshot:
                stage = 'snapshot'
                if not args.expect_episode:parser.error('--snapshot requires --expect-episode')
                print(json.dumps(materialize_snapshot(args.snapshot,args.content_root,args.expect_episode),ensure_ascii=False));return
            if args.upload_batch:
                stage = 'upload_batch'
                batch=args.upload_batch.resolve()
                if batch.parent != root/'batches' or not batch.is_dir():
                    parser.error('--upload-batch must name an existing batch under --root')
                report=load_state(batch/'report.json') or load_state(batch/'collection.json')
                uploaded = upload_with_report(root,batch,report)
                if isinstance(uploaded, dict) and uploaded.get('status') == 'RETRYABLE':
                    alert_failure(root, 'upload_retryable', uploaded.get('error') or 'API_NOT_WRITTEN',
                                  f"batch={batch.name} reason={uploaded.get('reason')}", now=now)
                print(json.dumps(uploaded,ensure_ascii=False));return
            if args.upload:
                stage = 'resume_upload'
                resumed = resume_scheduled_upload(root)
                if resumed is not None:
                    up = resumed.get('upload') or {}
                    if isinstance(up, dict) and up.get('status') == 'RETRYABLE':
                        alert_failure(root, 'upload_retryable', up.get('error') or 'API_NOT_WRITTEN',
                                      f"batch={Path(resumed['batch']).name} reason={up.get('reason')}", now=now)
                    print(json.dumps(resumed, ensure_ascii=False));return
            if not args.feed_runs_root:parser.error('--feed-runs-root is required for collection')
            stage = 'collect'
            episode_gap=None;episode_source=None;episode_audit={}
            try:
                episode_source=refresh_feed_content(args.feed_runs_root,args.content_root,now,episode_audit)
                args.content_root=episode_source['content_root'];args.expect_episode=episode_source['episode']
            except (OSError,ValueError,KeyError,TypeError) as error:
                episode_gap={'source':'P3 active episode input','error':'EPISODE_INPUT_STALE','blocking':True,
                             'reason':('OS_ERROR_'+str(error.errno)) if isinstance(error,OSError) else str(error)}
            batch=root/'batches'/now.strftime('%Y%m%dT%H%M%S%f%z');batch.mkdir(parents=True)
            transport=market.Transport();transport_ua=market.UA
            # Explicit tool identity; transport uses no browser headers or alternate domain.
            market.UA='jcv-podcast-mirror/1.0'
            try: report=collect(root,now,transport,args.date,args.topic_stocks.split(',') if args.topic_stocks else (),resolve_tracking_file(args.tracking_file,args.content_root),args.content_root,args.expect_episode,episode_gap)
            finally: market.UA=transport_ua
            report['episode_feed_source']={k:(str(v) if isinstance(v,Path) else v) for k,v in (episode_source or episode_audit).items()}
            save(batch/'collection.json',report)
            final_gaps = [g for g in report.get('gaps', []) if g.get('status') == 'final_failure']
            if final_gaps:
                summary = ', '.join(sorted({f"{g.get('source', 'unknown')}:{g.get('error', 'unknown')}" for g in final_gaps}))
                alert_failure(root, 'collect_final_failure', 'FINAL_FAILURE',
                              f"date={report.get('data_date')} gaps={summary}",
                              dedup_key=f"blocked-data-mirror:collect_final_failure:{report.get('data_date')}:{summary}",
                              now=now)
            if args.upload:
                stage = 'upload'
                uploaded = upload_with_report(root,batch,report)
                if isinstance(uploaded, dict) and uploaded.get('status') == 'RETRYABLE':
                    alert_failure(root, 'upload_retryable', uploaded.get('error') or 'API_NOT_WRITTEN',
                                  f"batch={batch.name} reason={uploaded.get('reason')}", now=now)
            save(batch/'report.json',report)
            print(json.dumps({'batch':str(batch),'records':len(report['records']),'gaps':len(report['gaps']), 'margin_upload_status':report.get('margin_upload',{}).get('status'), 'margin_upload_reason':report.get('margin_upload',{}).get('reason')},ensure_ascii=False))
        except SystemExit:
            raise
        except Exception as error:
            alert_failure(root, stage, extract_error_code(error), str(error), now=now)
            raise


if __name__=='__main__':raise SystemExit(main())
