#!/usr/bin/env python3
"""Development-only raw mirror and manifest producer; existing feed launcher uploads."""
import sys
sys.dont_write_bytecode = True
import argparse
import datetime as dt
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import socket
import subprocess

REPO = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('twse_fetch', REPO/'podcast/app-tools/twse-fetch/twse-fetch-v1.0.0.py')
market = importlib.util.module_from_spec(spec); spec.loader.exec_module(market)
TAIPEI = market.TAIPEI
CACHE_ID = '1VyvBe_EbxINykSCosZ7PgX8FB5_FJgyE'
CALENDAR = 'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule'
MOPS = 'https://mopsov.twse.com.tw/server-java/FileDownLoad'
MOPS_LIST = 'https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1'
LAUNCHER = Path('/home/chenkuichen/app/test/scripts/launch-codex.sh')
COORDINATION = Path('/home/chenkuichen/app/test/.tmp/session-coordination.md')


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+'\n')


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


def record(root, relative, raw, receipt, error=None):
    """Valid payload is byte-exact; errors retain body separately and always metadata."""
    receipt = {**receipt, 'error': error or receipt.get('error'), 'fetched_at': market.timestamp()}
    path = root / relative
    if raw is not None:
        receipt.update(bytes=len(raw), sha256=digest(raw))
        if receipt['error']:
            failed = immutable(path.with_name(path.name+'.error-body.txt'), raw)
            receipt['error_body_file'] = str(failed.relative_to(root))
        else:
            path = immutable(path, raw)
    meta = immutable(path.with_name(path.name+'.meta.json'),
                     (json.dumps(receipt,ensure_ascii=False,indent=2)+'\n').encode())
    return str(meta.relative_to(root))


def helper(mode, file, arg):
    result = subprocess.run(['node',str(REPO/'podcast/tools/blocked-data-calendar.mjs'),mode,str(file),arg],
                            capture_output=True,text=True,timeout=30,check=True)
    return json.loads(result.stdout)


def company_ids(topic_stocks, tracking, content_root):
    # The tracking list remains canonical. Current topic IDs are read, never written.
    ids = {row['stock_id'] for row in helper('tracking',tracking,'')}
    sources=[str(tracking)]
    registry=content_root/'episode-registry.json'
    if registry.is_file():
        episode=json.loads(registry.read_bytes()).get('active_episode')
        if isinstance(episode,str) and re.fullmatch(r'ep\d+',episode):
            for name in ('audience-brief.json','editorial-intake.json','editorial-intake.late-start.json'):
                file=content_root/episode/name
                if not file.is_file(): continue
                sources.append(str(file))
                def visit(value):
                    if isinstance(value,dict):
                        for key,item in value.items():
                            if key in ('stock_id','code') and re.fullmatch(r'\d{4}',str(item)): ids.add(str(item))
                            else: visit(item)
                    elif isinstance(value,list):
                        for item in value:visit(item)
                visit(json.loads(file.read_bytes()))
    ids.update(topic_stocks)
    if not ids: raise ValueError('EMPTY_CANONICAL_COMPANY_UNIVERSE')
    return ids,sources


def collect(root, now, transport, manual_date=None, topic_stocks=(), tracking=None, content_root=None):
    day = manual_date or now.date().isoformat()
    market.label(day)
    pending=[]; gaps=[]
    # Refresh calendar each scheduled day; do not infer a holiday from an empty T86.
    calendar_raw,calendar_meta=transport.fetch(CALENDAR)
    calendar_file=root/'inputs'/('holidaySchedule-'+now.date().isoformat()+'.json')
    if calendar_raw is None or calendar_meta.get('error'):
        raise ValueError('CALENDAR_UNAVAILABLE: '+str(calendar_meta.get('error')))
    calendar_file=immutable(calendar_file,calendar_raw)
    calendar=helper('calendar',calendar_file,day)
    mark=root/'state'/('T86-'+day+'.json')
    if calendar['is_trading_day'] and (manual_date or (now.hour,now.minute)>=(18,10)) and not mark.exists():
        compact=day.replace('-','')
        url=market.BASE+'fund/T86?'+market.urllib.parse.urlencode({'date':compact,'selectType':'ALLBUT0999','response':'json'})
        raw,meta=transport.fetch(url); error=meta.get('error')
        try:
            if error: raise ValueError(error)
            market.twse_json(raw,day)
        except (ValueError,TypeError) as failure: error=str(failure)
        meta.update(data_date=day,date_label=market.label(day),calendar=calendar)
        pending.append(record(root/'data-cache','twse/T86-'+compact+'.json',raw,meta,error))
        save(mark,{'attempted_at':market.timestamp(),'error':error})
        if error:gaps.append({'source':'T86','error':error})
    ids,universe_sources=company_ids(topic_stocks,tracking or Path('/home/chenkuichen/app/test/docs/podcast/tracking-universe.md'),content_root or REPO/'podcast')
    monday=now.date()-dt.timedelta(days=now.weekday())
    sunday=monday+dt.timedelta(days=6)
    # Manual first batch uses the exact tested week; scheduled runs use current week.
    if manual_date:
        monday=dt.date.fromisoformat(day)-dt.timedelta(days=dt.date.fromisoformat(day).weekday());sunday=monday+dt.timedelta(days=6)
    months={(monday.year,monday.month),(sunday.year,sunday.month)}
    for year,month in sorted(months):
        for listed in ('sii','otc'):
            form={'encodeURIComponent':'1','step':'1','firstin':'ture','off':'1','TYPEK':listed,
                  'year':str(year-1911),'month':f'{month:02d}','co_id':''}
            raw,receipt=transport.fetch(MOPS_LIST,form)
            if receipt.get('error') or not raw:
                gaps.append({'source':'MOPS_LIST','market':listed,'error':receipt.get('error')})
                pending.append(record(root/'data-cache',f'mops/{day}/{listed}-conference-list.json',raw,receipt,receipt.get('error') or 'NO_LIST'))
                continue
            file=immutable(root/'inputs'/f'mops-{listed}-{year}{month:02d}-{digest(raw)}.html',raw)
            try: events=helper('conferences',file,listed)
            except (subprocess.CalledProcessError,ValueError) as failure:
                message=failure.stderr if isinstance(failure,subprocess.CalledProcessError) else str(failure)
                gaps.append({'source':'MOPS_LIST','market':listed,'error':message})
                pending.append(record(root/'data-cache',f'mops/{day}/{listed}-conference-list.json',raw,receipt,message))
                continue
            if not events:
                # Empty valid list is possible; never call it a successful PDF fetch.
                gaps.append({'source':'MOPS_LIST','market':listed,'error':'NO_CONFERENCES_PARSED'})
                pending.append(record(root/'data-cache',f'mops/{day}/{listed}-conference-list.json',raw,receipt,'NO_CONFERENCES_PARSED'))
            for event in events:
                event_day=dt.date.fromisoformat(event['end_date'])
                if event['stock_id'] not in ids or not monday<=event_day<=sunday: continue
                if event_day>now.date():continue
                # MOPS gives start time only; poll every 30min after start until files appear.
                if event_day==now.date() and event.get('time') and re.fullmatch(r'\d{2}:\d{2}',event['time']):
                    if now.strftime('%H:%M')<event['time']:continue
                files=event.get('presentation_files_zh',[])+event.get('presentation_files_en',[])
                for name in files:
                    if not re.fullmatch(r'\d{12}[ME]\d{3}\.pdf',name):
                        gaps.append({'source':'MOPS_PDF','error':'INVALID_OFFICIAL_FILENAME','name':name});continue
                    done=root/'state'/('pdf-'+name+'.json')
                    if done.exists():continue
                    form={'step':'9','filePath':'/home/html/nas/STR/','fileName':name,'functionName':'t100sb02_1'}
                    raw,meta=transport.fetch(MOPS,form)
                    error=meta.get('error')
                    if not error and (not raw or not raw.startswith(b'%PDF-')):error='NOT_PDF: '+(raw or b'').decode('utf-8',errors='replace')
                    meta.update(event=event,list_source=MOPS_LIST,list_sha256=receipt['sha256'],
                                universe_sources=universe_sources,data_date=event['end_date'],date_label=market.label(event['end_date']))
                    pending.append(record(root/'data-cache',f'mops/{event["end_date"]}/{event["stock_id"]}-{name}',raw,meta,error))
                    if not error:save(done,{'fetched_at':market.timestamp(),'sha256':meta['sha256']})
                    else:gaps.append({'source':'MOPS_PDF','file':name,'error':error})
    return {'data_date':day,'date_label':market.label(day),'calendar':calendar,'records':pending,'gaps':gaps,
            'universe_sources':universe_sources,'company_ids':sorted(ids)}


def upload(root, batch):
    """Use the same launcher + Drive Apps raw tool as feed/EP68; no Drive API client."""
    receipt=batch/'upload-receipt.json'
    if receipt.exists():
        value=json.loads(receipt.read_bytes())
        if value.get('status')!='DONE':raise ValueError('PREVIOUS_UPLOAD_NOT_DONE_READBACK_REQUIRED')
    intent=batch/'upload-intent.json'
    if intent.exists() and not receipt.exists():raise ValueError('UNKNOWN_PRIOR_UPLOAD_READBACK_REQUIRED')
    files=[]
    for p in sorted((root/'data-cache').rglob('*')):
        if p.is_file():files.append({'local_path':str(p.resolve()),'relative_path':str(p.relative_to(root/'data-cache')),
                                    'bytes':p.stat().st_size,'sha256':digest(p.read_bytes())})
    if not files:return {'status':'NO_FILES'}
    expected={r['relative_path']:r['sha256'] for r in files}
    if receipt.exists():
        got={r['relative_path']:r['readback_sha256'] for r in value.get('files',[])}
        if got!=expected or len(value['files'])!=len(files):raise ValueError('EXISTING_RECEIPT_NOT_EXACT_MANIFEST')
        return value
    manifest={'allowed_root':CACHE_ID,'files':files,'receipt':str(receipt)}
    save(batch/'manifest.json',manifest)
    brief=(REPO/'deploy/briefs/podcast-blocked-data-upload.md').read_text().replace('{{MANIFEST}}',str(batch/'manifest.json')).replace('{{RECEIPT}}',str(receipt))
    (batch/'brief.md').write_text(brief)
    save(intent,{'started_at':market.timestamp(),'manifest_sha256':digest((batch/'manifest.json').read_bytes())})
    env=os.environ.copy();env.update(CODEX_MODEL='gpt-6-sol',MODEL_HANDOFF_EXECUTION_ROOT=str(REPO),MODEL_HANDOFF_WORKSPACE_ROOT=str(REPO))
    with (batch/'launcher.log').open('w') as log:
        result=subprocess.run(['bash',str(LAUNCHER),'--local',str(batch/'brief.md')],env=env,stdout=log,stderr=subprocess.STDOUT,timeout=5400)
    if result.returncode or not receipt.exists():raise ValueError('UPLOAD_UNKNOWN_PRESERVE_INTENT_NO_RETRY')
    value=json.loads(receipt.read_bytes())
    expected={r['relative_path']:r['sha256'] for r in files}
    got={r['relative_path']:r['readback_sha256'] for r in value.get('files',[])}
    if value.get('status')!='DONE' or got!=expected or len(value['files'])!=len(files):raise ValueError('UPLOAD_RAW_READBACK_INCOMPLETE')
    # One wake request per verified batch; Claude owns fire_trigger.
    with COORDINATION.open('a') as out:
        out.write(f'\ncodex:p3-devch-tools WAKE_APP text="data-cache/ 新批次 {batch.name} 已放好並逐檔核 SHA；請讀 data-cache/twse/ 與 data-cache/mops/。"\n')
    return value


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,required=True)
    parser.add_argument('--date',help='Manual first batch date YYYY-MM-DD; scheduled execution uses Taipei today')
    parser.add_argument('--topic-stocks',default='')
    parser.add_argument('--tracking-file',type=Path,default=Path('/home/chenkuichen/app/test/docs/podcast/tracking-universe.md'))
    parser.add_argument('--content-root',type=Path,default=REPO/'podcast',help='Read-only current episode inputs; explicit host path')
    parser.add_argument('--upload',action='store_true')
    parser.add_argument('--upload-batch',type=Path,help='Readback/reuse an existing prepared batch; never refetch')
    args=parser.parse_args()
    if not socket.gethostname().split('.')[0]=='jcv-code-dev':parser.error('DEVELOPMENT_HOST_REQUIRED')
    root=args.root.resolve();root.mkdir(parents=True,exist_ok=True)
    now=dt.datetime.now(TAIPEI)
    with (root/'mirror.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if args.upload_batch:
            print(json.dumps(upload(root,args.upload_batch.resolve()),ensure_ascii=False));return
        if args.upload:
            for intent in (root/'batches').glob('*/upload-intent.json'):
                receipt=intent.with_name('upload-receipt.json')
                if not receipt.exists() or json.loads(receipt.read_bytes()).get('status')!='DONE':
                    raise ValueError('UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED: '+str(intent.parent))
        batch=root/'batches'/now.strftime('%Y%m%dT%H%M%S%f%z');batch.mkdir(parents=True)
        transport=market.Transport();transport_ua=market.UA
        # Explicit tool identity; transport uses no browser headers or alternate domain.
        market.UA='jcv-podcast-mirror/1.0'
        try: report=collect(root,now,transport,args.date,args.topic_stocks.split(',') if args.topic_stocks else (),args.tracking_file,args.content_root)
        finally: market.UA=transport_ua
        save(batch/'collection.json',report)
        if args.upload and report['records']:report['upload']=upload(root,batch)
        save(batch/'report.json',report)
        print(json.dumps({'batch':str(batch),'records':len(report['records']),'gaps':len(report['gaps'])},ensure_ascii=False))


if __name__=='__main__':main()
