
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {prepareFutureFridayCardFixture} from 'file:///home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools/testlib/friday-future-authority-fixture.mjs'
import {prepareGenerationFridayCardFixture} from 'file:///home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools/testlib/friday-generation-authority-fixture.mjs'
import {bothMarketsAdvancingSharePct} from 'file:///home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools/lib/hybrid-quadrant-selection.mjs'
const OUT=path.join(process.cwd(),'podcast/review/system-completion-2026-10-24/C14-CI/controller-verify')
for(const [name,prepare] of [['future',prepareFutureFridayCardFixture],['generation',prepareGenerationFridayCardFixture]])test(`native incomplete closure fixture provenance: ${name}`,async t=>{
 const f=await prepare(t),scan=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/biaotai-scan.json'))),pack=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/market-pack.json')))
 const row={fixture:name,scanMetadataMarketAsOf:scan.metadata.market_as_of_date??null,scanMetadataWeekEnd:scan.metadata.week_end,calendarMarketAsOf:scan.market_calendar?.market_as_of_date,packAsOf:pack.as_of,packSessions:pack.session_dates,packRows:pack.rows,errors:{}}
 for(const asOf of ['2026-10-23','2026-10-22']){
  assert.throws(()=>bothMarketsAdvancingSharePct(pack,{episode:60,asOf}),e=>{row.errors[asOf]=e.message;return true})
 }
 assert.match(row.errors['2026-10-23'],/as_of=2026-10-22 不是 2026-10-23/u)
 assert.match(row.errors['2026-10-22'],/必須精確有 twse／tpex 兩列/u)
 fs.writeFileSync(path.join(OUT,`incomplete-closure-${name}.json`),JSON.stringify(row,null,2)+'\n')
})
