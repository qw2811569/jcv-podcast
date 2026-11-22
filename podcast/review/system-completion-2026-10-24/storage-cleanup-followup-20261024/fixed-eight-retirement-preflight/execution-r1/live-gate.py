from pathlib import Path
import os,json,sys,datetime
plan=json.loads(Path(sys.argv[1]).read_text());T=[x['tree'] for x in plan['trees']];own=set();pid=os.getpid()
while pid>0 and pid not in own:
 own.add(pid)
 try:pid=int(Path(f'/proc/{pid}/stat').read_text().rsplit(')',1)[1].split()[1])
 except (OSError,ValueError,IndexError):break
out={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'euid':os.geteuid(),'aliases_examined':0,'inbound_aliases':[],'alias_errors':[],'pids':0,'external_process_matches':[],'own_audit_matches':[],'permission_errors':[],'nonapplicable_or_vanished':0,'live_launcher_inputs':[],'raw_env_argv_saved':False}
def hits(s):return [t for t in T if t in s]
def inside(s,t):return s==t or s.startswith(t+'/')
stack=['/home/chenkuichen/app','/mnt/data/worktrees','/home/chenkuichen/.local/bin','/home/chenkuichen/.config','/etc/systemd/system','/usr/local/bin']
while stack:
 d=stack.pop()
 try:
  with os.scandir(d) as entries:
   for ent in entries:
    if ent.is_symlink():
     out['aliases_examined']+=1;raw=os.readlink(ent.path);physical=os.path.realpath(ent.path);lex=os.path.abspath(os.path.join(d,raw))
     for t in T:
      if not inside(ent.path,t) and (inside(physical,t) or inside(lex,t)):out['inbound_aliases'].append({'link':ent.path,'target':raw,'physical':physical,'tree':t})
    elif ent.name not in ['.git','.cache'] and ent.is_dir(follow_symlinks=False):stack.append(ent.path)
 except FileNotFoundError:pass
 except OSError as e:
  if e.errno not in [2,20]:out['alias_errors'].append({'path':d,'errno':e.errno})
for p in Path('/proc').iterdir():
 if not p.name.isdigit():continue
 pid=int(p.name);out['pids']+=1;matches=[]
 for kind in ['cwd','root','exe','cmdline','environ','maps','fd']:
  try:
   if kind in ['cwd','root','exe']:texts=[os.readlink(p/kind)]
   elif kind=='fd':
    texts=[]
    for f in (p/kind).iterdir():
     try:texts.append(os.readlink(f))
     except OSError:pass
   else:
    raw=(p/kind).read_bytes();texts=[os.fsdecode(raw)]
    if kind=='cmdline' and pid not in own and any(v in raw.lower() for v in [b'launch-pi',b'launch-claude',b'codex',b'/pi\x00']):
     for arg in raw.split(b'\0'):
      f=Path(os.fsdecode(arg))
      try:
       if arg and f.is_absolute() and f.suffix in ['.json','.md'] and f.is_file() and f.stat().st_size<1000000:
        h=hits(f.read_text(errors='replace'))
        if h:out['live_launcher_inputs'].append({'pid':pid,'file':str(f),'target_trees':h})
      except OSError:pass
   for text in texts:
    h=hits(text)
    if h:
     item={'field':kind,'target_trees':h}
     if kind=='environ':item['env_keys_only']=[v.split('=',1)[0] for v in text.split('\0') if '=' in v and hits(v)]
     matches.append(item)
  except PermissionError:out['permission_errors'].append({'pid':pid,'field':kind})
  except OSError:out['nonapplicable_or_vanished']+=1
 if matches:out['own_audit_matches' if pid in own else 'external_process_matches'].append({'pid':pid,'matches':matches})
print(json.dumps(out,ensure_ascii=False,indent=2))
