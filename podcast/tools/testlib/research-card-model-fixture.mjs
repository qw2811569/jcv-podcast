// Offline model replacement only. Renderer, source checks, producer and every
// gate execute their real implementation against these explicit synthetic inputs.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { renderFridayCarouselDraft } from '../render-friday-carousel-draft.mjs'
import { buildManifest, loadEpisodeContract } from '../lib/episode-contract.mjs'
import { cardSubject, cardSourceSnapshot, draftProjectionDigest } from '../run-podcast-card-job.mjs'
import { fixtureFontPin } from './card-font-fixture-snapshot.mjs'
const sha=x=>crypto.createHash('sha256').update(x).digest('hex')
const digest=x=>sha(JSON.stringify(x))
export function prepareSyntheticCardSources(root) {
 const write=(r,v)=>{fs.mkdirSync(path.dirname(path.join(root,r)),{recursive:true});fs.writeFileSync(path.join(root,r),JSON.stringify(v,null,2)+'\n')}
 const read=r=>JSON.parse(fs.readFileSync(path.join(root,r)))
 const ref=r=>({path:r,sha256:sha(fs.readFileSync(path.join(root,r)))})
 const index=read('data/strategy-evaluation/research-mainline-shadow-index.json'),entry=index.entries[0]
 const scan=read('ep60/biaotai-scan.json')
 for(const row of scan.evidence){row.industry='合成產業';row.metrics.adjusted_return_pct=row.price.adjusted_return_pct}
 write('ep60/biaotai-scan.json',scan)
 const final=read('ep60/selection-finalization.json');final.scan_sha256=ref('ep60/biaotai-scan.json').sha256;write('ep60/selection-finalization.json',final)
 const parentContracts=ref('ep58/forecast-contracts.json'),parent=ref('ep58/published-calls.json')
 const lock={episode:'EP60',scoring_population:{source_episode:'EP58',codes:['1234','5678'],source_contract_snapshot:parentContracts,source_published_snapshot:parent},evaluation_window:{start:'2026-09-29',end:'2026-10-02'},price_window:{start_expected:'2026-09-24',end:'2026-10-02'}}
 write('ep60/definition-lock.json',lock)
 const verdicts=read('ep60/verdicts.computed.json')
 for(const [i,row] of verdicts.results.entries())Object.assign(row,{published_return_pct:i===0?-1:1,excess_pp:i===0?-2:2,return_basis:'previous_close_to_friday_close_total_return'})
 write('ep60/verdicts.computed.json',verdicts)
 const fixed=buildManifest(loadEpisodeContract({podcastDir:root,episodeArg:'ep60'})).artifacts.friday_carousel
 write('ep60/deliverables.json',{episode:60,slot:'fri',artifacts:{friday_carousel:fixed}})
 const authority={contract_version:'research-q1-scanner-q234-v2',copy_bindings:{cover_kicker:{metric:'both_markets_advancing_share_pct',value:50},cover_non_q1_count:{metric:'hybrid_roster_non_q1_count',value:2},cover_q1_count:{metric:'hybrid_roster_q1_count',value:0}},q1:{lane:'research_mainline',capacity:2,stock_ids:[],cash_slots:2,issuance_ref:null,policy_ref:index.active_policy_ref,process_settlement_ref:entry.settlement_ref},q2_q4:{lane:'formal_scanner',stock_ids_by_quadrant:{q2:[],q3:['1234'],q4:['5678']},finalization_ref:ref('ep60/selection-finalization.json')}}
 const q1={state:'MISSED_ISSUANCE',release_blocker:null,research_conclusion:{kind:'CASH',mutually_signed:false},issuance_ref:null,process_settlement_ref:entry.settlement_ref}
 const ranking=scan.evidence.map((r,i)=>({code:r.stock_id,name:r.name,quadrant:i+3,status:i===0?'流出要避':'看戲別當佈局',market:r.market,industry:r.industry,foreign_lots:r.metrics.foreign_lots,trust_lots:r.metrics.trust_lots,adjusted_return_pct:r.price.adjusted_return_pct}))
 const names=['market-pack.json','biaotai-scan.json','selection-finalization.json','research-mainline-shadow-settlement.json','definition-lock.json','verdicts.computed.json','research-mainline-trading-calendar-2026-10-02.json']
 const card={schema_version:1,episode:'EP60',friday_carousel_variant:'core4',draft:true,canonical_frozen_calls_sha256:null,generated_from:{...Object.fromEntries(names.map(n=>[n,ref(`ep60/${n}`).sha256])),'research-mainline-shadow-policy-v3.json':index.active_policy_ref.sha256},q1_research_issuance:q1,hybrid_selection_authority:authority,ranking,matrix:ranking.map(r=>({code:r.code})),empty_quadrants:[1,2],dates:{drafted_at:'2026-10-03T00:30:00+08:00',price_start:'2026-09-24',actual_start:'2026-09-29',as_of:'2026-10-02',selection_slot_date:'2026-10-02',prediction_start:'2026-10-05',prediction_end:'2026-10-08',prediction_sessions:['2026-10-05','2026-10-06','2026-10-07','2026-10-08'],prediction_calendar_note:'2026-10-09 休市；四個交易日'},score:{source_episode:'EP58',items:verdicts.results.map((r,i)=>({stock:`${r.code} ${i===0?'甲':'乙'}`,slot:i===0?'雙賣，流出要避':'看戲別當佈局',verdict:r.verdict,published_return_pct:r.published_return_pct,excess_pp:r.excess_pp,return_basis:r.return_basis}))},q4_disclosure:{card_copy:'④ 合成歷史原件，兩筆分開對帳。'}}
 const window={start:'2026-10-05',end:'2026-10-08'},profiles=JSON.parse(fs.readFileSync(path.join(import.meta.dirname,'../../ep58/forecast-contracts.json')))
 const profileIds=['quadrants-v2.q3-flow-out@1','quadrants-v2.q4-divergence-avoid@3']
 const calls=ranking.map((r,i)=>({call_id:`EP60-${r.code}`,code:r.code,unit:'stock',named_constituents:[`${r.code} ${r.name}`],direction:r.status,quadrant:r.quadrant,window,contract_profile:profileIds[i]}))
 const contracts={schema_version:'forecast-contracts-v2',episode:'EP60',parent_population:'published-calls.json',drafted_at:card.dates.drafted_at,note:'DRAFT：合成測試。',window,selection_policy:{hybrid_selection_authority:authority},benchmark:profiles.benchmark,evaluation_order:profiles.evaluation_order,profile_snapshots:Object.fromEntries(profileIds.map(id=>[id,profiles.profile_snapshots[id]])),contracts:calls.map((c,i)=>({call_id:c.call_id,contract_profile:profileIds[i],stance:c.direction}))}
 const projection={schema_version:'friday-draft-roster-projection-v1',episode:'EP60',drafted_at:card.dates.drafted_at,draft_roster:{episode:'EP60',drafted_at:card.dates.drafted_at,canonical_frozen_calls:null,q1_research_issuance:q1,hybrid_selection_authority:authority,roster_source:ref('ep60/biaotai-scan.json'),calls},draft_contracts:contracts}
 return {card,projection,options:{schema_version:'friday-carousel-render-options-v1',episode:'EP60',revealWindows:{evaluation:lock.evaluation_window,price:{start:lock.price_window.start_expected,end:lock.price_window.end}},closedDayNames:{'2026-10-09':'國慶日'},revealCorrection:null},fixed}
}
export async function drawSyntheticCard(root,input,run,{reviewedAt='2026-10-03(Sat) 00:30:00'}={}) {
 const write=(r,v)=>{fs.mkdirSync(path.dirname(path.join(root,r)),{recursive:true});fs.writeFileSync(path.join(root,r),JSON.stringify(v,null,2)+'\n')}
 for(const [name,value]of Object.entries({'card-data.json':input.card,'draft-roster-projection.json':input.projection,'render-options.json':input.options}))write(`ep60/下週族群風向/${name}`,value)
 await renderFridayCarouselDraft({root,episodeArg:'ep60'})
 const font=await fixtureFontPin(path.join(root,'ep60',input.fixed.source_html))
 write('ep60/card-qa.config.json',{schema_version:2,scopes:{friday_carousel:{allowed_canvas:[[1080,1080]],font_integrity:font}},rhythm_groups:[]})
 let r=run('check-card-process',['ep60','--scope','下週族群風向','--init','--research-role','friday_carousel']);if(r.code)throw Error(r.text)
 const receipt=JSON.parse(fs.readFileSync(path.join(root,'ep60/card-process-receipt.json'))),rev=receipt.reviews.find(r=>r.scope==='下週族群風向')
 const methods=JSON.parse(fs.readFileSync(path.join(root,'ep60/cowork/method-snapshots/manifest.json')))
 rev.reviewers=['Claude offline fixture','Codex offline fixture'];rev.reviewed_at=reviewedAt;rev.audited=[...methods.inputs.filter(i=>['audience_and_tone','voice_profile','card_format_system'].includes(i.role)).map(i=>i.snapshot_path),'ep60/audience-brief.json']
 for(const id of Object.keys(rev.items))rev.items[id]={status:'pass',note:`${id} 合成卡當版原件，fixture，不是實際模型看圖。`}
 rev.items['CARD-COVER-02']={status:'pass',note:'主標：兩市一半上漲，主角仍在觀察？\n具體錨點：兩市廣度50%\n觀眾問題：上漲與買盤能否同步\n淘汰平淡候選：本週報告；缺少衝突'}
 write('ep60/card-process-receipt.json',receipt)
 for(const [name,args]of [['check-visual-signoff',['--sign','Offline fixture reviewer','--scope','下週族群風向']],['check-card-source-alignment',['--record']]]) {r=run(name,['ep60',...args,'--research-role','friday_carousel']);if(r.code)throw Error(r.text)}
}
export function signSyntheticCard(root,file,brief,{attest=false}={}) {
 const nonce=[...brief.matchAll(/CARD_REVIEW_RUN_NONCE: ([a-f0-9]{32})/gu)].at(-1)?.[1]
 const lines={CARD_REVIEW_VERDICT:'ACCEPT',CARD_SUBJECT_SHA256:cardSubject(root,'ep60'),CARD_SOURCE_SHA256:digest(cardSourceSnapshot(root,'ep60')),CARD_REVIEW_RUN_NONCE:nonce}
 if(attest){const rev=JSON.parse(fs.readFileSync(path.join(root,'ep60/card-process-receipt.json'))).reviews.find(r=>r.scope==='下週族群風向');const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;Object.assign(lines,{REVIEWER:path.basename(file).startsWith('claude')?'Claude':'Codex',CARD_PROCESS_RELEASE_SHA256:digest(canonical(rev)),SCOPE_EXTENSION_REVIEW:'v1',REVIEW_SUBJECT_SHA256:/REVIEW_SUBJECT_SHA256: ([a-f0-9]{64})/u.exec(brief)?.[1],DECISION:'PASS'})}
 else lines.CARD_DRAFT_PROJECTION_SHA256=draftProjectionDigest(root,'ep60')
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'Offline fixture signatures; no actual model visual review claimed.\n'+Object.entries(lines).map(([k,v])=>`${k}: ${v}`).join('\n')+'\n')
}
