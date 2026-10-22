import importlib.util,pathlib,json,hashlib
p=pathlib.Path('scripts/friday-operator/test_native_unit_reference.py').resolve();s=importlib.util.spec_from_file_location('setup_ref_protocol_probe',p);t=importlib.util.module_from_spec(s);s.loader.exec_module(t)
rows=[]
for label,service in [('original-private-peer',None),('private-timer-to-real-deadline-service','jcv-podcast@friday-cards-deadline.service')]:
 policy=t.missing_policy()
 if service:
  text=policy['unit_file']['text'].replace('[Timer]\n','[Timer]\nUnit='+service+'\n');raw=text.encode();policy['unit_file']['text']=text;policy['unit_file']['row'].update(bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest())
 p=t.payload(policy);p['unit']=t.LOAD_UNIT;p['before']=dict(t.m._MISSING_TIMER)
 try:t.m._reference_payload(p);r={'accepted':True}
 except t.m.Refused as error:r={'accepted':False,'code':str(error)}
 rows.append({'case':label,**r})
assert rows[0]['accepted'] and not rows[1]['accepted']
print(json.dumps(rows))
