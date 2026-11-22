import sys,urllib.request,hashlib,json,datetime,termios
from pathlib import Path
p=Path("podcast/review/system-completion-2026-10-24/C09-audio-readback-20261024")
p.mkdir(parents=True,exist_ok=True)
old=termios.tcgetattr(sys.stdin)
flags=termios.tcgetattr(sys.stdin)
flags[3]&=~termios.ECHO
termios.tcsetattr(sys.stdin,termios.TCSANOW,flags)
print("Ready for one authenticated file reference on non-echo stdin",flush=True)
try:
    url=sys.stdin.readline().strip()
finally:
    termios.tcsetattr(sys.stdin,termios.TCSANOW,old)
assert url.startswith("https://") and "oaiusercontent.com/" in url
target=p/"ep66.mp3"
h=hashlib.sha256(); n=0
with urllib.request.urlopen(url,timeout=60) as response, target.open("xb") as f:
    status=response.status
    while True:
        data=response.read(1024*1024)
        if not data: break
        n+=len(data); assert n<=60000000
        h.update(data); f.write(data)
assert n==58377878
r={"schema":"ep66-native-drive-audio-readback/v1","at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"file_id":"13IEL7yjzVt-qlPxCfCS9NLDLkK71LEnd","source_folder_id":"1MN0s00MeWKaNjs5K3G0RKmJ9hXz8PM02","source_modified_time":"2026-10-23T14:26:49.355Z","provider":"Google Drive connector raw fetch / authenticated streamed file reference","http_status":status,"path":str(target),"bytes":n,"sha256":h.hexdigest(),"source_modified":False,"recording_completed_written":False,"canonical_binding_written":False,"signed_url_persisted":False}
(p/"download-receipt.json").write_text(json.dumps(r,ensure_ascii=False,indent=2)+"\n")
print(json.dumps(r,ensure_ascii=False))
