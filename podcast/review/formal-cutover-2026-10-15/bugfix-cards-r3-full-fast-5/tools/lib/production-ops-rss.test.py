"""Self-contained fake fixtures. No producer/root/runtime dependency."""
import builtins
import contextlib
import copy
import hashlib
import io
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from datetime import datetime, timezone, timedelta, tzinfo
import xml.etree.ElementTree
from email.utils import parsedate_to_datetime

SOURCE = Path(__file__).with_name("production-ops-rss.py").read_text()
MODULE = {}
exec(compile(SOURCE, "production-ops-rss.py", "exec"), MODULE)
inspect = MODULE["inspect_offline_rss"]
NOW = datetime(2026, 10, 11, 1, tzinfo=timezone.utc)
CANARY = "SECRET_CANARY_DO_NOT_ECHO"


def item(title="EP.61｜topic", guid="guid61", url="https://audio.example/61.mp3",
         published="Sun, 11 Oct 2026 00:00:00 +0000"):
    return f'<item><title>{title}</title><guid>{guid}</guid><pubDate>{published}</pubDate><enclosure url="{url}"/></item>'


def fixtures():
    return (f'<rss version="2.0"><channel>{item()}</channel></rss>'.encode(),
            json.dumps({"episodes": {"ep61": {"episode": 61, "air_date": "2026-10-11", "status": "in_production"}}}).encode())


def capture_for(rss, registry):
    return {"schema": "podcast-rss-capture/v1", "episode": "ep61", "feed_url": MODULE["RSS_URL"],
            "rss_sha256": hashlib.sha256(rss).hexdigest(), "registry_sha256": hashlib.sha256(registry).hexdigest(),
            "captured_at": "2026-10-11T00:30:00Z"}


class OfflineRssTests(unittest.TestCase):
    def run_fixture(self, rss=None, registry=None, **kwargs):
        default_rss, default_registry = fixtures()
        rss = default_rss if rss is None else rss
        registry = default_registry if registry is None else registry
        options = {"capture": capture_for(rss, registry), "now": NOW, "ttl_seconds": 3600}
        options.update(kwargs)
        return inspect(rss, registry, "ep61", **options)

    def expect(self, reason, **kwargs):
        result = self.run_fixture(**kwargs)
        self.assertEqual(result["reason"], reason)
        self.assertEqual(result["status"], {"HISTORICAL_MATCH": "BOUND_OFFLINE_RSS", "CAPTURE_EXPIRED": "STALE",
                                          "MISSING_BYTES": "UNAVAILABLE"}.get(reason, "UNKNOWN"))
        for key in ("ready", "live_current", "producer_authenticated"):
            self.assertIs(result[key], False)
        return result

    def test_historical_bound_not_publication_ref(self):
        result = self.expect("HISTORICAL_MATCH")
        for key in ("proof", "role", "checked_at", "title", "pub_date_utc"):
            self.assertNotIn(key, result)
        self.assertEqual(result["published_at_utc"], "2026-10-11T00:00:00+00:00")

    def test_registry_status_never_evidence(self):
        for status in ("published", "recorded", CANARY, None):
            registry = json.loads(fixtures()[1]); registry["episodes"]["ep61"]["status"] = status
            self.expect("HISTORICAL_MATCH", registry=json.dumps(registry).encode())

    def test_ttl_boundary_and_stale(self):
        self.expect("HISTORICAL_MATCH", ttl_seconds=1800)
        self.expect("CAPTURE_EXPIRED", ttl_seconds=1799)

    def test_bad_ttl(self):
        for value in (True, False, 0, -1, float("nan"), float("inf"), 86401, 10**1000, "3600", None):
            self.expect("INVALID_CLOCK", ttl_seconds=value)

    def expect_ttl_without_callbacks(self, bypass):
        calls = []
        class CallerMeta(type):
            def __eq__(cls, other):
                calls.append('metaclass.__eq__')
                print(CANARY)
                return bypass
        class CallerTTL(metaclass=CallerMeta):
            def __gt__(self, other):
                calls.append('TTL.__gt__')
                print(CANARY, file=sys.stderr)
                return True
            def __le__(self, other):
                calls.append('TTL.__le__')
                return True
            def __lt__(self, other):
                calls.append('TTL.__lt__')
                return False
        output, errors = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            self.expect("INVALID_CLOCK", ttl_seconds=CallerTTL())
        self.assertEqual(calls, [])
        self.assertEqual(output.getvalue(), "")
        self.assertEqual(errors.getvalue(), "")

    def test_ttl_rejected_metaclass_does_not_echo_or_execute(self):
        self.expect_ttl_without_callbacks(False)

    def test_ttl_bypass_metaclass_does_not_echo_or_execute(self):
        self.expect_ttl_without_callbacks(True)

    def test_ttl_numeric_subclasses_cannot_override_comparisons(self):
        calls = []
        class CallerInt(int):
            def __gt__(self, other):
                calls.append('int.__gt__')
                return True
        class CallerFloat(float):
            def __le__(self, other):
                calls.append('float.__le__')
                return True
        for value in (CallerInt(3600), CallerFloat(3600)):
            self.expect("INVALID_CLOCK", ttl_seconds=value)
        self.assertEqual(calls, [])

    def test_clock_requires_explicit_aware_datetime(self):
        for value in (None, "2026-10-11", datetime(2026, 10, 11)):
            self.expect("INVALID_CLOCK", now=value)

    def test_bad_caller_timezone_is_fixed_enum(self):
        class BadZone(tzinfo):
            def utcoffset(self, value):
                return timedelta(hours=25)
        self.expect("INVALID_CLOCK", now=datetime(2026, 10, 11, tzinfo=BadZone()))

    def test_caller_timezone_callbacks_are_not_executed(self):
        calls = []
        class CallerZone(tzinfo):
            def utcoffset(self, value):
                calls.append('callback')
                return timedelta(0)
        self.expect("INVALID_CLOCK", now=datetime(2026, 10, 11, 1, tzinfo=CallerZone()))
        self.assertEqual(calls, [])

    def test_capture_keys_cannot_run_hash_callbacks(self):
        calls = []
        class Key:
            def __hash__(self):
                calls.append('callback')
                return 123
        rss, registry = fixtures(); capture = capture_for(rss, registry)
        capture[Key()] = 'value'
        calls.clear()  # caller dictionary construction is outside adapter
        self.expect("INVALID_CAPTURE", capture=capture)
        self.assertEqual(calls, [])

    def test_missing_bytes(self):
        rss, registry = fixtures()
        for value in (None, b"", bytearray(rss), rss.decode()):
            result = inspect(value, registry, "ep61", capture={}, now=NOW, ttl_seconds=1)
            self.assertEqual(result["status"], "UNAVAILABLE")

    def test_input_limit(self):
        self.expect("INPUT_TOO_LARGE", rss=b"x" * (MODULE["MAX_BYTES"] + 1))
        self.expect("INPUT_TOO_LARGE", registry=b"x" * (MODULE["MAX_BYTES"] + 1))

    def test_bad_episode_redacted(self):
        rss, registry = fixtures()
        for ep in (CANARY, "ep0", "ep01", "EP61", "ep６１", None, 61, "ep" + "9" * 40):
            result = inspect(rss, registry, ep, capture={}, now=NOW, ttl_seconds=1)
            self.assertEqual(result["reason"], "INVALID_EP")
            self.assertIsNone(result["episode"])
            self.assertNotIn(CANARY, json.dumps(result))

    def test_capture_closed_schema(self):
        rss, registry = fixtures(); capture = capture_for(rss, registry)
        for changed in (None, {}, {**capture, "live": True}, {**capture, CANARY: CANARY}):
            self.expect("INVALID_CAPTURE", capture=changed)
        for key in capture:
            for value in (None, True, CANARY):
                self.expect("INVALID_CAPTURE", capture={**capture, key: value})

    def test_capture_hash_mismatch(self):
        rss, registry = fixtures(); capture = capture_for(rss, registry)
        for key in ("rss_sha256", "registry_sha256"):
            for value in ("a" * 64, "A" * 64, "0" * 63):
                self.expect("INVALID_CAPTURE", capture={**capture, key: value})

    def test_capture_times(self):
        rss, registry = fixtures(); capture = capture_for(rss, registry)
        for value in ("2026-10-11T00:30:00", "20261011T003000Z", "2026-10-11T00:30:00-00:00",
                      "2026-10-11T00:30:00+08:99", "2026-02-30T00:30:00Z", "2026-10-11T01:00:01Z"):
            self.expect("INVALID_CAPTURE", capture={**capture, "captured_at": value})
        for value in ("2026-10-11T08:30:00+08:00", "2026-10-11T00:30:00.123Z"):
            self.expect("HISTORICAL_MATCH", capture={**capture, "captured_at": value})

    def test_registry_strict_json(self):
        for raw in (b'[]', b'{}', b'{"episodes":null}', b'\xff', b'{"x":NaN}',
                    b'{"episodes":{},"episodes":{}}', b'{"x":Infinity}', b'{broken'):
            self.expect("INVALID_REGISTRY", registry=raw)

    def test_json_float_overflow_is_not_finite(self):
        _, registry = fixtures()
        for value in (b'1e999', b'-1e999'):
            self.expect("INVALID_REGISTRY", registry=registry[:-1] + b',"extra":' + value + b'}')

    def test_registry_entry_contract(self):
        for entry in (None, [], {"episode": True, "air_date": "2026-10-11"}, {"episode": 62, "air_date": "2026-10-11"},
                      {"episode": "61", "air_date": "2026-10-11"}, {"episode": 61},
                      *({"episode": 61, "air_date": value} for value in ("20261011", "2026-02-30", "1979-10-11", True))):
            self.expect("INVALID_REGISTRY", registry=json.dumps({"episodes": {"ep61": entry}}).encode())

    def test_xml_contract(self):
        for raw in (b'\xff', b'<rss', b'<html/>', b'<rss version="2.0"><channel/></rss>',
                    b'<rss><channel><item/></channel></rss>', b'<rss version="2.0"><channel/><channel/></rss>',
                    b'<rss version="2.0" xmlns="urn:wrong"><channel><item/></channel></rss>'):
            self.expect("INVALID_XML", rss=raw)

    def test_dtd_entities_encodings(self):
        rss, _ = fixtures()
        for raw in (b'<!DOCTYPE rss [<!ENTITY x "secret">]>' + rss,
                    ('<!DOCTYPE rss [<!ENTITY x "secret">]>' + rss.decode()).encode("utf-16"),
                    b'<?xml version="1.0" encoding="ISO-8859-1"?>' + rss):
            self.expect("INVALID_XML", rss=raw)
        self.expect("HISTORICAL_MATCH", rss=b'\xef\xbb\xbf' + rss)

    def test_no_bom_utf16_nul_encoding_and_entities(self):
        rss, _ = fixtures()
        ascii_xml = rss.decode().replace('｜', '&#65372;')
        entity_xml = '<!DOCTYPE rss [<!ENTITY x "guid61">]>' + ascii_xml.replace('<guid>guid61</guid>', '<guid>&x;</guid>')
        for encoding in ('utf-16-le', 'utf-16-be'):
            for text in (ascii_xml, entity_xml):
                self.expect("INVALID_XML", rss=text.encode(encoding))

    def test_original_parser_rejects_encoding_alias_and_extra_bom(self):
        rss, _ = fixtures()
        for raw in (b'<?xml version="1.0" encoding="utf8"?>' + rss,
                    b'<?xml version="1.0" encoding="UTF8"?>' + rss,
                    b'\xef\xbb\xbf<?xml version="1.0" encoding="utf8"?>' + rss,
                    b'\xef\xbb\xbf\xef\xbb\xbf' + rss,
                    b'\xef\xbb\xbf\xef\xbb\xbf<?xml?>' + rss):
            self.expect("INVALID_XML", rss=raw)

    def test_item_uniqueness_prefix(self):
        for body in (item(title="EP.610｜wrong"), item() + item(), item(title="EP61 topic"),
                     '<item><itunes:title xmlns:itunes="urn:i">EP.61｜wrong</itunes:title></item>'):
            self.expect("ITEM_NOT_UNIQUE", rss=f'<rss version="2.0"><channel>{body}</channel></rss>'.encode())

    def test_required_fields_and_duplicates(self):
        body = item()
        variants = [body.replace(f'</{name}>', f'</{name}><{name}/>') for name in ("title", "guid", "pubDate")]
        variants += [body.replace('<enclosure ', '<enclosure url="https://other.example/a"/><enclosure '),
                     body.replace('<guid>guid61</guid>', '<guid/>'), body.replace('<pubDate>Sun, 11 Oct 2026 00:00:00 +0000</pubDate>', ''),
                     body.replace('<guid>guid61</guid>', '<guid><nested>guid61</nested></guid>')]
        for variant in variants:
            self.expect("INVALID_ITEM", rss=f'<rss version="2.0"><channel>{variant}</channel></rss>'.encode())

    def test_cross_item_duplicate_identifiers(self):
        for other in (item(title="EP.60｜other", url="https://other.example/60.mp3"),
                      item(title="EP.60｜other", guid="other")):
            self.expect("INVALID_ITEM", rss=f'<rss version="2.0"><channel>{item()}{other}</channel></rss>'.encode())
        self.expect("HISTORICAL_MATCH", rss=f'<rss version="2.0"><channel>{item()}<item><guid/></item></channel></rss>'.encode())

    def test_url_stricter_than_producer(self):
        for url in ("file:///etc/passwd", "https:///missing", "https://host:99999/a", "https://user@host/a",
                    "https://bad..host/a", "https://host/a#secret", "https://-host/a", "https://host/a b"):
            self.expect("INVALID_ITEM", rss=f'<rss version="2.0"><channel>{item(url=url)}</channel></rss>'.encode())

    def test_ip_enclosures_are_not_dns_hosts(self):
        for host in ('127.0.0.1', '192.168.1.2', '2130706433', '0x7f000001', '[::1]', '0177.0.0.1'):
            self.expect("INVALID_ITEM", rss=f'<rss version="2.0"><channel>{item(url="https://" + host + "/a.mp3")}</channel></rss>'.encode())

    def test_publication_date_contract(self):
        for value in ("broken", "Sun, 11 Oct 2026 00:00:00", "Fri, 09 Oct 2026 00:00:00 +0000",
                      "Sun, 11 Oct 2026 00:31:00 +0000", "Sun, 11 Oct 2026 01:01:00 +0000"):
            self.expect("INVALID_PUBLICATION_TIME", rss=f'<rss version="2.0"><channel>{item(published=value)}</channel></rss>'.encode())
        self.expect("HISTORICAL_MATCH", rss=f'<rss version="2.0"><channel>{item(published="Sat, 10 Oct 2026 16:00:00 +0000")}</channel></rss>'.encode())

    def test_bad_content_not_stale(self):
        self.expect("INVALID_XML", rss=b'<broken', ttl_seconds=1)
        self.expect("INVALID_REGISTRY", registry=b'{}', ttl_seconds=1)
        self.expect("ITEM_NOT_UNIQUE", rss=f'<rss version="2.0"><channel>{item(title="wrong")}</channel></rss>'.encode(), ttl_seconds=1)

    def test_no_canary_echo(self):
        for rss in (f'<rss version="2.0"><channel>{item(title="EP.61｜" + CANARY, guid=CANARY, url="https://audio.example/" + CANARY)}</channel></rss>'.encode(),
                    CANARY.encode()):
            output = io.StringIO()
            with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
                result = self.run_fixture(rss=rss)
            self.assertNotIn(CANARY, json.dumps(result) + output.getvalue())

    def test_import_and_call_zero_application_io(self):
        # Warm stdlib imports before observing application source execution.
        active = [False]
        observed = []
        def audit(event, args):
            if active[0] and event not in {"exec", "import", "object.__getattr__", "object.__setattr__", "sys._getframe", "builtins.id"}:
                observed.append(event)
                raise RuntimeError("forbidden application I/O")
        class EnvGuard(dict):
            def __getitem__(self, key):
                raise RuntimeError("environment")
            def get(self, *args):
                raise RuntimeError("environment")
            def __iter__(self):
                raise RuntimeError("environment")
            def __contains__(self, key):
                raise RuntimeError("environment")
            def copy(self):
                raise RuntimeError("environment")
            def keys(self):
                raise RuntimeError("environment")
            def items(self):
                raise RuntimeError("environment")
            def values(self):
                raise RuntimeError("environment")
        sys.addaudithook(audit)
        rss, registry = fixtures(); capture = capture_for(rss, registry)
        code = compile(SOURCE, "production-ops-rss.py", "exec")
        output = io.StringIO()
        try:
            with patch.object(os, "environ", EnvGuard()), contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
                active[0] = True
                scope = {}
                exec(code, scope)
                result = scope["inspect_offline_rss"](rss, registry, "ep61", capture=capture, now=NOW, ttl_seconds=3600)
                self.assertEqual(observed, [])
                # Mutation counterexamples: no operation reaches the OS.
                for forbidden in (lambda: os.listdir('/'), lambda: os.scandir('/'),
                                  lambda: os.mkdir('/tmp/a05-mutation-never-created'),
                                  lambda: os.remove('/tmp/a05-mutation-never-removed'),
                                  lambda: os.system('false'), lambda: builtins.open('/etc/passwd')):
                    with self.assertRaises(RuntimeError):
                        forbidden()
        finally:
            active[0] = False
        self.assertEqual(result["status"], "BOUND_OFFLINE_RSS")
        self.assertEqual(observed, ['os.listdir', 'os.scandir', 'os.mkdir', 'os.remove', 'os.system', 'open'])
        self.assertEqual(output.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
