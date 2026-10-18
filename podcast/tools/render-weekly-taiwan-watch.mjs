#!/usr/bin/env node
// 共用 renderer：讀 canonical card-data，產單一 HTML 與 1080x1080 PNG。

import { eventSourcePreviewOmissions } from './lib/card-source-preview.mjs'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { planFridayCompanionCandidate } from './lib/friday-companion-candidate.mjs'
import { loadEpisodeContract } from './lib/episode-contract.mjs'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { chromium } from 'playwright'
import { installCardFontResourceTracker, readCardFontIntegrity } from './lib/card-font-integrity.mjs'
import { WEEKLY_EVENT_FONT_CONTRACT, weeklyEventFontContractErrors } from './lib/weekly-event-font-contract.mjs'

import { episodeContext, parseValueArgs, playwrightLaunchOptions } from './lib/episode-artifacts.mjs'
import {
  buildWeeklyTaiwanWatch,
  CARD_DATA_FILE,
  loadWeeklyTaiwanWatch,
  serializeJson,
  seriesCardFilename,
  seriesHtmlFilename,
  seriesProfileFromName,
  seriesRolesFromCards,
  SERIES_DIR_NAME,
  assertWeeklyTaiwanWatchEpisode,
} from './lib/weekly-taiwan-watch.mjs'
import {
  assertEventCardAccentTypography,
  assertEventReviewDetailTypography,
  renderWeeklyTaiwanWatchHtml,
} from './lib/weekly-taiwan-watch-render.mjs'

const usage = [
  '用法：node tools/render-weekly-taiwan-watch.mjs --episode ep46 --stage review|release',
  '      [--series-dir <dir>] [--out-dir <dir>]',
].join('\n')

let cli
let episode
try {
  cli = parseValueArgs(process.argv.slice(2), ['--episode', '--stage', '--series-dir', '--out-dir', '--source-omissions', '--layout'])
  if (cli.layout && cli.layout !== 'candidate-final') throw Error('未知候選版面')
  if (cli.layout && (cli.stage !== 'review' || cli['out-dir'] || cli['source-omissions'])) throw Error('私有候選只能 stage=review，不能指定 out-dir 或省略來源')
  if (!cli.episode) throw new Error('缺 --episode')
  if (!['review', 'release'].includes(cli.stage)) throw new Error('--stage 必須 review 或 release')
  episode = episodeContext(cli.episode, { mustExist: !cli['series-dir'] })
} catch (error) {
  console.error(`${error.message}\n${usage}`)
  process.exit(2)
}

const seriesDir = cli['series-dir']
  ? path.resolve(process.cwd(), cli['series-dir'])
  : path.join(episode.dir, SERIES_DIR_NAME)
let outDir = cli['out-dir'] ? path.resolve(process.cwd(), cli['out-dir']) : seriesDir
const cardDataPath = path.join(seriesDir, CARD_DATA_FILE)

let candidate = null, candidateFd = null, candidateSourceMap = null, candidateRawSources = new Map()
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const regularBytes = file => { const stat=fs.lstatSync(file); if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1)throw Error('CANDIDATE_OUTPUT_UNSAFE');return fs.readFileSync(file) }
try {
  if (cli['source-omissions'] && cli.stage !== 'review') throw Error('source preview 不得 release')
  const input = loadWeeklyTaiwanWatch(seriesDir)
  assertWeeklyTaiwanWatchEpisode(input, episode.label)
  const expected = buildWeeklyTaiwanWatch(input, { requireApproval: cli.stage === 'release' })
  const profile = seriesProfileFromName(expected.series)
  if (!fs.existsSync(cardDataPath)) throw new Error(`缺 ${cardDataPath}，先跑 build-weekly-taiwan-watch.mjs`)
  const actualRaw = fs.readFileSync(cardDataPath, 'utf8')
  let actual
  try { actual = JSON.parse(actualRaw) } catch (error) { throw new Error(`card-data.json 不是合法 JSON：${error.message}`) }
  assert.deepStrictEqual(actual, expected, 'card-data.json 與 feed + calendar + editorial 重算不一致')
  if (actualRaw !== serializeJson(expected)) throw new Error('card-data.json 格式或尾端換行不是 canonical 輸出')

  if (cli.layout) {
    const contract=loadEpisodeContract({podcastDir:root,episodeArg:episode.dirName})
    if(contract.slotType!=='fri'||path.resolve(seriesDir)!==path.join(episode.dir,profile.seriesDirName))throw Error('CANDIDATE_FIXED_SOURCE_REQUIRED')
    candidateSourceMap=fs.existsSync(path.join(seriesDir,'source-map.json'))?regularBytes(path.join(seriesDir,'source-map.json')):null
    for(const source of input.feed.sources)if(source.raw_sha256){if(!/^[a-f0-9]{64}$/u.test(source.raw_sha256))throw Error('CANDIDATE_RAW_SHA');const rel=`raw/${source.raw_sha256}.json`,raw=regularBytes(path.join(seriesDir,rel));if(hash(raw)!==source.raw_sha256)throw Error('CANDIDATE_RAW_DRIFT');candidateRawSources.set(rel,raw)}
    candidate=planFridayCompanionCandidate({episode:episode.dirName,airDate:contract.registry.air_date,role:profile.scopeId,input,podcastDir:root})
    outDir=path.join(root,candidate.directory)
    let cursor=root
    for(const part of candidate.directory.split('/')){cursor=path.join(cursor,part);if(fs.existsSync(cursor)&&fs.lstatSync(cursor).isSymbolicLink())throw Error('CANDIDATE_PATH_ALIAS')}
    fs.mkdirSync(outDir,{recursive:true,mode:0o700})
    candidateFd=fs.openSync(path.join(outDir,'.render.lock'),fs.constants.O_CREAT|fs.constants.O_RDWR|fs.constants.O_NOFOLLOW,0o600)
    const darwin=process.platform==='darwin',locked=spawnSync(darwin?'/usr/bin/lockf':'/usr/bin/flock',darwin?['-s','-t','0','9']:['-n','9'],{stdio:['ignore','ignore','ignore','ignore','ignore','ignore','ignore','ignore','ignore',candidateFd]})
    if(locked.status!==0)throw Error('CANDIDATE_RENDER_BUSY')
    const manifestPath=path.join(outDir,'candidate-manifest.json')
    if(fs.existsSync(manifestPath)) {
      const old=JSON.parse(regularBytes(manifestPath))
      const expectedFiles=[seriesHtmlFilename(episode.label,profile),'render-qa.json','inputs/calendar-feed.json','inputs/calendar.json','inputs/editorial.json','inputs/card-data.json',...(candidateSourceMap!==null?['inputs/source-map.json']:[]),...[...candidateRawSources.keys()].map(rel=>`inputs/${rel}`),...seriesRolesFromCards(expected.cards).flatMap((r,i)=>{const name=seriesCardFilename(episode.label,i+1,r,profile);return [name,`240/${name}`]})].sort()
      if(old.schema_version!=='friday-companion-review-candidate/v1'||old.source_digest!==candidate.source_digest||old.formal!==false||old.review_status!=='pending'||JSON.stringify(Object.keys(old.outputs??{}).sort())!==JSON.stringify(expectedFiles))throw Error('CANDIDATE_MANIFEST_DRIFT')
      for(const [rel,ref]of Object.entries(old.outputs)){const raw=regularBytes(path.join(outDir,rel));if(raw.length!==ref.bytes||hash(raw)!==ref.sha256)throw Error('CANDIDATE_OUTPUT_DRIFT')}
      if(regularBytes(path.join(outDir,seriesHtmlFilename(episode.label,profile))).toString('utf8')!==candidate.html)throw Error('CANDIDATE_HTML_DRIFT')
      if(candidateSourceMap!==null&&!regularBytes(path.join(outDir,'inputs/source-map.json')).equals(candidateSourceMap))throw Error('CANDIDATE_SOURCE_MAP_DRIFT')
      for(const [rel,raw]of candidateRawSources)if(!regularBytes(path.join(outDir,'inputs',rel)).equals(raw))throw Error('CANDIDATE_RAW_DRIFT')
      console.log(`CANDIDATE_ALREADY_COMPLETE ${candidate.directory}`);process.exit(0)
    }
  }
  fs.mkdirSync(outDir, { recursive: true })
  const omissionBytes = cli['source-omissions'] ? fs.readFileSync(cli['source-omissions']) : null
  const sourceOmissions = omissionBytes ? eventSourcePreviewOmissions(expected, Buffer.from(actualRaw), JSON.parse(omissionBytes)) : null
  const html = candidate?.html ?? renderWeeklyTaiwanWatchHtml(expected, { reviewStatus: input.editorial.review.status, sourceOmissions })
  const htmlPath = path.join(outDir, seriesHtmlFilename(episode.label, profile))
  fs.writeFileSync(htmlPath, html)
  const humanizer = spawnSync(process.execPath, [
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-humanizer.mjs'),
    htmlPath,
    '--sync',
  ], { cwd: path.dirname(fileURLToPath(import.meta.url)), encoding: 'utf8' })
  if (humanizer.status !== 0) {
    throw new Error(`humanizer gate 擋下可見文案：${`${humanizer.stdout}${humanizer.stderr}`.trim()}`)
  }
  if(candidate&&fs.readFileSync(htmlPath,'utf8')!==candidate.html)throw Error('CANDIDATE_RENDERER_TEXT_CHANGED')
  console.log(`  ${humanizer.stdout.trim().split('\n').at(-1)}`)
  const seriesRoles = seriesRolesFromCards(expected.cards)

  const browser = await chromium.launch(playwrightLaunchOptions(chromium))
  const renderQa = { schema_version: 'weekly-events-render-qa/v1', cards: [] }
  try {
    for (const card of [expected.cover, ...expected.cards]) {
      const page = await browser.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 })
      try {
        const tracker = await installCardFontResourceTracker(page)
        // A real file origin is required for the bundled file:// font URLs.
        // about:blank + setContent silently paints system fallback glyphs.
        await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'networkidle' })
        await page.evaluate(() => document.fonts?.ready)
        const fonts = await page.evaluate(() => Object.fromEntries([...document.fonts].map((face) => [face.family, face.status === 'loaded'])))
        const integrity = await readCardFontIntegrity(page, tracker)
        const fontErrors = weeklyEventFontContractErrors(integrity, fonts)
        if (fontErrors.length) throw new Error(fontErrors.join('；'))
        renderQa.font_contract = { id: WEEKLY_EVENT_FONT_CONTRACT, status: 'PASS', loaded: fonts }
        renderQa.font_integrity = integrity
        await page.addStyleTag({ content: `.card{display:none!important;margin-top:0!important}.card:nth-of-type(${card.index}){display:flex!important}` })
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        const cards = page.locator('.card')
        if (await cards.count() !== seriesRoles.length) {
          throw new Error(`HTML 卡數不是 ${seriesRoles.length}：${await cards.count()}`)
        }
        const locator = cards.nth(card.index - 1)
        const box = await locator.boundingBox()
        if (!box || Math.round(box.width) !== 1080 || Math.round(box.height) !== 1080) {
          throw new Error(`card ${card.index} CSS 尺寸不是 1080x1080`)
        }
        const overflow = await locator.evaluate((element) => {
          const cardRect = element.getBoundingClientRect()
          const selectors = ['.top', '.series-row', '.chapter', '.cover-scope', '.clock', '.measurement-window', '.measurement-window span', 'h1', '.fact', '.watch-box', '.detail-grid', '.detail', '.detail-text', '.known', '.foot']
          return selectors.flatMap((selector) => [...element.querySelectorAll(selector)].flatMap((node) => {
              const rect = node.getBoundingClientRect()
              const outside = rect.left < cardRect.left - 1 || rect.right > cardRect.right + 1 || rect.top < cardRect.top - 1 || rect.bottom > cardRect.bottom + 1
              const internal = node.matches('.detail, .watch-box') &&
                (node.scrollWidth > node.clientWidth + 2 || node.scrollHeight > node.clientHeight + 2)
              return outside || internal
                ? [`${selector}:${Math.round(rect.left - cardRect.left)},${Math.round(rect.top - cardRect.top)},${Math.round(rect.width)}x${Math.round(rect.height)}${internal ? ':scroll-overflow' : ''}`]
                : []
            }))
        })
        if (overflow.length) throw new Error(`card ${card.index} 文字或區塊溢出：${overflow.join('；')}`)
        if (card.role !== 'cover') {
          const accentTypography = await locator.evaluate((element) => {
            const styleOf = (node) => {
              const style = getComputedStyle(node)
              return {
                fontSize: style.fontSize,
                fontWeight: style.fontWeight,
              }
            }
            return {
              watchLabels: [...element.querySelectorAll('.watch-label')].map(styleOf),
              detailLabels: [...element.querySelectorAll('.detail-label')].map(styleOf),
              times: [...element.querySelectorAll('.time')].map(styleOf),
            }
          })
          assertEventCardAccentTypography(accentTypography, card.index)
        }
        if (profile.scopeId === 'weekly_event_review' && card.role !== 'cover') {
          const typography = await locator.evaluate((element) => {
            const styleOf = (node) => {
              const style = getComputedStyle(node)
              return {
                fontSize: style.fontSize,
                lineHeight: style.lineHeight,
                fontWeight: style.fontWeight,
              }
            }
            return {
              texts: [...element.querySelectorAll('.detail-text')].map(styleOf),
              labels: [...element.querySelectorAll('.detail-label')].map(styleOf),
            }
          })
          assertEventReviewDetailTypography(typography, card.index)
        }
        const out = path.join(outDir, seriesCardFilename(episode.label, card.index, card.role, profile))
        await locator.screenshot({ path: out, animations: 'disabled' })
        // Scale the same painted surface; no alternate mobile typography or data.
        await locator.evaluate((element) => { element.style.transformOrigin = 'top left'; element.style.transform = 'scale(0.2222222222222222)' })
        const thumbnailDir = path.join(outDir, '240')
        fs.mkdirSync(thumbnailDir, { recursive: true })
        const thumbnail = path.join(thumbnailDir, path.basename(out))
        await locator.screenshot({ path: thumbnail, animations: 'disabled' })
        renderQa.cards.push({ role: card.role, file: path.basename(out), size: [1080, 1080], thumbnail: path.relative(outDir, thumbnail), thumbnail_size: [240, 240] })
        const label = card.role === 'cover' ? `${card.date_range}｜${card.headline}` : `${card.date_label}｜${card.title}`
        console.log(`  ${card.index}/${seriesRoles.length} ${label}｜${path.basename(out)}`)
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
  fs.writeFileSync(path.join(outDir, 'render-qa.json'), serializeJson(renderQa))
  if(candidate) {
    const current=loadWeeklyTaiwanWatch(seriesDir)
    const currentCandidate=planFridayCompanionCandidate({episode:episode.dirName,airDate:candidate.air_date,role:candidate.role,input:current,podcastDir:root})
    if(currentCandidate.directory!==candidate.directory||currentCandidate.source_digest!==candidate.source_digest||fs.readFileSync(cardDataPath,'utf8')!==candidate.card_data)throw Error('CANDIDATE_SOURCE_DRIFT')
    fs.mkdirSync(path.join(outDir,'inputs'),{recursive:true,mode:0o700})
    for(const [name,raw]of Object.entries({'calendar-feed.json':input.feedRaw,'calendar.json':input.calendarRaw,'editorial.json':input.editorialRaw,'card-data.json':candidate.card_data}))fs.writeFileSync(path.join(outDir,'inputs',name),raw,{mode:0o600})
    if(candidateSourceMap!==null){if(!regularBytes(path.join(seriesDir,'source-map.json')).equals(candidateSourceMap))throw Error('CANDIDATE_SOURCE_MAP_DRIFT');fs.writeFileSync(path.join(outDir,'inputs/source-map.json'),candidateSourceMap,{mode:0o600})}
    else if(fs.existsSync(path.join(seriesDir,'source-map.json')))throw Error('CANDIDATE_SOURCE_MAP_DRIFT')
    for(const [rel,raw]of candidateRawSources){if(!regularBytes(path.join(seriesDir,rel)).equals(raw))throw Error('CANDIDATE_RAW_DRIFT');fs.mkdirSync(path.dirname(path.join(outDir,'inputs',rel)),{recursive:true,mode:0o700});fs.writeFileSync(path.join(outDir,'inputs',rel),raw,{mode:0o600})}
    const rels=[path.basename(htmlPath),'render-qa.json','inputs/calendar-feed.json','inputs/calendar.json','inputs/editorial.json','inputs/card-data.json',...(candidateSourceMap!==null?['inputs/source-map.json']:[]),...[...candidateRawSources.keys()].map(rel=>`inputs/${rel}`),...renderQa.cards.flatMap(card=>[card.file,card.thumbnail])]
    const outputs=Object.fromEntries(rels.map(rel=>{const raw=regularBytes(path.join(outDir,rel));return [rel,{sha256:hash(raw),bytes:raw.length}]}))
    const manifest={schema_version:candidate.schema_version,episode:candidate.episode,air_date:candidate.air_date,role:candidate.role,formal:false,review_status:'pending',created_at:new Date().toISOString(),source_digest:candidate.source_digest,source_sha256:candidate.source_sha256,outputs}
    const temp=path.join(outDir,`candidate-manifest.${process.pid}.tmp`)
    fs.writeFileSync(temp,serializeJson(manifest),{flag:'wx',mode:0o600});fs.renameSync(temp,path.join(outDir,'candidate-manifest.json'))
    console.log(`REVIEW_CANDIDATE_ONLY ${candidate.directory}`)
  }
  console.log(`RENDERED: ${path.relative(process.cwd(), htmlPath)}（stage=${cli.stage}）`)
} catch (error) {
  console.error(`RENDER FAIL: ${error.message}`)
  process.exit(1)
} finally {
  if(candidateFd!==null)fs.closeSync(candidateFd)
}
