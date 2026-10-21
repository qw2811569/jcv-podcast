#!/usr/bin/env python3
"""Closed production entry; credential wiring is intentionally not in JSON/CLI."""
import argparse, json, sys
from pathlib import Path
from native_adapter import Permit

def parser():
    p=argparse.ArgumentParser()
    p.add_argument("action",choices=("inspect","apply","restore"))
    p.add_argument("--plan",required=True)
    p.add_argument("--plan-sha256",required=True)
    p.add_argument("--release",required=True)
    return p

def main(argv=None, *, session=None):
    a=parser().parse_args(argv)
    raw=Path(a.plan).read_bytes()
    import hashlib
    if hashlib.sha256(raw).hexdigest()!=a.plan_sha256: raise SystemExit("PLAN_SHA256_MISMATCH")
    document=json.loads(raw)
    if session is None: raise SystemExit("NATIVE_TRUST_WIRING_NOT_PROVISIONED")
    if a.release!=session.release: raise SystemExit("RELEASE_BINDING_MISMATCH")
    if a.action=="inspect": result={"capture":session.capture_full()[0].__dict__}
    elif a.action=="apply":
        if isinstance(document.get("permit"),dict): document["permit"]=Permit(**document["permit"])
        result=session.execute(document)
    else: result=session.restore(document["transaction"])
    print(json.dumps(result,sort_keys=True)); return result

if __name__=="__main__": main()
