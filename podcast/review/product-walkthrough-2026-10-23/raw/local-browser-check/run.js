const { chromium } = require('/opt/node-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' + (require('fs').existsSync('/opt/pw-browsers/chromium/chrome') ? '/chrome' : '') }).catch(async () => chromium.launch());
  const out = [];
  for (const [label, vp, scheme] of [['phone390-light', { width: 390, height: 844 }, 'light'], ['desktop1280-dark', { width: 1280, height: 900 }, 'dark']]) {
    const ctx = await b.newContext({ viewport: vp, colorScheme: scheme });
    const pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await pg.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await pg.goto('file://' + process.argv[2]);
    const overflow = async (tag) => { const v = await pg.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); out.push(`${label} ${tag} scrollWidth=${v[0]} clientWidth=${v[1]} ${v[0] <= v[1] ? 'NO_OVERFLOW' : 'OVERFLOW'}`); };
    const toast = async () => (await pg.textContent('#toast')).trim();
    const click = async (sel, note) => { await pg.click(sel); await pg.waitForTimeout(80); out.push(`${label} click ${note} -> toast="${await toast()}"`); };
    await overflow('home');
    if (label.startsWith('phone')) await click('#vw-phone', 'phone view');
    await click('[data-go="prep"]', 'entry 準備節目');
    // missing material scenario
    await pg.click('#tab-how'); await click('[data-scen="missing"]', 'scenario 缺素材');
    await click('[data-act="see-scen"]', 'see scenario');
    out.push(`${label} missing-notice visible=${await pg.isVisible('text=還缺一份素材')} next-disabled=${await pg.isDisabled('[data-act="next"]')}`);
    await click('[data-act="fix-missing"]', 'fix missing');
    await click('[data-act="next"]', 'to two drafts'); await click('[data-act="next"]', 'to compare');
    out.push(`${label} diff-marks=${await pg.locator('mark.diff').count()}`); await overflow('compare');
    await click('[data-act="next"]', 'to edit');
    await click('[data-act="edit"][data-k="A"]', 'edit A');
    await pg.fill('#ed-title-A', '示範：我改過的標題'); await pg.fill('#ed-seg-A-1', '示範：我改寫的第二段。');
    await click('[data-act="save"][data-k="A"]', 'save A');
    out.push(`${label} A-edit-disabled-after-save=${await pg.isDisabled('[data-act="edit"][data-k="A"]')} quota-text=${await pg.isVisible('text=修改機會已用完')}`);
    await click('[data-act="next"]', 'to adopt');
    await click('[data-act="pick"][data-k="A"]', 'pick A'); await click('[data-act="adopt"]', 'confirm adopt A');
    await click('[data-act="adopt-again"]', 'adopt again (dup)');
    out.push(`${label} pick-buttons-disabled=${await pg.isDisabled('[data-act="pick"][data-k="B"]')}`);
    await click('[data-act="next"]', 'to checks'); await pg.click('[data-act="run-checks"]'); await pg.waitForTimeout(2300);
    out.push(`${label} checks-pass=${await pg.isVisible('text=可以錄了（示範）')} toast="${await toast()}"`);
    await click('#v-prep [data-go="after"]', 'go after');
    await click('[data-act="record"]', 'simulate recorded');
    await click('[data-act="try-edit-locked"]', 'try edit locked');
    await click('[data-filter="missing"]', 'filter 待補');
    out.push(`${label} filtered-cards=${await pg.locator('#cards12 .thumb').count()}`);
    await click('[data-filter="all"]', 'filter all');
    await pg.click('#cards12 .thumb >> nth=3'); await pg.waitForTimeout(80);
    out.push(`${label} dialog-open=${await pg.evaluate(() => document.querySelector('#card-dlg').open)} title="${await pg.textContent('#dlg-title')}"`);
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(80);
    out.push(`${label} dialog-after-esc=${await pg.evaluate(() => document.querySelector('#card-dlg').open)}`);
    out.push(`${label} history-ep65-clickable=${await pg.locator('.history button').count()}`);
    await click('#tab-fri', 'tab 週五');
    for (const [sc, t] of [['all', '2100'], ['one', '2030'], ['one', '2100'], ['two', '2200'], ['thu', '2200']]) {
      await pg.click(`[data-fscen="${sc}"]`); await pg.click(`[data-ftime="${t}"]`); await pg.waitForTimeout(50);
      out.push(`${label} friday ${sc}@${t}: ${(await pg.textContent('#fri-alert .notice')).trim()}`);
    }
    await overflow('friday');
    // keyboard: arrow through tabs
    await pg.focus('#tab-fri'); await pg.keyboard.press('ArrowRight'); out.push(`${label} keyboard ArrowRight -> ${await pg.evaluate(() => document.activeElement.id)}`);
    // tour
    await click('#tour-start-2', 'tour start'); for (let i = 0; i < 9; i++) { await pg.click('#tour-next'); await pg.waitForTimeout(60); }
    out.push(`${label} tour-closed=${await pg.isHidden('#tour')} toast="${await toast()}"`);
    await click('#reset-all', 'reset');
    out.push(`${label} after-reset view=${await pg.evaluate(() => document.querySelector('#v-home').hidden ? 'not-home' : 'home')} recorded-reset=${await pg.isVisible('text=尚未錄')}`);
    await overflow('end');
    await pg.screenshot({ path: process.argv[3] + `/${label}.png`, fullPage: false });
    out.push(`${label} errors=${JSON.stringify(errs)}`);
    await ctx.close();
  }
  await b.close(); console.log(out.join('\n'));
})().catch(e => { console.error(e); process.exit(1); });
