#!/usr/bin/env python3
"""JP-109 loopback stand-in for `codex app-server --stdio` (external system only).

Speaks the same stdio JSON-RPC the real read-only Drive client uses (initialize, thread/start,
mcpServerStatus/list, mcpServer/tool/call) and serves the tracked EP67 fixture originals from
podcast/tests/fixtures/codex55-lane1. No network, credentials, Drive or Notion. Every call is
appended to $JP109_FAKE_CODEX_LOG so acceptance can count reads and prove zero writes.
"""
import sys
sys.dont_write_bytecode = True
import base64, json, os
from pathlib import Path

FIXTURE = Path(__file__).resolve().parents[1]/'codex55-lane1'
OUTBOX = '1vuAoeGuJKopjTCgdUoeXcgT4EHor4sCM'
FOLDER = 'application/vnd.google-apps.folder'
ALLOWED = ('google_drive.list_folder', 'google_drive.get_file_metadata', 'google_drive.fetch', 'google_drive.search')
meta, pages, blobs = {}, {}, {}


def add(ident, title, parent, mime, raw=None):
    meta[ident] = {'id': ident, 'title': title, 'parent_ids': [parent], 'mime_type': mime}
    pages.setdefault(parent, []).append(ident)
    if raw is not None: blobs[ident] = raw


add('episode-folder', os.environ.get('JP109_FAKE_EPISODE', 'ep67'), OUTBOX, FOLDER)
for revision in [int(x) for x in os.environ.get('JP109_FAKE_REVISIONS', '2').split(',')]:
    parent = 'revision-%d' % revision
    add(parent, 'r%d' % revision, 'episode-folder', FOLDER)
    raw = (FIXTURE/('delivery-r%d.json' % revision)).read_bytes()
    for name, ident in json.loads(raw)['files'].items():
        add(ident, name, parent, 'text/markdown', (FIXTURE/name).read_bytes())
    add('delivery-%d' % revision, 'delivery.json', parent, 'application/json', raw)


def log(entry):
    path = os.environ.get('JP109_FAKE_CODEX_LOG')
    if path:
        with open(path, 'a') as out: out.write(json.dumps(entry) + '\n')


def tool(name, args):
    if name not in ALLOWED: raise ValueError('not allowed')
    if name.endswith('list_folder'):
        return {'files': [meta[i] for i in pages.get(args['url'].rsplit('/', 1)[1], [])]}
    if name.endswith('get_file_metadata'):
        return meta[args['fileId']]
    if name.endswith('fetch'):
        raw = blobs[args['url'].split('/d/')[1].split('/')[0]]
        return {'b64_string': base64.b64encode(raw).decode(), 'file_size_bytes': len(raw)}
    raise ValueError('search unsupported in loopback')


def answer(row):
    method, params = row.get('method'), row.get('params', {})
    if method == 'initialize': return {'serverInfo': {'name': 'jp109-loopback'}}
    if method == 'thread/start': return {'thread': {'id': 'jp109-loopback-thread', 'ephemeral': True}}
    if method == 'mcpServerStatus/list':
        schema = json.loads((FIXTURE/'list-folder-contract.json').read_bytes())['schema']
        return {'data': [{'name': 'codex_apps', 'tools': {n: {'name': n, 'inputSchema': schema if n.endswith('list_folder') else {}} for n in ALLOWED}}]}
    if method == 'mcpServer/tool/call':
        log({'tool': params['tool'], 'arguments': params['arguments']})
        return {'isError': False, 'structuredContent': tool(params['tool'], params['arguments'])}
    raise ValueError('unknown method')


for line in sys.stdin:
    row = json.loads(line)
    if 'id' not in row: continue
    try: reply = {'id': row['id'], 'result': answer(row)}
    except Exception: reply = {'id': row['id'], 'error': {'code': -32000}}
    sys.stdout.write(json.dumps(reply) + '\n'); sys.stdout.flush()
