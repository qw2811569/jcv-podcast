// 本機瀏覽器互動測試（不是 Claude 原生 viewer）：Chromium headless，桌面 1280 與手機 390。
// 用法：node browser-test.mjs <wrapped-html> <screenshot-dir> <result-json>
// 頁面以發佈時的同一 skeleton 包起來後用 file:// 開；不連任何 API／模型／通知，只記錄頁面發出的請求。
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
const result = { browser: `chromium ${browser.version()}`, url_kind: 'file:// (local, wrapped in publish skeleton)', viewports: {} }

async function run(name, viewport, mobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, acceptDownloads: true })
  const page = await ctx.newPage()
  const r = { console: [], pageErrors: [], requests: [], checks: [], screenshots: [] }
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) r.console.push(`${m.type()}: ${m.text()}`) })
  page.on('pageerror', e => r.pageErrors.push(String(e)))
  page.on('request', q => { if (!q.url().startsWith('file:') && !q.url().startsWith('data:') && !q.url().startsWith('blob:')) r.requests.push(q.url()) })
  const check = (label, ok, detail = '') => { r.checks.push({ label, ok: Boolean(ok), detail }); if (!ok) r.failed = true }
  const shot = async label => { const f = path.join(shotDir, `${name}-${label}.jpg`); await page.screenshot({ path: f, fullPage: true, type: 'jpeg', quality: 42 }); r.screenshots.push(path.basename(f)) }
  const layout = async label => {
    const m = await page.evaluate(() => {
      const vis = el => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0 }
      const small = []
      for (const el of document.querySelectorAll('#page-setup button, #page-setup summary, #page-setup label.gd-check, #page-setup .gd-foot a, #page-setup a.gd-linkbtn, .gd-switch button')) {
        if (!vis(el)) continue
        const b = el.getBoundingClientRect()
        if (b.height < 44) small.push(`${el.tagName} "${el.textContent.trim().slice(0, 20)}" h=${b.height.toFixed(1)}`)
      }
      const fonts = []
      for (const el of document.querySelectorAll('#page-setup .gd-screen:not([hidden]) p, #page-setup .gd-screen:not([hidden]) li')) {
        if (!vis(el) || el.closest('figure') || el.closest('.gd-progress')) continue
        const f = parseFloat(getComputedStyle(el).fontSize); if (f < 18) fonts.push(`${f}px "${el.textContent.trim().slice(0, 16)}"`)
      }
      const wide = []
      for (const el of document.querySelectorAll('#page-setup *')) {
        if (!vis(el)) continue
        const b = el.getBoundingClientRect()
        const card = el.parentElement?.closest('.gd-block, figure.gd-fig')
        if (card && el.tagName !== 'svg' && !el.closest('svg')) { const c = card.getBoundingClientRect(); if (b.right > c.right + 0.5) wide.push(`超出卡片 ${el.tagName} ${b.right.toFixed(0)}>${c.right.toFixed(0)}`) }
        if (b.right > innerWidth + 0.5 || b.left < -0.5) wide.push(`${el.tagName}.${el.className?.baseVal ?? el.className} ${b.left.toFixed(0)}..${b.right.toFixed(0)}`)
      }
      return { scrollWidth: document.documentElement.scrollWidth, innerWidth, small, fonts, wide: wide.slice(0, 8) }
    })
    check(`${label}: 無水平捲動`, m.scrollWidth <= m.innerWidth, `${m.scrollWidth}/${m.innerWidth}`)
    check(`${label}: 元素不超出畫面`, m.wide.length === 0, m.wide.join('; '))
    check(`${label}: 可點目標 ≥44px`, m.small.length === 0, m.small.join('; '))
    check(`${label}: 正文 ≥18px（圖說、進度標籤除外）`, m.fonts.length === 0, m.fonts.join('; '))
  }
  const visibleScreen = () => page.evaluate(() => [...document.querySelectorAll('.gd-screen')].filter(s => !s.hidden).map(s => s.dataset.screen).join(','))

  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(800)
  check('預設打開「第一次設定」', await page.isVisible('#page-setup') && !(await page.isVisible('#page-tour')))
  check('預設在開始畫面', (await visibleScreen()) === '0')
  check('上一步在開始畫面停用', await page.isDisabled('#nav-prev'))
  await layout('開始'); await shot('0-start')
  const titles = { 1: '打開「處理資料、做檔案」的開關', 2: '裝上韭菜之聲寫稿包', 3: '連上你的 Google Drive', 4: '三步都做完了嗎？' }
  for (const n of [1, 2, 3, 4]) {
    await page.click('#nav-next'); await page.waitForTimeout(150)
    check(`下一步 → 畫面 ${n}`, (await visibleScreen()) === String(n))
    check(`畫面 ${n} 標題`, (await page.textContent(`[data-screen="${n}"] h2`)).trim() === titles[n])
    if (n <= 3) check(`畫面 ${n} 進度標示目前步驟`, await page.getAttribute(`.gd-progress [data-goto="${n}"]`, 'aria-current') === 'step')
    if (n <= 3) {
      const figs = await page.$$eval(`[data-screen="${n}"] figure svg`, s => s.map(x => x.textContent.includes('操作示意圖')))
      check(`畫面 ${n} 每張圖都標「操作示意圖」`, figs.length > 0 && figs.every(Boolean), `${figs.length} 張`)
    }
    await layout(`畫面${n}`); await shot(`${n}-screen`)
    if (n === 1) { const f = path.join(shotDir, `${name}-1-viewport.jpg`); await page.screenshot({ path: f, type: 'jpeg', quality: 70 }); r.screenshots.push(path.basename(f)) }
    if (n <= 3) {
      const summary = `[data-screen="${n}"] details.gd-help summary`
      await page.click(summary); await page.waitForTimeout(100)
      check(`畫面 ${n}「找不到」可展開`, await page.$eval(`[data-screen="${n}"] details.gd-help`, d => d.open))
      { const f = path.join(shotDir, `${name}-${n}-help-open.jpg`); await page.locator(`[data-screen="${n}"] details.gd-help`).screenshot({ path: f, type: 'jpeg', quality: 70 }); r.screenshots.push(path.basename(f)) }
      await page.click(summary)
    }
  }
  for (const n of [3, 2, 1, 0]) { await page.click('#nav-prev'); await page.waitForTimeout(100); check(`上一步 → 畫面 ${n}`, (await visibleScreen()) === String(n)) }
  await page.click('.gd-progress [data-goto="3"]'); check('點進度跳到第 3 步', (await visibleScreen()) === '3')
  await page.click('.gd-progress [data-goto="2"]'); check('點進度跳到第 2 步', (await visibleScreen()) === '2')

  // 官方直接入口（只開設定頁）
  const hrefs = await page.$$eval('a.gd-linkbtn', as => as.map(a => [a.closest('[data-screen]').dataset.screen, a.href, a.target]))
  check('三步各有官方直接入口連結', JSON.stringify(hrefs) === JSON.stringify([
    ['1', 'https://claude.ai/settings/capabilities', '_blank'], ['2', 'https://claude.ai/customize/skills', '_blank'], ['3', 'https://claude.ai/customize/connectors', '_blank']]), JSON.stringify(hrefs))
  // 下載：真瀏覽器下載事件，存檔後核對大小與內容
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('#dl-btn')])
  const saved = path.join(shotDir, `${name}-download.zip`)
  await download.saveAs(saved)
  const bytes = fs.readFileSync(saved)
  const sum = crypto.createHash('sha256').update(bytes).digest('hex')
  check('下載檔名', download.suggestedFilename() === 'jcv-podcast-writer-0.4.2.zip', download.suggestedFilename())
  check('下載大小 160116 B', bytes.length === 160116, String(bytes.length))
  check('下載內容與原 ZIP 相同', sum === ZIP_SHA, sum)
  r.download = { filename: download.suggestedFilename(), bytes: bytes.length, sha256: sum }
  fs.unlinkSync(saved)
  await page.waitForTimeout(200)
  check('下載後狀態文字', (await page.textContent('#dl-status')).includes('檔案完整'), await page.textContent('#dl-status'))
  await shot('2-after-download')

  // 勾選語意：只存在本機瀏覽器，重新整理後保留；完成頁只說「你勾了」，不說接通
  for (const n of [1, 2]) { await page.click(`.gd-progress [data-goto="${n}"]`); await page.check(`#ck-${n}`) }
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(300)
  await page.click('.gd-progress [data-goto="1"]')
  check('勾選重新整理後保留', await page.isChecked('#ck-1'))
  check('進度標示已勾', await page.$eval('.gd-progress [data-goto="1"]', b => b.classList.contains('done')))
  await page.click('.gd-progress [data-goto="3"]'); await page.check('#ck-3'); await page.click('#nav-next')
  const doneText = await page.textContent('#done-count')
  check('完成頁顯示勾了 3／3 且說明只是備忘', doneText.includes('三步都勾了') && doneText.includes('備忘'), doneText)
  const doneScreen = await page.textContent('[data-screen="4"]')
  check('完成頁口令「三步做完了」', doneScreen.includes('「三步做完了」'))
  check('完成頁說明尚未接通', doneScreen.includes('不代表已經接通') && doneScreen.includes('還在接線'))
  await page.click('[data-screen="4"] details.gd-help summary')
  await layout('完成頁'); await shot('4-done-checked')
  const text = await page.evaluate(() => document.querySelector('#page-setup').innerText)
  const banned = ['nonce', 'hash', 'proof', 'CI', 'canonical', 'transport', 'I1', 'I2', '21tests', '21 項']
  check('設定頁沒有工程用語', banned.every(w => !text.includes(w)), banned.filter(w => text.includes(w)).join(','))

  // 成品導覽分頁（V3 原樣）
  await page.click('#sw-tour'); await page.waitForTimeout(150)
  check('切到成品導覽', await page.isVisible('#v-use') && !(await page.isVisible('#page-setup')))
  await page.click('#tab-week'); await page.waitForTimeout(100)
  check('V3 分頁仍可切換', await page.isVisible('#v-week'))
  const tourWidth = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
  check('成品導覽無水平捲動', tourWidth[0] <= tourWidth[1], tourWidth.join('/'))
  await shot('5-tour')
  await page.click('#sw-setup'); check('切回第一次設定', await page.isVisible('#page-setup'))
  await page.goto(url + '#tour'); await page.waitForTimeout(300)
  check('#tour 直接打開成品導覽', await page.isVisible('#page-tour'))
  await page.evaluate(() => { try { localStorage.clear() } catch {} })
  r.requests = [...new Set(r.requests)]
  check('沒有 Google Fonts 以外的對外請求', r.requests.every(u => u.startsWith('https://fonts.googleapis.com/') || u.startsWith('https://fonts.gstatic.com/')), r.requests.join(' '))
  check('沒有頁面錯誤', r.pageErrors.length === 0, r.pageErrors.join(' | '))
  result.viewports[name] = { viewport, mobile, ...r, passed: r.checks.filter(c => c.ok).length, total: r.checks.length }
  await ctx.close()
}

for (const scheme of ['light']) void scheme
await run('desktop-1280', { width: 1280, height: 900 }, false)
await run('mobile-390', { width: 390, height: 844 }, true)
// 模擬 Claude 原生存檔介面（不是原生 viewer）：只驗頁面在有 downloads 時改走它，且交出的檔名與內容正確、不再觸發一般下載。
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
  await ctx.addInitScript(() => {
    window.__saves = []
    window.claude = { use: async name => name === 'downloads' ? { save: async req => { window.__saves.push({ filename: req.filename, size: req.data.size, hex: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await req.data.arrayBuffer()))).map(x => x.toString(16).padStart(2, '0')).join('') }); return { status: 'saved' } } } : null }
  })
  const page = await ctx.newPage(); let plainDownloads = 0; page.on('download', () => { plainDownloads += 1 })
  await page.goto(url); await page.waitForTimeout(400)
  await page.click('.gd-progress [data-goto="2"]'); await page.click('#dl-btn'); await page.waitForTimeout(800)
  const saves = await page.evaluate(() => window.__saves)
  const status = await page.textContent('#dl-status')
  result.simulated_host_download = { note: 'stubbed window.claude.use("downloads") — simulation, not the native viewer', saves, plainDownloads, status,
    ok: saves.length === 1 && saves[0].filename === 'jcv-podcast-writer-0.4.2.zip' && saves[0].size === 160116 && saves[0].hex === ZIP_SHA && plainDownloads === 0 && status.includes('同意') }
  await ctx.close()
}
// 深色主題只拍一張確認可讀
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: 1, isMobile: true })
  const page = await ctx.newPage(); await page.goto(url); await page.waitForTimeout(600)
  await page.click('#nav-next'); await page.screenshot({ path: path.join(shotDir, 'mobile-390-dark-1-screen.jpg'), fullPage: true, type: 'jpeg', quality: 42 })
  result.dark_screenshot = 'mobile-390-dark-1-screen.jpg'; await ctx.close()
}
await browser.close()
result.all_passed = Object.values(result.viewports).every(v => !v.failed) && result.simulated_host_download.ok
fs.writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`)
for (const [k, v] of Object.entries(result.viewports)) {
  console.log(`${k}: ${v.passed}/${v.total}`)
  for (const c of v.checks.filter(c => !c.ok)) console.log(`  FAIL ${c.label} ${c.detail}`)
  if (v.console.length) console.log('  console:', v.console.join(' | '))
}
console.log(`simulated host download: ${result.simulated_host_download.ok ? 'PASS' : 'FAIL'} ${JSON.stringify(result.simulated_host_download.saves)}`)
process.exitCode = result.all_passed ? 0 : 1
