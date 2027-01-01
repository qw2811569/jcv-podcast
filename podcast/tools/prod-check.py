#!/usr/bin/env python3
"""Read-only local Podcast audit for Home Assistant (Python 3.9, no services)."""
import argparse
import errno
from datetime import date, datetime, timedelta, timezone
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.tpex_ledger import TpexLedgerError, load_tpex_ledger


TAIPEI = timezone(timedelta(hours=8))
DAY = timedelta(days=1)
# Give scheduled producers time to finish before requiring their output.
GRACE = timedelta(minutes=10)
BATCH_GRACE = timedelta(minutes=30)
ROOT = Path(__file__).resolve().parents[2]
CD_REGISTRY = Path('/Volumes/JCV-Projects/runtime/_cd/registry.json')
GROUPS_DIR = Path('/Volumes/JCV-Projects/runtime/strategy-brain/groups')
WEEKLY_GROUPS_START = date(2026, 12, 31)
WEEKLY_GROUPS_GRADE_START = date(2027, 1, 8)
WEEKLY_GROUPS_NAME_RE = r'族群名單-EP([1-9]\d{0,4})-(\d{4}-\d{2}-\d{2})\.(json|md)'
POST = {1: (1830, 2030), 2: (1501, 1600, 1700, 1730, 1800),
        3: (1830,), 4: (1530, 1600, 1700, 1730, 1800)}
PREFLIGHT = {1: (2000,), 2: (930, 1230), 3: (2000,), 4: (930, 1230)}
FEED = {2: (1535,), 4: (1535, 1840)}
# The research brief appears around 17:00, so only the Friday evening feed can require it.
BRIEF_FEED = {4: (1840,)}
# A zero exit often means "nothing due". Only these results prove that a lane did the work it had failed.
# Lanes without such a result in their log keep every failure for seven days.
RECOVERED = {'release': r'"RELEASE_RAN"', 'drive-receive': r'"(?:DELIVERED|NO_LATEST_COMPLETE|PUBLISHED_ALREADY_DELIVERED|RECEIVED_AFTER_PUBLISH)"',
             'biaotai-preview': r'"PREVIEW_(?:ALREADY_)?WRITTEN"',
             'mainline-weekly': r'"COMMAND_COMPLETED"'}
RECOVERY_WINDOW = timedelta(hours=12)  # A later success belongs to another episode.
MAINLINE_WEEKLY = {4: (1630, 1830)}
MAINLINE_WEEKLY_V4 = {4: (1830, 2010, 2110)}
V4_SCHEDULE_START = date(2027, 1, 1)
MAINLINE_WEEKLY_DISABLED_DATES = frozenset({date(2026, 12, 25)})
DEADLINE = {5: (5, 35, 105, 135)}
SEVERITY = ('ok', 'log_error', 'stale', 'empty')


def timestamp(value):
    if not isinstance(value, str):
        return None
    try:
        dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
        return (dt if dt.tzinfo else dt.replace(tzinfo=TAIPEI)).astimezone(TAIPEI)
    except (ValueError, OverflowError):
        return None


def day(value):
    dt = timestamp(value)
    return dt.date() if dt else None


def iso_day(value):
    if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def at(d, hhmm):
    return datetime(d.year, d.month, d.day, hhmm // 100, hhmm % 100, tzinfo=TAIPEI)


def due_mainline_weekly(now, is_v4):
    for offset in range(35):
        d = now.date() - DAY * offset
        if d in MAINLINE_WEEKLY_DISABLED_DATES:
            continue
        schedule = MAINLINE_WEEKLY_V4 if (is_v4 and d >= V4_SCHEDULE_START) else MAINLINE_WEEKLY
        for hhmm in reversed(schedule.get(d.weekday(), ())):
            if at(d, hhmm) <= now:
                return at(d, hhmm)
    return None


def due(now, schedule, skip=None):
    for offset in range(35):
        d = now.date() - DAY * offset
        for hhmm in reversed(schedule.get(d.weekday(), ())):
            if at(d, hhmm) <= now:
                skipped = skip(d) if skip else False
                if skipped is None:  # Unknown calendar, so no earlier date is safe.
                    return None
                if skipped:
                    break
                return at(d, hhmm)


def iso(dt):
    return dt.isoformat() if dt else None


def obj(value):
    return value if isinstance(value, dict) else {}


def rows(value):
    return [r for r in value if isinstance(r, dict)] if isinstance(value, list) else []


# All file names are constants or matched against a narrow grammar. Never use
# paths from receipts, follow symlinks, or open special files (including FIFOs).
def metadata(path):
    if any(p.is_symlink() for p in path.parents):
        return None
    try:
        info = path.lstat()
    except (FileNotFoundError, NotADirectoryError):
        return None
    if stat.S_ISREG(info.st_mode) or stat.S_ISDIR(info.st_mode):
        return info


def files(directory, pattern):
    info = metadata(directory)
    if info and stat.S_ISDIR(info.st_mode):
        return sorted(p for p in directory.iterdir() if re.fullmatch(pattern, p.name))
    return []


def nonempty(path):
    info = metadata(path)
    return bool(info and stat.S_ISREG(info.st_mode) and info.st_size)


def read(path, tail=0):
    info = metadata(path)
    if not info or not stat.S_ISREG(info.st_mode) or (not tail and info.st_size > 8 << 20):
        return ''
    try:
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as f:
            if tail and info.st_size > tail:
                f.seek(-tail, os.SEEK_END)
            return f.read(tail or (8 << 20)).decode('utf-8', 'replace')
    except OSError as exc:
        if exc.errno in (errno.ENOENT, errno.ENOTDIR, errno.ELOOP, errno.EISDIR):
            return ''
        raise


def decode(text):
    try:
        return obj(json.loads(text))
    except (ValueError, RecursionError):
        return {}


def data(path):
    return decode(read(path))


_AMBUSH_DATA_MOD = None


def _load_emergency_closures(path):
    global _AMBUSH_DATA_MOD
    if _AMBUSH_DATA_MOD is None:
        mod_path = Path(__file__).resolve().parent / 'build-ambush-data.py'
        spec = importlib.util.spec_from_file_location('build_ambush_data', mod_path)
        if spec is None or spec.loader is None:
            raise ValueError('無法載入 build-ambush-data.py')
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _AMBUSH_DATA_MOD = mod
    return _AMBUSH_DATA_MOD._load_emergency_closures(path)


def emergency_closures_for(base, year):
    path = base / 'tools/lib/emergency-closures.json'
    if not (path.is_symlink() or any(p.is_symlink() for p in path.parents) or path.exists()):
        return set(), None
    info = metadata(path)
    if not info or not stat.S_ISREG(info.st_mode):
        return None, '臨時停市表無效'
    try:
        dates = _load_emergency_closures(path)
    except Exception:
        return None, '臨時停市表無效'
    return {date.fromisoformat(s) for s in dates if int(s[:4]) == year}, None


def calendar_for(root, year):
    # A pre-install audit may point at an older runtime without the calendar.
    for base in (root, ROOT / 'podcast'):
        candidates = files(base / 'app-tools/twse-fetch',
                           rf'trading-calendar-{year}(?:-v[0-9.]+)?\.json')
        if candidates:
            newest = max(candidates, key=lambda p: tuple(map(int, re.findall(r'\d+', p.name))))
            cal = data(newest)
            if cal.get('year') == year and isinstance(cal.get('non_trading_dates'), list):
                dates = {day(s) for s in cal['non_trading_dates']}
                days = [date(year, 1, 1) + i * DAY for i in range(366)]
                if (all(d and d.year == year for d in dates)
                        and all(d in dates for d in days if d.year == year and d.weekday() >= 5)
                        and any(d not in dates for d in days if d.year == year)):
                    extra, ec_err = emergency_closures_for(base, year)
                    if ec_err:
                        return None, ec_err
                    dates |= extra
                    return (dates, None) if any(d not in dates for d in days if d.year == year) else (None, '臨時停市表無效')
            return None, f'交易日曆無效 {year}'
    return None, f'缺交易日曆 {year}'


def week_unopened(calendar, d):
    if d is None or d.weekday() >= 5:
        return False
    monday = d - d.weekday() * DAY
    for offset in range((d - monday).days + 1):
        cur = monday + offset * DAY
        closed = calendar(cur.year)
        if closed is None or cur not in closed:
            return False
    return True


def market_due(calendar, now, hhmm, weekly=True):
    for offset in range(32):
        d = now.date() - offset * DAY
        if d.weekday() >= 5 or now < at(d, hhmm):
            continue
        closed = calendar(d.year)
        if closed is None:
            return None, False
        if d not in closed:
            if not weekly:
                return d, False
            for n in range(1, 5 - d.weekday()):
                other = d + DAY * n
                holidays = calendar(other.year)
                if holidays is None:
                    return None, False
                if other not in holidays:
                    return d, False
            return d, True
    return None, False


def week_last_trading_day(calendar, d):
    monday = d - DAY * d.weekday()
    friday = monday + 4 * DAY
    traded, is_week_end = market_due(calendar, at(friday, 2359), 0, weekly=True)
    if traded is None or not is_week_end or traded < monday:
        return None
    return traded


def check(latest, expected, *, missing=False, error=False):
    if missing or not latest or not expected:
        return 'empty'
    if latest < expected:
        return 'stale'
    return 'log_error' if error else 'ok'


def worst(*statuses):
    return max(statuses, key=SEVERITY.index)


def cd_status(registry_path, now):
    registry = data(registry_path)
    repos = registry.get('repos')
    if not isinstance(repos, list):
        return 'empty', None, 'CD 登錄檔無法讀取'
    for entry in repos:
        repo = obj(entry).get('repo')
        if not isinstance(repo, str) or not repo:
            return 'empty', None, 'CD 登錄檔無法讀取'
        if repo in ('qw2811569/jcv-podcast', 'jcv-podcast'):
            enabled = entry.get('enabled', True)
            if not isinstance(enabled, bool):
                return 'empty', None, 'CD 開通狀態不明'
            if enabled:
                break
    else:
        return 'ok', None, 'CD 未開通'

    root = registry.get('cd_root')
    if not isinstance(root, str) or not Path(root).is_absolute() or '..' in Path(root).parts:
        return 'empty', None, 'CD 根目錄無效'
    root = Path(root)
    state = data(root / 'state.json')
    component = obj(obj(state.get('components')).get('jcv-podcast'))
    if not isinstance(component.get('paused'), bool):
        return 'empty', None, 'CD 狀態無法讀取'

    issues = []
    paused_at = None
    if component['paused']:
        # Only expose fixed puller reason codes, never arbitrary diagnostics.
        reason = component.get('pause_reason')
        if reason not in ('CONSECUTIVE_FAILURES', 'ROLLBACK_UNAVAILABLE', 'ROLLBACK_FAILED'):
            reason = '原因不明'
        paused_at = timestamp(component.get('paused_at_utc'))
        issues.append(f'已暫停 {reason}，{iso(paused_at) or "時間不明"}')

    marker = root / 'maintenance/jcv-podcast.json'
    expired = None
    if metadata(marker):
        expires = timestamp(data(marker).get('expires_at_utc'))
        if not expires:
            return 'empty', paused_at, '、'.join(issues + ['維護標記無法讀取'])
        if expires <= now:
            expired = expires
            issues.append(f'維護標記已過期 {iso(expires)}')
    if issues:
        return 'stale', paused_at or expired, '、'.join(issues)
    return 'ok', None, 'CD 已開通，未暫停'


def lane_runs(log, name, now):
    """Keep only completed runs. A subsequent start must not replace card_audit."""
    marker = re.compile(r'^=== (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) (start|end) '
                        + re.escape(name) + r'(?: rc=(-?\d+))?\s*$', re.M)
    start = 0
    for m in marker.finditer(log):
        if m[2] == 'start':
            start = m.end()
            continue
        stamp = timestamp(m[1])
        if stamp and stamp <= now and m[3] is not None:
            yield stamp, int(m[3]), log[start:m.start()]
        start = m.end()


def audit_results(body):
    for match in re.finditer(r'^\s*\{', body, re.M):
        try:
            value, _ = json.JSONDecoder().raw_decode(body, match.end() - 1)
        except ValueError:
            continue
        if 'card_audit' in obj(value):
            return rows(obj(value['card_audit']).get('results'))
    return []


def core_gap(text):
    """Name a feed gap without echoing the state file."""
    for path, label in (('cowork/brief.research.json', '研究重點沒產出'),
                        ('published-calls.json', '公布名單缺件')):
        match = re.match(r'ep(\d{1,4})/' + re.escape(path) + ':', str(text))
        if match:
            return f'EP{match[1]} {label}'
    return '其他核心資料缺件'


def pending(record, witness):
    start = timestamp(record.get('started_at'))
    end = timestamp(record.get('finished_at'))
    updated = timestamp(witness.get('updated_at'))
    embedded = obj(record.get('postclose_witness'))
    return (record.get('diagnostic') == 'OFFICIAL_DATA_PENDING'
            and embedded.get('status') == witness.get('status') == 'PENDING_OFFICIAL_DATA'
            and timestamp(embedded.get('updated_at')) == updated
            and start and updated and end and start <= updated <= end
            and record.get('exit_code') == witness.get('exit_code')
            and not record.get('signal') and not record.get('error_code'))


class Audit:
    def __init__(self, runtime, logs, state, now, groups_dir=GROUPS_DIR):
        self.root = runtime / 'podcast'
        self.logs = logs
        self.state = state
        self.now = now
        self.groups = groups_dir
        self.since = now - 7 * DAY
        self.settled = now - GRACE
        self.calendars = {}
        self.calendar_error = None
        self.slots = {}
        self.same_day = set()
        self.items = []
        self.lanes = {}
        self.episodes = {}
        registry = data(self.root / 'episode-registry.json')
        for ep, entry in obj(registry.get('episodes')).items():
            d = day(obj(entry).get('air_date'))
            if re.fullmatch(r'ep[1-9]\d{0,8}', ep) and d:
                live = entry.get('status') != 'cancelled'
                if live or d not in self.episodes:
                    self.episodes[d] = (ep, entry.get('status'))
                weekday = {'wed': 2, 'fri': 4}.get(str(entry.get('slot_type')), d.weekday())
                if weekday in (2, 4):
                    # Map a shifted air date to the closest nominal slot.
                    nominal = d + DAY * ((weekday - d.weekday() + 3) % 7 - 3)
                    if live or nominal not in self.slots:
                        self.slots[nominal] = d
                    if live and nominal == d:
                        self.same_day.add(nominal)

    def calendar(self, year):
        if year not in self.calendars:
            self.calendars[year] = calendar_for(self.root, year)
        dates, error = self.calendars[year]
        if error:
            self.calendar_error = error
        return dates

    def closed(self, d):
        holidays = self.calendar(d.year)
        return None if holidays is None else d in holidays

    def has_show(self, nominal, *, same_day=False):
        """Whether a nominal Wed/Fri slot has a show: True/False, or None if calendar is unknown."""
        closed = self.closed(nominal)
        if closed is None:
            return None
        air = self.slots.get(nominal)
        if air is None:
            return not closed
        if same_day:
            return nominal in self.same_day
        return self.episodes[air][1] != 'cancelled'

    def idle(self, d):
        """A Wed/Fri slot is idle if it has no show airing on that day."""
        active = self.has_show(d, same_day=True)
        return None if active is None else not active

    def scheduled_episodes(self, until, hhmm, friday_only=False):
        # Use registered exceptions first. Otherwise retain the cadence even
        # when a stalled registry has not created the next episode.
        dates = []
        for offset in range(-3, 42):
            nominal = until.date() - DAY * offset
            if nominal.weekday() not in ((4,) if friday_only else (2, 4)):
                continue
            air = self.slots.get(nominal, nominal)
            if at(air, hhmm) <= until:
                active = self.has_show(nominal)
                if active is None:
                    break
                if active:
                    dates.append(air)
        # Consumers need at most two dates. Never fill a gap with an older slot.
        return (sorted(set(dates), reverse=True) + [None, None])[:2]

    def friday_dates(self):
        return sorted((d for slot, d in self.slots.items()
                       if slot.weekday() == 4 and d <= self.now.date()), reverse=True)

    def add(self, key, name, latest, expected, detail, *, status=None, **conditions):
        # A calendar gap belongs to the current calculation only.
        if expected is None and self.calendar_error:
            status, detail = 'empty', self.calendar_error
        self.calendar_error = None
        self.items.append(dict(id=key, name=name, latest=iso(latest), expected=iso(expected),
                               status=status or check(latest, expected, **conditions),
                               detail=detail[:200]))

    def episode(self, d):
        return self.episodes.get(d, (None, None))[0]

    def receipt(self, d, filename):
        ep = self.episode(d)
        if ep:
            doc = data(self.root / ep / filename)
            if str(doc.get('episode', ep)).lower() == ep:
                return doc
        return {}

    def lane(self, key, name, expected, *, receipt=False):
        log = read(self.logs / (key + '.log'), 8 << 20)
        # A busy producer exits before the release audit even starts.
        runs = [(end, code, body) for end, code, body in lane_runs(log, key, self.now)
                if key != 'release' or code != 75]
        latest = runs[-1][0] if runs else None
        record = data(self.root / 'data/vm-runtime' / key / 'latest.json') if receipt else {}
        stamp = timestamp(record.get('started_at'))
        witness = {}
        # T-1 collects preclose inputs without writing a delivery witness.
        # Successful retries also leave the first delivery's witness intact.
        needs_witness = key == 'postclose' and expected and expected.weekday() in (2, 4)
        if needs_witness:
            witness = data(self.root / '.tmp/post-close/latest.json')
        waiting = pending(record, witness)
        proof = RECOVERED.get(key)
        made_up = [end for end, code, body in runs if proof and code == 0 and re.search(proof, body)]
        failures, lost = 0, []
        last_failed = False
        for end, code, output in runs:
            if end < self.since or code == 0:
                continue
            if key == 'drive-receive' and 'NO_LATEST_COMPLETE' in output:
                continue
            if key == 'postclose':
                # A prior wait can outlive latest.json. Match the embedded receipt
                # from that run, not arbitrary text in a later diagnostic.
                if waiting and end == latest and code == record.get('exit_code') and abs(
                        (end - timestamp(record['finished_at'])).total_seconds()) < 2:
                    continue
                if 'PENDING_OFFICIAL_DATA' in output:
                    history = [decode(line) for line in output.splitlines()]
                    if any(r.get('exit_code') == code and pending(r, obj(r.get('postclose_witness')))
                           for r in history):
                        continue
            failures += 1
            if not any(end < stamp <= end + RECOVERY_WINDOW for stamp in made_up):
                lost.append(end)
            last_failed = end == latest
        status = check(latest, expected, error=last_failed)
        detail = f'近七天異常結束 {failures} 次'
        if lost:
            detail += f'，{len(lost)} 次沒有補跑成功，最後一次 {lost[-1]:%m-%d %H:%M}'
        elif failures:
            detail += '，之後都已補跑成功'
        if receipt:
            failed = record.get('exit_code') != 0 or record.get('status') == 'COMMAND_FAILED'
            status = worst(status, check(stamp, expected, error=failed and not waiting))
            latest = min(latest, stamp) if latest and stamp else None
            if needs_witness:
                first = at(expected.date(), 0 if self.closed(expected.date()) else POST[expected.weekday()][0])
                updated = timestamp(witness.get('updated_at'))
                status = worst(status, check(updated, first, error=witness.get('status') in
                                             ('BLOCKED', 'PARTIAL_RESEARCH_ONLY', 'FAILED')))
        self.lanes[key] = status
        if lost:
            status = worst(status, 'log_error')
        self.add(key, name, latest, expected, detail, status=status)
        if key == 'release':
            return next((b for t, _, b in reversed(runs) if t >= self.since and '"card_audit"' in b), '')

    def episode_checks(self):
        # A missing registry entry must not freeze the expected date forever.
        recent, previous = self.scheduled_episodes(self.settled, 1800)
        briefs = [d for d in (recent, previous) if self.receipt(d, 'cowork/brief.research.json')]
        self.add('research-brief', '研究交接 brief', max(briefs, default=None), recent if previous else None,
                 f'最近兩集有研究 brief 的集數 {len(briefs)}', missing=len(briefs) != 2)

        friday, prior = self.scheduled_episodes(self.settled, 1800, friday_only=True)
        calls = next((d for d in self.friday_dates() if friday and d <= friday
                      and self.receipt(d, 'published-calls.json').get('calls')), None)
        self.add('published-calls', '週五開獎母體', calls, prior, '允許最近兩個週五任一集')

        index = data(self.root / 'data/strategy-evaluation/research-mainline-shadow-index.json')
        active_ref = obj(index.get('active_policy_ref'))
        is_v4 = (str(active_ref.get('version', '')).endswith('-v4')
                 or str(active_ref.get('path', '')).endswith('policy-v4.json'))
        self.lane('mainline-weekly', '研究主線週五結算與選股', due_mainline_weekly(self.settled, is_v4), receipt=True)
        self.lane('mainline-deadline', '研究主線截止檢查', due(self.settled, DEADLINE), receipt=True)
        weekly = [(day(e.get('selection_date')), e) for e in rows(index.get('entries'))
                  if e.get('cohort_kind') == 'WEEKLY']
        weekly = [(d, e) for d, e in weekly if d and d <= self.now.date()]
        latest = max((d for d, _ in weekly), default=None)
        unsettled = [d for d, e in weekly if not e.get('settlement_ref')]
        dates = [self.episode(d) or iso(d) for d in unsettled[-6:]]
        if not is_v4:
            selection = due(self.settled, {4: (1800,)}, self.idle)
        else:
            selection = None
            for offset in range(35):
                d = self.settled.date() - DAY * offset
                if d.weekday() != 4:
                    continue
                slot_hm = 2110 if d >= V4_SCHEDULE_START else 1800
                if at(d, slot_hm) <= self.settled:
                    skipped = self.idle(d)
                    if skipped is None:
                        selection = None
                        break
                    if skipped:
                        continue
                    selection = at(d, slot_hm)
                    break
        self.add('research-mainline', '研究主線週度紀錄', latest, selection and selection.date(),
                 f'未結算 {len(unsettled)} 筆 ' + '、'.join(dates))

        preview_due = due(self.settled, {4: (1825,)}, self.idle)
        preview = preview_due.date() if preview_due else None

        def generated(d):
            folder = self.root / self.episode(d) / 'biaotai-preview/generations'
            return any(nonempty(p / 'biaotai-scan.json') for p in files(folder, r'g[\w-]+'))
        generation = next((d for d in self.friday_dates() if generated(d)), None)
        self.lane('biaotai-preview', '族群表態預覽', preview_due)
        self.items[-1].update(latest=iso(generation), expected=iso(preview),
                              status=worst(check(generation, preview), self.items[-1]['status']))

    def feed(self):
        folder = self.state / 'drive-feed'
        expected = due(self.settled, FEED, self.idle)
        latest, doc = None, {}
        for path in reversed(files(folder / 'state', r'\d{4}-\d\d-\d\d-(?:wed|fri(?:-[12])?)\.json')):
            d = day(path.name[:10])
            if expected is None:
                break
            if not d or d.weekday() not in FEED or (d.weekday() == 2) != ('-wed.' in path.name):
                continue
            slot = at(d, 1840 if 'fri-2' in path.name else 1535)
            if slot <= self.settled:
                closed = self.idle(d)
                if closed is None:
                    expected = None
                    break
                if closed:
                    continue
                doc = data(path)
                if day(doc.get('date')) == d:
                    latest = slot
                break
        prep = obj(doc.get('preparation'))
        gaps = prep.get('core_gaps') if isinstance(prep.get('core_gaps'), list) else []
        problems = [core_gap(gap) for gap in gaps]
        reminders = []
        if latest and latest.hour * 100 + latest.minute not in BRIEF_FEED.get(latest.weekday(), ()):
            early = [gap for gap in gaps if str(gap).endswith('/cowork/brief.research.json: missing producer brief')]
            reminders = [core_gap(gap) + '（這一輪還沒到期）' for gap in early]
            problems = [core_gap(gap) for gap in gaps if gap not in early]
        if prep.get('core_ready') is not True and not gaps:
            problems.append('核心資料不完整')
        for line in read(folder / 'logs/stderr.log', 1 << 20).splitlines():
            if 'BATCH_RECEIPT' in line and 'INCOMPLETE' in line:
                match = re.search(r'\d{4}-\d\d-\d\d', line)
                # The core gaps above already say whether a missing brief is due.
                if (match and self.since.date().isoformat() <= match[0] <= iso(self.now.date())
                        and obj(decode(line).get('dispatch')).get('reason') != 'BRIEF_NOT_PRODUCED'):
                    problems.append('回執不完整')
        failed = doc.get('status') != 'DONE'
        self.lanes['drive-feed'] = check(latest, expected, error=failed)
        self.add('drive-feed', '雲端放料與回執', latest, expected,
                 '、'.join((['放料未完成'] if failed else []) + sorted(set(problems))
                          + reminders or ['核心資料完整，其他資料有缺' if prep.get('status') == 'READY_PARTIAL'
                                          else '放料完整']),
                 error=bool(failed or problems))

    def uncollected(self, paths, prefix, weekly):
        """Trading days (or last days of a week) of the past seven days without a finished batch of their own."""
        lost = []
        for d in (self.since.date() + DAY * n for n in range(8)):
            traded, week_end = market_due(self.calendar, at(d, 2359), 0, weekly)
            # The margin files appear late in the evening, so a day is judged after midnight.
            if traded != d or weekly and not week_end or self.now < at(d + DAY, 30):
                continue
            # The two markets may arrive in different batches, even the next morning. Only the file itself
            # counts: after a failed fetch the job uploads just a .meta.json note about the failure.
            stamp = d.strftime('%Y%m%d')
            missing = {'FULL_WEEK'} if weekly else {'twse/MI_MARGN-', 'tpex/tpex_mainboard_margin_balance-'}
            for path in reversed(paths):
                batch = path.name[len(prefix):][:15]
                if not missing or batch[:8] < stamp:
                    break
                if batch > self.now.strftime('%Y%m%dT%H%M%S'):
                    continue
                report = data(path / 'report.json')
                upload = obj(report.get('upload' if weekly else 'margin_upload'))
                if weekly:
                    if day(report.get('data_date')) == d and upload.get('status') in ('DONE', 'NO_NEW_FILES'):
                        missing.discard(report.get('status') if isinstance(report.get('status'), str) else None)
                elif upload.get('status') == 'DONE' and isinstance(upload.get('files'), list):
                    names = '\n'.join(name for name in upload['files'] if isinstance(name, str))
                    missing = {head for head in missing if not re.search(
                        rf'(?m)^{re.escape(head)}{stamp}(?:-sha256-[0-9a-f]{{64}})?\.json$', names)}
            if missing:
                lost.append(d)
        return lost

    def mirror(self, weekly):
        key = 'weekly-market' if weekly else 'blocked-data-mirror'
        folder = self.state / 'blocked-data-mirror'
        cutoff = self.settled
        prefix = 'weekly-' if weekly else ''
        paths = files(folder / 'batches', prefix + r'\d{8}T\d{6}(?:\d+)?(?:[+-]\d{4})?')
        report, started = {}, None
        for path in reversed(paths):
            try:
                started = datetime.strptime(path.name[len(prefix):][:15], '%Y%m%dT%H%M%S').replace(tzinfo=TAIPEI)
            except ValueError:
                continue
            if started > self.now:
                continue
            report = data(path / 'report.json')
            if report or self.now - started > BATCH_GRACE:
                break
            cutoff = self.now - BATCH_GRACE
        expected, full = market_due(self.calendar, cutoff, 1820 if weekly else 810, weekly)
        if expected is not None and self.calendar(self.since.year) is None:
            expected = None
        latest = day(report.get('data_date'))
        upload = obj(report.get('upload' if weekly else 'margin_upload')).get('status')
        failed = bool(report.get('error')) or upload not in ('DONE', 'NO_NEW_FILES')
        if weekly:
            allowed = ('FULL_WEEK',) if full else ('FULL_WEEK', 'WEEK_TO_DATE')
            if week_unopened(self.calendar, latest):
                allowed = (*allowed, 'NO_TRADING_DAYS')
            failed = failed or report.get('status') not in allowed
        elif 'upload' in report:
            failed = failed or obj(report['upload']).get('status') not in ('DONE', 'NO_NEW_FILES')
        stderr = folder / 'logs' / (key + '.stderr.log')
        info = metadata(stderr)
        recent = info and self.since.timestamp() <= info.st_mtime < self.now.timestamp() + 1
        # Only the last undated message can be attributed to the file mtime.
        last = read(stderr, 1 << 20).rstrip().splitlines() if recent else []
        errors = bool(last and 'BUSY_SHARED_MIRROR_LOCK' not in last[-1])
        # A complete batch that started after the last message has made up for it.
        recovered = errors and not failed and info.st_mtime < started.timestamp()
        lost = [] if expected is None else self.uncollected(paths, prefix, weekly)
        self.lanes[key] = check(latest, expected, error=failed)
        problems = ['批次未完成'] if failed else []
        if lost:
            problems.append(('缺整週資料：週末日 ' if weekly else '缺當天資料：') + '、'.join(f'{d:%m-%d}' for d in lost))
        detail = ('缺交易日曆' if expected is None else '；'.join(problems) if problems else
                  '七天內出過錯，之後的批次已完成' if recovered else
                  '最新批次完成，但之後又出錯' if errors else
                  '本週還沒開盤' if weekly and report.get('status') == 'NO_TRADING_DAYS' else
                  '最新批次完成')
        self.add(key, '週市場材料' if weekly else '官方資料鏡像', latest, expected,
                 detail, error=bool(errors and not recovered or failed or lost))

    def publication(self, release):
        # No fixed airtime. Require local evidence by the end of the air day,
        # or as soon as either the registry or transcript already records it.
        today = self.now.date()
        scheduled = self.scheduled_episodes(at(today, 0), 2359)[0]
        published = {d for d, (_, status) in self.episodes.items() if d <= today and status == 'published'}
        dated = sorted((d for d in self.episodes if d <= today), reverse=True)
        transcript = next((d for d in dated if self.receipt(d, 'transcript-receipt.json')), None)
        evidence = max(published | ({transcript} if transcript else set()), default=None)
        expected = max(scheduled, evidence) if scheduled and evidence else scheduled
        airing_error = self.calendar_error if scheduled is None else None
        self.add('local-airing', '本機已播證據', evidence, expected, '依登錄或逐字稿收據，未連線查詢 RSS')

        last_sync = due(self.settled, POST)
        sync_due = last_sync and self.scheduled_episodes(at(last_sync.date(), 0), 2359)[0]
        self.add('registry-sync', '已播登錄同步', max(published, default=None), sync_due,
                 '播出後下一次盤後排程才到期', missing=not self.episode(sync_due),
                 error=sync_due not in published)
        ep = self.episode(expected)
        complete = ep and all(nonempty(self.root / ep / path) for path in
                              (ep + '-逐字稿.md', 'published-asr.srt', 'shorts-candidates.json'))
        self.add('postrecord', '逐字稿、字幕與短影音', transcript, expected,
                 airing_error or '核對逐字稿收據與三份成品', missing=transcript == expected and not complete)

        friday = self.scheduled_episodes(self.settled, 1800, friday_only=True)[0]
        ledgers = {str(row.get('episode')).lower(): obj(row.get('ledger')).get('status')
                   for row in audit_results(release)}
        verified = next((d for d in self.friday_dates() if ledgers.get(self.episode(d)) == 'VERIFIED'), None)
        ledger = ledgers.get(self.episode(friday))
        self.add('card-ledger', '週五圖卡入帳', verified, friday,
                 '已核實' if ledger == 'VERIFIED' else '最新週五圖卡未核實',
                 missing=ledger != 'VERIFIED')

        def skip_scorecard(d):
            wed = self.has_show(d + DAY)
            return None if wed is None else not wed

        deadline = due(self.settled, {1: (1830,)}, skip_scorecard)
        tuesday = deadline and deadline.date()
        target = tuesday and self.slots.get(tuesday + DAY, tuesday + DAY)
        score = self.receipt(target, 'weekly-scorecard-delivery.json')
        stamp = day(score.get('generated_at'))
        ep = self.episode(target)
        status = score.get('status')
        no_trading = status == 'NO_TRADING_WEEK'
        window = obj(score.get('window'))
        nominal = window.get('nominal_tuesday')
        nominal_ok = nominal is None or nominal == iso(tuesday)
        card_end = window.get('end') if isinstance(window.get('end'), str) and day(window.get('end')) else iso(tuesday)
        jpg = True if no_trading else bool(ep and nonempty(self.root / ep / '每週對帳單' / f'{ep.upper()}-每週對帳單-{card_end}.jpg'))
        self.add('weekly-scorecard', '每週對帳單', stamp, tuesday,
                 '本週沒有交易日，沒有新的對帳單' if no_trading else '核對週三集的製卡收據與圖片',
                 missing=not jpg, error=not (status in ('CARD_READY', 'NO_TRADING_WEEK') and nominal_ok))

    def notifications(self):
        log = read(self.root / 'data/production-notify/log.jsonl', 1 << 20)
        sent = None
        failed = False
        for line in log.splitlines():
            event = decode(line)
            stamp = timestamp(event.get('at'))
            if event.get('channel') != 'telegram' or not stamp or stamp > self.now:
                continue
            if event.get('outcome') == 'sent':
                sent = max(stamp, sent) if sent else stamp
            elif stamp >= self.since:
                failed = True
        self.add('ops-notify', '營運通知', sent, self.since, '核對近七天 Telegram 送達紀錄', error=failed)

    def weekly_groups_due(self, hhmm, start_date):
        if self.now < at(start_date, hhmm):
            return None
        for weeks_back in range(6):
            ref = self.now.date() - DAY * 7 * weeks_back
            d = week_last_trading_day(self.calendar, ref)
            if self.calendar_error:
                return None
            if d is None:
                continue
            if d < start_date:
                break
            if at(d, hhmm) <= self.now:
                return d
        return None

    def weekly_groups(self):
        expected = self.weekly_groups_due(1850, WEEKLY_GROUPS_START)
        if expected is None:
            if self.now < at(WEEKLY_GROUPS_START, 1850):
                self.add('weekly-groups', '每週族群名單', None, None, '尚未到首次到期日', status='ok')
            elif self.calendar_error:
                self.add('weekly-groups', '每週族群名單', None, None, self.calendar_error, status='empty')
            else:
                self.add('weekly-groups', '每週族群名單', None, None, '尚未到首次到期日', status='ok')
        else:
            matches = {}
            for path in files(self.groups, WEEKLY_GROUPS_NAME_RE):
                m = re.fullmatch(WEEKLY_GROUPS_NAME_RE, path.name)
                if m:
                    matches.setdefault((m[1], m[2]), {})[m[3]] = path
            complete_dates = []
            latest_base = None
            target_issues = []
            target_str = iso(expected)
            for (ep_num, day_str), pair in sorted(matches.items()):
                pair_day = iso_day(day_str)
                json_path = pair.get('json')
                md_path = pair.get('md')
                if day_str == target_str:
                    if not json_path or not nonempty(json_path):
                        target_issues.append(f'{target_str} 缺名單 JSON')
                        continue
                    if not md_path or not nonempty(md_path):
                        target_issues.append(f'{target_str} 缺名單 MD')
                        continue
                    raw_text = read(json_path)
                    doc = {} if '\ufffd' in raw_text else decode(raw_text)
                    if not doc:
                        target_issues.append(f'{target_str} 名單 JSON 無法讀取')
                        continue
                    raw_base = doc.get('基準日')
                    base = iso_day(raw_base)
                    if raw_base != target_str:
                        if base and (latest_base is None or base > latest_base):
                            latest_base = base
                        target_issues.append(f'{target_str} 名單基準日不符')
                        continue
                    complete_dates.append(expected)
                elif json_path and md_path and nonempty(json_path) and nonempty(md_path):
                    raw_text = read(json_path)
                    doc = {} if '\ufffd' in raw_text else decode(raw_text)
                    raw_base = doc.get('基準日')
                    base = iso_day(raw_base)
                    if base and raw_base == day_str and pair_day == base and base <= expected:
                        complete_dates.append(base)
            latest = max(complete_dates, default=latest_base)
            if expected in complete_dates:
                self.add('weekly-groups', '每週族群名單', expected, expected, f'{target_str} 名單完整', status='ok')
            else:
                detail = target_issues[0] if target_issues else f'{target_str} 缺名單檔'
                if latest and latest < expected:
                    status = 'stale'
                else:
                    status = 'empty'
                self.add('weekly-groups', '每週族群名單', latest, expected, detail, status=status)

        grade_expected = self.weekly_groups_due(1920, WEEKLY_GROUPS_GRADE_START)
        if grade_expected is None:
            if self.now < at(WEEKLY_GROUPS_GRADE_START, 1920):
                self.add('weekly-groups-grade', '族群名單對答案', None, None, '尚未到首次到期日', status='ok')
            elif self.calendar_error:
                self.add('weekly-groups-grade', '族群名單對答案', None, None, self.calendar_error, status='empty')
            else:
                self.add('weekly-groups-grade', '族群名單對答案', None, None, '尚未到首次到期日', status='ok')
        else:
            grade_str = iso(grade_expected)
            grades_path = self.groups / 'grades.jsonl'
            settled_dates = []
            if nonempty(grades_path):
                for line in read(grades_path, 8 << 20).splitlines():
                    if '\ufffd' in line:
                        continue
                    row = decode(line)
                    raw_settled = row.get('結算日')
                    if raw_settled == grade_str:
                        settled_dates.append(grade_expected)
                    else:
                        settled = iso_day(raw_settled)
                        if settled and settled < grade_expected:
                            settled_dates.append(settled)
            latest_grade = max(settled_dates, default=None)
            if grade_expected in settled_dates:
                self.add('weekly-groups-grade', '族群名單對答案', grade_expected, grade_expected,
                         f'{grade_str} 已有對答案紀錄', status='ok')
            elif latest_grade and latest_grade < grade_expected:
                self.add('weekly-groups-grade', '族群名單對答案', latest_grade, grade_expected,
                         f'{grade_str} 缺對答案紀錄', status='stale')
            else:
                self.add('weekly-groups-grade', '族群名單對答案', None, grade_expected,
                         f'{grade_str} 缺對答案紀錄', status='empty')

    def tpex_ledger(self):
        expected = self.now.date() - timedelta(days=8)
        try:
            doc, chosen = load_tpex_ledger(self.root / 'data/tpex-corporate-actions.json', self.root / 'data/tpex-corporate-actions.live.json',
                                           exists_fn=lambda p: metadata(p) is not None, read_fn=read)
        except TpexLedgerError as exc:
            return self.add('tpex-ledger', '上櫃除權息表涵蓋到哪一天', None, expected, str(exc).replace(f'{self.root}/', '')[:200], status='log_error')
        if doc is None or chosen is None:
            return self.add('tpex-ledger', '上櫃除權息表涵蓋到哪一天', None, expected, '找不到上櫃除權息帳本', status='empty')
        chosen_rel = chosen.relative_to(self.root).as_posix()
        latest = day(doc.get('covered_to'))
        if latest is None:
            return self.add('tpex-ledger', '上櫃除權息表涵蓋到哪一天', None, expected, f'{chosen_rel} 沒有有效的 covered_to', status='empty')
        self.add('tpex-ledger', '上櫃除權息表涵蓋到哪一天', latest, expected,
                 f'涵蓋至 {latest.isoformat()}，距今 {(self.now.date() - latest).days} 天（{chosen_rel}）')

    def run(self, cd_registry):
        cutoff = self.now - timedelta(minutes=10)
        release = self.lane('release', '發布巡查', cutoff)
        self.lane('drive-receive', '候選稿收件', cutoff)
        self.lane('postclose', '盤後原料與研究交接', due(self.settled, POST), receipt=True)
        self.episode_checks()
        self.lane('recording-preflight', '錄前檢查排程有沒有跑', due(self.settled, PREFLIGHT), receipt=True)
        self.feed()
        self.mirror(False)
        self.mirror(True)
        self.publication(release)
        self.notifications()
        bad = [k for k, status in self.lanes.items() if status != 'ok']
        self.add('lane-exits', '排程結束狀態總覽', None, None,
                 '異常排程 ' + '、'.join(bad) if bad else '各排程均有正常紀錄',
                 status=worst(*self.lanes.values()))
        try:
            status, latest, detail = cd_status(cd_registry, self.now)
        except (OSError, ValueError, RecursionError):
            status, latest, detail = 'empty', None, 'CD 資料無法讀取'
        self.add('cd-puller', 'CD 自動部署', latest, None, detail, status=status)
        self.weekly_groups()
        self.tpex_ledger()
        return dict(schema='jcv.prod-check/v1', repo='jcv-podcast',
                    checked_at=iso(self.now), items=self.items)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--runtime-root', type=Path, default=ROOT)
    parser.add_argument('--logs-dir', type=Path, default=Path.home() / 'Library/Logs/jcv-podcast')
    parser.add_argument('--state-dir', type=Path, default=Path.home() / '.local/state/jcv-podcast')
    parser.add_argument('--cd-registry', type=Path, default=CD_REGISTRY)
    parser.add_argument('--groups-dir', type=Path, default=GROUPS_DIR)
    parser.add_argument('--now')
    args = parser.parse_args()
    now = timestamp(args.now) if args.now is not None else datetime.now(TAIPEI).replace(microsecond=0)
    if not now:
        parser.error('invalid ISO time')
    report = Audit(args.runtime_root.absolute(), args.logs_dir.absolute(),
                   args.state_dir.absolute(), now, args.groups_dir.absolute()).run(args.cd_registry.absolute())
    payload = (json.dumps(report, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf-8')
    if len(payload) > 65536:
        raise ValueError('output too large')
    sys.stdout.buffer.write(payload)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('prod-check failed:', type(exc).__name__, file=sys.stderr)
        sys.exit(1)
