const { chromium } = require('/opt/node-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium/chrome' }).catch(() => chromium.launch());
  for (const f of process.argv.slice(2)) {
    const pg = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await pg.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await pg.goto('file://' + f);
    for (const tab of ['home', 'prep', 'after', 'fri', 'how']) {
      await pg.click('#tab-' + tab); await pg.waitForTimeout(60);
      const r = [];
      for (const v of ['home', 'prep', 'after', 'fri', 'how']) {
        const loc = pg.locator('#v-' + v);
        r.push(`${v}:hidden=${await loc.evaluate(e => e.hidden)},display=${await loc.evaluate(e => getComputedStyle(e).display)},isVisible=${await loc.isVisible()}`);
      }
      const n = (await Promise.all(['home', 'prep', 'after', 'fri', 'how'].map(v => pg.locator('#v-' + v).isVisible()))).filter(Boolean).length;
      console.log(`${f.split('/').pop()} tab=${tab} visiblePanels=${n} | ${r.join(' ; ')}`);
    }
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
