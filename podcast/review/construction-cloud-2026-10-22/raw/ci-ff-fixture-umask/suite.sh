#!/bin/bash
# suite.sh <label> <outer-umask> <body-file>   (body = exact workflow run body)
L=$1; UM=$2; BODY=$3; O=/tmp/um/out/$L; mkdir -p $O; NODEDIR=$(dirname $(command -v node))
cp $BODY $O/body.sh
FLAGS="--reuid=1001 --regid=1002 --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs"
echo "setpriv $FLAGS --reset-env /usr/bin/env HOME=/srv/um-home PATH=$NODEDIR:/usr/bin:/bin /bin/bash -c 'umask $UM; exec /bin/bash -e body.sh'" > $O/argv.txt
s=$(date +%s.%N)
(cd /tmp/um/after && umask $UM && setpriv $FLAGS --reset-env /usr/bin/env HOME=/srv/um-home PATH=$NODEDIR:/usr/bin:/bin /bin/bash -c "umask $UM; grep -E '^(Uid|Gid|Groups|Cap(Inh|Prm|Eff|Bnd|Amb)|NoNewPrivs|Umask)' /proc/self/status; node --version; exec /bin/bash -e $O/body.sh" > $O/combined.log 2>&1); rc=$?
e=$(date +%s.%N); echo "exit=$rc elapsed=$(echo "$e-$s"|bc)" > $O/result.txt
echo "$L $(cat $O/result.txt) | $(grep -E '^Ran |^OK|^FAILED' $O/combined.log | tr '\n' ' ')"
