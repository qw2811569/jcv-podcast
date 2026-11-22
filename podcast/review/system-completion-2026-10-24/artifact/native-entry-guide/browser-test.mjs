// 本機瀏覽器互動測試（不是 Claude 原生 viewer、不是手機真機）：Chromium headless，桌面 1280 與 390 寬。
// 用法：PLAYWRIGHT_MODULE=<playwright> node browser-test.mjs <wrapped-html> <screenshot-dir> <result-json>
// 頁面以發佈時同一 skeleton 包起來後用 file:// 開；不呼叫任何 API／模型／通知，只記錄頁面發出的請求。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright')

const [htmlPath, shotDir, resultPath] = process.argv.slice(2)
fs.mkdirSync(shotDir, { recursive: true })
const ZIP_SHA = '99cc87d371131cc51a12ebe6d11eb5490640b19c47c3c4f1b4b4e9895c915f5c'
const url = 'file://' + path.resolve(htmlPath)
const browser = await chromium.launch()
const result = { browser: `chromium ${browser.version()}`, target: 'file:// (local, wrapped in publish skeleton)', viewports: {} }
const OFFICIAL = {
  schedule: 'https://support.claude.com/en/articles/13854387-schedule-recurring-tasks-in-claude-cowork',
  mobile: 'https://support.claude.com/en/articles/15520349-use-claude-cowork-on-web-desktop-and-mobile',
  workspace: 'https://support.claude.com/en/articles/10166901-use-google-workspace-connectors',
}

async function run(name, viewport, mobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, acceptDownloads: true })
  const page = await ctx.newPage()
  const r = { console: [], pageErrors: [], requests: [], navigations: [], checks: [], screenshots: [] }
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) r.console.push(`${m.type()}: ${m.text()}`) })
  page.on('pageerror', e => r.pageErrors.push(String(e)))
  page.on('request', q => { if (!/^(file|data|blob):/u.test(q.url())) r.requests.push(q.url()) })
  page.on('framenavigated', f => { if (f === page.mainFrame()) r.navigations.push(f.url()) })
  const check = (label, ok, detail = '') => { r.checks.push({ label, ok: Boolean(ok), detail: String(detail) }); if (!ok) r.failed = true }
  const shot = async (label, opts = {}) => {
    const f = path.join(shotDir, `${name}-${label}.jpg`)
    await page.screenshot({ path: f, fullPage: opts.full ?? true, type: 'jpeg', quality: opts.q ?? 42 }); r.screenshots.push(path.basename(f))
  }
  const layout = async (label, scope) => {
    const m = await page.evaluate(scope => {
      const root = document.querySelector(scope)
      const vis = el => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0 }
      const small = [], fonts = [], wide = []
      for (const el of root.querySelectorAll('button, summary, label.gd-check, a')) {
        if (!vis(el)) continue
        const b = el.getBoundingClientRect(); if (b.height < 44) small.push(`${el.tagName} "${el.textContent.trim().slice(0, 20)}" h=${b.height.toFixed(1)}`)
      }
      for (const el of document.querySelectorAll('.gd-switch button')) { const b = el.getBoundingClientRect(); if (b.height < 44) small.push(`tab h=${b.height}`) }
      for (const el of root.querySelectorAll('p, li')) {
        if (!vis(el) || el.closest('figure') || el.closest('.gd-progress') || el.closest('#page-tour .shell') || el.closest('#page-tour .demo-bar')) continue
        const f = parseFloat(getComputedStyle(el).fontSize); if (f < 18) fonts.push(`${f}px "${el.textContent.trim().slice(0, 16)}"`)
      }
      for (const el of root.querySelectorAll('*')) {
        if (!vis(el) || el.closest('svg')) continue
        const b = el.getBoundingClientRect()
        const card = el.parentElement?.closest('.gd-block, figure.gd-fig')
        if (card) { const c = card.getBoundingClientRect(); if (b.right > c.right + 0.5) wide.push(`超出卡片 ${el.tagName} ${b.right.toFixed(0)}>${c.right.toFixed(0)}`) }
        if (b.right > innerWidth + 0.5 || b.left < -0.5) wide.push(`${el.tagName} ${b.left.toFixed(0)}..${b.right.toFixed(0)}`)
      }
      return { scrollWidth: document.documentElement.scrollWidth, innerWidth, small, fonts, wide: wide.slice(0, 8) }
    }, scope)
    check(`${label}: 無水平捲動`, m.scrollWidth <= m.innerWidth, `${m.scrollWidth}/${m.innerWidth}`)
    check(`${label}: 元素不超出畫面或卡片`, m.wide.length === 0, m.wide.join('; '))
    check(`${label}: 可點目標 ≥44px`, m.small.length === 0, m.small.join('; '))
    check(`${label}: 正文 ≥18px（圖說、進度標籤除外）`, m.fonts.length === 0, m.fonts.join('; '))
  }
  const visible = sel => page.isVisible(sel)

  await page.goto(url, { waitUntil: 'load' }); await page.waitForTimeout(800)
  // 首頁：預設「之後怎麼用」與三行狀態
  check('預設打開「之後怎麼用」', await visible('#page-daily') && !(await visible('#page-setup')) && !(await visible('#page-tour')))
  const status = await page.$$eval('.gd-st', ps => ps.map(p => p.textContent.replace(/\s+/gu, '').replace('✓', '')))
  check('三行狀態', JSON.stringify(status) === JSON.stringify(['帳號設定已完成', '自動製稿系統串接中', '排程尚未建立']), JSON.stringify(status))
  check('狀態註明更新日與非即時', (await page.textContent('.gd-st-note')).includes('更新於 2026-10-24') && (await page.textContent('.gd-st-note')).includes('不會自己更新'))
  check('主標題', (await page.textContent('#gd-title')).trim() === '之後，用手機就能跟 Claude 討論稿件')
  const figs = await page.$$eval('#page-daily figure svg', s => s.map(x => x.textContent.includes('操作示意圖')))
  check('之後怎麼用：每張圖都標「操作示意圖」', figs.length === 6 && figs.every(Boolean), `${figs.length} 張`)
  const flowTexts = await page.$$eval('#page-daily .gd-flow > li .gd-steptext', ls => ls.map(l => l.textContent))
  check('流程三步：時間到檢查資料 → 開那一次任務 → 手機回覆', flowTexts.length === 3 && flowTexts[0].includes('檢查') && flowTexts[1].includes('那一次') && flowTexts[2].includes('回覆'), JSON.stringify(flowTexts))
  const hrefs = await page.$$eval('#page-daily a', as => as.map(a => [a.href, a.target]))
  for (const [k, u] of Object.entries(OFFICIAL)) check(`官方連結 ${k}`, hrefs.some(([h, t]) => h === u && t === '_blank'))
  check('之後怎麼用頁沒有其他外部連結', hrefs.every(([h]) => Object.values(OFFICIAL).includes(h)), JSON.stringify(hrefs))
  await layout('之後怎麼用', '#page-daily'); await shot('1-daily')
  if (mobile) await shot('1-daily-viewport', { full: false, q: 70 })
  // 互動示例不外送
  const before = r.requests.length, navBefore = r.navigations.length
  await page.click('#demo-send'); await page.waitForTimeout(400)
  const demo = await page.textContent('#demo-status')
  check('回覆示範只顯示說明', demo.includes('沒有送出') && demo.includes('沒有叫 Claude'), demo)
  check('回覆示範沒有發出任何請求或換頁', r.requests.length === before && r.navigations.length === navBefore, `${r.requests.length - before} req / ${r.navigations.length - navBefore} nav`)
  await page.click('#page-daily details.gd-help summary'); await page.waitForTimeout(100)
  check('「找不到這些選項」可展開', await page.$eval('#page-daily details.gd-help', d => d.open))
  { const f = path.join(shotDir, `${name}-1-daily-help-open.jpg`); await page.locator('#page-daily details.gd-help').screenshot({ path: f, type: 'jpeg', quality: 70 }); r.screenshots.push(path.basename(f)) }
  const dailyText = await page.evaluate(() => document.querySelector('header.gd-top').innerText + document.querySelector('#page-daily').innerText)
  const banned = ['nonce', 'hash', 'lease', 'lineage', 'CI', 'transport', 'SSO', '尚未完成／不確定']
  check('首頁與之後怎麼用沒有工程用語或舊狀態', banned.every(w => !dailyText.includes(w)), banned.filter(w => dailyText.includes(w)).join(','))
  check('不放可立即寫稿的指令', !dailyText.includes('現在開始做Podcast'))

  // 第一次設定（已完成）
  await page.click('#sw-setup'); await page.waitForTimeout(150)
  check('切到第一次設定', await visible('#page-setup') && !(await visible('#page-daily')))
  check('標明三步已完成不用重做', (await page.textContent('.gd-done-banner')).includes('已經完成了，不用重做'))
  await page.click('#nav-next'); await page.waitForTimeout(100)
  check('下一步 → 第 1 步', await visible('[data-screen="1"]'))
  await page.click('.gd-progress [data-goto="2"]'); await page.waitForTimeout(100)
  check('點進度到第 2 步', await visible('[data-screen="2"]'))
  await layout('第一次設定第 2 步', '#page-setup'); await shot('2-setup-step2')
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('#dl-btn')])
  const saved = path.join(shotDir, `${name}-download.zip`); await download.saveAs(saved)
  const bytes = fs.readFileSync(saved); const sum = crypto.createHash('sha256').update(bytes).digest('hex'); fs.unlinkSync(saved)
  check('下載檔名', download.suggestedFilename() === 'jcv-podcast-writer-0.4.2.zip', download.suggestedFilename())
  check('下載 bytes 原樣 160116 B／SHA', bytes.length === 160116 && sum === ZIP_SHA, `${bytes.length} ${sum}`)
  r.download = { filename: download.suggestedFilename(), bytes: bytes.length, sha256: sum }
  await page.click('.gd-progress [data-goto="3"]'); await page.click('#nav-next'); await page.waitForTimeout(150)
  const done = await page.textContent('[data-screen="4"]')
  check('完成頁為「三步都已經完成」且說明尚未接通', done.includes('三步都已經完成') && done.includes('系統串接中') && !done.includes('尚未完成／不確定'), done.slice(0, 80))
  await page.click('#nav-prev'); await page.waitForTimeout(100)
  check('上一步 → 第 3 步', await visible('[data-screen="3"]'))
  const setupText = await page.evaluate(() => document.querySelector('#page-setup').innerText)
  check('第一次設定頁沒有工程用語', ['nonce', 'hash', 'lease', 'lineage', 'CI', 'transport', 'SSO'].every(w => !setupText.includes(w)))

  // 成品導覽（V3 原樣）
  await page.click('#sw-tour'); await page.waitForTimeout(150)
  check('切到成品導覽', await visible('#v-use') && !(await visible('#page-setup')) && !(await visible('#page-daily')))
  check('成品導覽標註以首頁狀態為準', (await page.textContent('.gd-tournote')).includes('以最上面的三行狀態為準'))
  await page.click('#tab-week'); await page.waitForTimeout(100)
  check('V3 分頁仍可切換', await visible('#v-week'))
  const tw = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
  check('成品導覽無水平捲動', tw[0] <= tw[1], tw.join('/'))
  await shot('3-tour', { q: 35 })
  await page.click('#sw-daily'); check('切回之後怎麼用', await visible('#page-daily'))
  for (const [hash, sel] of [['#setup', '#page-setup'], ['#tour', '#page-tour'], ['#week', '#page-tour'], ['#daily', '#page-daily']]) {
    await page.goto(url + hash); await page.waitForTimeout(250)
    check(`${hash} 打開對應分頁`, await visible(sel))
  }
  r.requests = [...new Set(r.requests)]
  check('對外請求只有 Google Fonts', r.requests.every(u => u.startsWith('https://fonts.googleapis.com/') || u.startsWith('https://fonts.gstatic.com/')), r.requests.filter(u => !u.includes('fonts.g')).join(' '))
  check('沒有頁面錯誤', r.pageErrors.length === 0, r.pageErrors.join(' | '))
  result.viewports[name] = { viewport, mobile, ...r, requests: r.requests.length, passed: r.checks.filter(c => c.ok).length, total: r.checks.length }
  await ctx.close()
}

await run('desktop-1280', { width: 1280, height: 900 }, false)
await run('mobile-390', { width: 390, height: 844 }, true)
// 模擬 Claude 存檔介面（不是原生 viewer）：有 downloads 時改走它，交出的檔名與 bytes 正確、不觸發一般下載。
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
  await ctx.addInitScript(() => {
    window.__saves = []
    window.claude = { use: async name => name === 'downloads' ? { save: async req => { window.__saves.push({ filename: req.filename, size: req.data.size, hex: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await req.data.arrayBuffer()))).map(x => x.toString(16).padStart(2, '0')).join('') }); return { status: 'saved' } } } : null }
  })
  const page = await ctx.newPage(); let plain = 0; page.on('download', () => { plain += 1 })
  await page.goto(url + '#setup'); await page.waitForTimeout(400)
  await page.click('.gd-progress [data-goto="2"]'); await page.click('#dl-btn'); await page.waitForTimeout(800)
  const saves = await page.evaluate(() => window.__saves)
  result.simulated_host_download = { note: 'stubbed window.claude.use("downloads"); simulation, not the native viewer', saves, plainDownloads: plain,
    ok: saves.length === 1 && saves[0].filename === 'jcv-podcast-writer-0.4.2.zip' && saves[0].size === 160116 && saves[0].hex === ZIP_SHA && plain === 0 }
  await ctx.close()
}
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true })
  const page = await ctx.newPage(); await page.goto(url); await page.waitForTimeout(600)
  await page.screenshot({ path: path.join(shotDir, 'mobile-390-dark-daily.jpg'), fullPage: true, type: 'jpeg', quality: 38 })
  result.dark_screenshot = 'mobile-390-dark-daily.jpg'; await ctx.close()
}
await browser.close()
result.all_passed = Object.values(result.viewports).every(v => !v.failed) && result.simulated_host_download.ok
fs.writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`)
for (const [k, v] of Object.entries(result.viewports)) {
  console.log(`${k}: ${v.passed}/${v.total}`)
  for (const c of v.checks.filter(c => !c.ok)) console.log(`  FAIL ${c.label} ${c.detail}`)
  if (v.console.length) console.log('  console:', v.console.join(' | '))
}
console.log(`simulated host download: ${result.simulated_host_download.ok ? 'PASS' : 'FAIL'}`)
process.exitCode = result.all_passed ? 0 : 1
