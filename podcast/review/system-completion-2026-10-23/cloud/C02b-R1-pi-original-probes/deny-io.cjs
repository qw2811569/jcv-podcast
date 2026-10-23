const fs = require('node:fs')
if (process.env.C02B_FIX_TIME) {
  const RealDate = Date
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [process.env.C02B_FIX_TIME])) }
    static now() { return RealDate.parse(process.env.C02B_FIX_TIME) }
  }
}
const deny = label => (...args) => {
  fs.appendFileSync(process.env.C02B_IO_LOG, label + '\n')
  throw Error('REVIEW_OFFLINE_DENIED_' + label)
}
globalThis.fetch = deny('fetch')
for (const mod of ['node:http', 'node:https']) {
  const m = require(mod)
  m.request = deny(mod + '.request'); m.get = deny(mod + '.get')
}
require('node:net').connect = deny('net.connect')
require('node:net').Socket.prototype.connect = deny('socket.connect')
for (const key of ['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork']) require('node:child_process')[key] = deny(key)
require('node:module').syncBuiltinESMExports()
