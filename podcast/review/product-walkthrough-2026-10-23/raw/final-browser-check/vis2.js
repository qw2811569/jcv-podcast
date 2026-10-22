const { chromium } = require('/opt/node-tools/node_modules/playwright');
const V = ['home', 'prep', 'after', 'fri', 'how'];
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }).catch(() => chromium.launch());
  let bad = 0;
  for (const f of process.argv.slice(2)) for (const [label, vp, scheme] of [['phone390-light', { width: 390, height: 844 }, 'light'], ['desktop1280-dark', { width: 1280, height: 900 }, 'dark']]) {
    const pg = await (await b.newContext({ viewport: vp, colorScheme: scheme })).newPage();
    await pg.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await pg.goto('file://' + f);
    if (label.startsWith('phone')) await pg.click('#vw-phone');
    for (const tab of V) {
      const tb = pg.locator('#tab-' + tab);
      const box = await tb.boundingBox(); const tabVisible = await tb.isVisible();
      await tb.click(); await pg.waitForTimeout(60);
      const vis = await Promise.all(V.map(v => pg.locator('#v-' + v).isVisible()));
      const n = vis.filter(Boolean).length, ok = n === 1 && vis[V.indexOf(tab)] && tabVisible && box.x >= 0 && box.x + box.width <= vp.width;
      const sw = await pg.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      if (!ok || sw[0] > sw[1]) bad++;
      console.log(`${f.split('/').pop()} ${label} tab=${tab} tabButtonVisible=${tabVisible} tabBox=[${Math.round(box.x)},${Math.round(box.x + box.width)}] visiblePanels=${n} visible=${V.filter((v, i) => vis[i]).join(',')} displays=${(await Promise.all(V.map(v => pg.locator('#v-' + v).evaluate(e => getComputedStyle(e).display)))).join(',')} scroll=${sw[0]}/${sw[1]} ${ok && sw[0] <= sw[1] ? 'PASS' : 'FAIL'}`);
    }
  }
  await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
