#!/usr/bin/env node
// Match the data-cutoff technical regime, not the last scheduled checkpoint.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {evaluate,dateLabel} from './engine.mjs'
import {loadInput} from './input.mjs'
import {sha} from './collect.mjs'
import {assertContract} from './contract.mjs'
const here=path.dirname(fileURLToPath(import.meta.url))
const viewFilter=(r,view)=>view==='all_updates'||(view==='handoffs_only'?['start','switch'].includes(r.action):r.nonoverlap_anchor)
export function matchRegime(rows,regime) {
  if(!['up','down'].includes(regime.trend)||!['high','low'].includes(regime.vol)) return {known:false,n:0,settled:0,hits:0,hit_rate:null,pending:0,unresolved:0,cash:0}
  const matched=rows.filter(r=>r.regime.trend===regime.trend&&r.regime.vol===regime.vol)
  const settled=matched.filter(r=>r.status==='settled'),hits=settled.filter(r=>r.hit===true).length
  return {known:true,n:matched.length,settled:settled.length,hits,hit_rate:settled.length?hits/settled.length:null,
    pending:matched.filter(r=>r.status==='pending').length,unresolved:matched.filter(r=>r.status==='unresolved').length,cash:matched.filter(r=>r.status==='cash').length}
}
export function currentContext(input,spec) {
  if(!Array.isArray(input?.dates)||!input.dates.length) throw Error('CONTEXT_CALENDAR_EMPTY')
  assertContract(spec,input)
  const asOf=input.dates.at(-1),historical=evaluate({...input,evaluationStart:spec.evaluation_start})
  // Read ONLY regime fields. Restarted sticky selections are intentionally never exported.
  const current=evaluate({...input,evaluationStart:asOf}).rows[0]
  if(!historical.latest || !current) throw Error('CONTEXT_CHECKPOINT_MISSING')
  const cells=[]
  for(const scope of input.available_scopes) for(const strategy of ['leader','sticky']) for(const horizon of [60,20]) for(const slice of ['all','validation_2025_on']) for(const view of ['all_updates','handoffs_only','nonoverlap_anchors']) {
    const rows=historical.rows.filter(r=>r.scope===scope&&r.strategy===strategy&&r.horizon===horizon&&(slice==='all'||r.slice===slice)&&viewFilter(r,view))
    cells.push({scope,strategy,horizon,slice,view,...matchRegime(rows,current.regime)})
  }
  return {as_of:asOf,as_of_label:dateLabel(asOf),last_scheduled_decision:historical.latest.decision_date_label,
    regime:current.regime,regime_detail:current.regime_detail,cells,
    scope:input.available_scopes,primary_horizon:60,diagnostic_horizon:20,
    limitation:'Only trend and volatility are matched. Supply-demand, inventory, valuation and expectations are NOT matched. Nonoverlapping windows are not independent. This is a retrospective comparison, not a current portfolio decision.',
    six_chain_target_validated:false}
}
export function renderContext(context) {
  const strategy={leader:'單選榜首',sticky:'條件續抱'},view={all_updates:'全部更新',handoffs_only:'新主線／換棒',nonoverlap_anchors:'非重疊評分窗'}
  const trend={up:'上升',down:'下降'},vol={high:'高波動',low:'低波動'}
  return `# 資料截止日的相似技術環境\n\n資料：${context.as_of_label}；最近固定頻率決策：${context.last_scheduled_decision}。兩個時點分開列。\n\n當前技術標籤：**${trend[context.regime.trend]??'未知'}／${vol[context.regime.vol]??'未知'}**。趨勢看加權含息指數相對120日均值；波動看20日日報酬波動相對前252筆波動中位數。\n\n這裡只匹配兩個市場技術條件，尚未匹配產業供需、庫存、估值與預期差。不能稱為完整相同的產業背景。\n\n## 60日主評分：相同技術標籤的歷史判斷\n\n| 策略 | 期間 | 視角 | 所有判斷 | 命中／到期 | 未到期／缺資料／空手 |\n| --- | --- | --- | ---: | ---: | ---: |\n${context.cells.filter(c=>c.horizon===60).map(c=>`| ${strategy[c.strategy]} | ${c.slice==='all'?'全期':'2025年起'} | ${view[c.view]} | ${c.n} | ${c.hits}／${c.settled} | ${c.pending}／${c.unresolved}／${c.cash} |`).join('\n')}\n\n上表母體僅上櫃大類。各視角共享資料，不把它們加總成樣本數；非重疊也不是獨立樣本。小分母直接揭露，不用高百分比當宣傳。20日診斷保留在同名JSON中，不替代60日結論。\n\n六鏈全市場接棒及語意研究增益：未驗證。\n`
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const input=loadInput(path.join(here,'data')),spec=JSON.parse(fs.readFileSync(path.join(here,'spec.json'))),context=currentContext(input,spec)
  context.provenance={source_manifest_sha256:input.manifest_sha256,files:Object.fromEntries(['current-context.mjs','contract.mjs','engine.mjs','input.mjs','spec.json','execution-notes.md'].map(f=>[f,sha(fs.readFileSync(path.join(here,f)))]))}
  fs.mkdirSync(path.join(here,'results'),{recursive:true})
  fs.writeFileSync(path.join(here,'results/current-context.json'),JSON.stringify(context,null,2)+'\n')
  fs.writeFileSync(path.join(here,'results/current-context.md'),renderContext(context))
  console.log(JSON.stringify({as_of:context.as_of_label,regime:context.regime,scope:context.scope,six_chain_target_validated:false}))
}
