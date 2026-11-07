#!/usr/bin/env python3
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import hashlib
from unittest.mock import patch
import unittest

ROOT=Path(__file__).resolve().parents[2]
TOOL=ROOT/'podcast/app-tools/check-fixed-units/check-fixed-units-v1.0.1.py'
spec=importlib.util.spec_from_file_location('fixed_units',TOOL)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
CONTRACT=(ROOT/'podcast/tools/episode-types.json').read_bytes()


class FixedUnitsTest(unittest.TestCase):
    def test_real_scripts(self):
        for name,slot,missing in [('ep68-r3','fri',[]),('ep70-r4','fri',['大小事後來呢','每週台股大小事']),('ep69-r2','wed',[])]:
            with self.subTest(name=name):
                file=ROOT/'podcast/tools/fixtures/fixed-units'/(name+'.md')
                result=m.check(slot,file.read_text(),CONTRACT)
                self.assertEqual(result['missing'],missing)
                run=subprocess.run(['python3','-I',str(TOOL),'--slot',slot,'--contract',str(ROOT/'podcast/tools/episode-types.json'),str(file)],capture_output=True,text=True)
                self.assertEqual(run.returncode,1 if missing else 0,run.stderr)
                self.assertEqual(json.loads(run.stdout)['missing'],missing)
                for unit in result['units']:
                    if unit['present']:self.assertGreater(len(unit['evidence']['text']),11)

    def test_mentions_comments_empty_headings_and_reference_table_are_not_segments(self):
        for raw in ['# EP99 每週台股大小事／大小事後來呢\n\n## 持倉\n今天沒有交易，維持持倉，等下週再看新的證據。',
                    '今天這集要談大小事後來呢、每週台股大小事，之後再說。',
                    '<!-- ## 大小事後來呢\n上週預告法說，結果回應了所有問題。 -->',
                    '## 大小事後來呢\n\n## 持倉\n今天沒有交易，保留原來的持倉，不做新的動作。',
                    '## 來源對照（不念）\n| 上週預告 | 法說結果 | 營收 |\n下禮拜第一個要看的法說。']:
            self.assertIn('大小事後來呢',m.check('fri',raw,CONTRACT)['missing'])
            self.assertIn('每週台股大小事',m.check('fri',raw,CONTRACT)['missing'])
        for body in ['（本段待補，等資料到了再寫這段內容。）', '【待補】等資料到了再寫這段內容。', '下週再補這段吧。']:
            self.assertIn('大小事後來呢',m.check('fri','## 大小事後來呢\n'+body,CONTRACT)['missing'])
        for level in [1]:
            raw='#'*level+' 來源對照（不念）\n## 大小事後來呢\n這是備查的內容，不能當成已經寫好的口播正文。'
            self.assertIn('大小事後來呢',m.check('fri',raw,CONTRACT)['missing'])

    def test_named_sections_with_body_are_found_and_each_removal_warns(self):
        units=json.loads(CONTRACT)['types']['fri']['fixed_units']
        for missing in [None,*[u['id'] for u in units]]:
            raw='\n\n'.join('## '+u['label']+'\n這一段有正文，應保留具名依據、判斷和下一個驗證點。' for u in units if u['id']!=missing)
            result=m.check('fri',raw,CONTRACT)
            self.assertEqual(result['missing'],[u['label'] for u in units if u['id']==missing])

    def test_review_counterexamples_do_not_erase_missing_unit_warnings(self):
        raw=(ROOT/'podcast/tools/fixtures/fixed-units/ep70-r4.md').read_text()
        weak='上禮拜我說法說沒有驚喜。十一月十號法說之後要看營收。'
        for mutated in [raw.replace('## 大盤週報','## 大盤週報\n\n'+weak),
                        raw.replace('## 上禮拜五開獎','## 上禮拜五開獎\n\n'+weak),
                        raw+'\n## 大小事後來呢\n本段待補，等資料到了再寫這段內容。\n',
                        raw+'\n```markdown\n## 大小事後來呢\n這裡有足夠長的偽正文，但是這是程式區塊。\n```\n']:
            result=m.check('fri',mutated,CONTRACT)
            self.assertIn('大小事後來呢',result['missing'])
            self.assertIn('每週台股大小事',result['missing'])
        ep68=m.check('fri',(ROOT/'podcast/tools/fixtures/fixed-units/ep68-r3.md').read_text(),CONTRACT)
        moved=raw.replace('## 大盤週報','## 大盤週報\n\n'+ep68['units'][2]['evidence']['text'])
        self.assertIn('大小事後來呢',m.check('fri',moved,CONTRACT)['missing'])
        one=m.check('fri','## 上週大小事開獎\n上週預告的事情結果已出來，應據此更新判斷與理由。',CONTRACT)
        self.assertIn('上週下週族群表態開獎',one['missing'])
        self.assertNotIn('大小事後來呢',one['missing'])
        self.assertNotIn('持倉',m.check('fri','## 持倉\n本週無交易，持倉不變。',CONTRACT)['missing'])
        self.assertEqual(m.check('fri',(ROOT/'podcast/tools/fixtures/fixed-units/ep68-r3.md').read_text(),CONTRACT)['units'][2]['evidence']['matched_by'],'paragraph_clues')

    def test_review_short_holdings_nested_heading_and_source_section(self):
        for body in ['這週沒有買賣。','持倉沒動。']:
            self.assertNotIn('持倉',m.check('fri','## 持倉\n'+body,CONTRACT)['missing'])
        result=m.check('fri','## 開獎與下週預判\n### 下週族群表態\n這段有具體判斷，保留下一週要驗證的條件。',CONTRACT)
        self.assertNotIn('下週族群表態',result['missing'])
        raw='## 來源備查\n不應算口播的表格和長段來源。\n### 參考\n仍是來源節的內容。\n## 持倉\n持倉沒動。'
        result=m.check('fri',raw,CONTRACT)
        self.assertNotIn('持倉',result['missing'])
        self.assertEqual(result['units'][-1]['evidence']['line'],6)
        for heading in ['外資持倉變化','投信持倉變化','法人持倉變化']:
            self.assertIn('持倉',m.check('fri','## '+heading+'\n這段描述法人動向，沒有本人交易依據。',CONTRACT)['missing'])
        for body in ['持倉段先跳過，之後補上。','TODO：這段之後再補上內容。','![持倉圖卡](holdings.png)','<img src="holdings.png" alt="持倉圖">']:
            self.assertIn('持倉',m.check('fri','## 持倉\n'+body,CONTRACT)['missing'])
        self.assertEqual(m.VERSION,'1.0.1')

    def test_packager_exports_only_committed_bytes_and_exact_source_sha(self):
        spec=importlib.util.spec_from_file_location('fixed_package',ROOT/'podcast/tools/package-fixed-units.py')
        pack=importlib.util.module_from_spec(spec);spec.loader.exec_module(pack)
        with tempfile.TemporaryDirectory() as tmp:
            repo=Path(tmp)/'repo';repo.mkdir()
            for name,relative in pack.SOURCES.items():
                p=repo/relative;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes((ROOT/relative).read_bytes())
            def git(*args):return subprocess.check_output(['git','-C',str(repo),*args],stderr=subprocess.DEVNULL,text=True).strip()
            git('init','-q');git('add','.');git('-c','user.name=fixture','-c','user.email=fixture@example.test','commit','-qm','fixture')
            with patch.object(pack,'ROOT',repo):
                out=Path(tmp)/'bundle';result=pack.package(out)
                self.assertEqual(result['source_commit'],git('rev-parse','HEAD'))
                manifest=json.loads((out/'bundle-manifest.json').read_bytes())
                for row in manifest['files']:
                    self.assertEqual((out/row['file_name']).read_bytes(),(repo/row['repo_path']).read_bytes())
                    self.assertEqual(hashlib.sha256((out/row['file_name']).read_bytes()).hexdigest(),row['sha256'])
                for line in (out/'SHA256SUMS').read_text().splitlines():
                    digest,name=line.split('  ',1);self.assertEqual(hashlib.sha256((out/name).read_bytes()).hexdigest(),digest)
                with self.assertRaises(FileExistsError):pack.package(out)
                (repo/pack.SOURCES['episode-types.json']).write_text('{}')
                with self.assertRaisesRegex(ValueError,'UNCOMMITTED_TOOL_SOURCE'):pack.package(Path(tmp)/'bad')
                self.assertFalse((Path(tmp)/'bad').exists())

    def test_authority_change_is_consumed_without_changing_the_tool(self):
        contract=json.loads(CONTRACT)
        contract['types']['wed']['fixed_units'].append({'id':'new','label':'測試新單元','heading_any_of':['新單元'],'paragraph_all_of':[]})
        self.assertIn('測試新單元',m.check('wed','',json.dumps(contract).encode())['missing'])


if __name__=='__main__':unittest.main()
