import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { renderWeeklyTaiwanWatchHtml } from '../../../tools/lib/weekly-taiwan-watch-render.mjs'

// EP68 development-only review output. Reuse the repo's shared event-card DOM
// and EP64's inherited EP62 CSS, as used by the EP66 event-card family.
const here = path.dirname(fileURLToPath(import.meta.url))
const podcast = path.resolve(here, '../../..')
const r3 = path.join(podcast, 'review/drive-writing/ep68/20261030T121257644517Z/broadcast-script.md')
const r3Sha = crypto.createHash('sha256').update(fs.readFileSync(r3)).digest('hex')
const cssReference = fs.readFileSync(path.join(podcast, 'ep64/每週台股大小事/EP64-每週台股大小事.html'), 'utf8')
const css = cssReference.match(/<style>([\s\S]*?)<\/style>/)?.[1]
if (!css) throw new Error('EP64 event CSS missing')
const date = (iso) => `${iso}(${new Date(`${iso}T00:00:00Z`).toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' })})`
const range = (a, b) => `${date(a)} 至 ${date(b)}`
const detail = (label, text) => ({ label, text })
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const weeklyRange = range('2026-11-02', '2026-11-06')
const reviewRange = range('2026-10-22', '2026-10-30')
const specs = [
  {
    series: '每週台股大小事', window: { start: '2026-11-02', end: '2026-11-06', timezone: 'Asia/Taipei' },
    cover: { kicker: '下週收盤觀察', scope: '聯發科・光寶科・台光電・台達電・華邦電', date_range: weeklyRange, headline: '每週台股大小事', box_label: '下週排序', question: '現金｜台光電｜組裝｜電源｜載板', footer_left: '台灣股票 × 5', footer_right: weeklyRange, events: [] },
    cards: [
      { role: 'preview-1', event_id: 'ep68-mediatek', date_label: weeklyRange, headline: '聯發科', fact: '聯發科（2454）', watch: '−2.37%', details: [detail('週起點', `${date('2026-10-22')} 4,010 元`), detail('週終點', `${date('2026-10-30')} 3,915 元`)], source: 'MI_INDEX' },
      { role: 'preview-2', event_id: 'ep68-liteon', date_label: weeklyRange, headline: '光寶科', fact: '光寶科（2301）', watch: '−5.87%', details: [detail('週起點', `${date('2026-10-22')} 255.5 元`), detail('週終點', `${date('2026-10-30')} 240.5 元`)], source: 'S28' },
      { role: 'preview-3', event_id: 'ep68-emc', date_label: weeklyRange, headline: '台光電', fact: '台光電（2383）', watch: '−7.79%', details: [detail('週起點', `${date('2026-10-22')} 5,070 元`), detail('週終點', `${date('2026-10-30')} 4,675 元`)], source: 'S28' },
      { role: 'preview-4', event_id: 'ep68-delta', date_label: weeklyRange, headline: '台達電', fact: '台達電（2308）', watch: '−14.42%', details: [detail('週起點', `${date('2026-10-22')} 1,560 元`), detail('週終點', `${date('2026-10-30')} 1,335 元`)], source: 'S28' },
      { role: 'preview-5', event_id: 'ep68-winbond', date_label: weeklyRange, headline: '華邦電', fact: '華邦電（2344）', watch: '+6.47%', details: [detail('週起點', `${date('2026-10-22')} 154.5 元`), detail('週終點', `${date('2026-10-30')} 164.5 元`)], source: 'MI_INDEX' },
    ],
  },
  {
    series: '大小事後來呢', window: { start: '2026-10-22', end: '2026-10-30', timezone: 'Asia/Taipei' },
    cover: { kicker: '本週收盤', scope: '台達電・台光電・穩懋', date_range: reviewRange, headline: '台達電 −14.42%\n台光電 −7.79%', box_label: '穩懋', question: '+18.93%', footer_left: '台灣股票 × 3', footer_right: reviewRange, events: [] },
    cards: [
      { role: 'review-1', event_id: 'ep68-delta-review', date_label: reviewRange, headline: '台達電', fact: '台達電（2308）', watch: '−14.42%', details: [detail(date('2026-10-22'), '1,560 元'), detail(date('2026-10-30'), '1,335 元')], source: 'S28' },
      { role: 'review-2', event_id: 'ep68-emc-review', date_label: reviewRange, headline: '台光電', fact: '台光電（2383）', watch: '−7.79%', details: [detail(date('2026-10-22'), '5,070 元'), detail(date('2026-10-30'), '4,675 元')], source: 'S28' },
      { role: 'review-3', event_id: 'ep68-winsemi-review', date_label: reviewRange, headline: '穩懋', fact: '穩懋（3105）', watch: '+18.93%', details: [detail(date('2026-10-22'), '486 元'), detail(date('2026-10-30'), '578 元')], source: 'S12' },
    ],
  },
]

const browser = await chromium.launch({ headless: true })
const manifest = { episode: 'EP68', status: 'REVIEW_CANDIDATE', r3_sha256: r3Sha, series: [], files: [] }
try {
  for (const spec of specs) {
    const folder = path.join(here, spec.series)
    fs.mkdirSync(folder, { recursive: true })
    const data = { schema_version: 'weekly-taiwan-watch-card-data/v3', episode: 'EP68', series: spec.series, window: spec.window, built_from: { feed_sha256: r3Sha, calendar_sha256: r3Sha, editorial_sha256: r3Sha }, cover: { ...spec.cover, index: 1, role: 'cover' }, cards: spec.cards.map((x, i) => ({ index: i + 2, role: x.role, event_id: x.event_id, market: 'taiwan', section: spec.series === '大小事後來呢' ? 'review' : 'preview', date_label: x.date_label, time_label: '', title: x.headline, headline: x.headline, fact: x.fact, box_label: '股價變化', watch: x.watch, details: x.details, source_labels: [`官方：${x.source === 'S12' ? '櫃買中心 dailyQuotes' : '證交所 MI_INDEX'}`], tone: i === spec.cards.length - 1 ? 'dark' : 'light' })) }
    let html = renderWeeklyTaiwanWatchHtml(data, { reviewStatus: 'pending' }).replace(/<style>[\s\S]*?<\/style>/, `<style>${css}</style>`)
    // The user asked for the minimal card face. The shared renderer supplies
    // the DOM; this scoped CSS removes explanatory footer and repeated fields.
    html = html.replace('</style>', '.top span:nth-child(2){display:none}.event-card .fact,.event-card .foot{display:none}.event-card .date.range{font-size:26px}.event-card .detail-grid{grid-template-rows:repeat(2,minmax(88px,1fr))}.event-card .detail-label{font-size:17px}.event-card .watch-box{min-height:130px}.cover-card.dynamic-headline h1{font-size:76px;line-height:1.08}.cover-card .cover-question p{font-size:25px}.cover-card .cover-scope{font-size:27px}.cover-card .cover-range{font-size:21px}</style>')
    const htmlPath = path.join(folder, `EP68-${spec.series}.html`)
    fs.writeFileSync(htmlPath, html)
    fs.writeFileSync(path.join(folder, 'card-data.json'), JSON.stringify(data, null, 2) + '\n')
    const page = await browser.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 })
    await page.goto(`file://${htmlPath}`, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    const cards = await page.locator('section.card').all()
    if (cards.length !== spec.cards.length + 1) throw new Error(`${spec.series} card count`)
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i]
      const num = String(i + 1).padStart(2, '0')
      const base = `EP68-${spec.series}-${num}`
      const original = path.join(folder, `${base}.png`)
      const thumb = path.join(folder, `${base}-240.png`)
      const overflow = await card.evaluate((el) => { const rect = el.getBoundingClientRect(); return [...el.querySelectorAll('*')].filter((x) => { const r=x.getBoundingClientRect();return r.bottom > rect.bottom + 1 || r.right > rect.right + 1 }).map(x=>x.className || x.tagName).slice(0,10) })
      if (overflow.length) throw new Error(`${base} overflow ${overflow.join(',')}`)
      await card.screenshot({ path: original })
      await card.evaluate((el) => { el.style.transform = 'scale(0.2222222222)'; el.style.transformOrigin = 'top left' })
      await card.screenshot({ path: thumb })
      await card.evaluate((el) => { el.style.transform = ''; el.style.transformOrigin = '' })
      for (const f of [original, thumb]) manifest.files.push({ path: path.relative(here, f), bytes: fs.statSync(f).size, sha256: sha(f) })
    }
    await page.close()
    manifest.series.push({ name: spec.series, cards: spec.cards.length + 1, source_ids: [...new Set(spec.cards.map(x=>x.source))] })
  }
} finally { await browser.close() }
fs.writeFileSync(path.join(here, 'event-review-manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(JSON.stringify({ series: manifest.series, png: manifest.files.length, status: manifest.status }))
