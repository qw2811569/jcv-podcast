"""Review-only source reader: hashes full bytes, logs displayed ranges, no source writes."""
import hashlib,json,pathlib,sys,datetime
ROOT=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
OUT=pathlib.Path(__file__).parent
def read(name, ranges=None, display=True):
    p=pathlib.Path(name)
    if not p.is_absolute():p=ROOT/p
    b=p.read_bytes()
    record={'path':str(p),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'displayed_ranges':ranges or 'full','at':datetime.datetime.now(datetime.timezone.utc).isoformat()}
    with (OUT/'read-receipts.jsonl').open('a') as f:f.write(json.dumps(record)+'\n')
    text=b.decode('utf-8')
    if display:
        print('\n### '+str(p.relative_to(ROOT) if p.is_relative_to(ROOT) else p))
        if ranges:
            lines=text.splitlines()
            for start,end in ranges:
                for i in range(start,min(end,len(lines))+1):print(f'{i}: {lines[i-1]}')
        else:print(text)
    return text
if __name__=='__main__':
    for arg in sys.argv[1:]:
        if '@' in arg:
            name,rs=arg.rsplit('@',1);ranges=[tuple(map(int,r.split('-'))) for r in rs.split(',')]
        else:name,ranges=arg,None
        read(name,ranges)
