#!/bin/bash
# case.sh <label> <job-setpriv-mode> <main-setpriv-mode> <python-mutation-of-case-json> [checkout-mutation]
L=$1; JM=$2; MM=$3; MUT=$4; CO=$5; H=/tmp/impl/sim; O=$H/out/$L; mkdir -p $O
FULL="--reuid=jcvp3ci --regid=jcvp3ci --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs"
mode(){ case $1 in full) echo "$FULL";; initgroups) echo "--reuid=jcvp3ci --regid=jcvp3ci --init-groups --no-new-privs";; minimal) echo "--reuid=jcvp3ci --regid=jcvp3ci --clear-groups --no-new-privs";; esac; }
setpriv $(mode $MM) -- sleep 120 & MP=$!; sleep 0.3
rm -rf $H/tree && mkdir -p $H/tree/scripts/ci && cp /tmp/impl/after/scripts/ci/jcv-p3-ci-runner.service $H/tree/scripts/ci/ && chmod -R a+rX $H/tree
[ -n "$CO" ] && echo "# drift" >> $H/tree/scripts/ci/jcv-p3-ci-runner.service
ARGV='["/usr/bin/setpriv","--reuid=jcvp3ci","--regid=jcvp3ci","--clear-groups","--inh-caps=-all","--ambient-caps=-all","--bounding-set=-all","--no-new-privs","--","/opt/jcv-p3-ci/runner/bin/Runner.Listener","run","--once"]'
CASE=$(python3 -c "
import json;c={'fragment':'$H/frag/jcv-p3-ci-runner.service','mainPid':$MP,'execStartEx':[['/usr/bin/setpriv',json.loads('$ARGV'),['no-setuid'],1,2,0,0,$MP,0,0]]}
$MUT
print(json.dumps(c))")
echo "$CASE" > $O/case.json
(cd $H/tree && SIM_CASE="$CASE" setpriv $(mode $JM) -- /usr/bin/python3 -I -B $H/wrapper.py /tmp/impl/budget_step.py > $O/stdout.log 2> $O/stderr.log); rc=$?
kill $MP 2>/dev/null; wait $MP 2>/dev/null
echo "$L exit=$rc $(grep -c BUDGET_STEP_PASSED $O/stdout.log) $(tail -1 $O/stderr.log | cut -c1-110)"
