#!/bin/bash
set -euo pipefail
p3_uid=$(id -u jcvp3ci)
if ! iptables -C OUTPUT -m owner --uid-owner "$p3_uid" -j JCV_CI_WORKER 2>/dev/null; then
  iptables -A OUTPUT -m owner --uid-owner "$p3_uid" -j JCV_CI_WORKER
fi
