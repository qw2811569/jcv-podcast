import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'

const fixtureRoot=fileURLToPath(new URL('./podcast/',import.meta.url))
const manifest=JSON.parse(fs.readFileSync(new URL('./manifest.json',import.meta.url)))
const pinsRaw=fs.readFileSync(new URL('../../lib/ep64-reviewed-historical-pins.json',import.meta.url))
const pins=JSON.parse(pinsRaw)
const expected={...pins.files,...pins.registration_sources}
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')

// All source reads stay under this checked-in fixture. Provenance paths are
// documentary only; neither the checkout runtime nor an external pool is read.
export function copyReviewedHistoryFixture(root,{refs=Object.keys(expected)}={}) {
 if(manifest.schema_version!=='ep64-reviewed-history-test-fixture-v1' ||
    manifest.source_pins_sha256!==sha(pinsRaw))throw Error('historical test fixture manifest differs from business pins')
 const copied=[]
 for(const ref of refs){
  const entry=manifest.files[ref],source=path.join(fixtureRoot,ref),expectedSha=expected[ref]
  if(!expectedSha || entry?.sha256!==expectedSha)throw Error(`historical test fixture has no approved pin: ${ref}`)
  const stat=fs.lstatSync(source)
  if(!stat.isFile() || stat.isSymbolicLink() || fs.realpathSync(source)!==source)throw Error(`historical test fixture is not regular: ${ref}`)
  const bytes=fs.readFileSync(source)
  if(bytes.length!==entry.bytes || sha(bytes)!==expectedSha)throw Error(`historical test fixture source SHA differs: ${ref}`)
  const target=path.join(root,ref)
  fs.mkdirSync(path.dirname(target),{recursive:true})
  fs.writeFileSync(target,bytes,{flag:'wx'})
  copied.push(ref)
 }
 return copied
}
