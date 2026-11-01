import importlib.util
import hashlib
from http.client import IncompleteRead
import json
import tempfile
import unittest
from pathlib import Path


MODULE_PATH = Path(__file__).resolve().parent.parent / "tools/public-release-context.py"
SPEC = importlib.util.spec_from_file_location("public_release_context", MODULE_PATH)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


def rss():
    return b'''<rss><channel>
      <item><title>EP.57\xef\xbd\x9cPrior public view</title><guid>id57</guid>
        <pubDate>Wed, 23 Sep 2026 16:20:00 +0000</pubDate>
        <link>https://open.firstory.fm/story/57</link>
        <description>Advertisement \xe2\x80\x94\xe2\x80\x94 \xe4\xbb\xa5\xe4\xb8\x8a\xe7\x82\xba Firstory \xe5\xbb\xa3\xe5\x91\x8a \xe2\x80\x94\xe2\x80\x94 This week had a new judgment.</description>
        <enclosure url="https://audio.example/57.mp3" />
      </item>
      <item><title>EP.58\xef\xbd\x9cCurrent</title><guid>id58</guid>
        <pubDate>Fri, 25 Sep 2026 11:56:00 +0000</pubDate>
        <enclosure url="https://audio.example/58.mp3" />
      </item>
    </channel></rss>'''


class PublicReleaseContextTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "episode-registry.json").write_text(json.dumps({
            "episodes": {"ep58": {"air_date": "2026-09-25"}}
        }))
        confirmations = self.root / "ep56/publication-confirmations"
        confirmations.mkdir(parents=True)
        (confirmations / "owner.json").write_text(json.dumps({
            "episode": "EP56", "published": True,
            "published_url": "https://www.instagram.com/p/DdhJLLLI7Nu/",
            "publication_date": "2026-09-19", "recorded_at": "2026-09-20T01:00:00Z",
        }))

    def test_non_owner_confirmations_exact_eb02e2c5_golden_parity(self):
        golden = json.loads((MODULE_PATH.parent / "fixtures/public-release-context-legacy.json").read_text())
        self.assertEqual(golden["baseline"], "eb02e2c5")
        file = self.root / "ep56/publication-confirmations/owner.json"
        row = json.loads(file.read_text())
        for case in golden["cases"]:
            with self.subTest(url=case["url"]):
                row["published_url"] = case["url"]
                file.write_text(json.dumps(row))
                actual = MODULE.confirmed_ig_urls(self.root, "2026-09-25")
                self.assertEqual(json.loads(json.dumps(actual)), case["expected"])
                pages = {
                    MODULE.IG_PROFILE: b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/" />',
                    "https://www.instagram.com/p/DdhJLLLI7Nu/": b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/p/DdhJLLLI7Nu/" /><meta property="og:title" content="JiuCai on Instagram: &quot;Public view.&quot;" />',
                }
                context = MODULE.build_context(self.root, "ep58", rss_bytes=rss(), fetcher=lambda u: pages[u])
                self.assertEqual(context, case["expected_context"])


    def test_reads_prior_public_podcast_and_known_ig_without_current_episode_lookahead(self):
        pages = {
            MODULE.IG_PROFILE: b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/" />',
            "https://www.instagram.com/p/DdhJLLLI7Nu/":
                b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/p/DdhJLLLI7Nu/" />'
                b'<meta property="og:title" content="JiuCai on Instagram: &quot;Published view, not a local draft.&quot;" />',
        }
        context = MODULE.build_context(self.root, "ep58", rss_bytes=rss(),
                                       fetcher=lambda url: pages[url])
        self.assertEqual(context["podcast"]["status"], "read")
        self.assertEqual([item["episode"] for item in context["podcast"]["recent_items"]], ["ep57"])
        self.assertTrue(context["podcast"]["recent_items"][0]["public_audio_enclosure"])
        self.assertFalse(context["podcast"]["recent_items"][0]["audio_transcribed_this_run"])
        self.assertEqual(context["podcast"]["recent_items"][0]["public_audio_url"],
                         "https://audio.example/57.mp3")
        self.assertEqual(context["podcast"]["recent_items"][0]["description_excerpt"],
                         "This week had a new judgment.")
        self.assertEqual(context["instagram"]["known_posts"][0]["status"], "public_url_owner_verified")
        self.assertFalse(context["instagram"]["known_posts"][0]["content_checked_this_run"])
        self.assertTrue(context["instagram"]["known_posts"][0]["caption_checked_this_run"])
        self.assertEqual(context["instagram"]["known_posts"][0]["caption_excerpt"],
                         "Published view, not a local draft.")
        self.assertTrue(context["instagram"]["discovery_limited"])

    def test_ig_failure_is_reported_without_hiding_rss_or_fabricating_post(self):
        context = MODULE.build_context(self.root, "ep58", rss_bytes=rss(),
                                       fetcher=lambda url: (_ for _ in ()).throw(OSError("not reachable")))
        self.assertEqual(context["podcast"]["status"], "read")
        self.assertEqual(context["instagram"]["status"], "unavailable")
        self.assertEqual(context["instagram"]["known_posts"][0]["status"], "unavailable")

    def test_interrupted_ig_response_preserves_completed_rss(self):
        context = MODULE.build_context(self.root, "ep58", rss_bytes=rss(),
                                       fetcher=lambda url: (_ for _ in ()).throw(IncompleteRead(b"partial")))
        self.assertEqual(context["podcast"]["status"], "read")
        self.assertEqual(context["instagram"]["status"], "unavailable")
        self.assertEqual(context["instagram"]["known_posts"][0]["status"], "unavailable")

    def test_known_ig_posts_are_bounded_and_latest_verified_duplicate_wins(self):
        directory = self.root / "ep56/publication-confirmations"
        (directory / "newer.json").write_text(json.dumps({
            "episode": "EP56", "published": True,
            "published_url": "https://www.instagram.com/p/DdhJLLLI7Nu/",
            "recorded_at": "2026-09-25T07:20:37Z", "published_version_verified": True,
            "verification": {"local_source": "ep56/four-cards.png"},
        }))
        for index in range(2):
            (directory / f"other-{index}.json").write_text(json.dumps({
                "episode": "EP56", "published": True,
                "published_url": f"https://www.instagram.com/p/olderPost{index}/",
                "publication_date": f"2026-09-{10 + index:02d}",
                "recorded_at": f"2026-09-{10 + index:02d}T01:00:00Z",
            }))
        posts, gaps = MODULE.confirmed_ig_urls(self.root, "2026-09-25")
        self.assertEqual(len(posts), 3)
        selected = next(row for row in posts if "DdhJLLLI7Nu" in row["url"])
        self.assertFalse(selected["published_version_verified"])
        self.assertTrue(selected["published_version_verified_claimed"])
        self.assertEqual(selected["local_copy_status"], "image_sha_missing")
        self.assertEqual(len(gaps), 1)
        self.assertIn("image_sha_missing", gaps[0]["reason"])

    def test_confirmation_without_public_link_is_visible_gap(self):
        directory = self.root / "ep56/publication-confirmations"
        (directory / "no-link.json").write_text(json.dumps({
            "episode": "EP54", "published": True, "published_urls": [],
        }))
        _, gaps = MODULE.confirmed_ig_urls(self.root, "2026-09-25")
        self.assertEqual(gaps[0]["episode"], "EP54")

    def test_other_post_shortcode_cannot_verify_requested_link(self):
        pages = {
            MODULE.IG_PROFILE: b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/" />',
            "https://www.instagram.com/p/DdhJLLLI7Nu/":
                b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/p/differentPost/" />',
        }
        context = MODULE.build_context(self.root, "ep58", rss_bytes=rss(), fetcher=lambda url: pages[url])
        self.assertEqual(context["instagram"]["known_posts"][0]["status"], "unavailable")
        self.assertIn("shortcode", context["instagram"]["known_posts"][0]["error"])

    def test_local_image_claim_requires_exact_sha_and_fails_closed_after_edit(self):
        image = self.root / "ep56/card.png"
        image.write_bytes(b"published-version")
        ref = {"path": "ep56/card.png", "sha256": hashlib.sha256(image.read_bytes()).hexdigest()}
        (self.root / "ep56/publication-confirmations/signed.json").write_text(json.dumps({
            "episode": "EP56", "published": True,
            "published_url": "https://www.instagram.com/p/DdhJLLLI7Nu/",
            "recorded_at": "2026-09-25T07:20:37Z", "publication_date": "2026-09-20",
            "published_version_verified": True, "verification": {"local_images": [ref]},
        }))
        posts, _ = MODULE.confirmed_ig_urls(self.root, "2026-09-26")
        self.assertTrue(posts[0]["published_version_verified"])
        self.assertEqual(posts[0]["verified_local_images"], [ref])
        image.write_bytes(b"re-rendered-later")
        posts, gaps = MODULE.confirmed_ig_urls(self.root, "2026-09-26")
        self.assertFalse(posts[0]["published_version_verified"])
        self.assertEqual(posts[0]["local_copy_status"], "image_sha_drift")
        self.assertTrue(any("image_sha_drift" in gap["reason"] for gap in gaps))

    def test_latest_confirmation_wins_even_when_older_one_claims_verified(self):
        directory = self.root / "ep56/publication-confirmations"
        (directory / "older.json").write_text(json.dumps({
            "episode": "EP56", "published": True,
            "published_url": "https://www.instagram.com/p/DdhJLLLI7Nu/",
            "recorded_at": "2026-09-26T01:00:00Z", "published_version_verified": True,
        }))
        (directory / "newer.json").write_text(json.dumps({
            "episode": "EP56", "published": True,
            "published_url": "https://www.instagram.com/p/DdhJLLLI7Nu/",
            "recorded_at": "2026-09-28T01:00:00Z", "publication_date": "2026-09-20",
            "published_version_verified": False,
        }))
        posts, _ = MODULE.confirmed_ig_urls(self.root, "2026-09-30")
        self.assertEqual(posts[0]["confirmation_path"], "ep56/publication-confirmations/newer.json")
        self.assertFalse(posts[0]["published_version_verified"])

    def test_later_unpublication_without_url_revokes_older_episode_post(self):
        directory = self.root / "ep56/publication-confirmations"
        (directory / "withdrawn.json").write_text(json.dumps({
            "episode": "EP56", "published": False, "recorded_at": "2026-09-28T01:00:00Z",
        }))
        posts, gaps = MODULE.confirmed_ig_urls(self.root, "2026-09-30")
        self.assertEqual(posts, [])
        self.assertTrue(any("撤回" in gap["reason"] for gap in gaps))

    def test_public_instagram_date_prevents_historical_lookahead(self):
        pages = {
            MODULE.IG_PROFILE: b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/" />',
            "https://www.instagram.com/p/DdhJLLLI7Nu/":
                b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/p/DdhJLLLI7Nu/" />'
                b'<meta property="og:description" content="jiucaivoice on October 2, 2026: a future post" />',
        }
        context = MODULE.build_context(self.root, "ep58", rss_bytes=rss(), fetcher=lambda url: pages[url])
        self.assertEqual(context["instagram"]["known_posts"][0]["status"], "not_prior_to_episode")
        self.assertFalse(context["instagram"]["known_posts"][0]["caption_checked_this_run"])

    def test_post_confirmed_after_episode_without_public_date_is_not_prior_evidence(self):
        (self.root / "ep56/publication-confirmations/future.json").write_text(json.dumps({
            "episode": "EP56", "published": True,
            "published_url": "https://www.instagram.com/p/futurePost/",
            "recorded_at": "2026-10-05T01:00:00Z",
        }))
        pages = {
            MODULE.IG_PROFILE: b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/" />',
            "https://www.instagram.com/p/futurePost/":
                b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/p/futurePost/" />',
            "https://www.instagram.com/p/DdhJLLLI7Nu/":
                b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/p/DdhJLLLI7Nu/" />',
        }
        context = MODULE.build_context(self.root, "ep58", rss_bytes=rss(), fetcher=lambda url: pages[url])
        future = next(row for row in context["instagram"]["known_posts"] if "futurePost" in row["url"])
        self.assertEqual(future["status"], "prior_date_unverified")

    def test_unrecognized_newest_rss_title_is_visible_partial_gap(self):
        feed = rss().replace(b"</channel></rss>", b'''<item><title>JiuCai episode 59</title><guid>id59</guid>
          <pubDate>Wed, 23 Sep 2026 17:20:00 +0000</pubDate>
          <enclosure url="https://audio.example/59.mp3" /></item></channel></rss>''')
        context = MODULE.build_context(self.root, "ep58", rss_bytes=feed,
                                       fetcher=lambda url: b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/" />'
                                       if url == MODULE.IG_PROFILE else b'')
        self.assertEqual(context["podcast"]["status"], "partial")
        self.assertEqual(context["podcast"]["skipped_items"][0]["title"], "JiuCai episode 59")

    def test_malformed_confirmation_does_not_hide_public_rss(self):
        directory = self.root / "ep56/publication-confirmations"
        (directory / "list.json").write_text("[]")
        (directory / "numeric-time.json").write_text(json.dumps({
            "episode": "ep56", "published": False, "recorded_at": 1790000000,
        }))
        context = MODULE.build_context(self.root, "ep58", rss_bytes=rss(),
                                       fetcher=lambda url: b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/" />')
        self.assertEqual(context["podcast"]["status"], "read")
        self.assertEqual(context["instagram"]["known_posts"], [])
        self.assertTrue(any("JSON object" in gap["reason"] for gap in context["instagram"]["local_confirmation_gaps"]))
        self.assertTrue(any("recorded_at" in gap["reason"] for gap in context["instagram"]["local_confirmation_gaps"]))

    def test_undated_confirmation_cannot_reintroduce_future_caption_or_override_withdrawal(self):
        directory = self.root / "ep56/publication-confirmations"
        (directory / "undated.json").write_text(json.dumps({
            "episode": "EP56", "published": True,
            "published_url": "https://www.instagram.com/p/futurePost/",
        }))
        posts, gaps = MODULE.confirmed_ig_urls(self.root, "2026-09-25")
        self.assertFalse(any("futurePost" in post["url"] for post in posts))
        self.assertTrue(any("recorded_at" in gap["reason"] for gap in gaps))
        (directory / "undated-revoke.json").write_text(json.dumps({
            "episode": "ep56", "published": False, "confirmed_at": "2026-09-24T01:00:00Z",
        }))
        posts, gaps = MODULE.confirmed_ig_urls(self.root, "2026-09-25")
        self.assertEqual(posts, [])
        self.assertTrue(any("不能判定當前發布狀態" in gap["reason"] for gap in gaps))

    def test_prior_known_post_is_not_crowded_out_by_three_future_confirmations(self):
        directory = self.root / "ep56/publication-confirmations"
        for index in range(3):
            (directory / f"future-{index}.json").write_text(json.dumps({
                "episode": f"EP{70 + index}", "published": True,
                "published_url": f"https://www.instagram.com/p/future{index}/",
                "recorded_at": f"2026-10-0{index + 1}T01:00:00Z",
            }))
        posts, _ = MODULE.confirmed_ig_urls(self.root, "2026-09-25")
        self.assertEqual(len(posts), 3)
        self.assertTrue(any("DdhJLLLI7Nu" in post["url"] for post in posts))

    def test_lowercase_episode_withdrawal_revokes_uppercase_publication(self):
        (self.root / "ep56/publication-confirmations/revoke.json").write_text(json.dumps({
            "episode": "ep56", "published": False, "recorded_at": "2026-09-24T01:00:00Z",
        }))
        posts, _ = MODULE.confirmed_ig_urls(self.root, "2026-09-25")
        self.assertEqual(posts, [])

    def test_bad_rss_pubdate_reports_partial_instead_of_silent_skip(self):
        feed = rss().replace(b"</channel></rss>", b'''<item><title>EP.59|new</title><guid>id59</guid>
          <pubDate>2026-09-24</pubDate><enclosure url="https://audio.example/59.mp3" />
          </item></channel></rss>''')
        context = MODULE.build_context(self.root, "ep58", rss_bytes=feed,
                                       fetcher=lambda url: b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/" />'
                                       if url == MODULE.IG_PROFILE else b'')
        self.assertEqual(context["podcast"]["status"], "partial")
        self.assertEqual(context["podcast"]["skipped_items"][0]["title"], "EP.59|new")

    def test_invalid_url_does_not_hide_firstory(self):
        directory = self.root / "ep56/publication-confirmations"
        (directory / "bad-url.json").write_text(json.dumps({
            "episode": "EP56", "published": False,
            "published_url": "https://[x/p/A/", "recorded_at": "2026-09-24T01:00:00Z",
        }))
        context = MODULE.build_context(self.root, "ep58", rss_bytes=rss(),
                                       fetcher=lambda url: b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/" />')
        self.assertEqual(context["podcast"]["status"], "read")
        self.assertEqual(context["instagram"]["known_posts"], [])
        self.assertTrue(any("網址" in gap["reason"] for gap in context["instagram"]["local_confirmation_gaps"]))

    def test_overflowing_timestamp_does_not_hide_firstory(self):
        directory = self.root / "ep56/publication-confirmations"
        (directory / "overflow.json").write_text(json.dumps({
            "episode": "EP56", "published": False,
            "recorded_at": "0001-01-01T00:00:00+01:00",
        }))
        context = MODULE.build_context(self.root, "ep58", rss_bytes=rss(),
                                       fetcher=lambda url: b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/" />')
        self.assertEqual(context["podcast"]["status"], "read")
        self.assertEqual(context["instagram"]["known_posts"], [])
        self.assertTrue(any("recorded_at" in gap["reason"] for gap in context["instagram"]["local_confirmation_gaps"]))

    def test_nonboolean_withdrawal_is_ambiguous_not_silently_ignored(self):
        directory = self.root / "ep56/publication-confirmations"
        (directory / "bad-withdrawal.json").write_text(json.dumps({
            "episode": "ep56", "published": "false", "recorded_at": "2026-09-24T01:00:00Z",
        }))
        posts, gaps = MODULE.confirmed_ig_urls(self.root, "2026-09-25")
        self.assertEqual(posts, [])
        self.assertTrue(any("published 不是 JSON boolean" in gap["reason"] for gap in gaps))

    def test_missing_episode_withdrawal_ambigues_same_directory_not_directory_name(self):
        directory = self.root / "ep56/publication-confirmations"
        (directory / "missing-episode.json").write_text(json.dumps({
            "published": False, "recorded_at": "2026-09-24T01:00:00Z",
        }))
        posts, gaps = MODULE.confirmed_ig_urls(self.root, "2026-09-25")
        self.assertEqual(posts, [])
        self.assertTrue(any("缺 episode" in gap["reason"] for gap in gaps))

    def test_unzoned_rss_date_is_visible_gap(self):
        feed = rss().replace(b"</channel></rss>", b'''<item><title>EP 59|new</title><guid>id59</guid>
          <pubDate>Thu, 24 Sep 2026 10:00:00 -0000</pubDate>
          <enclosure url="https://audio.example/59.mp3" /></item></channel></rss>''')
        context = MODULE.build_context(self.root, "ep58", rss_bytes=feed,
                                       fetcher=lambda url: b'<meta property="og:url" content="https://www.instagram.com/jiucaivoice/" />'
                                       if url == MODULE.IG_PROFILE else b'')
        self.assertEqual(context["podcast"]["status"], "partial")
        self.assertEqual(context["podcast"]["skipped_items"][0]["title"], "EP 59|new")


class IGPublicationReadbackTest(unittest.TestCase):
    URL = "https://www.instagram.com/p/FixturePost/"
    FROZEN = "2026-10-31T11:00:00Z"

    def page(self, date="2026-10-31T12:00:00Z", code="FixturePost", owner="jiucaivoice"):
        from datetime import datetime
        node = {"code": code, "taken_at": int(datetime.fromisoformat(date.replace("Z", "+00:00")).timestamp()),
                "owner": {"username": owner}}
        return (f'<meta property="og:url" content="https://www.instagram.com/{owner}/p/{code}/" />'
                + '<script type="application/json">' + json.dumps(node) + '</script>').encode()

    def test_both_allowed_paths_share_owner_identity_and_precise_post_time(self):
        for url in (self.URL, self.URL.replace("/p/", "/jiucaivoice/p/")):
            result = MODULE.verify_ig_publication(url, self.FROZEN, fetcher=lambda _: self.page())
            self.assertEqual(result["published_at"], "2026-10-31T12:00:00+00:00")
            self.assertEqual(result["published_at_taipei"], "2026-10-31(Sat) 20:00:00 +0800")
            self.assertEqual(result["canonical_url"], "https://www.instagram.com/jiucaivoice/p/FixturePost/")

    def test_r075_old_and_equal_freeze_times_are_recorded_not_blocked(self):
        for date in ("2026-10-26T14:17:25Z", self.FROZEN):
            result = MODULE.verify_ig_publication(self.URL, self.FROZEN, fetcher=lambda _: self.page(date=date))
            self.assertEqual(result["published_at"], date.replace("Z", "+00:00"))

    def test_missing_ambiguous_wrong_post_and_invalid_timestamps_do_not_verify(self):
        base = self.page()
        pages = [
            b"EP66 jiucaivoice", self.page(owner="someone"), self.page(code="OtherPost"),
            self.page(date="2099-10-31T12:00:00Z"),
            base.split(b"<script")[0],
            base.replace(b'"username": "jiucaivoice"', b'"username": "someone"'),
            base.replace(b'"username": "jiucaivoice"', b'"missing": "jiucaivoice"'),
            base + self.page(date="2026-10-31T12:00:01Z"),
            base.replace(b'"taken_at": ', b'"unrelated_time": '),
        ]
        for page in pages:
            with self.subTest(page=page[:80]), self.assertRaises(ValueError):
                MODULE.verify_ig_publication(self.URL, self.FROZEN, fetcher=lambda _: page)

    def test_invalid_urls_and_freeze_time_stop_before_fetch(self):
        def forbidden(_):
            self.fail("invalid input must not fetch")
        for url in ("https://example.com/p/FixturePost/", "https://www.instagram.com/someone/p/FixturePost/",
                    self.URL + "?token=no", self.URL + "?", self.URL + "#", self.URL + ";", "http://www.instagram.com/p/FixturePost/"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                MODULE.verify_ig_publication(url, self.FROZEN, fetcher=forbidden)
        with self.assertRaises(ValueError):
            MODULE.verify_ig_publication(self.URL, "2026-10-31T11:00:00", fetcher=forbidden)


class IGLiveEvidenceTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.url = "https://www.instagram.com/p/LiveFixture/"
        self.image_url = "https://fixture.cdninstagram.com/slide.jpg"
        self.node = {"code": "LiveFixture", "taken_at": 1793024245, "user": {"username": "jiucaivoice"},
                     "carousel_media": [{"image_versions2": {"candidates": [{"url": self.image_url}]}}]}
        self.requests = []

    def fetch(self, url):
        self.requests.append(url)
        page = ('<meta property="og:url" content="https://www.instagram.com/jiucaivoice/p/LiveFixture/" />'
                + '<script type="application/json">' + json.dumps(self.node) + '</script>').encode()
        return {"status": 200, "final_url": url, "fetched_at": "2026-11-01T00:00:00Z",
                "body": b"\xff\xd8synthetic-test-image" if url == self.image_url else page}

    def test_live_fetch_records_status_urls_times_raw_body_sha_and_all_slides(self):
        result = MODULE.fetch_ig_evidence(self.url, "2026-11-01T00:00:00Z", self.root, self.fetch)
        self.assertEqual(self.requests, [self.url, self.image_url])
        self.assertEqual(result["posted_at"], "2026-10-26T14:17:25+00:00")
        for ref in [result["public_page"], *result["slides"]]:
            raw = (self.root / ref["path"]).read_bytes()
            self.assertEqual(ref["bytes"], len(raw))
            self.assertEqual(ref["sha256"], hashlib.sha256(raw).hexdigest())
            self.assertEqual(ref["http_status"], 200)
            self.assertTrue(ref["final_url"].startswith("https://"))
        self.assertEqual(json.loads((self.root / "fetch-receipt.json").read_text()), result)

    def test_live_failure_does_not_accept_saved_page(self):
        (self.root / "page.html").write_text("archived prior successful page")
        for status in [429, 404]:
            with self.subTest(status=status), self.assertRaises(ValueError):
                MODULE.fetch_ig_evidence(self.url, "2026-11-01T00:00:00Z", self.root,
                    lambda u: {**self.fetch(u), "status": status})
        self.assertFalse((self.root / "fetch-receipt.json").exists())

    def test_live_wrong_owner_and_image_response_fail(self):
        self.node["user"]["username"] = "foreign"
        with self.assertRaises(ValueError):
            MODULE.fetch_ig_evidence(self.url, "2026-11-01T00:00:00Z", self.root, self.fetch)
        self.node["user"]["username"] = "jiucaivoice"
        with self.assertRaises(ValueError):
            MODULE.fetch_ig_evidence(self.url, "2026-11-01T00:00:00Z", self.root,
                lambda u: {**self.fetch(u), "body": b"login wall"} if u == self.image_url else self.fetch(u))

    def fresh_bundle(self):
        from datetime import datetime, timezone
        def fresh(url):
            return {**self.fetch(url), "fetched_at": datetime.now(timezone.utc).isoformat()}
        return MODULE.fetch_ig_evidence(self.url, "2026-11-01T00:00:00Z", self.root, fresh)

    def test_recent_bundle_is_verified_without_network_or_writes(self):
        from unittest.mock import patch
        receipt = self.fresh_bundle()
        before = {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in self.root.iterdir()}
        with patch.object(MODULE, "fetch_ig_resource", side_effect=AssertionError("must stay offline")):
            self.assertEqual(MODULE.verify_ig_evidence_bundle(self.url, "2026-11-01T00:00:00Z", self.root), receipt)
        self.assertEqual({p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in self.root.iterdir()}, before)

    def test_bundle_expired_future_http_sha_missing_extra_and_owner_mismatch_block(self):
        from datetime import datetime, timedelta, timezone
        receipt = self.fresh_bundle()
        originals = {p.name: p.read_bytes() for p in self.root.iterdir()}
        for case in ["expired", "future", "slide-expired", "http", "sha", "missing", "extra", "owner", "page-owner", "taken_at"]:
            with self.subTest(case=case):
                for p in self.root.iterdir(): p.unlink()
                for name, raw in originals.items(): (self.root / name).write_bytes(raw)
                changed = json.loads(json.dumps(receipt))
                if case in ["expired", "future"]:
                    changed["fetched_at"] = (datetime.now(timezone.utc) + timedelta(hours=-7 if case == "expired" else 1)).isoformat()
                if case == "slide-expired":
                    changed["slides"][0]["fetched_at"] = (datetime.now(timezone.utc) - timedelta(hours=7)).isoformat()
                if case == "http": changed["slides"][0]["http_status"] = 429
                if case == "sha": changed["slides"][0]["sha256"] = "0" * 64
                if case == "missing": (self.root / "slide-1.jpg").unlink()
                if case == "extra": (self.root / "extra.json").write_text("extra")
                if case == "owner": changed["owner"]["username"] = "foreign"
                if case == "taken_at": changed["taken_at"] += 1
                if case == "page-owner":
                    page = (self.root / "page.html").read_bytes().replace(b'"username": "jiucaivoice"', b'"username": "foreign"')
                    (self.root / "page.html").write_bytes(page)
                    changed["public_page"].update(bytes=len(page), sha256=hashlib.sha256(page).hexdigest())
                (self.root / "fetch-receipt.json").write_text(json.dumps(changed))
                with self.assertRaises(ValueError):
                    MODULE.verify_ig_evidence_bundle(self.url, "2026-11-01T00:00:00Z", self.root)

    def test_missing_moli_has_explicit_two_step_instruction(self):
        from unittest.mock import patch
        with patch.object(MODULE.shutil, "which", return_value=None), self.assertRaisesRegex(ValueError, "--fetch-ig-evidence.*--ig-evidence"):
            MODULE.fetch_ig_resource(self.url)

    def test_owner_cli_forbids_html_file_even_when_file_exists(self):
        import subprocess
        (self.root / "page.html").write_text("saved")
        result = subprocess.run(["python3", str(MODULE_PATH), "--fetch-ig-evidence", self.url,
            "--frozen-at", "2026-11-01T00:00:00Z", "--evidence-dir", str(self.root),
            "--html-file", str(self.root / "page.html")], capture_output=True, text=True)
        self.assertEqual(result.returncode, 1)
        self.assertIn("BLOCK: owner-ruled-card live IG", result.stderr)
        self.assertIn("forbids --html-file", result.stderr)


if __name__ == "__main__":
    unittest.main()
