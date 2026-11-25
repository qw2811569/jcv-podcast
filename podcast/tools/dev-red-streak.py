#!/usr/bin/env python3
"""Development only: one coordination line per red streak of a user timer service.

Reads systemd's own start results from the user journal. It never touches the
watched services, never sends a phone notification and never starts a model.

Same rules as lib/lane-health-watch.mjs: count failures backwards until a success,
shout once per incident, record recovery, prove the state is writable before shouting.
It is not imported because that module pulls in 112 production files (phone notification,
Drive intake); see docs/reviews/dev-red-streak-alert.md.
"""
import argparse
import datetime as dt
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

UNITS = ('jcv-podcast-blocked-data-mirror.service', 'jcv-podcast-weekly-market.service',
         'jcv-podcast-drive-feed.service')
THRESHOLD = 3
CHECK_MINUTE = 25  # Same minute as the timer, just after the half-hourly services; --replay-since steps on it.
TAIPEI = dt.timezone(dt.timedelta(hours=8))
# systemd job messages, stable IDs from `journalctl --catalog`: starting / start finished / start failed.
STARTING = '7d4958e842da4a758f6c1cdc7b36dcc5'
STARTED = '39f53479d3a045ac8e11786248231fbf'
FAILED = 'be02cf6855d2428ba40df7e9d022f03d'
NOT_A_ROUND = {'canceled', 'skipped', 'collected', 'once'}  # Nothing ran to completion.
# Exit 0 without doing the work: neither a success that ends a streak nor a failure.
IDLE = ('OUTSIDE_COLLECTION_WINDOW', 'BUSY_SHARED_MIRROR_LOCK', 'NO_SLOT', 'MARKET_CLOSED')
MAX_ROWS = 3000
MAX_ERROR = 200


def journal(*matches):
    result = subprocess.run(['journalctl', '--user', '--no-pager', '--quiet', '-o', 'json', '--all', *matches],
                            stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
    # Newer journalctl exits 1 for "no entries" without saying anything on stderr.
    if result.returncode and (result.stdout.strip() or result.stderr.strip() or result.returncode != 1):
        raise ValueError('JOURNAL_READ_FAILED')
    return [json.loads(line) for line in result.stdout.splitlines() if line.strip()]


def seconds(row):
    return int(row['__REALTIME_TIMESTAMP']) / 1e6


def owner(row, runs):
    """The round that printed this row. journald drops the invocation ID when a process
    ends at once; the unit name stays, and oneshot rounds never overlap, so time decides."""
    invocation, at = row.get('_SYSTEMD_INVOCATION_ID'), seconds(row)
    if invocation:
        return next((run for run in runs if run['invocation'] == invocation), None)
    distance, run = min(((max(run['start'] - at, at - run['at'], 0), run) for run in runs),
                        key=lambda item: item[0], default=(None, None))
    return run if run and distance <= 2 else None


def mark_idle(unit, runs):
    for row in journal('-r', '-n', str(MAX_ROWS), '--output-fields=MESSAGE,_SYSTEMD_INVOCATION_ID',
                       '--grep=' + '|'.join(IDLE), '_SYSTEMD_USER_UNIT=' + unit):
        try:
            value = json.loads(message(row))
        except ValueError:
            continue
        if isinstance(value, dict) and value.get('status') in IDLE:
            run = owner(row, runs)
            if run and run['ok']:
                run['idle'] = True


def load_runs(unit):
    """Finished rounds that tell success from failure, oldest first."""
    rows = journal('-r', '-n', str(MAX_ROWS), '--output-fields=JOB_TYPE,JOB_RESULT,USER_INVOCATION_ID',
                   'USER_UNIT=' + unit, 'MESSAGE_ID=' + STARTING, 'MESSAGE_ID=' + STARTED, 'MESSAGE_ID=' + FAILED)
    rows = [row for row in rows if row.get('JOB_TYPE') == 'start']
    starts = {row.get('USER_INVOCATION_ID'): seconds(row) for row in rows if not row.get('JOB_RESULT')}
    runs = [{'at': seconds(row), 'start': starts.get(row.get('USER_INVOCATION_ID'), seconds(row)),
             'ok': row['JOB_RESULT'] == 'done', 'invocation': row.get('USER_INVOCATION_ID')}
            for row in rows if row.get('JOB_RESULT') and row['JOB_RESULT'] not in NOT_A_ROUND]
    runs.sort(key=lambda run: run['at'])
    mark_idle(unit, runs)
    return [run for run in runs if not run.get('idle')]


def next_action(runs, incident):
    """What to write next, or None. `incident` is the streak already announced."""
    if incident:
        green = next((run for run in runs if run['ok'] and run['at'] > incident['since']), None)
        if green is None:
            return None
        failures = sum(not run['ok'] and incident['since'] <= run['at'] < green['at'] for run in runs)
        return {'kind': 'recovered', 'at': green['at'], 'since': incident['since'], 'exact': incident['exact'],
                'failures': max(failures, incident['failures'])}
    streak = []
    for run in reversed(runs):
        if run['ok']:
            break
        streak.append(run)
    if len(streak) < THRESHOLD:
        return None
    return {'kind': 'alert', 'since': streak[-1]['at'], 'failures': len(streak),
            'exact': len(streak) < len(runs), 'run': streak[0]}


def clean(text):
    """One printable line, without credentials or long paths."""
    text = ' '.join(''.join(ch if ch.isprintable() else ' ' for ch in text[:4000]).split())
    text = re.sub(r'(https?://)[^/\s@]+@', r'\1***@', text)
    text = re.sub(r'(https?://[^\s?"\']+)\?[^\s"\']+', r'\1?***', text)
    text = re.sub(r'(?i)\b(authorization|cookie)(["\']?\s*[=:]).*', r'\1\2 ***', text)  # Several values: drop the rest.
    text = re.sub(r'(?i)\b(bearer|basic)\s+[^\s"\',]+', r'\1 ***', text)
    text = re.sub(r'(?i)((?:api[_-]?key|token|secret|password|passwd|signature)'
                  r'["\']?\s*[=:]\s*["\']?)[^\s"\',&]+', r'\1***', text)
    text = re.sub(r'\b(?:sk-|gh[pousr]_|github_pat_|ya29\.|xox[a-z]-|ntn_|secret_|AIza|eyJ)[A-Za-z0-9_.-]{10,}', '***', text)
    text = re.sub(r'\b(?:bot)?\d{6,}:[A-Za-z0-9_-]{20,}', '***', text)
    text = re.sub(r"""(?<![\w:/.])(?:/[^/\s'",\]]+){2,}/([^/\s'",\]]+)""", r'…/\1', text)
    return text if len(text) <= MAX_ERROR else text[:MAX_ERROR - 1] + '…'


def message(row):
    value = row.get('MESSAGE')  # Non-UTF-8 arrives as a byte list, a repeated field as a list of strings.
    if isinstance(value, list) and all(isinstance(item, int) for item in value):
        return bytes(value).decode('utf-8', 'replace')
    if isinstance(value, list):
        return ' '.join(item for item in value if isinstance(item, str))
    return value if isinstance(value, str) else ''


def error_line(rows):
    """The shortest line that says why, from one failed round's journal rows (oldest first)."""
    result = next((row['UNIT_RESULT'] for row in reversed(rows) if row.get('UNIT_RESULT')), None)
    if result and result != 'exit-code':  # timeout, oom-kill, signal: the program's last words explain nothing.
        return 'systemd Result=' + result
    output, torn = [], False  # journald splits a line over 48K; a fragment is not a line.
    for row in (row for row in rows if row.get('_SYSTEMD_USER_UNIT') != 'init.scope'):
        if torn:
            output[-1] += message(row)
        else:
            output.append(message(row))
        torn = row.get('_LINE_BREAK') == 'line-max'
    output = [text.rstrip() for text in output]
    for text in reversed(output):
        if text.startswith('{'):
            try:
                value = json.loads(text)
            except ValueError:
                continue
            reported = [value, value.get('previous')]
            for item in (item for item in reported if isinstance(item, dict)):
                reason = next((item[key] for key in ('reason', 'error') if isinstance(item.get(key), str)), None)
                if reason:
                    head = ' '.join(item[key] for key in ('status', 'stage') if isinstance(item.get(key), str))
                    return (head + ': ' if head else '') + reason
        if re.match(r'[\w.]*(?:Error|Exception|Expired|Interrupt)(?: \[\w+\])?(?::|$)', text):
            return text
    for text in reversed(output):
        if text.strip() and not text[0].isspace() and not text.startswith('{') and not text.endswith(': OK'):
            return text
    for row in reversed(rows):
        found = re.search(r'code=\S+, status=\S+', message(row))
        if found:
            return found.group()
    return 'systemd Result=' + (result or 'unknown')


def round_error(unit, run):
    """Never lets a missing detail hide the alert itself."""
    try:
        rows = journal('-n', '400', f"--since=@{run['start'] - 1:.6f}", f"--until=@{run['at'] + 1:.6f}",
                       '--output-fields=MESSAGE,UNIT_RESULT,_LINE_BREAK,_SYSTEMD_USER_UNIT,_SYSTEMD_INVOCATION_ID',
                       '_SYSTEMD_USER_UNIT=' + unit, '+', 'USER_INVOCATION_ID=' + run['invocation'])
        return clean(error_line([row for row in rows if row.get('_SYSTEMD_USER_UNIT') == 'init.scope'
                                 or owner(row, [run])]))
    except Exception:
        return '（讀不到這一輪的 journal）'


def stamp(at):
    return dt.datetime.fromtimestamp(at, TAIPEI).strftime('%Y-%m-%d(%a) %H:%M:%S')


def render(unit, action, now):
    name = unit[:-len('.service')] if unit.endswith('.service') else unit
    since = ('從 ' if action['exact'] else '至少從 ') + stamp(action['since']) + ' 起'
    head = f'- {stamp(now)} +0800 dev-red-streak '
    if action['kind'] == 'alert':
        return head + f"⚠ {name} 連續失敗 {action['failures']} 輪，{since}；錯誤：{round_error(unit, action['run'])}"
    return head + f"已恢復 {name}：{stamp(action['at'])} 成功；這段{since}，共失敗 {action['failures']} 輪"


def append(path, line):
    """One locked append. Never creates the file: a missing one means a wrong path."""
    fd = os.open(path, os.O_RDWR | os.O_APPEND)
    try:
        for attempt in range(20):
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if attempt == 19:
                    raise
                time.sleep(0.5)
        size = os.fstat(fd).st_size
        torn = size and os.pread(fd, 1, size - 1) != b'\n'
        os.write(fd, (('\n' if torn else '') + line + '\n').encode())
        os.fsync(fd)
    finally:
        os.close(fd)


def load_state(path, keep_corrupt=True):
    try:
        state = json.loads(path.read_text())
    except FileNotFoundError:
        return {'incidents': {}}
    except ValueError:
        state = None
    if not isinstance(state, dict) or not isinstance(state.get('incidents'), dict):
        if keep_corrupt:
            path.replace(path.with_suffix('.corrupt'))  # Keep the original; worst case one repeated line.
        return {'incidents': {}}
    return state


def save_state(path, state):
    temp = path.with_suffix('.pending')
    with temp.open('w') as out:
        json.dump(state, out, ensure_ascii=False, indent=2)
        out.write('\n')
        out.flush()
        os.fsync(out.fileno())
    temp.replace(path)


def step(incidents, unit, action):
    if action['kind'] == 'alert':
        incidents[unit] = {key: action[key] for key in ('since', 'exact', 'failures')}
    else:
        del incidents[unit]


def check_unit(unit, state, state_file, coordination, now, dry_run, report):
    runs = load_runs(unit)
    while True:  # At most recovered, then a new alert.
        action = next_action(runs, state['incidents'].get(unit))
        if action is None:
            return
        line = render(unit, action, now)
        if not dry_run:
            try:
                append(coordination, line)
            except OSError as error:
                # Not announced yet: state is left alone, so the next hour tries again.
                report['coordination_errors'].append({'unit': unit, 'error': type(error).__name__})
                return
        report['written'].append(line)
        step(state['incidents'], unit, action)
        if not dry_run:
            save_state(state_file, state)


def check(units, state_file, coordination, now, dry_run=False):
    state = load_state(state_file, keep_corrupt=not dry_run)
    report = {'status': 'CHECKED', 'written': [], 'coordination_errors': [], 'errors': []}
    if not dry_run:
        state['checked_at'] = stamp(now)
        save_state(state_file, state)  # An unwritable state must stop here, or every hour repeats the line.
    for unit in units:
        try:
            check_unit(unit, state, state_file, coordination, now, dry_run, report)
        except Exception as error:  # One unit must never hide the others.
            report['errors'].append({'unit': unit, 'error': type(error).__name__})
    return report


def replay(units, since, now):
    """Lines an hourly check would have written; reads the journal only, writes nothing."""
    lines = []
    for unit in units:
        runs, incidents = load_runs(unit), {}
        tick = since.replace(minute=CHECK_MINUTE, second=0, microsecond=0)
        while tick.timestamp() <= now:
            visible = [run for run in runs if run['at'] <= tick.timestamp()]
            while True:
                action = next_action(visible, incidents.get(unit))
                if action is None:
                    break
                lines.append((tick, render(unit, action, tick.timestamp())))
                step(incidents, unit, action)
            tick += dt.timedelta(hours=1)
    return [line for _, line in sorted(lines, key=lambda item: item[0])]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--unit', action='append', help='Service to watch; repeatable. Default: the three data services')
    parser.add_argument('--state-file', type=Path)
    parser.add_argument('--coordination-file', type=Path)
    parser.add_argument('--dry-run', action='store_true', help='Print what would be written now; write nothing')
    parser.add_argument('--replay-since', type=dt.date.fromisoformat, metavar='YYYY-MM-DD',
                        help='Print what hourly checks since this day would have written; write nothing')
    args = parser.parse_args(argv)
    units, now = args.unit or UNITS, time.time()
    if args.replay_since:
        start = dt.datetime.combine(args.replay_since, dt.time(), TAIPEI)
        print('\n'.join(replay(units, start, now)))
        return 0
    if not args.state_file or not (args.dry_run or args.coordination_file):
        parser.error('--state-file and --coordination-file are required')
    if args.dry_run:
        report = check(units, args.state_file, args.coordination_file, now, dry_run=True)
    else:
        args.state_file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with args.state_file.with_suffix('.lock').open('a') as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                print(json.dumps({'status': 'BUSY'}))
                return 0
            report = check(units, args.state_file, args.coordination_file, now)
    print(json.dumps(report, ensure_ascii=False))
    for item in report['coordination_errors']:
        print('COORDINATION_UNAVAILABLE ' + item['unit'] + ' ' + item['error'], file=sys.stderr)
    # A missing coordination file is not this check's failure; an unreadable journal is.
    return 1 if report['errors'] else 0


if __name__ == '__main__':
    raise SystemExit(main())
