#!/usr/bin/env python3
"""Read ephemeral signed URLs from no-echo TTY stdin; persist bodies and safe receipt only."""
import sys,termios,json,urllib.request,urllib.error,hashlib,pathlib,datetime
out=pathlib.Path(__file__).resolve().parent
fd=sys.stdin.fileno();original=termios.tcgetattr(fd);hidden=termios.tcgetattr(fd);hidden[3]&=~termios.ECHO;termios.tcsetattr(fd,termios.TCSANOW,hidden)
print('READY_NOECHO',flush=True)
try:
 values=json.loads(sys.stdin.readline());rows=[]
 for key,name in [('echo','drive-echo-input.txt'),('readback','drive-readback.json')]:
  url=values.pop(key)
  try:
   with urllib.request.urlopen(urllib.request.Request(url,method='GET'),timeout=45) as response:
    body=response.read(8193);assert len(body)<=8192,'bounded response exceeded';status=response.status
    assert status==200,'non-200 response'
    (out/name).write_bytes(body)
    rows.append({'key':key,'local_name':name,'http_status':status,'bytes':len(body),'sha256':hashlib.sha256(body).hexdigest(),'content_type':response.headers.get('Content-Type'),'download_url_persisted':False,'download_url_in_shell_argv':False})
  except urllib.error.HTTPError as error:
   print(json.dumps({'key':key,'error_type':'HTTPError','http_status':error.code}),flush=True);raise SystemExit(2)
  except Exception as error:
   print(json.dumps({'key':key,'error_type':type(error).__name__}),flush=True);raise SystemExit(2)
  finally:url=None
 receipt={'schema':'drive-probe-native-download/v1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'method':'connector file_uri signed capability -> noecho TTY stdin -> HTTPS GET; no URL persisted','files':rows}
 (out/'drive-probe-download-receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt),flush=True)
finally:
 termios.tcsetattr(fd,termios.TCSANOW,original)
