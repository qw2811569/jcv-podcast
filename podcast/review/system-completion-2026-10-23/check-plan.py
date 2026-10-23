#!/usr/bin/env python3
"""檢查原話/施工/原總帳對照；不驗收產品或正式環境。"""
import argparse
import hashlib
import json
from pathlib import Path


def validate(data):
    requirements = data['requirements']
    work_orders = data['work_orders']
    by_requirement = {item['id']: item for item in requirements}
    by_work_order = {item['id']: item for item in work_orders}
    assert len(requirements) == len(by_requirement) == 35, 'REQUIREMENT_COUNT'
    assert set(by_requirement) == {f'U{n:02}' for n in range(1, 36)}, 'REQUIREMENT_MISSING'
    assert len(work_orders) == len(by_work_order) == 16, 'WORK_ORDER_COUNT'
    assert set(by_work_order) == {f'C{n:02}' for n in range(16)}, 'WORK_ORDER_MISSING'
    for item in requirements:
        assert item.get('quote', '').strip(), f"EMPTY_QUOTE:{item['id']}"
        assert hashlib.sha256(item['quote'].encode()).hexdigest() == item.get('quote_sha256'), f"QUOTE_CHANGED:{item['id']}"
        assert item.get('work_orders'), f"UNASSIGNED:{item['id']}"
        for task in item['work_orders']:
            assert task in by_work_order, f'UNKNOWN_WORK_ORDER:{task}'
            assert item['id'] in by_work_order[task]['requirements'], 'REVERSE_REQUIREMENT_MISSING'
    for item in work_orders:
        assert item.get('owner', '').strip(), f"EMPTY_OWNER:{item['id']}"
        assert set(item['requirements']) == {
            req['id'] for req in requirements if item['id'] in req['work_orders']
        }, f"REQUIREMENT_MAPPING:{item['id']}"
        if item['status'] in {'done', 'complete', 'accepted'}:
            assert item.get('proof'), f"DONE_WITHOUT_PROOF:{item['id']}"
    old = data['legacy_ledger']
    entries = old['entries']
    assert len(entries) == old['total'] == 73, 'LEGACY_COUNT'
    assert {entry['id'] for entry in entries} == set(range(1, 74)), 'LEGACY_ID_MISSING'
    assert all(entry.get('original_work_order') and entry.get('status_at_read') for entry in entries), 'LEGACY_SCOPE_LOST'
    assert data['production_episode'] == 'ep66' and data['latest_episode_correction'] == 'U25', 'EP66_CORRECTION_LOST'
    assert by_requirement['U25']['quote'] == '講錯，是要錄ep66', 'EP66_QUOTE_CHANGED'
    assert 'C13' in by_requirement['U12']['work_orders'], 'OTHER_REPO_EXCLUSION_LOST'
    assert by_requirement['U27']['quote'] == 'claude網頁版', 'WEB_ENTRY_QUOTE_CHANGED'
    assert data.get('primary_claude_entry') == 'claude_web' and data.get('primary_entry_requirement') == 'U27', 'WEB_ENTRY_LOST'
    assert by_requirement['U28']['quote'] == '還沒設定／不確定', 'SETUP_REPLY_CHANGED'
    assert data.get('initial_web_setup_reply_state') == 'not_configured_or_unknown' and data.get('setup_reply_requirement') == 'U28', 'SETUP_REPLY_STATE_LOST'
    assert by_requirement['U29']['quote'] == '剛剛這個repo無預警斷線，繼續原本的作業外，我剛剛有在你別的對話說我討厭英文直譯過來的文案 像是新錢 ep66的稿子優化一下', 'COPY_STYLE_QUOTE_CHANGED'
    assert data.get('latest_public_copy_preference_requirement') == 'U29' and {'C10', 'C15'}.issubset(by_requirement['U29']['work_orders']), 'COPY_STYLE_REQUIREMENT_LOST'
    assert by_requirement['U30']['quote'] == '腳本裡下週誰先表態怎麼沒有對這週的命中', 'PREVIOUS_CALL_REVIEW_QUOTE_CHANGED'
    assert set(by_requirement['U30']['work_orders']) == {'C04', 'C06', 'C15'}, 'PREVIOUS_CALL_REVIEW_MAPPING_LOST'
    assert by_requirement['U31']['quote'] == '去看我的ig 我到底要每週重複貼幾次你們才會記得', 'IG_PUBLIC_SOURCE_QUOTE_CHANGED'
    assert set(by_requirement['U31']['work_orders']) == {'C01', 'C06', 'C15'}, 'IG_PUBLIC_SOURCE_MAPPING_LOST'
    assert by_requirement['U32']['quote'] == '黃仁勳不是辦完活動了？你們預計是這集還是下一集講解', 'NVIDIA_EVENT_TIMING_QUOTE_CHANGED'
    assert set(by_requirement['U32']['work_orders']) == {'C04', 'C05', 'C15'}, 'NVIDIA_EVENT_TIMING_MAPPING_LOST'
    assert by_requirement['U33']['quote'] == '怎麼會有這重大的疏漏？待會寫完，查出原因，並跟claude和Pi討論怎麼優化，合併到你們原先的施工步驟裡，在正式版我不希望再有這種問題', 'NEW_OWNER_QUOTE_CHANGED:U33'
    assert set(by_requirement['U33']['work_orders']) == {'C00', 'C01', 'C06', 'C14', 'C15'}, 'NEW_OWNER_MAPPING_LOST:U33'
    assert by_requirement['U34']['quote'] == '我聽到別的頻道說 緯創在這次被黃仁勳稱讚，只為他服務，專心做機櫃，不像廣達跟鴻海。這樣的公司很純粹，加上現在出貨從過往的四個月壓縮到兩週，而且一次出七台機櫃。\n你看這就是深度，這就是有技巧的敘述方式', 'NEW_OWNER_QUOTE_CHANGED:U34'
    assert set(by_requirement['U34']['work_orders']) == {'C03', 'C04', 'C09', 'C15'}, 'NEW_OWNER_MAPPING_LOST:U34'
    assert by_requirement['U35']['quote'] == '講解一個數字或者公司厲害時，要比較同業比較過往，講解突破時要講解過去跟現在的瓶頸，這種技術突破會帶來怎樣的改變，如何撼動產業或者改善人的生活', 'NEW_OWNER_QUOTE_CHANGED:U35'
    assert set(by_requirement['U35']['work_orders']) == {'C04', 'C09', 'C14', 'C15'}, 'NEW_OWNER_MAPPING_LOST:U35'
    return {'status': 'PLAN_COVERAGE_PASS', 'requirements': 35, 'work_orders': 16,
            'legacy_entries': 73, 'product_accepted': False}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('manifest', nargs='?', type=Path, default=Path(__file__).with_name('requirements.json'))
    args = parser.parse_args()
    try:
        print(json.dumps(validate(json.loads(args.manifest.read_text())), ensure_ascii=False))
    except (AssertionError, KeyError, ValueError, TypeError) as error:
        print(json.dumps({'status': 'PLAN_COVERAGE_REJECT', 'error': str(error)}, ensure_ascii=False))
        raise SystemExit(1)
