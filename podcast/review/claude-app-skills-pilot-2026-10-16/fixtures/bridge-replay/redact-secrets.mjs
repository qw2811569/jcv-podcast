import { StringDecoder } from 'node:string_decoder'

// Line buffering prevents a token split across stdout chunks from bypassing redaction.
export function createRedactedOutput(emit, { interactive = false, knownSecrets = [] } = {}) {
  const decoder = new StringDecoder('utf8')
  let pending = ''
  let truncated = false
  let rendered = ''
  let timer
  const render = (final = false) => {
    let safe = redactSecrets(pending, { knownSecrets })
    if (interactive) {
      safe = safe
        .replace(/(['"]?[A-Z0-9_]{0,64}(?:PIN|TOKEN|API_KEY|SECRET)['"]?\s*[:=]\s*['"]*)[^\s'"`;|&()<>]*/gi, '$1<REDACTED>')
        .replace(/(\bBearer\s+)[^\s'"`;|&()<>]*/gi, '$1<REDACTED>')
        .replace(/\b(?:sk-(?:ant-|proj-|sp-)?|gh[pours]_|vercel_blob_rw_|ntn_|secret_|AIza|ya29\.|AKIA|ASIA|GOCSPX-|1\/\/0|eyJ)[^\s'"`;|&()<>]*/g, '<REDACTED>')
      for (const secret of knownSecrets.filter(Boolean)) {
        safe = safe.split(secret).join('<REDACTED>')
        if (!final) {
          for (let length = Math.min(secret.length - 1, safe.length); length > 0; length--) {
            if (safe.endsWith(secret.slice(0, length))) { safe = safe.slice(0, -length); break }
          }
        }
      }
      if (!final) {
        const markers = ['Bearer ', 'sk-', 'ghp_', 'gho_', 'ghu_', 'ghr_', 'ghs_', 'vercel_blob_rw_', 'ntn_', 'secret_', 'AIza', 'ya29.', 'AKIA', 'ASIA', 'GOCSPX-', '1//0', 'eyJ']
        for (const marker of markers) {
          for (let length = Math.min(marker.length - 1, safe.length); length > 0; length--) {
            const offset = safe.length - length
            if (safe.endsWith(marker.slice(0, length)) && (offset === 0 || !/\w/.test(safe[offset - 1]))) {
              safe = safe.slice(0, offset)
              break
            }
          }
        }
      }
    }
    if (safe.startsWith(rendered)) {
      const next = safe.slice(rendered.length)
      if (next) emit(next)
      rendered = safe
    }
    if (final) { emit(`${truncated ? ' [truncated]' : ''}\n`); rendered = '' }
  }
  const consume = text => {
    const parts = text.split('\n')
    for (let index = 0; index < parts.length; index++) {
      const part = parts[index]
      const remaining = 64 * 1024 - pending.length
      pending += part.slice(0, Math.max(0, remaining))
      if (part.length > remaining) truncated = true
      if (index < parts.length - 1) {
        render(true)
        pending = ''
        truncated = false
      }
    }
  }
  return {
    write: chunk => {
      consume(typeof chunk === 'string' ? chunk : decoder.write(chunk))
      if (interactive && !timer) {
        timer = setTimeout(() => { timer = undefined; render() }, 100)
        timer.unref?.()
      }
    },
    flush: () => {
      consume(decoder.end())
      if (timer) clearTimeout(timer)
      if (pending || truncated) render(true)
      pending = ''
      truncated = false
    },
  }
}

// JS port of scripts/redact-secrets-stream.sh for captured output.
export function redactSecrets(value, { knownSecrets = [] } = {}) {
  let text = String(value ?? '')
  for (const secret of knownSecrets.filter(Boolean)) text = text.split(secret).join('<REDACTED>')
  return text
    .replace(/(\/bot)[0-9]{6,}:[A-Za-z0-9_-]{30,}/g, '$1<REDACTED-telegram>')
    .replace(/[0-9]{6,}:[A-Za-z0-9_-]{30,}/g, '<REDACTED-telegram>')
    .replace(/(Bearer )[^\s'"`;|&()<>]{16,}/g, '$1<REDACTED>')
    .replace(/(Authorization: Bearer )[^\s'"`;|&()<>]{16,}/g, '$1<REDACTED>')
    .replace(/vercel_blob_rw_[^\s'"`;|&()<>]{16,}/g, '<REDACTED-vercel-blob>')
    .replace(/\bsk-ant-[^\s'"`;|&()<>]{16,}/g, '<REDACTED-anthropic>')
    .replace(/(ghp|gho|ghu|ghr|ghs)_[^\s'"`;|&()<>]{16,}/g, '<REDACTED-gh>')
    .replace(/(AKIA|ASIA)[A-Z0-9]{16}/g, '<REDACTED-aws>')
    .replace(/(BRIDGE[_A-Z]*TOKEN[_A-Z]*[ =:][ ]*['"]*)[^\s'"`;|&()<>]{16,}/g, '$1<REDACTED>')
    .replace(/\b(['"]?[A-Z0-9_]*PIN['"]?\s*[:=]\s*['"]*)[^\s'"`;|&()<>]{4,}/gi, '$1<REDACTED>')
    .replace(/(['"]?[A-Z0-9_]{0,64}(?:TOKEN|API_KEY|SECRET)['"]?\s*[:=]\s*['"]*)[^\s'"`;|&()<>]{16,}/g, '$1<REDACTED>')
    .replace(/\bsk-(?:proj-|sp-)?[^\s'"`;|&()<>]{16,}/g, '<REDACTED-api-key>')
    .replace(/AIza[^\s'"`;|&()<>]{16,}/g, '<REDACTED-google-api-key>')
    .replace(/(?:ntn_|secret_)[A-Za-z0-9]{40,}/g, '<REDACTED-notion>')
    .replace(/GOCSPX-[A-Za-z0-9_-]{20,}|ya29\.[A-Za-z0-9._-]{20,}|1\/\/0[A-Za-z0-9_-]{30,}/g, '<REDACTED-google-oauth>')
    .replace(/(API_KEY[ =:][ ]*['"]*)[^\s'"`;|&()<>]{16,}/g, '$1<REDACTED>')
    .replace(/(_TOKEN[ =:][ ]*['"]*)[^\s'"`;|&()<>]{16,}/g, '$1<REDACTED>')
    .replace(/(_SECRET[ =:][ ]*['"]*)[^\s'"`;|&()<>]{16,}/g, '$1<REDACTED>')
    .replace(/eyJ[^\s'"`;|&()<>]{16,}\.[^\s'"`;|&()<>]{16,}\.[^\s'"`;|&()<>]{16,}/g, '<REDACTED-jwt>')
}
