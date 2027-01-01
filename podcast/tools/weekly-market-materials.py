#!/usr/bin/env python3
"""Development-only MI_INDEX mirror and reproducible weekly estimated flow tables."""
import argparse
import datetime as dt
import importlib.util
import json
import os
from pathlib import Path

REPO=Path(__file__).resolve().parents[2]
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    value=importlib.util.module_from_spec(spec);spec.loader.exec_module(value);return value
market=load('weekly_twse',REPO/'podcast/app-tools/twse-fetch/twse-fetch-v1.1.2.py')
mirror=load('weekly_mirror',REPO/'podcast/tools/blocked-data-mirror.py')


def markdown(weekly):
    lines=['# 外資／投信週金額 Top10（粗估）','',
           weekly['week_start_label']+' ～ '+weekly['date_label'],
           '狀態：'+weekly['status']+'；完整週：'+str(weekly['full_week']),
           'TWSE T86 四碼證券，不含 TPEx；外資不含外資自營商。',
           '口徑：Σ（每日買賣超股數×當日收盤）；單位 TWD。',
           '官方單源備料；發布前另核第二來源與當日新聞。','']
    for party, title in [('foreign','外資'),('trust','投信')]:
        for side,side_title in [('buy_top10','買超'),('sell_top10','賣超')]:
            lines+=['## '+title+side_title+' Top10（粗估）','']
            if weekly['data'] is None:
                lines+=['null：'+str(weekly['error']),''];continue
            lines+=['| 日期 | 排名 | 代號 | 名稱 | 粗估金額（TWD） |','|---|---:|---|---|---:|']
            for rank,item in enumerate(weekly['data'][party][side],1):
                name=str(item['name']).replace('|','\\|').replace('\n',' ')
                lines.append(f"| {item['date_label']} | {rank} | {item['code']} | {name} | {item['amount_estimate_twd']:.2f} |")
            if not weekly['data'][party][side]: lines+=['（無符合方向的可計算證券）']
            lines+=['']
    lines+=['## 缺值／排除','', '```json',json.dumps(weekly['missing'],ensure_ascii=False,indent=2),'```',
            '', '來源、SHA、日期、抓取時間及每日計算明細見同批 JSON；此文件不等於圖卡 PNG。']
    return '\n'.join(lines)+'\n'


class Offline:
    def fetch(self,url,form=None):
        return None,{'error':'MIRROR_NOT_AVAILABLE','source_endpoint':url,'fetched_at':market.timestamp()}


def collect(root, through, transport, calendar_file=None, now=None, supersede_final=False):
    """Reuse the mirror's immutable records and the app tool's full-universe calculation."""
    now=now or dt.datetime.now(market.TAIPEI)
    today=now.astimezone(market.TAIPEI).date().isoformat()
    end=dt.date.fromisoformat(through);start=end-dt.timedelta(days=end.weekday())
    week=market.week_dates(start.isoformat(),through)
    try:
        trading=[day.isoformat() for day in week if market.calendar_status(day.isoformat(),calendar_file)]
    except (OSError, ValueError, TypeError):
        trading=[]
    if trading:
        through=trading[-1]
    cache=root/'data-cache'; folder=cache/'twse';new=[];valid=[];gaps=[]
    for day in market.week_dates(start.isoformat(),through):
        iso=day.isoformat()
        try:
            if not market.calendar_status(iso,calendar_file):continue
        except (OSError, ValueError, TypeError):
            # The offline collector and weekly_ranking below report CALENDAR_UNAVAILABLE.
            continue
        compact=iso.replace('-','')
        for name,url,form in market.source_specs(iso):
            if name not in ('MI_INDEX','T86'):continue
            relative='twse/'+name+'-'+compact+'.json';path=cache/relative
            sidecar=path.with_name(path.name+'.meta.json')
            # Once valid, retain the same official bytes. Failed sidecars do not mark success.
            try:
                raw=path.read_bytes();meta=market.json_object(sidecar.read_bytes())
                if (meta.get('error') or meta.get('source_endpoint')!=url or not meta.get('fetched_at')
                    or meta.get('sha256')!=mirror.digest(raw) or type(meta.get('bytes')) is not int
                    or meta['bytes']!=len(raw)):raise ValueError('MIRROR_META_OR_SHA_INVALID')
                value=market.twse_json(raw,iso)
                market.parse_mi(value) if name=='MI_INDEX' else market.table_rows(value)
                continue
            except (OSError,ValueError,KeyError,TypeError,StopIteration) as problem:
                if path.exists():
                    # A prior failure followed by success may have an immutable versioned sidecar.
                    probe=market.collect(iso,iso,[],Offline(),folder,calendar_file,{name})
                    if probe['days'][0]['sources'][name]['data'] is not None:
                        mirror.supersede_failure(root,relative,None,relative,path.read_bytes())
                        continue
                    try:
                        unattributed=not sidecar.exists() or market.json_object(sidecar.read_bytes()).get('status')=='final_failure'
                    except (OSError,ValueError):
                        unattributed=False
                    if not unattributed:
                        gaps.append({'source':name,'data_date':iso,'date_label':market.label(iso),'error':'EXISTING_MIRROR_INVALID: '+str(problem)})
                        continue
                    uploads_path=root/'state/uploads.json'
                    uploads=mirror.load_state(uploads_path)
                    if isinstance(uploads.get('pending'),dict) and relative in uploads['pending']:
                        uploads['pending'].pop(relative)
                        mirror.save(uploads_path,uploads)
                    orphan=root/'state/orphans'/(relative+'.'+mirror.digest(path.read_bytes()))
                    orphan.parent.mkdir(parents=True,exist_ok=True)
                    os.replace(path,orphan)
            raw,meta=transport.fetch(url);error=meta.get('error')
            try:
                if error:raise ValueError(error)
                if raw is None:raise ValueError('NO_RESPONSE_BYTES')
                value=market.twse_json(raw,iso)
                market.parse_mi(value) if name=='MI_INDEX' else market.table_rows(value)
            except (ValueError,KeyError,TypeError,StopIteration) as problem:error=str(problem) or type(problem).__name__
            meta.update(data_date=iso,date_label=market.label(iso))
            if error:
                # Pending failures never enter the public cache; only the data day's own final slot writes final_failure.
                mirror.record(root/'state/failures',relative,raw,meta,error)
                cutoff=mirror.collection_cutoff('weekly',iso)
                if iso==today and now>=cutoff and not mirror.final_failure(root,relative,meta,error):
                    gaps.append({'source':name,'data_date':iso,'date_label':market.label(iso),'error':'FINAL_FAILURE_COLLISION'})
                gaps.append({'source':name,'data_date':iso,'date_label':market.label(iso),'error':error})
            else:
                mirror.record(cache,relative,raw,meta,new_files=new,valid_originals=valid)
                resolved=mirror.supersede_failure(root,relative,None,relative,raw)
                if resolved and resolved not in new:new.append(resolved)
    result=market.collect(start.isoformat(),through,[],Offline(),folder,calendar_file,{'MI_INDEX','T86'})
    weekly=market.weekly_ranking(result,start.isoformat(),through,calendar_file)
    # Stable bytes across unchanged half-hour slots; provenance remains on each daily component.
    source_times=[s.get('fetched_at') for d in result['days'] for s in d['sources'].values() if s.get('fetched_at') and s.get('data') is not None]
    generated=max(source_times) if source_times else None
    artifact={'tool':'weekly-market-materials','version':market.VERSION,'generated_at':generated,
              'verification':'官方單源備料，非發布雙證','weekly_estimated_top10':weekly}

    relative='weekly/'+start.isoformat()+'/through-'+through
    for suffix,raw in [('.json',(json.dumps(artifact,ensure_ascii=False,indent=2,allow_nan=False)+'\n').encode()),
                       ('.md',markdown(weekly).encode())]:
        # An unavailable weekly calculation is a local diagnostic, not a new valid public original.
        destination=cache if weekly['data'] is not None else root/'state/weekly-results'
        mirror.record(destination,relative+suffix,raw,{'source_endpoint':'derived:twse-fetch-v'+market.VERSION,
            'fetched_at':artifact['generated_at'] or market.timestamp(),'data_date':through,'date_label':market.label(through),
            'source_refs':weekly['source_refs'],'status':weekly['status'],'error':None},new_files=new if weekly['data'] is not None else None,
            valid_originals=valid if weekly['data'] is not None else None)
    mirror.append_unattributed_gaps(gaps, mirror.pending_uploads(root))
    return {'data_date':through,'date_label':market.label(through),'week_start':start.isoformat(),
            'status':weekly['status'],'error':weekly['error'],'gaps':gaps,
            'new_files':sorted(set(new)), 'valid_originals':sorted(set(valid))}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root',type=Path,required=True,help='Existing blocked-data-mirror runtime root; shares mirror.lock')
    p.add_argument('--date',help='Manual through-date; default Taipei today')
    p.add_argument('--supersede-final',action='store_true',help='With --date, explicitly retry past final failures and append immutable supersession markers')
    p.add_argument('--calendar-file',type=Path,help='Override automatic yearly profiles with a single calendar file')
    p.add_argument('--upload',action='store_true',help='Use existing approved mirror uploader')
    p.add_argument('--supervised-lock-fd',type=int,help=argparse.SUPPRESS)
    args=p.parse_args()
    if args.supersede_final and not args.date:p.error('--supersede-final requires --date')
    try:mirror.require_development_host()
    except ValueError as error:p.error(str(error))
    now=dt.datetime.now(market.TAIPEI);day=args.date or now.date().isoformat()
    if dt.date.fromisoformat(day)>now.date():p.error('FUTURE_DATE_FORBIDDEN')
    if not args.date and (now.weekday()>4 or not mirror.in_collection_window('weekly',now)):
        print(json.dumps({'status':'OUTSIDE_COLLECTION_WINDOW','date_label':market.label(day)}));return 0
    if args.upload:
        try:
            mirror.require_upload_cutover(args.root.absolute())
        except Exception as error:
            mirror.alert_cutover_failure(args.root.absolute(), error, job='weekly-market', now=now)
            raise
    root=args.root.resolve();root.mkdir(parents=True,exist_ok=True)
    with mirror.shared_lock(root,args.supervised_lock_fd) as acquired:
        if not acquired:
            print(json.dumps({'status':'BUSY_SHARED_MIRROR_LOCK','date_label':market.label(day)}))
            return 1 if mirror.platform.system() == 'Darwin' else 0
        stage = 'init'
        try:
            # Same unknown-upload gate as the existing mirror; no new collection can hide an old intent.
            if args.upload:
                stage = 'resume_upload'
                resumed=mirror.resume_scheduled_upload(root)
                if resumed is not None:
                    up = resumed.get('upload') or {}
                    if isinstance(up, dict) and up.get('status') == 'RETRYABLE':
                        mirror.alert_failure(root, 'upload_retryable', up.get('error') or 'API_NOT_WRITTEN',
                                             f"batch={Path(resumed['batch']).name} reason={up.get('reason')}",
                                             job='weekly-market', now=now)
                    print(json.dumps(resumed,ensure_ascii=False));return 0
            stage = 'collect'
            batch=root/'batches'/('weekly-'+now.strftime('%Y%m%dT%H%M%S%f%z'));batch.mkdir(parents=True)
            result=collect(root,day,market.Transport(),args.calendar_file,now,supersede_final=args.supersede_final)
            mirror.save(batch/'collection.json',result)
            if args.upload:
                stage = 'upload'
                result['upload']=mirror.upload(root,batch)
                up = result.get('upload') or {}
                if isinstance(up, dict) and up.get('status') == 'RETRYABLE':
                    mirror.alert_failure(root, 'upload_retryable', up.get('error') or 'API_NOT_WRITTEN',
                                         f"batch={batch.name} reason={up.get('reason')}",
                                         job='weekly-market', now=now)
            mirror.save(batch/'report.json',result)
            if result['error'] is not None and result['error'] != 'NO_TRADING_DAYS':
                gaps = result.get('gaps') or []
                should_alert = (
                    now >= mirror.collection_cutoff('weekly', day)
                    or any(g.get('status') == 'final_failure' for g in gaps)
                    or any(str(g.get('error') or '').startswith('EXISTING_MIRROR_INVALID') for g in gaps)
                    or result['error'] != 'INCOMPLETE_TRADING_DAYS'
                )
                if should_alert:
                    err_code = mirror.extract_error_code(result['error'])
                    mirror.alert_failure(
                        root, 'collect', err_code,
                        f"date={day} status={result.get('status')} gaps={len(gaps)}",
                        job='weekly-market', dedup_key=f'weekly-market:collect:{day}:{err_code}', now=now)
            print(json.dumps({**result,'batch':str(batch)},ensure_ascii=False))
            return 0 if result['error'] is None else 2
        except SystemExit:
            raise
        except Exception as error:
            mirror.alert_failure(root, stage, mirror.extract_error_code(error), str(error),
                                 job='weekly-market', now=now)
            raise


if __name__=='__main__':raise SystemExit(main())
