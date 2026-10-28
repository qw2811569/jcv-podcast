// 本卡限定的字型修正與後續來源標示；不改共用 renderer 或原週 facts。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { playwrightLaunchOptions } from '../../tools/lib/episode-artifacts.mjs';
import { buildWeeklyTaiwanWatch, loadWeeklyTaiwanWatch, seriesCardFilename, seriesProfileFromName } from '../../tools/lib/weekly-taiwan-watch.mjs';
import { renderWeeklyTaiwanWatchHtml, assertEventCardAccentTypography, assertEventReviewDetailTypography } from '../../tools/lib/weekly-taiwan-watch-render.mjs';

export function updateFontHtml(html) {
  // 移除未使用的同檔 alias；中文標籤明列已載入的本地中文字型。
  const unused = /\s*@font-face\{font-family:'Noto Sans TC';[^}]+\}/g;
  assert.equal([...html.matchAll(unused)].length, 1);
  return html.replace(unused, '')
    .replaceAll("font-family:'Gloock',serif", "font-family:'Gloock','Noto Serif TC',serif")
    .replaceAll("font-family:'PlexMono',monospace", "font-family:'PlexMono','Noto Sans TC Local',monospace")
    .replaceAll("font-family:'PlexMonoB',monospace", "font-family:'PlexMonoB','Noto Sans TC Local',monospace")
    .replaceAll("font-family:'PlexMonoB';", "font-family:'PlexMonoB','Noto Sans TC Local';");
}

export function expectedHtml(base) {
  const input = loadWeeklyTaiwanWatch(base);
  const data = buildWeeklyTaiwanWatch(input, { requireApproval: false });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(base, 'card-data.json'))), data);
  const followup = JSON.parse(fs.readFileSync(path.join(base,'followup-evidence.json')));
  const sourceIds = new Set(followup.sources.map(s => s.source_id));
  const display = structuredClone(data);
  for (const card of [display.cover,...display.cards]) {
    const binding = followup.card_bindings.find(b => b.role === card.role);
    assert(binding,`missing followup binding: ${card.role}`);
    assert.equal(binding.headline,card.headline);
    for (const id of binding.source_ids) assert(sourceIds.has(id),`missing source: ${id}`);
    if (binding.public_source_labels) card.source_labels = binding.public_source_labels;
    // 原機器事實保留；公開回顧的相對時間改成「原週」，避免與更新週混淆。
    if (card.role === 'review-1') card.fact = card.fact.replace('這週','原週');
  }
  const followupHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(base,'followup-evidence.json'))).digest('hex');
  const rendered = updateFontHtml(renderWeeklyTaiwanWatchHtml(display, { reviewStatus: input.editorial.review.status }))
    .replaceAll('雙鴻','<span style="white-space:nowrap">雙鴻</span>')
    .replace('<title>', `<meta name="followup-evidence-sha256" content="${followupHash}">\n  <meta name="update-as-of" content="${followup.as_of}">\n  <title>`);
  return { data, html: rendered };
}

async function render() {
  const base = path.dirname(fileURLToPath(import.meta.url));
  const { data, html } = expectedHtml(base);
  const htmlPath = path.join(base, 'EP60-上週大小事開獎.html');
  fs.writeFileSync(htmlPath, html);
  const profile = seriesProfileFromName(data.series);
  const browser = await chromium.launch(playwrightLaunchOptions(chromium));
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    for (const card of [data.cover, ...data.cards]) {
      const locator = page.locator('.card').nth(card.index - 1);
      const measurement = await locator.evaluate(element => {
        const cr = element.getBoundingClientRect();
        const selectors = ['.top','.series-row','.chapter','.cover-scope','.clock','h1','.fact','.watch-box','.detail-grid','.detail','.detail-text','.known','.foot'];
        const overflow = selectors.flatMap(selector => [...element.querySelectorAll(selector)].flatMap(node => {
          const r = node.getBoundingClientRect();
          const internal = node.matches('.detail,.watch-box') && (node.scrollWidth > node.clientWidth + 2 || node.scrollHeight > node.clientHeight + 2);
          return r.left < cr.left-1 || r.right > cr.right+1 || r.top < cr.top-1 || r.bottom > cr.bottom+1 || internal ? [selector] : [];
        }));
        const styles = selector => [...element.querySelectorAll(selector)].map(node => {
          const s = getComputedStyle(node);
          return { fontSize:s.fontSize, fontWeight:s.fontWeight, lineHeight:s.lineHeight };
        });
        return { width:cr.width, height:cr.height, overflow, watchLabels:styles('.watch-label'), detailLabels:styles('.detail-label'), times:styles('.time'), texts:styles('.detail-text') };
      });
      assert.equal(measurement.width, 1080);
      assert.equal(measurement.height, 1080);
      assert.deepEqual(measurement.overflow, [], `card ${card.index} overflow`);
      if (card.role !== 'cover') {
        assertEventCardAccentTypography(measurement, card.index);
        assertEventReviewDetailTypography({ texts:measurement.texts, labels:measurement.detailLabels }, card.index);
      }
      await locator.screenshot({ path:path.join(base, seriesCardFilename('EP60', card.index, card.role, profile)), animations:'disabled' });
      console.log(`PASS card ${card.index}: 1080×1080、無溢出、既有字級規範`);
    }
  } finally { await browser.close(); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await render();
