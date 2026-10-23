import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { checkCoworkBrief } from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-c06-owner-extra-review-20261023/podcast/tools/check-cowork-brief.mjs'
import { authorContext } from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-c06-owner-extra-review-20261023/podcast/tools/lib/podcast-author-context.mjs'
const {root}=JSON.parse(fs.readFileSync(path.join(import.meta.dirname,'normal-chain-result.json')))
assert.ok(root.startsWith('/tmp/c06-normal-chain-'))
const relative='review/ep66-recording-2026-10-23/packet/sources/formal-native/ep64/frozen-calls.json'
const file=path.join(root,relative),before=fs.readFileSync(file)
try {
  fs.appendFileSync(file,' ')
  const check=checkCoworkBrief({podcastDir:root,episodeArg:'ep66',phase:'writing'})
  assert.equal(check.ok,false)
  assert.ok(check.errors.some(s=>/drift|漂移/u.test(s)),JSON.stringify(check))
  assert.throws(()=>authorContext(root,'ep66','writing'),/manifest\/source drift/u)
  console.log('FROZEN_SOURCE_DRIFT_REJECTED',JSON.stringify(check))
} finally {fs.writeFileSync(file,before)}
