"""Use the workspace research gate for FinMind; standalone bundles fail closed."""
import sys
import urllib.parse
import urllib.request
from functools import lru_cache
from pathlib import Path


class FinMindGateUnavailable(RuntimeError):
    no_retry = True


def is_finmind(url):
    host = (urllib.parse.urlsplit(url).hostname or "").lower().rstrip(".")
    return host == "finmindtrade.com" or host.endswith(".finmindtrade.com")


@lru_cache(maxsize=1)
def finmind_opener():
    here = Path(__file__).resolve()
    tools = next((p / "tools" for p in here.parents if p.name == "podcast"), None)
    expected = tools / "lib" / "finmind_research_guard.py" if tools else None
    if not expected or not expected.is_file():
        raise FinMindGateUnavailable("FinMind 共用閘不可用；請使用已核准的 P3 工作區或既有原件")
    sys.path.insert(0, str(tools))
    try:
        from lib import finmind_research_guard
    finally:
        sys.path.remove(str(tools))
    if Path(finmind_research_guard.__file__).resolve() != expected:
        raise FinMindGateUnavailable("FinMind 共用閘來源不符；未送出請求")
    # Return the callable, so the shared gate identifies the actual caller's
    # entry and SHA rather than approving an adapter on behalf of all scripts.
    return finmind_research_guard.research_urlopen


class OfficialRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if is_finmind(newurl):
            raise FinMindGateUnavailable("官方來源轉向 FinMind；未送出轉址請求")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def open_official(request, timeout):
    return urllib.request.build_opener(OfficialRedirectHandler()).open(request, timeout=timeout)
