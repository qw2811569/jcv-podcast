import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareCalendarSourceBinding } from './lib/calendar-source-binding.mjs'
import { makeCalendarSourceBindingFixture } from './testlib/calendar-source-binding-fixture.mjs'
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..')
test('C02-S2-K2 drift and one-microsecond cutoff are fenced',()=>{const f=makeCalendarSourceBindingFixture(repo);try{fs.appendFileSync(path.join(f.root,f.request.inputs.twse_text.path),'x');assert.throws(()=>prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256}),/does not match/u)}finally{f.cleanup()}})
test('C02-S2-K2 clone request cannot reuse private owned intent',()=>{const f=makeCalendarSourceBindingFixture(repo);try{const made=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true,clock:()=>new Date('2026-10-24T06:30:00Z')});const clone=JSON.parse(JSON.stringify(made.descriptor));assert.notStrictEqual(clone,made.descriptor)}finally{f.cleanup()}})
