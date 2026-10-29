#!/bin/bash
# Candidate installer: native use requires a separately approved quiet/CAS window.
set -euo pipefail
base=/opt/jcv-p3-ci
systemctl is-active --quiet jcv-ci-control.service
# Never replace a listener or the shared P2/P3 supervisor while either lane runs.
for unit in jcv-p2-ci-runner.service jcv-p3-ci-runner.service jcv-p3-ci-runner@1.service jcv-p3-ci-runner@2.service; do
  load=$(systemctl show "$unit" -p LoadState --value)
  if [ "$load" = not-found ]; then continue; fi
  state=$(systemctl show "$unit" -p ActiveState --value)
  pid=$(systemctl show "$unit" -p MainPID --value)
  cg=$(systemctl show "$unit" -p ControlGroup --value)
  [[ "$state" = inactive || "$state" = failed ]] && [[ "$pid" = 0 ]] || exit 2
  if [ -n "$cg" ] && [[ ! -f "/sys/fs/cgroup$cg/cgroup.procs" || -n "$(cat "/sys/fs/cgroup$cg/cgroup.procs")" ]]; then exit 2; fi
done
# A quiet legacy unit alone does not prove its credentials were cleaned.
for name in .runner .credentials .credentials_rsaparams .env .path; do
  [[ ! -e "$base/runner/$name" && ! -L "$base/runner/$name" ]] || exit 2
done
if ! id jcvp3ci >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir /srv/jcv-p3-ci/job/home --shell /usr/sbin/nologin jcvp3ci
fi
install -d -m 0750 -o root -g jcvp3ci /srv/jcv-p3-ci /srv/jcv-p3-ci/slots /var/lib/jcv-p3-ci
install -d -m 0755 -o root -g root "$base/slots"
for slot in 1 2; do
  install -d -m 0750 -o root -g jcvp3ci "/srv/jcv-p3-ci/slots/$slot" "/var/lib/jcv-p3-ci/slots/$slot"
  install -d -m 0755 -o root -g root "$base/slots/$slot" "$base/slots/$slot/runner"
  runner="$base/slots/$slot/runner"
  if [ ! -f "$runner/bin/Runner.Listener" ]; then
    printf '%s  /opt/jcv-ci/runner.tar.gz\n' af4b794c1bc41d73d40535e3fe092a39f9679cd8d965954c2aca25a05ca41d32 | sha256sum -c -
    tar --no-same-owner -xzf /opt/jcv-ci/runner.tar.gz -C "$runner"
  fi
  if [ -d "$runner/_diag" ] && [ ! -L "$runner/_diag" ]; then rmdir "$runner/_diag"; fi
  if [ ! -L "$runner/_diag" ]; then ln -s "/srv/jcv-p3-ci/slots/$slot/job/diag" "$runner/_diag"; fi
done
install -m 0644 "$base/jcv-p3-ci-runner@.service" "$base/jcv-p3-ci-control.service" "$base/jcv-p3-ci-network.service" /etc/systemd/system/
# No saved-network rewrite, UID addition, slice change, or peer-unit change.
systemctl daemon-reload
systemctl enable jcv-p3-ci-network.service jcv-p3-ci-control.service
systemctl start jcv-p3-ci-network.service
systemctl restart jcv-p3-ci-control.service
