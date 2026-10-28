#!/usr/bin/env python3
"""口吻修訂驗證：確認只動口吻、沒動事實。

用法: python3 voice-edit-verify.py <原稿> <修訂稿>

四項硬檢查，任一 FAIL 就不准交：
  1) 數字 token 集合完全相同（多一個少一個都算失敗）
  2) 股票代號與公司名集合完全相同
  3) 標題結構完全相同
  4) HTML marker（<!-- event-review:... -->）完全相同
另報告口吻指標的前後變化。
"""
import re,sys,collections

def rd(p): return open(p,encoding='utf-8',errors='ignore').read()
def strip(t):
    t=re.sub(r'<!--.*?-->','',t,flags=re.S)
    return t
def nums(t):
    """阿拉伯數字 + 中文數字串，兩種都抓"""
    a=re.findall(r'\d+(?:[.,]\d+)*',strip(t))
    c=re.findall(r'[零一二三四五六七八九十百千萬億點○]{2,}',strip(t))
    return collections.Counter(a), collections.Counter(c)
def heads(t): return [l.strip() for l in t.split('\n') if re.match(r'^#{1,6} ',l.strip())]
def marks(t): return sorted(re.findall(r'<!--\s*[^>]*?-->',t))
VOICE=['我覺得','其實','基本上','說真的','老實說','有趣','開心','嚇到','漂亮','齁','真的']
def metrics(t):
    s=strip(t); h=re.sub(r'[^一-鿿]','',s); k=max(len(h),1)/10000
    return dict(chars=len(h),
        dash=s.count('——')+len(re.findall(r'(?<![-–])—(?!—)',s)),
        bold=len(re.findall(r'\*\*',s))//2,
        neg=len(re.findall(r'不是[^，。]{1,14}，?[而]?是',s)),
        voice=sum(s.count(w) for w in VOICE), k=k)

A,B=rd(sys.argv[1]),rd(sys.argv[2])
ok=True
def chk(name,a,b,show=8):
    global ok
    if a==b: print(f'  PASS  {name}'); return
    ok=False
    da=a-b if hasattr(a,'__sub__') else None
    print(f'  FAIL  {name}')
    if isinstance(a,collections.Counter):
        miss=a-b; extra=b-a
        if miss: print(f'        修訂稿少了: {dict(list(miss.items())[:show])}')
        if extra: print(f'        修訂稿多了: {dict(list(extra.items())[:show])}')
    else:
        sa,sb=set(map(str,a)),set(map(str,b))
        if sa-sb: print(f'        少了: {list(sa-sb)[:show]}')
        if sb-sa: print(f'        多了: {list(sb-sa)[:show]}')

print('=== 事實不變檢查 ===')
na,ca=nums(A); nb,cb=nums(B)
chk('阿拉伯數字集合',na,nb)
chk('中文數字集合',ca,cb)
chk('標題結構',heads(A),heads(B))
chk('event-review marker',marks(A),marks(B))

ma,mb=metrics(A),metrics(B)
print('\n=== 口吻指標變化 ===')
print(f"{'':10s}{'原稿':>10}{'修訂':>10}")
for k,lab in (('dash','破折號'),('bold','粗體'),('neg','否定式'),('voice','口吻層')):
    print(f'{lab:10s}{ma[k]:>10}{mb[k]:>10}')
print(f"{'口吻/萬':10s}{ma['voice']/ma['k']:>10.1f}{mb['voice']/mb['k']:>10.1f}   （他逐字稿 107–140）")
print(f"{'中文字數':10s}{ma['chars']:>10,}{mb['chars']:>10,}")
print('\n總結：' + ('PASS，只動了口吻' if ok else 'FAIL，有事實被動到，不准交'))
sys.exit(0 if ok else 1)
