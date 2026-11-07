import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { createRequire } from 'node:module'
import { callBridge, remoteSource } from './postrecord-relay-bridge.mjs'
const require = createRequire(import.meta.url)
const { WebSocket, WebSocketServer } = require('ws')
const env={AGENT_BRIDGE_REMOTE_URL:'https://formal.invalid',AGENT_BRIDGE_REMOTE_TOKEN:'FAKE_TOKEN',AGENT_BRIDGE_REMOTE_PIN:'FAKE_PIN'}
function fixture(witness=true) {
  const calls=[]
  let socket
  class FakeSocket extends EventEmitter {
    constructor() { super();socket=this;setImmediate(()=>this.emit('open')) }
    close() {}
    terminate() { this.emit('close') }
  }
  const fetch=async(url,init)=>{
    calls.push({url,body:JSON.parse(init.body)})
    if (url.endsWith('/dashboard/login')) return {status:200,headers:new Headers({'set-cookie':'session=FAKE_COOKIE'})}
    setImmediate(()=>{
      socket.emit('message',Buffer.from(JSON.stringify({type:'terminal:data',sessionId:'fake-session',
        data:JSON.stringify({jobs:[]})+'\n'+(witness?'__P3_EXCHANGE_COMPLETE__\n':'')})))
      socket.emit('message',Buffer.from(JSON.stringify({type:'session:close',sessionId:'fake-session'})))
    })
    return {ok:true,json:async()=>({ok:true,sessionId:'fake-session'})}
  }
  return {calls,deps:{WebSocket:FakeSocket,fetch,lookup:async()=>[{address:'34.80.207.76'}]}}
}
test('fake Bridge exercises authenticated terminal and explicit completion witness',async()=>{
  const f=fixture()
  assert.deepEqual(await callBridge({action:'list'},env,f.deps),{jobs:[]})
  const terminal=f.calls[1].body
  assert.equal(terminal.command,'/usr/bin/python3')
  assert.equal(terminal.confirm,'I-ACK-TERMINAL')
  assert.match(terminal.args[1],/postrecord-correction-inbox\.py/u)
  assert.ok(!terminal.args[1].includes('FAKE_'))
  assert.ok(!terminal.args[1].includes('sudo'))
})
test('closed terminal without witness is unknown, never accepted as empty list',async()=>{
  const f=fixture(false)
  await assert.rejects(callBridge({action:'list'},env,f.deps),/BRIDGE_NO_WITNESS/u)
  assert.equal(f.calls.length,2)
})
test('unverified target rejects before login or terminal',async()=>{
  const f=fixture();f.deps.lookup=async()=>[{address:'127.0.0.1'}]
  await assert.rejects(callBridge({action:'list'},env,f.deps),/BRIDGE_TARGET_IP/u)
  assert.equal(f.calls.length,0)
})
test('source has only fixed exchange endpoint, no caller-selected code or path',()=>{
  const source=remoteSource({action:'deliver',episode:'ep99',base64:'e30='})
  assert.match(source,/m\.verify_host\(\)/u)
  assert.match(source,/m\.exchange\(m\.ROOT,/u)
  assert.throws(()=>remoteSource({action:'exec'}),/EXCHANGE_ACTION/u)
})
test('relay receives a real snapshot over 115 MB through the shared feed transport', {timeout:30000}, async()=>{
  const initial=JSON.stringify({type:'sessions:snapshot',data:'x'.repeat(116*1024*1024)})
  assert.ok(Buffer.byteLength(initial)>115558439)
  const server=new WebSocketServer({host:'127.0.0.1',port:0})
  await new Promise(resolve=>server.once('listening',resolve))
  const local=`ws://127.0.0.1:${server.address().port}`
  server.on('connection',socket=>{
    socket.on('error',()=>{})
    socket.send(initial,error=>{
      if(error || socket.readyState!==WebSocket.OPEN) return
      socket.send(JSON.stringify({type:'terminal:data',sessionId:'large-test',data:'{"jobs":[]}\n__P3_EXCHANGE_COMPLETE__\n'}))
      socket.send(JSON.stringify({type:'session:close',sessionId:'large-test'}))
    })
  })
  let options
  class LocalSocket extends WebSocket {
    constructor(_url,supplied) { super(local,supplied);options=supplied }
  }
  try {
    const result=await callBridge({action:'list'},env,{
      WebSocket:LocalSocket,lookup:async()=>[{address:'34.80.207.76'}],
      fetch:async url=>url.endsWith('/dashboard/login')
        ? {status:200,headers:new Headers({'set-cookie':'session=FAKE_COOKIE'})}
        : {ok:true,json:async()=>({ok:true,sessionId:'large-test'})},
    })
    assert.deepEqual(result,{jobs:[]})
    assert.equal(options.maxPayload,1024*1024*1024)
  } finally {
    for(const socket of server.clients) socket.terminate()
    await new Promise(resolve=>server.close(resolve))
  }
})
