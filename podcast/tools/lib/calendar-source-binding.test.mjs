import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareCalendarSourceBinding, readCalendarSourceBinding, CalendarSourceBindingError } from './calendar-source-binding.mjs'
import { makeCalendarSourceBindingFixture } from '../testlib/calendar-source-binding-fixture.mjs'

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..')
test('C02-S2-K2-normal source creates and freshly reads an immutable binding',()=>{
  const f=makeCalendarSourceBindingFixture(repo); try {
    const clock=()=>new Date('2026-10-24T06:30:00.123Z')
    assert.equal(prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,clock}).status,'IMPORT_REQUIRED')
    const made=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true,clock})
    assert.equal(made.status,'WRITTEN'); assert.equal(made.descriptor.binding_ref.bytes,f.ref('data/calendar-source-bindings/ep68/binding.json').bytes)
    const read=readCalendarSourceBinding({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68',requiredRange:{from:'2026-11-02',through:'2026-11-06'}})
    assert.deepEqual(read.applied_exceptions,[])
    const again=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true,clock:()=>new Date('2026-10-25T00:00:00Z')})
    assert.equal(again.reused,true); assert.equal(again.bound_at,made.bound_at); assert.deepEqual(again.descriptor,made.descriptor)
  } finally { f.cleanup() }
})

test('C02-S2-K2 caller triple and deleted PIN fail critically',()=>{
  const f=makeCalendarSourceBindingFixture(repo); try {
    const made=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true,clock:()=>new Date('2026-10-24T06:30:00Z')})
    assert.throws(()=>readCalendarSourceBinding({podcastDir:f.root,bindingRef:{...made.descriptor.binding_ref,bytes:1},episode:'ep68'}),error=>error instanceof CalendarSourceBindingError&&error.critical)
    fs.unlinkSync(path.join(f.root,'data/calendar-source-bindings/ep68/pin.json'))
    assert.throws(()=>prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256}),/PIN is missing/u)
  } finally { f.cleanup() }
})
