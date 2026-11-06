#!/usr/bin/env python3
import importlib.util
import json
from pathlib import Path
import subprocess
import unittest

ROOT=Path(__file__).resolve().parents[2]
TOOL=ROOT/'podcast/app-tools/check-fixed-units/check-fixed-units-v1.0.0.py'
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

    def test_named_sections_with_body_are_found_and_each_removal_warns(self):
        units=json.loads(CONTRACT)['types']['fri']['fixed_units']
        for missing in [None,*[u['id'] for u in units]]:
            raw='\n\n'.join('## '+u['label']+'\n這一段有正文，應保留具名依據、判斷和下一個驗證點。' for u in units if u['id']!=missing)
            result=m.check('fri',raw,CONTRACT)
            self.assertEqual(result['missing'],[u['label'] for u in units if u['id']==missing])

    def test_authority_change_is_consumed_without_changing_the_tool(self):
        contract=json.loads(CONTRACT)
        contract['types']['wed']['fixed_units'].append({'id':'new','label':'測試新單元','heading_any_of':['新單元'],'paragraph_all_of':[]})
        self.assertIn('測試新單元',m.check('wed','',json.dumps(contract).encode())['missing'])


if __name__=='__main__':unittest.main()
