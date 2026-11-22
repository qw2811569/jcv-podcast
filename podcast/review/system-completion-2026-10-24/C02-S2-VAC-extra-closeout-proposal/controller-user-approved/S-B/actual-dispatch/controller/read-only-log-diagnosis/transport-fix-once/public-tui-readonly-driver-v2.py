#!/usr/bin/env python3
"""One native read-only TUI. Raw terminal bytes stay in memory only; no thinking is persisted."""
import sys
sys.dont_write_bytecode=True
import codecs,datetime,fcntl,hashlib,json,os,pty,re,select,struct,subprocess,termios,time,unicodedata
from pathlib import Path
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
Q=ROOT/'podcast/review/system-completion-2026-10-24'
OUT=Q/'C02-S2-VAC-extra-closeout-proposal/controller-user-approved/S-B/actual-dispatch/controller/read-only-log-diagnosis/transport-fix-once'
R_OUT=Q/'C02-S2-Core-R-native-error-recovery-proposal/R/controller/read-only-log-diagnosis/transport-fix-once'
CLI='/home/chenkuichen/.local/bin/codex'
COLS,ROWS=240,60
def utc():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def put(p,v):
 raw=v.encode() if isinstance(v,str) else (json.dumps(v,ensure_ascii=False,indent=2)+'\n').encode()
 with p.open('xb') as f:f.write(raw)
 return {'path':str(p.relative_to(ROOT)),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}

class Terminal:
 def __init__(self,reply=None):
  self.reply=reply
  self.grid=[[' ']*COLS for _ in range(ROWS)];self.x=self.y=0;self.pending='';self.dec=codecs.getincrementaldecoder('utf-8')('replace')
 def feed(self,raw):
  text=self.pending+self.dec.decode(raw);i=0
  while i<len(text):
   c=text[i]
   if c=='\x1b':
    if i+1>=len(text):break
    if text[i+1]=='[':
     m=re.match(r'\x1b\[([0-?]*)([ -/]*)([@-~])',text[i:])
     if not m:break
     par,_,op=m.groups();args=[int(v) if v else 0 for v in par.split(';')] if par and not par.startswith(('?','>','<')) else []
     n=args[0] if args and args[0] else 1
     if op in ['H','f']:self.y=max(0,min(ROWS-1,n-1));self.x=max(0,min(COLS-1,(args[1] if len(args)>1 and args[1] else 1)-1))
     elif op=='J':
      mode=args[0] if args else 0
      if mode in [2,3]:self.grid=[[' ']*COLS for _ in range(ROWS)]
      elif mode==0:
       self.grid[self.y][self.x:]=[' ']*(COLS-self.x)
       for row in range(self.y+1,ROWS):self.grid[row]=[' ']*COLS
     elif op=='K':
      mode=args[0] if args else 0
      if mode==2:self.grid[self.y]=[' ']*COLS
      elif mode==1:self.grid[self.y][:self.x+1]=[' ']*(self.x+1)
      else:self.grid[self.y][self.x:]=[' ']*(COLS-self.x)
     elif op=='A':self.y=max(0,self.y-n)
     elif op=='B':self.y=min(ROWS-1,self.y+n)
     elif op=='C':self.x=min(COLS-1,self.x+n)
     elif op=='D':self.x=max(0,self.x-n)
     elif op=='n' and args==[6] and self.reply is not None:
      self.reply(f'\x1b[{self.y+1};{self.x+1}R'.encode())
     i+=m.end();continue
    if text[i+1]==']':
     ends=[p for p in [text.find('\x07',i+2),text.find('\x1b\\',i+2)] if p>=0]
     if not ends:break
     end=min(ends);i=end+(2 if text[end:end+2]=='\x1b\\' else 1);continue
    i+=2;continue
   if c=='\r':self.x=0
   elif c=='\n':self.y=min(ROWS-1,self.y+1)
   elif ord(c)>=32:
    zero=unicodedata.combining(c) or c=='\u200d' or 0xfe00<=ord(c)<=0xfe0f
    emoji=i+1<len(text) and text[i+1]=='\ufe0f'
    w=0 if zero else 2 if emoji or unicodedata.east_asian_width(c) in 'WF' else 1
    if w==0 and self.x>0:self.grid[self.y][self.x-1]+=c
    elif w and self.x<COLS:
     self.grid[self.y][self.x]=c
     if w==2 and self.x+1<COLS:self.grid[self.y][self.x+1]=''
     self.x=min(COLS,self.x+w)
   i+=1
  self.pending=text[i:]
 def screen(self):return '\n'.join(''.join(row).rstrip() for row in self.grid)+'\n'

ASSOCIATIONS={}
for owner,where,task in [('S-B',OUT.parent,'task_e_6add1b37f55c8323851682c1351f7cae'),('R',R_OUT.parent,'task_e_6add10c4d46483238ac6be17033d390f')]:
 association=json.loads((where/'exact-task-association.json').read_bytes())
 assert association['target_task_id']==task and association['exact_matches']==1 and association['unique_title_on_page']
 assert association['matches'][0]['id']==task
 ASSOCIATIONS[owner]=association
put(OUT/'tui-open-once.json',{'argv':[CLI,'cloud'],'cwd':str(ROOT),'at_UTC':utc(),
 'only_public_conversation':True,'raw_TTY_persisted':False,'thinking_persisted':False,'no_diff_exec_apply_refresh_newtask_keys':True})
master,slave=pty.openpty();fcntl.ioctl(slave,termios.TIOCSWINSZ,struct.pack('HHHH',ROWS,COLS,0,0))
proc=subprocess.Popen([CLI,'cloud'],cwd=ROOT,stdin=slave,stdout=slave,stderr=slave,
                      env={**os.environ,'TERM':'xterm-256color'},start_new_session=True,close_fds=True)
os.close(slave);os.set_blocking(master,False)
put(OUT/'tui-popen.json',{'argv':[CLI,'cloud'],'cwd':str(ROOT),'PID':proc.pid,'at_UTC':utc(),'ns':time.time_ns(),'TTY_size':[ROWS,COLS]})
cursor_responses=[]
def answer_cursor(raw):
 cursor_responses.append({'response':raw.decode('ascii'),'at_UTC':utc()})
 os.write(master,raw)
terminal=Terminal(answer_cursor);digest=hashlib.sha256();size=0;keys=[];screens=[];opened=set()
def drain(seconds):
 global size
 until=time.monotonic()+seconds
 while time.monotonic()<until:
  ready,_,_=select.select([master],[],[],min(.1,max(0,until-time.monotonic())))
  if ready:
   try:raw=os.read(master,65536)
   except OSError:return
   if not raw:return
   size+=len(raw);digest.update(raw);terminal.feed(raw)
def screen(label=None,owner='S-B'):
 text=terminal.screen()
 if re.search(r'(?im)^\s*[│╭ ]*(Thinking|Analysis)\s*(?:[:•]|$)',text):
  print(json.dumps({'screen_withheld':'POSSIBLE_THINKING_HEADER','raw_bytes':size}),flush=True);return
 lines=text.splitlines();assistant=next((i for i,l in enumerate(lines) if 'Assistant response' in l),None)
 details=any('Details:' in l for l in lines)
 if details and assistant is None:
  public='\n'.join(l for l in lines if any(k in l for k in ['Details:','Conversation','User prompt','↑/↓:','Esc','Completed','Failed']))+'\n'
 elif details:
  public='\n'.join(l for l in lines[:assistant] if 'Details:' in l or 'Conversation' in l)+'\n'+'\n'.join(lines[assistant:])+'\n'
 else:public=text
 if label:
  assert re.fullmatch(r'[a-z0-9-]+',label)
  out=OUT if owner=='S-B' else R_OUT
  row=put(out/('public-screen-'+label+'.txt'),public);row.update(owner=owner,at_UTC=utc(),raw_TTY_bytes_so_far=size,raw_TTY_sha256_so_far=digest.hexdigest(),full_rendered_screen_sha256=hashlib.sha256(text.encode()).hexdigest(),assistant_visible=assistant is not None,user_prompt_content_omitted=True)
  screens.append(row)
 print(public,flush=True)
 print(json.dumps({'raw_TTY_bytes_so_far':size,'raw_TTY_sha256_so_far':digest.hexdigest(),'raw_not_stored':True,'PID':proc.pid,'Assistant_visible':assistant is not None,'Details':details,'cursor_response_count':len(cursor_responses)}),flush=True)
drain(5);screen('initial-list')
for line in sys.stdin:
 command=json.loads(line);op=command['op']
 if op=='quit':
  proc.terminate()
  try:proc.wait(timeout=5)
  except subprocess.TimeoutExpired:proc.kill();proc.wait()
  drain(.2);break
 if op=='screen':
  drain(min(float(command.get('wait',.4)),5));screen(command.get('save'),command.get('owner','S-B'));continue
 assert op in ['down','up','enter','escape']
 if op=='enter':
  owner=command['owner'];assert owner in ['S-B','R'] and owner not in opened
  association=ASSOCIATIONS[owner];target=association['matches'][0]
  highlighted=[line for line in terminal.screen().splitlines() if '›' in line]
  assert any(target['title'] in line for line in highlighted), 'EXACT_TARGET_TITLE_NOT_HIGHLIGHTED'
  assert command.get('task_id')==target['id'], 'EXACT_TARGET_ID_NOT_CONFIRMED'
  opened.add(owner)
 if op=='escape':assert 'Details:' in terminal.screen()
 n=command.get('count',1);assert type(n) is int and 1<=n<=8192
 key={'down':b'\x1b[B','up':b'\x1b[A','enter':b'\r','escape':b'\x1b'}[op]
 assert op in ['down','up'] or n==1
 keys.append({'op':op,'count':n,'at_UTC':utc(),'purpose':command.get('purpose','readonly navigation')})
 for start in range(0,n,256):os.write(master,key*min(256,n-start));drain(.03)
 drain(min(float(command.get('wait',1)),5));screen(command.get('save'),command.get('owner','S-B'))
if proc.poll() is None:proc.terminate();proc.wait(timeout=5)
os.close(master)
receipt={'schema':'bounded-native-public-TUI-readback/v1','argv':[CLI,'cloud'],'PID':proc.pid,'exit':proc.returncode,
 'closed_UTC':utc(),'raw_TTY_bytes':size,'raw_TTY_sha256':digest.hexdigest(),'raw_TTY_never_stored':True,
 'thinking_never_persisted':True,'navigation':keys,'public_screens':screens,
 'TUI_openings':1,'owners_detail_opened':sorted(opened),'cursor_responses':cursor_responses,'refresh_apply_exec_diff_newtask_calls':0,'raw_command_stdio_not_inferred_from_public_assistant':True}
put(OUT/'tui-close-and-public-pins.json',receipt)
put(R_OUT/'shared-tui-readback-pointer.json',{'source':str((OUT/'tui-close-and-public-pins.json').relative_to(ROOT)),
 'raw_TTY_sha256':digest.hexdigest(),'raw_TTY_bytes':size,'TUI_openings':1,'no_diff_exec_apply_or_model':True})
print(json.dumps({'closed':True,'exit':proc.returncode,'raw_bytes':size,'raw_sha256':digest.hexdigest()}),flush=True)
