#!/usr/bin/env python3
"""Tests for podcast/app-tools/ambush-picks/ambush-picks-v1.0.0.py (fake stocks only)."""
import csv
import hashlib
import importlib.util
import io
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / 'podcast/app-tools/ambush-picks/ambush-picks-v1.0.0.py'
SUMS = ROOT / 'podcast/app-tools/ambush-picks/SHA256SUMS'
PREV_DATE = '2026-12-18'
LAST_DATE = '2026-12-24'
WEEK_DAYS = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']
WINDOW_DAYS = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']

MARKET_HDR = [
    '代號', '名稱', '市場', '產業', f'{PREV_DATE}收盤', f'{LAST_DATE}收盤', '這週漲跌%',
    '屬於', '外資買賣超(張)', '投信買賣超(張)', '自營商買賣超(張)', '三大法人合計(張)',
    '外資每日(張)', '投信每日(張)', '備註',
]
EVENTS_HDR = ['日期', '代號', '名稱', '市場', '事件', '時間', '內容', '出處', '這週漲跌%', '屬於']
FIN_HDR = [
    '代號', '名稱', '市場', '2026年11月營收(千元)', '2025年11月營收(千元)', '11月營收年增%',
    '2026第三季營收(千元)', '2026第三季毛利率%', '2026第三季營益率%',
    '2025第三季營收(千元)', '2025第三季毛利率%', '2025第三季營益率%', '第三季營收年增%', '備註',
]
NEWS_HDR = ['發言日', '代號', '名稱', '市場', '主旨', '符合條款', '事實發生日', '說明（前 300 字）', '出處']


def make_csv_bytes(headers, rows):
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator='\n')
    w.writerow(headers)
    for r in rows:
        w.writerow(r)
    return buf.getvalue().encode('utf-8-sig')


def build_fixture(base_dir, *, market_rows=None, events_rows=None, fin_rows=None, news_rows=None, include_news=True):
    d = Path(base_dir) / 'data'
    d.mkdir(parents=True, exist_ok=True)
    if market_rows is None:
        market_rows = [
            ['9901', '甲測電', '上市', '測試電子', '100', '101.5', '1.50', '安靜', '120', '30', '-5', '145', '30 20 40 30', '5 10 5 10', '公司名冊寫「甲測舊名」'],
            ['9902', '乙測材', '上櫃', '測試電子', '23.6', '24.25', '2.75', '安靜', '-20', '10', '0', '-10', '-5 -5 -5 -5', '2 3 2 3', ''],
            ['9903', '丙測漲', '上市', '測試電子', '100', '103.01', '3.01', '動能', '10', '5', '0', '15', '1 2 3 4', '1 1 1 2', ''],
            ['9904', '丁測邊', '上市', '測試電子', '57', '58.71', '3.00', '安靜', '10', '0', '0', '10', '2 3 2 3', '0 0 0 0', ''],
            ['9905', '戊測微', '上市', '測試電子', '10000', '10300.01', '3.0001', '動能', '1', '0', '0', '1', '1 0 0 0', '0 0 0 0', ''],
            ['9906', '己測靜', '上市', '測試電子', '100', '97', '-3.00', '安靜', '0', '0', '0', '0', '0 0 0 0', '0 0 0 0', ''],
            ['9907', '庚測反', '上市', '測試電子', '100', '96.99', '-3.01', '反轉', '0', '0', '0', '0', '0 0 0 0', '0 0 0 0', ''],
            ['9908', '辛測金', '上市', '測試金融', '50', '50.5', '1.00', '安靜', '沒有', '沒有', '沒有', '沒有', '沒有', '沒有', '缺法人'],
            ['9909', '壬測停', '上市', '沒有', '80', '沒有', '沒有', '沒有', '沒有', '沒有', '沒有', '沒有', '沒有', '沒有', '一日無成交'],
            ['9910', '癸測無', '上市', '沒有', '40', '40.4', '1.00', '安靜', '沒有', '沒有', '沒有', '沒有', '沒有', '沒有', '無財報'],
        ]
    if events_rows is None:
        events_rows = [
            ['2026-12-30', '9902', '乙測材', '上櫃', '除權息', '09:00', '配息說明', 'https://example.test/ev2', '-1.50', '安靜'],
            ['2026-12-29', '9901', '甲測電', '上市', '法說會', '14:00', '線上法說', 'https://example.test/ev1', '1.50', '安靜'],
            ['2026-12-29', '9904', '丁測邊', '上市', '股東會', '10:00', '臨時股東會', 'https://example.test/ev4', '3.00', '安靜'],
        ]
    if fin_rows is None:
        fin_rows = [
            ['9901', '甲測電', '上市', '120000', '100000', '20.0', '350000', '28.5', '12.3', '300000', '25.0', '10.0', '16.7', ''],
            ['9902', '乙測材', '上櫃', '80000', '75000', '6.7', '220000', '18.2', '8.1', '210000', '17.0', '7.5', '4.8', ''],
            ['9904', '丁測邊', '上市', '50000', '50000', '0.0', '150000', '20.0', '9.0', '140000', '19.0', '8.5', '7.1', ''],
            ['9908', '辛測金', '上市', '90000', '85000', '5.9', '260000', '沒有', '35.2', '240000', '沒有', '33.0', '8.3', '金融業無毛利率'],
        ]
    if news_rows is None:
        news_rows = [
            ['2026-12-23', '9901', '甲測電', '上市', '測試公告', '第51款', '2026-12-23', '測試說明文字', 'https://example.test/news1'],
        ]
    files_meta = {}
    specs = [('market', '6-選股料-1-全市場.csv', MARKET_HDR, market_rows),
             ('events', '6-選股料-2-下週事件.csv', EVENTS_HDR, events_rows),
             ('financials', '6-選股料-3-財報.csv', FIN_HDR, fin_rows)]
    if include_news:
        specs.append(('news', '6-選股料-4-重大公告.csv', NEWS_HDR, news_rows))
    for key, fname, hdr, rows in specs:
        raw = make_csv_bytes(hdr, rows)
        (d / fname).write_bytes(raw)
        files_meta[key] = {'name': fname, 'sha256': hashlib.sha256(raw).hexdigest(), 'rows': len(rows)}
    meta = {
        'schema': 'ambush-data/v1',
        'prev_close_date': PREV_DATE,
        'last_close_date': LAST_DATE,
        'week_days': WEEK_DAYS,
        'window_days': WINDOW_DAYS,
        'generated_at': '2026-12-24T20:00:00+08:00',
        'files': files_meta,
        'sources': [{'欄位': '收盤', '網址': 'https://example.test/src', '資料日': LAST_DATE, '抓取時間': '2026-12-24T20:00:00+08:00'}],
    }
    (d / '6-選股料-0-資料說明.json').write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding='utf-8')
    return d


def valid_picks():
    return {
        '結果': '選股',
        '誰選的': '寫稿對話',
        '模型': 'test-model',
        '本人說好': '還沒',
        '空手原因': '',
        '候選池': [
            {'代號': '9901', '怎麼找到的': '下週有法說或公告', '完整研究過': '是', '原因': '法說|重點\n待驗證'},
            {'代號': '9902', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '同業比較候補'},
        ],
        '入選': [
            {
                '代號': '9901',
                '入選理由': '測試理由一',
                '下週催化': '線上法說會說明第四季展望',
                '催化日期': '2026-12-29',
                '催化出處': 'https://example.test/ev1',
                '和同業比': '比 9902 毛利率高',
                '失效條件': '法說下修全年展望',
            },
        ],
    }


def run_tool(args, cwd):
    return subprocess.run(['python3', '-I', str(TOOL), *args], cwd=str(cwd), capture_output=True, text=True)


class AmbushPicksTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.empty = self.root / 'empty'
        self.empty.mkdir()
        self.data = build_fixture(self.root)

    def tearDown(self):
        self.tmp.cleanup()

    def write_picks(self, obj, name='picks.json'):
        p = self.root / name
        p.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding='utf-8')
        return p

    def test_static_line_count_and_sha256sums(self):
        lines = TOOL.read_text(encoding='utf-8').splitlines()
        self.assertLessEqual(len(lines), 500)
        for line in SUMS.read_text(encoding='utf-8').splitlines():
            digest, fname = line.split('  ', 1)
            actual = hashlib.sha256((SUMS.parent / fname).read_bytes()).hexdigest()
            self.assertEqual(actual, digest, fname)

    def test_six_error_cases_exit_1_and_write_nothing(self):
        cases = [
            ('bad_code', lambda p: p['入選'][0].update({'代號': '9999'}), 'IDENTITY'),
            ('over_3pct', lambda p: (p['候選池'][0].update({'代號': '9903'}), p['入選'][0].update({'代號': '9903'})), 'PRICE'),
            ('date_out', lambda p: p['入選'][0].update({'催化日期': '2027-01-05'}), 'CATALYST'),
            ('one_pool_path', lambda p: p['候選池'][1].update({'怎麼找到的': '下週有法說或公告'}), 'POOL'),
            ('missing_url', lambda p: p['入選'][0].update({'催化出處': ''}), 'CATALYST'),
            ('empty_no_reason', lambda p: p.update({'結果': '空手', '入選': [], '空手原因': ''}), 'COUNT'),
        ]
        for label, mutate, code in cases:
            with self.subTest(label=label):
                picks = valid_picks()
                mutate(picks)
                pp = self.write_picks(picks, f'{label}.json')
                out = self.root / f'out-{label}'
                r = run_tool(['寫出', '--data', str(self.data), '--picks', str(pp), '--out', str(out)], self.empty)
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.assertIn(f'[{code}]', r.stdout)
                self.assertIn('欄位：', r.stdout)
                self.assertIn('寫了：', r.stdout)
                self.assertIn('應該：', r.stdout)
                self.assertFalse(out.exists())

    def test_price_boundaries_and_otc(self):
        # 57 -> 58.71 is exact 3.00% -> passes
        p = valid_picks()
        p['候選池'][0]['代號'] = '9904'
        p['入選'][0].update({'代號': '9904', '催化日期': '2026-12-29'})
        r = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p, 'b300.json')), '--json'], self.empty)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        data = json.loads(r.stdout)
        self.assertEqual(data['tool_version'], '1.0.0')
        self.assertEqual(data['data']['last_close_date'], LAST_DATE)
        self.assertEqual(data['data']['manifest_sha256'], hashlib.sha256((self.data / '6-選股料-0-資料說明.json').read_bytes()).hexdigest())
        self.assertEqual(data['record']['picks'][0]['week_change_pct'], 3.0)
        self.assertEqual(data['record']['picks'][0]['price_lane'], '安靜')

        # 3.01% fails
        p2 = valid_picks()
        p2['候選池'][0]['代號'] = '9903'
        p2['入選'][0]['代號'] = '9903'
        r2 = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p2, 'b301.json'))], self.empty)
        self.assertEqual(r2.returncode, 1)
        self.assertIn('3.0100%', r2.stdout)

        # 3.0001% fails (unrounded!)
        p3 = valid_picks()
        p3['候選池'][0]['代號'] = '9905'
        p3['入選'][0]['代號'] = '9905'
        r3 = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p3, 'b30001.json'))], self.empty)
        self.assertEqual(r3.returncode, 1)
        self.assertIn('3.0001%', r3.stdout)

        # -3.00% is 安靜, -3.01% is 反轉, 上櫃 works
        p4 = valid_picks()
        p4['候選池'] = [
            {'代號': '9906', '怎麼找到的': '下週有法說或公告', '完整研究過': '是', '原因': '測試'},
            {'代號': '9907', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '測試'},
            {'代號': '9902', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '測試'},
        ]
        p4['入選'] = [
            {**p4['入選'][0], '代號': '9906'},
            {**p4['入選'][0], '代號': '9907'},
        ]
        r4 = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p4, 'neg.json')), '--json'], self.empty)
        self.assertEqual(r4.returncode, 0, r4.stdout + r4.stderr)
        recs = json.loads(r4.stdout)['record']['picks']
        self.assertEqual(recs[0]['price_lane'], '安靜')
        self.assertEqual(recs[1]['price_lane'], '反轉')

        # 上櫃 two-pick write
        p5 = valid_picks()
        p5['入選'].append({
            '代號': '9902', '入選理由': '上櫃測試', '下週催化': '除權息', '催化日期': '2026-12-30',
            '催化出處': 'https://example.test/ev2', '和同業比': '比 9901 便宜', '失效條件': '貼息',
        })
        out = self.root / 'out-two'
        r5 = run_tool(['寫出', '--data', str(self.data), '--picks', str(self.write_picks(p5, 'two.json')), '--out', str(out)], self.empty)
        self.assertEqual(r5.returncode, 0, r5.stdout + r5.stderr)
        card = json.loads((out / '偷偷埋伏-圖卡.json').read_text(encoding='utf-8'))
        self.assertEqual(len(card), 2)
        self.assertEqual(card[1]['code'], '9902')
        self.assertEqual(card[1]['chg'], 2.7542)
        self.assertEqual(card[1]['f'], [-5, -5, -5, -5])

        # JSON schema round-trip preserves 4dp week_change_pct and exact English record keys
        r5_j = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.root / 'two.json'), '--json'], self.empty)
        r5_m = run_tool(['檢查', '--data', str(self.data), '--review', str(out / '偷偷埋伏.md'), '--json'], self.empty)
        self.assertEqual(r5_j.returncode, 0)
        self.assertEqual(r5_m.returncode, 0, r5_m.stdout + r5_m.stderr)
        jr = json.loads(r5_j.stdout)['record']
        mr = json.loads(r5_m.stdout)['record']
        self.assertEqual(jr, mr)
        self.assertEqual(jr['result'], '選股')
        self.assertEqual(jr['picked_by'], '寫稿對話')
        self.assertEqual(jr['model'], 'test-model')
        self.assertIsNone(jr['owner_ok_at'])
        self.assertIsNone(jr['cash_reason'])
        self.assertEqual(jr['pool'][1]['fully_researched'], True)
        self.assertEqual(jr['pool'][1]['week_change_pct'], 2.7542)
        self.assertEqual(jr['picks'][1]['prev_close_date'], PREV_DATE)
        self.assertEqual(jr['picks'][1]['prev_close'], 23.6)
        self.assertEqual(jr['picks'][1]['last_close_date'], LAST_DATE)
        self.assertEqual(jr['picks'][1]['last_close'], 24.25)
        self.assertEqual(jr['picks'][1]['week_change_pct'], 2.7542)

    def test_round_trip_parity_escape_and_approval_flow(self):
        p = valid_picks()
        pp = self.write_picks(p)
        out = self.root / 'out-rt'
        r_j = run_tool(['檢查', '--data', str(self.data), '--picks', str(pp), '--json'], self.empty)
        self.assertEqual(r_j.returncode, 0, r_j.stderr)
        j_obj = json.loads(r_j.stdout)

        rw = run_tool(['寫出', '--data', str(self.data), '--picks', str(pp), '--out', str(out)], self.empty)
        self.assertEqual(rw.returncode, 0, rw.stdout + rw.stderr)
        self.assertIn('本人說好以後，把時間填進 picks.json，換一個新的 --out 資料夾再跑一次寫出', rw.stdout)
        self.assertEqual(rw.stdout.splitlines()[-1].startswith('沒核對：'), True)
        self.assertEqual(rw.stdout.count('沒核對：'), 1)
        md_path = out / '偷偷埋伏.md'
        self.assertIn('本人說好：還沒', md_path.read_text(encoding='utf-8'))
        self.assertIn('法說\\|重點\\n待驗證', md_path.read_text(encoding='utf-8'))

        # Re-read written md must match record identically
        r_m = run_tool(['檢查', '--data', str(self.data), '--review', str(md_path), '--json'], self.empty)
        self.assertEqual(r_m.returncode, 0, r_m.stdout + r_m.stderr)
        m_obj = json.loads(r_m.stdout)
        self.assertEqual(m_obj['record'], j_obj['record'])

        # Full-width/half-width colon (replace EVERY ： with :), bold, thousands commas, +/-, no %
        md_alt = md_path.read_text(encoding='utf-8').replace('：', ':')
        md_alt = md_alt.replace('- 代號:9901', '- **代號**: **9901**')
        md_alt = md_alt.replace('- 這週漲跌:1.50%', '- 這週漲跌:+1.50')
        md_alt = md_alt.replace('營收 350,000千元', '營收 350000千元')
        alt_p = self.root / 'alt.md'
        alt_p.write_text(md_alt, encoding='utf-8')
        r_alt = run_tool(['檢查', '--data', str(self.data), '--review', str(alt_p), '--json'], self.empty)
        self.assertEqual(r_alt.returncode, 0, r_alt.stdout + r_alt.stderr)
        self.assertEqual(json.loads(r_alt.stdout)['record'], j_obj['record'])

        # Non-overwrite hints to use a new --out directory
        rw2 = run_tool(['寫出', '--data', str(self.data), '--picks', str(pp), '--out', str(out)], self.empty)
        self.assertEqual(rw2.returncode, 2)
        self.assertIn('換一個新的 --out 資料夾', rw2.stderr)
        self.assertIn('換一個新的 --out 資料夾', rw.stdout)

        # Approval timestamp validation
        p_bad = valid_picks(); p_bad['本人說好'] = '2026-13-45 99:00'
        self.assertEqual(run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p_bad, 'badts.json'))], self.empty).returncode, 1)
        p_ok = valid_picks(); p_ok['本人說好'] = '2026-12-25 09:10'
        r_ok = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p_ok, 'okts.json')), '--json'], self.empty)
        self.assertEqual(r_ok.returncode, 0)
        self.assertEqual(json.loads(r_ok.stdout)['record']['owner_ok_at'], '2026-12-25 09:10')

    def test_empty_hand_ok_and_strict_review_errors(self):
        p = valid_picks()
        p.update({'結果': '空手', '入選': [], '空手原因': '本週無合適低位階標的'})
        out = self.root / 'out-empty'
        r = run_tool(['寫出', '--data', str(self.data), '--picks', str(self.write_picks(p, 'empty.json')), '--out', str(out)], self.empty)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(json.loads((out / '偷偷埋伏-圖卡.json').read_text(encoding='utf-8')), [])
        self.assertIn('圖卡那格要寫空手', r.stdout)

        # Missing field, duplicate field, duplicate heading in review.md
        md_good = (out / '偷偷埋伏.md').read_text(encoding='utf-8')
        for label, bad in [
            ('missing_field', md_good.replace('- 空手原因：本週無合適低位階標的\n', '')),
            ('dup_field', md_good.replace('- 結果：空手', '- 結果：空手\n- 結果：空手')),
            ('dup_heading', md_good + '\n' + md_good),
            ('dup_sub', md_good + '\n### 候選池\n\n| 代號 | 名稱 |\n| --- | --- |\n'),
        ]:
            with self.subTest(label=label):
                bp = self.root / f'{label}.md'
                bp.write_text(bad, encoding='utf-8')
                rb = run_tool(['檢查', '--data', str(self.data), '--review', str(bp)], self.empty)
                self.assertEqual(rb.returncode, 1, rb.stdout + rb.stderr)

    def test_catalyst_and_script_consistency(self):
        p = valid_picks()
        p['入選'][0]['催化日期'] = '2026-12-31'  # valid window day, not in events.csv
        pp = self.write_picks(p, 'unv_cat.json')
        r = run_tool(['檢查', '--data', str(self.data), '--picks', str(pp)], self.empty)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('料裡沒有、沒核對', r.stdout.splitlines()[-1])
        self.assertIn('料裡這檔下週的事件是 12-29 法說會', r.stdout.splitlines()[-1])
        self.assertIn('還沒核對口播稿', r.stdout.splitlines()[-1])

        # Stock with no next-week events says 沒有
        p_noev = valid_picks()
        p_noev['候選池'][0]['代號'] = '9908'
        p_noev['入選'][0].update({'代號': '9908', '催化日期': '2026-12-31'})
        r_noev = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p_noev, 'noev.json'))], self.empty)
        self.assertEqual(r_noev.returncode, 0, r_noev.stdout + r_noev.stderr)
        self.assertIn('料裡這檔下週的事件是 沒有', r_noev.stdout.splitlines()[-1])

        script = self.root / 'script.md'
        script.write_text('今天聊甲測電的下週法說會。', encoding='utf-8')
        p2 = valid_picks()
        r2 = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p2)), '--script', str(script)], self.empty)
        self.assertEqual(r2.returncode, 0)
        self.assertIn('對得上', r2.stdout)
        self.assertIn('CONSISTENCY：過', r2.stdout)

        script.write_text('今天沒提到任何股票名稱。', encoding='utf-8')
        r3 = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p2)), '--script', str(script)], self.empty)
        self.assertEqual(r3.returncode, 1)
        self.assertIn('[CONSISTENCY]', r3.stdout)

    def test_data_integrity_and_optional_news(self):
        # 1-byte tampered CSV -> exit 2
        d1 = build_fixture(self.root / 'c1')
        f = d1 / '6-選股料-1-全市場.csv'
        f.write_bytes(f.read_bytes() + b' ')
        self.assertEqual(run_tool(['檢查', '--data', str(d1), '--picks', str(self.write_picks(valid_picks()))], self.empty).returncode, 2)

        # Missing required CSV -> exit 2; with --json also prints JSON (code DATA)
        d2 = build_fixture(self.root / 'c2')
        (d2 / '6-選股料-2-下週事件.csv').unlink()
        r2j = run_tool(['檢查', '--data', str(d2), '--picks', str(self.write_picks(valid_picks())), '--json'], self.empty)
        self.assertEqual(r2j.returncode, 2)
        self.assertIn('錯誤：', r2j.stderr)
        err_obj = json.loads(r2j.stdout)
        self.assertEqual(err_obj['ok'], False)
        self.assertEqual(err_obj['tool_version'], '1.0.0')
        self.assertEqual(err_obj['errors'][0]['code'], 'DATA')
        self.assertEqual(err_obj['errors'][0]['field'], '料')
        self.assertEqual(err_obj['unverified'], [])
        self.assertIsNone(err_obj['record'])

        # Row count mismatch even with matching sha256 -> exit 2
        d3 = build_fixture(self.root / 'c3')
        evp = d3 / '6-選股料-2-下週事件.csv'
        ev_lines = evp.read_bytes().splitlines(keepends=True)[:-1]
        raw = b''.join(ev_lines)
        evp.write_bytes(raw)
        mp = d3 / '6-選股料-0-資料說明.json'
        meta = json.loads(mp.read_text(encoding='utf-8'))
        meta['files']['events']['sha256'] = hashlib.sha256(raw).hexdigest()
        mp.write_text(json.dumps(meta, ensure_ascii=False), encoding='utf-8')
        self.assertEqual(run_tool(['檢查', '--data', str(d3), '--picks', str(self.write_picks(valid_picks()))], self.empty).returncode, 2)

        # Missing optional news -> exit 0 with reminder
        d4 = build_fixture(self.root / 'c4', include_news=False)
        r4 = run_tool(['檢查', '--data', str(d4), '--picks', str(self.write_picks(valid_picks()))], self.empty)
        self.assertEqual(r4.returncode, 0, r4.stdout + r4.stderr)
        self.assertIn('缺少重大公告檔', r4.stdout)

    def test_missing_values_never_coerced_to_zero(self):
        # Financial stock lacking gross margin + missing institutional flows
        p = valid_picks()
        p['候選池'][0]['代號'] = '9908'
        p['入選'][0]['代號'] = '9908'
        out = self.root / 'out-fin'
        r = run_tool(['寫出', '--data', str(self.data), '--picks', str(self.write_picks(p, 'fin.json')), '--out', str(out)], self.empty)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        md = (out / '偷偷埋伏.md').read_text(encoding='utf-8')
        self.assertIn('毛利率 沒有', md)
        card = json.loads((out / '偷偷埋伏-圖卡.json').read_text(encoding='utf-8'))[0]
        self.assertIsNone(card['f_week'])
        self.assertIsNone(card['t_week'])
        self.assertEqual(card['f'], [])
        self.assertEqual(card['t'], [])

        # Missing financials -> 缺件：料裡沒有
        p2 = valid_picks()
        p2['候選池'][0]['代號'] = '9910'
        p2['入選'][0]['代號'] = '9910'
        r2 = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p2, 'nofin.json')), '--json'], self.empty)
        self.assertEqual(r2.returncode, 0, r2.stdout + r2.stderr)
        self.assertEqual(json.loads(r2.stdout)['record']['picks'][0]['latest_quarter'], '缺件：料裡沒有')

        # Missing one day's close -> PRICE error saying 沒有
        p3 = valid_picks()
        p3['候選池'][0]['代號'] = '9909'
        p3['入選'][0]['代號'] = '9909'
        r3 = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p3, 'noclose.json'))], self.empty)
        self.assertEqual(r3.returncode, 1)
        self.assertIn('[PRICE]', r3.stdout)
        self.assertIn('沒有', r3.stdout)

    def test_three_simultaneous_errors_all_reported(self):
        p = valid_picks()
        p['入選'][0].update({'催化日期': '2027-01-09', '催化出處': 'not-a-url', '入選理由': ''})
        r = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p, 'three.json')), '--json'], self.empty)
        self.assertEqual(r.returncode, 1)
        self.assertGreaterEqual(len(json.loads(r.stdout)['errors']), 3)

    def test_lookup_events_name_missing_and_pagination(self):
        # Lookup by code and by name
        r = run_tool(['查', '--data', str(self.data), '9901', '乙測材'], self.empty)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('產業是官方大分類，不等於同一條供應鏈', r.stdout)
        self.assertIn('法人買賣超只能用來剔除，不能當選股理由', r.stdout)
        self.assertIn('甲測電', r.stdout)
        self.assertIn('2026第三季毛利率%：28.5', r.stdout)
        self.assertIn('乙測材', r.stdout)
        # Peer lines append % to numeric YoY / margins
        self.assertIn('季年增 4.8% | 毛利 18.2% | 去年毛利 17.0% | 月年增 6.7%', r.stdout)

        # Lookup by registry alias recorded in 備註
        ra = run_tool(['查', '--data', str(self.data), '甲測舊名'], self.empty)
        self.assertEqual(ra.returncode, 0, ra.stderr)
        self.assertIn('=== 9901 甲測電（上市）===', ra.stdout)

        # 產業 = 沒有 -> says 官方沒有分類 and does not pair with another unclassified stock
        rn = run_tool(['查', '--data', str(self.data), '9910'], self.empty)
        self.assertEqual(rn.returncode, 0, rn.stderr)
        self.assertIn('官方沒有分類', rn.stdout)
        self.assertNotIn('9909', rn.stdout)

        # Not found suggests close matches
        r2 = run_tool(['查', '--data', str(self.data), '甲測'], self.empty)
        self.assertEqual(r2.returncode, 0)
        self.assertIn('料裡沒有：甲測', r2.stdout)
        self.assertIn('9901', r2.stdout)

        # Events sorted by (date, code)
        r3 = run_tool(['查', '--data', str(self.data), '--事件'], self.empty)
        self.assertEqual(r3.returncode, 0)
        ev_lines = r3.stdout.splitlines()[1:]
        keys = [(ln.split(' | ')[0], ln.split(' | ')[1]) for ln in ev_lines]
        self.assertEqual(keys, sorted(keys))

        # >40 peers pagination
        many = [[f'9{i:03d}', f'測{i:02d}', '上市', '大產業', '100', '101', '1.00', '安靜', '0', '0', '0', '0', '0 0 0 0', '0 0 0 0', ''] for i in range(1, 46)]
        dm = build_fixture(self.root / 'many', market_rows=many)
        r4 = run_tool(['查', '--data', str(dm), '9001'], self.empty)
        self.assertEqual(r4.returncode, 0)
        self.assertIn('還有 4 家，用 --全部 看完', r4.stdout)
        r5 = run_tool(['查', '--data', str(dm), '9001', '--全部'], self.empty)
        self.assertEqual(r5.returncode, 0)
        self.assertIn('9045', r5.stdout)
        self.assertNotIn('用 --全部 看完', r5.stdout)

    def test_fix2_reviewer_round1_items(self):
        # 1a. Multiline bullet with "- " and "### " flattens cleanly without losing words or breaking round-trip
        p = valid_picks()
        p['入選'][0]['入選理由'] = '第一行\n- 市場：擴大\n### 小標\n第二行   多空白'
        p['入選'][0]['和同業比'] = '**重點**在需求**變好**'  # Item 3: inner bold preserved
        pp = self.write_picks(p, 'multiline.json')
        out = self.root / 'out-ml'
        rw = run_tool(['寫出', '--data', str(self.data), '--picks', str(pp), '--out', str(out)], self.empty)
        self.assertEqual(rw.returncode, 0, rw.stdout + rw.stderr)
        rj = run_tool(['檢查', '--data', str(self.data), '--picks', str(pp), '--json'], self.empty)
        rm = run_tool(['檢查', '--data', str(self.data), '--review', str(out / '偷偷埋伏.md'), '--json'], self.empty)
        self.assertEqual(rj.returncode, 0)
        self.assertEqual(rm.returncode, 0, rm.stdout + rm.stderr)
        jr, mr = json.loads(rj.stdout)['record'], json.loads(rm.stdout)['record']
        self.assertEqual(jr, mr)
        self.assertEqual(jr['picks'][0]['reason'], '第一行 市場：擴大 小標 第二行 多空白')
        self.assertEqual(jr['picks'][0]['peer_comparison'], '**重點**在需求**變好**')

        # 1b. In-memory self-check blocks writing any file when rendered md drifts from record
        spec = importlib.util.spec_from_file_location('ambush_mod', TOOL)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        bad_out = self.root / 'out-selfcheck-fail'
        orig_render = mod.render_md
        def corrupt_render(rec, data):
            return orig_render(rec, data).replace('第一行 市場：擴大 小標 第二行 多空白', '第一行')
        with patch.object(mod, 'render_md', corrupt_render), patch('sys.stdout', new_callable=io.StringIO) as buf:
            rc = mod.main(['寫出', '--data', str(self.data), '--picks', str(pp), '--out', str(bad_out)])
        self.assertEqual(rc, 1)
        self.assertIn('ROUNDTRIP', buf.getvalue())
        self.assertIn('picks[0].reason', buf.getvalue())
        self.assertFalse(bad_out.exists())

        # 2. README has both 選股 and 空手 examples & allowed routes; missing picks.json prints blank template
        readme = (ROOT / 'podcast/app-tools/ambush-picks/README.md').read_text(encoding='utf-8')
        self.assertIn('"結果": "選股"', readme)
        self.assertIn('"結果": "空手"', readme)
        self.assertIn('下週有法說或公告', readme)
        self.assertIn('同一條供應鏈', readme)
        rmiss = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.root / 'nonexistent.json')], self.empty)
        self.assertEqual(rmiss.returncode, 2)
        self.assertIn('"結果": "選股"', rmiss.stderr)
        self.assertIn('"候選池"', rmiss.stderr)

        # 6. Entire section wrapped in ``` gives explicit fence hint
        fenced = self.root / 'fenced.md'
        fenced.write_text('```markdown\n' + (out / '偷偷埋伏.md').read_text(encoding='utf-8') + '```\n', encoding='utf-8')
        rf = run_tool(['檢查', '--data', str(self.data), '--review', str(fenced)], self.empty)
        self.assertEqual(rf.returncode, 1)
        self.assertIn('如果包在 ``` 裡，請把 ``` 拿掉', rf.stdout)

        # 7a. Unknown pick code marks PRICE and CATALYST as 沒核對 (not 過)
        p_unk = valid_picks()
        p_unk['入選'][0]['代號'] = '9999'
        ru = run_tool(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p_unk, 'unk.json')), '--json'], self.empty)
        self.assertEqual(ru.returncode, 1)
        u_checks = json.loads(ru.stdout)['checks']
        self.assertEqual(u_checks['IDENTITY'], '錯')
        self.assertEqual(u_checks['PRICE'], '沒核對')
        self.assertEqual(u_checks['CATALYST'], '沒核對')

        # 7b. Empty official fields in review.md are errors
        md_base = (out / '偷偷埋伏.md').read_text(encoding='utf-8')
        for label, old, new in [
            ('blank_name', '- 名稱：甲測電', '- 名稱：'),
            ('blank_prev', '- 12/18 收盤：100', '- 12/18 收盤：'),
            ('blank_q', '- 這一期數字：2026第三季：營收 350,000千元、毛利率 28.5%、營益率 12.3%', '- 這一期數字：'),
        ]:
            with self.subTest(label=label):
                bp = self.root / f'{label}.md'
                bp.write_text(md_base.replace(old, new), encoding='utf-8')
                rb = run_tool(['檢查', '--data', str(self.data), '--review', str(bp)], self.empty)
                self.assertEqual(rb.returncode, 1, rb.stdout + rb.stderr)
                self.assertIn('[FORMAT]', rb.stdout)

        # 8. Extra commentary after official quarterly string is allowed; record keeps official string; changed digit fails
        md_extra = md_base.replace(
            '- 這一期數字：2026第三季：營收 350,000千元、毛利率 28.5%、營益率 12.3%',
            '- 這一期數字:2026第三季:營收 350000千元、毛利率 28.5%、營益率 12.3%（年增 16.7%）',
        )
        ep = self.root / 'extra_fin.md'
        ep.write_text(md_extra, encoding='utf-8')
        re_ok = run_tool(['檢查', '--data', str(self.data), '--review', str(ep), '--json'], self.empty)
        self.assertEqual(re_ok.returncode, 0, re_ok.stdout + re_ok.stderr)
        self.assertEqual(
            json.loads(re_ok.stdout)['record']['picks'][0]['latest_quarter'],
            '2026第三季：營收 350,000千元、毛利率 28.5%、營益率 12.3%',
        )
        md_bad_fin = md_base.replace('營收 350,000千元', '營收 999,000千元')
        bfp = self.root / 'bad_fin.md'
        bfp.write_text(md_bad_fin, encoding='utf-8')
        re_bad = run_tool(['檢查', '--data', str(self.data), '--review', str(bfp)], self.empty)
        self.assertEqual(re_bad.returncode, 1)
        self.assertIn('[IDENTITY]', re_bad.stdout)

    def test_packager_exports_only_committed_bytes_and_exact_source_sha(self):
        import importlib.util
        from unittest.mock import patch
        spec = importlib.util.spec_from_file_location('ambush_package', ROOT / 'podcast/tools/package-ambush-picks.py')
        pack = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(pack)
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / 'repo'
            repo.mkdir()
            for _, relative in pack.SOURCES.items():
                p = repo / relative
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes((ROOT / relative).read_bytes())

            def git(*args):
                return subprocess.check_output(['git', '-C', str(repo), *args], stderr=subprocess.DEVNULL, text=True).strip()

            git('init', '-q')
            git('add', '.')
            git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'fixture')
            with patch.object(pack, 'ROOT', repo):
                out = Path(tmp) / 'bundle'
                result = pack.package(out)
                self.assertEqual(result['source_commit'], git('rev-parse', 'HEAD'))
                manifest = json.loads((out / 'bundle-manifest.json').read_bytes())
                self.assertEqual(manifest['schema'], 'ambush-picks-bundle/v1')
                self.assertEqual(manifest['target_dir'], 'dev-channel/tools/ambush-picks')
                for row in manifest['files']:
                    self.assertEqual((out / row['file_name']).read_bytes(), (repo / row['repo_path']).read_bytes())
                    self.assertEqual(hashlib.sha256((out / row['file_name']).read_bytes()).hexdigest(), row['sha256'])
                for line in (out / 'SHA256SUMS').read_text().splitlines():
                    digest, name = line.split('  ', 1)
                    self.assertEqual(hashlib.sha256((out / name).read_bytes()).hexdigest(), digest)
                with self.assertRaises(FileExistsError):
                    pack.package(out)
                (repo / pack.SOURCES['README.md']).write_text('dirty')
                with self.assertRaisesRegex(ValueError, 'UNCOMMITTED_TOOL_SOURCE'):
                    pack.package(Path(tmp) / 'bad')
                self.assertFalse((Path(tmp) / 'bad').exists())


TOOL_V101 = ROOT / 'podcast/app-tools/ambush-picks/ambush-picks-v1.0.1.py'
LIGHT_M = ['產業', f'{PREV_DATE}收盤', f'{LAST_DATE}收盤', '這週漲跌%', '屬於', '外資買賣超(張)', '投信買賣超(張)', '外資每日(張)', '投信每日(張)', '備註']
LIGHT_F = ['11月營收年增%', '2026第三季營收(千元)', '2026第三季毛利率%', '2026第三季營益率%', '2025第三季營收(千元)', '2025第三季毛利率%', '2025第三季營益率%', '第三季營收年增%']
LIGHT_E = ['日期', '代號', '名稱', '市場', '事件', '時間', '內容', '出處']


def run_tool_v101(args, cwd):
    return subprocess.run(
        ['python3', '-I', str(TOOL_V101), *args],
        cwd=str(cwd), capture_output=True, text=True, encoding='utf-8',
    )


def add_light_file(data_dir):
    def rd(n):
        with (data_dir / n).open(encoding='utf-8-sig') as f:
            return list(csv.DictReader(f))
    mk = {r['代號']: r for r in rd('6-選股料-1-全市場.csv')}
    ev = rd('6-選股料-2-下週事件.csv')
    fi = {r['代號']: r for r in rd('6-選股料-3-財報.csv')}
    rows = []
    for e in ev:
        m = mk[e['代號']]
        f = fi.get(e['代號'], {})
        rows.append([e[k] for k in LIGHT_E] + [m[k] for k in LIGHT_M] + [f.get(k, '沒有') for k in LIGHT_F] + [f.get('備註', '沒有')])
    raw = make_csv_bytes(LIGHT_E + LIGHT_M + LIGHT_F + ['財報備註'], rows)
    name = '6-選股料-5-備用輕量.csv'
    (data_dir / name).write_bytes(raw)
    mp = data_dir / '6-選股料-0-資料說明.json'
    meta = json.loads(mp.read_text(encoding='utf-8'))
    meta['files']['light'] = {'name': name, 'sha256': hashlib.sha256(raw).hexdigest(), 'rows': len(rows)}
    mp.write_text(json.dumps(meta, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return name


class AmbushPicksV101Test(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.data = build_fixture(self.root / 'full')
        add_light_file(self.data)
        self.empty = self.root / 'empty'
        self.empty.mkdir()

    def write_picks(self, obj, name='picks.json'):
        p = self.root / name
        p.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding='utf-8')
        return p

    def test_v101_sha256_and_full_parity_with_v100(self):
        self.assertEqual(
            hashlib.sha256(TOOL.read_bytes()).hexdigest(),
            'e50a9f46642789cf3689d72bdf750fa8de181a05534d384f7766465861f0fec9',
        )
        pp = self.write_picks(valid_picks())
        out0, out1 = self.root / 'out0', self.root / 'out1'
        r0 = run_tool(['寫出', '--data', str(self.data), '--picks', str(pp), '--out', str(out0)], self.empty)
        r1 = run_tool_v101(['寫出', '--data', str(self.data), '--picks', str(pp), '--out', str(out1)], self.empty)
        self.assertEqual((r0.returncode, r1.returncode), (0, 0), r1.stdout + r1.stderr)
        for fn in ('偷偷埋伏.md', '偷偷埋伏-圖卡.json'):
            self.assertEqual((out0 / fn).read_bytes(), (out1 / fn).read_bytes())
        j0 = json.loads(run_tool(['檢查', '--data', str(self.data), '--picks', str(pp), '--json'], self.empty).stdout)
        j1 = json.loads(run_tool_v101(['檢查', '--data', str(self.data), '--picks', str(pp), '--json'], self.empty).stdout)
        self.assertEqual(j0['record'], j1['record'])
        self.assertTrue(j1['full_data'])
        self.assertEqual(j1['missing'], [])
        self.assertEqual(j1['self_reported'], [])

    def test_light_only_matches_full_and_handles_missing_pool_and_pick(self):
        import shutil
        light_dir = self.root / 'light-only'
        light_dir.mkdir()
        for fn in ('6-選股料-0-資料說明.json', '6-選股料-5-備用輕量.csv'):
            shutil.copy2(self.data / fn, light_dir / fn)

        # Case 1: 9901 is in light, 9906 is NOT in light -> missing 3 fields => DATA error, exit 1, no output
        p_miss = valid_picks()
        p_miss['候選池'][1] = {'代號': '9906', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '供應鏈對照'}
        out_bad = self.root / 'out-bad'
        rb = run_tool_v101(['寫出', '--data', str(light_dir), '--picks', str(self.write_picks(p_miss, 'miss.json')), '--out', str(out_bad)], self.empty)
        self.assertEqual(rb.returncode, 1, rb.stdout + rb.stderr)
        self.assertIn('[DATA]', rb.stdout)
        self.assertIn('6-選股料-1-全市場.csv', rb.stdout)
        self.assertFalse(out_bad.exists())

        # Case 2: self-report pool #2 (9906) -> pass, unverified, self_reported=['9906']; 9901 matches full md/card/record
        p_ok = valid_picks()
        p_ok['候選池'][1] = {
            '代號': '9906', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '供應鏈對照',
            '名稱': '己測靜', '市場': '上市', '這週漲跌': '-3.00%',
        }
        full_out = self.root / 'full-out'
        light_out = self.root / 'light-out'
        self.assertEqual(run_tool(['寫出', '--data', str(self.data), '--picks', str(self.write_picks(p_ok, 'ok.json')), '--out', str(full_out)], self.empty).returncode, 0)
        rl = run_tool_v101(['寫出', '--data', str(light_dir), '--picks', str(self.root / 'ok.json'), '--out', str(light_out)], self.empty)
        self.assertEqual(rl.returncode, 0, rl.stdout + rl.stderr)
        self.assertIn('這次沒有：', rl.stdout)
        for fn in ('偷偷埋伏.md', '偷偷埋伏-圖卡.json'):
            self.assertEqual((full_out / fn).read_bytes(), (light_out / fn).read_bytes())
        jf = json.loads(run_tool(['檢查', '--data', str(self.data), '--picks', str(self.root / 'ok.json'), '--json'], self.empty).stdout)
        jl = json.loads(run_tool_v101(['檢查', '--data', str(light_dir), '--picks', str(self.root / 'ok.json'), '--json'], self.empty).stdout)
        self.assertEqual(jf['record'], jl['record'])
        self.assertFalse(jl['full_data'])
        self.assertEqual(jl['self_reported'], ['9906'])
        self.assertIn('6-選股料-1-全市場.csv', jl['missing'])

        # Case 3: self-reported pick (9906) not in light -> null/[] card flows + reminder; +3.01% blocked
        p_sr = valid_picks()
        p_sr['候選池'][1].update({'代號': '9906', '名稱': '己測靜', '市場': '上市', '這週漲跌': '-3.00%'})
        p_sr['入選'][0] = {
            '代號': '9906', '名稱': '己測靜', '市場': '上市', '上週收盤': '100', '這週收盤': '97',
            '入選理由': '供應鏈受惠', '下週催化': '新品說明', '催化日期': '2026-12-29',
            '催化出處': 'https://example.test/9906', '和同業比': '毛利穩定', '失效條件': '出貨遞延',
        }
        out_sr = self.root / 'out-sr'
        rsr = run_tool_v101(['寫出', '--data', str(light_dir), '--picks', str(self.write_picks(p_sr, 'sr.json')), '--out', str(out_sr)], self.empty)
        self.assertEqual(rsr.returncode, 0, rsr.stdout + rsr.stderr)
        self.assertIn('法人數字要自己補', rsr.stdout)
        card = json.loads((out_sr / '偷偷埋伏-圖卡.json').read_text(encoding='utf-8'))
        self.assertIsNone(card[0]['f_week'])
        self.assertIsNone(card[0]['t_week'])
        self.assertEqual((card[0]['f'], card[0]['t']), ([], []))
        self.assertIn('缺件：料裡沒有', (out_sr / '偷偷埋伏.md').read_text(encoding='utf-8'))
        # Self-reported +3.01% still blocked
        p_sr_hi = json.loads(json.dumps(p_sr))
        p_sr_hi['入選'][0].update({'上週收盤': '100', '這週收盤': '103.01'})
        rhi = run_tool_v101(['檢查', '--data', str(light_dir), '--picks', str(self.write_picks(p_sr_hi, 'sr_hi.json'))], self.empty)
        self.assertEqual(rhi.returncode, 1)
        self.assertIn('[PRICE]', rhi.stdout)
        # Lookup missing stock & peers with light only
        rlk = run_tool_v101(['查', '--data', str(light_dir), '9901', '9906', '不存在公司'], self.empty)
        self.assertEqual(rlk.returncode, 0)
        self.assertIn('看同業要下載 6-選股料-1-全市場.csv', rlk.stdout)
        self.assertIn('可能是手上的料沒有', rlk.stdout)

    def test_each_missing_file_corrupt_file_and_full_flag(self):
        import shutil
        all_files = ['6-選股料-1-全市場.csv', '6-選股料-2-下週事件.csv', '6-選股料-3-財報.csv', '6-選股料-4-重大公告.csv', '6-選股料-5-備用輕量.csv']
        pp = self.write_picks(valid_picks())
        for idx, victim in enumerate(all_files):
            with self.subTest(missing=victim):
                d = self.root / f'miss-{idx}'
                shutil.copytree(self.data, d)
                (d / victim).unlink()
                r_lk = run_tool_v101(['查', '--data', str(d), '9901'], self.empty)
                self.assertEqual(r_lk.returncode, 0, r_lk.stderr)
                r_ck = run_tool_v101(['檢查', '--data', str(d), '--picks', str(pp)], self.empty)
                self.assertNotEqual(r_ck.returncode, 2, r_ck.stderr)
                out_d = self.root / f'out-miss-{idx}'
                r_wr = run_tool_v101(['寫出', '--data', str(d), '--picks', str(pp), '--out', str(out_d)], self.empty)
                self.assertNotEqual(r_wr.returncode, 2, r_wr.stderr)
                if victim == '6-選股料-5-備用輕量.csv':
                    # Four full files all present -> do not warn or list light in missing
                    self.assertNotIn('這次沒有：', r_lk.stdout)
                    self.assertNotIn(victim, r_ck.stdout)
                else:
                    self.assertIn(victim, r_lk.stdout)
                    self.assertIn(victim, r_ck.stdout)
                    self.assertIn(victim, r_wr.stdout)
                if victim in all_files[:3]:
                    r_full = run_tool_v101(['檢查', '--data', str(d), '--picks', str(pp), '--全套'], self.empty)
                    self.assertEqual(r_full.returncode, 2, r_full.stdout + r_full.stderr)

        # Corrupt file present on disk -> ALWAYS exit 2 (never treated as missing)
        bad_d = self.root / 'corrupt'
        shutil.copytree(self.data, bad_d)
        target = bad_d / '6-選股料-5-備用輕量.csv'
        target.write_bytes(target.read_bytes() + b'x')
        rc = run_tool_v101(['檢查', '--data', str(bad_d), '--picks', str(pp), '--json'], self.empty)
        self.assertEqual(rc.returncode, 2)
        self.assertEqual(json.loads(rc.stdout)['errors'][0]['code'], 'DATA')

    def test_crlf_pool_reason_and_who_validation(self):
        p = valid_picks()
        p['候選池'][0]['原因'] = '第一行\r\n第二行'
        out = self.root / 'out-crlf'
        r = run_tool_v101(['寫出', '--data', str(self.data), '--picks', str(self.write_picks(p, 'crlf.json')), '--out', str(out)], self.empty)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

        p_sched = valid_picks()
        p_sched['誰選的'] = '排程任務'
        self.assertEqual(run_tool_v101(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(p_sched, 'sched.json'))], self.empty).returncode, 0)

        for bad_who in ('', '   ', '路人甲'):
            with self.subTest(who=bad_who):
                pb = valid_picks()
                pb['誰選的'] = bad_who
                rb = run_tool_v101(['檢查', '--data', str(self.data), '--picks', str(self.write_picks(pb, 'badwho.json'))], self.empty)
                self.assertEqual(rb.returncode, 1, rb.stdout + rb.stderr)
                self.assertIn('[FORMAT]', rb.stdout)
                self.assertIn('寫稿對話 或 排程任務', rb.stdout)

    def test_fix4_six_items(self):
        import shutil
        light_dir = self.root / 'fix4-light'
        light_dir.mkdir()
        for fn in ('6-選股料-0-資料說明.json', '6-選股料-5-備用輕量.csv'):
            shutil.copy2(self.data / fn, light_dir / fn)

        # 1. Pool self-reported 1.236% rounds to 1.24% and passes write round-trip
        p1 = valid_picks()
        p1['候選池'][1] = {
            '代號': '9906', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '三位小數',
            '名稱': '己測靜', '市場': '上市', '這週漲跌': '1.236%',
        }
        out1 = self.root / 'fix4-out1'
        r1 = run_tool_v101(['寫出', '--data', str(light_dir), '--picks', str(self.write_picks(p1, 'f1.json')), '--out', str(out1)], self.empty)
        self.assertEqual(r1.returncode, 0, r1.stdout + r1.stderr)
        self.assertIn('1.24%', (out1 / '偷偷埋伏.md').read_text(encoding='utf-8'))

        # 2. NaN and Infinity close prices do not crash (return exit 1 DATA error)
        for bad_num in ('NaN', 'Infinity', '-Infinity'):
            with self.subTest(bad_num=bad_num):
                p2 = valid_picks()
                p2['候選池'][1] = {'代號': '9906', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '測非有限數', '名稱': '己測靜', '市場': '上市', '這週漲跌': '1.00%'}
                p2['入選'][0] = {
                    '代號': '9906', '名稱': '己測靜', '市場': '上市', '上週收盤': bad_num, '這週收盤': '100',
                    '入選理由': '測試', '下週催化': '法說', '催化日期': '2026-12-29',
                    '催化出處': 'https://example.test/9906', '和同業比': '穩定', '失效條件': '下修',
                }
                r2 = run_tool_v101(['檢查', '--data', str(light_dir), '--picks', str(self.write_picks(p2, 'f2.json'))], self.empty)
                self.assertEqual(r2.returncode, 1, r2.stdout + r2.stderr)
                self.assertIn('[DATA]', r2.stdout)

        # 3. All 4 full files present without light -> no notice and missing == []
        no_light = self.root / 'fix4-no-light'
        shutil.copytree(self.data, no_light)
        (no_light / '6-選股料-5-備用輕量.csv').unlink()
        r3 = run_tool_v101(['檢查', '--data', str(no_light), '--picks', str(self.write_picks(valid_picks(), 'f3.json')), '--json'], self.empty)
        self.assertEqual(r3.returncode, 0, r3.stdout + r3.stderr)
        self.assertNotIn('這次沒有：', r3.stderr)
        self.assertEqual(json.loads(r3.stdout)['missing'], [])

        # 4. Self-reported stock code format: full-width digits / Chinese name / bad shape -> IDENTITY error
        for bad_code in ('９９０６', '己測靜', '99', 'A9901', '9906123'):
            with self.subTest(bad_code=bad_code):
                p4 = valid_picks()
                p4['候選池'][1] = {'代號': bad_code, '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '壞代號', '名稱': '己測靜', '市場': '上市', '這週漲跌': '1.00%'}
                r4 = run_tool_v101(['檢查', '--data', str(light_dir), '--picks', str(self.write_picks(p4, 'f4.json'))], self.empty)
                self.assertEqual(r4.returncode, 1, r4.stdout + r4.stderr)
                self.assertIn('[IDENTITY]', r4.stdout)
        p4_ok = valid_picks()
        p4_ok['候選池'][1] = {'代號': '9906A', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '合法五碼', '名稱': '己測靜', '市場': '上市', '這週漲跌': '1.00%'}
        self.assertEqual(run_tool_v101(['檢查', '--data', str(light_dir), '--picks', str(self.write_picks(p4_ok, 'f4ok.json'))], self.empty).returncode, 0)

        # 5. Pool +8% vs pick close +1% -> PRICE error
        p5 = valid_picks()
        p5['候選池'][1] = {'代號': '9906', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '對照', '名稱': '己測靜', '市場': '上市', '這週漲跌': '8.00%'}
        p5['入選'][0] = {
            '代號': '9906', '名稱': '己測靜', '市場': '上市', '上週收盤': '100', '這週收盤': '101',
            '入選理由': '測試', '下週催化': '法說', '催化日期': '2026-12-29',
            '催化出處': 'https://example.test/9906', '和同業比': '穩定', '失效條件': '下修',
        }
        r5 = run_tool_v101(['檢查', '--data', str(light_dir), '--picks', str(self.write_picks(p5, 'f5.json'))], self.empty)
        self.assertEqual(r5.returncode, 1, r5.stdout + r5.stderr)
        self.assertIn('[PRICE]', r5.stdout)
        self.assertIn('與候選池核對', r5.stdout)

        # 6. Review written with 缺件 against full data -> 沒核對 with hint; wrong digits still IDENTITY error
        p6 = valid_picks()
        p6['候選池'][1].update({'代號': '9906', '名稱': '己測靜', '市場': '上市', '這週漲跌': '-3.00%'})
        p6['入選'][0] = {
            '代號': '9901', '入選理由': '測試', '下週催化': '線上法說', '催化日期': '2026-12-29',
            '催化出處': 'https://example.test/ev1', '和同業比': '穩定', '失效條件': '下修',
        }
        out6 = self.root / 'fix4-out6'
        self.assertEqual(run_tool_v101(['寫出', '--data', str(self.data), '--picks', str(self.write_picks(p6, 'f6.json')), '--out', str(out6)], self.empty).returncode, 0)
        md_full = (out6 / '偷偷埋伏.md').read_text(encoding='utf-8')
        md_gap = md_full.replace(
            '2026第三季：營收 350,000千元、毛利率 28.5%、營益率 12.3%',
            '缺件：料裡沒有',
        )
        gp = self.root / 'f6-gap.md'
        gp.write_text(md_gap, encoding='utf-8')
        r6 = run_tool_v101(['檢查', '--data', str(self.data), '--review', str(gp), '--全套'], self.empty)
        self.assertEqual(r6.returncode, 0, r6.stdout + r6.stderr)
        self.assertIn('IDENTITY：沒核對', r6.stdout)
        self.assertIn('料裡有：2026第三季：營收 350,000千元、毛利率 28.5%、營益率 12.3%，可以補上', r6.stdout)
        bp = self.root / 'f6-bad.md'
        bp.write_text(md_full.replace('營收 350,000千元', '營收 999,000千元'), encoding='utf-8')
        r6b = run_tool_v101(['檢查', '--data', str(self.data), '--review', str(bp), '--全套'], self.empty)
        self.assertEqual(r6b.returncode, 1)
        self.assertIn('[IDENTITY]', r6b.stdout)


TOOL_V102 = ROOT / 'podcast/app-tools/ambush-picks/ambush-picks-v1.0.2.py'


def run_tool_v102(args, cwd):
    return subprocess.run(
        ['python3', '-I', str(TOOL_V102), *args],
        cwd=str(cwd), capture_output=True, text=True, encoding='utf-8',
    )


class AmbushPicksV102Test(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.data = build_fixture(self.root)
        add_light_file(self.data)
        self.empty = self.root / 'empty'
        self.empty.mkdir()

    def tearDown(self):
        self._tmp.cleanup()

    def write_picks(self, obj, name='picks.json'):
        p = self.root / name
        p.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding='utf-8')
        return p

    def test_v102_default_lookup_one_line_peers(self):
        # Default lookup prints only one peer summary line (no peer rows)
        r = run_tool_v102(['查', '--data', str(self.data), '9901'], self.empty)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('[同產業：測試電子，共 6 家；要看加 --同業]', r.stdout)
        self.assertNotIn('9902 乙測材', r.stdout)
        self.assertNotIn('[同產業：測試電子，共 6 家（照代號排序）]', r.stdout)

        # Missing industry keeps official unclassified message
        rn = run_tool_v102(['查', '--data', str(self.data), '9910'], self.empty)
        self.assertEqual(rn.returncode, 0, rn.stderr)
        self.assertIn('[同產業] 官方沒有分類', rn.stdout)

        # Missing full market CSV keeps download reminder
        import shutil
        light_dir = self.root / 'light-only'
        light_dir.mkdir()
        for fn in ('6-選股料-0-資料說明.json', '6-選股料-5-備用輕量.csv'):
            shutil.copy2(self.data / fn, light_dir / fn)
        rl = run_tool_v102(['查', '--data', str(light_dir), '9901'], self.empty)
        self.assertEqual(rl.returncode, 0, rl.stderr)
        self.assertIn('[同產業] 看同業要下載 6-選股料-1-全市場.csv', rl.stdout)

        # --全部 alone works and matches v1.0.1 --全部 byte-for-byte
        r_all_2 = run_tool_v102(['查', '--data', str(self.data), '9901', '--全部'], self.empty)
        r_all_1 = run_tool_v101(['查', '--data', str(self.data), '9901', '--全部'], self.empty)
        self.assertEqual(r_all_2.returncode, 0, r_all_2.stderr)
        self.assertEqual(r_all_2.stdout.encode('utf-8'), r_all_1.stdout.encode('utf-8'))

    def test_v102_peers_flag_matches_v101_default(self):
        # Regular dataset: --同業 and --peers match v1.0.1 default byte-for-byte
        r1 = run_tool_v101(['查', '--data', str(self.data), '9901'], self.empty)
        r2_zh = run_tool_v102(['查', '--data', str(self.data), '9901', '--同業'], self.empty)
        r2_en = run_tool_v102(['查', '--data', str(self.data), '9901', '--peers'], self.empty)
        self.assertEqual(r2_zh.returncode, 0, r2_zh.stderr)
        self.assertEqual(r2_en.returncode, 0, r2_en.stderr)
        self.assertEqual(r2_zh.stdout.encode('utf-8'), r1.stdout.encode('utf-8'))
        self.assertEqual(r2_en.stdout.encode('utf-8'), r1.stdout.encode('utf-8'))

        # >40 peers pagination dataset
        many = [[f'9{i:03d}', f'測{i:02d}', '上市', '大產業', '100', '101', '1.00', '安靜', '0', '0', '0', '0', '0 0 0 0', '0 0 0 0', ''] for i in range(1, 46)]
        dm = build_fixture(self.root / 'many-v102', market_rows=many)
        rm_def = run_tool_v102(['查', '--data', str(dm), '9001'], self.empty)
        self.assertEqual(rm_def.returncode, 0, rm_def.stderr)
        self.assertIn('[同產業：大產業，共 44 家；要看加 --同業]', rm_def.stdout)
        self.assertNotIn('9002 測02', rm_def.stdout)
        rm_1 = run_tool_v101(['查', '--data', str(dm), '9001'], self.empty)
        rm_2 = run_tool_v102(['查', '--data', str(dm), '9001', '--同業'], self.empty)
        self.assertEqual(rm_2.stdout.encode('utf-8'), rm_1.stdout.encode('utf-8'))
        self.assertIn('還有 4 家，用 --全部 看完', rm_2.stdout)

    def test_v102_check_write_events_byte_identical_to_v101(self):
        # SHA256SUMS includes v1.0.2 with exact hash
        sums = dict(reversed(ln.split('  ', 1)) for ln in SUMS.read_text(encoding='utf-8').splitlines() if ln.strip())
        self.assertIn('ambush-picks-v1.0.2.py', sums)
        self.assertEqual(hashlib.sha256(TOOL_V102.read_bytes()).hexdigest(), sums['ambush-picks-v1.0.2.py'])

        # --事件
        ev1 = run_tool_v101(['查', '--data', str(self.data), '--事件'], self.empty)
        ev2 = run_tool_v102(['查', '--data', str(self.data), '--事件'], self.empty)
        self.assertEqual(ev2.returncode, 0, ev2.stderr)
        self.assertEqual(ev2.stdout.encode('utf-8'), ev1.stdout.encode('utf-8'))

        # 檢查 --picks (text + json)
        pp = self.write_picks(valid_picks())
        c1 = run_tool_v101(['檢查', '--data', str(self.data), '--picks', str(pp)], self.empty)
        c2 = run_tool_v102(['檢查', '--data', str(self.data), '--picks', str(pp)], self.empty)
        self.assertEqual(c2.returncode, c1.returncode)
        self.assertEqual(c2.stdout.encode('utf-8'), c1.stdout.encode('utf-8'))
        cj1 = run_tool_v101(['檢查', '--data', str(self.data), '--picks', str(pp), '--json'], self.empty)
        cj2 = run_tool_v102(['檢查', '--data', str(self.data), '--picks', str(pp), '--json'], self.empty)
        self.assertEqual(cj2.returncode, cj1.returncode)
        self.assertEqual(cj2.stdout.replace('"tool_version": "1.0.2"', '"tool_version": "1.0.1"').encode('utf-8'), cj1.stdout.encode('utf-8'))

        # 寫出 (stdout + 偷偷埋伏.md + 偷偷埋伏-圖卡.json)
        out1, out2 = self.root / 'out-v101', self.root / 'out-v102'
        w1 = run_tool_v101(['寫出', '--data', str(self.data), '--picks', str(pp), '--out', str(out1)], self.empty)
        w2 = run_tool_v102(['寫出', '--data', str(self.data), '--picks', str(pp), '--out', str(out2)], self.empty)
        self.assertEqual(w2.returncode, w1.returncode)
        self.assertEqual(w2.stdout.replace(str(out2), str(out1)).encode('utf-8'), w1.stdout.encode('utf-8'))
        for fn in ('偷偷埋伏.md', '偷偷埋伏-圖卡.json'):
            self.assertEqual((out2 / fn).read_bytes(), (out1 / fn).read_bytes())

        # 檢查 --review
        rv1 = run_tool_v101(['檢查', '--data', str(self.data), '--review', str(out1 / '偷偷埋伏.md')], self.empty)
        rv2 = run_tool_v102(['檢查', '--data', str(self.data), '--review', str(out2 / '偷偷埋伏.md')], self.empty)
        self.assertEqual(rv2.returncode, rv1.returncode)
        self.assertEqual(rv2.stdout.encode('utf-8'), rv1.stdout.encode('utf-8'))


if __name__ == '__main__':
    unittest.main()
