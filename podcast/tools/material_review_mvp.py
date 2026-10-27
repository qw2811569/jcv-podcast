#!/usr/bin/env python3
"""Build a bounded, advisory material-review view from verified local sources."""

import argparse
import datetime as _datetime
import hashlib
import json
import os
import stat
import sys
from urllib.parse import urlsplit


_SCHEMA = "podcast-human-ai-mvp-pilot-corpus/v1"
_VIEW_SCHEMA = "podcast-material-review-view/v1"
_MAX_CATALOG = 512 * 1024
_MAX_FILE = 8 * 1024 * 1024
_MAX_TOTAL = 64 * 1024 * 1024
_MAX_ITEMS = 20
_MAX_RELATIONS = 40
_MAX_OBSERVATIONS = 200
_BUCKETS = {
    "delivered-review": "DELIVERED_CONTENT",
    "research-candidate": "RESEARCH_CANDIDATE",
    "draft": "HISTORICAL_DRAFT",
    "published-verified": "PUBLISHED_REFERENCE",
}
_PROMOTED = {"approved", "adopted", "core"}


class MaterialReviewError(Exception):
    """A bounded validation failure with a stable, machine-readable category."""

    def __init__(self, code, message):
        self.code = code
        super().__init__(message)


def _fail(code, message):
    raise MaterialReviewError(code, message)


def _json_bytes(value):
    try:
        return (json.dumps(value, ensure_ascii=False, sort_keys=True,
                           separators=(",", ":"), allow_nan=False) + "\n").encode("utf-8")
    except (TypeError, ValueError) as exc:
        _fail("INVALID_JSON_VALUE", str(exc))


def _validate_json_tree(value, depth=0):
    if depth > 100:
        _fail("INVALID_CATALOG", "catalog nesting is too deep")
    if isinstance(value, dict):
        for key, child in value.items():
            if not isinstance(key, str):
                _fail("INVALID_CATALOG", "object keys must be strings")
            if key == "adoption_status" and isinstance(child, str) and child.casefold() in _PROMOTED:
                _fail("UNAUTHORIZED_ADOPTION", "catalog attempts to promote candidate material")
            if key in ("source_date", "old_claim_date", "verification_content_date",
                       "verification_market_as_of", "event_date", "old_scheduled_event_date",
                       "updated_scheduled_event_date"):
                _date(child, key, allow_none=True)
            _validate_json_tree(child, depth + 1)
    elif isinstance(value, list):
        for child in value:
            _validate_json_tree(child, depth + 1)
    elif value is None or isinstance(value, (str, int, bool)):
        return
    elif isinstance(value, float):
        if not (float("-inf") < value < float("inf")):
            _fail("INVALID_CATALOG", "non-finite number")
    else:
        _fail("INVALID_CATALOG", "catalog is not JSON-compatible")


def _clean_relative(path):
    if not isinstance(path, str) or not path or "\x00" in path:
        _fail("INVALID_PATH", "source_path must be a non-empty relative path")
    parts = path.split("/")
    if any(part in ("", ".", "..") for part in parts):
        _fail("INVALID_PATH", "source_path must be clean and relative")
    return tuple(parts)


def _generation(info):
    return (info.st_dev, info.st_ino, info.st_mode, info.st_uid, info.st_gid,
            info.st_nlink, info.st_size,
            info.st_mtime_ns, info.st_ctime_ns)


def _directory_identity(info):
    return (info.st_dev, info.st_ino, info.st_mode, info.st_uid, info.st_gid)


def _bounded_read(fd, limit, code, message):
    chunks = []
    remaining = limit + 1
    while remaining:
        chunk = os.read(fd, min(65536, remaining))
        if not chunk:
            return b"".join(chunks)
        chunks.append(chunk)
        remaining -= len(chunk)
    _fail(code, message)


def _check_directory(parent_fd, name, fd, identity, code):
    held = os.fstat(fd)
    named = os.stat(name, dir_fd=parent_fd, follow_symlinks=False)
    if (not stat.S_ISDIR(named.st_mode) or
            _directory_identity(held) != identity or
            _directory_identity(named) != identity):
        _fail(code, "directory identity changed")


def _directory_chain(path, code, *, leaf=False):
    raw = os.fspath(path)
    if not isinstance(raw, str) or not raw or "\x00" in raw:
        _fail(code, "entry path must be a non-empty pathname")
    absolute = raw.startswith("/")
    parts = [] if raw == "/" else raw.split("/")[1:] if absolute else raw.split("/")
    if any(part in ("", ".", "..") for part in parts):
        _fail(code, "entry path contains an empty, dot or parent segment")
    if not absolute:
        cwd = os.getcwd()
        parts = ([] if cwd == "/" else cwd.split("/")[1:]) + parts
    name = None
    if leaf:
        if not parts:
            _fail(code, "entry needs a leaf name")
        name = parts.pop()
    refs = []
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_NONBLOCK
    try:
        current = os.open("/", flags)
        refs.append((None, None, current, _directory_identity(os.fstat(current))))
        for part in parts:
            fd = os.open(part, flags, dir_fd=current)
            identity = _directory_identity(os.fstat(fd))
            refs.append((current, part, fd, identity))
            _check_directory(current, part, fd, identity, code)
            current = fd
        return current, refs, name
    except Exception as exc:
        for _, _, fd, _ in reversed(refs):
            os.close(fd)
        if isinstance(exc, OSError):
            _fail(code, str(exc))
        raise


def _close_directory_chain(refs, code):
    try:
        for parent, name, fd, identity in refs:
            if parent is None:
                if _directory_identity(os.fstat(fd)) != identity:
                    _fail(code, "trusted root identity changed")
            else:
                _check_directory(parent, name, fd, identity, code)
    except OSError as exc:
        _fail(code, str(exc))
    finally:
        for _, _, fd, _ in reversed(refs):
            os.close(fd)


def _read_source(root_fd, path):
    parts = _clean_relative(path)
    opened = []
    current = root_fd
    ancestors = []
    root_identity = _directory_identity(os.fstat(root_fd))
    flags_dir = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_NONBLOCK
    flags_file = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    try:
        for part in parts[:-1]:
            try:
                fd = os.open(part, flags_dir, dir_fd=current)
            except OSError as exc:
                _fail("UNSAFE_SOURCE", f"cannot open source ancestor: {exc}")
            opened.append(fd)
            identity = _directory_identity(os.fstat(fd))
            _check_directory(current, part, fd, identity, "SOURCE_CHANGED")
            ancestors.append((current, part, fd, identity))
            current = fd
        try:
            fd = os.open(parts[-1], flags_file, dir_fd=current)
        except OSError as exc:
            _fail("UNSAFE_SOURCE", f"cannot open source: {exc}")
        opened.append(fd)
        before = os.fstat(fd)
        if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1:
            _fail("UNSAFE_SOURCE", "source must be a regular, singly-linked file")
        if before.st_size > _MAX_FILE:
            _fail("SOURCE_TOO_LARGE", "source exceeds 8 MiB")
        named_before = os.stat(parts[-1], dir_fd=current, follow_symlinks=False)
        if _generation(before) != _generation(named_before):
            _fail("SOURCE_CHANGED", "source name changed before reading")
        for parent, name, directory_fd, identity in ancestors:
            _check_directory(parent, name, directory_fd, identity, "SOURCE_CHANGED")
        data = _bounded_read(fd, _MAX_FILE, "SOURCE_TOO_LARGE", "source exceeds 8 MiB")
        after = os.fstat(fd)
        named_after = os.stat(parts[-1], dir_fd=current, follow_symlinks=False)
        if (_generation(before) != _generation(after) or
                _generation(before) != _generation(named_after) or
                len(data) != before.st_size):
            _fail("SOURCE_CHANGED", "source changed while being read")
        if _directory_identity(os.fstat(root_fd)) != root_identity:
            _fail("SOURCE_CHANGED", "source root identity changed")
        for parent, name, directory_fd, identity in ancestors:
            _check_directory(parent, name, directory_fd, identity, "SOURCE_CHANGED")
        return data, before
    except OSError as exc:
        _fail("UNSAFE_SOURCE", str(exc))
    finally:
        for fd in reversed(opened):
            try:
                os.close(fd)
            except OSError:
                pass


def _integer(value, label, minimum=0):
    if isinstance(value, bool) or not isinstance(value, int) or value < minimum:
        _fail("INVALID_OBSERVATION", f"{label} must be an integer")
    return value


def _collect_observations(catalog):
    observations, receipts = [], {}

    def visit(value, kind="quote"):
        if isinstance(value, dict):
            path = value.get("source_path")
            if path is not None:
                _clean_relative(path)
                size, digest = value.get("fullfile_bytes"), value.get("fullfile_sha256")
                if size is not None or digest is not None:
                    size = _integer(size, "fullfile_bytes")
                    if size > _MAX_FILE:
                        _fail("SOURCE_TOO_LARGE", "source exceeds 8 MiB receipt limit")
                    if (not isinstance(digest, str) or len(digest) != 64 or
                            any(char not in "0123456789abcdef" for char in digest)):
                        _fail("INVALID_OBSERVATION", "fullfile_sha256 is required")
                    receipt = (size, digest)
                    if path in receipts and receipts[path] != receipt:
                        _fail("SOURCE_RECEIPT_MISMATCH", "inconsistent fullfile receipt")
                    receipts[path] = receipt
                if "exact_quote" in value or "range" in value:
                    observations.append((value, kind))
                    if len(observations) > _MAX_OBSERVATIONS:
                        _fail("TOO_MANY_OBSERVATIONS", "catalog exceeds 200 quote observations")
            elif value.get("exact_quote") is not None:
                _fail("INVALID_OBSERVATION", "verified observations require source_path")
            for key, child in value.items():
                child_kind = "source_date" if key == "source_date_evidence" else kind
                if key == "items":
                    child_kind = "item"
                elif key == "relations":
                    child_kind = "relation"
                visit(child, child_kind)
        elif isinstance(value, list):
            for child in value:
                visit(child, kind)

    visit(catalog)
    if sum(size for size, _ in receipts.values()) > _MAX_TOTAL:
        _fail("SOURCE_TOTAL_TOO_LARGE", "distinct source files exceed 64 MiB")
    return observations, receipts


def _verify_observation(observation, registry, root_fd, checks, inherited=None, kind="quote"):
    if not isinstance(observation, dict):
        _fail("INVALID_OBSERVATION", "quote observation must be an object")
    path = observation.get("source_path")
    if not isinstance(path, str):
        _fail("INVALID_OBSERVATION", "verified observations require source_path")
    receipt_bytes = observation.get("fullfile_bytes")
    receipt_sha = observation.get("fullfile_sha256")
    if path in registry:
        data, stored_bytes, stored_sha = registry[path]
        if receipt_bytes is not None and receipt_bytes != stored_bytes:
            _fail("SOURCE_RECEIPT_MISMATCH", "inconsistent fullfile byte receipt")
        if receipt_sha is not None and receipt_sha != stored_sha:
            _fail("SOURCE_RECEIPT_MISMATCH", "inconsistent fullfile hash receipt")
    else:
        _fail("INVALID_OBSERVATION", "observation has no verified receipt for its source_path")
    quote = observation.get("exact_quote")
    anchor = observation.get("range")
    if not isinstance(quote, str) or not isinstance(anchor, dict):
        _fail("INVALID_OBSERVATION", "exact_quote and range are required")
    if anchor.get("encoding") != "UTF-8":
        _fail("INVALID_OBSERVATION", "only UTF-8 ranges are supported")
    start = _integer(anchor.get("byte_start_0_based"), "byte_start_0_based")
    end = _integer(anchor.get("byte_end_exclusive_0_based"), "byte_end_exclusive_0_based")
    line_start = _integer(anchor.get("line_start_1_based"), "line_start_1_based", 1)
    line_end = _integer(anchor.get("line_end_1_based"), "line_end_1_based", 1)
    if end < start or end > len(data) or line_end < line_start:
        _fail("INVALID_OBSERVATION", "invalid byte or line range")
    try:
        decoded = data.decode("utf-8")
        selected = data[start:end].decode("utf-8")
    except UnicodeDecodeError:
        _fail("INVALID_UTF8", "source and range must be valid UTF-8")
    quote_raw = quote.encode("utf-8")
    if selected != quote or data[start:end] != quote_raw:
        _fail("QUOTE_MISMATCH", "exact quote does not match the stated byte range")
    actual_line_start = data[:start].count(b"\n") + 1
    actual_line_end = data[:end].count(b"\n") + (0 if end and data[end - 1:end] == b"\n" else 1)
    if actual_line_start != line_start or actual_line_end != line_end:
        _fail("QUOTE_MISMATCH", "line anchors do not match byte anchors")
    quote_sha = hashlib.sha256(quote_raw).hexdigest()
    if observation.get("quote_bytes") is not None and observation["quote_bytes"] != len(quote_raw):
        _fail("QUOTE_MISMATCH", "quote byte receipt mismatch")
    if observation.get("quote_sha256") is not None and observation["quote_sha256"] != quote_sha:
        _fail("QUOTE_MISMATCH", "quote hash receipt mismatch")
    checks.append({"kind": kind, "source_path": path, "range": anchor,
                   "exact_quote": quote, "quote_bytes": len(quote_raw),
                   "quote_sha256": quote_sha, "verified": True,
                   "fullfile_bytes": stored_bytes, "fullfile_sha256": stored_sha})


def _date(value, label, allow_none=False):
    if value is None and allow_none:
        return None
    if (not isinstance(value, str) or len(value) != 10 or value[4] != "-" or value[7] != "-" or
            any(char not in "0123456789" for char in value[:4] + value[5:7] + value[8:])):
        _fail("INVALID_DATE", f"{label} must be YYYY-MM-DD")
    try:
        return _datetime.date.fromisoformat(value)
    except ValueError:
        _fail("INVALID_DATE", f"{label} must be YYYY-MM-DD")


def build_view(source_root, catalog, *, as_of, query_terms=()):
    """Return a deterministic advisory view after verifying every local quote."""
    _validate_json_tree(catalog)
    if len(_json_bytes(catalog)) > _MAX_CATALOG:
        _fail("CATALOG_TOO_LARGE", "catalog exceeds 512 KiB")
    if not isinstance(catalog, dict) or catalog.get("schema") != _SCHEMA:
        _fail("INVALID_CATALOG", "unsupported catalog schema")
    items = catalog.get("items")
    relations = catalog.get("relations")
    if not isinstance(items, list) or len(items) > _MAX_ITEMS:
        _fail("INVALID_CATALOG", "items must be a list of at most 20")
    if not isinstance(relations, list) or len(relations) > _MAX_RELATIONS:
        _fail("INVALID_CATALOG", "relations must be a list of at most 40")
    observations, declared_receipts = _collect_observations(catalog)
    observation_ids = {id(observation) for observation, _ in observations}
    as_of_date = _date(as_of, "as_of")
    if not isinstance(query_terms, (list, tuple)) or len(query_terms) > 20:
        _fail("INVALID_QUERY", "query_terms must contain at most 20 strings")
    terms, seen_terms = [], set()
    for term in query_terms:
        if not isinstance(term, str) or not term or len(term) > 80:
            _fail("INVALID_QUERY", "query terms must be non-empty strings of at most 80 characters")
        folded = term.casefold()
        if folded not in seen_terms:
            terms.append(term)
            seen_terms.add(folded)

    root_fd, root_refs, _ = _directory_chain(source_root, "INVALID_SOURCE_ROOT")
    registry, checks, output_items, output_relations = {}, [], [], []
    try:
        for path, (size, digest) in declared_receipts.items():
            data, _ = _read_source(root_fd, path)
            if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
                _fail("SOURCE_RECEIPT_MISMATCH", "source does not match fullfile receipt")
            registry[path] = (data, size, digest)
        for observation, kind in observations:
            _verify_observation(observation, registry, root_fd, checks, kind=kind)
        verified_observations = {id(observation): check
                                 for (observation, _), check in zip(observations, checks)}
        seen_ids = set()
        future_ids = set()
        for item in items:
            if not isinstance(item, dict) or not isinstance(item.get("id"), str) or not item["id"]:
                _fail("INVALID_ITEM", "each item needs a non-empty string id")
            if item["id"] in seen_ids:
                _fail("INVALID_ITEM", "duplicate item id")
            seen_ids.add(item["id"])
            source_date = _date(item.get("source_date"), "source_date", allow_none=True)
            future = source_date is not None and source_date > as_of_date
            if future:
                future_ids.add(item["id"])
            path = item.get("source_path")
            url = item.get("source_url")
            needs_read = False
            if path is None:
                if any(item.get(key) is not None for key in ("fullfile_bytes", "fullfile_sha256", "exact_quote", "range", "quote_bytes", "quote_sha256")):
                    _fail("INVALID_ITEM", "URL-only item cannot claim local source receipts")
                if not isinstance(url, str):
                    _fail("INVALID_ITEM", "item needs a local source or URL")
                parsed = urlsplit(url)
                if parsed.scheme not in ("http", "https") or not parsed.netloc or parsed.username or parsed.password:
                    _fail("INVALID_URL", "URL must be credential-free HTTP(S)")
                needs_read = True
            else:
                if id(item) not in observation_ids:
                    _fail("INVALID_OBSERVATION", "local item needs an exact quote observation")
                evidence = item.get("source_date_evidence")
                if evidence is not None:
                    if id(evidence) not in observation_ids:
                        _fail("INVALID_OBSERVATION", "date evidence needs a local quote observation")
            bucket = _BUCKETS.get(item.get("artifact_status"), "NEEDS_REVIEW")
            if needs_read or future:
                bucket = "NEEDS_REVIEW"
            output_items.append({
                "id": item["id"], "title": item.get("title"), "status": "CANDIDATE_NOT_ADOPTED",
                "bucket": bucket, "source_path": path, "source_url": url,
                "source_date": item.get("source_date"), "artifact_status": item.get("artifact_status"),
                "artifact_status_note": item.get("artifact_status_note"),
                "source_date_kind": item.get("source_date_kind"),
                "inference_note": item.get("inference_note"),
                "range": item.get("range"), "exact_quote": item.get("exact_quote"),
                "brief_summary": item.get("brief_summary"), "suggested_tags": item.get("suggested_tags", []),
                "identity_note": "NEEDS_READ" if needs_read else ("FUTURE_AS_OF" if future else "SOURCE_VERIFIED"),
            })
        relation_ids = set()
        for relation in relations:
            if (not isinstance(relation, dict) or not isinstance(relation.get("id"), str) or
                    not relation["id"].strip() or relation["id"] in relation_ids):
                _fail("INVALID_RELATION", "each relation needs a unique non-empty string id")
            relation_ids.add(relation["id"])
            item_ids = relation.get("item_ids")
            if (not isinstance(item_ids, list) or not item_ids or
                    any(not isinstance(value, str) or value not in seen_ids for value in item_ids)):
                _fail("INVALID_RELATION", "relation item_ids must reference existing items")
            evidence = relation.get("evidence")
            if not isinstance(evidence, list) or len(evidence) < 2:
                _fail("INVALID_RELATION", "relation needs at least two verified quote observations")
            evidence_keys = set()
            for observation in evidence:
                check = verified_observations.get(id(observation))
                if check is None or check.get("verified") is not True:
                    _fail("INVALID_OBSERVATION", "relation evidence needs a local quote observation")
                evidence_keys.add((check["source_path"], check["range"]["byte_start_0_based"],
                                   check["range"]["byte_end_exclusive_0_based"], check["quote_sha256"]))
            if len(evidence_keys) < 2:
                _fail("INVALID_RELATION", "relation needs two distinct verified observations")
            copied = dict(relation)
            if "evidence_state" in copied:
                copied["source_evidence_state"] = copied.pop("evidence_state")
            copied["evidence_state"] = "two_source_quotes_read_back"
            copied["status"] = "CANDIDATE_NOT_ADOPTED"
            copied["semantic_claim_verified"] = False
            output_relations.append(copied)
    finally:
        _close_directory_chain(root_refs, "INVALID_SOURCE_ROOT")

    results = []
    folded_terms = [term.casefold() for term in terms]
    for item in output_items:
        if item["id"] in future_ids or not folded_terms:
            continue
        searchable = "\n".join(filter(None, [
            item.get("exact_quote") or "",
            (item.get("brief_summary") or {}).get("text") if isinstance(item.get("brief_summary"), dict) else str(item.get("brief_summary") or ""),
            " ".join(tag for tag in item.get("suggested_tags", []) if isinstance(tag, str)),
        ])).casefold()
        matched = [terms[index] for index, term in enumerate(folded_terms) if term in searchable]
        if matched:
            results.append({"item_id": item["id"], "status": "CANDIDATE_NOT_ADOPTED",
                            "source_path": item.get("source_path"),
                            "artifact_status": item.get("artifact_status"),
                            "matched_terms": matched, "unique_hit_count": len(matched)})
    results.sort(key=lambda row: (-row["unique_hit_count"], row["item_id"]))
    receipts = [{"source_path": path, "fullfile_bytes": value[1], "fullfile_sha256": value[2],
                 "verified": True} for path, value in sorted(registry.items())]
    triad = ["所有關聯仍待三方語意覆核；引句驗真不等於主張成立。"]
    if future_ids:
        triad.append("Future items excluded from current search: " + ", ".join(sorted(future_ids)))
    if any(item["identity_note"] == "NEEDS_READ" for item in output_items):
        triad.append("NEEDS_READ URL-only items were not fetched or quote-verified.")
    return {
        "schema": _VIEW_SCHEMA, "as_of": as_of, "items": output_items,
        "relations": output_relations, "quote_checks": checks,
        "source_receipts": receipts, "query_terms": terms, "search_results": results[:10],
        "search_scope": "樣本內AI擴詞＋文字/metadata檢索；不是全庫semantic engine",
        "triad_review": triad,
        "owner_review": "重大裁定沿原對話，不由Router自動升級。",
        "effects": {"originals_written": 0, "models": 0, "network": 0,
                    "canonical": False, "owner_approval": False},
        "limitations": ["所有摘要、標籤、關聯與結果都是候選，不等於採用。",
                        "日期僅核格式與真日期，不代表語意真實或事前已知。",
                        "未量測人工成本或省時基準。", "URL-only項目標為NEEDS_READ且未抓取。"] +
                       list(catalog.get("limitations", [])),
    }


def _markdown(view):
    def text_block(value):
        if value is None:
            value = "UNKNOWN"
        elif isinstance(value, (dict, list)):
            value = json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2)
        return ["    " + line for line in str(value).replace("\r\n", "\n").replace("\r", "\n").split("\n")]

    lines = ["# 素材回用候選視圖", "", "狀態：AI 候選未採；引句驗真不等於主張成立。", ""]

    def field(label, value):
        lines.extend([label + "：", ""])
        lines.extend(text_block(value))
        lines.append("")

    field("資料截止", view.get("as_of"))
    lines.extend(["## 候選素材", ""])
    for index, item in enumerate(view.get("items", []), 1):
        lines.extend([f"### 候選素材 {index}", ""])
        field("素材ID與標題", [item.get("id"), item.get("title")])
        field("分類與候選狀態", [item.get("bucket"), item.get("status"), item.get("identity_note")])
        field("來源身份與限制", [item.get("artifact_status"), item.get("artifact_status_note")])
        field("來源日期與日期身份", [item.get("source_date"), item.get("source_date_kind")])
        if item.get("source_path") is not None:
            field("來源路徑", item["source_path"])
        if item.get("source_url") is not None:
            field("來源網址（NEEDS_READ 未讀全文）", item["source_url"])
        summary = item.get("brief_summary")
        field("AI 候選摘要", summary.get("text") if isinstance(summary, dict) else summary)
        field("AI 候選標籤", item.get("suggested_tags", []))
        field("推論限制", item.get("inference_note"))
        if item.get("exact_quote") is not None:
            field("原句", item["exact_quote"])

    lines.extend(["## 候選關聯", "", "各關聯仍待語意覆核；日期合法不代表事件成立或事前已知。", ""])
    for index, relation in enumerate(view.get("relations", []), 1):
        lines.extend([f"### 候選關聯 {index}", ""])
        field("關聯ID與標題", [relation.get("id"), relation.get("title")])
        field("關聯類型與素材ID", [relation.get("type"), relation.get("item_ids")])
        field("候選狀態", relation.get("status"))
        field("來源自述的驗讀狀態（候選）", relation.get("source_evidence_state"))
        field("本次引用核對狀態", relation.get("evidence_state"))
        field("舊主張日期", relation.get("old_claim_date"))
        field("比較內容日期", relation.get("verification_content_date"))
        field("比較市場資料日", relation.get("verification_market_as_of"))
        for key, label in (("event_date", "來源所述事件日期"),
                           ("old_scheduled_event_date", "來源原排事件日期"),
                           ("updated_scheduled_event_date", "來源更新事件日期"),
                           ("card_package_built_at", "衍生封包建立時間（來源 metadata）"),
                           ("ordering_within_day_verified", "同日先後標記（來源候選）"),
                           ("source_text_difference_confirmed", "文字差異標記（來源候選）")):
            if key in relation:
                field(label, relation[key])
        field("時間關係（來源候選）", relation.get("temporal_relation"))
        field("反證標記（來源候選）", relation.get("is_counterevidence"))
        field("關聯限制", relation.get("note"))
        if "limitations" in relation:
            field("來源補充限制", relation["limitations"])
        for evidence in relation.get("evidence", []):
            field("雙邊引用來源", evidence.get("source_path"))
            field("雙邊原件身份", [evidence.get("artifact_status"), evidence.get("artifact_status_note")])
            field("雙邊日期與日期身份", [evidence.get("source_date"), evidence.get("source_date_kind")])
            field("雙邊原句", evidence.get("exact_quote"))

    lines.extend(["## 樣本內檢索", ""])
    field("檢索範圍", view.get("search_scope"))
    field("查詢詞", view.get("query_terms", []))
    for result in view.get("search_results", []):
        field("檢索結果（候選）", result)
    if not view.get("search_results"):
        lines.extend(["本次查詢沒有命中。", ""])
    lines.extend(["## 待查候選與原對話裁定", ""])
    field("三方待查", view.get("triad_review"))
    field("重大裁定", view.get("owner_review"))
    lines.extend(["## 限制", ""])
    for value in view.get("limitations", []):
        lines.extend(text_block(value))
        lines.append("")
    return ("\n".join(lines) + "\n").encode("utf-8")


def write_view(output_dir, view):
    """Create exactly two deterministic derived files, or prove an exact NOOP."""
    json_data = _json_bytes(view)
    markdown_data = _markdown(view)
    expected = {"review-view.json": json_data, "review-view.md": markdown_data}
    parent_fd = directory_fd = None
    parent_refs = []
    opened = []
    try:
        parent_fd, parent_refs, target_name = _directory_chain(output_dir, "UNSAFE_OUTPUT", leaf=True)
        created = True
        try:
            os.mkdir(target_name, mode=0o700, dir_fd=parent_fd)
        except FileExistsError:
            created = False
        named = os.stat(target_name, dir_fd=parent_fd, follow_symlinks=False)
        if not stat.S_ISDIR(named.st_mode):
            _fail("FOREIGN_OUTPUT", "output must be a real directory")
        identity = _directory_identity(named)
        directory_fd = os.open(target_name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_NONBLOCK,
                               dir_fd=parent_fd)
        _check_directory(parent_fd, target_name, directory_fd, identity, "UNSAFE_OUTPUT")
        if not created:
            if set(os.listdir(directory_fd)) != set(expected):
                _fail("FOREIGN_OUTPUT", "existing output is not the exact owned two-file set")
            generations = {}
            for name, data in expected.items():
                named_before = os.stat(name, dir_fd=directory_fd, follow_symlinks=False)
                if (not stat.S_ISREG(named_before.st_mode) or named_before.st_nlink != 1 or
                        named_before.st_size != len(data)):
                    _fail("FOREIGN_OUTPUT", "existing output is not an exact regular file")
                fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory_fd)
                opened.append(fd)
                before = os.fstat(fd)
                if _generation(before) != _generation(named_before):
                    _fail("FOREIGN_OUTPUT", "existing output changed before reading")
                actual = _bounded_read(fd, len(data), "FOREIGN_OUTPUT", "existing output is too large")
                after = os.fstat(fd)
                named_after = os.stat(name, dir_fd=directory_fd, follow_symlinks=False)
                if (actual != data or _generation(before) != _generation(after) or
                        _generation(before) != _generation(named_after)):
                    _fail("FOREIGN_OUTPUT", "existing output bytes or identity differ")
                generations[name] = (fd, _generation(before))
            for name, (fd, generation) in generations.items():
                if (generation != _generation(os.fstat(fd)) or
                        generation != _generation(os.stat(name, dir_fd=directory_fd, follow_symlinks=False))):
                    _fail("FOREIGN_OUTPUT", "existing output changed during verification")
            if set(os.listdir(directory_fd)) != set(expected):
                _fail("FOREIGN_OUTPUT", "existing output names changed")
            _check_directory(parent_fd, target_name, directory_fd, identity, "UNSAFE_OUTPUT")
            return {"status": "NOOP", "files": sorted(expected)}
        if os.listdir(directory_fd):
            _fail("FOREIGN_OUTPUT", "new output directory is not empty")
        written = {}
        for name, data in expected.items():
            _check_directory(parent_fd, target_name, directory_fd, identity, "UNSAFE_OUTPUT")
            fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_NONBLOCK,
                         0o600, dir_fd=directory_fd)
            opened.append(fd)
            before = os.fstat(fd)
            if (not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or
                    _generation(before) != _generation(os.stat(name, dir_fd=directory_fd, follow_symlinks=False))):
                _fail("UNSAFE_OUTPUT", "new output file identity changed")
            offset = 0
            while offset < len(data):
                count = os.write(fd, data[offset:])
                if count <= 0:
                    _fail("UNSAFE_OUTPUT", "output write made no progress")
                offset += count
            os.fsync(fd)
            after = os.fstat(fd)
            if (after.st_nlink != 1 or after.st_size != len(data) or
                    _directory_identity(before) != _directory_identity(after) or
                    _generation(after) != _generation(os.stat(name, dir_fd=directory_fd, follow_symlinks=False))):
                _fail("UNSAFE_OUTPUT", "new output file changed while writing")
            written[name] = (fd, _generation(after))
        if set(os.listdir(directory_fd)) != set(expected):
            _fail("FOREIGN_OUTPUT", "new output names changed")
        for name, (fd, generation) in written.items():
            if (generation != _generation(os.fstat(fd)) or
                    generation != _generation(os.stat(name, dir_fd=directory_fd, follow_symlinks=False))):
                _fail("UNSAFE_OUTPUT", "new output file changed after writing")
        _check_directory(parent_fd, target_name, directory_fd, identity, "UNSAFE_OUTPUT")
        return {"status": "CREATED", "files": sorted(expected)}
    except MaterialReviewError:
        raise
    except Exception as exc:
        _fail("UNSAFE_OUTPUT", str(exc))
    finally:
        for fd in reversed(opened):
            os.close(fd)
        if directory_fd is not None:
            os.close(directory_fd)
        _close_directory_chain(parent_refs, "UNSAFE_OUTPUT")


def _load_catalog(path):
    fd = None
    parent_refs = []
    try:
        parent_fd, parent_refs, name = _directory_chain(path, "CATALOG_READ", leaf=True)
        named_before = os.stat(name, dir_fd=parent_fd, follow_symlinks=False)
        if not stat.S_ISREG(named_before.st_mode) or named_before.st_nlink != 1:
            _fail("CATALOG_READ", "catalog must be a regular, singly-linked file")
        if named_before.st_size > _MAX_CATALOG:
            _fail("CATALOG_TOO_LARGE", "catalog exceeds 512 KiB")
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent_fd)
        before = os.fstat(fd)
        if _generation(before) != _generation(named_before):
            _fail("CATALOG_READ", "catalog identity changed before reading")
        raw = _bounded_read(fd, _MAX_CATALOG, "CATALOG_TOO_LARGE", "catalog exceeds 512 KiB")
        after = os.fstat(fd)
        named_after = os.stat(name, dir_fd=parent_fd, follow_symlinks=False)
        if (_generation(before) != _generation(after) or
                _generation(before) != _generation(named_after) or len(raw) != before.st_size):
            _fail("CATALOG_READ", "catalog changed while reading")
    except OSError as exc:
        _fail("CATALOG_READ", str(exc))
    finally:
        if fd is not None:
            os.close(fd)
        _close_directory_chain(parent_refs, "CATALOG_READ")
    def pairs(values):
        result = {}
        for key, value in values:
            if key in result:
                _fail("DUPLICATE_JSON_KEY", f"duplicate JSON key: {key}")
            result[key] = value
        return result
    def invalid_constant(value):
        _fail("INVALID_JSON_VALUE", f"non-finite number: {value}")
    try:
        return json.loads(raw.decode("utf-8"), object_pairs_hook=pairs, parse_constant=invalid_constant)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        _fail("INVALID_CATALOG_JSON", str(exc))


def _main(argv=None):
    parser = argparse.ArgumentParser(description="Build a bounded advisory material-review view")
    parser.add_argument("--source-root", required=True)
    parser.add_argument("--catalog", required=True)
    parser.add_argument("--as-of", required=True)
    parser.add_argument("--query", action="append", default=[])
    parser.add_argument("--output-dir", required=True)
    args = parser.parse_args(argv)
    try:
        view = build_view(args.source_root, _load_catalog(args.catalog), as_of=args.as_of,
                          query_terms=args.query)
        result = write_view(args.output_dir, view)
    except MaterialReviewError as exc:
        print(json.dumps({"error": exc.code, "message": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))
    return 0


if __name__ == '__main__':
    raise SystemExit(_main())
