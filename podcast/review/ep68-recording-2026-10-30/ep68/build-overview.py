#!/usr/bin/env python3
"""Build a review gallery with the EP66 gallery CSS and exact EP66 series order."""
from pathlib import Path
import base64
import html
import json
import re
import zipfile

here = Path(__file__).resolve().parent
ep66 = here.parent.parent / 'ep66-recording-2026-10-23/ep66/EP66-圖卡審稿包-v3.zip'
with zipfile.ZipFile(ep66) as z:
    source = z.read('EP66-圖卡總覽.html').decode()
css = re.search(r'<style>(.*?)</style>', source, re.S).group(1)
manifest = json.loads((here / 'event-review-manifest.json').read_text())
series = [('下週族群風向', 4), ('每週台股大小事', 6), ('大小事後來呢', 4)]
sections = []
for name, count in series:
    figures = []
    for i in range(1, count + 1):
        suffix = ['封面', '上週開獎', '籌碼矩陣', '排行'][i - 1] if name == '下週族群風向' else None
        base = f'EP68-{name}-{i:02d}' + (f'-{suffix}' if suffix else '')
        full = f'{name}/{base}.png'
        thumb = f'{name}/{base}-240.png'
        assert (here / full).is_file() and (here / thumb).is_file()
        # Keep the Drive copy readable as one file; the ZIP also carries the
        # same original PNGs as separately named artifacts.
        full_uri = 'data:image/png;base64,' + base64.b64encode((here / full).read_bytes()).decode()
        thumb_uri = 'data:image/png;base64,' + base64.b64encode((here / thumb).read_bytes()).decode()
        figures.append(f'<figure class="card"><a class="image-link" href="{full_uri}"><img loading="lazy" src="{thumb_uri}" alt="{html.escape(base)}"></a><figcaption><span class="number">{i:02d} / {count:02d}</span><span class="card-title">{html.escape(base)}</span><span class="open-label">開啟 1080 原圖</span></figcaption></figure>')
    sections.append(f'<section class="series"><div class="section-heading"><div><div class="eyebrow">EP68 · {html.escape(name)}</div><h2>{html.escape(name)}</h2></div><div class="count">{count} 張</div></div><div class="grid">{"".join(figures)}</div></section>')
page = f'''<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EP68 圖卡總覽｜完整版審稿</title><style>{css}</style></head><body><main class="wrap"><div class="brand">韭菜之聲 · EP68</div><header class="hero"><span class="badge">完整版審稿 · 14 張</span><h1>EP68 圖卡總覽</h1><p class="lead">三組共 14 張：下週族群風向、每週台股大小事、大小事後來呢。</p><aside class="notice"><strong>本包範圍</strong>每張有 1080 原圖及 240 縮圖；數字核對見 card-number-check.md。掃描席次尚待 selected-prefix preflight，為審稿候選。</aside></header>{''.join(sections)}<footer><p>開發機完整版審稿｜未發布｜不代表正式 release。</p><p>來源：EP68 r3、雙市場掃描與證交所／櫃買中心指定日期官方 JSON。</p></footer></main></body></html>'''
(here / 'EP68-圖卡總覽.html').write_text(page)
print(json.dumps({'series': series, 'gallery_bytes': len(page.encode()), 'status': manifest['status']}, ensure_ascii=False))
