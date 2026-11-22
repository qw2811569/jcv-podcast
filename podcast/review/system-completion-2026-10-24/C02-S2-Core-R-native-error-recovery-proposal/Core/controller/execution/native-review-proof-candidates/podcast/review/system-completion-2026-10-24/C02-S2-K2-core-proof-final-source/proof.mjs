import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'

const root = path.resolve(process.argv[2] ?? '')
assert.ok(process.argv[2], 'proof-view root is required')
const helperPath = path.join(root, 'podcast/tools/lib/calendar-source-binding.mjs')
const fixturePath = path.join(root, 'podcast/tools/testlib/calendar-source-binding-fixture.mjs')
for (const file of [helperPath, fixturePath]) {
  const stat = fs.lstatSync(file)
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1, `${file} must be a regular independent copy`)
}
const helper = await import(pathToFileURL(helperPath))
const fixtureModule = await import(pathToFileURL(fixturePath))
const fixture = fixtureModule.makeCalendarSourceBindingFixture(root)
const digest = raw => createHash('sha256').update(raw).digest('hex')
const pin = file => { const raw=fs.readFileSync(file); return {bytes:raw.length,sha256:digest(raw)} }
const bank = () => fixtureModule.pinCalendarBindingBank(fixture)
const zero = bank()
let check, made, handle, failure
try {
  check = helper.prepareCalendarSourceBinding({podcastDir:fixture.root,requestPath:fixture.requestPath,expectedSha256:fixture.expectedSha256,write:false})
  assert.equal(check.status, 'IMPORT_REQUIRED')
  assert.deepEqual(bank(), zero)
  made = helper.prepareCalendarSourceBinding({podcastDir:fixture.root,requestPath:fixture.requestPath,expectedSha256:fixture.expectedSha256,write:true,clock:()=>new Date('2026-10-24T06:30:00Z')})
  handle = helper.readCalendarSourceBinding({podcastDir:fixture.root,bindingRef:made.descriptor.binding_ref,episode:'ep68'})
  assert.equal(handle.data.annual_view.market, 'TWSE')

  // A malformed, caller-resealed TPEx body must still be rejected by the raw
  // independent-admission gate before any JSON parser can classify it.
  const negativeFixture=fixtureModule.makeCalendarSourceBindingFixture(root)
  const rel=negativeFixture.request.inputs.tpex_raw.path, file=path.join(negativeFixture.root,rel)
  fs.writeFileSync(file, '{')
  negativeFixture.request.inputs.tpex_raw={path:rel,...pin(file)}
  fixtureModule.putCalendarBindingJSON(negativeFixture,negativeFixture.requestPath,negativeFixture.request)
  const expectedSha256=negativeFixture.ref(negativeFixture.requestPath).sha256
  try { helper.prepareCalendarSourceBinding({podcastDir:negativeFixture.root,requestPath:negativeFixture.requestPath,expectedSha256}) }
  catch (error) { failure=error }
  assert.equal(failure?.code, 'SOURCE_ADMISSION_INVALID')
  assert.equal(failure?.critical, true)
  negativeFixture.cleanup()
  process.stdout.write(`${JSON.stringify({schema:'c02-s2-k2-core-helper-proof/v1',status:'PASS',runtime:{execPath:process.execPath,version:process.version,pid:process.pid,cwd:process.cwd()},normal:{check,made,binding_ref:handle.binding_ref},negative:{actual:{name:failure.name,message:failure.message,code:failure.code,critical:failure.critical},request_ref:fixture.ref(fixture.requestPath)},source:{helper:pin(helperPath),fixture:pin(fixturePath)}})}\n`)
} finally { fixture.cleanup() }
