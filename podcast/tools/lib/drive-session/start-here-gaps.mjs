// Display-only first-screen gap classifier for START-HERE.
// Never mutates readiness.json, upload-manifest.json, or card-materials gaps.

const ROOT_NON_PRODUCED = new Set([
  'predictions.json',
  'event-horizon.json',
])

const COMMON_NON_PRODUCED_RELATIVES = new Set([
  '每週台股大小事/calendar-feed.json',
  '每週台股大小事/calendar.json',
  '每週台股大小事/card-data.json',
  '上週大小事開獎/card-data.json',
  '大小事後來呢/card-data.json',
  '下週族群風向/card-data.json',
  'calendar.json',
  'event-forward-register.json',
  'event-review-verdicts.json',
  'published-calls.json',
  'frozen-calls.json',
  'forecast-contracts.json',
  'scoring-population.json',
  'selection-finalization.json',
  'biaotai-scan.json',
  'reveal-daily.json',
  'reveal-scan-contract.json',
  'verdicts.computed.json',
  'recording-binding.json',
  'research-codex.md',
  'research-claude.md',
  'editorial-debate.md',
  'editorial-thesis.md',
  'research.md',
  'rundown.md',
  'draft.md',
  'title-and-description.md',
])

const FRIDAY_ONLY_NON_PRODUCED_RELATIVES = new Set([
  'deliverables.json',
  'weekly-scorecard-delivery.json',
  'recording-market-pack.json',
  'market-pack.json',
])

const COWORK_DAILY_RE = /^data\/cowork-daily\/(\d{4}-\d{2}-\d{2})\.md$/u

const FRIDAY_SCORECARD_DATA_RE = /^weekly-scorecard-\d{4}-\d{2}-\d{2}-data\.(?:json\|csv|json|csv)$/u
const FRIDAY_SCORECARD_SCAN_RE = /^weekly-scorecard-\d{4}-\d{2}-\d{2}-(?:weekly|cumulative)-scan\.json$/u

function isWednesdaySectorImage(prefix, relative) {
  const match = new RegExp(`^本週族群榜\\/${prefix.toUpperCase()}-本週族群榜-(20\\d{2}-\\d{2}-\\d{2})\\.jpg$`, 'u').exec(relative)
  return Boolean(match && isValidIsoDate(match[1]))
}

const TRACKING_ESCAPE_PATH = '../.tmp/runtime-dependencies/workspace/docs/podcast/tracking-universe.md'
const PURE_MISSING_REASONS = new Set([
  'missing',
  'missing producer brief',
  'missing previous Friday original',
  'missing original',
])
const NON_PATH_PREFIXES = [
  'method: ',
  'CARD_PLAN_ERROR:',
  'PREVIOUS_SAME_TYPE_MISSING:',
  'PREDECESSOR_NOT_PUBLISHED:',
]
const WEEKDAY_ZH = ['日', '一', '二', '三', '四', '五', '六']

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false
  const parsed = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value
}

function formatShortZhDate(isoDate) {
  const d = new Date(isoDate + 'T00:00:00Z')
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WEEKDAY_ZH[d.getUTCDay()]})`
}

function isAmbiguousMissingReason(reason) {
  return reason === 'missing/same-period mismatch'
    || reason === 'missing/episode mismatch'
    || reason === 'missing/empty original'
    || reason === 'missing/empty required original'
    || reason.startsWith('missing/invalid')
}

function fileIsPresent(filePath, presentPaths) {
  if (!presentPaths) return false
  if (filePath.endsWith('.json|csv')) {
    const stem = filePath.slice(0, -'.json|csv'.length)
    return presentPaths.has(stem + '.json') || presentPaths.has(stem + '.csv')
  }
  return presentPaths.has(filePath)
}

function isNonProducedFile(filePath, { episode, priorEpisode, slot }) {
  if (ROOT_NON_PRODUCED.has(filePath)) return true
  const coworkDailyMatch = COWORK_DAILY_RE.exec(filePath)
  if (coworkDailyMatch && isValidIsoDate(coworkDailyMatch[1])) return true
  const slash = filePath.indexOf('/')
  if (slash <= 0) return false
  const prefix = filePath.slice(0, slash)
  if (prefix !== episode && (!priorEpisode || prefix !== priorEpisode)) return false
  const relative = filePath.slice(slash + 1)
  if (COMMON_NON_PRODUCED_RELATIVES.has(relative)) return true
  if (slot === 'fri') {
    if (FRIDAY_ONLY_NON_PRODUCED_RELATIVES.has(relative)) return true
    if (FRIDAY_SCORECARD_DATA_RE.test(relative) || FRIDAY_SCORECARD_SCAN_RE.test(relative)) return true
  }
  if (slot === 'wed' && isWednesdaySectorImage(prefix, relative)) return true
  return false
}

function isPathToken(token) {
  return /^(?:ep[1-9]\d*\/)?[^\s：；]+$/u.test(token) && (token.includes('/') || token.includes('.'))
}

function parseGapEntries(rawGap) {
  if (typeof rawGap !== 'string') return [{ key: String(rawGap), reason: '', isCardGap: false, isPath: false }]
  const isCardGap = rawGap.startsWith('card-materials: ')
  let body = isCardGap ? rawGap.slice('card-materials: '.length) : rawGap
  if (isCardGap && body.startsWith('snapshot: ')) body = body.slice('snapshot: '.length)

  if (body.startsWith('上週預告清單缺件：') || body.startsWith('上一個週三預告清單缺件：')) {
    const rhs = body.slice(body.indexOf('：') + 1)
    const parts = rhs.split('|').map(part => part.trim()).filter(Boolean)
    if (parts.length && parts.every(isPathToken)) {
      return parts.map(part => ({ key: part, reason: 'missing/same-period mismatch', isCardGap, isPath: true }))
    }
    return [{ key: body, reason: '', isCardGap, isPath: false }]
  }

  if (body.startsWith('下週行事曆原件缺件：')) {
    const semi = body.indexOf('；')
    if (semi >= 0) {
      const parts = body.slice(semi + 1).split('|').map(part => part.trim()).filter(Boolean)
      if (parts.length && parts.every(isPathToken)) {
        return parts.map(part => ({ key: part, reason: 'missing/same-period mismatch', isCardGap, isPath: true }))
      }
    }
    return [{ key: body, reason: '', isCardGap, isPath: false }]
  }

  if (NON_PATH_PREFIXES.some(prefix => body.startsWith(prefix))) {
    return [{ key: body, reason: '', isCardGap, isPath: false }]
  }

  const colon = body.indexOf(':')
  if (colon <= 0) {
    return [{ key: body, reason: '', isCardGap, isPath: false }]
  }

  const gapPath = body.slice(0, colon)
  const reason = body.slice(colon + 1).trim()
  return [{ key: gapPath, reason, isCardGap, isPath: true }]
}

function severityOf(kind) {
  return kind === 'error' ? 3 : kind === 'content_mismatch' ? 2 : 1
}

function hasTrackingSnapshot(episode, availablePaths) {
  if (!availablePaths) return false
  const prefix = `${episode}/`
  for (const p of availablePaths) {
    if (p.startsWith(prefix) && p.endsWith('/tracking-universe.snapshot.md')) return true
  }
  return false
}

function resolveTuesdayScorecardDate({ episode, slot, dataAsOf, deliveredPaths, weeklyScorecardDelivery, noTradingScorecard = false }) {
  if (slot !== 'wed' || noTradingScorecard) return null
  if (!weeklyScorecardDelivery || typeof weeklyScorecardDelivery !== 'object' || Array.isArray(weeklyScorecardDelivery)) return null
  if (weeklyScorecardDelivery.status === 'NO_TRADING_WEEK') return null
  if (weeklyScorecardDelivery.episode !== episode) return null
  const end = weeklyScorecardDelivery.window?.end
  if (!isValidIsoDate(end) || (isValidIsoDate(dataAsOf) && end > dataAsOf)) return null
  if (!deliveredPaths?.has(`${episode}/weekly-scorecard-delivery.json`)) return null
  const hasData = deliveredPaths.has(`${episode}/weekly-scorecard-${end}-data.json`)
    || deliveredPaths.has(`${episode}/weekly-scorecard-${end}-data.csv`)
  return hasData ? end : null
}

function labelForKey(key, episode, slot) {
  if (key === `${episode}/cowork/brief.research.json`) return '研究重點'
  if (slot === 'wed' && key === `${episode}/sector-board.json`) return '族群榜資料'
  if (slot === 'wed' && key === `${episode}/weekly-scorecard-delivery.json`) return '週二對帳單'
  if (slot === 'wed' && key.startsWith(`${episode}/weekly-scorecard-`) && key.endsWith('-data.json|csv')) return '週二對帳單資料'
  if (slot === 'wed' && key === `${episode}/cowork/industry-map-packet.json`) return '產業地圖包'
  if (key === '研究主線名單未發行') return '研究主線名單'
  if (key === `${episode}/research-mainline-shadow-settlement.json`) return '研究主線結果'
  return null
}

function arrivalTextForKey(key, { episode, slot, feedNumber, supplement, lateFirst = false, willSupplement = true, omitBrief = false }) {
  const noMoreToday = lateFirst || (slot === 'fri' && feedNumber === 2) || (slot === 'wed' && (supplement || !willSupplement))
  if (noMoreToday) return '今天不會再有了'
  if (key === `${episode}/cowork/brief.research.json`) {
    if (slot === 'fri' && (supplement || !willSupplement)) return '18:40 的第 2 包再看一次'
    if (slot === 'fri') return '17:10 前會補送；沒有就看 18:40 的第 2 包'
    return '17:30 前會補送；過了還沒有就是今天不會來了'
  }
  if (slot === 'wed' && key === `${episode}/sector-board.json`) return '收盤後會隨補送來'
  if (slot === 'wed' && key === `${episode}/cowork/industry-map-packet.json`) return omitBrief ? '隨補送來' : '隨研究重點補送來'
  if (slot === 'wed' && key.startsWith(`${episode}/weekly-scorecard-`)) return '補送再看'
  if (key === '研究主線名單未發行' || key === `${episode}/research-mainline-shadow-settlement.json`) {
    return (supplement || !willSupplement) ? '18:40 的第 2 包再看一次' : '17:20 補送或 18:40 第 2 包再看'
  }
  if (slot === 'fri') return (supplement || !willSupplement) ? '18:40 的第 2 包再看一次' : '補送或 18:40 第 2 包再看'
  return '補送再看'
}

export function isCurrentScorecardGap(pathOrGap, episode) {
  if (typeof pathOrGap !== 'string' || !episode) return false
  let body = pathOrGap
  if (body.startsWith('card-materials: ')) body = body.slice('card-materials: '.length)
  if (body.startsWith('snapshot: ')) body = body.slice('snapshot: '.length)
  const colon = body.indexOf(':')
  const targetPath = colon > 0 ? body.slice(0, colon) : body
  return targetPath.startsWith(`${episode}/weekly-scorecard-`)
    || targetPath.startsWith(`${episode}/每週對帳單`)
}

export function classifyFirstScreenGaps(allGaps, {
  episode,
  priorEpisode = null,
  slot,
  dataAsOf = null,
  omitBriefUpload = false,
  feedNumber = 1,
  supplement = false,
  lateFirst = false,
  willSupplement = true,
  presentPaths = new Set(),
  deliveredPaths = null,
  nonEmptyDeliveredPaths = null,
  zeroBytePaths = null,
  wedValidMarketPacks = null,
  suppressedIndustryMapPath = null,
  weeklyScorecardDelivery = null,
  noTradingScorecard = false,
} = {}) {
  const omitBrief = Boolean(omitBriefUpload)
  const availablePaths = new Set([...(presentPaths ?? []), ...(deliveredPaths ?? [])])
  const effectiveDelivered = deliveredPaths ?? presentPaths
  const effectiveNonEmptyDelivered = nonEmptyDeliveredPaths ?? effectiveDelivered
  const isZeroByte = p => Boolean(zeroBytePaths?.has(p) || (deliveredPaths?.has(p) && !effectiveNonEmptyDelivered.has(p)))
  const nonEmptyAvailablePaths = new Set([...availablePaths].filter(p => !isZeroByte(p)))
  const episodeNum = /^ep([1-9]\d*)$/u.test(episode ?? '') ? Number(episode.slice(2)) : NaN
  const isAmbushWriterEp = slot === 'fri' && Number.isFinite(episodeNum) && episodeNum >= 86
  const merged = new Map()

  for (const rawGap of allGaps ?? []) {
    for (const entry of parseGapEntries(rawGap)) {
      const { key, reason, isCardGap, isPath } = entry
      // Preserve JP-82 fix-6: delivered non-empty card-materials missing gaps hidden on supplement first screen.
      if (supplement && isCardGap && (reason === 'missing' || reason === 'missing/empty original') && effectiveNonEmptyDelivered?.has(key)) {
        continue
      }
      // Preserve JP-82: renewal-period deferred industry map hidden when truly absent.
      if (suppressedIndustryMapPath && key === suppressedIndustryMapPath
        && (PURE_MISSING_REASONS.has(reason) || isAmbiguousMissingReason(reason))
        && !fileIsPresent(key, presentPaths) && !isZeroByte(key)) {
        continue
      }

      let kind
      let rawReasons = []
      if (!isPath) {
        kind = key === '研究主線名單未發行' ? 'missing' : 'error'
      } else if (PURE_MISSING_REASONS.has(reason)) {
        kind = isZeroByte(key) ? 'content_mismatch' : 'missing'
      } else if (isAmbiguousMissingReason(reason)) {
        kind = (fileIsPresent(key, presentPaths) || isZeroByte(key)) ? 'content_mismatch' : 'missing'
      } else {
        kind = 'error'
        rawReasons = reason ? [reason] : []
      }

      const prev = merged.get(key)
      if (!prev) {
        merged.set(key, { key, kind, isPath, reasons: new Set(rawReasons), rawReasonsAll: new Set(reason ? [reason] : []) })
      } else {
        if (reason) prev.rawReasonsAll.add(reason)
        if (severityOf(kind) > severityOf(prev.kind)) {
          prev.kind = kind
          prev.reasons = new Set(rawReasons)
        } else if (severityOf(kind) === severityOf(prev.kind) && kind === 'error') {
          for (const r of rawReasons) prev.reasons.add(r)
        }
      }
    }
  }

  const scorecardIso = resolveTuesdayScorecardDate({ episode, slot, dataAsOf, deliveredPaths: effectiveNonEmptyDelivered, weeklyScorecardDelivery, noTradingScorecard })
  const scorecardAttachedDate = scorecardIso ? formatShortZhDate(scorecardIso) : null
  let suppressedTrackingEscape = false

  const expected = []
  const collapsed = []
  const lateScan = []
  const lateScanPaths = new Set([`${episode}/biaotai-raw-scan.json`, `${episode}/biaotai-raw-scan.complete.json`])
  const trackingSnapOk = slot === 'wed' && hasTrackingSnapshot(episode, nonEmptyAvailablePaths)
  const wedRecPack = `${episode}/recording-market-pack.json`
  const wedMktPack = `${episode}/market-pack.json`
  const wedPackCleanlyPresent = p => (wedValidMarketPacks ? wedValidMarketPacks.has(p) : effectiveNonEmptyDelivered.has(p))
    && (!merged.has(p) || merged.get(p).kind === 'missing')
  const wedAnyMarketPackDelivered = slot === 'wed' && (wedPackCleanlyPresent(wedRecPack) || wedPackCleanlyPresent(wedMktPack))
  let emittedWedMarketPackMissing = false

  for (const item of merged.values()) {
    // 停送 brief.research.json 時，第一屏缺件清單也不再列出「研究重點」。
    if (omitBrief && item.key === `${episode}/cowork/brief.research.json`) {
      continue
    }

    // Wednesday NO_TRADING_WEEK: receipt is valid; hide all current-episode scorecard gaps regardless of reason.
    if (slot === 'wed' && noTradingScorecard && isCurrentScorecardGap(item.key, episode)) {
      continue
    }

    // Wednesday Tuesday-scorecard already attached: hide only the date-mismatch/missing echoes.
    if (scorecardIso) {
      if (item.key === `${episode}/weekly-scorecard-delivery.json`
        && item.kind !== 'error'
        && [...item.rawReasonsAll].every(r => r === 'missing/same-period mismatch' || PURE_MISSING_REASONS.has(r))) {
        continue
      }
      if (dataAsOf && item.key === `${episode}/weekly-scorecard-${dataAsOf}-data.json|csv` && item.kind === 'missing') {
        continue
      }
    }

    // Wednesday tracking-universe.md:escape hidden only when snapshot exists in the same pack.
    if (trackingSnapOk
      && item.key === TRACKING_ESCAPE_PATH
      && item.kind === 'error'
      && item.reasons.size === 1
      && item.reasons.has('escape')) {
      suppressedTrackingEscape = true
      continue
    }

    // Friday full-market scan arrives ~20:00 (outside both feeds); separate notice line.
    if (slot === 'fri' && item.kind === 'missing' && lateScanPaths.has(item.key)) {
      lateScan.push({ key: item.key, kind: item.kind })
      continue
    }

    // EP86+ replaces mainline with writer-selected ambush picks; suppress bare retired waiting lines
    // (including card-materials' exact 終局紀錄 alias) while keeping real read/validation errors visible.
    if (isAmbushWriterEp && item.kind === 'missing'
      && (item.key === '研究主線名單未發行'
        || item.key === `${episode}/research-mainline-shadow-settlement.json`
        || item.key === `${episode}/終局紀錄`)) {
      continue
    }

    // Wednesday market-pack / recording-market-pack pair:
    // If either arrived cleanly, suppress the missing companion; if neither arrived, emit ONE item.
    if (slot === 'wed' && item.kind === 'missing' && (item.key === wedRecPack || item.key === wedMktPack)) {
      if (!wedAnyMarketPackDelivered && !emittedWedMarketPackMissing) {
        emittedWedMarketPackMissing = true
        const noMoreToday = lateFirst || supplement || !willSupplement
        expected.push({
          key: 'wed-market-pack',
          kind: 'missing',
          label: '當天的盤後數字包',
          reasons: [],
          arrival: noMoreToday ? '今天不會再有了' : '收盤後會隨補送來',
        })
      }
      continue
    }

    // Non-produced table applies ONLY when the file is actually missing.
    if (item.kind === 'missing' && item.isPath && isNonProducedFile(item.key, { episode, priorEpisode, slot })) {
      collapsed.push({ key: item.key })
      continue
    }

    const label = labelForKey(item.key, episode, slot)
    const reasons = [...item.reasons]
    expected.push({
      key: item.key,
      kind: item.kind,
      label,
      reasons,
      arrival: item.kind === 'missing' ? arrivalTextForKey(item.key, { episode, slot, feedNumber, supplement, lateFirst, willSupplement, omitBrief }) : null,
    })
  }

  if (slot === 'wed' && !wedAnyMarketPackDelivered && !emittedWedMarketPackMissing
    && (wedValidMarketPacks !== null || merged.has(wedRecPack) || merged.has(wedMktPack))) {
    emittedWedMarketPackMissing = true
    const noMoreToday = lateFirst || supplement || !willSupplement
    expected.push({
      key: 'wed-market-pack',
      kind: 'missing',
      label: '當天的盤後數字包',
      reasons: [],
      arrival: noMoreToday ? '今天不會再有了' : '收盤後會隨補送來',
    })
  }

  return { expected, collapsed, lateScan, scorecardAttachedDate, suppressedTrackingEscape }
}

export function formatFirstScreenGaps(allGaps, context = {}) {
  const { expected, collapsed, lateScan, scorecardAttachedDate } = classifyFirstScreenGaps(allGaps, context)
  const lines = []
  if (expected.length > 0) {
    lines.push(`這集該有、但還沒到（${expected.length} 項）：`)
    for (const item of expected) {
      const name = item.label
        ? ((item.key === '研究主線名單未發行' || item.key === 'wed-market-pack') ? item.label : `${item.label}（${item.key}）`)
        : item.key
      if (item.kind === 'missing') {
        lines.push(`- ${name}：${item.arrival}`)
      } else if (item.kind === 'content_mismatch') {
        lines.push(`- ${name}：有這個檔，但內容不對`)
      } else if (item.reasons.length > 0) {
        lines.push(`- ${name}：${item.reasons.join('；')}`)
      } else {
        lines.push(`- ${name}`)
      }
    }
  } else {
    lines.push('這集該有的都到了')
  }
  if (scorecardAttachedDate) {
    lines.push(`對帳單已附，資料截到 ${scorecardAttachedDate}`)
  } else if (context.slot === 'wed' && context.noTradingScorecard) {
    lines.push('這一週沒有開盤，沒有對帳單')
  }
  if (lateScan.length > 0) {
    lines.push('全市場掃描 20:00 左右才做好，不會放進這兩包')
  }
  if (collapsed.length > 0) {
    lines.push(`正式機本來就不產的 ${collapsed.length} 個檔（圖卡資料、開獎、預告清單、行事曆由寫稿端做，其他是停用的舊檔），不用等也不用找。`)
  }
  return lines.join('\n')
}
