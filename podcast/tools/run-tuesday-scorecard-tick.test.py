#!/usr/bin/env python3
"""JP-66 offline tests for the formal Tuesday scorecard timer entry. No network, no unit installed.

The end-to-end class copies every manifest file into a temporary manifest-only tree (as the deploy
controller installs it), pins it like production, and runs the real JP-65 runner + Node writer
against a fake Notion: Node is started through a wrapper that preloads a fetch replacement and
refuses every other socket, so nothing can leave the machine.
"""
import sys
sys.dont_write_bytecode = True
import argparse, datetime, hashlib, importlib.util, json, os, re, shutil, socket, subprocess, tempfile, unittest
from pathlib import Path
from zoneinfo import ZoneInfo

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parents[1]
TAIPEI = ZoneInfo('Asia/Taipei')
UNIT_DIR = ROOT / 'deploy/systemd-user-formal'
SERVICE = UNIT_DIR / 'jcv-podcast-tuesday-scorecard.service'
TIMER = UNIT_DIR / 'jcv-podcast-tuesday-scorecard.timer'


def load(root=ROOT):
    spec = importlib.util.spec_from_file_location('tuesday_tick_' + str(abs(hash(str(root)))), root / 'podcast/tools/run-tuesday-scorecard-tick.py')
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


tick_module = load()


def taipei(text):
    return datetime.datetime.fromisoformat(text).replace(tzinfo=TAIPEI)


def exec_args():
    line = next(l for l in SERVICE.read_text().splitlines() if l.startswith('ExecStart='))
    parts = line.split('=', 1)[1].split()
    return parts


def temp_base():
    """The tick refuses data paths inside the runtime tree, so test data never lives under ROOT."""
    base = Path(os.environ.get('TMPDIR') or tempfile.gettempdir()).resolve()
    if base == ROOT or ROOT in base.parents:
        base = Path.home() / '.cache/jp66-tests'
        base.mkdir(parents=True, exist_ok=True)
    return str(base)


def tmpdir(test):
    path = tempfile.mkdtemp(prefix='jp66-', dir=temp_base())
    test.addCleanup(shutil.rmtree, path, True)
    return Path(path)


class PlanAndCalendarTest(unittest.TestCase):
    def test_plan_windows(self):
        plan = tick_module.plan
        self.assertEqual(plan(taipei('2026-11-24T17:30:00')), {'mode': 'tuesday', 'batch_date': '2026-11-24'})
        self.assertEqual(plan(taipei('2026-11-24T18:15:00')), {'mode': 'tuesday', 'batch_date': '2026-11-24'})
        self.assertEqual(plan(taipei('2026-11-25T08:00:00')), {'mode': 'wednesday', 'batch_date': '2026-11-24'})
        self.assertEqual(plan(taipei('2026-11-25T11:30:00')), {'mode': 'wednesday', 'batch_date': '2026-11-24'})
        for late in ('2026-11-24T13:29:59', '2026-11-24T18:30:00', '2026-11-25T12:00:00', '2026-11-25T15:00:00',
                     '2026-11-23T17:30:00', '2026-11-27T08:00:00', '2026-11-26T11:30:00'):
            self.assertEqual(plan(taipei(late))['mode'], None, late)
        with self.assertRaises(ValueError):
            plan(datetime.datetime(2026, 11, 24, 17, 30))

    def test_timer_has_exactly_four_taipei_slots_and_no_catch_up(self):
        text = TIMER.read_text()
        self.assertEqual(re.findall(r'^OnCalendar=(.+)$', text, re.M), [
            'Tue *-*-* 17:30:00 Asia/Taipei', 'Tue *-*-* 18:15:00 Asia/Taipei',
            'Wed *-*-* 08:00:00 Asia/Taipei', 'Wed *-*-* 11:30:00 Asia/Taipei'])
        for line in ('Unit=jcv-podcast-tuesday-scorecard.service', 'Persistent=false', 'AccuracySec=1s', 'RandomizedDelaySec=0'):
            self.assertIn(line, text.splitlines())
        self.assertNotRegex(text, r'OnActiveSec|OnBootSec|OnUnitActiveSec|20\d\d-\d\d-\d\d')

    @unittest.skipUnless(shutil.which('systemd-analyze'), 'systemd-analyze missing')
    def test_every_real_next_elapse_lands_inside_the_tick_window(self):
        expressions = re.findall(r'^OnCalendar=(.+)$', TIMER.read_text(), re.M)
        seen = []
        for expression in expressions:
            reply = subprocess.run(['systemd-analyze', 'calendar', '--iterations=3', '--base-time=2026-11-21 12:00:00', expression],
                                   env={**os.environ, 'TZ': 'Asia/Taipei'}, capture_output=True, text=True, check=True)
            stamps = re.findall(r'(?:Next elapse|Iteration #\d+):\s+\w+ (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) ', reply.stdout)
            self.assertEqual(len(stamps), 3, reply.stdout)
            for stamp in stamps:
                when = datetime.datetime.strptime(stamp, '%Y-%m-%d %H:%M:%S').replace(tzinfo=TAIPEI)
                self.assertIsNotNone(tick_module.plan(when)['mode'], stamp)
                seen.append(stamp)
        self.assertIn('2026-11-24 17:30:00', seen)
        self.assertIn('2026-11-25 11:30:00', seen)

    def test_service_command_matches_the_cli_and_keeps_data_outside_the_tree(self):
        text = SERVICE.read_text()
        for directive in ('Type=oneshot', 'EnvironmentFile=/home/chenkuichen/.config/jcv-podcast/drive-receive-pins.env',
                          'WorkingDirectory=/home/chenkuichen/app/jcv-podcast/podcast', 'Environment=TZ=Asia/Taipei',
                          'TimeoutStartSec=55min', 'KillMode=control-group', 'UMask=0077'):
            self.assertIn(directive, text.splitlines())
        argv = exec_args()
        self.assertEqual(argv[:2], ['/usr/bin/python3', '/home/chenkuichen/app/jcv-podcast/podcast/tools/run-tuesday-scorecard-tick.py'])
        options = dict(zip(argv[2::2], argv[3::2]))
        self.assertEqual(set(options), {'--out-root', '--feed-status-root', '--work-root', '--notion-config', '--node'})
        self.assertEqual(options['--notion-config'], '/home/chenkuichen/.codex/config.toml')
        for key in ('--out-root', '--feed-status-root', '--work-root'):
            self.assertTrue(options[key].startswith('/home/chenkuichen/.local/state/jcv-podcast/'), key)
        self.assertEqual(len({options[k] for k in ('--out-root', '--feed-status-root', '--work-root')}), 3)
        self.assertNotIn('[Install]', text)  # only the timer is enabled; the service never starts on boot


class TickBehaviourTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tmpdir(self)
        self.node = self.tmp / 'node'; self.node.write_text('#!/bin/sh\n'); self.node.chmod(0o755)
        self.config = self.tmp / 'config.toml'; self.config.write_text('')
        self.args = argparse.Namespace(out_root=str(self.tmp / 'out'), feed_status_root=str(self.tmp / 'feed'),
                                       work_root=str(self.tmp / 'work'), notion_config=str(self.config), node=str(self.node))
        self.calls = []
        self.verified = []
        original = tick_module.verify_runtime
        tick_module.verify_runtime = lambda **kw: self.verified.append(kw)
        self.addCleanup(setattr, tick_module, 'verify_runtime', original)

    def u1(self, ok=True):
        def run(node, out_root):
            self.calls.append(('u1', Path(out_root)))
            return {'ok': ok, 'exit': 0 if ok else 1, 'error': '' if ok else 'boom'}
        return run

    def notion(self, status='WRITTEN', ok=True):
        def run(node, batch_dir, args):
            self.calls.append(('notion', Path(batch_dir)))
            return {'ok': ok, 'status': status, 'exit': 0 if ok else 2}
        return run

    def test_tuesday_runs_u1_then_writes_todays_batch(self):
        result = tick_module.tick(self.args, now=taipei('2026-11-24T17:30:00'), u1=self.u1(), notion=self.notion())
        self.assertEqual(self.calls, [('u1', self.tmp / 'out'), ('notion', self.tmp / 'out/2026-11-24')])
        self.assertTrue(result['ok']); self.assertEqual(result['status'], 'WRITTEN'); self.assertEqual(len(self.verified), 1)

    def test_tuesday_u1_failure_still_attempts_notion_so_the_attempt_is_recorded(self):
        result = tick_module.tick(self.args, now=taipei('2026-11-24T18:15:00'), u1=self.u1(False),
                                  notion=self.notion('FAILED', False))
        self.assertEqual([c[0] for c in self.calls], ['u1', 'notion'])
        self.assertFalse(result['ok']); self.assertEqual(result['u1']['error'], 'boom')

    def test_tuesday_u1_failure_with_notion_already_done_is_still_a_failed_round(self):
        result = tick_module.tick(self.args, now=taipei('2026-11-24T18:15:00'), u1=self.u1(False),
                                  notion=self.notion('ALREADY_DONE'))
        self.assertFalse(result['ok']); self.assertEqual(result['status'], 'ALREADY_DONE')

    def test_notion_runner_timeout_returns_json_instead_of_a_traceback(self):
        original = tick_module.subprocess.run
        def slow(*a, **kw):
            raise tick_module.subprocess.TimeoutExpired(a[0], kw.get('timeout'))
        tick_module.subprocess.run = slow
        self.addCleanup(setattr, tick_module.subprocess, 'run', original)
        result = tick_module.run_notion(str(self.node), self.tmp / 'out/2026-11-25', self.args)
        self.assertEqual(result['error_code'], 'TUESDAY_NOTION_RUNNER_TIMEOUT'); self.assertFalse(result['ok'])

    def test_wednesday_only_fills_in_yesterdays_batch_and_never_runs_u1(self):
        for clock in ('2026-11-25T08:00:00', '2026-11-25T11:30:00'):
            self.calls.clear()
            result = tick_module.tick(self.args, now=taipei(clock), u1=self.u1(), notion=self.notion('ALREADY_DONE'))
            self.assertEqual(self.calls, [('notion', self.tmp / 'out/2026-11-24')])
            self.assertEqual(result['status'], 'ALREADY_DONE'); self.assertNotIn('u1', result)

    def test_outside_window_does_nothing_not_even_the_pin_check(self):
        for clock in ('2026-11-25T12:00:00', '2026-11-25T13:30:00', '2026-11-24T19:00:00', '2026-11-26T08:00:00'):
            result = tick_module.tick(self.args, now=taipei(clock), u1=self.u1(), notion=self.notion())
            self.assertEqual(result, {'status': 'OUTSIDE_WINDOW', 'ok': True}, clock)
        self.assertEqual(self.calls, []); self.assertEqual(self.verified, [])
        self.assertFalse((self.tmp / 'out').exists())

    def test_pin_failure_stops_before_any_work(self):
        def refuse(**kw):
            raise ValueError('TUESDAY_TICK_CONFIG_PIN_MISMATCH')
        tick_module.verify_runtime = refuse
        with self.assertRaisesRegex(ValueError, 'CONFIG_PIN_MISMATCH'):
            tick_module.tick(self.args, now=taipei('2026-11-24T17:30:00'), u1=self.u1(), notion=self.notion())
        self.assertEqual(self.calls, [])

    def test_paths_inside_the_runtime_tree_or_relative_are_refused(self):
        for key, value in (('out_root', str(ROOT / 'podcast/data/x')), ('feed_status_root', 'relative/feed'),
                           ('work_root', str(ROOT))):
            args = argparse.Namespace(**{**vars(self.args), key: value})
            with self.assertRaisesRegex(ValueError, 'TUESDAY_TICK_PATH_'):
                tick_module.tick(args, now=taipei('2026-11-24T17:30:00'), u1=self.u1(), notion=self.notion())
        self.assertEqual(self.calls, [])

    def test_missing_notion_config_or_node_is_refused(self):
        for key in ('notion_config', 'node'):
            args = argparse.Namespace(**{**vars(self.args), key: str(self.tmp / 'absent')})
            with self.assertRaisesRegex(ValueError, 'MISSING'):
                tick_module.tick(args, now=taipei('2026-11-25T08:00:00'), u1=self.u1(), notion=self.notion())
        self.assertEqual(self.calls, [])

    def test_second_concurrent_start_is_busy_and_does_nothing(self):
        import fcntl
        out = self.tmp / 'out'; out.mkdir()
        with open(out / '.tuesday-scorecard-tick.lock', 'a') as held:
            fcntl.flock(held, fcntl.LOCK_EX)
            result = tick_module.tick(self.args, now=taipei('2026-11-25T08:00:00'), u1=self.u1(), notion=self.notion())
        self.assertEqual(result['status'], 'BUSY'); self.assertEqual(self.calls, [])
        self.assertTrue((out / '.tuesday-scorecard-tick.lock').exists())


class VerifyRuntimeTest(unittest.TestCase):
    def tree(self):
        root = tmpdir(self)
        files = []
        for rel in tick_module.REQUIRED_PINS:
            path = root / rel; path.parent.mkdir(parents=True, exist_ok=True); path.write_text(rel)
            files.append({'path': rel, 'sha256': hashlib.sha256(rel.encode()).hexdigest()})
        manifest = json.dumps({'schema': 'podcast-vm-runtime/v1', 'files': files}).encode()
        (root / 'deploy/vm-runtime-manifest.json').write_bytes(manifest)
        config = json.dumps({'mode': 'production-vm', 'writerHost': 'Mac-mini'}).encode()
        (root / '.podcast-local.json').write_bytes(config)
        env = {'PODCAST_VM_CONFIG_SHA256': hashlib.sha256(config).hexdigest(),
               'PODCAST_VM_MANIFEST_SHA256': hashlib.sha256(manifest).hexdigest()}
        return root, env, files

    def test_pinned_tree_passes(self):
        root, env, _ = self.tree()
        tick_module.verify_runtime(root, env=env, hostname='Mac-mini.local')

    def test_each_gate_refuses(self):
        root, env, files = self.tree()
        cases = [
            ({**env, 'PODCAST_VM_CONFIG_SHA256': '0' * 64}, 'Mac-mini.local', 'CONFIG_PIN_MISMATCH'),
            ({**env, 'PODCAST_VM_MANIFEST_SHA256': '0' * 64}, 'Mac-mini.local', 'MANIFEST_PIN_MISMATCH'),
            (env, 'jcv-code-dev', 'WRITER_HOST_MISMATCH'),
            (env, 'jcv-dev', 'WRITER_HOST_MISMATCH'),
        ]
        for case_env, host, code in cases:
            with self.assertRaisesRegex(ValueError, code):
                tick_module.verify_runtime(root, env=case_env, hostname=host)
        (root / tick_module.REQUIRED_PINS[3]).write_text('drifted')
        with self.assertRaisesRegex(ValueError, 'SOURCE_PIN_MISMATCH:podcast/tools/prepare-tuesday-scorecard.mjs'):
            tick_module.verify_runtime(root, env=env, hostname='Mac-mini.local')

    def test_required_pin_missing_from_manifest_refuses(self):
        root, env, files = self.tree()
        manifest = json.dumps({'schema': 'podcast-vm-runtime/v1', 'files': files[1:]}).encode()
        (root / 'deploy/vm-runtime-manifest.json').write_bytes(manifest)
        env = {**env, 'PODCAST_VM_MANIFEST_SHA256': hashlib.sha256(manifest).hexdigest()}
        with self.assertRaisesRegex(ValueError, 'REQUIRED_PIN_MISSING:deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.service'):
            tick_module.verify_runtime(root, env=env, hostname='Mac-mini.local')

    def test_development_tree_is_not_production(self):
        # This checkout carries no production config, so the real gate cannot pass here.
        with self.assertRaises((ValueError, OSError)):
            tick_module.verify_runtime(ROOT, env={}, hostname=socket.gethostname())

    def test_repository_manifest_pins_every_required_file(self):
        manifest = json.loads((ROOT / 'deploy/vm-runtime-manifest.json').read_text())
        pins = {row['path']: row['sha256'] for row in manifest['files']}
        for rel in tick_module.REQUIRED_PINS:
            self.assertEqual(pins.get(rel), hashlib.sha256((ROOT / rel).read_bytes()).hexdigest(), rel)


FAKE_NOTION = r'''
import fs from 'node:fs'
import net from 'node:net'
const STATE = __STATE__
const BOT = 'bot-prod-integration'
const DB = '2f241c31-5276-80b9-aacb-dec0a438b0a8'
net.Socket.prototype.connect = function () { throw new Error('OFFLINE_TEST: socket refused') }
const load = () => JSON.parse(fs.readFileSync(STATE, 'utf8'))
const save = (state) => fs.writeFileSync(STATE, JSON.stringify(state))
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (url, init = {}) => {
  const target = new URL(String(url))
  if (target.origin !== 'https://api.notion.com') throw new Error('OFFLINE_TEST: refused ' + target.origin)
  const method = init.method || 'GET'
  const body = init.body ? JSON.parse(init.body) : undefined
  const pathname = target.pathname.replace(/^\/v1/u, '')
  const state = load()
  state.calls.push({ method, pathname })
  const title = (page) => ({ 名稱: { type: 'title', title: [{ plain_text: page.title }] } })
  try {
    if (!String(init.headers?.Authorization || '').startsWith('Bearer ')) return reply(401, { code: 'unauthorized', message: 'no token' })
    if (method === 'GET' && pathname === '/users/me') return reply(200, { object: 'user', id: BOT, type: 'bot' })
    if (method === 'GET' && pathname === `/databases/${DB}`) return reply(200, { properties: { 名稱: { type: 'title' } } })
    // JP-68：寫入程式改成不帶 filter 掃整庫、找不到頁就 POST /pages 建只有標題的頁，建完 GET 讀回 parent。
    const pageObject = (p) => ({ object: 'page', id: p.id, archived: false, in_trash: false,
      parent: { type: 'database_id', database_id: DB }, properties: title(p) })
    if (method === 'POST' && pathname === `/databases/${DB}/query`) {
      const prefix = body.filter?.title?.starts_with ?? ''
      return reply(200, { results: state.pages.filter((p) => p.title.startsWith(prefix)).map(pageObject), has_more: false })
    }
    if (method === 'POST' && pathname === '/pages') {
      if (Object.keys(body).sort().join() !== 'parent,properties' || body.parent.database_id !== DB) return reply(400, { code: 'validation_error', message: 'bad create' })
      // JP-69：createFailures 依序取出一個狀態碼，讓這一次建頁失敗且「確實沒建」（4xx、5xx 都不留頁）。
      if (state.createFailures?.length) {
        const status = state.createFailures.shift()
        return reply(status, { code: status >= 500 ? 'service_unavailable' : 'restricted_resource', message: `fake create ${status}` })
      }
      const page = { id: `00000000-0000-4000-8000-${String(state.next++).padStart(12, '0')}`,
        title: body.properties.名稱.title.map((run) => run.text.content).join(''), blocks: [] }
      state.pages.push(page)
      return reply(200, pageObject(page))
    }
    let match = pathname.match(/^\/pages\/([^/]+)$/u)
    if (method === 'GET' && match) {
      const page = state.pages.find((p) => p.id === decodeURIComponent(match[1]))
      return page ? reply(200, pageObject(page)) : reply(404, { code: 'object_not_found', message: 'no page' })
    }
    match = pathname.match(/^\/blocks\/([^/]+)\/children$/u)
    if (match) {
      const page = state.pages.find((p) => p.id === decodeURIComponent(match[1]))
      if (!page) return reply(404, { code: 'object_not_found', message: 'no block' })
      if (method === 'GET') {
        const start = Number(target.searchParams.get('start_cursor') || 0)
        return reply(200, { results: page.blocks.slice(start, start + 100), has_more: start + 100 < page.blocks.length,
          next_cursor: start + 100 < page.blocks.length ? String(start + 100) : null })
      }
      if (method === 'PATCH') {
        if (Object.keys(body).join() !== 'children' || body.children.length > 100) return reply(400, { code: 'validation_error', message: 'bad append' })
        const created = body.children.map((child) => {
          for (const item of child[child.type].rich_text ?? []) item.plain_text = item.text.content
          return { ...child, object: 'block', id: `new-${state.next++}`, has_children: false, archived: false, created_by: { object: 'user', id: BOT } }
        })
        page.blocks.push(...created)
        return reply(200, { results: created })
      }
    }
    match = pathname.match(/^\/blocks\/([^/]+)$/u)
    if (method === 'DELETE' && match) {
      for (const page of state.pages) {
        const index = page.blocks.findIndex((b) => b.id === decodeURIComponent(match[1]))
        if (index >= 0) return reply(200, { ...page.blocks.splice(index, 1)[0], archived: true })
      }
      return reply(404, { code: 'object_not_found', message: 'no block' })
    }
    return reply(400, { code: 'unsupported', message: `${method} ${pathname}` })
  } finally {
    save(state)
  }
}
'''

NINE = [('3037', '欣興'), ('3711', '日月光投控'), ('8046', '南電'), ('3189', '景碩'), ('3231', '緯創'),
        ('6669', '緯穎'), ('2356', '英業達'), ('2376', '技嘉'), ('8086', '宏捷科')]
SUFFIXES = ['data.json', 'data.csv', 'cumulative-scan.json', 'weekly-scan.json', 'cumulative-events.json',
            'weekly-events.json', 'capital-events.json']


def make_batch(out_root, date='2026-11-24', episode='ep74'):
    directory = Path(out_root) / date
    directory.mkdir(parents=True)
    data = {'episode': episode.upper(), 'window': {'week_start': '2026-11-17', 'end': date},
            'rows': [{'code': c, 'name': n} for c, n in NINE]}
    contents = {'data.json': json.dumps(data, ensure_ascii=False, indent=2) + '\n',
                'data.csv': '"code","name"\n' + '\n'.join(f'"{c}","{n}"' for c, n in NINE) + '\n',
                'cumulative-scan.json': '{"scan":"cumulative"}\n', 'weekly-scan.json': '{"scan":"weekly"}\n',
                'cumulative-events.json': '[]\n', 'weekly-events.json': '[]\n', 'capital-events.json': '[]\n'}
    outputs = []
    for suffix in SUFFIXES:
        name = f'weekly-scorecard-{date}-{suffix}'
        (directory / name).write_text(contents[suffix])
        outputs.append({'name': name, 'sha256': hashlib.sha256(contents[suffix].encode()).hexdigest()})
    receipt = {'schema_version': 'tuesday-scorecard-ready/v1', 'status': 'TUESDAY_DATA_READY', 'episode': episode,
               'window': {'week_start': '2026-11-17', 'end': date}, 'delivery': 'not_attempted', 'render': 'not_required',
               'outputs': outputs}
    (directory / 'tuesday-scorecard-ready.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
    return directory


@unittest.skipUnless(shutil.which('node'), 'node missing')
class ManifestOnlyFakeNotionTest(unittest.TestCase):
    """The service's own command path, from a manifest-only tree, against a fake Notion."""

    @classmethod
    def setUpClass(cls):
        cls.base = Path(tempfile.mkdtemp(prefix='jp66-e2e-', dir=temp_base()))
        cls.runtime = cls.base / 'runtime'
        manifest_raw = (ROOT / 'deploy/vm-runtime-manifest.json').read_bytes()
        for row in json.loads(manifest_raw)['files']:
            target = cls.runtime / row['path']; target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / row['path'], target)
        (cls.runtime / 'deploy/vm-runtime-manifest.json').write_bytes(manifest_raw)
        config = (json.dumps({'mode': 'production-vm', 'writerHost': 'Mac-mini', 'recordingNotionWriter': 'claude-app'}) + '\n').encode()
        (cls.runtime / '.podcast-local.json').write_bytes(config)
        cls.env = {'PODCAST_VM_CONFIG_SHA256': hashlib.sha256(config).hexdigest(),
                   'PODCAST_VM_MANIFEST_SHA256': hashlib.sha256(manifest_raw).hexdigest()}
        cls.module = load(cls.runtime)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.base, True)

    def setUp(self):
        self.tmp = tmpdir(self)
        self.state = self.tmp / 'fake-notion.json'
        app = [{'object': 'block', 'id': 'app-1', 'type': 'paragraph', 'has_children': False, 'archived': False,
                'paragraph': {'rich_text': [{'type': 'text', 'text': {'content': '口播稿內容'}, 'plain_text': '口播稿內容'}]},
                'created_by': {'object': 'user', 'id': 'bot-claude-app'}}]
        self.state.write_text(json.dumps({'next': 1, 'calls': [], 'pages': [
            {'id': '41b41c31-5276-81cd-92db-fd71088b8d2d', 'title': 'EP.74｜一週跌掉一成七', 'blocks': app},
            {'id': '41741c31-5276-8169-8ba1-edce53a55c8c', 'title': 'EP.73｜上週那集', 'blocks': list(app)}]}))
        preload = self.tmp / 'fake-notion.mjs'
        preload.write_text(FAKE_NOTION.replace('__STATE__', json.dumps(str(self.state))))
        self.node = self.tmp / 'node-offline'
        self.node.write_text(f'#!/bin/sh\nexec {shutil.which("node")} --import {preload} "$@"\n'); self.node.chmod(0o755)
        self.config = self.tmp / 'config.toml'
        self.config.write_text('[mcp_servers.notion.env]\n'
                               'OPENAPI_MCP_HEADERS = \'{"Authorization":"Bearer fake-offline-token","Notion-Version":"2022-06-28"}\'\n')
        self.args = argparse.Namespace(out_root=str(self.tmp / 'out'), feed_status_root=str(self.tmp / 'feed'),
                                       work_root=str(self.tmp / 'runs'), notion_config=str(self.config), node=str(self.node))

    def run_at(self, clock, u1=None):
        kwargs = {'u1': u1} if u1 else {}
        return self.module.tick(self.args, now=taipei(clock), env=self.env, hostname='Mac-mini.local', **kwargs)

    def page(self, title_prefix='EP.74'):
        return next(p for p in json.loads(self.state.read_text())['pages'] if p['title'].startswith(title_prefix))

    def ledger(self):
        return json.loads((self.tmp / 'feed/inbox/feed-status.json').read_text())['attempts']

    def test_wednesday_fill_in_writes_once_then_is_idempotent(self):
        make_batch(self.tmp / 'out')
        first = self.run_at('2026-11-25T08:00:00')
        self.assertTrue(first['ok'], first); self.assertEqual(first['status'], 'WRITTEN')
        blocks = self.page()['blocks']
        texts = [''.join(r['plain_text'] for r in b[b['type']].get('rich_text', [])) for b in blocks]
        self.assertEqual(texts[0], '口播稿內容')
        self.assertTrue(texts[1].startswith('〔週二對帳單·程式區塊·開始〕EP74 資料期末 2026-11-24'), texts[1])
        self.assertTrue(any(t.startswith('〔週二對帳單·程式區塊·結束〕') for t in texts))
        self.assertEqual(len(self.page('EP.73')['blocks']), 1)  # other episode untouched
        second = self.run_at('2026-11-25T11:30:00')
        self.assertEqual(second['status'], 'ALREADY_DONE', second)
        self.assertEqual(len(self.page()['blocks']), len(blocks))
        self.assertEqual([(r['result'], r['date'], r['slot'], r['episode']) for r in self.ledger()], [
            ('STARTED', '2026-11-24', None, 'ep74'), ('PAGE_EXISTS', '2026-11-24', None, 'ep74'), ('WRITTEN', '2026-11-24', None, 'ep74'),
            ('STARTED', '2026-11-24', None, 'ep74'), ('PAGE_EXISTS', '2026-11-24', None, 'ep74'), ('ALREADY_DONE', '2026-11-24', None, 'ep74')])

    def test_tuesday_with_u1_failed_and_no_batch_records_failed_without_calling_notion(self):
        result = self.run_at('2026-11-24T17:30:00', u1=lambda node, out: {'ok': False, 'exit': 1, 'error': 'U1 失敗'})
        self.assertFalse(result['ok'])
        self.assertEqual(json.loads(self.state.read_text())['calls'], [])
        self.assertEqual([(r['result'], r['date']) for r in self.ledger()], [('STARTED', '2026-11-24'), ('failed', '2026-11-24')])

    def test_tuesday_page_not_created_yet_is_precreated_and_written_then_wednesday_reuses_it(self):
        # JP-68（本人 11/21 裁示）：週二找不到週三節目頁就先建一頁只有標題的頁再寫；週三補寫輪沿用、不再建。
        state = json.loads(self.state.read_text())
        state['pages'] = [p for p in state['pages'] if not p['title'].startswith('EP.74')]
        self.state.write_text(json.dumps(state))
        make_batch(self.tmp / 'out')
        tuesday = self.run_at('2026-11-24T18:15:00', u1=lambda node, out: {'ok': True, 'exit': 0, 'error': ''})
        self.assertTrue(tuesday['ok'], tuesday); self.assertEqual(tuesday['status'], 'WRITTEN')
        self.assertEqual(self.page()['title'], 'EP.74｜（週二程式預建，待寫稿）')
        self.assertEqual(len(self.page('EP.73')['blocks']), 1)
        wednesday = self.run_at('2026-11-25T08:00:00')
        self.assertEqual(wednesday['status'], 'ALREADY_DONE', wednesday)
        state = json.loads(self.state.read_text())
        self.assertEqual(len([p for p in state['pages'] if p['title'].startswith('EP.74')]), 1)
        self.assertEqual(len([c for c in state['calls'] if c['method'] == 'POST' and c['pathname'] == '/pages']), 1)
        self.assertEqual([(r['phase'], r['result']) for r in self.ledger()], [
            ('upload', 'STARTED'), ('prepare', 'PAGE_CREATED'), ('upload', 'WRITTEN'),
            ('upload', 'STARTED'), ('prepare', 'PAGE_EXISTS'), ('upload', 'ALREADY_DONE')])

    def drop_ep74(self, create_failures):
        state = json.loads(self.state.read_text())
        state['pages'] = [p for p in state['pages'] if not p['title'].startswith('EP.74')]
        state['createFailures'] = create_failures
        self.state.write_text(json.dumps(state))
        make_batch(self.tmp / 'out')

    def creates(self):
        return len([c for c in json.loads(self.state.read_text())['calls'] if c['method'] == 'POST' and c['pathname'] == '/pages'])

    def test_tuesday_create_rejected_with_4xx_is_retried_and_written_next_round(self):
        # JP-69（JP-68 審查 minor 2）：17:30 建頁被 Notion 4xx 拒絕＝確定沒建，本機「建頁中」紀錄刪掉；
        # 18:15 那輪重新建頁並寫入，全程只有一頁 EP.74，週三再沿用不建。
        self.drop_ep74([403])
        ok_u1 = lambda node, out: {'ok': True, 'exit': 0, 'error': ''}
        first = self.run_at('2026-11-24T17:30:00', u1=ok_u1)
        self.assertFalse(first['ok'], first)
        self.assertEqual(first['notion'].get('error_code'), 'WEDNESDAY_PAGE_CREATE_FAILED', first)
        self.assertEqual(self.creates(), 1)
        self.assertEqual([p for p in json.loads(self.state.read_text())['pages'] if p['title'].startswith('EP.74')], [])
        second = self.run_at('2026-11-24T18:15:00', u1=ok_u1)
        self.assertTrue(second['ok'], second); self.assertEqual(second['status'], 'WRITTEN')
        self.assertEqual(self.creates(), 2)
        self.assertEqual(self.page()['title'], 'EP.74｜（週二程式預建，待寫稿）')
        texts = [''.join(r['plain_text'] for r in b[b['type']].get('rich_text', [])) for b in self.page()['blocks']]
        self.assertTrue(texts[0].startswith('〔週二對帳單·程式區塊·開始〕EP74 資料期末 2026-11-24'), texts[0])
        wednesday = self.run_at('2026-11-25T08:00:00')
        self.assertEqual(wednesday['status'], 'ALREADY_DONE', wednesday)
        self.assertEqual(self.creates(), 2)
        self.assertEqual(len([p for p in json.loads(self.state.read_text())['pages'] if p['title'].startswith('EP.74')]), 1)
        rows = self.ledger()
        self.assertEqual([(r['phase'], r['result']) for r in rows], [
            ('upload', 'STARTED'), ('prepare', 'failed'), ('upload', 'failed'),
            ('upload', 'STARTED'), ('prepare', 'PAGE_CREATED'), ('upload', 'WRITTEN'),
            ('upload', 'STARTED'), ('prepare', 'PAGE_EXISTS'), ('upload', 'ALREADY_DONE')])
        self.assertEqual(len({r['attempt_id'] for r in rows}), 3)

    def test_tuesday_create_with_5xx_is_not_retried_next_round(self):
        # 對照組：5xx＝不確定有沒有建，「建頁中」留著；下一輪查不到頁就停在 PRECREATED_CREATE_UNRESOLVED，不送第二次建頁。
        self.drop_ep74([502])
        ok_u1 = lambda node, out: {'ok': True, 'exit': 0, 'error': ''}
        first = self.run_at('2026-11-24T17:30:00', u1=ok_u1)
        self.assertEqual(first['notion'].get('error_code'), 'WEDNESDAY_PAGE_CREATE_FAILED', first)
        second = self.run_at('2026-11-24T18:15:00', u1=ok_u1)
        self.assertFalse(second['ok'], second)
        self.assertEqual(second['notion'].get('error_code'), 'PRECREATED_CREATE_UNRESOLVED', second)
        self.assertEqual(self.creates(), 1)

    def test_offline_guard_refuses_any_other_network(self):
        probe = subprocess.run([str(self.node), '--input-type=module', '-e',
                                "try { await fetch('https://example.com'); console.log('LEAK') } catch (e) { console.log(e.message) }\n"
                                "import net from 'node:net'; try { net.connect(443, '1.1.1.1'); console.log('LEAK') } catch (e) { console.log(e.message) }"],
                               capture_output=True, text=True, timeout=30)
        self.assertNotIn('LEAK', probe.stdout); self.assertIn('OFFLINE_TEST', probe.stdout)


if __name__ == '__main__':
    unittest.main()
