#!/bin/bash
# case.sh <label> <tree> <inherited TMPDIR>
L=$1; T=/tmp/rc/$2; I=$3; O=/tmp/rc/out-$L; mkdir -p $O; rm -f /tmp/rc/STOP
ls -la --time-style=+%s $I > $O/inherited-before.txt 2>&1; ls -d /tmp/SYNTHETIC-* > $O/tmp-synthetic-before.txt 2>&1
python3 /tmp/rc/poll.py /tmp $I $O/observed-parents.jsonl & P=$!
ARGV="setpriv --reuid=1001 --regid=1002 --clear-groups --reset-env /usr/bin/env HOME=/tmp/rc/home PATH=/usr/bin:/bin TMPDIR=$I TMP=$I TEMP=$I /usr/bin/python3 -I -B scripts/friday-operator/run-checks.py"
echo "$ARGV" > $O/argv.txt; echo "cwd=$T" >> $O/argv.txt
s=$(date +%s.%N); (cd $T && $ARGV > $O/stdout.log 2> $O/stderr.log); rc=$?; e=$(date +%s.%N)
touch /tmp/rc/STOP; wait $P
echo "exit=$rc elapsed=$(echo "$e-$s"|bc)" > $O/result.txt
ls -la --time-style=+%s $I > $O/inherited-after.txt 2>&1; ls -d /tmp/SYNTHETIC-* > $O/tmp-synthetic-after.txt 2>&1
(cd $T/scripts/friday-operator && python3 -c "
import json,hashlib,pathlib
m=json.loads(open('SOURCE.json','rb').read());bad=[r['path'] for r in m['files'] if hashlib.sha256(pathlib.Path('source',r['path']).read_bytes()).hexdigest()!=r['sha256']]
print('SOURCE.json',hashlib.sha256(open('SOURCE.json','rb').read()).hexdigest(),'files',len(m['files']),'drift',bad,'nativeAllowed',m['nativeAllowed'],'formal',m['formal'])
print('run-checks',hashlib.sha256(open('run-checks.py','rb').read()).hexdigest())") > $O/source-after.txt
grep -E "^Ran |^OK|^FAILED|SYNTHETIC_SUITE|PINNED|DECLARED" $O/stderr.log $O/stdout.log
cat $O/result.txt
