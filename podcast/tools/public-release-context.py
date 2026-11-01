#!/usr/bin/env python3
"""Read public Podcast/IG continuity before drafting; never infer unpublished work.

This is editorial context, not a source for market prices, positions or calls.
An unavailable public site is reported as a gap and never blocks the script.
"""

import argparse
import base64
import subprocess
import shutil
from concurrent.futures import ThreadPoolExecutor
import hashlib
import html
from http.client import HTTPException
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo


PODCAST_DIR = Path(__file__).resolve().parent.parent
RSS_URL = "https://open.firstory.me/rss/user/cmmlxzdca1gpj01y9fau407u4"
IG_PROFILE = "https://www.instagram.com/jiucaivoice/"
TAIPEI = ZoneInfo("Asia/Taipei")
EPISODE_TITLE = re.compile(r"^EP\.?\s*(\d+)\s*[｜|:：–-]", re.I)
IG_POST_PATH = re.compile(r"^/p/([A-Za-z0-9_-]+)/?$")
OG_URL = re.compile(r'<meta\s+property="og:url"\s+content="([^"]+)"', re.I)
OG_TITLE = re.compile(r'<meta\s+property="og:title"\s+content="([^"]+)"', re.I)
OG_DESCRIPTION = re.compile(r'<meta\s+property="og:description"\s+content="([^"]+)"', re.I)
IG_PUBLIC_DATE = re.compile(r"\bon ([A-Za-z]+ \d{1,2}, \d{4}):")
TAG = re.compile(r"<[^>]+>")


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "JiuCaiPodcastPublicContext/1.0"})
    with urllib.request.urlopen(request, timeout=4) as response:
        return response.read()


def clean(text, limit=650):
    plain = html.unescape(TAG.sub(" ", text or ""))
    plain = " ".join(plain.split())
    advertising = re.search(r"以上為[^—]{0,200}廣告\s*——", plain)
    if advertising:
        plain = plain[advertising.end():].strip()
    return plain[:limit]


def podcast_items(rss_bytes, before_date):
    root = ET.fromstring(rss_bytes)
    if root.tag != "rss" or not root.findall("./channel/item"):
        raise ValueError("Firstory RSS 缺 channel/item，無法確認公開集數")
    found = []
    skipped = []
    for item in root.findall("./channel/item"):
        title = (item.findtext("title") or "").strip()
        match = EPISODE_TITLE.match(title)
        enclosure = item.find("enclosure")
        try:
            published = parsedate_to_datetime(item.findtext("pubDate") or "")
            if published.tzinfo is None:
                skipped.append({"title": title, "published_at_taipei": None,
                                "reason": "RSS pubDate 無可驗證時區；不能判定是否為最近一集"})
                continue
            if published.astimezone(TAIPEI).date().isoformat() >= before_date:
                continue
        except (TypeError, ValueError, IndexError):
            skipped.append({"title": title, "published_at_taipei": None,
                            "reason": "RSS pubDate 缺失或格式無法解析；不能判定是否為最近一集"})
            continue
        published_at = published.astimezone(TAIPEI).strftime("%Y-%m-%d(%a) %H:%M")
        if not match or not item.findtext("guid") or enclosure is None or not enclosure.get("url"):
            skipped.append({"title": title, "published_at_taipei": published_at,
                            "reason": "集號格式或 RSS 音檔／guid 缺件；不能當已核對單集"})
            continue
        found.append({
            "episode": f"ep{match.group(1)}", "title": title,
            "published_at_taipei": published_at,
            "url": (item.findtext("link") or "").strip(),
            "description_excerpt": clean(item.findtext("description") or ""),
            "public_audio_enclosure": True,
            "public_audio_url": enclosure.get("url"),
            "audio_transcribed_this_run": False,
        })
    return (sorted(found, key=lambda item: item["published_at_taipei"], reverse=True)[:3],
            sorted(skipped, key=lambda item: item["published_at_taipei"] or "9999", reverse=True)[:3])


def episode_key(value):
    match = re.fullmatch(r"(?i)ep\s*0*([1-9]\d*)", str(value or ""))
    return f"ep{match.group(1)}" if match else str(value or "").casefold()


def confirmation_time(value):
    if not isinstance(value, str):
        return None
    try:
        instant = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if instant.tzinfo is None:
            return None
        return instant.astimezone(timezone.utc).isoformat()
    except (ValueError, OverflowError):
        return None


def local_copy_check(podcast_dir, row):
    claimed = row.get("published_version_verified") is True
    evidence = row.get("verification") if isinstance(row.get("verification"), dict) else {}
    refs = evidence.get("local_images")
    if not claimed:
        return False, "not_claimed", []
    if not isinstance(refs, list) or not refs:
        return False, "image_sha_missing", []
    checked = []
    base = podcast_dir.resolve()
    for ref in refs:
        if not isinstance(ref, dict):
            return False, "image_ref_invalid", []
        relative, expected = ref.get("path"), ref.get("sha256")
        if not isinstance(relative, str) or not re.fullmatch(r"[0-9a-f]{64}", str(expected)):
            return False, "image_ref_invalid", []
        candidate = base / relative
        file = candidate.resolve()
        if candidate.is_symlink() or not file.is_relative_to(base) or not file.is_file():
            return False, "image_missing_or_unsafe", []
        if hashlib.sha256(file.read_bytes()).hexdigest() != expected:
            return False, "image_sha_drift", []
        checked.append({"path": relative, "sha256": expected})
    return True, "sha_verified", checked


def ig_published_date(page):
    meta = OG_DESCRIPTION.search(page)
    match = IG_PUBLIC_DATE.search(html.unescape(meta.group(1))) if meta else None
    if not match:
        return None
    try:
        return datetime.strptime(match.group(1), "%B %d, %Y").date().isoformat()
    except ValueError:
        return None


def ig_post_shortcode(url):
    parsed = urlparse(url)
    owner_path = parsed.path.removeprefix("/jiucaivoice")
    match = IG_POST_PATH.fullmatch(owner_path)
    if (parsed.scheme != "https" or parsed.netloc not in {"instagram.com", "www.instagram.com"}
            or not match or parsed.query or parsed.fragment or any(c in url for c in "?#;")):
        raise ValueError("貼文網址不是可核對的 @jiucaivoice Instagram /p/ URL")
    return owner_path.strip("/").split("/")[1]


def ig_post_identity(page, url):
    shortcode = ig_post_shortcode(url)
    expected = f"https://www.instagram.com/jiucaivoice/p/{shortcode}"
    meta = OG_URL.search(page)
    canonical = html.unescape(meta.group(1)).rstrip("/") if meta else ""
    if canonical != expected:
        raise ValueError("貼文 og:url 與要核對的 @jiucaivoice shortcode 不一致")
    return canonical + "/", shortcode


def verify_ig_publication(url, frozen_at, fetcher=fetch):
    frozen = confirmation_time(frozen_at)
    if not frozen:
        raise ValueError("凍結時間缺失或非含時區 ISO 時間")
    # Validate before network access; the returned og:url must bind the same owner/code.
    ig_post_shortcode(url)
    page = fetcher(url).decode("utf-8", "replace")
    canonical, shortcode = ig_post_identity(page, url)
    times = set()
    slide_counts = set()

    def walk(node):
        if isinstance(node, dict):
            if node.get("code", node.get("shortcode")) == shortcode and "taken_at" in node:
                value = node["taken_at"]
                if type(value) is not int or value <= 0:
                    raise ValueError("貼文 taken_at 非有效整數")
                owner = node.get("owner", node.get("user", {}))
                if not isinstance(owner, dict) or owner.get("username") != "jiucaivoice":
                    raise ValueError("貼文時間原件帳號不是 @jiucaivoice")
                times.add(datetime.fromtimestamp(value, timezone.utc))
                count = len(node["carousel_media"]) if isinstance(node.get("carousel_media"), list) else node.get("carousel_media_count")
                if type(count) is int and count > 0:
                    slide_counts.add(count)
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    for script in re.findall(r'<script\b[^>]*type=["\']application/json["\'][^>]*>(.*?)</script>', page, re.I | re.S):
        try:
            payload = json.loads(script)
        except ValueError:
            continue
        walk(payload)
    if len(times) != 1:
        raise ValueError("缺同 shortcode 的唯一貼文 taken_at；不能用日期或 HTTP 200 代證")
    published = times.pop()
    if published > datetime.now(timezone.utc):
        raise ValueError("貼文時間不得在未來")
    return {"canonical_url": canonical, "published_at": published.isoformat(),
            "published_at_taipei": published.astimezone(TAIPEI).strftime("%Y-%m-%d(%a) %H:%M:%S %z"),
            "frozen_at": frozen, "slide_count": next(iter(slide_counts)) if len(slide_counts) == 1 else None, "page_sha256": hashlib.sha256(page.encode()).hexdigest()}


def fetch_ig_resource(url):
    # Moli renders IG's public embedded JSON; urllib's HTTP 200 is often only a shell.
    executable = shutil.which("moli")
    if not executable:
        raise ValueError("找不到 moli；請在開發機以 --fetch-ig-evidence 產生證據包，蓋章時帶 --ig-evidence；正式機不得安裝")
    executable = str(Path(executable).resolve())
    result = subprocess.run([executable, "fetch", "--dump", "json", "--wait-until", "done", "--timeout", "12000", url],
                            capture_output=True, timeout=20, check=True)
    response = json.loads(result.stdout)
    body = response.get("html")
    return {"status": response["status"], "final_url": response["final_url"],
            "body": body.encode("utf-8") if isinstance(body, str) else base64.b64decode(response["body_base64"], validate=True),
            "fetched_at": datetime.now(timezone.utc).isoformat()}


def fetch_ig_evidence(url, frozen_at, directory, fetcher=fetch_ig_resource):
    """Always fetch the public page and each carousel image; never accept saved HTML."""
    shortcode = ig_post_shortcode(url)
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    response = fetcher(url)
    if response["status"] != 200 or ig_post_shortcode(response["final_url"]) != shortcode:
        raise ValueError("IG live page HTTP status/final URL mismatch")
    raw = response["body"]
    verified = verify_ig_publication(url, frozen_at, fetcher=lambda _: raw)
    nodes = []

    def walk(node):
        if isinstance(node, dict):
            if node.get("code", node.get("shortcode")) == shortcode and isinstance(node.get("carousel_media"), list):
                nodes.append(node)
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    for script in re.findall(r'<script\b[^>]*type=["\']application/json["\'][^>]*>(.*?)</script>', raw.decode("utf-8", "replace"), re.I | re.S):
        try:
            payload = json.loads(script)
        except ValueError:
            continue
        walk(payload)
    if len(nodes) != 1 or not nodes[0]["carousel_media"]:
        raise ValueError("IG live page must contain one nonempty carousel")

    def save(name, result):
        body = result["body"]
        if result["status"] != 200 or not body:
            raise ValueError("IG live resource fetch failed")
        (directory / name).write_bytes(body)
        return {"path": name, "bytes": len(body), "sha256": hashlib.sha256(body).hexdigest(),
                "http_status": result["status"], "final_url": result["final_url"], "fetched_at": result["fetched_at"]}

    def image_url(value):
        parsed = urlparse(value)
        if parsed.scheme != "https" or not parsed.hostname or not parsed.hostname.endswith(".cdninstagram.com") or parsed.username or parsed.password:
            raise ValueError("IG carousel image URL must use HTTPS cdninstagram.com")

    slides = []
    for index, slide in enumerate(nodes[0]["carousel_media"], 1):
        image = slide["image_versions2"]["candidates"][0]["url"]
        image_url(image)
        result = fetcher(image)
        image_url(result["final_url"])
        if not result["body"].startswith((b"\xff\xd8", b"\x89PNG\r\n\x1a\n")):
            raise ValueError("IG carousel response is not JPEG/PNG bytes")
        slides.append({"index": index, **save(f"slide-{index}.jpg", result)})
    receipt = {"schema": "ig-live-fetch/v1", "shortcode": shortcode, "canonical_url": verified["canonical_url"],
               "owner": {"username": "jiucaivoice"}, "fetched_at": response["fetched_at"], "posted_at": verified["published_at"],
               "posted_at_taipei": verified["published_at_taipei"], "taken_at": nodes[0]["taken_at"],
               "public_page": save("page.html", response), "slides": slides}
    (directory / "fetch-receipt.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")
    return receipt


def verify_ig_evidence_bundle(url, frozen_at, directory):
    """Read-only verification of a recent development-host live fetch; no network."""
    directory = Path(directory)
    receipt = json.loads((directory / "fetch-receipt.json").read_bytes())
    shortcode = ig_post_shortcode(url)
    if (receipt.get("schema") != "ig-live-fetch/v1" or receipt.get("shortcode") != shortcode
            or receipt.get("canonical_url") != f"https://www.instagram.com/jiucaivoice/p/{shortcode}/"
            or receipt.get("owner", {}).get("username") != "jiucaivoice"):
        raise ValueError("IG bundle owner/shortcode mismatch")
    slides = receipt.get("slides")
    if not isinstance(slides, list) or not slides:
        raise ValueError("IG bundle missing slides")
    refs = [receipt["public_page"], *slides]
    names = ["page.html", *[f"slide-{i}.jpg" for i in range(1, len(slides) + 1)]]
    if {p.name for p in directory.iterdir()} != {"fetch-receipt.json", *names}:
        raise ValueError("IG bundle fixed filenames mismatch")
    now = datetime.now(timezone.utc)
    for raw in [receipt.get("fetched_at"), *[ref.get("fetched_at") for ref in refs]]:
        parsed = confirmation_time(raw)
        if not parsed or not 0 <= (now - datetime.fromisoformat(parsed)).total_seconds() <= 6 * 60 * 60:
            raise ValueError("IG bundle fetched_at exceeds 6 hours or is in future")
    for name, ref in zip(names, refs):
        file = directory / name
        if ref.get("path") != name or file.is_symlink() or not file.is_file():
            raise ValueError("IG bundle resource path mismatch")
        raw = file.read_bytes()
        if (ref.get("http_status") != 200 or len(raw) != ref.get("bytes")
                or hashlib.sha256(raw).hexdigest() != ref.get("sha256")):
            raise ValueError("IG bundle resource HTTP/bytes/SHA mismatch")
        if name == "page.html":
            if ig_post_shortcode(ref["final_url"]) != shortcode:
                raise ValueError("IG bundle page final URL mismatch")
        else:
            parsed = urlparse(ref["final_url"])
            if (parsed.scheme != "https" or not parsed.hostname or not parsed.hostname.endswith(".cdninstagram.com")
                    or parsed.username or parsed.password or not raw.startswith((b"\xff\xd8", b"\x89PNG\r\n\x1a\n"))):
                raise ValueError("IG bundle slide final URL/type mismatch")
    verified = verify_ig_publication(url, frozen_at, fetcher=lambda _: (directory / "page.html").read_bytes())
    posted = confirmation_time(receipt.get("posted_at"))
    if (posted != confirmation_time(verified["published_at"]) or verified["canonical_url"] != receipt["canonical_url"]
            or verified["slide_count"] != len(slides) or type(receipt.get("taken_at")) is not int
            or datetime.fromtimestamp(receipt["taken_at"], timezone.utc).isoformat() != posted):
        raise ValueError("IG bundle page taken_at/carousel count mismatch")
    return receipt


def confirmed_ig_urls(podcast_dir, before_date):
    events = []
    gaps = []
    ambiguous_urls = set()
    ambiguous_episodes = set()
    ambiguous_directories = set()
    directory_episodes = {}
    for file in podcast_dir.glob("ep*/publication-confirmations/*.json"):
        relative = str(file.relative_to(podcast_dir))
        directory = file.parent
        try:
            row = json.loads(file.read_text())
        except (OSError, ValueError):
            gaps.append({"episode": None, "confirmation_path": relative,
                         "reason": "發布回執無法讀取或不是有效 JSON"})
            ambiguous_directories.add(directory)
            continue
        if not isinstance(row, dict):
            gaps.append({"episode": None, "confirmation_path": relative,
                         "reason": "發布回執不是 JSON object，忽略該筆不拖累 RSS"})
            ambiguous_directories.add(directory)
            continue
        ep_key = episode_key(row.get("episode"))
        if ep_key:
            directory_episodes.setdefault(directory, set()).add(ep_key)
        if "published" in row and type(row["published"]) is not bool:
            gaps.append({"episode": row.get("episode"), "confirmation_path": relative,
                         "reason": "published 不是 JSON boolean；不能判定是否為撤回"})
            if ep_key:
                ambiguous_episodes.add(ep_key)
            else:
                ambiguous_directories.add(directory)
            continue
        if "published" not in row:
            gaps.append({"episode": row.get("episode"), "confirmation_path": relative,
                         "reason": "發布回執缺 published；不能判定是否為撤回"})
            if ep_key:
                ambiguous_episodes.add(ep_key)
            else:
                ambiguous_directories.add(directory)
            continue
        if not ep_key:
            gaps.append({"episode": None, "confirmation_path": relative,
                         "reason": "發布回執缺 episode；同目錄公開狀態無法確認"})
            ambiguous_directories.add(directory)
            continue
        confirmed_at = confirmation_time(row.get("recorded_at"))
        publication_date = row.get("publication_date") if isinstance(row.get("publication_date"), str) else None
        if publication_date:
            try:
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", publication_date):
                    raise ValueError("publication_date 非 YYYY-MM-DD")
                date.fromisoformat(publication_date)
            except ValueError:
                gaps.append({"episode": row.get("episode"), "confirmation_path": relative,
                             "reason": "publication_date 格式無效，不能用來判斷貼文先後"})
                publication_date = None
        if publication_date and publication_date >= before_date:
            continue
        urls = ([row["published_url"]] if isinstance(row.get("published_url"), str) else [])
        multiples = row.get("published_urls")
        urls += [url for url in multiples if isinstance(url, str)] if isinstance(multiples, list) else []
        parsed_urls = []
        for url in urls:
            try:
                parsed = urlparse(url)
            except ValueError:
                parsed = None
            if parsed is None or parsed.scheme != "https" or parsed.netloc not in {"instagram.com", "www.instagram.com"} or not IG_POST_PATH.match(parsed.path):
                gaps.append({"episode": row.get("episode"), "confirmation_path": relative,
                             "reason": "貼文網址不是可核對的 Instagram /p/ URL"})
                if row["published"] is False:
                    ambiguous_episodes.add(ep_key)
                continue
            parsed_urls.append(f"https://www.instagram.com{parsed.path}")
        if not confirmed_at:
            gaps.append({"episode": row.get("episode"), "confirmation_path": relative,
                         "reason": "recorded_at 缺失或非含時區 ISO 時間；不能決定新舊回執"})
            if parsed_urls:
                ambiguous_urls.update(parsed_urls)
            else:
                ambiguous_episodes.add(ep_key)
            continue
        if not urls:
            if row["published"] is True:
                gaps.append({"episode": row.get("episode"), "confirmation_path": relative,
                             "reason": "本人確認已發布，但確認檔沒有可核對的 IG 貼文網址"})
            else:
                events.append({"episode": row.get("episode"), "episode_key": ep_key,
                               "published": False, "url": None, "confirmed_at": confirmed_at,
                               "confirmation_path": relative})
        for url in parsed_urls:
            verified, copy_status, images = local_copy_check(podcast_dir, row)
            events.append({"url": url, "episode": row.get("episode"), "episode_key": ep_key,
                           "published": row["published"],
                           "publication_date": publication_date,
                           "confirmed_at": confirmed_at,
                           "confirmed_local_date": datetime.fromisoformat(confirmed_at).astimezone(TAIPEI).date().isoformat(),
                           "confirmation_path": relative,
                           "published_version_verified_claimed": row.get("published_version_verified") is True,
                           "published_version_verified": verified,
                           "local_copy_status": copy_status,
                           "verified_local_images": images})
    for directory in ambiguous_directories:
        ambiguous_episodes.update(directory_episodes.get(directory, set()))
    # Revisions are ordered by confirmation time, never by the post's publication
    # date. A later published:false (with or without a URL) revokes older claims.
    events.sort(key=lambda row: (row["confirmed_at"], row["confirmation_path"]), reverse=True)
    withdrawn_episodes = {}
    seen_urls = set()
    found = []
    for row in events:
        if row["url"] is None:
            withdrawn_episodes.setdefault(row["episode_key"], row["confirmed_at"])
            continue
        if row["url"] in seen_urls:
            continue
        seen_urls.add(row["url"])
        if row["url"] in ambiguous_urls or row["episode_key"] in ambiguous_episodes:
            gaps.append({"episode": row["episode"], "confirmation_path": row["confirmation_path"],
                         "reason": "另有缺時間或格式不明的同篇／同集回執，不能判定當前發布狀態"})
            continue
        if row["published"] is False or (row["episode_key"] in withdrawn_episodes
                                           and withdrawn_episodes[row["episode_key"]] >= row["confirmed_at"]):
            gaps.append({"episode": row["episode"], "confirmation_path": row["confirmation_path"],
                         "reason": "較新的確認已撤回這篇公開貼文"})
            continue
        if row["published_version_verified_claimed"] and not row["published_version_verified"]:
            gaps.append({"episode": row["episode"], "confirmation_path": row["confirmation_path"],
                         "reason": f"舊同版簽認缺逐張 SHA 或本機圖已變：{row['local_copy_status']}；只讀公開文字"})
        row.pop("published")
        row.pop("episode_key")
        found.append(row)
    # A later confirmation does not prove its post was already public by this
    # episode. Prefer candidates with a known prior date before the 3-post cap.
    found.sort(key=lambda row: (row["publication_date"] is not None and row["publication_date"] < before_date
                                or row["confirmed_local_date"] < before_date, row["confirmed_at"]), reverse=True)
    return found[:3], gaps


def build_context(podcast_dir, episode, rss_bytes=None, profile_bytes=None, fetcher=fetch):
    registry = json.loads((podcast_dir / "episode-registry.json").read_text())
    entry = registry["episodes"][episode]
    result = {"episode": episode, "air_date": entry["air_date"],
              "purpose": "已公開內容延續；不得當行情、持倉或未發布主張的證據",
              "podcast": {"source": RSS_URL},
              "instagram": {"profile": IG_PROFILE, "discovery_limited": True,
                            "note": "公開個人頁未必列出最近貼文；只核對已找到的公開網址，不把本機卡當已發布。"}}
    known, gaps = confirmed_ig_urls(podcast_dir, entry["air_date"])
    result["instagram"]["local_confirmation_gaps"] = gaps
    posts = []
    # Parallel fetches reduce normal latency. The parent author job still has
    # a 12-second hard timeout; an unusually slow response may lose this readback.
    with ThreadPoolExecutor(max_workers=5) as pool:
        rss_future = pool.submit(lambda: rss_bytes if rss_bytes is not None else fetcher(RSS_URL))
        profile_future = pool.submit(lambda: profile_bytes if profile_bytes is not None else fetcher(IG_PROFILE))
        post_futures = [(row, pool.submit(fetcher, row["url"])) for row in known]
        try:
            items, skipped = podcast_items(rss_future.result(), entry["air_date"])
            latest_skipped = bool(skipped) and (not items or skipped[0]["published_at_taipei"] is None
                                             or skipped[0]["published_at_taipei"] >= items[0]["published_at_taipei"])
            result["podcast"].update(status="partial" if latest_skipped else "read",
                                      recent_items=items, skipped_items=skipped,
                                      note="RSS 說明是上架文字，不是已聽校口播；音檔網址不代表本輪已轉錄。")
        except (OSError, ValueError, ET.ParseError, HTTPException) as error:
            result["podcast"].update(status="unavailable", error=str(error))
        try:
            page = profile_future.result().decode("utf-8", "replace")
            match = OG_URL.search(page)
            if not match or html.unescape(match.group(1)).rstrip("/") != IG_PROFILE.rstrip("/"):
                raise ValueError("公開 IG profile 無法確認是 @jiucaivoice")
            result["instagram"]["status"] = "profile_read"
        except (OSError, ValueError, HTTPException) as error:
            result["instagram"].update(status="unavailable", error=str(error))
        for row, future in post_futures:
            post = dict(row)
            post["content_checked_this_run"] = False
            post["caption_checked_this_run"] = False
            post["caption_status"] = "unavailable"
            try:
                page = future.result().decode("utf-8", "replace")
                canonical_url, _ = ig_post_identity(page, row["url"])
                canonical = canonical_url.rstrip("/")
                post["status"] = "public_url_owner_verified"
                post["canonical_url"] = canonical + "/"
                public_date = ig_published_date(page)
                post["public_publication_date"] = public_date
                if public_date and public_date >= entry["air_date"]:
                    post["status"] = "not_prior_to_episode"
                    posts.append(post)
                    continue
                proven_prior = ((row["publication_date"] is not None and row["publication_date"] < entry["air_date"])
                                or row["confirmed_local_date"] < entry["air_date"])
                if not public_date and not proven_prior:
                    post["status"] = "prior_date_unverified"
                    posts.append(post)
                    continue
                title = OG_TITLE.search(page)
                if title:
                    public_title = html.unescape(title.group(1))
                    # Instagram exposes the public caption in og:title. This
                    # does not prove any carousel image or slide was read.
                    caption = public_title.split(" on Instagram: ", 1)
                    if len(caption) == 2 and caption[1].strip().strip('"'):
                        post["caption_excerpt"] = clean(caption[1].strip().strip('"'), limit=900)
                        post["caption_checked_this_run"] = True
                        post["caption_status"] = "read"
                    else:
                        post["caption_status"] = "empty_or_unrecognized"
                else:
                    post["caption_status"] = "og_title_absent"
            except (OSError, ValueError, HTTPException) as error:
                post.update(status="unavailable", error=str(error))
            posts.append(post)
    result["instagram"]["known_posts"] = posts
    return result


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--podcast-dir", type=Path, default=PODCAST_DIR)
    parser.add_argument("--episode")
    parser.add_argument("--verify-ig-url")
    parser.add_argument("--frozen-at")
    parser.add_argument("--html-file", type=Path)
    parser.add_argument("--fetch-ig-evidence")
    parser.add_argument("--verify-ig-evidence")
    parser.add_argument("--evidence-dir", type=Path)
    args = parser.parse_args(argv)
    if args.verify_ig_evidence:
        try:
            if args.html_file or not args.evidence_dir:
                raise ValueError("bundle verification requires --evidence-dir and forbids --html-file")
            print(json.dumps(verify_ig_evidence_bundle(args.verify_ig_evidence, args.frozen_at, args.evidence_dir), ensure_ascii=False))
            return 0
        except Exception as exc:
            print(f"BLOCK: owner-ruled-card IG evidence bundle: {exc}", file=sys.stderr)
            return 1
    if args.fetch_ig_evidence:
        try:
            if args.html_file or not args.evidence_dir:
                raise ValueError("live evidence requires --evidence-dir and forbids --html-file")
            print(json.dumps(fetch_ig_evidence(args.fetch_ig_evidence, args.frozen_at, args.evidence_dir), ensure_ascii=False))
            return 0
        except Exception as exc:
            print(f"BLOCK: owner-ruled-card live IG: {exc}", file=sys.stderr)
            return 1
    if args.verify_ig_url:
        try:
            print(json.dumps(verify_ig_publication(args.verify_ig_url, args.frozen_at, fetcher=(lambda _: args.html_file.read_bytes()) if args.html_file else fetch), ensure_ascii=False))
            return 0
        except (OSError, ValueError, OverflowError, HTTPException) as error:
            print(f"PUBLICATION_UNVERIFIED {error}", file=sys.stderr)
            return 1
    if not re.fullmatch(r"ep[1-9]\d*", args.episode or ""):
        parser.error("--episode 必須是 ep<N>")
    try:
        print(json.dumps(build_context(args.podcast_dir, args.episode), ensure_ascii=False))
        return 0
    except (OSError, KeyError, ValueError) as error:
        print(f"PUBLIC_RELEASE_CONTEXT_BLOCKED {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
