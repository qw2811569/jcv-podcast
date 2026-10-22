#!/bin/bash
# run.sh <label> <tree> <uid> <gid> <groups-mode: inherit|clear>
L=$1; T=/srv/obs/$2; U=$3; G=$4; M=$5; O=/srv/obs/out/$L; mkdir -p $O
H=$(getent passwd $U | cut -d: -f6)
if [ $M = clear ]; then GR=--clear-groups; else GR=--groups=$G; fi
ARGV="setpriv --reuid=$U --regid=$G $GR --reset-env /usr/bin/env HOME=$H PATH=/usr/bin:/bin /usr/bin/python3 -I -B scripts/friday-operator/test_native_owner_observer.py"
echo "$ARGV" > $O/argv.txt
(cd $T && setpriv --reuid=$U --regid=$G $GR --reset-env /usr/bin/env HOME=$H PATH=/usr/bin:/bin /usr/bin/python3 -I -B -c 'import os,pwd;a=pwd.getpwuid(os.getuid());print("uid",os.getuid(),"euid",os.geteuid(),"gid",os.getgid(),"groups",os.getgroups(),"pw_dir",a.pw_dir,"real",os.path.realpath(a.pw_dir),"home_uid",os.stat(a.pw_dir).st_uid)') > $O/identity.txt
s=$(date +%s.%N); (cd $T && $ARGV > $O/stdout.log 2> $O/stderr.log); rc=$?; e=$(date +%s.%N)
echo "exit=$rc elapsed=$(echo "$e-$s"|bc)" > $O/result.txt
sha256sum $T/scripts/friday-operator/test_native_owner_observer.py $T/scripts/friday-operator/native_systemd.py > $O/source.sha
echo "$L: $(cat $O/result.txt) | $(tail -1 $O/stdout.log) | $(grep -E '^(Ran|OK|FAILED)' $O/stderr.log | tr '\n' ' ')"
