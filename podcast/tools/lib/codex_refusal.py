"""Recognize a refusal only from a complete pre-item Codex JSONL failure."""
import json
import re


def failed_before_upload(returncode, receipt, last_message, raw):
    # Codex 0.172.0 pre-creates the -o file, before it even opens the turn.
    if returncode <= 0 or receipt.exists() or receipt.is_symlink() or last_message.is_symlink():
        return None
    if last_message.exists() and (not last_message.is_file() or last_message.stat().st_size):
        return None
    return pre_execution_refusal(raw)


def pre_execution_refusal(raw):
    def reason(message):
        if not isinstance(message, str):
            return None
        if re.search(r"\b(?:you(?:['’]ve| have) hit your|you have reached your) usage limit\b", message, re.I):
            return 'USAGE_LIMIT'
        if 'at capacity' in message.lower():
            return 'CAPACITY'
        return None

    try:
        events = [json.loads(line) for line in raw.splitlines() if line.strip()]
    except (UnicodeError, ValueError):
        return None
    if not events or any(not isinstance(event, dict) for event in events):
        return None
    failed = events[-1]
    error = failed.get('error')
    if failed.get('type') != 'turn.failed' or not isinstance(error, dict):
        return None
    refusal = reason(error.get('message'))
    if not refusal:
        return None
    # A second turn, tool/item, unknown diagnostic, or trailing event is not proof.
    prefix = events[:-1]
    for event_type in ('thread.started', 'turn.started'):
        if prefix and prefix[0].get('type') == event_type:
            prefix = prefix[1:]
    if any(event.get('type') != 'error' or reason(event.get('message')) != refusal for event in prefix):
        return None
    return refusal
