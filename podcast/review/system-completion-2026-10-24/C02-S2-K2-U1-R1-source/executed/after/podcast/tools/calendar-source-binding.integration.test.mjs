import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { makeCalendarSourceBindingFixture } from './testlib/calendar-source-binding-fixture.mjs'
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..')
test('C02-S2-K2 explicit CLI check/write stays source-only',()=>{const f=makeCalendarSourceBindingFixture(repo);try{const cli=path.join(repo,'podcast/tools/prepare-research-mainline-calendar.mjs');const args=['--source-binding-request',f.requestPath,'--expected-sha256',f.expectedSha256,'--podcast-root',f.root];const check=spawnSync(process.execPath,[cli,...args,'--check'],{encoding:'utf8'});assert.equal(check.status,0,check.stderr);assert.equal(JSON.parse(check.stdout).status,'IMPORT_REQUIRED');const write=spawnSync(process.execPath,[cli,...args,'--write'],{encoding:'utf8'});assert.equal(write.status,0,write.stderr);assert.equal(JSON.parse(write.stdout).status,'WRITTEN')}finally{f.cleanup()}})
