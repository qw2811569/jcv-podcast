// 本卡限定補救：共用 renderer 已產生 canonical HTML，僅改載入路徑以讀本地字型。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { playwrightLaunchOptions } from '../../tools/lib/episode-artifacts.mjs';
import { buildWeeklyTaiwanWatch, loadWeeklyTaiwanWatch, seriesProfileFromName, seriesCardFilename } from '../../tools/lib/weekly-taiwan-watch.mjs';
import { renderWeeklyTaiwanWatchHtml, assertEventCardAccentTypography } from '../../tools/lib/weekly-taiwan-watch-render.mjs';
import { installCardFontResourceTracker, readCardFontIntegrity } from '../../tools/lib/card-font-integrity.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.join(dir, 'EP62-每週台股大小事.html');
const input = loadWeeklyTaiwanWatch(dir);
const data = buildWeeklyTaiwanWatch(input, { requireApproval: process.argv.includes('--release') });
const profile = seriesProfileFromName(data.series);
assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'card-data.json'))), data);
assert.equal(fs.readFileSync(htmlPath, 'utf8'), renderWeeklyTaiwanWatchHtml(data, { reviewStatus: input.editorial.review.status }));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const receipt = { method: 'canonical HTML + goto(file://) + original renderer capture CSS', html_sha256: sha(fs.readFileSync(htmlPath)), cards: [] };
const browser = await chromium.launch(playwrightLaunchOptions(chromium));
try {
  for (const card of [data.cover, ...data.cards]) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 });
    try {
      const tracker = await installCardFontResourceTracker(page);
      await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'networkidle' });
      await page.addStyleTag({ content: `.card{display:none!important;margin-top:0!important}.card:nth-of-type(${card.index}){display:flex!important}` });
      const fonts = await page.evaluate(async () => {
        await Promise.allSettled([...document.fonts].map(f => f.load()));
        await document.fonts.ready;
        return [...document.fonts].map(f => ({ family: f.family, status: f.status }));
      });
      assert.ok(fonts.length >= 5 && fonts.every(f => f.status === 'loaded'), 'FontFace load failure: ' + JSON.stringify(fonts));
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const cards = page.locator('.card');
      assert.equal(await cards.count(), 4);
      const locator = cards.nth(card.index - 1);
      const box = await locator.boundingBox();
      assert.ok(box && Math.round(box.width) === 1080 && Math.round(box.height) === 1080);
      const qa = await locator.evaluate(el => {
        const cr = el.getBoundingClientRect();
        const selectors = ['.top', '.series-row', '.chapter', '.cover-scope', '.clock', 'h1', '.fact', '.watch-box', '.detail-grid', '.detail', '.detail-text', '.known', '.foot'];
        const overflow = selectors.flatMap(s => [...el.querySelectorAll(s)].flatMap(n => {
          const r = n.getBoundingClientRect();
          const outside = r.left < cr.left - 1 || r.right > cr.right + 1 || r.top < cr.top - 1 || r.bottom > cr.bottom + 1;
          const internal = n.matches('.detail, .watch-box') && (n.scrollWidth > n.clientWidth + 2 || n.scrollHeight > n.clientHeight + 2);
          return outside || internal ? [s] : [];
        }));
        const styles = s => [...el.querySelectorAll(s)].map(n => {
          const st = getComputedStyle(n);
          return { fontSize: st.fontSize, lineHeight: st.lineHeight, fontWeight: st.fontWeight };
        });
        return { overflow, accent: { watchLabels: styles('.watch-label'), detailLabels: styles('.detail-label'), times: styles('.time') }, detail: { texts: styles('.detail-text'), labels: styles('.detail-label') } };
      });
      assert.deepEqual(qa.overflow, [], `card ${card.index} overflow`);
      if (card.role !== 'cover') {
        assertEventCardAccentTypography(qa.accent, card.index);

      }
      const fontIntegrity = await readCardFontIntegrity(page, tracker);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
      const root = await cdp.send('DOM.getDocument');
      const title = await cdp.send('DOM.querySelector', { nodeId: root.root.nodeId, selector: `.card:nth-of-type(${card.index}) h1` });
      const titleFonts = (await cdp.send('CSS.getPlatformFontsForNode', { nodeId: title.nodeId })).fonts;
      assert.ok(titleFonts.length && titleFonts.every(f => f.isCustomFont), 'Title fell back to system fonts');
      const out = path.join(dir, seriesCardFilename('EP62', card.index, card.role, profile));
      await locator.screenshot({ path: out, animations: 'disabled' });
      const dataUrl = 'data:image/png;base64,' + fs.readFileSync(out).toString('base64');
      const thumbnailBytes = await page.evaluate(async url => {
        const img = new Image(); img.src = url; await img.decode();
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 240;
        const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, 240, 240);
        return canvas.toDataURL('image/png').split(',')[1];
      }, dataUrl);
      const thumbnail = path.basename(out).replace('.png', '-240.png');
      const thumbnailPath = path.resolve('data/card-jobs/ep62/codex-watch-release', thumbnail);
      fs.writeFileSync(thumbnailPath, Buffer.from(thumbnailBytes, 'base64'));
      const textQa = await locator.evaluate(el => {
        const lines = n => n ? Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)) : null;
        const dates = [...el.innerText.matchAll(/(\d{4}-\d{2}-\d{2})\((Sun|Mon|Tue|Wed|Thu|Fri|Sat)\)/g)].map(m => ({label:m[0], ok:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(m[1]+'T12:00:00Z').getUTCDay()] === m[2]}));
        return {headline:el.querySelector('h1').innerText, headlineLines:lines(el.querySelector('h1')), watchLines:lines(el.querySelector('.watch')), dates};
      });
      assert.ok(textQa.dates.every(d => d.ok), 'date/weekday mismatch');
      if (card.role !== 'cover') assert.ok(textQa.headlineLines <= 2 && textQa.watchLines <= 2, 'headline/watch line overflow');
      receipt.cards.push({ thumbnail, thumbnail_sha256:sha(fs.readFileSync(thumbnailPath)), textQa, role: card.role, file: path.basename(out), sha256: sha(fs.readFileSync(out)), fonts, titleFonts, fontIntegrity, dimensions: [1080, 1080], overflow: qa.overflow });
      console.log(`CAPTURE PASS ${card.index}/4 ${path.basename(out)} — all FontFaces loaded, title uses embedded fonts`);
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
fs.writeFileSync(path.resolve('data/card-jobs/ep62/codex-watch-release/font-capture-receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
