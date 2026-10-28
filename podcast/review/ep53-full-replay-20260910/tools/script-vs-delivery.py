#!/usr/bin/env python3
"""稿 vs 實錄 落差報告（唯讀，不改任何檔案）

用法: python3 script-vs-delivery.py <集號>       例: python3 script-vs-delivery.py 49

報告四件事：
  1) 開場是生活話題還是直接進盤        → 餵裁決 #31
  2) 稿上寫了、實錄比對不到的段落      → 他跳過的（含 MUST-SAY 級的漏講）
  3) 實錄有、稿上沒有的段落            → 他自己加的（價值最高：那是他真的想講的）
  4) 稿內數字在實錄對不上的            → 唸錯或唸漏

⚠ ASR 有誤字（實測 撿便宜→減便宜、尾盤→違反），本報告只產候選，一律人眼複核，
  引用原句要回 Notion 版。比對用 4-gram 覆蓋率，門檻按當集分佈自動抓，不是固定值。
"""
import re,sys,os

def strip(t):
    t=re.sub(r'\\?\[\d{1,2}:\d{2}(\.\d+)?\\?\]','',t)
    t=re.sub(r'〔[^〕]*〕','',t); t=re.sub(r'~~[^~]*~~','',t)
    t=re.sub(r'<!--.*?-->','',t,flags=re.S)
    t=re.sub(r'^\s*奎叔[:：]','',t,flags=re.M)
    return t

def han(t): return re.sub(r'[^\u4e00-\u9fff]','',strip(t))

def body(t):
    """砍掉逐字稿檔頭，從第一句招呼語開始"""
    for k in ('大家好','各位好','哈囉'):
        i=t.find(k)
        if i>=0: return t[i:]
    return t

def paras(t,minlen=12):
    out=[]
    for ln in strip(t).split('\n'):
        s=ln.strip()
        if not s or s.startswith(('#','>','|','---','!')): continue
        for seg in re.split(r'(?<=[。！？])',s):
            seg=seg.strip()
            if len(han(seg))>=minlen: out.append(seg)
    return out

def grams(h,n=4,step=2): return [h[i:i+n] for i in range(0,max(len(h)-n+1,1),step)]

def cover(p,pool):
    g=grams(han(p))
    return (sum(1 for x in g if x in pool)/len(g)) if g else 1.0

def report(label,items,cap=20):
    print(f'\n--- {label}：{len(items)} 段 ---')
    for r,p in items[:cap]: print(f'  [{r:.0%}] {p[:76]}')
    if len(items)>cap: print(f'  …另 {len(items)-cap} 段（完整清單見 --all）')

n=sys.argv[1] if len(sys.argv)>1 else None
if not n: sys.exit(__doc__)
ALL='--all' in sys.argv
d,s=f'ep{n}/draft.md',f'ep{n}/ep{n}-逐字稿.md'
for p in (d,s):
    if not os.path.exists(p): sys.exit(f'缺檔: {p}')
D=open(d,encoding='utf-8',errors='ignore').read()
S=body(open(s,encoding='utf-8',errors='ignore').read())
Dh,Sh=han(D),han(S)
Dpool,Spool=set(grams(Dh,4,1)),set(grams(Sh,4,1))

print(f'=== EP{n} 稿 vs 實錄 ===')
print(f'稿 {len(Dh):,} 字 / 實錄 {len(Sh):,} 字 → 實錄是稿的 {len(Sh)/max(len(Dh),1):.0%}')

# 1 開場
head=Sh[:400]
MK=['指數','加權','櫃買','收盤','法人','外資','投信','成交','漲','跌']
LF=['禮拜','錄','麥克風','見面會','天氣','下雨','朋友','社團','健身','心情','壓力','最近']
mk,lf=sum(head.count(w) for w in MK),sum(head.count(w) for w in LF)
print(f'\n--- 1) 開場（前 400 字）---')
print(f'  盤面詞 {mk} / 生活詞 {lf} → {"生活開場" if lf>mk else "直接進盤"}')
print(f'  {Sh[:100]}…')

# 2/3 雙向覆蓋率，門檻取各自分佈的下四分位
dc=sorted(((cover(p,Spool),p) for p in paras(D)),key=lambda x:x[0])
sc=sorted(((cover(p,Dpool),p) for p in paras(S)),key=lambda x:x[0])
def thr(rows): 
    v=[r for r,_ in rows]
    return v[len(v)//4] if v else 0
report('2) 稿上有、實錄比對不到（他跳過的候選）',[r for r in dc if r[0]<=thr(dc)], 999 if ALL else 20)
report('3) 實錄有、稿上沒有（他自己加的 — 最該學的）',[r for r in sc if r[0]<=thr(sc)], 999 if ALL else 20)

# 4 數字
dn=set(re.findall(r'\d+(?:[.,]\d+)*',strip(D)))
sn=set(re.findall(r'\d+(?:[.,]\d+)*',strip(S)))
miss=sorted(dn-sn,key=lambda x:-len(x))
print(f'\n--- 4) 稿內數字 {len(dn)} 個，實錄對不上 {len(miss)} 個 ---')
print('  '+('  '.join(miss[:30]) if miss else '（全數對上）'))
