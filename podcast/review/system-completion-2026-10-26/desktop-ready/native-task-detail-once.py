#!/usr/bin/env python3
"""Root safe native task-detail audit, one GET per unit; no author/model commands."""
import argparse,hashlib,importlib.util,json,re,sys,datetime
from pathlib import Path
sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
ORIGINAL=HERE/'cloud/desktop-native-foundation/native-event-recovery/foundation-detail-once.py'
def sha(b):return hashlib.sha256(b).hexdigest()
def main():
 p=argparse.ArgumentParser(allow_abbrev=False);p.add_argument('--unit',required=True);p.add_argument('--reference-recovery',action='store_true');a=p.parse_args()
 assert re.fullmatch('[a-z0-9-]+',a.unit)
 unit=HERE/'cloud'/a.unit;submit=json.loads((unit/'submit-receipt.json').read_bytes())
 if a.reference_recovery:
  assert submit['task_id']is None and'413 Payload Too Large'in(unit/'submit.stderr').read_text()
  submit=json.loads((unit/'reference-recovery-01/submit-receipt.json').read_bytes())
  assert submit['state']=='TASK_CREATED_SOURCE_NOT_ACCEPTED'and submit['source_cap_reset']is False
 task=submit['task_id'];assert re.fullmatch('task_e_[a-f0-9]+',task)
 out=unit/'native-event-recovery';out.mkdir(exist_ok=False)
 spec=importlib.util.spec_from_file_location('root_safe_native_task_detail',ORIGINAL);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
 schema=(ORIGINAL.parent/'foundation-detail-01-schema.json').read_bytes();assert sha(schema)==m.SCHEMA_SHA
 m.HERE=out;m.helper.HERE=out;m.TASK=task;m.AUTH='ROOT-NATIVE-DETAIL-'+a.unit.upper();m.PREFIX='task-detail-01-'
 (out/(m.PREFIX+'schema.json')).write_bytes(schema)
 intent={'authorization':m.AUTH,'task_id':task,'script_sha256':sha(ORIGINAL.read_bytes()),'wrapper_sha256':sha(Path(__file__).read_bytes()),'wrapper_unit':a.unit,'original_helper_path':str(ORIGINAL),'readonly_get_cap':1,'redirects':0,'refreshes':0,'retries':0,'new_models':0,'new_tasks':0,'at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat()}
 with(out/(m.PREFIX+'intent.json')).open('x')as f:json.dump(intent,f,ensure_ascii=False,indent=2);f.write('\n')
 m.capture_once()
 receipt=json.loads((out/(m.PREFIX+'readback.json')).read_bytes())
 if receipt.get('safe_native_path'):m.analyze_saved()
 return 0 if receipt.get('http_status')==200 and receipt.get('safe_native_path') else 1
if __name__=='__main__':sys.exit(main())
