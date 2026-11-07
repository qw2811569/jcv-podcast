// Shared authenticated terminal transport for the feed operator and app relay.
// Credentials and commands belong to the caller; importing this reads no files.
export async function bridgeTerminal({ base, token, pin, name, command, args,
  maxOutputBytes = 18 * 1024 * 1024 }, dependencies = {}) {
  const fetcher = dependencies.fetch || fetch
  const Socket = dependencies.WebSocket
  const login = await fetcher(base + '/dashboard/login', {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }),
  })
  const cookie = login.headers.get('set-cookie')?.split(';')[0]
  if (!cookie || ![200, 302, 303].includes(login.status)) throw Error('BRIDGE_LOGIN_FAILED')
  // Production sends a large initial snapshot unrelated to this terminal.
  const ws = new Socket(base.replace(/^https:/u, 'wss:') + '/', {
    headers: { Authorization: `Bearer ${token}`, Cookie: cookie }, maxPayload: 1024 * 1024 * 1024,
  })
  let sessionId, output = '', closed = false, oversized = false, transportError = false
  const pending = []
  function event(message) {
    // Ignore snapshots and unrelated events instead of retaining their payloads.
    if (!['terminal:data', 'session:close'].includes(message.type)) return
    if (!sessionId) { if (pending.length < 1000) pending.push(message); return }
    if (message.sessionId !== sessionId) return
    if (message.type === 'terminal:data') {
      output += message.data
      if (Buffer.byteLength(output) > maxOutputBytes) { oversized = true; output = ''; ws.close() }
    }
    if (message.type === 'session:close') closed = true
  }
  ws.on('message', raw => { try { event(JSON.parse(raw.toString())) } catch {} })
  ws.on('error', () => { transportError = true })
  ws.on('close', () => { if (!closed) transportError = true })
  const timer = setTimeout(() => ws.terminate(), 200000)
  try {
    await new Promise((resolve, reject) => {
      ws.once('open', resolve); ws.once('error', reject); ws.once('close', () => reject(Error('BRIDGE_CLOSED')))
    })
    const response = await fetcher(base + '/api/terminal/create', {
      method: 'POST', signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${token}`, Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, command, args, confirm: 'I-ACK-TERMINAL' }),
    })
    const result = await response.json()
    if (!response.ok || !result.ok || !result.sessionId) throw Error('BRIDGE_TERMINAL_UNKNOWN')
    sessionId = result.sessionId
    for (const message of pending) event(message)
    pending.length = 0
    const deadline = Date.now() + 180000
    while (!closed) {
      if (oversized || transportError || Date.now() > deadline) throw Error('BRIDGE_RESULT_UNKNOWN')
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    if (oversized || transportError) throw Error('BRIDGE_RESULT_UNKNOWN')
    return { output, sessionId, dashboardLoginStatus: login.status }
  } finally { clearTimeout(timer); ws.close() }
}
