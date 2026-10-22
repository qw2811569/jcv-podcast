#!/bin/bash
# usage: run1.sh <tree> <name> <outdir>   (one suite; exact argv/env recorded)
T=$1; N=$2; O=$3; F=$T/scripts/friday-operator/test_native_$N.py
ARGV=(setpriv --reuid=1001 --regid=1002 --clear-groups env -i PATH=/opt/node22/bin:/usr/bin:/bin HOME=/home/p3owner LANG=C.UTF-8 /usr/bin/python3 -I -B "$F")
{ echo "argv: ${ARGV[*]}"; echo "cwd: /tmp"; echo "start: $(date -u +%FT%T.%NZ)"; echo "testSha256: $(sha256sum "$F" | cut -d' ' -f1)"; } > $O/test_native_$N.meta
cd /tmp; "${ARGV[@]}" > $O/test_native_$N.log 2>&1; rc=$?
{ echo "end: $(date -u +%FT%T.%NZ)"; echo "exit: $rc"; echo "logSha256: $(sha256sum $O/test_native_$N.log | cut -d' ' -f1)"; } >> $O/test_native_$N.meta
