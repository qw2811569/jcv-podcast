#!/usr/bin/env python3
"""Fixed B3 native entry: no trust, runner, module, or credential switches."""
import argparse
import hashlib
import json
from pathlib import Path

from native_adapter import Plan, host_session


def parser():
    p = argparse.ArgumentParser()
    p.add_argument("action", choices=("inspect", "apply", "restore"))
    p.add_argument("--plan", required=True)
    p.add_argument("--plan-sha256", required=True)
    p.add_argument("--release", required=True)
    return p


def main(argv=None, *, _factory=host_session):
    args = parser().parse_args(argv)
    raw = Path(args.plan).read_bytes()
    if hashlib.sha256(raw).hexdigest() != args.plan_sha256:
        raise SystemExit("PLAN_SHA256_MISMATCH")
    document = json.loads(raw)
    session = _factory()
    if args.action == "inspect":
        capture, subject = session.capture_full()
        result = {"capture": vars(capture), "subject": subject, "release": args.release}
    elif args.action == "apply":
        if document.get("release") != args.release:
            raise SystemExit("RELEASE_BINDING_MISMATCH")
        if isinstance(document.get("plan"), dict):
            document["plan"]["changed_paths"] = tuple(document["plan"].get("changed_paths", ()))
            document["plan"] = Plan(**document["plan"])
        result = session.execute(document)
    else:
        if document.get("release") != args.release:
            raise SystemExit("RELEASE_BINDING_MISMATCH")
        result = session.restore(document)
    print(json.dumps(result, sort_keys=True))
    return result


if __name__ == "__main__":
    main()
