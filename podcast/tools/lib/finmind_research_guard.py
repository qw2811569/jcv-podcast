"""B2 research-only FinMind transport; cache readers must run before this call."""
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

RECORDING_WEEKDAYS = ("Wed", "Fri")
REGISTRY_FILE = Path(__file__).resolve().parents[2] / "episode-registry.json"


class ResearchFinMindBlockedError(RuntimeError):
    no_retry = True

    def __init__(self, reason):
        super().__init__(f"RESEARCH_FINMIND_BLOCKED: {reason}；改用既有 cache／pin 原件，不重試上游。")


def assert_research_finmind_allowed():
    try:
        raw = REGISTRY_FILE.read_text(encoding="utf-8")
    except (OSError, UnicodeError) as error:
        raise ResearchFinMindBlockedError("episode-registry.json 無法讀取") from error
    try:
        registry = json.loads(raw)
    except (ValueError, UnicodeError) as error:
        raise ResearchFinMindBlockedError("episode-registry.json JSON 解析失敗") from error
    if (not isinstance(registry, dict) or type(registry.get("schema_version")) is not int
            or registry["schema_version"] != 1 or not isinstance(registry.get("episodes"), dict)
            or not registry["episodes"] or not isinstance(registry.get("active_episode"), str)
            or registry["active_episode"] not in registry["episodes"]):
        raise ResearchFinMindBlockedError("episode-registry.json schema 不符")
    dates = set()
    for key, episode in registry["episodes"].items():
        try:
            value = episode["air_date"]
            if (not isinstance(episode, dict) or type(episode.get("episode")) is not int
                    or episode["episode"] < 1 or key != f'ep{episode["episode"]}'
                    or not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value)):
                raise ValueError()
            date.fromisoformat(value)
        except (KeyError, TypeError, ValueError) as error:
            raise ResearchFinMindBlockedError("episode-registry.json episode／air_date schema 不符") from error
        dates.add(value)
    now = datetime.now(ZoneInfo("Asia/Taipei"))
    weekday = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")[now.weekday()]
    if weekday in RECORDING_WEEKDAYS or now.date().isoformat() in dates:
        raise ResearchFinMindBlockedError(f"錄音日 {now.date().isoformat()}({weekday}) Asia/Taipei 00:00–24:00")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ResearchFinMindBlockedError("研究 transport 禁止自動 redirect；離線核對來源")


def research_urlopen(request, timeout=45):
    url = request.full_url if isinstance(request, urllib.request.Request) else request
    host = (urllib.parse.urlsplit(url).hostname or "").lower().rstrip(".")
    if host == "finmindtrade.com" or host.endswith(".finmindtrade.com"):
        assert_research_finmind_allowed()
    return urllib.request.build_opener(_NoRedirect()).open(request, timeout=timeout)
