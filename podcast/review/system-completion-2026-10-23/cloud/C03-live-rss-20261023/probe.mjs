import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'

const [repo, ownRoot, receiptDir, pinsPath] = process.argv.slice(2)
const exactUrl = 'https://feeds.feedburner.com/rsscna/finance'
const journalFd = fs.openSync(path.join(receiptDir, 'transport-events.jsonl'), 'wx', 0o600)
const nativeFetch = globalThis.fetch
const state = {
  schema: 'c03-live-rss-export-observation/v1',
  at: new Date().toISOString(),
  node: process.version,
  executable: process.execPath,
  physicalBinary: fs.realpathSync(process.execPath),
  caller: 'direct existing collectResearchNews export; no existing CLI flags',
  podcastRoot: ownRoot,
  exactSource: exactUrl,
  configuredDefaultSourceCount: null,
  helperInvocations: 0,
  helperFetchCalls: 0,
  nativeFetchDelegations: 0,
  blockedHelperRetries: 0,
  forbiddenGlobalFetchCalls: 0,
  supplementalCalls: 0,
  finmindCalls: 0,
  paidProviderCalls: 0,
  modelCalls: 0,
  native: [],
  collector: null,
  error: null,
}
function event(row) {
  fs.writeSync(journalFd, JSON.stringify({ at: new Date().toISOString(), ...row }) + '\n')
  fs.fsyncSync(journalFd)
}
function smallError(error) {
  return { name: error?.name ?? null, code: error?.code ?? null, message: String(error?.message ?? error).slice(0, 1000) }
}
globalThis.fetch = async () => {
  state.forbiddenGlobalFetchCalls++
  event({ type: 'forbidden_global_fetch' })
  throw new Error('UNEXPECTED_GLOBAL_FETCH')
}
try {
  if (process.version !== 'v24.13.1') throw new Error('REQUIRED_NODE24_13_1_UNAVAILABLE')
  if (!path.isAbsolute(ownRoot) || fs.realpathSync(ownRoot) !== ownRoot ||
      fs.lstatSync(ownRoot).isSymbolicLink() || fs.readdirSync(ownRoot).length) {
    throw new Error('OWN_ROOT_NOT_NEW_PHYSICAL_EMPTY_DIRECTORY')
  }
  for (const pin of JSON.parse(fs.readFileSync(pinsPath, 'utf8'))) {
    const bytes = fs.readFileSync(path.join(repo, pin.path))
    if (bytes.length !== pin.bytes || crypto.createHash('sha256').update(bytes).digest('hex') !== pin.sha256) {
      throw new Error('ACCEPTED_SOURCE_PIN_DRIFT_BEFORE_IMPORT')
    }
  }
  const { collectResearchNews, DEFAULT_SOURCES } = await import(pathToFileURL(path.join(repo, 'podcast/tools/collect-research-news.mjs')).href)
  state.configuredDefaultSourceCount = DEFAULT_SOURCES.length
  const source = DEFAULT_SOURCES[0]
  if (source?.url !== exactUrl || source.publisher !== '中央社' || source.kind !== 'original_article') {
    throw new Error('CONFIGURED_RSS_SOURCE_CHANGED')
  }
  const fetchImpl = async (url, options) => {
    state.helperFetchCalls++
    event({ type: 'helper_fetch_attempt', helperAttempt: state.helperFetchCalls, url: String(url) })
    if (String(url) !== exactUrl || options?.redirect !== 'manual' || !options.signal ||
        options.headers?.['User-Agent'] !== 'podcast-research-news/1.0' ||
        options.headers?.Accept !== 'application/rss+xml, application/xml, text/xml' ||
        Object.keys(options.headers).length !== 2) {
      throw new Error('EXACT_RSS_REQUEST_GUARD_REJECTED')
    }
    if (state.nativeFetchDelegations >= 1) {
      state.blockedHelperRetries++
      event({ type: 'helper_retry_denied_without_network', helperAttempt: state.helperFetchCalls })
      throw new Error('RSS_REAL_FETCH_BUDGET_EXHAUSTED')
    }
    state.nativeFetchDelegations++
    const observation = { requestedUrl: exactUrl, nativeDelegation: state.nativeFetchDelegations,
      helperAttempt: state.helperFetchCalls, redirect: options.redirect, method: 'GET',
      startedAt: new Date().toISOString(), httpStatus: null, responseUrl: null,
      contentType: null, dateHeader: null, error: null }
    state.native.push(observation)
    event({ type: 'native_fetch_delegated_once', ...observation })
    try {
      const response = await nativeFetch(url, options)
      observation.headersAt = new Date().toISOString()
      observation.httpStatus = response.status
      observation.responseUrl = response.url
      observation.contentType = response.headers.get('content-type')
      observation.dateHeader = response.headers.get('date')
      observation.redirected = response.redirected
      observation.responseType = response.type
      event({ type: 'native_response_headers', ...observation })
      return response
    } catch (error) {
      observation.errorAt = new Date().toISOString()
      observation.error = smallError(error)
      event({ type: 'native_fetch_error', ...observation })
      throw error
    }
  }
  const asOfDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
  state.helperInvocations++
  event({ type: 'existing_export_invocation', asOfDate, episodeArg: 'ep66',
    sources: [source], supplemental: null, stockIds: [], selectionContext: null,
    fetchedAt: 'omitted: existing helper uses true now' })
  const result = await collectResearchNews({
    podcastRoot: ownRoot, episodeArg: 'ep66', asOfDate,
    sources: [source], supplemental: null, stockIds: [], selectionContext: null,
    fetchImpl,
  })
  const manifest = result.manifest
  state.collector = {
    manifestPath: result.manifestPath, cacheHit: result.cacheHit, version: manifest.version,
    episode: manifest.episode, asOfDate: manifest.as_of_date, retrievedAt: manifest.retrieved_at,
    retroCollected: manifest.retro_collected, requestFingerprint: manifest.request_fingerprint,
    coverage: manifest.coverage, articles: manifest.articles.length,
    usableArticleCount: manifest.usable_article_count, eventHints: manifest.event_hints.length,
    quarantine: manifest.quarantine.length, gaps: manifest.gaps, complete: manifest.complete,
    hasDataQualityGap: manifest.has_data_quality_gap, sourceReceipts: manifest.source_receipts,
    supplementalSources: manifest.supplemental_sources.length,
    eventCandidates: manifest.event_candidates.length,
    supplementalQuarantine: manifest.supplemental_quarantine.length,
    supplementalRequestReceipt: manifest.supplemental_request_receipt,
  }
  event({ type: 'existing_export_returned', ...state.collector })
  if (!manifest.complete || manifest.coverage.some(row => row.status === 'failed') ||
      manifest.source_receipts.length !== 1) process.exitCode = 1
} catch (error) {
  state.error = smallError(error)
  event({ type: 'export_driver_error', error: state.error })
  process.exitCode = 1
} finally {
  state.finishedAt = new Date().toISOString()
  event({ type: 'observation_finished', helperInvocations: state.helperInvocations,
    helperFetchCalls: state.helperFetchCalls, nativeFetchDelegations: state.nativeFetchDelegations,
    blockedHelperRetries: state.blockedHelperRetries,
    forbiddenGlobalFetchCalls: state.forbiddenGlobalFetchCalls, exit: process.exitCode ?? 0 })
  fs.closeSync(journalFd)
  console.log(JSON.stringify(state))
}
