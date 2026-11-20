#!/usr/bin/env python3
"""JP-65: write one U1 Tuesday scorecard batch into this Wednesday episode's Notion page bottom.

Every attempt goes into the shared JP-54 feed-status ledger (schema feed-status/v1) as
slot=None + the Tuesday date, so Wednesday/Friday rows and every existing validator stay
unchanged.  The Notion work itself lives in sync-tuesday-scorecard-notion.mjs; this wrapper
adds no transport, retries or schedule.

JP-68: when no page exists the writer first creates a title-only Wednesday page.  The two
steps get two rows under the same attempt_id: phase `prepare` for the page (PAGE_CREATED /
PAGE_EXISTS / failed) and phase `upload` for the section, both phases already in the JP-54
whitelist.  The writer keeps its "already created" records under <work-root>/precreated-pages
so a rerun never creates a second page.
"""
import sys
sys.dont_write_bytecode = True
import argparse, datetime, importlib.util, json, os, re, subprocess, uuid
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location('feed_status', TOOLS / 'lib/feed-status.py')
feed_status = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(feed_status)
DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
SECRET = re.compile(r'(Bearer\s+\S+|\b(?:secret|ntn)_[A-Za-z0-9]{6,})', re.I)
# JP-68 page step -> feed-status `prepare` row result.
PAGE_OUTCOMES = {'CREATED': 'PAGE_CREATED', 'EXISTING': 'PAGE_EXISTS', 'CREATE_FAILED': 'failed', 'RESOLVE_FAILED': 'failed'}
PAGE_REASONS = {'WEDNESDAY_PAGE_CREATE_FAILED': '週三節目頁建立失敗',
                'WEDNESDAY_PAGE_CREATE_READBACK_MISMATCH': '週三節目頁建好後讀回的位置或標題不符',
                'PRECREATED_RECORD_FAILED': '本機預建紀錄寫入失敗'}


def batch_identity(batch_dir):
    """(date, episode or None) from the U1 batch; the receipt names the Wednesday episode."""
    date = batch_dir.name
    if not DATE.fullmatch(date):
        raise ValueError('TUESDAY_BATCH_DIR_INVALID')
    try:
        episode = json.loads((batch_dir / 'tuesday-scorecard-ready.json').read_bytes()).get('episode')
    except (OSError, ValueError, AttributeError):
        episode = None
    return date, episode if isinstance(episode, str) and re.fullmatch(r'ep[1-9][0-9]*', episode) else None


def node_sync(node, batch_dir, config, run_dir, dry_run=False, precreated_dir=None):
    argv = [node, str(TOOLS / 'sync-tuesday-scorecard-notion.mjs'), '--batch-dir', str(batch_dir),
            '--config', str(config), '--out-dir', str(run_dir), '--precreated-dir', str(precreated_dir)] + \
        (['--dry-run'] if dry_run else [])
    env = {k: os.environ[k] for k in ('HOME', 'PATH', 'LANG', 'TZ') if k in os.environ}
    completed = subprocess.run(argv, env=env, capture_output=True, text=True, timeout=900)
    result_file = run_dir / 'result.json'
    if result_file.exists():
        return json.loads(result_file.read_bytes())
    stderr = SECRET.sub('[遮蔽]', (completed.stderr or '').strip().splitlines()[-1] if completed.stderr.strip() else '')
    return {'ok': False, 'status': 'FAILED', 'error_code': 'TUESDAY_NOTION_NO_RESULT',
            'reason': '寫入程式沒有留下結果檔', 'error_original': stderr or f'exit {completed.returncode}', 'missing': []}


def deliver(batch_dir, *, feed_root, work_root, config, node, dry_run=False, sync=node_sync):
    batch_dir = Path(batch_dir).resolve()
    try:
        date, episode = batch_identity(batch_dir)
    except ValueError as error:
        # The attempt is still kept: under today's Taipei date, with the reason, and nothing is sent.
        today = datetime.datetime.now(feed_status.TAIPEI).date().isoformat()
        entry = feed_status.FeedStatus(feed_root, date=today, slot=None).record(
            'upload', 'failed', error=f'批次目錄名稱不是週二日期；{error}；{batch_dir}')
        return {'ok': False, 'status': 'FAILED', 'error_code': str(error), 'reason': '批次目錄名稱不是週二日期',
                'missing': [], 'feed_status_attempt_id': entry['attempt_id']}
    history = feed_status.FeedStatus(feed_root, date=date, slot=None, episode=episode)
    run_dir = Path(work_root) / date / uuid.uuid4().hex
    run_dir.parent.mkdir(parents=True, exist_ok=True)
    precreated_dir = Path(work_root) / 'precreated-pages'
    if dry_run:
        return sync(node, batch_dir, config, run_dir, True, precreated_dir)
    intent = history.record('upload', 'STARTED')
    try:
        result = sync(node, batch_dir, config, run_dir, False, precreated_dir)
    except Exception as error:  # noqa: BLE001 - every crash still closes the attempt in the ledger
        result = {'ok': False, 'status': 'FAILED', 'error_code': 'TUESDAY_NOTION_CRASHED',
                  'reason': '寫入程式異常結束', 'error_original': SECRET.sub('[遮蔽]', f'{type(error).__name__}: {error}'),
                  'missing': []}
    page = result.get('page') if isinstance(result.get('page'), dict) else {}
    if page.get('status') in PAGE_OUTCOMES:
        page_error = '' if page['status'] in ('CREATED', 'EXISTING') else '；'.join(
            part for part in (PAGE_REASONS.get(page.get('error_code'), result.get('reason')), page.get('error_code'),
                              page.get('error_original')) if part)
        if page['status'] == 'EXISTING':
            page_error = f"title_match={page.get('title_match')}" + (f"；via={page['via']}" if page.get('via') else '')
        history.record('prepare', PAGE_OUTCOMES[page['status']], error=SECRET.sub('[遮蔽]', page_error),
                       unknown_write=bool(page.get('unknown_write')), attempt_id=intent['attempt_id'])
    if result.get('ok'):
        outcome, error = result.get('status', 'DONE'), ''
    else:
        outcome = 'failed'
        error = '；'.join(part for part in (result.get('reason'), result.get('error_code'), result.get('error_original')) if part)
    history.record('upload', outcome, error=error, missing=result.get('missing') or (), attempt_id=intent['attempt_id'])
    return {**result, 'feed_status_attempt_id': intent['attempt_id'], 'run_dir': str(run_dir)}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--batch-dir', required=True, help='U1 輸出：<out-dir>/<週二日期>')
    parser.add_argument('--notion-config', required=True, help='Notion MCP 設定（例：~/.codex/config.toml）')
    parser.add_argument('--feed-status-root', required=True, help='feed-status 根目錄（寫 inbox/feed-status.json）')
    parser.add_argument('--work-root', required=True, help='每次執行的結果檔與刪除備份目錄')
    parser.add_argument('--node', required=True)
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args(argv)
    for value in (args.batch_dir, args.notion_config, args.feed_status_root, args.work_root, args.node):
        if not Path(value).is_absolute():
            parser.error('所有路徑都要給絕對路徑')
    result = deliver(args.batch_dir, feed_root=args.feed_status_root, work_root=args.work_root,
                     config=args.notion_config, node=args.node, dry_run=args.dry_run)
    print(json.dumps({key: result.get(key) for key in ('ok', 'status', 'episode', 'date', 'page_id', 'error_code',
                                                       'reason', 'feed_status_attempt_id')}, ensure_ascii=False))
    return 0 if result.get('ok') else 2


if __name__ == '__main__':
    sys.exit(main())
