#!/usr/bin/env python3
"""Offline CLI tests for podcast/tools/weekly-groups.py and frozen jcv_brain.py.

Uses only fake stocks (9999, 9998, 假股甲), loopback fake Drive server, fake clock,
fake FinMind brain script, and fake alert log. Never connects to the internet or Telegram.
"""
import sys
sys.dont_write_bytecode = True

import datetime as dt
import fcntl
import hashlib
import http.server
import importlib.util
import json
import os
import plistlib
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.parse

REPO = Path(__file__).resolve().parents[2]
WEEKLY_GROUPS = REPO / 'podcast/tools/weekly-groups.py'
BRAIN_SCRIPT = REPO / 'podcast/tools/strategy-brain/jcv_brain.py'
LIST_PLIST = REPO / 'deploy/launchd/jcv-podcast-weekly-groups.plist'
GRADE_PLIST = REPO / 'deploy/launchd/jcv-podcast-weekly-groups-grade.plist'
EXPECTED_BRAIN_BYTES = 21274
EXPECTED_BRAIN_SHA256 = '26fc7d5c8db6918fdf1cc1dabce32c72ca9a666144cff13e2766d10898515e32'
FAKE_TOKEN = 'FAKE_FINMIND_SECRET_TOKEN_XYZ987654321'
DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
FOLDER_MIME = 'application/vnd.google-apps.folder'


def _load_inbox_folder_id():
    spec = importlib.util.spec_from_file_location('wg_test_dc', str(REPO / 'podcast/tools/drive-cycle.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.INBOX_FOLDER


INBOX_ID = _load_inbox_folder_id()


def compute_sha(obj):
    copy = dict(obj)
    copy['sha'] = ''
    return hashlib.sha256(json.dumps(copy, ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()


def make_fake_list_obj(ep, day, prev_day='2026-12-24'):
    obj = {
        'version': '2026-12-31.1',
        'ep': ep,
        '基準日': day,
        '上週收盤': prev_day,
        '大盤這週': 1.25,
        '產生時間': f'{day}T17:45:00+08:00',
        '新名單': {
            '會動': [{'族群': '測試族群甲', '俗名': '測試族群甲', '檔數': 3, '這週離大盤': 2.5, '近4週平均離大盤': 3.1, '離52週高點': -5, '成分': [['9999', '假股甲', 2.0], ['9998', '假股乙', 1.0]]}],
            '偏強': [{'族群': '測試族群乙', '俗名': '測試族群乙', '檔數': 3, '這週離大盤': 1.5, '近4週平均離大盤': 2.1, '離52週高點': -2, '成分': [['9999', '假股甲', 2.0]]}],
            '偏弱': [{'族群': '測試族群丙', '俗名': '測試族群丙', '檔數': 3, '這週離大盤': -1.5, '近4週平均離大盤': 1.8, '離52週高點': -20, '成分': [['9998', '假股乙', -1.0]]}],
        },
        '舊四格': {'偷偷埋伏（只過籌碼條件）': [], '追高別上': [], '流出要避': [], '看戲別當佈局': []},
        '法人算到': prev_day,
        '候選備用': {'會動': ['測試族群甲'], '偏強': ['測試族群乙'], '偏弱': ['測試族群丙']},
        '對答案用': {'可比族群': {'測試族群甲': ['9999', '9998'], '測試族群乙': ['9999'], '測試族群丙': ['9998']}},
    }
    obj['sha'] = compute_sha(obj)
    return obj


def make_fake_list_md(obj):
    return f"# {obj['ep']} 下週族群：假資料 9999 假股甲\n\n規則 {obj['version']}，指紋 {obj['sha'][:12]}\n"


def make_fake_grade_obj(list_obj, settle_day, delta=0.5):
    return {
        'ep': list_obj['ep'],
        '基準日': list_obj['基準日'],
        '結算日': settle_day,
        '大盤': 1.0,
        '一半族群離大盤': 2.0,
        '會動': [{'族群': '測試族群甲', '離大盤': round(2.5 + delta, 2), '中': True}],
        '偏強平均': round(2.0 + delta, 2),
        '偏弱平均': -1.0,
        '強贏弱': True,
        'version': '2026-12-31.1',
        'list_sha': list_obj['sha'],
    }


FAKE_BRAIN_CODE = r'''
import json, os, pathlib, sys, hashlib

mode_path = pathlib.Path(__MODE_PATH__)
state_path = pathlib.Path(__STATE_PATH__)
cfg = json.loads(mode_path.read_text(encoding="utf-8"))
st = json.loads(state_path.read_text(encoding="utf-8")) if state_path.exists() else {"calls": 0}
st["calls"] += 1
state_path.write_text(json.dumps(st), encoding="utf-8")
call_n = st["calls"]

tok = os.environ.get("FINMIND_TOKEN", "")
cmd = sys.argv[1]

def sha_of(o):
    c = dict(o); c["sha"] = ""
    return hashlib.sha256(json.dumps(c, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()

if cfg.get("echo_token_fail"):
    print(f"boom {tok} 9999 假股甲", file=sys.stderr)
    sys.exit(1)

fail_until = int(cfg.get("fail_until", 0))
if call_n <= fail_until:
    msg = cfg.get("fail_msg", "")
    print(f"{msg} 9999 假股甲", file=sys.stderr)
    sys.exit(1)

if cmd == "groups":
    day = sys.argv[sys.argv.index("--day") + 1]
    ep = sys.argv[sys.argv.index("--ep") + 1]
    out_dir = pathlib.Path(sys.argv[sys.argv.index("--out") + 1])
    out_dir.mkdir(parents=True, exist_ok=True)
    prev_map = {
        "2026-12-31": "2026-12-24",
        "2027-01-08": "2026-12-31",
        "2027-01-15": "2027-01-08",
        "2027-02-01": "2027-01-29",
        "2027-02-12": "2027-02-01",
    }
    prev_close = prev_map.get(day, cfg.get("prev_close", "2026-12-24"))
    obj = {
        "version": "2026-12-31.1",
        "ep": ep,
        "基準日": day,
        "上週收盤": prev_close,
        "大盤這週": 1.25,
        "產生時間": f"{day}T17:45:00+08:00",
        "呼叫次數": call_n,
        "新名單": {
            "會動": [{"族群": "測試族群甲", "俗名": "測試族群甲", "檔數": 3, "這週離大盤": 2.5, "近4週平均離大盤": 3.1, "離52週高點": -5, "成分": [["9999", "假股甲", 2.0], ["9998", "假股乙", 1.0]]}],
            "偏強": [{"族群": "測試族群乙", "俗名": "測試族群乙", "檔數": 3, "這週離大盤": 1.5, "近4週平均離大盤": 2.1, "離52週高點": -2, "成分": [["9999", "假股甲", 2.0]]}],
            "偏弱": [{"族群": "測試族群丙", "俗名": "測試族群丙", "檔數": 3, "這週離大盤": -1.5, "近4週平均離大盤": 1.8, "離52週高點": -20, "成分": [["9998", "假股乙", -1.0]]}],
        },
        "舊四格": {"偷偷埋伏（只過籌碼條件）": [], "追高別上": [], "流出要避": [], "看戲別當佈局": []},
        "法人算到": "2026-12-24",
        "候選備用": {"會動": ["測試族群甲"], "偏強": ["測試族群乙"], "偏弱": ["測試族群丙"]},
        "對答案用": {"可比族群": {"測試族群甲": ["9999", "9998"], "測試族群乙": ["9999"], "測試族群丙": ["9998"]}},
    }
    obj["sha"] = sha_of(obj)
    md = f"# {ep} 下週族群：9999 假股甲\n\n規則 {obj['version']}，指紋 {obj['sha'][:12]}\n"
    (out_dir / f"族群名單-{ep}-{day}.json").write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")
    (out_dir / f"族群名單-{ep}-{day}.md").write_text(md, encoding="utf-8")
    print(f"9999 假股甲 9998 token_len={len(tok)}")
    sys.exit(0)

if cmd == "grade":
    lst = pathlib.Path(sys.argv[sys.argv.index("--list") + 1])
    day = sys.argv[sys.argv.index("--day") + 1]
    o = json.loads(lst.read_text(encoding="utf-8"))
    sha = o["sha"]
    if sha_of(o) != sha:
        print("名單檔被改過，指紋對不上，不對答案", file=sys.stderr)
        sys.exit(1)
    delta = float(cfg.get("grade_delta", 0.5))
    r = {
        "ep": o["ep"],
        "基準日": o["基準日"],
        "結算日": day,
        "大盤": 1.0,
        "一半族群離大盤": 2.0,
        "會動": [{"族群": "測試族群甲", "離大盤": round(2.5 + delta, 2), "中": True}],
        "偏強平均": round(2.0 + delta, 2),
        "偏弱平均": -1.0,
        "強贏弱": True,
        "version": "2026-12-31.1",
        "list_sha": sha,
    }
    print(json.dumps(r, ensure_ascii=False, indent=1))
    sys.exit(0)
'''


class FakeDriveState:
    def __init__(self, root_id):
        self.root_id = root_id
        self.files = {root_id: {'id': root_id, 'name': root_id, 'mimeType': FOLDER_MIME, 'parents': [], 'data': None}}
        self.sessions = {}
        self.issued = []
        self.counter = 0
        self.uploads = 0
        self.lock = threading.Lock()

    def new_id(self):
        self.counter += 1
        return f'fakegrp{self.counter:06d}x'

    def meta(self, ident):
        row = self.files[ident]
        out = {'id': ident, 'name': row['name'], 'mimeType': row['mimeType'], 'parents': row['parents'], 'trashed': False}
        if row['mimeType'] != FOLDER_MIME:
            out['size'] = str(len(row['data']))
        return out

    def remove_by_name(self, name):
        with self.lock:
            to_del = [k for k, v in self.files.items() if v.get('name') == name and self.root_id in v.get('parents', [])]
            for k in to_del:
                del self.files[k]

    def children_names(self):
        with self.lock:
            return sorted(v['name'] for v in self.files.values() if self.root_id in v.get('parents', []))


class FakeDriveHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    @property
    def state(self):
        return self.server.state

    def reply(self, status, body=b'', headers=None, content='application/json'):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', content)
        self.send_header('Content-Length', str(len(body)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def read_body(self):
        return self.rfile.read(int(self.headers.get('Content-Length') or 0))

    def do_POST(self):
        parsed = urllib.parse.urlsplit(self.path)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        body = self.read_body()
        if parsed.path == '/token':
            with self.state.lock:
                tok = f'fake-access-{len(self.state.issued)}'
                self.state.issued.append(tok)
            return self.reply(200, {'access_token': tok, 'expires_in': 3600, 'scope': DRIVE_SCOPE, 'token_type': 'Bearer'})
        if self.headers.get('Authorization') not in [f'Bearer {t}' for t in self.state.issued]:
            return self.reply(401, {'error': {'status': 'UNAUTHENTICATED'}})
        if parsed.path == '/upload/drive/v3/files' and query.get('uploadType') == 'resumable':
            with self.state.lock:
                sid = f'sess{len(self.state.sessions)}'
                self.state.sessions[sid] = json.loads(body.decode('utf-8'))
            loc = f'http://127.0.0.1:{self.server.server_address[1]}/upload/drive/v3/files?uploadType=resumable&upload_id={sid}'
            return self.reply(200, b'', {'Location': loc})
        return self.reply(404, {})

    def do_PUT(self):
        parsed = urllib.parse.urlsplit(self.path)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        data = self.read_body()
        if self.headers.get('Authorization') not in [f'Bearer {t}' for t in self.state.issued]:
            return self.reply(401, {'error': {'status': 'UNAUTHENTICATED'}})
        with self.state.lock:
            meta = self.state.sessions.get(query.get('upload_id'))
            if meta is None:
                return self.reply(404, {})
            ident = self.state.new_id()
            self.state.files[ident] = {
                'id': ident,
                'name': meta['name'],
                'mimeType': meta['mimeType'],
                'parents': meta['parents'],
                'data': data,
            }
            self.state.uploads += 1
            out = self.state.meta(ident)
        return self.reply(200, out)

    def do_GET(self):
        parsed = urllib.parse.urlsplit(self.path)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        if self.headers.get('Authorization') not in [f'Bearer {t}' for t in self.state.issued]:
            return self.reply(401, {'error': {'status': 'UNAUTHENTICATED'}})
        if parsed.path == '/drive/v3/files':
            m = re.match(r"'([^']+)' in parents", query.get('q', ''))
            parent = m.group(1) if m else ''
            with self.state.lock:
                rows = [self.state.meta(k) for k, v in sorted(self.state.files.items()) if parent in v.get('parents', [])]
            return self.reply(200, {'files': rows})
        ident = parsed.path.rsplit('/', 1)[-1]
        with self.state.lock:
            row = self.state.files.get(ident)
            if row is None:
                return self.reply(404, {'error': {'status': 'NOT_FOUND'}})
            if query.get('alt') == 'media':
                return self.reply(200, row['data'], content=row['mimeType'])
            return self.reply(200, self.state.meta(ident))


class WeeklyLaunchTest(unittest.TestCase):
    def test_missing_python_fails_both_jobs(self):
        with tempfile.TemporaryDirectory() as tmp:
            for path in (LIST_PLIST, GRADE_PLIST):
                with self.subTest(path=path):
                    args = plistlib.loads(path.read_bytes())['ProgramArguments']
                    result = subprocess.run([*args[:4], str(Path(tmp) / 'missing'), '-I'],
                                            capture_output=True, text=True, timeout=5)
                    self.assertNotEqual(result.returncode, 0)
                    self.assertRegex(result.stderr, r'^exec failed: .+\n$')

    def test_launchd_plists_contract(self):
        expected_prog = '/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/current/podcast/tools/weekly-groups.py'
        pinned_python = json.loads((REPO / 'podcast/tools/lib/pinned-python.json').read_text(encoding='utf-8'))['pinned_python']
        for path, label, subcmd, hour, minute, alarm in (
            (LIST_PLIST, 'jcv-podcast-weekly-groups', 'list', 14, 0, 18000),
            (GRADE_PLIST, 'jcv-podcast-weekly-groups-grade', 'grade', 18, 15, 5400),
        ):
            doc = plistlib.loads(path.read_bytes())
            self.assertEqual(doc['Label'], label)
            self.assertFalse(doc['RunAtLoad'])
            self.assertEqual(doc['Umask'], 0o077)
            pa = doc['ProgramArguments']
            self.assertEqual(pa[:4], ['/usr/bin/perl', '-e', f'alarm {alarm}; exec @ARGV; die "exec failed: $!\\n"', '--'])
            self.assertEqual(pa[4], pinned_python)
            self.assertNotEqual(pa[4], '/opt/homebrew/bin/python3')
            self.assertIn(expected_prog, pa)
            self.assertIn(subcmd, pa)
            self.assertNotIn('open', pa)
            self.assertNotIn('midday', pa)
            self.assertEqual(pa[pa.index('--finmind-env-file') + 1], '__FINMIND_ENV_FILE__')
            self.assertEqual(
                doc['StartCalendarInterval'],
                [{'Weekday': wd, 'Hour': hour, 'Minute': minute} for wd in (1, 2, 3, 4, 5)],
            )


class WeeklyGroupsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='wg-test-')
        self.root = Path(self.tmp.name).resolve()
        self.groups_dir = self.root / 'groups'
        self.alert_log = self.root / 'alerts.jsonl'
        self.env_file = self.root / 'finmind.env'
        self.env_file.write_text(f'OTHER=1\nFINMIND_TOKEN="{FAKE_TOKEN}"\n', encoding='utf-8')
        self.env_file.chmod(0o600)
        self.registry = self.root / 'registry.json'
        self.set_registry({'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}})
        self.brain_mode = self.root / 'brain_mode.json'
        self.brain_state = self.root / 'brain_state.json'
        self.brain_script = self.root / 'fake_brain.py'
        self._write_fake_brain(self.brain_script, self.brain_mode, self.brain_state)
        self.set_brain_mode({})
        self.drive_state = FakeDriveState(INBOX_ID)
        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), FakeDriveHandler)
        self.server.state = self.drive_state
        self.server_thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.server_thread.start()
        self.api_base = f'http://127.0.0.1:{self.server.server_address[1]}'
        cred_dir = self.root / 'creds'
        cred_dir.mkdir(mode=0o700)
        cred_dir.chmod(0o700)
        self.creds = cred_dir / 'oauth.json'
        self.creds.write_text(json.dumps({
            'client_id': 'fake-client-id',
            'client_secret': 'fake-client-secret',
            'refresh_token': 'fake-refresh-token',
            'token_uri': f'{self.api_base}/token',
            'scope': DRIVE_SCOPE,
        }), encoding='utf-8')
        self.creds.chmod(0o600)

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.server_thread.join(timeout=2)
        self.tmp.cleanup()

    def _write_fake_brain(self, script_path, mode_path, state_path):
        code = FAKE_BRAIN_CODE.replace('__MODE_PATH__', repr(str(mode_path))).replace('__STATE_PATH__', repr(str(state_path)))
        script_path.write_text(code, encoding='utf-8')

    def set_registry(self, episodes):
        self.registry.write_text(json.dumps({'episodes': episodes}, ensure_ascii=False), encoding='utf-8')

    def set_brain_mode(self, mode):
        self.brain_mode.write_text(json.dumps(mode, ensure_ascii=False), encoding='utf-8')

    def brain_calls(self):
        if not self.brain_state.exists():
            return 0
        return json.loads(self.brain_state.read_text(encoding='utf-8'))['calls']

    def read_alerts(self):
        if not self.alert_log.exists():
            return []
        return [json.loads(line) for line in self.alert_log.read_text(encoding='utf-8').splitlines() if line.strip()]

    def base_env(self):
        return {
            **os.environ,
            'WG_FAKE_BRAIN_MODE': str(self.brain_mode),
            'WG_FAKE_BRAIN_STATE': str(self.brain_state),
            'PYTHONDONTWRITEBYTECODE': '1',
        }

    def run_cli(self, subcmd, *extra, use_fake_brain=True, use_alert_log=True, env_override=None):
        cmd = [
            sys.executable, '-I', str(WEEKLY_GROUPS), subcmd,
            '--groups-dir', str(self.groups_dir),
            '--finmind-env-file', str(self.env_file),
            '--drive-api-base', self.api_base,
            '--drive-credentials', str(self.creds),
        ]
        if use_fake_brain:
            cmd += ['--brain-script', str(self.brain_script)]
        if use_alert_log:
            cmd += ['--alert-log', str(self.alert_log)]
        if subcmd == 'list' and '--registry' not in extra:
            cmd += ['--registry', str(self.registry)]
        cmd += list(extra)
        env = self.base_env()
        if not use_alert_log:
            env.pop('PODCAST_DISABLE_TELEGRAM_ALERT', None)
        if env_override:
            env.update(env_override)
        return subprocess.run(cmd, capture_output=True, text=True, env=env, timeout=30)

    def test_jcv_brain_sha256_and_bytes(self):
        raw = BRAIN_SCRIPT.read_bytes()
        self.assertEqual(len(raw), EXPECTED_BRAIN_BYTES)
        self.assertEqual(hashlib.sha256(raw).hexdigest(), EXPECTED_BRAIN_SHA256)

    def test_cli_rejects_open_and_midday(self):
        for bad in ('open', 'midday'):
            r = subprocess.run([sys.executable, '-I', str(WEEKLY_GROUPS), bad], capture_output=True, text=True)
            self.assertNotEqual(r.returncode, 0)

    def test_calendar_normal_friday_and_non_last_day(self):
        self.set_registry({'ep88': {'episode': 88, 'air_date': '2027-01-08', 'slot_type': 'fri', 'status': 'in_production'}})
        skip = self.run_cli('list', '--day', '2027-01-07', '--now', '2027-01-07T17:45:00+08:00')
        self.assertEqual(skip.returncode, 0, skip.stderr)
        self.assertEqual(len(skip.stdout.strip().splitlines()), 1)
        self.assertIn('SKIP_NOT_LAST_TRADING_DAY', skip.stdout)
        self.assertFalse(self.groups_dir.exists())
        self.assertEqual(self.read_alerts(), [])
        self.assertEqual(self.drive_state.uploads, 0)

        ok = self.run_cli('list', '--day', '2027-01-08', '--now', '2027-01-08T17:45:00+08:00')
        self.assertEqual(ok.returncode, 0, ok.stderr)
        self.assertTrue((self.groups_dir / '族群名單-EP88-2027-01-08.json').is_file())
        self.assertTrue((self.groups_dir / '族群名單-EP88-2027-01-08.md').is_file())
        self.assertEqual(self.drive_state.uploads, 2)
        self.assertEqual(self.drive_state.children_names(), ['族群名單-EP88-2027-01-08.json', '族群名單-EP88-2027-01-08.md'])
        self.assertEqual(stat.S_IMODE(self.groups_dir.lstat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE((self.groups_dir / 'receipts').lstat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE((self.groups_dir / '族群名單-EP88-2027-01-08.json').lstat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE((self.groups_dir / '族群名單-EP88-2027-01-08.md').lstat().st_mode), 0o600)
        receipts = list((self.groups_dir / 'receipts').iterdir())
        self.assertEqual(len(receipts), 1)
        self.assertEqual(stat.S_IMODE(receipts[0].lstat().st_mode), 0o600)

    def test_calendar_friday_holiday_moves_to_thursday_2026_12_31(self):
        skip_wed = self.run_cli('list', '--day', '2026-12-30', '--now', '2026-12-30T17:45:00+08:00')
        self.assertEqual(skip_wed.returncode, 0)
        self.assertIn('SKIP_NOT_LAST_TRADING_DAY', skip_wed.stdout)
        self.assertFalse(self.groups_dir.exists())
        self.assertEqual(self.read_alerts(), [])

        ok_thu = self.run_cli('list', '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00')
        self.assertEqual(ok_thu.returncode, 0, ok_thu.stderr)
        self.assertTrue((self.groups_dir / '族群名單-EP86-2026-12-31.json').is_file())
        self.assertEqual(self.drive_state.uploads, 2)

        # B1: Friday 2027-01-01 reuses 2026-12-31 without regenerating or re-uploading
        ok_fri = self.run_cli('list', '--day', '2027-01-01', '--now', '2027-01-01T17:45:00+08:00')
        self.assertEqual(ok_fri.returncode, 0, ok_fri.stderr)
        self.assertIn('local=REUSED_LOCAL', ok_fri.stdout)
        self.assertIn('drive=REUSED,REUSED', ok_fri.stdout)
        self.assertEqual(self.drive_state.uploads, 2)
        self.assertEqual(self.brain_calls(), 1)
        self.assertEqual(self.read_alerts(), [])

    def test_calendar_full_week_holiday_and_grade_skips_it(self):
        for cmd in ('list', 'grade'):
            r = self.run_cli(cmd, '--day', '2026-02-20', '--now', '2026-02-20T17:45:00+08:00')
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn('SKIP_NOT_LAST_TRADING_DAY', r.stdout)
            self.assertFalse(self.groups_dir.exists())
            self.assertEqual(self.read_alerts(), [])

        # 2026-02-26 is Thu (2026-02-27 Fri is 228 holiday). Prior week 2026-02-16..20 is full-week CNY holiday,
        # so grade must skip it and pick 2026-02-11 (last trading day before CNY).
        self.groups_dir.mkdir(mode=0o700)
        prev_obj = make_fake_list_obj('EP90', '2026-02-11', prev_day='2026-02-06')
        (self.groups_dir / '族群名單-EP90-2026-02-11.json').write_text(json.dumps(prev_obj, ensure_ascii=False), encoding='utf-8')
        (self.groups_dir / '族群名單-EP90-2026-02-11.md').write_text(make_fake_list_md(prev_obj), encoding='utf-8')
        today_obj = make_fake_list_obj('EP92', '2026-02-26', prev_day='2026-02-11')
        (self.groups_dir / '族群名單-EP92-2026-02-26.json').write_text(json.dumps(today_obj, ensure_ascii=False), encoding='utf-8')
        (self.groups_dir / '族群名單-EP92-2026-02-26.md').write_text(make_fake_list_md(today_obj), encoding='utf-8')
        r = self.run_cli('grade', '--day', '2026-02-26', '--now', '2026-02-26T18:15:00+08:00')
        self.assertEqual(r.returncode, 0, r.stderr)
        lines = (self.groups_dir / 'grades.jsonl').read_text(encoding='utf-8').splitlines()
        self.assertEqual(len(lines), 1)
        row = json.loads(lines[0])
        self.assertEqual(row['基準日'], '2026-02-11')
        self.assertEqual(row['結算日'], '2026-02-26')

    def test_calendar_missing_holiday_year_stops_and_alerts(self):
        r = self.run_cli('list', '--day', '2028-01-07', '--now', '2028-01-07T17:45:00+08:00')
        self.assertEqual(r.returncode, 1)
        self.assertFalse(self.groups_dir.exists())
        alerts = self.read_alerts()
        self.assertEqual(len(alerts), 1)
        self.assertIn('2028', alerts[0]['body'])

    def test_thursday_registry_delayed_until_1835_succeeds_and_1845_timeout_alerts(self):
        self.set_registry({})
        proc = subprocess.Popen(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--groups-dir', str(self.groups_dir),
                '--finmind-env-file', str(self.env_file),
                '--registry', str(self.registry),
                '--drive-api-base', self.api_base,
                '--drive-credentials', str(self.creds),
                '--brain-script', str(self.brain_script),
                '--alert-log', str(self.alert_log),
                '--day', '2026-12-31',
                '--now', '2026-12-31T17:45:00+08:00',
                '--clock-step-sec', '600',
                '--retry-interval-sec', '0.15',
            ],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=self.base_env(),
        )
        lines = []
        for line in proc.stdout:
            lines.append(line.strip())
            if 'attempt=5 ' in line:
                self.set_registry({'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}})
        proc.wait(timeout=15)
        stderr_out = proc.stderr.read()
        proc.stdout.close()
        proc.stderr.close()
        self.assertEqual(proc.returncode, 0, stderr_out)
        self.assertTrue(any('attempt=6 ' in l and 'result=DONE' in l and '18:35:00' in l for l in lines), lines)
        self.assertEqual(self.read_alerts(), [])
        self.assertTrue((self.groups_dir / '族群名單-EP86-2026-12-31.json').is_file())

        # Exhaust at 18:45 without registering EP86 -> 1 alert, no output files, 0 Drive writes
        shutil_dir = self.groups_dir / 'timeout-case'
        self.set_registry({})
        self.drive_state.remove_by_name('族群名單-EP86-2026-12-31.json')
        self.drive_state.remove_by_name('族群名單-EP86-2026-12-31.md')
        before_uploads = self.drive_state.uploads
        r_timeout = self.run_cli(
            'list', '--groups-dir', str(shutil_dir),
            '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00',
            '--clock-step-sec', '600', '--retry-interval-sec', '0',
        )
        self.assertEqual(r_timeout.returncode, 1)
        self.assertIn('18:45:00', r_timeout.stdout)
        self.assertEqual(len(self.read_alerts()), 1)
        self.assertEqual(self.drive_state.uploads, before_uploads)
        self.assertEqual([p.name for p in shutil_dir.iterdir() if not p.name.startswith('.') and p.name != 'receipts'], [])

        # Two Friday episodes in the same week -> fail immediately (no retry), 1 alert
        self.set_registry({
            'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'},
            'ep87': {'episode': 87, 'air_date': '2026-12-31', 'slot_type': 'fri', 'status': 'in_production'},
        })
        r_dup = self.run_cli(
            'list', '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00',
            '--clock-step-sec', '600', '--retry-interval-sec', '0',
        )
        self.assertEqual(r_dup.returncode, 1)
        self.assertIn('AMBIGUOUS_WEEK_EPISODE', r_dup.stdout)
        self.assertNotIn('attempt=2', r_dup.stdout)
        self.assertEqual(len(self.read_alerts()), 2)

    def test_retryable_brain_errors_succeed_on_third_and_fail_cleanly_at_deadline(self):
        for err_msg in ('2026-12-31 沒有大盤資料：不是交易日，或 17:30 前資料還沒公布', '2026-12-31 只有 10 檔合格，全市場股價還沒齊，先不出名單'):
            with self.subTest(err_msg=err_msg):
                self.tmp_sub = tempfile.TemporaryDirectory(prefix='wg-sub-')
                try:
                    sub_root = Path(self.tmp_sub.name)
                    sub_groups = sub_root / 'groups'
                    sub_alerts = sub_root / 'alerts.jsonl'
                    sub_state = sub_root / 'state.json'
                    sub_brain = sub_root / 'fake_brain_ok.py'
                    self._write_fake_brain(sub_brain, self.brain_mode, sub_state)
                    # Succeeds on 3rd attempt
                    self.set_brain_mode({'fail_until': 2, 'fail_msg': err_msg})
                    before_uploads = self.drive_state.uploads
                    self.drive_state.remove_by_name('族群名單-EP86-2026-12-31.json')
                    self.drive_state.remove_by_name('族群名單-EP86-2026-12-31.md')
                    r_ok = subprocess.run(
                        [
                            sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                            '--groups-dir', str(sub_groups),
                            '--finmind-env-file', str(self.env_file),
                            '--registry', str(self.registry),
                            '--drive-api-base', self.api_base,
                            '--drive-credentials', str(self.creds),
                            '--brain-script', str(sub_brain),
                            '--alert-log', str(sub_alerts),
                            '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00',
                            '--clock-step-sec', '600', '--retry-interval-sec', '0',
                        ],
                        capture_output=True, text=True,
                        env=self.base_env(),
                        timeout=20,
                    )
                    self.assertEqual(r_ok.returncode, 0, r_ok.stderr)
                    self.assertIn('attempt=3 result=DONE', r_ok.stdout)
                    self.assertEqual(self.drive_state.uploads, before_uploads + 2)
                    self.assertFalse(sub_alerts.exists())

                    # Fails every attempt -> 1 alert, no files, 0 Drive writes
                    sub_groups_fail = sub_root / 'groups_fail'
                    sub_state_fail = sub_root / 'state_fail.json'
                    sub_brain_fail = sub_root / 'fake_brain_fail.py'
                    self._write_fake_brain(sub_brain_fail, self.brain_mode, sub_state_fail)
                    self.set_brain_mode({'fail_until': 99, 'fail_msg': err_msg})
                    before_fail = self.drive_state.uploads
                    r_fail = subprocess.run(
                        [
                            sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                            '--groups-dir', str(sub_groups_fail),
                            '--finmind-env-file', str(self.env_file),
                            '--registry', str(self.registry),
                            '--drive-api-base', self.api_base,
                            '--drive-credentials', str(self.creds),
                            '--brain-script', str(sub_brain_fail),
                            '--alert-log', str(sub_alerts),
                            '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00',
                            '--clock-step-sec', '600', '--retry-interval-sec', '0',
                        ],
                        capture_output=True, text=True,
                        env=self.base_env(),
                        timeout=20,
                    )
                    self.assertEqual(r_fail.returncode, 1)
                    self.assertEqual(self.drive_state.uploads, before_fail)
                    self.assertEqual([p.name for p in sub_groups_fail.iterdir() if not p.name.startswith('.') and p.name != 'receipts'], [])
                    alerts = [json.loads(l) for l in sub_alerts.read_text(encoding='utf-8').splitlines() if l.strip()]
                    self.assertEqual(len(alerts), 1)
                    self.assertTrue(alerts[0]['title'].startswith('【測試】'), alerts[0])
                    self.assertTrue(alerts[0]['body'].startswith('【測試】'), alerts[0])
                    self.assertNotIn('人工補跑', alerts[0]['body'])
                    self.assertIn('不拿前一天頂替', alerts[0]['body'])
                finally:
                    self.tmp_sub.cleanup()

        # FinMind unreachable retries and succeeds on 2nd attempt
        self.set_brain_mode({'fail_until': 1, 'fail_msg': 'RuntimeError: FinMind TaiwanStockPriceAdj 抓不到（TimeoutError）'})
        self.brain_state.unlink(missing_ok=True)
        self.drive_state.remove_by_name('族群名單-EP86-2026-12-31.json')
        self.drive_state.remove_by_name('族群名單-EP86-2026-12-31.md')
        r_fm = self.run_cli('list', '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00', '--clock-step-sec', '600', '--retry-interval-sec', '0')
        self.assertEqual(r_fm.returncode, 0, r_fm.stderr)
        self.assertIn('attempt=2 result=DONE', r_fm.stdout)

        # Non-retryable error fails immediately on attempt 1
        groups_nr = self.root / 'groups_nr'
        self.set_brain_mode({'fail_until': 99, 'fail_msg': 'KeyError: bad schema'})
        self.brain_state.unlink(missing_ok=True)
        r_nr = self.run_cli('list', '--groups-dir', str(groups_nr), '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00', '--clock-step-sec', '600', '--retry-interval-sec', '0')
        self.assertEqual(r_nr.returncode, 1)
        self.assertIn('attempt=1 result=BRAIN_FAILED', r_nr.stdout)
        self.assertNotIn('attempt=2', r_nr.stdout)

    def test_idempotent_same_day_rerun_list_and_grade(self):
        self.set_registry({'ep88': {'episode': 88, 'air_date': '2027-01-08', 'slot_type': 'fri', 'status': 'in_production'}})
        r1 = self.run_cli('list', '--day', '2027-01-08', '--now', '2027-01-08T17:45:00+08:00')
        self.assertEqual(r1.returncode, 0, r1.stderr)
        first_sha = json.loads((self.groups_dir / '族群名單-EP88-2027-01-08.json').read_text(encoding='utf-8'))['sha']
        self.assertEqual(self.drive_state.uploads, 2)
        self.assertEqual(self.brain_calls(), 1)

        # Second run: local reused, Drive reused (0 new uploads)
        r2 = self.run_cli('list', '--day', '2027-01-08', '--now', '2027-01-08T17:55:00+08:00')
        self.assertEqual(r2.returncode, 0, r2.stderr)
        self.assertIn('local=REUSED_LOCAL', r2.stdout)
        self.assertIn('drive=REUSED,REUSED', r2.stdout)
        self.assertEqual(self.drive_state.uploads, 2)
        self.assertEqual(self.brain_calls(), 1)
        self.assertEqual(json.loads((self.groups_dir / '族群名單-EP88-2027-01-08.json').read_text(encoding='utf-8'))['sha'], first_sha)

        # Delete 1 file on Drive -> 3rd run backfills only the missing file without re-running brain
        self.drive_state.remove_by_name('族群名單-EP88-2027-01-08.md')
        r3 = self.run_cli('list', '--day', '2027-01-08', '--now', '2027-01-08T18:05:00+08:00')
        self.assertEqual(r3.returncode, 0, r3.stderr)
        self.assertIn('drive=REUSED,CREATED', r3.stdout)
        self.assertEqual(self.drive_state.uploads, 3)
        self.assertEqual(self.brain_calls(), 1)
        self.assertEqual(self.drive_state.children_names(), ['族群名單-EP88-2027-01-08.json', '族群名單-EP88-2027-01-08.md'])

        # Prepare prior week list for grade idempotency
        prev_obj = make_fake_list_obj('EP86', '2026-12-31')
        (self.groups_dir / '族群名單-EP86-2026-12-31.json').write_text(json.dumps(prev_obj, ensure_ascii=False), encoding='utf-8')
        (self.groups_dir / '族群名單-EP86-2026-12-31.md').write_text(make_fake_list_md(prev_obj), encoding='utf-8')
        g1 = self.run_cli('grade', '--day', '2027-01-08', '--now', '2027-01-08T18:15:00+08:00')
        self.assertEqual(g1.returncode, 0, g1.stderr)
        self.assertIn('result=DONE', g1.stdout)
        grades_path = self.groups_dir / 'grades.jsonl'
        self.assertEqual(stat.S_IMODE(grades_path.lstat().st_mode), 0o600)
        first_bytes = grades_path.read_bytes()
        self.assertEqual(len(first_bytes.splitlines()), 1)

        g2 = self.run_cli('grade', '--day', '2027-01-08', '--now', '2027-01-08T18:25:00+08:00')
        self.assertEqual(g2.returncode, 0, g2.stderr)
        self.assertIn('result=ALREADY_GRADED', g2.stdout)
        self.assertEqual(grades_path.read_bytes(), first_bytes)

    def test_tampered_json_rejected_by_real_jcv_brain(self):
        self.groups_dir.mkdir(mode=0o700)
        prev_obj = make_fake_list_obj('EP86', '2026-12-31')
        prev_obj['大盤這週'] = 9.99  # tamper one number without updating sha
        (self.groups_dir / '族群名單-EP86-2026-12-31.json').write_text(json.dumps(prev_obj, ensure_ascii=False), encoding='utf-8')
        (self.groups_dir / '族群名單-EP86-2026-12-31.md').write_text(make_fake_list_md(prev_obj), encoding='utf-8')
        today_obj = make_fake_list_obj('EP88', '2027-01-08', prev_day='2026-12-31')
        (self.groups_dir / '族群名單-EP88-2027-01-08.json').write_text(json.dumps(today_obj, ensure_ascii=False), encoding='utf-8')
        (self.groups_dir / '族群名單-EP88-2027-01-08.md').write_text(make_fake_list_md(today_obj), encoding='utf-8')

        r = self.run_cli('grade', '--day', '2027-01-08', '--now', '2027-01-08T18:15:00+08:00', use_fake_brain=False)
        self.assertEqual(r.returncode, 1)
        self.assertIn('GRADE_SHA_REJECTED', r.stdout)
        self.assertFalse((self.groups_dir / 'grades.jsonl').exists())
        alerts = self.read_alerts()
        self.assertEqual(len(alerts), 1)
        self.assertIn('指紋', alerts[0]['body'])

    def test_grade_conflict_same_list_sha_stops_and_preserves_old_line(self):
        self.groups_dir.mkdir(mode=0o700)
        prev_obj = make_fake_list_obj('EP86', '2026-12-31')
        (self.groups_dir / '族群名單-EP86-2026-12-31.json').write_text(json.dumps(prev_obj, ensure_ascii=False), encoding='utf-8')
        (self.groups_dir / '族群名單-EP86-2026-12-31.md').write_text(make_fake_list_md(prev_obj), encoding='utf-8')
        today_obj = make_fake_list_obj('EP88', '2027-01-08', prev_day='2026-12-31')
        (self.groups_dir / '族群名單-EP88-2027-01-08.json').write_text(json.dumps(today_obj, ensure_ascii=False), encoding='utf-8')
        (self.groups_dir / '族群名單-EP88-2027-01-08.md').write_text(make_fake_list_md(today_obj), encoding='utf-8')
        old_row = make_fake_grade_obj(prev_obj, '2027-01-08', delta=0.1)
        old_bytes = (json.dumps(old_row, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n').encode('utf-8')
        grades_path = self.groups_dir / 'grades.jsonl'
        grades_path.write_bytes(old_bytes)

        self.set_brain_mode({'grade_delta': 9.5})
        r = self.run_cli('grade', '--day', '2027-01-08', '--now', '2027-01-08T18:15:00+08:00')
        self.assertEqual(r.returncode, 1)
        self.assertIn('GRADE_CONFLICT', r.stdout)
        self.assertEqual(grades_path.read_bytes(), old_bytes)
        self.assertEqual(len(self.read_alerts()), 1)

    def test_grade_truncated_half_line_detected(self):
        self.groups_dir.mkdir(mode=0o700)
        prev_obj = make_fake_list_obj('EP86', '2026-12-31')
        (self.groups_dir / '族群名單-EP86-2026-12-31.json').write_text(json.dumps(prev_obj, ensure_ascii=False), encoding='utf-8')
        (self.groups_dir / '族群名單-EP86-2026-12-31.md').write_text(make_fake_list_md(prev_obj), encoding='utf-8')
        half = b'{"ep":"EP86","list_sha":"'
        grades_path = self.groups_dir / 'grades.jsonl'
        grades_path.write_bytes(half)
        r = self.run_cli('grade', '--day', '2027-01-08', '--now', '2027-01-08T18:15:00+08:00')
        self.assertEqual(r.returncode, 1)
        self.assertIn('LEDGER_TRUNCATED', r.stdout)
        self.assertEqual(grades_path.read_bytes(), half)
        self.assertEqual(len(self.read_alerts()), 1)

    def test_grade_before_2027_01_08_no_prior_ok_and_after_alerts_plus_waits_for_today_list(self):
        r_pre = self.run_cli('grade', '--day', '2026-12-31', '--now', '2026-12-31T18:15:00+08:00')
        self.assertEqual(r_pre.returncode, 0, r_pre.stderr)
        self.assertIn('NO_PRIOR_LIST_BEFORE_LAUNCH', r_pre.stdout)
        self.assertEqual(self.read_alerts(), [])

        r_miss = self.run_cli('grade', '--day', '2027-01-08', '--now', '2027-01-08T18:15:00+08:00')
        self.assertEqual(r_miss.returncode, 1)
        self.assertIn('PRIOR_LIST_MISSING', r_miss.stdout)
        self.assertEqual(len(self.read_alerts()), 1)

        prev_obj = make_fake_list_obj('EP86', '2026-12-31')
        (self.groups_dir / '族群名單-EP86-2026-12-31.json').write_text(json.dumps(prev_obj, ensure_ascii=False), encoding='utf-8')
        (self.groups_dir / '族群名單-EP86-2026-12-31.md').write_text(make_fake_list_md(prev_obj), encoding='utf-8')
        r_wait = self.run_cli(
            'grade', '--day', '2027-01-08', '--now', '2027-01-08T18:15:00+08:00',
            '--clock-step-sec', '600', '--retry-interval-sec', '0',
        )
        self.assertEqual(r_wait.returncode, 1)
        self.assertIn('19:15:00', r_wait.stdout)
        self.assertIn('WAITING_TODAY_LIST', r_wait.stdout)
        self.assertFalse((self.groups_dir / 'grades.jsonl').exists())
        self.assertEqual(len(self.read_alerts()), 2)

    def test_secret_protection_and_no_stock_in_logs_and_permissions_and_lock(self):
        # Bad mode env file rejected
        self.env_file.chmod(0o644)
        r_mode = self.run_cli('list', '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00')
        self.assertEqual(r_mode.returncode, 1)
        self.assertIn('FINMIND_ENV_MODE', r_mode.stdout)
        self.env_file.chmod(0o600)

        # Symlink env file rejected
        sym = self.root / 'sym.env'
        sym.symlink_to(self.env_file)
        r_sym = subprocess.run(
            [sys.executable, '-I', str(WEEKLY_GROUPS), 'list', '--groups-dir', str(self.groups_dir),
             '--finmind-env-file', str(sym), '--registry', str(self.registry),
             '--alert-log', str(self.alert_log), '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00'],
            capture_output=True, text=True, env=self.base_env(),
        )
        self.assertEqual(r_sym.returncode, 1)
        self.assertIn('FINMIND_ENV_SYMLINK', r_sym.stdout)

        # Brain echoes token and fake stock on failure -> none leak into stdout/stderr/alert
        self.set_brain_mode({'echo_token_fail': True})
        r_leak = self.run_cli('list', '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00')
        self.assertEqual(r_leak.returncode, 1)
        combined = r_leak.stdout + r_leak.stderr + self.alert_log.read_text(encoding='utf-8')
        self.assertNotIn(FAKE_TOKEN, combined)
        self.assertNotIn('9999', combined)
        self.assertNotIn('假股甲', combined)

        # On success, brain stdout contains fake stock 9999/假股甲, wrapper output/receipts/alerts must not contain token or brain stdout stocks
        self.set_brain_mode({})
        r_ok = self.run_cli('list', '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00')
        self.assertEqual(r_ok.returncode, 0, r_ok.stderr)
        self.assertNotIn(FAKE_TOKEN, r_ok.stdout + r_ok.stderr)
        self.assertNotIn('9999', r_ok.stdout + r_ok.stderr)
        self.assertNotIn('假股甲', r_ok.stdout + r_ok.stderr)
        for p in self.groups_dir.rglob('*'):
            if p.is_file():
                self.assertNotIn(FAKE_TOKEN, p.read_text(encoding='utf-8', errors='replace'))

        # Lock prevents concurrent run (shared lock; at deadline stops with LOCK_BUSY and alert)
        lock_file = self.groups_dir / '.weekly-groups.lock'
        with lock_file.open('a+b') as fh:
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            r_busy = self.run_cli('list', '--day', '2026-12-31', '--now', '2026-12-31T18:45:00+08:00')
            self.assertEqual(r_busy.returncode, 1)
            self.assertIn('LOCK_BUSY', r_busy.stdout)
            self.assertIn('alert=logged', r_busy.stdout)

        # Real send-ops-alert.mjs path with disabled telegram-channel.json (no network)
        notify_root = self.root / 'notify-root'
        cfg_dir = notify_root / 'data/production-notify'
        cfg_dir.mkdir(parents=True)
        (cfg_dir / 'telegram-channel.json').write_text('{"enabled": false}\n', encoding='utf-8')
        r_alert = self.run_cli(
            'list', '--day', '2028-01-07', '--now', '2028-01-07T17:45:00+08:00',
            '--notification-root', str(notify_root),
            use_alert_log=False,
        )
        self.assertEqual(r_alert.returncode, 1)
        self.assertIn('MISSING_HOLIDAY_SCHEDULE', r_alert.stdout)
        self.assertIn('alert=no_channel', r_alert.stdout)

    def _write_list_pair(self, ep, day, prev_day='2026-12-24'):
        self.groups_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        obj = make_fake_list_obj(ep, day, prev_day=prev_day)
        (self.groups_dir / f'族群名單-{ep}-{day}.json').write_text(json.dumps(obj, ensure_ascii=False), encoding='utf-8')
        (self.groups_dir / f'族群名單-{ep}-{day}.md').write_text(make_fake_list_md(obj), encoding='utf-8')
        return obj

    def test_b1_cny_week_2027_02_01_catchup_and_2027_02_12_grade(self):
        self.set_registry({})
        # 2027-02-01 (Mon) is last trading day before CNY; EP not registered yet -> exit 0, no alert
        r_mon_list = self.run_cli('list', '--day', '2027-02-01', '--now', '2027-02-01T17:45:00+08:00')
        self.assertEqual(r_mon_list.returncode, 0, r_mon_list.stderr)
        self.assertIn('WAITING_REGISTRY_EARLY_WEEK', r_mon_list.stdout)
        self.assertEqual(self.read_alerts(), [])
        self.assertEqual([p.name for p in self.groups_dir.iterdir() if p.name.startswith('族群名單-')], [])

        # 2027-02-01 (Mon) 18:15 grade without today's list -> exit 0, no alert
        self._write_list_pair('EP91', '2027-01-29', prev_day='2027-01-22')
        r_mon_grade = self.run_cli('grade', '--day', '2027-02-01', '--now', '2027-02-01T18:15:00+08:00')
        self.assertEqual(r_mon_grade.returncode, 0, r_mon_grade.stderr)
        self.assertIn('WAITING_TODAY_LIST_EARLY_WEEK', r_mon_grade.stdout)
        self.assertEqual(self.read_alerts(), [])
        self.assertFalse((self.groups_dir / 'grades.jsonl').exists())

        # 2027-02-04 (Thu) 17:45 list starts, EP92 registered at 18:30 -> produces 2027-02-01 at 18:35
        proc = subprocess.Popen(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--groups-dir', str(self.groups_dir),
                '--finmind-env-file', str(self.env_file),
                '--registry', str(self.registry),
                '--drive-api-base', self.api_base,
                '--drive-credentials', str(self.creds),
                '--brain-script', str(self.brain_script),
                '--alert-log', str(self.alert_log),
                '--day', '2027-02-04', '--now', '2027-02-04T17:45:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0.15',
            ],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=self.base_env(),
        )
        lines = []
        for line in proc.stdout:
            lines.append(line.strip())
            if 'attempt=5 ' in line:
                self.set_registry({'ep92': {'episode': 92, 'air_date': '2027-02-05', 'slot_type': 'fri', 'status': 'in_production'}})
        proc.wait(timeout=15)
        stderr_out = proc.stderr.read()
        proc.stdout.close(); proc.stderr.close()
        self.assertEqual(proc.returncode, 0, stderr_out)
        self.assertTrue(any('attempt=6 ' in l and '18:35:00' in l and 'day=2027-02-01' in l and 'result=DONE' in l for l in lines), lines)
        self.assertTrue((self.groups_dir / '族群名單-EP92-2027-02-01.json').is_file())

        # Same day 2027-02-04 18:15 grade completes 2027-01-29 -> 2027-02-01
        r_thu_grade = self.run_cli('grade', '--day', '2027-02-04', '--now', '2027-02-04T18:15:00+08:00')
        self.assertEqual(r_thu_grade.returncode, 0, r_thu_grade.stderr)
        rows = [json.loads(l) for l in (self.groups_dir / 'grades.jsonl').read_text(encoding='utf-8').splitlines()]
        self.assertEqual((rows[0]['基準日'], rows[0]['結算日']), ('2027-01-29', '2027-02-01'))

        # 2027-02-12 (Fri) grade finds 2027-02-01 list and grades it -> 2027-02-12
        self._write_list_pair('EP93', '2027-02-12', prev_day='2027-02-01')
        r_next = self.run_cli('grade', '--day', '2027-02-12', '--now', '2027-02-12T18:15:00+08:00')
        self.assertEqual(r_next.returncode, 0, r_next.stderr)
        rows = [json.loads(l) for l in (self.groups_dir / 'grades.jsonl').read_text(encoding='utf-8').splitlines()]
        self.assertEqual(len(rows), 2)
        self.assertEqual((rows[1]['基準日'], rows[1]['結算日']), ('2027-02-01', '2027-02-12'))

    def test_b1_1231_done_0101_rerun_no_regen_no_recalc_no_alert(self):
        self._write_list_pair('EP85', '2026-12-24', prev_day='2026-12-18')
        self.set_registry({'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}})
        r_list = self.run_cli('list', '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00')
        self.assertEqual(r_list.returncode, 0, r_list.stderr)
        r_grade = self.run_cli('grade', '--day', '2026-12-31', '--now', '2026-12-31T18:15:00+08:00')
        self.assertEqual(r_grade.returncode, 0, r_grade.stderr)
        calls_before = self.brain_calls()
        uploads_before = self.drive_state.uploads
        ledger_before = (self.groups_dir / 'grades.jsonl').read_bytes()

        # Change brain output so a recalc on 1/1 would falsely conflict
        self.set_brain_mode({'grade_delta': 9.5})
        r_list2 = self.run_cli('list', '--day', '2027-01-01', '--now', '2027-01-01T17:45:00+08:00')
        self.assertEqual(r_list2.returncode, 0, r_list2.stderr)
        self.assertIn('local=REUSED_LOCAL', r_list2.stdout)
        self.assertIn('drive=REUSED,REUSED', r_list2.stdout)
        r_grade2 = self.run_cli('grade', '--day', '2027-01-01', '--now', '2027-01-01T18:15:00+08:00')
        self.assertEqual(r_grade2.returncode, 0, r_grade2.stderr)
        self.assertIn('ALREADY_GRADED', r_grade2.stdout)
        self.assertEqual(self.brain_calls(), calls_before)
        self.assertEqual(self.drive_state.uploads, uploads_before)
        self.assertEqual((self.groups_dir / 'grades.jsonl').read_bytes(), ledger_before)
        self.assertEqual(self.read_alerts(), [])

    def test_m1_orphan_md_recovers_and_cleans_stale_tmps_while_corrupt_json_stops(self):
        self.groups_dir.mkdir(mode=0o700)
        (self.groups_dir / '族群名單-EP86-2026-12-31.md').write_text('stale orphan', encoding='utf-8')
        stale = [self.groups_dir / n for n in ('.tmp-groups-old', '.tmp-upload-old', '.tmp-grade-old')]
        for d in stale:
            d.mkdir()
        r = self.run_cli('list', '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00')
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('local=GENERATED', r.stdout)
        self.assertTrue((self.groups_dir / '族群名單-EP86-2026-12-31.json').is_file())
        for d in stale:
            self.assertFalse(d.exists())

        # Corrupt .json or missing .md when .json exists must still stop and alert
        (self.groups_dir / '族群名單-EP86-2026-12-31.md').unlink()
        r_miss_md = self.run_cli('list', '--day', '2026-12-31', '--now', '2026-12-31T17:45:00+08:00')
        self.assertEqual(r_miss_md.returncode, 1)
        self.assertIn('LIST_FILE_MISSING', r_miss_md.stdout)
        self.assertEqual(len(self.read_alerts()), 1)

    def test_m2_fixed_10min_schedule_with_270s_work_hits_1845_and_stops_past_deadline(self):
        self.set_registry({'ep88': {'episode': 88, 'air_date': '2027-01-08', 'slot_type': 'fri', 'status': 'in_production'}})
        self.set_brain_mode({'fail_until': 99, 'fail_msg': '沒有大盤資料'})
        r = self.run_cli(
            'list', '--day', '2027-01-08', '--now', '2027-01-08T17:45:00+08:00',
            '--clock-step-sec', '600', '--retry-interval-sec', '0', '--sim-work-sec', '270',
        )
        self.assertEqual(r.returncode, 1)
        stamps = [line.split(' ')[0].split('T')[1][:8] for line in r.stdout.strip().splitlines()]
        self.assertEqual(stamps, ['17:45:00', '17:55:00', '18:05:00', '18:15:00', '18:25:00', '18:35:00', '18:45:00'])
        self.assertEqual(len(self.read_alerts()), 1)
        self.assertTrue(self.read_alerts()[0]['title'].startswith('【測試】'))
        self.assertNotIn('人工補跑', self.read_alerts()[0]['body'])

        # Work exceeding deadline without a prior --final-round runs exactly one catch-up final round
        self.brain_state.unlink(missing_ok=True)
        r_over = self.run_cli(
            'list', '--day', '2027-01-08', '--now', '2027-01-08T17:45:00+08:00',
            '--clock-step-sec', '600', '--retry-interval-sec', '0', '--sim-work-sec', '3700',
        )
        self.assertEqual(r_over.returncode, 1)
        over_lines = r_over.stdout.strip().splitlines()
        self.assertEqual(len(over_lines), 2, over_lines)
        self.assertTrue(any('attempt=2 ' in l for l in over_lines), over_lines)
        self.assertFalse(any('attempt=3 ' in l for l in over_lines), over_lines)

        # Alarm budget too low (< 120s left after 60s buffer) stops without launching attempt 2
        self.brain_state.unlink(missing_ok=True)
        r_budget = self.run_cli(
            'list', '--day', '2027-01-08', '--now', '2027-01-08T17:45:00+08:00',
            '--clock-step-sec', '600', '--retry-interval-sec', '0',
            '--sim-work-sec', '3700', '--alarm-budget-sec', '3800',
        )
        self.assertEqual(r_budget.returncode, 1)
        self.assertIn('ALARM_BUDGET_EXHAUSTED', r_budget.stdout)
        self.assertEqual(len(r_budget.stdout.strip().splitlines()), 2)
        self.assertEqual(json.loads(self.brain_state.read_text(encoding='utf-8'))['calls'], 1)

    def test_m3_shared_lock_grade_waits_for_list_release(self):
        self._write_list_pair('EP86', '2026-12-31', prev_day='2026-12-24')
        self._write_list_pair('EP88', '2027-01-08', prev_day='2026-12-31')
        lock_file = self.groups_dir / '.weekly-groups.lock'
        fh = lock_file.open('a+b')
        fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        try:
            proc = subprocess.Popen(
                [
                    sys.executable, '-I', str(WEEKLY_GROUPS), 'grade',
                    '--groups-dir', str(self.groups_dir),
                    '--finmind-env-file', str(self.env_file),
                    '--brain-script', str(self.brain_script),
                    '--alert-log', str(self.alert_log),
                    '--day', '2027-01-08', '--now', '2027-01-08T18:15:00+08:00',
                    '--clock-step-sec', '600', '--retry-interval-sec', '0.15',
                ],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=self.base_env(),
            )
            lines = []
            for line in proc.stdout:
                lines.append(line.strip())
                if 'LOCK_BUSY' in line and fh is not None:
                    fh.close()
                    fh = None
            proc.wait(timeout=15)
            stderr_out = proc.stderr.read()
            proc.stdout.close(); proc.stderr.close()
            self.assertEqual(proc.returncode, 0, stderr_out)
            self.assertTrue(any('attempt=1' in l and 'LOCK_BUSY' in l for l in lines), lines)
            self.assertTrue(any('attempt=2' in l and '18:25:00' in l and 'result=DONE' in l for l in lines), lines)
            self.assertEqual(len((self.groups_dir / 'grades.jsonl').read_text(encoding='utf-8').splitlines()), 1)
        finally:
            if fh is not None:
                fh.close()

    def test_m4_alerts_without_day_include_taipei_date_across_weeks(self):
        missing_env = self.root / 'missing.env'
        for now_iso, exp_day in (('2027-01-08T17:45:00+08:00', '2027-01-08'), ('2027-01-15T17:45:00+08:00', '2027-01-15')):
            r = subprocess.run(
                [sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                 '--groups-dir', str(self.groups_dir), '--finmind-env-file', str(missing_env),
                 '--registry', str(self.registry), '--alert-log', str(self.alert_log), '--now', now_iso],
                capture_output=True, text=True, env=self.base_env(), timeout=15,
            )
            self.assertEqual(r.returncode, 1)
            self.assertIn(f'day={exp_day}', r.stdout)
            self.assertIn('alert=logged', r.stdout)
        alerts = self.read_alerts()
        self.assertEqual(len(alerts), 2)
        self.assertIn('2027-01-08', alerts[0]['body'])
        self.assertIn('2027-01-15', alerts[1]['body'])
        self.assertNotEqual(alerts[0]['body'], alerts[1]['body'])

    def test_m1_m2_m3_minor_fixes(self):
        # m1: LOCAL_FILE_UNREADABLE is NOT retryable
        spec = importlib.util.spec_from_file_location('wg_mod_chk', str(WEEKLY_GROUPS))
        wg_mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(wg_mod)
        self.assertEqual(wg_mod.TRANSIENT_UPLOAD_ERRORS, frozenset({'DRIVE_READ_FAILED', 'TOKEN_REFRESH_TRANSPORT'}))

        # m3: --confirmed-last-day works on non-Friday, and grade accepts --list-day
        self._write_list_pair('EP95', '2027-01-07', prev_day='2026-12-31')
        self._write_list_pair('EP96', '2027-01-14', prev_day='2027-01-07')
        r_grade = self.run_cli(
            'grade', '--day', '2027-01-14', '--confirmed-last-day', '--list-day', '2027-01-07',
            '--now', '2027-01-14T18:15:00+08:00',
        )
        self.assertEqual(r_grade.returncode, 0, r_grade.stderr)
        row = json.loads((self.groups_dir / 'grades.jsonl').read_text(encoding='utf-8').strip())
        self.assertEqual((row['基準日'], row['結算日']), ('2027-01-07', '2027-01-14'))

        # m3: typhoon hint on list WAITING_INDEX_DATA
        self.set_registry({'ep88': {'episode': 88, 'air_date': '2027-01-08', 'slot_type': 'fri', 'status': 'in_production'}})
        self.set_brain_mode({'fail_until': 99, 'fail_msg': '沒有大盤資料'})
        r_hint = self.run_cli(
            'list', '--day', '2027-01-08', '--now', '2027-01-08T18:45:00+08:00',
        )
        self.assertEqual(r_hint.returncode, 1)
        self.assertIn('alert=logged', r_hint.stdout)
        self.assertNotIn('人工補跑', r_hint.stdout)
        self.assertTrue(self.read_alerts()[-1]['title'].startswith('【測試】'))
        self.assertNotIn('人工補跑', self.read_alerts()[-1]['body'])
        # Formal manual_rerun_hint still emits --confirmed-last-day
        formal_args = wg_mod.build_parser().parse_args([
            'list', '--registry', str(self.registry), '--finmind-env-file', str(self.env_file),
            '--groups-dir', str(self.groups_dir), '--day', '2027-01-08',
        ])
        self.assertFalse(wg_mod._is_test_run(formal_args))
        hint_formal = wg_mod.manual_rerun_hint(formal_args, '2027-01-08', typhoon_hint=True)
        self.assertIn('--confirmed-last-day', hint_formal)
        import shlex as _shlex
        self.assertEqual(_shlex.split(hint_formal.split('人工補跑：', 1)[1].split('（', 1)[0])[0], sys.executable)

    def test_b2_no_undefined_globals_static_check(self):
        import builtins
        import symtable
        src = WEEKLY_GROUPS.read_text(encoding='utf-8')
        top = symtable.symtable(src, str(WEEKLY_GROUPS), 'exec')
        defined = {
            s.get_name() for s in top.get_symbols()
            if s.is_assigned() or s.is_imported() or s.is_namespace()
        } | set(dir(builtins)) | {'__file__', '__name__'}
        missing = set()
        def walk(table):
            for s in table.get_symbols():
                if s.is_referenced() and (s.is_global() or (table is top and not s.is_local())):
                    if s.get_name() not in defined:
                        missing.add((table.get_name(), s.get_name()))
            for child in table.get_children():
                walk(child)
        walk(top)
        self.assertEqual(missing, set(), f'Undefined global references: {sorted(missing)}')

    def test_b3_prev_close_mismatch_stops_and_cny_passes(self):
        self._write_list_pair('EP86', '2026-12-31', prev_day='2026-12-24')
        self._write_list_pair('EP88', '2027-01-08', prev_day='2026-12-31')
        self._write_list_pair('EP89', '2027-01-15', prev_day='2027-01-08')
        # Wrong manual --list-day 2026-12-31 on 2027-01-15 -> stop, no ledger row
        r_bad_flag = self.run_cli('grade', '--day', '2027-01-15', '--list-day', '2026-12-31',
                                  '--now', '2027-01-15T18:15:00+08:00')
        self.assertEqual(r_bad_flag.returncode, 1)
        self.assertIn('PREV_DAY_MISMATCH', r_bad_flag.stdout)
        self.assertFalse((self.groups_dir / 'grades.jsonl').exists())
        self.assertEqual(len(self.read_alerts()), 1)

        # Even without --list-day, mismatched 上週收盤 in today's list stops
        self._write_list_pair('EP89', '2027-01-15', prev_day='2026-12-31')
        r_bad_auto = self.run_cli('grade', '--day', '2027-01-15', '--now', '2027-01-15T18:15:00+08:00')
        self.assertEqual(r_bad_auto.returncode, 1)
        self.assertIn('PREV_DAY_MISMATCH', r_bad_auto.stdout)
        self.assertFalse((self.groups_dir / 'grades.jsonl').exists())
        self.assertEqual(len(self.read_alerts()), 2)

        # CNY week: 2027-02-12 (上週收盤=2027-02-01) grading 2027-02-01 passes
        self._write_list_pair('EP92', '2027-02-01', prev_day='2027-01-29')
        self._write_list_pair('EP93', '2027-02-12', prev_day='2027-02-01')
        r_cny = self.run_cli('grade', '--day', '2027-02-12', '--now', '2027-02-12T18:15:00+08:00')
        self.assertEqual(r_cny.returncode, 0, r_cny.stderr)
        row = json.loads((self.groups_dir / 'grades.jsonl').read_text(encoding='utf-8').strip())
        self.assertEqual((row['基準日'], row['結算日']), ('2027-02-01', '2027-02-12'))

    def test_m5_grade_corrupt_or_incomplete_today_list_stops_immediately_even_mon_to_wed(self):
        self._write_list_pair('EP86', '2026-12-31', prev_day='2026-12-24')
        self._write_list_pair('EP91', '2027-01-29', prev_day='2027-01-22')
        alert_n = 0
        for day_str, now_iso in (('2027-01-08', '2027-01-08T18:15:00+08:00'), ('2027-02-01', '2027-02-01T18:15:00+08:00')):
            # Corrupt JSON (bad SHA) -> immediate stop on attempt 1, alert
            obj = self._write_list_pair('EP99', day_str, prev_day='2026-12-31')
            obj['大盤這週'] = 9.99
            (self.groups_dir / f'族群名單-EP99-{day_str}.json').write_text(json.dumps(obj, ensure_ascii=False), encoding='utf-8')
            r_sha = self.run_cli('grade', '--day', day_str, '--now', now_iso, '--clock-step-sec', '600', '--retry-interval-sec', '0')
            self.assertEqual(r_sha.returncode, 1)
            self.assertIn('LIST_SHA_MISMATCH', r_sha.stdout)
            self.assertNotIn('attempt=2', r_sha.stdout)
            alert_n += 1
            self.assertEqual(len(self.read_alerts()), alert_n)

            # Valid JSON, missing .md -> immediate stop on attempt 1, alert
            self._write_list_pair('EP99', day_str, prev_day='2026-12-31')
            (self.groups_dir / f'族群名單-EP99-{day_str}.md').unlink()
            r_md = self.run_cli('grade', '--day', day_str, '--now', now_iso, '--clock-step-sec', '600', '--retry-interval-sec', '0')
            self.assertEqual(r_md.returncode, 1)
            self.assertIn('LIST_FILE_MISSING', r_md.stdout)
            self.assertNotIn('attempt=2', r_md.stdout)
            alert_n += 1
            self.assertEqual(len(self.read_alerts()), alert_n)

    def test_m4_m5_run_date_in_alert_and_manual_flags_preserved(self):
        # m4: 2/4 and 2/5 both fail WAITING_REGISTRY for base=2027-02-01 -> bodies include run date and differ
        self.set_registry({})
        for day_str in ('2027-02-04', '2027-02-05'):
            r = self.run_cli('list', '--day', day_str, '--now', f'{day_str}T18:45:00+08:00')
            self.assertEqual(r.returncode, 1)
        a0, a1 = self.read_alerts()
        self.assertIn('2027-02-01', a0['body'])
        self.assertIn('2027-02-04', a0['body'])
        self.assertIn('2027-02-01', a1['body'])
        self.assertIn('2027-02-05', a1['body'])
        self.assertNotEqual(a0['body'], a1['body'])

        # m5: manual flags preserved in rerun hint on failure
        self._write_list_pair('EP95', '2027-01-07', prev_day='2026-12-31')
        self._write_list_pair('EP96', '2027-01-14', prev_day='2027-01-07')
        self.set_brain_mode({'fail_until': 99, 'fail_msg': 'RuntimeError: FinMind TaiwanStockPriceAdj 抓不到（TimeoutError）'})
        r_g = self.run_cli('grade', '--day', '2027-01-14', '--confirmed-last-day', '--list-day', '2027-01-07',
                           '--now', '2027-01-14T19:15:00+08:00')
        self.assertEqual(r_g.returncode, 1)
        hint_g = self.read_alerts()[-1]['body']
        self.assertIn('--day 2027-01-14', hint_g)
        self.assertIn('--confirmed-last-day', hint_g)
        self.assertIn('--list-day 2027-01-07', hint_g)

        missing_env = self.root / 'missing.env'
        r_l = subprocess.run(
            [sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
             '--groups-dir', str(self.groups_dir), '--finmind-env-file', str(missing_env),
             '--registry', str(self.registry), '--alert-log', str(self.alert_log),
             '--day', '2027-01-07', '--confirmed-last-day', '--now', '2027-01-07T18:45:00+08:00'],
            capture_output=True, text=True, env=self.base_env(), timeout=15,
        )
        self.assertEqual(r_l.returncode, 1)
        hint_l = self.read_alerts()[-1]['body']
        self.assertTrue(hint_l.startswith('【測試】'), hint_l)
        self.assertNotIn('人工補跑', hint_l)

        # m4 (manual --day 2027-02-01 run on 2/4 and 2/5): real clock date differs in alert body
        self._write_list_pair('EP91', '2027-01-29', prev_day='2027-01-22')
        bad_obj = self._write_list_pair('EP92', '2027-02-01', prev_day='2027-01-29')
        bad_obj['大盤這週'] = 9.99
        (self.groups_dir / '族群名單-EP92-2027-02-01.json').write_text(json.dumps(bad_obj, ensure_ascii=False), encoding='utf-8')
        m4_alerts = []
        for exec_d in ('2027-02-04', '2027-02-05'):
            r_m = self.run_cli('grade', '--day', '2027-02-01', '--now', f'{exec_d}T19:15:00+08:00')
            self.assertEqual(r_m.returncode, 1)
            m4_alerts.append(self.read_alerts()[-1]['body'])
        self.assertIn('執行 2027-02-04', m4_alerts[0])
        self.assertIn('執行 2027-02-05', m4_alerts[1])
        self.assertIn('2027-02-01', m4_alerts[0])
        self.assertIn('2027-02-01', m4_alerts[1])
        self.assertNotEqual(m4_alerts[0], m4_alerts[1])

        # Outer SafeError path also uses clock.now() execution date
        outer_alerts = []
        for exec_d in ('2027-02-04', '2027-02-05'):
            r_o = subprocess.run(
                [sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                 '--groups-dir', str(self.groups_dir), '--finmind-env-file', str(missing_env),
                 '--registry', str(self.registry), '--alert-log', str(self.alert_log),
                 '--day', '2027-02-01', '--now', f'{exec_d}T19:15:00+08:00'],
                capture_output=True, text=True, env=self.base_env(), timeout=15,
            )
            self.assertEqual(r_o.returncode, 1)
            outer_alerts.append(self.read_alerts()[-1]['body'])
        self.assertIn('執行 2027-02-04', outer_alerts[0])
        self.assertIn('執行 2027-02-05', outer_alerts[1])
        self.assertNotEqual(outer_alerts[0], outer_alerts[1])

        # m5 (shlex.join + spaces + no angle brackets + preserve confirmed --day)
        import shlex
        spec = importlib.util.spec_from_file_location('wg_mod_m5', str(WEEKLY_GROUPS))
        wg_mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(wg_mod)
        sp_groups = self.root / 'My Groups'
        sp_env_dir = self.root / 'My Folder'
        sp_env_dir.mkdir(mode=0o700)
        sp_env = sp_env_dir / 'k.env'
        sp_env.write_text(f'FINMIND_TOKEN="{FAKE_TOKEN}"\n', encoding='utf-8')
        sp_env.chmod(0o600)
        sp_groups.mkdir(mode=0o700)
        for ep_n, d_n, pd_n in (('EP95', '2027-01-07', '2026-12-31'), ('EP96', '2027-01-14', '2027-01-07')):
            o = make_fake_list_obj(ep_n, d_n, prev_day=pd_n)
            (sp_groups / f'族群名單-{ep_n}-{d_n}.json').write_text(json.dumps(o, ensure_ascii=False), encoding='utf-8')
            (sp_groups / f'族群名單-{ep_n}-{d_n}.md').write_text(make_fake_list_md(o), encoding='utf-8')
        self.set_brain_mode({'fail_until': 99, 'fail_msg': '大盤資料不齊'})
        r_sp_g = subprocess.run(
            [sys.executable, '-I', str(WEEKLY_GROUPS), 'grade',
             '--groups-dir', str(sp_groups), '--finmind-env-file', str(sp_env),
             '--brain-script', str(self.brain_script), '--alert-log', str(self.alert_log),
             '--day', '2027-01-14', '--confirmed-last-day', '--list-day', '2027-01-07',
             '--now', '2027-01-14T19:15:00+08:00'],
            capture_output=True, text=True, env=self.base_env(), timeout=15,
        )
        self.assertEqual(r_sp_g.returncode, 1)
        body_sp_g = self.read_alerts()[-1]['body']
        self.assertNotIn('<', body_sp_g)
        self.assertNotIn('>', body_sp_g)
        cmd_g = body_sp_g.split('人工補跑：', 1)[1].split('（', 1)[0]
        parsed_g = wg_mod.build_parser().parse_args(shlex.split(cmd_g)[3:])
        self.assertEqual(parsed_g.cmd, 'grade')
        self.assertEqual(parsed_g.day, '2027-01-14')
        self.assertTrue(parsed_g.confirmed_last_day)
        self.assertEqual(parsed_g.list_day, '2027-01-07')
        self.assertEqual(parsed_g.groups_dir, sp_groups)
        self.assertEqual(parsed_g.finmind_env_file, sp_env)

        # Unconfirmed WAITING_INDEX_DATA uses YYYY-MM-DD (no angle brackets) + note + quoted space paths
        self.set_registry({'ep88': {'episode': 88, 'air_date': '2027-01-08', 'slot_type': 'fri', 'status': 'in_production'}})
        self.set_brain_mode({'fail_until': 99, 'fail_msg': '沒有大盤資料'})
        r_sp_l = subprocess.run(
            [sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
             '--groups-dir', str(sp_groups), '--registry', str(self.registry),
             '--finmind-env-file', str(sp_env), '--brain-script', str(self.brain_script),
             '--alert-log', str(self.alert_log), '--day', '2027-01-08', '--now', '2027-01-08T18:45:00+08:00'],
            capture_output=True, text=True, env=self.base_env(), timeout=15,
        )
        self.assertEqual(r_sp_l.returncode, 1)
        body_sp_l = self.read_alerts()[-1]['body']
        self.assertTrue(body_sp_l.startswith('【測試】'), body_sp_l)
        self.assertNotIn('人工補跑', body_sp_l)
        # Formal manual_rerun_hint quotes space paths, uses YYYY-MM-DD (no angle brackets), and preserves flags
        formal_sp = wg_mod.build_parser().parse_args([
            'list', '--groups-dir', str(sp_groups), '--registry', str(self.registry),
            '--finmind-env-file', str(sp_env), '--day', '2027-01-08',
        ])
        self.assertFalse(wg_mod._is_test_run(formal_sp))
        hint_sp = wg_mod.manual_rerun_hint(formal_sp, '2027-01-08', typhoon_hint=True)
        self.assertNotIn('<', hint_sp)
        self.assertNotIn('>', hint_sp)
        self.assertIn('把 YYYY-MM-DD 換成實際最後交易日', hint_sp)
        cmd_l = hint_sp.split('人工補跑：', 1)[1].split('（', 1)[0]
        parsed_l = wg_mod.build_parser().parse_args(shlex.split(cmd_l)[3:])
        self.assertEqual(parsed_l.cmd, 'list')
        self.assertEqual(parsed_l.day, 'YYYY-MM-DD')
        self.assertTrue(parsed_l.confirmed_last_day)
        self.assertEqual(parsed_l.groups_dir, sp_groups)
        self.assertEqual(parsed_l.finmind_env_file, sp_env)

    def test_inbox_folder_override_and_validation(self):
        alt_id = 'fakealtinbox123456'
        self.drive_state.files[alt_id] = {'id': alt_id, 'name': alt_id, 'mimeType': FOLDER_MIME, 'parents': [], 'data': None}
        r_bad = self.run_cli('list', '--day', '2026-12-31', '--now', '2026-12-31T14:00:00+08:00', '--inbox-folder', 'bad!')
        self.assertEqual(r_bad.returncode, 1)
        self.assertIn('INVALID_INBOX_FOLDER', r_bad.stdout)
        self.assertEqual(self.drive_state.uploads, 0)

        r_ok = self.run_cli('list', '--day', '2026-12-31', '--now', '2026-12-31T14:00:00+08:00', '--inbox-folder', alt_id)
        self.assertEqual(r_ok.returncode, 0, r_ok.stderr)
        self.assertEqual(self.drive_state.children_names(), [])
        alt_children = sorted(v['name'] for v in self.drive_state.files.values() if alt_id in v.get('parents', []))
        self.assertEqual(alt_children, ['族群名單-EP86-2026-12-31.json', '族群名單-EP86-2026-12-31.md'])

    def test_calendar_emergency_closures_move_last_trading_day(self):
        spec = importlib.util.spec_from_file_location('wg_emerg_mod', str(WEEKLY_GROUPS))
        wg_mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(wg_mod)
        holiday_dir = REPO / 'podcast/tools/lib/twse-holiday-schedule'
        self.assertEqual(wg_mod.week_last_trading_day(dt.date.fromisoformat('2026-10-23'), holiday_dir), '2026-10-22')
        self.assertEqual(wg_mod.week_last_trading_day(dt.date.fromisoformat('2026-07-10'), holiday_dir), '2026-07-09')

        # 2026-10-22 (Thu) generates the week's list; 2026-10-23 (Fri) reuses it without regenerating.
        self.set_registry({'ep66': {'episode': 66, 'air_date': '2026-10-23', 'slot_type': 'fri', 'status': 'in_production'}})
        ok_thu = self.run_cli('list', '--day', '2026-10-22', '--now', '2026-10-22T17:45:00+08:00')
        self.assertEqual(ok_thu.returncode, 0, ok_thu.stderr)
        self.assertTrue((self.groups_dir / '族群名單-EP66-2026-10-22.json').is_file())
        self.assertEqual(self.drive_state.uploads, 2)
        ok_fri = self.run_cli('list', '--day', '2026-10-23', '--now', '2026-10-23T17:45:00+08:00')
        self.assertEqual(ok_fri.returncode, 0, ok_fri.stderr)
        self.assertIn('local=REUSED_LOCAL', ok_fri.stdout)
        self.assertIn('drive=REUSED,REUSED', ok_fri.stdout)
        self.assertEqual(self.drive_state.uploads, 2)
        self.assertEqual(self.brain_calls(), 1)


class WeeklyGroupsAlertTitleTest(unittest.TestCase):
    """Sandbox-safe unit tests for JP-136 upload vs generate alert title."""

    def setUp(self):
        from unittest.mock import patch
        override = patch.dict(os.environ, {'PODCAST_PYTHON_BIN': sys.executable})
        override.start()
        self.addCleanup(override.stop)

    def _load_wg(self):
        spec = importlib.util.spec_from_file_location('wg_alert_title_mod', str(WEEKLY_GROUPS))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod

    def _base_args(self, wg, root: Path):
        groups_dir = root / 'groups'
        groups_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        env_file = root / 'finmind.env'
        env_file.write_text(f'FINMIND_TOKEN={FAKE_TOKEN}\n', encoding='utf-8')
        env_file.chmod(0o600)
        reg = root / 'episode-registry.json'
        reg.write_text(json.dumps({
            'active_episode': 'ep86',
            'episodes': {'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}},
        }), encoding='utf-8')
        args = wg.build_parser().parse_args([
            'list',
            '--groups-dir', str(groups_dir),
            '--finmind-env-file', str(env_file),
            '--registry', str(reg),
            '--holiday-dir', str(REPO / 'podcast/tools/lib/twse-holiday-schedule'),
            '--day', '2026-12-31',
            '--now', '2026-12-31T18:45:00+08:00',
            '--deadline', '18:45',
        ])
        return args, groups_dir

    def test_certificate_failure_in_list_and_grade_reaches_alert(self):
        from unittest.mock import patch
        wg = self._load_wg()
        real_run = subprocess.run
        finmind = 'api.finmindtrade.com'
        google = 'www.googleapis.com'
        for mode, host, reason, timeout in (
            ('list', 'www.twse.com.tw', '全市場股價還沒齊', False),
            ('grade', google, '大盤資料不齊', False),
            ('grade', finmind, 'FinMind 暫時抓不到', False),
            ('grade', finmind, 'FinMind 暫時抓不到', True),
        ):
            with self.subTest(mode=mode, host=host, timeout=timeout), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                args, groups = self._base_args(wg, root)
                args.cmd = mode
                if mode == 'grade':
                    args.brain_script = BRAIN_SCRIPT
                    args.list_day = '2026-12-24'
                    obj = make_fake_list_obj('EP86', '2026-12-31')
                    (groups / '族群名單-EP86-2026-12-31.json').write_text(json.dumps(obj))
                    (groups / '族群名單-EP86-2026-12-31.md').write_text(make_fake_list_md(obj))
                    prior = make_fake_list_obj('EP85', args.list_day)
                    (groups / '族群名單-EP85-2026-12-24.json').write_text(json.dumps(prior))

                # Run the real child. Its error handling drops the certificate reason.
                child = root / 'offline.py'
                child.write_text("""
import io, runpy, ssl, sys, time, urllib.error, urllib.request
def fetch(request, **kwargs):
    if sys.argv[1] == 'grade' and """ + repr(host == google) + """:
        return io.BytesIO(b'{"status":200,"data":[]}')
    if sys.argv[1] == 'groups' and 'finmindtrade' in request.full_url:
        return io.BytesIO(b'{"status":200,"data":[{"date":"2026-12-24"}]}')
    raise urllib.error.URLError(ssl.SSLCertVerificationError('private-detail'))
urllib.request.urlopen = fetch
time.sleep = lambda seconds: None
runpy.run_path(""" + repr(str(args.brain_script)) + """, run_name='__main__')
""")
                args.brain_script = child
                args.notification_root = root
                config = root / 'data/production-notify/telegram-channel.json'
                config.parent.mkdir(parents=True)
                config.write_text(json.dumps({'enabled': True, 'env_file': str(root / 'unused')}))
                # Capture the complete wire text before any external request.
                sender = root / 'sender.mjs'
                sender.write_text(f"""
import {{ sendOpsAlert as send }} from '{wg.TOOLS_DIR.as_uri()}/send-ops-alert.mjs'
import {{ telegramTransport }} from '{wg.TOOLS_DIR.as_uri()}/lib/telegram-transport.mjs'
import fs from 'node:fs'
const transport = telegramTransport({{
  credentials: {{ token: 'fixture', chat: 'fixture' }},
  fetchImpl: async (_, request) => {{
    fs.writeFileSync(new URL('sent.txt', import.meta.url), JSON.parse(request.body).text)
    return {{ status: 200, json: async () => ({{ ok: true }}) }}
  }}
}})
export const sendOpsAlert = args => send({{ ...args, transport, now: new Date('2026-12-31T18:45:00+08:00') }})
""")
                probes = []

                def offline(cmd, **kwargs):
                    if str(wg.TOOLS_DIR / 'check-pinned-python-tls.py') in cmd:
                        probes.append(cmd)
                        self.assertEqual(cmd[0], sys.executable)
                        self.assertEqual(cmd[-1], 'drive-feed')
                        self.assertLessEqual(kwargs['timeout'], 30)
                        import io, ssl
                        pin = wg._load('wg_pin', 'lib/pinned_python.py')
                        out = io.StringIO()

                        def probe(name, ctx, timeout):
                            if name in {host, google}:
                                raise ssl.SSLCertVerificationError('private-detail')

                        hosts = [finmind] if timeout else sorted({host, google, finmind})
                        status = pin.probe_tls_hosts(hosts, probe, None, 2, out, pin.tls_cert_markers())
                        if timeout:
                            raise subprocess.TimeoutExpired(cmd, 30, output=out.getvalue().encode())
                        return subprocess.CompletedProcess(cmd, status, out.getvalue(), '')
                    result = real_run(cmd, **kwargs)
                    if str(child) in cmd:
                        self.assertIn('大盤資料不齊' if host == google else 'URLError', result.stderr)
                        self.assertNotIn('private-detail', result.stderr)
                    return result

                clock = wg.Clock('2026-12-31T18:45:00+08:00', 0)
                command = wg.cmd_list if mode == 'list' else wg.cmd_grade
                with patch.object(wg, 'SEND_OPS_ALERT_SCRIPT', sender), \
                        patch.object(wg._drive_cycle(), 'valid_notification_root', return_value=True), \
                        patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '0'}), \
                        patch.object(subprocess, 'run', side_effect=offline):
                    self.assertEqual(command(args, clock, dt.date(2026, 12, 31)), 1)
                text = (root / 'sent.txt').read_text()
                if host == google:
                    self.assertEqual(text.splitlines()[0], '每週族群對答案失敗')
                    self.assertNotIn('CERTIFICATE_VERIFY_FAILED', text)
                else:
                    self.assertRegex(text.splitlines()[0], '憑證.*-ca2')
                    self.assertIn('CERTIFICATE_VERIFY_FAILED：' + host, text)
                self.assertNotIn(google, text)
                self.assertIn(reason, text)
                self.assertNotIn('private-detail', text)
                self.assertEqual(len(probes), 1)

    def test_tls_hosts_follow_each_command(self):
        from unittest.mock import patch
        wg = self._load_wg()
        pin = wg._load('wg_pin', 'lib/pinned_python.py')
        hosts = pin.tls_hosts(wg.TOOLS_DIR / 'lib/pinned-python.json', 'drive-feed')
        failures = '\n'.join(f'{host}｜不通｜SSLCertVerificationError: untrusted' for host in hosts)
        with patch.object(pin, 'check_pinned_python_tls', return_value=(failures, False)) as check:
            self.assertCountEqual(wg._data_tls_failures('list')[0],
                                  ['api.finmindtrade.com', 'www.twse.com.tw', 'www.tpex.org.tw'])
            self.assertEqual(wg._data_tls_failures('grade')[0], ['api.finmindtrade.com'])
            check.assert_called_with(REPO, 'drive-feed')

    def test_tls_unavailable_preserves_original_alert_and_logs_once(self):
        from unittest.mock import patch
        wg = self._load_wg()
        with tempfile.TemporaryDirectory() as tmp:
            args, _ = self._base_args(wg, Path(tmp))
            args.cmd = 'grade'
            for failure in (OSError(), subprocess.TimeoutExpired('probe', 30),
                            subprocess.CompletedProcess([], 1, 'other.invalid｜不通｜TimeoutError', ''),
                            subprocess.CompletedProcess([], 2, 'TLS_ENV｜不通｜cafile', ''),
                            subprocess.CompletedProcess([], 2, 'TLS_CONFIG｜不通｜缺少或無效的 tls_cert_markers', '')):
                with self.subTest(failure=failure), patch.object(subprocess, 'run', side_effect=[failure]) as check, \
                        patch.object(wg, 'send_ops_alert', return_value={'action': 'notified'}) as alert, \
                        patch.object(wg, 'log_event') as log:
                    wg._emit_alert_and_log('2026-12-31T18:45:00+08:00', args, ep='EP85', day_str='2026-12-31',
                                           attempt=3, code='WAITING_FINMIND', title='標題', body='原文')
                    check.assert_called_once()
                    self.assertEqual(alert.call_args.args, ('標題', '原文'))
                    self.assertEqual(log.call_count, 2)
                    self.assertIn('TLS', log.call_args_list[0].kwargs['result'])

    def test_tls_probe_only_for_failed_fetch(self):
        from unittest.mock import patch
        wg = self._load_wg()
        with tempfile.TemporaryDirectory() as tmp:
            args, _ = self._base_args(wg, Path(tmp))
            args.cmd = 'grade'
            with patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, '', '')) as check, \
                    patch.object(wg, 'send_ops_alert', return_value={'action': 'notified'}) as alert:
                for code in ('GRADE_SHA_REJECTED', 'WAITING_TODAY_LIST', 'WAITING_REGISTRY', 'WAITING_INDEX_DATA'):
                    wg._emit_alert_and_log('2026-12-31T18:45:00+08:00', args, ep='EP85', day_str='2026-12-31',
                                           attempt=1, code=code, title='標題', body='原文')
                check.assert_called_once()
                self.assertEqual(alert.call_count, 4)
                self.assertEqual(alert.call_args.args, ('標題', '原文'))

    def test_certificate_failure_in_list_upload_reaches_alert(self):
        from unittest.mock import patch
        wg = self._load_wg()
        with tempfile.TemporaryDirectory() as tmp:
            args, groups = self._base_args(wg, Path(tmp))
            obj = make_fake_list_obj('EP86', '2026-12-31')
            (groups / '族群名單-EP86-2026-12-31.json').write_text(json.dumps(obj))
            (groups / '族群名單-EP86-2026-12-31.md').write_text(make_fake_list_md(obj))

            def upload(cmd, **kwargs):
                receipt = Path(cmd[cmd.index('--receipt') + 1])
                receipt.write_text(json.dumps({'error': 'TOKEN_REFRESH_TRANSPORT', 'write_state': 'NOT_WRITTEN',
                                               'error_detail': 'CERTIFICATE_VERIFY_FAILED'}))
                return subprocess.CompletedProcess(cmd, 2, '', '')

            clock = wg.Clock('2026-12-31T18:45:00+08:00', 0)
            with patch.object(wg.subprocess, 'run', side_effect=upload), \
                    patch.object(wg, 'send_ops_alert', return_value={'action': 'notified'}) as alert:
                self.assertEqual(wg.cmd_list(args, clock, dt.date(2026, 12, 31)), 1)
            self.assertIn('CERTIFICATE_VERIFY_FAILED', alert.call_args.args[1])

    def test_upload_failure_uses_upload_title_without_no_substitute_note(self):
        from unittest.mock import patch
        wg = self._load_wg()
        with tempfile.TemporaryDirectory() as tmp:
            args, groups_dir = self._base_args(wg, Path(tmp))
            obj = make_fake_list_obj('EP86', '2026-12-31')
            (groups_dir / '族群名單-EP86-2026-12-31.json').write_text(json.dumps(obj, ensure_ascii=False), encoding='utf-8')
            (groups_dir / '族群名單-EP86-2026-12-31.md').write_text(make_fake_list_md(obj), encoding='utf-8')
            captured = []

            def fake_emit(*_a, **kw):
                captured.append(kw)

            clock = wg.Clock('2026-12-31T18:45:00+08:00', 0)
            with patch.object(wg, 'upload_groups_pair', side_effect=wg.SafeError('UPLOAD_FAILED', 'Drive 上傳失敗', retryable=True)), \
                 patch.object(wg, '_emit_alert_and_log', side_effect=fake_emit):
                rc = wg.cmd_list(args, clock, dt.date.fromisoformat('2026-12-31'))
            self.assertEqual(rc, 1)
            self.assertEqual(len(captured), 1)
            self.assertEqual(captured[0]['title'], '每週族群名單上傳失敗')
            self.assertNotIn('（不拿前一天頂替）', captured[0]['body'])

    def test_generate_failure_keeps_not_generated_title_with_no_substitute_note(self):
        from unittest.mock import patch
        wg = self._load_wg()
        with tempfile.TemporaryDirectory() as tmp:
            args, _groups_dir = self._base_args(wg, Path(tmp))
            captured = []

            def fake_emit(*_a, **kw):
                captured.append(kw)

            clock = wg.Clock('2026-12-31T18:45:00+08:00', 0)
            with patch.object(wg, 'run_brain', side_effect=wg.SafeError('WAITING_INDEX_DATA', '大盤資料還沒出來', retryable=True)), \
                 patch.object(wg, '_emit_alert_and_log', side_effect=fake_emit):
                rc = wg.cmd_list(args, clock, dt.date.fromisoformat('2026-12-31'))
            self.assertEqual(rc, 1)
            self.assertEqual(len(captured), 1)
            self.assertEqual(captured[0]['title'], '每週族群名單未產出')
            self.assertIn('（不拿前一天頂替）', captured[0]['body'])


if __name__ == '__main__':
    unittest.main()
