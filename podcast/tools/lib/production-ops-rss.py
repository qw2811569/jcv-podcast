"""Pure, caller-supplied historical RSS evidence. Never a live publication proof.

The original contract is sync-published-registry.py prove(); this stricter
adapter does not import or execute it. TTL is in seconds, inclusive at expiry.
Only direct application I/O/imports are forbidden; stdlib may import helpers.
"""
import hashlib
import json
import math
import re
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

RSS_URL = "https://open.firstory.me/rss/user/cmmlxzdca1gpj01y9fau407u4"
MAX_BYTES = 4 * 1024 * 1024
MAX_TTL_SECONDS = 86400
TAIPEI = timezone(timedelta(hours=8))  # only air_date >= 1980, no DST
CAPTURE_KEYS = frozenset({"schema", "episode", "feed_url", "rss_sha256",
                          "registry_sha256", "captured_at"})
EP = re.compile(r"ep[1-9][0-9]*", re.ASCII)
HEX = re.compile(r"[0-9a-f]{64}", re.ASCII)
STAMP = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}"
                   r"(?:\.[0-9]{1,6})?(?:Z|[+-][0-9]{2}:[0-9]{2})", re.ASCII)


def _sha(raw):
    return hashlib.sha256(raw).hexdigest()


def _result(episode, status, reason, **bound):
    return {"schema": "production-ops-offline-rss/v1", "episode": episode,
            "status": status, "reason": reason, "live_current": False,
            "ready": False, "producer_authenticated": False, **bound}


def _stamp(value):
    if type(value) is not str or not STAMP.fullmatch(value):
        raise ValueError("timestamp")
    if value.endswith("-00:00"):  # RFC3339 unknown offset is not authority
        raise ValueError("offset")
    offset = value[-6:] if not value.endswith("Z") else None
    if offset and (int(offset[1:3]) > 23 or int(offset[4:6]) > 59):
        raise ValueError("offset")
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate key")
        result[key] = value
    return result


def _constant(_):
    raise ValueError("nonfinite")


def _float(value):
    parsed = float(value)
    if not math.isfinite(parsed):
        raise ValueError("nonfinite")
    return parsed


def _field(item, name, attribute=None):
    nodes = item.findall(name)  # unnamespaced direct children only, like prove
    if len(nodes) != 1 or list(nodes[0]):
        raise ValueError("field")
    value = nodes[0].get(attribute) if attribute else nodes[0].text
    if not value or not value.strip():
        raise ValueError("field")
    return value.strip()


def _url(value):
    # Deliberately stricter than original urlparse: DNS hosts, no userinfo,
    # fragments, whitespace, IP literals, or out-of-range ports.
    match = re.fullmatch(r"https?://([A-Za-z0-9.-]+)(?::([0-9]{1,5}))?(/[^\s#]*)?", value)
    if not match:
        return False
    host, port, _ = match.groups()
    labels = host.split(".")
    return (len(host) <= 253 and re.fullmatch(r"[A-Za-z]+", labels[-1]) is not None
            and all(re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?", label)
                                   for label in labels)
            and (port is None or 0 < int(port) <= 65535))


def inspect_offline_rss(rss_bytes, registry_bytes, episode, *, capture, now, ttl_seconds):
    """Return fixed enums, never echo untrusted content or exception messages.

    Capture is closed-schema but unauthenticated. Hash agreement is not producer
    authentication, currentness, adoption, receipt of audio, or a READY gate.
    STALE is only assigned after all content and identity checks succeed.
    """
    if type(episode) is not str or not EP.fullmatch(episode) or len(episode) > 12:
        return _result(None, "UNKNOWN", "INVALID_EP")
    result = lambda status, reason, **kw: _result(episode, status, reason, **kw)
    if any(type(raw) is not bytes or not raw for raw in (rss_bytes, registry_bytes)):
        return result("UNAVAILABLE", "MISSING_BYTES")
    if any(len(raw) > MAX_BYTES for raw in (rss_bytes, registry_bytes)):
        return result("UNKNOWN", "INPUT_TOO_LARGE")
    try:
        if (type(now) is not datetime or type(now.tzinfo) is not timezone
                or (type(ttl_seconds) is not int and type(ttl_seconds) is not float)
                or (type(ttl_seconds) is float and not math.isfinite(ttl_seconds))
                or not 0 < ttl_seconds <= MAX_TTL_SECONDS):
            raise ValueError("clock")
        now = now.astimezone(timezone.utc)
    except Exception:  # caller tzinfo may itself throw; never echo the exception
        return result("UNKNOWN", "INVALID_CLOCK")
    rss_sha, registry_sha = _sha(rss_bytes), _sha(registry_bytes)
    try:
        if (type(capture) is not dict or any(type(key) is not str for key in capture)
                or set(capture) != CAPTURE_KEYS):
            raise ValueError("capture")
        if any(type(value) is not str for value in capture.values()):
            raise ValueError("capture")
        if (capture["schema"] != "podcast-rss-capture/v1" or capture["episode"] != episode
                or capture["feed_url"] != RSS_URL
                or not HEX.fullmatch(capture["rss_sha256"])
                or not HEX.fullmatch(capture["registry_sha256"])
                or capture["rss_sha256"] != rss_sha or capture["registry_sha256"] != registry_sha):
            raise ValueError("capture")
        captured = _stamp(capture["captured_at"])
        if captured > now:
            raise ValueError("future")
    except (ValueError, TypeError, OverflowError):
        return result("UNKNOWN", "INVALID_CAPTURE")
    try:
        registry = json.loads(registry_bytes.decode("utf-8"), object_pairs_hook=_object,
                              parse_constant=_constant, parse_float=_float)
        if type(registry) is not dict or type(registry.get("episodes")) is not dict:
            raise ValueError("registry")
        entry = registry["episodes"][episode]
        if (type(entry) is not dict or type(entry.get("episode")) is not int
                or entry["episode"] != int(episode[2:])):
            raise ValueError("episode")
        air_text = entry["air_date"]
        if type(air_text) is not str or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", air_text):
            raise ValueError("air date")
        air = date.fromisoformat(air_text)
        if air.isoformat() != air_text or air < date(1980, 1, 1):
            raise ValueError("air date")
    except (ValueError, TypeError, KeyError, OverflowError, RecursionError):
        return result("UNKNOWN", "INVALID_REGISTRY")
    try:
        text = rss_bytes.decode("utf-8-sig")
        if "\x00" in text or re.search(r"<!\s*(?:DOCTYPE|ENTITY)\b", text, re.I):
            raise ValueError("DTD")
        encoding = re.search(r"<\?xml\b[^?]*encoding\s*=\s*['\"]([^'\"]+)['\"]", text, re.I)
        if encoding and encoding[1].lower() not in {"utf-8", "utf8"}:
            raise ValueError("encoding")
        root = ET.fromstring(rss_bytes)  # original prove's encoding/BOM semantics
        channels = root.findall("channel")
        if root.tag != "rss" or root.get("version") != "2.0" or len(channels) != 1:
            raise ValueError("rss")
        items = channels[0].findall("item")
        if not items:
            raise ValueError("items")
    except (ValueError, ET.ParseError, RecursionError):
        return result("UNKNOWN", "INVALID_XML")
    prefix = f"EP.{entry['episode']}｜"
    matches = [item for item in items if (item.findtext("title") or "").strip().startswith(prefix)]
    if len(matches) != 1:
        return result("UNKNOWN", "ITEM_NOT_UNIQUE")
    try:
        item = matches[0]
        title = _field(item, "title")
        guid = _field(item, "guid")
        published_text = _field(item, "pubDate")
        enclosure = _field(item, "enclosure", "url")
        if not title.startswith(prefix) or not _url(enclosure):
            raise ValueError("item")
        # Any other direct GUID/enclosure node matching the target is ambiguous.
        # Missing/empty identifiers in unrelated items do not become identities.
        for other in items:
            if other is item:
                continue
            if any((node.text or "").strip() == guid for node in other.findall("guid")):
                raise ValueError("duplicate guid")
            if any((node.get("url") or "").strip() == enclosure for node in other.findall("enclosure")):
                raise ValueError("duplicate enclosure")
    except (ValueError, TypeError):
        return result("UNKNOWN", "INVALID_ITEM")
    try:
        published = parsedate_to_datetime(published_text)
        if (published.tzinfo is None or published.utcoffset() is None
                or published.astimezone(TAIPEI).date() < air
                or published > captured or published > now):
            raise ValueError("published")
        normalized = published.astimezone(timezone.utc).isoformat()
    except (ValueError, TypeError, IndexError, OverflowError):
        return result("UNKNOWN", "INVALID_PUBLICATION_TIME")
    bound = {"rss_sha256": rss_sha, "registry_sha256": registry_sha,
             "guid_sha256": _sha(guid.encode()), "enclosure_url_sha256": _sha(enclosure.encode()),
             "published_at_utc": normalized, "capture_declared_at_utc": captured.astimezone(timezone.utc).isoformat()}
    if (now - captured).total_seconds() > ttl_seconds:
        return result("STALE", "CAPTURE_EXPIRED", **bound)
    return result("BOUND_OFFLINE_RSS", "HISTORICAL_MATCH", **bound)
