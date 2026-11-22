from pathlib import Path
import subprocess,os,json,stat,time
O=Path(__file__).resolve().parent;W=Path('/home/chenkuichen/app/jcv-podcast.worktrees')
# Sizes below are the completed live du already run in exec session52607, not a new full inventory.
sizes={'bugfix-deploy-candidate':1505202176,'bugfix-batch':1147310080,'bugfix-accepted':1146564608,'ep64-card-rescue':1133121536,'integrate-ep64-cards':1127784448,'p3-system-completion-r2-20261024':997601280,'p3-web-resume-r2-20261024':933920768,'p3-c14-ci-r2-20261024':933666816,'p3-event-runtime-r2-20261024':933359616,'p3-event-runtime-r2-review-20261024':932884480}
rows=[]
for name,size in sizes.items():
 p=W/name
 d=subprocess.run(['du','-x','-B1','-d','1',str(p/'podcast')],capture_output=True,text=True)
 (O/(name+'-podcast-depth1.stdout')).write_text(d.stdout)
 children=[]
 for l in d.stdout.splitlines():
  b,n=l.split('\t',1)
  if n!=str(p/'podcast'):children.append({'path':n.removeprefix(str(p)+'/'),'allocatedBytes':int(b)})
 children.sort(key=lambda x:x['allocatedBytes'],reverse=True)
 tracked=subprocess.run(['git','-C',str(p),'ls-files','-z'],capture_output=True,check=True).stdout.split(b'\0');alloc=0;logical=0;count=0;episodes=0
 for rel in tracked:
  if not rel:continue
  q=p/os.fsdecode(rel)
  try:s=q.lstat()
  except FileNotFoundError:continue
  if stat.S_ISREG(s.st_mode):
   alloc+=s.st_blocks*512;logical+=s.st_size;count+=1
   if rel.startswith(b'podcast/ep'):episodes+=s.st_blocks*512
 rows.append({'dirname':name,'allocatedBytesAtInitialDu':size,'trackedRegularFiles':count,'trackedAllocatedBytes':alloc,'trackedEpisodeAllocatedBytes':episodes,'topPodcastSubdirs':children[:7]})
r={'at':time.time(),'scope':'Top10 bounded podcast depth1 reads plus git tracked-file lstat; no second all-worktree du','totalP3WorktreesAllocatedInitialDu':52272381952,'rows':rows}
(O/'p3-top10-breakdown.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print(json.dumps(r,ensure_ascii=False,indent=2))
