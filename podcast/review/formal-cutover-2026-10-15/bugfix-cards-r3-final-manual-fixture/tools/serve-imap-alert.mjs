#!/usr/bin/env node
// P3 帳號持有 credentials；P4 以另一帳號連接群組可用的 Unix socket。
// 不提供 TCP、不替 caller 讀檔、不接受 env/root/transport override。
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkImapAlert, sendImapAlert } from './send-imap-alert.mjs'
import { MAX_RPC_BYTES } from './lib/imap-alert-client.mjs'

const THIS_FILE = fileURLToPath(import.meta.url)
const fail = () => ({ status: 'error', error: 'REQUEST_INVALID' })
function validRequest(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) return false
  const keys = Object.keys(request)
  if (request.action === 'check') return keys.length === 1
  return ['send', 'dry_run'].includes(request.action) && keys.length === 3 &&
    keys.every(key => ['action', 'event_id', 'text'].includes(key)) &&
    typeof request.event_id === 'string' && typeof request.text === 'string'
}

export async function startImapAlertBroker({ socketFile, ...senderOptions } = {}) {
  if (typeof socketFile !== 'string' || !path.isAbsolute(socketFile)) throw Error('SOCKET_INVALID')
  // 不搶占既有 socket，不刪失效 socket，交 operator 判斷。
  try { fs.lstatSync(socketFile); throw Error('SOCKET_EXISTS') } catch (error) { if (error.code !== 'ENOENT') throw Error('SOCKET_UNAVAILABLE') }
  let ready = false, pending = 0
  let queue = Promise.resolve()
  const connections = new Set()
  const server = net.createServer(socket => {
    socket.on('error', () => {})
    if (!ready || connections.size >= 16) { socket.destroy(); return }
    connections.add(socket)
    socket.on('close', () => connections.delete(socket))
    socket.setTimeout(15_000, () => socket.destroy())
    const chunks = []
    let size = 0, consumed = false
    const reply = result => { if (!socket.destroyed) socket.end(JSON.stringify(result) + '\n') }
    socket.on('data', chunk => {
      if (consumed) return
      size += chunk.length
      if (size > MAX_RPC_BYTES) { consumed = true; reply(fail()); return }
      chunks.push(chunk)
      const bytes = Buffer.concat(chunks)
      const newline = bytes.indexOf(10)
      if (newline < 0) return
      consumed = true
      socket.pause()
      let request
      try {
        if (newline !== bytes.length - 1) throw Error('REQUEST_INVALID')
        request = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, newline)))
      } catch { reply(fail()); return }
      if (!validRequest(request)) { reply(fail()); return }
      if (pending >= 4) { reply({ status: 'error', error: 'BROKER_BUSY' }); return }
      pending++
      queue = queue.then(async () => {
        // client 已離線的排隊請求不送；送出中離線仍由認領帳本防重複。
        if (socket.destroyed) return
        const result = request.action === 'check' ? checkImapAlert(senderOptions)
          : await sendImapAlert({ ...senderOptions, eventId: request.event_id, text: request.text, dryRun: request.action === 'dry_run' })
        reply(result)
      }).catch(() => reply({ status: 'error', error: 'STATE_INVALID' })).finally(() => { pending-- })
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', () => reject(Error('SOCKET_UNAVAILABLE')))
    server.listen(socketFile, () => {
      try { fs.chmodSync(socketFile, 0o660); ready = true; resolve() }
      catch { server.close(); reject(Error('SOCKET_UNAVAILABLE')) }
    })
  })
  server.on('error', () => {})
  const ownedSocket = fs.lstatSync(socketFile)
  let closed = false
  return {
    async close() {
      if (closed) return
      closed = true
      ready = false
      await queue
      for (const socket of connections) socket.destroy()
      // Node 正常 close 自行清 socket；只有仍為原 inode 時才可清除。
      await new Promise(resolve => server.close(resolve))
      try {
        const stat = fs.lstatSync(socketFile)
        if (stat.dev === ownedSocket.dev && stat.ino === ownedSocket.ino) fs.unlinkSync(socketFile)
      } catch {}
    },
  }
}

const invokedDirectly = (() => { try { return Boolean(process.argv[1]) && fs.realpathSync(process.argv[1]) === THIS_FILE } catch { return false } })()
if (invokedDirectly) {
  const args = process.argv.slice(2)
  try {
    if (args.length !== 2 || args[0] !== '--socket-file') throw Error('ARGUMENT_INVALID')
    const broker = await startImapAlertBroker({ socketFile: args[1] })
    console.log(JSON.stringify({ status: 'ready', semantics: 'local_socket_only' }))
    const close = async () => { await broker.close(); process.exitCode = 0 }
    process.once('SIGINT', close)
    process.once('SIGTERM', close)
  } catch {
    console.log(JSON.stringify({ status: 'error', error: 'BROKER_START_FAILED' }))
    process.exitCode = 2
  }
}
