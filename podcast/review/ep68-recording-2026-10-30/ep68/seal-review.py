#!/usr/bin/env python3
"""Seal EP68 review artifacts without touching old ZIP or published state."""
from hashlib import sha256
from pathlib import Path
import json
import zipfile

here = Path(__file__).resolve().parent
series = [('下週族群風向', 4), ('每週台股大小事', 6), ('大小事後來呢', 4)]
files = []
for name, count in series:
    folder = here / name
    files.extend([folder / f'EP68-{name}.html', folder / 'card-data.json'])
    for i in range(1, count + 1):
        suffix = f'-{["封面", "上週開獎", "籌碼矩陣", "排行"][i-1]}' if name == '下週族群風向' else ''
        stem = folder / f'EP68-{name}-{i:02d}{suffix}'
        files.extend([Path(str(stem) + '.png'), Path(str(stem) + '-240.png')])
files.extend([here/'EP68-圖卡總覽.html', here/'EP68-圖卡總覽.png', here/'card-number-check.md'])
files.extend(sorted((here/'calls').glob('*.json')))
assert len(files) == 41, len(files)
manifest = {'episode':'EP68','status':'REVIEW_CANDIDATE','series':[{ 'name':n,'cards':c} for n,c in series],
            'cards_1080':14,'cards_240':14,'files':[],'formal_gate':'PENDING_SELECTED_PREFIX_PREFLIGHT'}
for file in files:
    assert file.is_file() and file.stat().st_size > 0, file
    raw = file.read_bytes()
    manifest['files'].append({'path':str(file.relative_to(here)),'bytes':len(raw),'sha256':sha256(raw).hexdigest()})
manifest_path = here/'card-review-manifest.json'
manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
zip_path = here/'EP68-圖卡完整審稿包-v4.zip'
with zipfile.ZipFile(zip_path,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for file in files + [manifest_path]:
        z.write(file,file.relative_to(here))
with zipfile.ZipFile(zip_path) as z:
    assert len(z.namelist()) == 42
    for item in manifest['files']:
        assert sha256(z.read(item['path'])).hexdigest() == item['sha256']
print(json.dumps({'zip':str(zip_path),'bytes':zip_path.stat().st_size,'sha256':sha256(zip_path.read_bytes()).hexdigest(),'cards':14,'files':42},ensure_ascii=False))
