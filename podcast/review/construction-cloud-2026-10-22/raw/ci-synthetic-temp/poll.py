# Observe SYNTHETIC-* parents under /tmp and the inherited TMPDIR while a case runs.
import os, sys, time, json, stat
roots=sys.argv[1:-1]; out=open(sys.argv[-1],'a'); seen={}
while not os.path.exists('/tmp/rc/STOP'):
    for root in roots:
        try: names=os.listdir(root)
        except OSError: continue
        for n in names:
            if not n.startswith('SYNTHETIC-'): continue
            p=os.path.join(root,n)
            try:
                st=os.lstat(p); kids=os.listdir(p)
                markers={k:open(os.path.join(p,k,'.R14-SYNTHETIC-SANDBOX'),'rb').read().decode() for k in kids
                         if os.path.isfile(os.path.join(p,k,'.R14-SYNTHETIC-SANDBOX'))}
            except OSError: continue
            row={'path':p,'real':os.path.realpath(p),'uid':st.st_uid,'mode':oct(stat.S_IMODE(st.st_mode)),'markers':markers}
            key=json.dumps(row,sort_keys=True)
            if key not in seen: seen[key]=1; out.write(key+'\n'); out.flush()
    time.sleep(0.005)
