#!/bin/bash
# Called by the existing root bootstrap, after the P1 bootstrap has completed.
set -euo pipefail
base=/opt/jcv-p3-ci
systemctl is-active --quiet jcv-ci-control.service
if ! id jcvp3ci >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir /srv/jcv-p3-ci/job/home --shell /usr/sbin/nologin jcvp3ci
fi
install -d -m 0750 -o root -g jcvp3ci /srv/jcv-p3-ci /var/lib/jcv-p3-ci
install -d -m 0755 "$base/runner"
# The trusted, checksum-verified archive is shared; no P1 mutable work/cache/config.
if [ ! -f "$base/runner/bin/Runner.Listener" ]; then
  printf '%s  /opt/jcv-ci/runner.tar.gz\n' af4b794c1bc41d73d40535e3fe092a39f9679cd8d965954c2aca25a05ca41d32 | sha256sum -c -
  tar --no-same-owner -xzf /opt/jcv-ci/runner.tar.gz -C "$base/runner"
fi
if [ -d "$base/runner/_diag" ] && [ ! -L "$base/runner/_diag" ]; then rmdir "$base/runner/_diag"; fi
if [ ! -L "$base/runner/_diag" ]; then ln -s /srv/jcv-p3-ci/job/diag "$base/runner/_diag"; fi
install -m 0644 "$base"/jcv-p3-ci-*.service /etc/systemd/system/
# P3 owns its restore unit; remove only the old P3 jump from the shared saved file.
python3 -I - <<'P3_RULE_MIGRATION'
import pathlib,pwd
path=pathlib.Path('/etc/iptables/jcv-ci.rules')
uid=pwd.getpwnam('jcvp3ci').pw_uid
owned='-A OUTPUT -m owner --uid-owner '+str(uid)+' -j JCV_CI_WORKER'
original=path.read_text()
lines=original.splitlines(keepends=True)
next_text=''.join(line for line in lines if line.strip()!=owned)
if next_text!=original:path.write_text(next_text)
P3_RULE_MIGRATION
systemctl daemon-reload
systemctl enable jcv-p3-ci-network.service jcv-p3-ci-control.service
systemctl restart jcv-p3-ci-network.service
systemctl restart jcv-p3-ci-control.service
