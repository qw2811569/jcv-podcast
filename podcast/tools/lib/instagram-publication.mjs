import { sha256 as sha } from './sha256.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { parseResearchMainlineTradingCalendar, isResearchMainlineTradingDay } from './research-mainline-strategy.mjs'
import { resolvePinnedPython } from './pinned-python.mjs'

// One JS authority for accepted IG post URLs. Reject raw delimiters before parsing.
export const IG_POST_URL = /^https:\/\/www\.instagram\.com\/(?:jiucaivoice\/)?p\/([A-Za-z0-9_-]+)\/$/u
export const publicationDigest = value => createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex')
function requireThat(ok, message) { if (!ok) throw new Error(message) }
export function igShortcode(url) {
  requireThat(typeof url === 'string' && !/[?#;]/u.test(url), 'IG URL 不得含 params/query/fragment')
  const match = IG_POST_URL.exec(url)
  requireThat(match, '須為 @jiucaivoice Instagram /p/<shortcode>/ URL')
  return match[1]
}
export function assertPublicationNotBeforeData(snapshot, postedAt) {
  const cutoff = Date.parse(`${snapshot.selection_week_end}T23:59:59+08:00`)
  requireThat(Number.isFinite(cutoff) && Date.parse(postedAt) > cutoff, '貼文 taken_at 不得早於資料截至日 selection_week_end 台北 23:59:59')
}

// Look at canonical snapshots, owner confirmations and runtime history; neither an old lane nor a
// partial publication transaction may lend its shortcode to another episode.
export function assertUniquePublicationShortcode(root, episode, url) {
  const shortcode = igShortcode(url)
  const gaps = []
  const normalizeOwner = owner => {
    const match = /^(?:ep)?([1-9]\d*)$/iu.exec(String(owner ?? ''))
    return match ? `ep${match[1]}` : null
  }
  const currentEpisode = normalizeOwner(episode)
  function rawBinding(relative, owner, raw, reason, value) {
    const hit = raw.includes(Buffer.from(shortcode))
    const owners = []
    // For history, locate each literal hit in its parsed row, preserving that row's owner.
    function locate(item, inherited) {
      if (Array.isArray(item)) { item.forEach(child => locate(child, inherited)); return }
      if (item && typeof item === 'object') {
        const current = item.episode === undefined ? inherited : normalizeOwner(item.episode)
        for (const [key, child] of Object.entries(item)) {
          if (key.includes(shortcode)) owners.push(current)
          locate(child, current)
        }
      } else if (typeof item === 'string' && item.includes(shortcode)) owners.push(inherited)
    }
    if (hit) {
      if (owner !== null) {
        owners.push(/^ep[1-9]\d*$/u.test(owner) ? owner : null)
        // Every declaration constrains directory ownership, including aliases, duplicates
        // and nested keys in parseable JSON. History retains its per-hit row ownership.
        const text = raw.toString('utf8')
        const strings = [...text.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/gu)]
        const decode = token => token.startsWith("'") ? token.slice(1, -1) : JSON.parse(token)
        const addDeclaration = suffix => {
          const declaration = /^\s*:\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^,}\]\r\n]*)/u.exec(suffix)
          if (!declaration) return
          let declared
          try { declared = decode(declaration[1]) } catch { /* Unknown owner, never directory proof. */ }
          owners.push(typeof declared === 'string' || typeof declared === 'number' ? normalizeOwner(declared) : null)
        }
        for (const key of strings) {
          let name
          try { name = decode(key[0]) } catch { continue }
          if (['episode', 'episode_label', 'ep'].includes(name.toLowerCase())) addDeclaration(text.slice(key.index + key[0].length))
        }
        if (reason && value === undefined) {
          // Broken quotes can shift the token pairs. Also scan literal object keys,
          // without treating escaped keys or declarations inside intact values as keys.
          const mentions = strings.filter(token => /[:[,]\s*$/u.test(text.slice(0, token.index)))
          for (const key of text.matchAll(/(?<![\\\w])(?:"(?:episode|episode_label|ep)"|'(?:episode|episode_label|ep)'|(?:episode|episode_label|ep)\b)\s*(?=:)/giu)) {
            const suffix = text.slice(key.index + key[0].length)
            const mention = mentions.find(token => key.index > token.index && key.index < token.index + token[0].length - 1)
            const declaredValue = /^\s*:\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:EP)?[1-9]\d*)/iu.exec(suffix)
            const valueInsideMention = mention && declaredValue
              && key.index + key[0].length + declaredValue[0].length < mention.index + mention[0].length - 1
            const declarationLike = /^\s*:\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:EP)?[1-9]\d*)\s*(?=(?:,\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[A-Za-z_$][\w$]*)\s*:|[}\]]|$)|[}\]]|$)/iu.test(suffix)
            if (mention && (valueInsideMention || !declarationLike)) continue
            addDeclaration(suffix)
          }
        }
      } else if (value !== undefined) locate(value, null)
    }
    const sameEpisode = hit && owners.length > 0 && owners.every(item => item === currentEpisode)
    const gap = { episode: owner, path: relative, reason, bytes: raw.length, raw_sha256: sha(raw),
      shortcode_hit: hit, same_episode: sameEpisode }
    if (hit && !sameEpisode) {
      const error = new Error(`RAW_SHORTCODE_HIT: shortcode ${shortcode} 已登記於別集或無法辨識集號的原件 ${relative}`)
      error.code = 'IG_BINDING_RAW_SHORTCODE_HIT'
      error.bindingGap = gap
      throw error
    }
    if (reason) gaps.push(gap)
  }
  function readBinding(file, owner, parseFailure = null, invalidValueReason = null) {
    const relative = path.relative(root, file)
    let raw
    try {
      if (!fs.lstatSync(file).isFile()) throw new Error('not_regular_file')
      raw = fs.readFileSync(file)
    } catch (error) {
      gaps.push({ episode: owner, path: relative, reason: `read_error: ${error.code ?? error.message}`,
        bytes: null, raw_sha256: null, shortcode_hit: null })
      return
    }
    let value, reason = null
    try { value = JSON.parse(raw.toString('utf8')) }
    catch { reason = parseFailure ?? (owner === null ? 'history 無法解析' : 'publication-confirmations 無法解析') }
    if (value !== undefined && invalidValueReason) reason = invalidValueReason
    rawBinding(relative, owner, raw, reason, value)
    if (value !== undefined) walk(value, owner)
  }
  function walk(value, owner) {
    if (Array.isArray(value)) { value.forEach(item => walk(item, owner)); return }
    if (value && typeof value === 'object') {
      const current = value.episode ?? owner
      for (const child of Object.values(value)) walk(child, current)
      return
    }
    if (typeof value !== 'string') return
    let found
    if (value.includes('/publication-evidence/')) {
      const parts = value.split('/')
      if (parts[1] === 'publication-evidence') { owner = parts[0]; found = parts[2] }
    } else {
      try {
        const parsed = new URL(value)
        found = igShortcode(`https://www.instagram.com${parsed.pathname.endsWith('/') ? parsed.pathname : parsed.pathname + '/'}`)
        if (parsed.protocol !== 'https:' || !['www.instagram.com', 'instagram.com'].includes(parsed.host)) found = null
      } catch { return }
    }
    requireThat(found !== shortcode || normalizeOwner(owner) === currentEpisode,
      `shortcode ${shortcode} 已登記於別集或無法辨識集號的 history／published_versions`)
  }
  function scanConfirmations(confirmations, owner) {
    let filenames
    try {
      if (!fs.lstatSync(confirmations).isDirectory()) throw new Error('not_regular_directory')
      filenames = fs.readdirSync(confirmations)
    } catch (error) {
      gaps.push({ episode: owner, path: path.relative(root, confirmations),
        reason: `directory_read_error: ${error.code ?? error.message}`, bytes: null, raw_sha256: null, shortcode_hit: null })
      return
    }
    for (const filename of filenames) {
      const file = path.join(confirmations, filename)
      let directory = false
      try { directory = fs.lstatSync(file).isDirectory() } catch { /* readBinding records the read gap. */ }
      if (directory) scanConfirmations(file, owner)
      else readBinding(file, owner)
    }
  }
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const name = entry.name
    if (entry.isSymbolicLink()) {
      if (/^ep/iu.test(name)) {
        gaps.push({ episode: name, path: name, reason: 'episode_directory_symlink',
          bytes: null, raw_sha256: null, shortcode_hit: null })
        const error = new Error(`IG_BINDING_SCAN_GAP: episode directory ${name} is a symbolic link`)
        error.code = 'IG_BINDING_SCAN_GAP'
        throw error
      }
      continue
    }
    if (!entry.isDirectory()) continue
    const file = path.join(root, name, 'published-calls.json')
    const confirmations = path.join(root, name, 'publication-confirmations')
    // Non-episode infrastructure (tools/data) is not an episode directory. Any
    // ep-like or binding-bearing directory must have a canonical name to lend ownership.
    if (!/^ep[1-9]\d*$/u.test(name)) {
      if (!/^ep/iu.test(name) && !fs.existsSync(file) && !fs.existsSync(confirmations)) continue
      gaps.push({ episode: name, path: name, reason: 'invalid_episode_directory',
        bytes: null, raw_sha256: null, shortcode_hit: null })
    }
    if (fs.existsSync(file)) {
      let snapshot
      try { snapshot = JSON.parse(fs.readFileSync(file)) }
      catch (error) {
        if (/^ep[1-9]\d*$/u.test(name)) throw error
        readBinding(file, null, 'published-calls 無法解析')
      }
      if (snapshot !== undefined) {
        const canonical = /^ep[1-9]\d*$/u.test(name)
        if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)
          || !Array.isArray(snapshot.published_versions)) {
          if (canonical) throw new Error(`published-calls 結構無效：${name}`)
          readBinding(file, null, null, 'published-calls 結構無效')
        } else {
          walk(snapshot.published_versions, canonical ? name : null)
        }
      }
    }
    if (fs.existsSync(confirmations)) scanConfirmations(confirmations, name)
  }
  const history = path.join(root, 'tools/biaotai-history.json')
  if (fs.existsSync(history)) readBinding(history, null)
  return { gaps }
}

export function verifyContentReceipt(podcastDir, snapshot, url, file, bundleDirectory = null) {
  const shortcode = igShortcode(url)
  const binding = assertUniquePublicationShortcode(podcastDir, snapshot.episode, url)
  requireThat(typeof file === 'string' && file && !file.startsWith('--'), '必須帶 --content-receipt <path>')
  const receiptFile = path.resolve(file)
  const bytes = fs.readFileSync(receiptFile)
  const receipt = JSON.parse(bytes)
  requireThat(receipt.shortcode === shortcode && receipt.canonical_url === `https://www.instagram.com/jiucaivoice/p/${shortcode}/`
    && igShortcode(receipt.canonical_url) === shortcode && receipt.owner?.username === 'jiucaivoice', '收據 og:url／JSON owner／shortcode 不符 @jiucaivoice')
  requireThat(receipt.schema_version === 'owner-ig-content-receipt/v2', '須使用雙模型 content receipt v2')
  requireThat(receipt.episode_label === snapshot.episode && /^(?:codex|claude):.+$/u.test(receipt.visual_read_by ?? ''), '收據 EP 標籤或讀圖方式不符')
  requireThat(typeof receipt.method === 'string' && receipt.method.trim(), '收據缺 method')
  const canonicalCalls = calls => calls.map(({ code, name, quadrant }) => ({ code, name, quadrant })).sort((a, b) => a.code.localeCompare(b.code))
  requireThat(Array.isArray(receipt.calls) && isDeepStrictEqual(canonicalCalls(receipt.calls), canonicalCalls(snapshot.calls)), '收據名單 code/name/quadrant 與凍結 published-calls 不完全相等')
  function checkFile(ref) {
    requireThat(ref && typeof ref.path === 'string' && ref.path && Number.isInteger(ref.bytes) && ref.bytes > 0 && /^[a-f0-9]{64}$/u.test(ref.sha256 ?? ''), '收據圖檔／頁面 ref 非法')
    const absolute = path.resolve(path.dirname(receiptFile), ref.path)
    requireThat(!fs.lstatSync(absolute).isSymbolicLink() && fs.statSync(absolute).isFile(), '收據圖檔／頁面須為一般檔案')
    const data = fs.readFileSync(absolute)
    requireThat(data.length === ref.bytes && sha(data) === ref.sha256, '收據圖檔／頁面 bytes 或 SHA 不符')
    return absolute
  }
  requireThat(Array.isArray(receipt.slides) && receipt.slides.length > 0 && new Set(receipt.slides.map(s => s.path)).size === receipt.slides.length, '收據缺唯一投影片圖檔')
  receipt.slides.forEach(checkFile)
  requireThat(Array.isArray(receipt.independent_reads) && receipt.independent_reads.length === 2, '須兩份獨立讀圖結果')
  const reads = receipt.independent_reads.map(ref => JSON.parse(fs.readFileSync(checkFile(ref))))
  requireThat(reads.filter(r => /^codex:.+$/u.test(r.visual_read_by ?? '')).length === 1
    && reads.filter(r => /^claude:.+$/u.test(r.visual_read_by ?? '')).length === 1, '讀圖須為 codex 與 claude 兩個家族')
  const slidePins = slides => slides.map(({ bytes, sha256 }, i) => ({ index: i + 1, bytes, sha256 }))
  for (const read of reads) {
    requireThat(read.schema === 'ig-independent-visual-read/v1' && read.shortcode === shortcode
      && read.episode === snapshot.episode.toLowerCase() && read.episode_label === snapshot.episode, '獨立讀圖 EP／shortcode 不符')
    requireThat(Array.isArray(read.roster) && isDeepStrictEqual(canonicalCalls(read.roster), canonicalCalls(snapshot.calls)), '獨立讀圖名單不符凍結 calls')
    requireThat(Array.isArray(read.slides) && isDeepStrictEqual(slidePins(read.slides), slidePins(receipt.slides)), '獨立讀圖未綁同批投影片 SHA')
  }
  const page = checkFile(receipt.public_page)
  requireThat(typeof receipt.posted_at === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/u.test(receipt.posted_at)
    && Number.isFinite(Date.parse(receipt.posted_at)) && Date.parse(receipt.posted_at) <= Date.now(), '收據貼文時間非法或在未來')
  assertPublicationNotBeforeData(snapshot, receipt.posted_at)
  // 單一年度填字串，跨年檔填兩個來源的陣列；一律要等於檔案內容自己說明的官方來源。
  const calendar = parseResearchMainlineTradingCalendar(fs.readFileSync(checkFile(receipt.trading_calendar)))
  requireThat(isDeepStrictEqual([receipt.trading_calendar.source].flat(), calendar.sources), '收據缺官方交易日曆 source，或與日曆原件的官方來源不符')
  let first = snapshot.window.start
  while (!isResearchMainlineTradingDay(calendar, first)) {
    const day = new Date(`${first}T00:00:00Z`)
    day.setUTCDate(day.getUTCDate() + 1)
    first = day.toISOString().slice(0, 10)
    requireThat(first <= snapshot.window.end, '觀察窗無交易日')
  }
  // The archived receipt supplies the two human/model reads, never live publication proof.
  const temp = bundleDirectory ? path.resolve(bundleDirectory) : fs.mkdtempSync(path.join(os.tmpdir(), 'owner-ig-live-'))
  try {
    const fetched = spawnSync(resolvePinnedPython({ podcastDir }), [path.join(podcastDir, 'tools/public-release-context.py'),
      bundleDirectory ? '--verify-ig-evidence' : '--fetch-ig-evidence', url, '--frozen-at', snapshot.recorded_at, '--evidence-dir', temp],
    { encoding: 'utf8', timeout: 150_000, maxBuffer: 2 * 1024 * 1024 })
    requireThat(!fetched.error && fetched.status === 0, `現抓 IG 失敗：${fetched.stderr || fetched.error?.message}`)
    const live = JSON.parse(fetched.stdout)
    requireThat(Number.isFinite(Date.parse(live.fetched_at)) && Date.now() - Date.parse(live.fetched_at) >= 0
      && Date.now() - Date.parse(live.fetched_at) <= 6 * 60 * 60 * 1000, '現抓證據包 fetched_at 須在六小時內')
    requireThat(live.schema === 'ig-live-fetch/v1' && live.shortcode === shortcode && live.owner?.username === 'jiucaivoice'
      && live.canonical_url === receipt.canonical_url && Date.parse(live.posted_at) === Date.parse(receipt.posted_at), '現抓 IG owner／shortcode／taken_at 不符')
    requireThat(isDeepStrictEqual(slidePins(live.slides), slidePins(receipt.slides)), '現抓投影片 SHA 與兩份讀圖不是同批；不得放寬比對')
    const directory = `${snapshot.episode.toLowerCase()}/publication-evidence/${shortcode}/v${(snapshot.published_versions?.length ?? 0) + 1}`
    const evidence = []
    const add = (name, data) => {
      const ref = { path: `${directory}/${name}`, bytes: data.length, sha256: sha(data) }
      evidence.push({ ...ref, data })
      return ref
    }
    add('content-receipt.json', bytes)
    receipt.independent_reads.forEach((ref, i) => add(`visual-read-${i + 1}.json`, fs.readFileSync(checkFile(ref))))
    add('calendar.json', fs.readFileSync(checkFile(receipt.trading_calendar)))
    add('input-page.html', fs.readFileSync(page))
    receipt.slides.forEach((ref, i) => add(`input-slide-${i + 1}.jpg`, fs.readFileSync(checkFile(ref))))
    const liveRefs = [live.public_page, ...live.slides]
    for (const ref of liveRefs) {
      requireThat(ref.path === 'page.html' || /^slide-[1-9]\d*\.jpg$/u.test(ref.path), '現抓檔案 path 非法')
      const data = fs.readFileSync(path.join(temp, ref.path))
      requireThat(ref.http_status === 200 && Number.isFinite(Date.parse(ref.fetched_at)) && Date.parse(ref.fetched_at) <= Date.now() && Date.now() - Date.parse(ref.fetched_at) <= 6 * 60 * 60 * 1000
        && data.length === ref.bytes && sha(data) === ref.sha256, '現抓原件 HTTP／時間／bytes／SHA 不符')
      add(ref.path, data)
    }
    const fetchReceipt = add('fetch-receipt.json', fs.readFileSync(path.join(temp, 'fetch-receipt.json')))
    const sealed = Buffer.from(`${JSON.stringify({ schema: 'owner-ig-publication-evidence/v2',
      content_receipt_sha256: sha(bytes), independent_reads: receipt.independent_reads.map(r => r.sha256),
      fetch_receipt_sha256: fetchReceipt.sha256, binding_gaps: binding.gaps, live }, null, 2)}\n`)
    add('receipt.json', sealed)
    return { receipt_sha256: sha(sealed), method: bundleDirectory ? 'recent-ig-bundle+codex-claude-visual-sha/v2' : 'live-ig-fetch+codex-claude-visual-sha/v2', posted_at: live.posted_at,
      first_observation_session: first, calendar_sha256: calendar.sha256,
      binding_gaps: binding.gaps, evidence: evidence.map(({ data, ...ref }) => ref), evidence_files: evidence }
  } finally { if (!bundleDirectory) fs.rmSync(temp, { recursive: true, force: true }) }
}

export function verifyPublicationEvidence(root, refs, receiptSha) {
  requireThat(Array.isArray(refs) && refs.length > 0, '缺 publication-evidence 檔案清單')
  const seen = new Set()
  for (const ref of refs) {
    requireThat(typeof ref.path === 'string' && !ref.path.split('/').some(p => p === '..' || p === '')
      && /^ep[1-9]\d*\/publication-evidence\//u.test(ref.path) && !seen.has(ref.path), 'publication-evidence path 非法或重複')
    seen.add(ref.path)
    const target = path.resolve(root, ref.path)
    requireThat(target.startsWith(`${path.resolve(root)}/`) && fs.existsSync(target) && !fs.lstatSync(target).isSymbolicLink()
      && fs.statSync(target).isFile(), 'publication-evidence 非一般檔案')
    const data = fs.readFileSync(target)
    requireThat(data.length === ref.bytes && sha(data) === ref.sha256, `publication-evidence bytes／SHA 不符 ${ref.path}`)
  }
  const sealedRef = refs.find(ref => ref.path.endsWith('/receipt.json') && ref.sha256 === receiptSha)
  requireThat(sealedRef, 'publication-evidence 缺 proof 收據')
  const directory = path.posix.dirname(sealedRef.path)
  const sealed = JSON.parse(fs.readFileSync(path.join(root, sealedRef.path)))
  const slides = sealed.live?.slides
  requireThat(Array.isArray(slides) && slides.length > 0, 'publication-evidence 收據缺投影片')
  const required = ['content-receipt.json', 'visual-read-1.json', 'visual-read-2.json', 'calendar.json',
    'input-page.html', 'fetch-receipt.json', 'page.html', 'receipt.json',
    ...slides.flatMap((_, i) => [`input-slide-${i + 1}.jpg`, `slide-${i + 1}.jpg`])]
  requireThat(refs.length === required.length && required.every(name => seen.has(`${directory}/${name}`))
    && isDeepStrictEqual(fs.readdirSync(path.join(root, directory)).sort(), [...required].sort()),
    'publication-evidence 固定檔名集合不符（多檔或少檔）')
  const content = JSON.parse(fs.readFileSync(path.join(root, directory, 'content-receipt.json')))
  const fetched = JSON.parse(fs.readFileSync(path.join(root, directory, 'fetch-receipt.json')))
  requireThat(content.slides?.length === slides.length && isDeepStrictEqual(fetched, sealed.live),
    'publication-evidence 收據投影片張數／fetch receipt 不符')
}
