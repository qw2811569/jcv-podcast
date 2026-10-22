#!/bin/bash
cd /tmp/w
echo "uid=$(id -u) gid=$(id -g) node=$(node --version) affinity=$(taskset -c 0,1 node -e 'console.log(require("os").availableParallelism())')" > /tmp/w-run.meta
s=$(date +%s.%N); date -u +%FT%T.%NZ >> /tmp/w-run.meta
taskset -c 0,1 node podcast/tools/test-isolated-runtime.mjs > /tmp/w-run.log 2> /tmp/w-run.err; rc=$?
e=$(date +%s.%N); date -u +%FT%T.%NZ >> /tmp/w-run.meta
echo "exit=$rc elapsed=$(echo "$e-$s"|bc)" >> /tmp/w-run.meta
sha256sum podcast/tools/test-isolated-runtime.mjs podcast/tools/test-isolated-runtime.test.mjs package.json > /tmp/w-after-run.sha
