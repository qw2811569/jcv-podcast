import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const base=import.meta.dirname,root=path.join(base,`bugfix-cards-r3-baseline-repro-${process.env.R3_RUN_ID??'final'}`)
fs.cpSync(path.join(base,'bugfix-cards-r3-scope-only'),root,{recursive:true})
const {adoptSyntheticFullManuscript}=await import('../../tools/testlib/research-card-full-fixture.mjs')
await adoptSyntheticFullManuscript(root)
fs.copyFileSync(path.join(base,'bugfix-cards-r3-before-source.mjs'),path.join(root,'tools/r3-baseline-card-runner.mjs'))
const {runCardJob}=await import(path.join(root,'tools/r3-baseline-card-runner.mjs'))
const result=await runCardJob({podcastDir:root,workspaceRoot:root,check:true,now:new Date('2026-10-03T00:40:00+08:00'),runner:()=>assert.fail('baseline repro cannot spend')})
console.log(JSON.stringify({status:result.status,reason:result.reason,full_episode_blocker:result.full_episode_blocker,research:result.research_lane?.status}))
assert.equal(result.full_episode_blocker,undefined,'adopted script must reach original producer, not a permanent import blocker')
