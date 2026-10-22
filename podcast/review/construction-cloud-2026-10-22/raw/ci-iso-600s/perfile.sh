#!/bin/bash
# Serial per-file timing of isolated group 1 (no workspace keys), mimicking isolatedEnvironment.
cd /tmp/ci6
T=$(mktemp -d); mkdir -p $T/home $T/guard; for c in claude codex gemini; do printf '#!/bin/sh\nexit 127\n' > $T/guard/$c; chmod 555 $T/guard/$c; done
NODEDIR=$(dirname $(command -v node))
while read f; do
  s=$(date +%s.%N)
  env -i PATH=$T/guard:$NODEDIR:/usr/bin:/bin HOME=$T/home PODCAST_DISABLE_DESKTOP_ALERT=1 PODCAST_DISABLE_TELEGRAM_ALERT=1 PLAYWRIGHT_BROWSERS_PATH=0 \
    timeout 400 node --test "$f" > /tmp/ci6raw/out-$(echo $f | tr / _).log 2>&1; rc=$?
  e=$(date +%s.%N)
  printf '%s\t%s\t%.1f\n' "$rc" "$f" "$(echo "$e - $s" | bc)" >> /tmp/ci6raw/perfile.tsv
done < ${1:-g1.txt}
rm -rf $T
