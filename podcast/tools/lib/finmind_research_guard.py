"""B2 research-only FinMind transport; cache readers must run before this call."""
import json
import base64
import hashlib
import inspect
import io
import os
import re
import subprocess
import uuid
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

RECORDING_WEEKDAYS = ("Wed", "Fri")
REGISTRY_FILE = Path(__file__).resolve().parents[2] / "episode-registry.json"
GATE_CLI = Path(__file__).resolve().parents[1] / "finmind-research-gate.mjs"
RUN_ID = str(uuid.uuid4())
_attempts = {}


class ResearchFinMindBlockedError(RuntimeError):
    no_retry = True

    def __init__(self, reason):
        super().__init__(f"RESEARCH_FINMIND_BLOCKED: {reason}；改用既有 cache／pin 原件，不重試上游。")


class ResearchFinMindMaintenanceError(ResearchFinMindBlockedError):
    def __init__(self):
        super().__init__("FINMIND_MAINTENANCE：FinMind 維護中（台北週日 00:00 至 07:00），未送出這次請求。")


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
    if weekday == "Sun" and now.hour < 7:
        raise ResearchFinMindMaintenanceError()


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ResearchFinMindBlockedError("研究 transport 禁止自動 redirect；離線核對來源")


def research_urlopen(request, timeout=45):
    url = request.full_url if isinstance(request, urllib.request.Request) else request
    host = (urllib.parse.urlsplit(url).hostname or "").lower().rstrip(".")
    if host == "finmindtrade.com" or host.endswith(".finmindtrade.com"):
        assert_research_finmind_allowed()
        source = Path(inspect.currentframe().f_back.f_code.co_filename).resolve()
        root = Path(__file__).resolve().parents[3]
        entry = "P3:" + str(source.relative_to(root))
        retry = _attempts.get(url, 0)
        _attempts[url] = retry + 1
        body = request.data if isinstance(request, urllib.request.Request) else None
        payload = {"url": url, "entry": entry, "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                   "runId": RUN_ID, "attemptId": str(uuid.uuid4()), "retry": retry,
                   "method": request.get_method() if isinstance(request, urllib.request.Request) else "GET", "timeoutMs": max(50, min(45000, int(timeout * 1000))),
                   "headers": dict(request.header_items()) if isinstance(request, urllib.request.Request) else {},
                   "bodyBase64": base64.b64encode(body).decode() if body is not None else None}
        try:
            # Parent never sends FinMind HTTP. Each call/retry invokes the same Node gate.
            result = subprocess.run([os.environ.get("JCV_FINMIND_GATE_NODE", "node"), str(GATE_CLI), "send"],
                                    input=json.dumps(payload), text=True, capture_output=True,
                                    timeout=95, check=False)
            output = json.loads(result.stdout)
        except (OSError, ValueError, subprocess.TimeoutExpired) as error:
            raise ResearchFinMindBlockedError("GATE_SUBPROCESS_UNTRUSTED") from error
        if result.returncode or not output.get("ok"):
            if result.returncode == 42 and output.get("reasonCode") == "FINMIND_MAINTENANCE":
                if _attempts[url] == retry + 1:
                    _attempts[url] = retry
                raise ResearchFinMindMaintenanceError()
            raise ResearchFinMindBlockedError("GATE_DENIED；請查共用 gate status")
        status = output["status"]
        response = urllib.response.addinfourl(io.BytesIO(base64.b64decode(output["bodyBase64"])), output["headers"], url, status)
        if status >= 400:
            raise urllib.error.HTTPError(url, status, "FinMind HTTP error", output["headers"], response)
        return response
    return urllib.request.build_opener(_NoRedirect()).open(request, timeout=timeout)
