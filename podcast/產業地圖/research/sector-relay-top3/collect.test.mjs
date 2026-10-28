import test from 'node:test'
import assert from 'node:assert/strict'
import {getPacket} from './collect.mjs'

test('安全性與重新導向回應立即停止，不重試受阻來源',async t=>{
  for(const status of [307,401,403,428]) {
    let calls=0
    t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response('',{status})})
    await assert.rejects(()=>getPacket('/nonexistent-sector-relay-source.json.gz','https://example.test/data'),new RegExp(`HTTP_${status}`))
    assert.equal(calls,1)
    t.mock.restoreAll()
  }
})
