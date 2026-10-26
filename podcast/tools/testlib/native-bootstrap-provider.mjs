import fs from 'node:fs'
import path from 'node:path'

const [packetFile, returnDir, forbidden] = process.argv.slice(2)
if (!packetFile || !returnDir || !forbidden) throw Error('PROVIDER_ARGUMENTS_REQUIRED')
let denied = false
try { fs.readFileSync(forbidden) } catch (error) { denied = error?.code === 'ERR_ACCESS_DENIED' }
if (!denied) throw Error('PROVIDER_P3_READ_NOT_DENIED')
const packet = JSON.parse(fs.readFileSync(packetFile, 'utf8'))
const read = packet.files.map(member => {
  const bytes = fs.readFileSync(path.join(path.dirname(packetFile), member.packet_path))
  return { ...member, actual_bytes: bytes.length }
})
fs.mkdirSync(returnDir, { recursive: true })
fs.writeFileSync(path.join(returnDir, 'provider-proof.json'), `${JSON.stringify({ run_id: 'local-synthetic-provider-1', denied, read }, null, 2)}\n`)
