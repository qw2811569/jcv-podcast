import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { prepareFutureFridayCardFixture } from '../testlib/friday-future-authority-fixture.mjs'

// Authority fixtures need a future wall clock, but renderer settling also needs
// that clock to advance. A frozen Date makes a real Chromium timeout depend on
// unrelated suite load (or never expire at all).
const progressingDateSource = iso => `const NativeDate=Date;const epoch=NativeDate.parse(${JSON.stringify(iso)});const started=performance.now();globalThis.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[epoch+performance.now()-started]))}static now(){return epoch+performance.now()-started}}`
function useProgressingFixtureClock(t, now) {
  t.mock.timers.reset()
  const NativeDate = Date
  const epoch = now.getTime(), started = performance.now()
  globalThis.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [epoch + performance.now() - started])) }
    static now() { return epoch + performance.now() - started }
  }
  Object.setPrototypeOf(now, globalThis.Date.prototype)
  t.after(() => { globalThis.Date = NativeDate })
}

test('production renderer supplies native policy before any review; prereview inspection is repeatable and read-only', {timeout:240000}, async t => {
  const f = await prepareFutureFridayCardFixture(t, {q1:'issued'})
  useProgressingFixtureClock(t, f.now)
  const clockStarted = Date.now()
  await new Promise(resolve => setTimeout(resolve, 40))
  assert.ok(Date.now() - clockStarted >= 20, 'future fixture wall clock must advance while real renderer/font work settles')
  const { bindResearchCardOwner } = await import(pathToFileURL(path.join(f.root,'tools/lib/research-card-lane.mjs')).href)
  bindResearchCardOwner(f.root,f.episode)
  await f.prepareDraft()
  const config = path.join(f.root, 'ep60/card-qa.config.json')
  assert.ok(fs.existsSync(config), 'ordinary production renderer must supply native font policy')
  const policy = JSON.parse(fs.readFileSync(config)).scopes.friday_carousel.font_integrity
  for (const key of ['declarations','localFonts','platformFonts','remoteResources']) assert.match(policy[key], /^[a-f0-9]{64}$/u)
  const { prereviewFridayCarouselQa } = await import(pathToFileURL(path.join(f.root, 'tools/lib/friday-prereview-qa.mjs')).href)
  // A retained audio original is unrelated to the card/freezer input graph.
  // Do not copy it (or follow its storage alias) into the inspection overlay.
  fs.mkdirSync(path.join(f.root,f.episode,'published-audio'),{recursive:true})
  fs.symlinkSync(path.join(f.root,'retained-audio-not-card-input'),path.join(f.root,f.episode,'published-audio/original.mp3'))
  const before = fs.readFileSync(config)
  for (let n=0;n<2;n++) assert.equal((await prereviewFridayCarouselQa({root:f.root,episodeArg:f.episode,now:f.now})).status, 'READY')
  assert.deepEqual(fs.readFileSync(config), before)
  for (const name of ['frozen-calls.json','forecast-contracts.json','published-calls.json']) assert.equal(fs.existsSync(path.join(f.root,f.episode,name)), false)
})

for (const defect of ['missing-QA','wrong-number','OS-fallback-drift']) {
  test(`coordinator refuses ${defect} before either paid review`, {timeout:240000}, async t => {
    const f = await prepareFutureFridayCardFixture(t,{q1:'issued'})
    useProgressingFixtureClock(t, f.now)
    const local = await import(pathToFileURL(path.join(f.root,'tools/run-podcast-card-job.mjs')).href)
    f.write('synthetic-clock.mjs',progressingDateSource(f.now.toISOString()))
    const calls=[]
    const runner = async (file,args,options) => {
      const tool=path.basename(args[0] ?? '')
      if (tool.startsWith('launch-')) {
        const prompt=fs.readFileSync(args.at(-1),'utf8')
        if (!prompt.includes('這次只有產製')) {calls.push('PAID_REVIEW');assert.fail('invalid candidate reached paid reviewer')}
        calls.push('production')
        await f.prepareDraft()
        const config=path.join(f.root,'ep60/card-qa.config.json')
        if (defect==='missing-QA') fs.unlinkSync(config)
        if (defect==='OS-fallback-drift') {
          const value=JSON.parse(fs.readFileSync(config));value.scopes.friday_carousel.font_integrity.platformFonts='0'.repeat(64)
          fs.writeFileSync(config,JSON.stringify(value))
        }
        if (defect==='wrong-number') {
          const html=path.join(f.root,'ep60/下週族群風向/EP60-下週族群風向.html')
          const original=fs.readFileSync(html,'utf8')
          assert.ok(original.includes('data-role="matrix"'))
          fs.writeFileSync(html,original.replace(/(data-role="matrix"[\s\S]*?)(\d+\.\d+)%/u,'$1999.99%'))
          assert.notEqual(fs.readFileSync(html,'utf8'),original)
        }
        fs.appendFileSync(options.log,'SYNTHETIC production only; real renderer, no font mock or reviewer\n')
        return {code:0,group_gone:true}
      }
      const {spawnSync}=await import('node:child_process')
      const r=spawnSync(file,args,{cwd:options.cwd,env:{...options.env,NODE_OPTIONS:`${options.env?.NODE_OPTIONS??''} --import=${pathToFileURL(path.join(f.root,'synthetic-clock.mjs')).href}`.trim()},encoding:'utf8',timeout:120000})
      fs.appendFileSync(options.log,(r.stdout??'')+(r.stderr??''))
      return {code:r.status??1,group_gone:true}
    }
    const result=await local.runFridayCardScope({podcastDir:f.root,workspaceRoot:f.root,episodeArg:f.episode,role:'friday_carousel',now:f.now,clock:()=>f.now,runner,diskSpace:()=>({ok:true}),producerBusy:()=>false})
    t.diagnostic(JSON.stringify({defect,status:result.status,reason:result.reason,input_errors:result.input_errors,steps:result.steps,calls}))
    assert.deepEqual(calls,['production'])
    assert.notEqual(result.status,'CARDS_VERIFIED')
    assert.equal(result.draft_archive,undefined)
    for (const name of ['frozen-calls.json','forecast-contracts.json','published-calls.json']) assert.equal(fs.existsSync(path.join(f.root,f.episode,name)),false)
  })
}
