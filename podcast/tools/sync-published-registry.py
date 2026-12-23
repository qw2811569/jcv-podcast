#!/usr/bin/env python3
"""Mark only RSS-proven podcast episodes published before producer rollover.

The RSS item must carry its own exact title prefix, guid, pubDate and enclosure.
No item, an incomplete item, or a concurrent registry edit is never guessed away.

--proof ep<N>（R056）：印出該集 RSS 上架證明（PROVEN）；不看 registry status、不改 registry。
每次自己抓到有效的 RSS，就把原始 bytes 與出處存進 data/rss-last-good/。只有 --proof、而且當下讀不到 RSS 時
才用這份（rss_source=last_good、rss_fetched_at=抓取時間）；--check／--write 一律要當下的 RSS。

Exit codes: 0 = NOOP / WOULD_UPDATE / UPDATED / PROVEN; 2 = BLOCKED (RSS 內容與 registry 衝突，
例如日期早於 air_date、同前綴重複、缺音檔)；3 = UNAVAILABLE（抓不到或解析不了 RSS）。
2 與 3 都不寫 registry。post-close-trigger 對兩者只告警、不擋收料——上架狀態沒更新時，
check-friday-events 會在「最近的上一個 Friday 還不是 published」那一步點名擋下，不會退回舊集。
"""

import argparse
import hashlib
import json
import os
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo


RSS_URL = "https://open.firstory.me/rss/user/cmmlxzdca1gpj01y9fau407u4"
PODCAST_DIR = Path(__file__).resolve().parent.parent
TAIPEI = ZoneInfo("Asia/Taipei")
LAST_GOOD_DIR = "data/rss-last-good"  # 不進版控；不放 .tmp/，那裡會被清掉
# 逾時 15 秒是「每個位址」各算一次，主機有四個位址都不回應就是 60 秒，剛好等於 prepare-industry-map-week
# 給 --proof 的時限。整段抓取另設上限，才留得下時間改用上次的 RSS。
PROOF_FETCH_SECONDS = 50


class Unavailable(Exception):
    pass


def digest(data):
    return hashlib.sha256(data).hexdigest()


def load_rss(rss_file):
    try:
        if rss_file:
            return Path(rss_file).read_bytes()
        request = urllib.request.Request(RSS_URL, headers={"User-Agent": "JiuCaiPodcastRegistrySync/1.0"})
        with urllib.request.urlopen(request, timeout=15) as response:
            return response.read()
    except Exception as error:  # 網路／HTTP／檔案任何失敗都只是「今天沒有證據」
        raise Unavailable(f"讀不到 Firstory RSS：{error}") from error


def parse_pub_date(text, episode):
    try:
        published_at = parsedate_to_datetime(text)
    except (TypeError, ValueError, IndexError):  # Python 3.9 對壞字串丟 TypeError
        published_at = None
    if published_at is None or published_at.tzinfo is None:
        raise ValueError(f"{episode} RSS pubDate 缺有效日期或時區：{text!r}")
    return published_at


def evidence_for(item, episode):
    title = (item.findtext("title") or "").strip()
    guid = (item.findtext("guid") or "").strip()
    pub_date = (item.findtext("pubDate") or "").strip()
    enclosure = item.find("enclosure")
    enclosure_url = (enclosure.get("url") or "").strip() if enclosure is not None else ""
    enclosure_parts = urlparse(enclosure_url)
    if not guid or not pub_date or enclosure_parts.scheme not in {"http", "https"} or not enclosure_parts.netloc:
        raise ValueError(f"{episode} RSS item 缺 guid／pubDate／音檔 enclosure")
    published_at = parse_pub_date(pub_date, episode)
    return published_at, {
        "episode": episode,
        "title": title,
        "guid_sha256": digest(guid.encode()),
        "pub_date_utc": published_at.astimezone(timezone.utc).isoformat(),
        "pub_date_taipei": published_at.astimezone(TAIPEI).strftime("%Y-%m-%d(%a) %H:%M"),
        "enclosure_url_sha256": digest(enclosure_url.encode()),
    }


def rss_items(rss_bytes):
    try:
        root = ET.fromstring(rss_bytes)
    except ET.ParseError as error:
        raise Unavailable(f"Firstory RSS 不是有效 XML：{error}") from error
    items = root.findall("./channel/item")
    if not items:
        raise Unavailable("Firstory RSS 沒有 channel/item，不能對帳")
    return items


def store_last_good(podcast_dir, rss_bytes):
    """存下這次抓到的有效 RSS；存不了只警告，不影響本輪。"""
    temps = []
    try:
        rss_items(rss_bytes)
        directory = Path(podcast_dir) / LAST_GOOD_DIR
        directory.mkdir(parents=True, exist_ok=True)
        source = {"source_url": RSS_URL, "fetched_at": datetime.now(timezone.utc).isoformat(), "sha256": digest(rss_bytes)}
        for name, data in (("feed.xml", rss_bytes), ("source.json", (json.dumps(source, indent=2) + "\n").encode())):
            with tempfile.NamedTemporaryFile(dir=directory, prefix=f".{name}-", delete=False) as temp:
                temps.append((Path(temp.name), directory / name))
                temp.write(data)
        for temp_path, target in temps:
            os.replace(temp_path, target)
    except Unavailable:
        pass  # 不是有效 RSS：不存，由呼叫端照原樣回報
    except Exception as error:
        print(f"PUBLISHED_REGISTRY_LAST_GOOD_WARN {error}", file=sys.stderr)
        for temp_path, _ in temps:
            try:
                temp_path.unlink()
            except OSError:
                pass


def fetch_live(podcast_dir, seconds=0):
    """抓當下的 RSS 並存一份；seconds 是整段抓取的上限，0＝不設。"""
    def expired(*_):
        # 不能丟 OSError：socket 逐一試位址時會吃掉它，繼續試下一個。
        raise Unavailable(f"逾 {seconds} 秒沒有抓完")

    signal.signal(signal.SIGALRM, expired)
    signal.alarm(seconds)
    try:
        rss_bytes = load_rss(None)
    finally:
        signal.alarm(0)
    store_last_good(podcast_dir, rss_bytes)
    return rss_bytes


def check_dates(published_at, proof, entry, episode, now):
    # 日期錯就不猜：早於播出日（台北）或晚於現在一天以上，都當成 RSS／registry 其中一邊寫錯。
    if published_at.astimezone(TAIPEI).date().isoformat() < entry["air_date"]:
        raise ValueError(f"{episode} RSS pubDate {proof['pub_date_taipei']} 早於 registry air_date {entry['air_date']}，不能對帳")
    if published_at > now + timedelta(days=1):
        raise ValueError(f"{episode} RSS pubDate {proof['pub_date_taipei']} 在未來，不能對帳")


def prove(podcast_dir, rss_bytes, episode, now=None):
    """R056：只讀，回傳指定集數的 RSS 上架證明；不看也不改 registry status。

    給 prepare-industry-map-week 在 finalize 當下重驗用——registry 的 published 是可手改的字串，
    不能單獨當證明。找不到、重複、缺欄位、日期不合都丟錯，不回傳半套證明。
    """
    now = now or datetime.now(timezone.utc)
    registry = json.loads((Path(podcast_dir) / "episode-registry.json").read_bytes())
    entry = registry["episodes"].get(episode)
    if entry is None:
        raise ValueError(f"{episode} 不在 episode-registry.json")
    items = rss_items(rss_bytes)
    prefix = f"EP.{entry['episode']}｜"
    matches = [item for item in items if (item.findtext("title") or "").strip().startswith(prefix)]
    if len(matches) != 1:
        raise ValueError(f"{episode} RSS 有 {len(matches)} 個 {prefix} item，不能證明已上架")
    published_at, proof = evidence_for(matches[0], episode)
    check_dates(published_at, proof, entry, episode, now)
    # reconcile 容許 pubDate 比現在晚一天內（沿用既有對帳語義）；證明「已播完」則不行：還沒到的時間不是上架證據。
    if published_at > now:
        raise ValueError(f"{episode} RSS pubDate {proof['pub_date_taipei']} 還沒到，不能證明已上架")
    return {"status": "PROVEN", "proof": proof, "rss_sha256": digest(rss_bytes)}


def prove_from_last_good(podcast_dir, episode):
    """用上次抓到的 RSS 證明；缺檔、SHA-256 不符、出處或時間不對都丟錯。"""
    directory = Path(podcast_dir) / LAST_GOOD_DIR
    rss_bytes = (directory / "feed.xml").read_bytes()
    source = json.loads((directory / "source.json").read_bytes())
    fetched_at = datetime.fromisoformat(source["fetched_at"])
    if source["source_url"] != RSS_URL or source["sha256"] != digest(rss_bytes):
        raise ValueError("出處或 SHA-256 不符")
    if fetched_at.tzinfo is None or fetched_at > datetime.now(timezone.utc):
        raise ValueError(f"抓取時間缺時區或在未來：{source['fetched_at']}")
    # 以抓取當時為準：那時還沒到的 pubDate，不因為現在過了就算已上架。
    result = prove(podcast_dir, rss_bytes, episode, now=fetched_at)
    return {**result, "rss_source": "last_good", "rss_fetched_at": source["fetched_at"]}


def prove_episode(podcast_dir, rss_file, episode):
    if rss_file:
        return {**prove(podcast_dir, load_rss(rss_file), episode), "rss_source": "file"}
    try:
        return {**prove(podcast_dir, fetch_live(podcast_dir, PROOF_FETCH_SECONDS), episode), "rss_source": "live"}
    except Unavailable as error:
        try:
            return prove_from_last_good(podcast_dir, episode)
        except (Unavailable, OSError, ValueError, KeyError, TypeError) as reason:
            raise Unavailable(f"{error}；上次抓到的 RSS 也不能證明：{reason}") from error


def append_spool_entry(spool, entry):
    """M8 run spool: regular file only (O_NOFOLLOW; O_NONBLOCK so a FIFO fails instead of blocking)."""
    fd = os.open(spool, os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise OSError('SPOOL_NOT_REGULAR_FILE')
        os.write(fd, (json.dumps(entry, ensure_ascii=False) + '\n').encode('utf-8'))
    finally:
        os.close(fd)


def emit_skip_alert(podcast_dir, skipped, total_count):
    if not skipped:
        return
    labels = ", ".join(f"{row['episode']}({row['reason']})" for row in skipped[:10])
    title = "韭菜之聲｜postclose RSS 對帳跳過部分集數"
    body = f"本輪 sync-published-registry 跳過 {len(skipped)} 項、共 {total_count} 項：{labels}"
    spool = os.environ.get("JCV_ROUND_ALERT_SPOOL")
    if spool:
        # M8: post-close-trigger.sh merges every step's summary into one alert per run.
        try:
            append_spool_entry(spool, {"path_label": "postclose sync-published-registry", "episode": "",
                                       "skipped": len(skipped), "total": total_count,
                                       "items": [f"{row['episode']}({str(row['reason'])[:60]})" for row in skipped[:10]],
                                       "title": title, "body": body})
        except OSError as exc:
            print(f"PUBLISHED_REGISTRY_ALERT_WARN spool={type(exc).__name__}", file=sys.stderr)
        return
    node = shutil.which("node")
    tool = Path(__file__).with_name("send-ops-alert.mjs")
    if not node or not tool.is_file():
        print("PUBLISHED_REGISTRY_ALERT_WARN sender_missing", file=sys.stderr)
        return
    try:
        res = subprocess.run(
            [node, str(tool), title, body],
            cwd=str(Path(podcast_dir)),
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if res.returncode != 0 or (res.stderr or "").strip():
            print(f"PUBLISHED_REGISTRY_ALERT_WARN rc={res.returncode} {res.stderr.strip()}", file=sys.stderr)
    except Exception as exc:
        print(f"PUBLISHED_REGISTRY_ALERT_WARN error={type(exc).__name__}", file=sys.stderr)


def reconcile(podcast_dir, rss_bytes, write, now=None, alert_fn=None):
    now = now or datetime.now(timezone.utc)
    registry_path = Path(podcast_dir) / "episode-registry.json"
    before = registry_path.read_bytes()
    registry = json.loads(before)
    items = rss_items(rss_bytes)
    marked = []
    skipped = []
    matched_count = 0
    for episode, entry in registry["episodes"].items():
        if entry["status"] != "in_production":
            continue
        prefix = f"EP.{entry['episode']}｜"
        matches = [item for item in items if (item.findtext("title") or "").strip().startswith(prefix)]
        if len(matches) > 1:
            # 同集重複命中不在 A-P1-06 核可範圍：照原版整輪停。
            raise ValueError(f"{episode} RSS 有 {len(matches)} 個同前綴 item，不能對帳")
        if not matches:
            continue
        matched_count += 1
        try:
            published_at, proof = evidence_for(matches[0], episode)
            check_dates(published_at, proof, entry, episode, now)
            marked.append(proof)
        except ValueError as error:
            skipped.append({"episode": episode, "reason": str(error)})
    active_ep = registry.get("active_episode")
    for row in skipped:
        if active_ep and row["episode"] == active_ep:
            raise ValueError(f"ACTIVE_EPISODE_RECONCILE_FAILED {active_ep}: {row['reason']}")
    if not marked and skipped:
        raise ValueError(skipped[0]["reason"])
    result = {
        "status": ("UPDATED" if write else "WOULD_UPDATE") if marked else "NOOP",
        "marked": marked,
        "skipped": skipped,
        "complete": len(skipped) == 0,
        "rss_sha256": digest(rss_bytes),
        "registry_sha256_before": digest(before),
    }
    if skipped:
        print(
            f"PUBLISHED_REGISTRY_SYNC_SKIPPED skipped={len(skipped)} total={matched_count}",
            file=sys.stderr,
        )
        # 只有真的寫入（--write）才通知；--check／預覽只回傳 skipped，不發通知。
        if write:
            notifier = alert_fn or emit_skip_alert
            try:
                notifier(podcast_dir, skipped, matched_count)
            except Exception as exc:
                print(f"PUBLISHED_REGISTRY_ALERT_WARN error={type(exc).__name__}", file=sys.stderr)
    if not write or not marked:
        return result
    if registry_path.read_bytes() != before:
        raise ValueError("episode-registry.json 在 RSS 對帳期間變動，未寫入")
    # 只改 status；其他欄位（含建立時的 previous_published_episode 快照）原樣保留。
    for proof in marked:
        registry["episodes"][proof["episode"]]["status"] = "published"
    after = (json.dumps(registry, ensure_ascii=False, indent=2) + "\n").encode()
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(dir=registry_path.parent, prefix=".registry-published-", delete=False) as temp:
            temp_path = Path(temp.name)
            temp.write(after)
        os.chmod(temp_path, registry_path.stat().st_mode & 0o777)
        if registry_path.read_bytes() != before:
            raise ValueError("episode-registry.json 寫入前再次變動，未取代")
        os.replace(temp_path, registry_path)
    finally:
        if temp_path is not None and temp_path.exists():
            temp_path.unlink()
    result["registry_sha256_after"] = digest(after)
    return result


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--podcast-dir", type=Path, default=PODCAST_DIR)
    parser.add_argument("--rss-file", type=Path)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--check", action="store_true")
    action.add_argument("--write", action="store_true")
    action.add_argument("--proof", metavar="EPISODE")
    args = parser.parse_args(argv)
    try:
        if args.proof:
            result = prove_episode(args.podcast_dir, args.rss_file, args.proof)
        else:
            rss_bytes = load_rss(args.rss_file) if args.rss_file else fetch_live(args.podcast_dir)
            result = reconcile(args.podcast_dir, rss_bytes, args.write)
    except Unavailable as error:
        print(f"PUBLISHED_REGISTRY_SYNC_UNAVAILABLE {error}", file=sys.stderr)
        return 3
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f"PUBLISHED_REGISTRY_SYNC_BLOCKED {error}", file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
