import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
const W = path.resolve(import.meta.dirname, '..')
const { prepareSyntheticCardSources, drawSyntheticCard, signSyntheticCard } = await import(`${W}/testlib/research-card-model-fixture.mjs`)
const { writeSelectionValidationReport } = await import(`${W}/selection-validation.mjs`)
const { prepareFridayRelease } = await import(`${W}/prepare-friday-release.mjs`)
const { freezeBoundMethods } = await import(`${W}/lib/bound-method-snapshots.mjs`)
const { checkCoworkStaged } = await import(`${W}/check-cowork-staged.mjs`)
const { acquireGuard, releaseGuard } = await import(`${W}/cowork-session-guard.mjs`)
const { promoteAudienceBrief } = await import(`${W}/promote-audience-brief.mjs`)
const { audienceBriefFromValues, CANONICAL_METHOD_DOCS } = await import(`${W}/testlib/audience-brief-fixture.mjs`)
const { currentCanonicalRefs, readCanonicalAudienceVersion } = await import(`${W}/lib/audience-tone-contract.mjs`)
const { productionTick } = await import(`${W}/run-podcast-production-tick.mjs`)
const { runCardJob } = await import(`${W}/run-podcast-card-job.mjs`)
const { researchFridayFixture } = await import(`${W}/testlib/research-card-integration-fixture.mjs`)
const { buildCoworkBrief, writeCoworkBrief } = await import(`${W}/build-cowork-brief.mjs`)
const sha = x => crypto.createHash('sha256').update(x).digest('hex')

// Setup copied from research-card-integration.test.mjs exerciseNaturalTick (manual flavour: no legacy receipt,
// no concurrent author write), so the only difference from the施工者's native fixture is codex REJECT in round 1.
export async function recoveryFixture(t, {normal=false, rejectFirst=true}={}) {
  const f = researchFridayFixture(process.env.BUG45_SAVE ? {after:()=>{}} : t)
  if(process.env.BUG45_SAVE) console.log('BUG45_FIXTURE_ROOT='+f.root)
  const write = (rel, v) => { fs.mkdirSync(path.dirname(path.join(f.root, rel)), { recursive: true }); fs.writeFileSync(path.join(f.root, rel), typeof v === 'string' ? v : JSON.stringify(v, null, 2) + '\n') }
  for (const [rel, v] of Object.entries(CANONICAL_METHOD_DOCS)) write(rel, v)
  const input = prepareSyntheticCardSources(f.root)
  if(normal) {
    seedIssuedFriday(f.root,input)
    const registry=JSON.parse(fs.readFileSync(path.join(f.root,'episode-registry.json')))
    registry.episodes.ep58={episode:58,air_date:'2026-09-25',weekday:'fri',slot_type:'fri',previous_published_episode:'ep57',status:'published',exception:null}
    write('episode-registry.json',registry)
    write('ep58/event-forward-register.json',{schema_version:'friday-event-forward/v1',episode:'ep58',air_date:'2026-09-25',status:'recording_ready',events:[]})
  }
  writeSelectionValidationReport({ podcastDir: f.root, episodeArg: 'ep60', now: new Date('2026-10-02T18:31:00+08:00') })
  const brief = buildCoworkBrief({ podcastDir: f.root, episodeArg: 'ep60', phase: 'research', dailyAnalysis: f.daily })
  writeCoworkBrief({ podcastDir: f.root, episodeArg: 'ep60', phase: 'research', brief })
  const bound = sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/brief.research.json')))
  freezeBoundMethods({ podcastDir: f.root, episode: 'ep60', briefSha256: bound })
  write('ep60/cowork/source-freeze.json', { schema_version: 'podcast-source-freeze/v1', episode: 'ep60', brief_research_sha256: bound })
  if(!normal) write('ep60/cowork/staged/research-pack.md', brief.output_contract.required_sections.map(h => `## ${h}\n\n合成離線研究；證據、反證、驗證點。`).join('\n\n'))
  for (const name of ['event-review-verdicts.json', 'event-forward-register.json']) write(`ep60/cowork/staged/${name}`, fs.readFileSync(path.join(f.root, 'ep60', name), 'utf8'))
  if(!normal) assert.equal(checkCoworkStaged({ podcastDir: f.root, episodeArg: 'ep60', phase: 'research' }).ok, true)
  if(!normal) write('ep60/cowork/author-transaction.json', { schema_version: 'podcast-author/v1', episode: 'ep60', window: '18:30', attempt: 1 })
  write('data/author-jobs/ep60/fixture-research.log', 'Offline fixture model: research child completed.\n')
  const writingInputs = normal ? [] : [['staged_research_pack', 'ep60/cowork/staged/research-pack.md'], ['event_review_verdicts', 'ep60/event-review-verdicts.json'], ['event_forward_register', 'ep60/event-forward-register.json']].map(([role, p]) => { const raw = fs.readFileSync(path.join(f.root, p)); return { role, path: p, sha256: sha(raw), bytes: raw.length } })
  if(!normal) write('ep60/cowork/brief.writing.json', { episode: 'ep60', phase: 'writing', required_inputs: writingInputs })
  if(!normal) write('data/author-jobs/ep60/latest.json', { schema_version: 'podcast-author/v1', episode: 'ep60', phase: 'writing', window: '18:30', status: 'AUTHOR_CHILD_FAILED', source_sha256: { writing_brief: sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/brief.writing.json'))) }, child: { phase: 'writing', group_gone: true, finished_at: '2026-10-02T18:32:00+08:00' }, steps: [{ label: 'author-writing', code: 1, group_gone: true, log: 'data/author-jobs/ep60/fixture-research.log' }] })
  const guard = normal ? null : acquireGuard({ podcastDirArg: f.root, episodeArg: 'ep60', actor: 'claude-code' })
  const audience = audienceBriefFromValues({ episode_label: 'EP60', audience_version: readCanonicalAudienceVersion(f.root, 60), canonical_refs: currentCanonicalRefs(f.root, 60), carousel_scopes: ['下週族群風向', '每週台股大小事', '上週大小事開獎'] }, { episode: 'ep60', checkpoint: '2026-10-08(Thu) 台股收盤驗證點' })
  audience.carousel_scopes = audience.carousel_scopes.map(scope => scope.scope === '下週族群風向' ? scope : { ...scope, audience_binding: 'override', named_subject: '已發生事件與個股結果', current_conflict: '新聞已發生，股價與獲利未同步', stock_or_financial_payoff: '連回營收與獲利', next_public_checkpoint: '2026-10-08(Thu) 台股收盤對帳' })
  if(!normal) write('ep60/cowork/staged/audience-brief.json', audience)
  if(!normal) assert.equal(promoteAudienceBrief({ podcastDir: f.root, episodeArg: 'ep60', guardToken: guard.token, producers: [{ phase: 'research', attempt: 1, sha256: sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/staged/audience-brief.json'))) }], trigger: 'fixture-research-complete', now: () => new Date('2026-10-02T18:31:00+08:00') }).status, 'PROMOTED')
  if(!normal) releaseGuard({ podcastDirArg: f.root, episodeArg: 'ep60', token: guard.token })
  if(normal) await failAuthorWriting(f.root,brief,audience)
  fs.cpSync(W, path.join(f.root, 'tools'), { recursive: true })
  fs.symlinkSync(path.resolve(W, '../../node_modules'), path.join(f.root, 'node_modules'), 'dir')
  const run = (name, args, env = process.env) => { const r = spawnSync(process.execPath, [path.join(f.root, 'tools', name + '.mjs'), ...args], { cwd: f.root, encoding: 'utf8', env }); return { code: r.status ?? 1, text: r.stdout + r.stderr } }
  const launches = []
  let rejectCodex = rejectFirst
  let clock = new Date('2026-10-02T19:00:00+08:00')
  const runner = async (file, args, options = {}) => {
    const old = process.env.JCV_CARD_WRITER_LEASE; process.env.JCV_CARD_WRITER_LEASE = options.env.JCV_CARD_WRITER_LEASE
    try {
      const script = path.basename(args[0] ?? ''), briefFile = args.at(-1)
      if (script.startsWith('launch-')) {
        launches.push(path.basename(briefFile))
        const text = fs.readFileSync(briefFile, 'utf8'), job = path.join(f.root, 'data/research-card-jobs/ep60'), attempt = JSON.parse(fs.readFileSync(path.join(job, 'latest.json'))).attempts
        const attest = path.basename(briefFile).includes('release-attestation')
        if (/producer-\d+\.md$/u.test(briefFile)) await drawSyntheticCard(f.root, input, (name, a) => run(name, a, options.env), {reviewedAt:normal?clock.toISOString():undefined})
        const provider = script.includes('claude') ? 'claude' : 'codex'
        const confirmation=/manual-draft-confirm/u.test(briefFile)
        const target = confirmation ? /若不同意請在 (.+?\.md)/u.exec(text)[1] : attest ? path.join(f.root, `ep60/reviews/${provider}-release-attest-${attempt}.md`) : path.join(job, `${provider}${path.basename(briefFile).startsWith('claude-final-') ? '-final' : ''}-review-${attempt}.md`)
        signSyntheticCard(f.root, target, text, { attest })
        if(confirmation)fs.appendFileSync(target,`REVIEWER: ${provider==='claude'?'Claude':'Codex'}\n`)
        if (rejectCodex && provider === 'codex') fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replace('CARD_REVIEW_VERDICT: ACCEPT', 'CARD_REVIEW_VERDICT: REJECT'))
        fs.appendFileSync(options.log, 'Offline fixture model call, no live model spend.\n'); return { code: 0, group_gone: true }
      }
      if (script === 'prepare-friday-release.mjs') {
        const result = prepareFridayRelease({ podcastDir: f.root, episodeArg: 'ep60', mode: 'promote', now: clock, clock: () => clock, acceptedPath: args[args.indexOf('--accepted') + 1] })
        fs.appendFileSync(options.log, JSON.stringify(result) + '\n'); return { code: result.status === 'PREPARED' ? 0 : 1, error: result.error }
      }
      const r = spawnSync(file, args, { cwd: options.cwd, encoding: 'utf8', env: options.env }); fs.appendFileSync(options.log, (r.stdout ?? '') + (r.stderr ?? '')); return { code: r.status ?? 1, error: r.error?.message, group_gone: true }
    } catch (error) { fs.appendFileSync(options.log, error.stack + '\n'); return { code: 1, error: error.message, group_gone: true } }
    finally { if (old === undefined) delete process.env.JCV_CARD_WRITER_LEASE; else process.env.JCV_CARD_WRITER_LEASE = old }
  }
  const tick = now => {clock=new Date(now); return productionTick({ cards: () => runCardJob({ podcastDir: f.root, workspaceRoot: f.root, now: new Date(now), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner }), delivery: async () => ({ status: 'AUTHOR_TRANSACTION_BLOCKED' }) })}
  const scopeState = () => JSON.parse(fs.readFileSync(path.join(f.root, 'data/research-card-jobs/ep60/latest.json')))
  return { f, input, tick, runner, launches, scopeState, accept: () => { rejectCodex = false } }
}


function seedIssuedFriday(root,input) {
 const read=rel=>JSON.parse(fs.readFileSync(path.join(root,rel)))
 const write=(rel,value)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n')}
 const ref=rel=>({path:rel,sha256:sha(fs.readFileSync(path.join(root,rel)))})
 const index=read('data/strategy-evaluation/research-mainline-shadow-index.json')
 const names={MAINLINE:'thesis',UNIVERSE:'candidate-universe',CODEX_MEMO:'codex',CLAUDE_MEMO:'claude',MUTUAL_REVIEW:'mutual-review',CALENDAR:'trading-calendar'}
 const refs=Object.entries(names).map(([role,name])=>{
  const rel=`ep60/research-mainline-${name}-2026-10-02.${['UNIVERSE','CALENDAR'].includes(role)?'json':'md'}`
  if(role!=='CALENDAR')write(rel,role==='UNIVERSE'?{
   contract_version:'research-mainline-candidate-universe-v1',strategy_id:'research-mainline-shadow-v1',episode:'ep60',selection_date:'2026-10-02',evidence_as_of:'2026-10-02',
   discovery_window:{start_date:'2026-10-05',end_date:'2026-10-09'},coverage:{channels:['MOPS_WINDOW','SUPPLY_CHAIN_PEERS'],markets:['TWSE','TPEx'],full_market_exhaustiveness_claimed:false,statement:'Offline synthetic comparison, no external quotes.'},
   candidates:[{stock_id:'3189',name:'合成甲',market:'TPEx',origins:['MOPS_WINDOW'],event_dates:['2026-10-07(Wed)'],supply_chain_role:'合成供應鏈',disposition:'DEEP_DIVE',reason:'Offline comparison'},{stock_id:'3037',name:'合成乙',market:'TWSE',origins:['SUPPLY_CHAIN_PEER'],event_dates:[],supply_chain_role:'同業',disposition:'PEER_COMPARISON',reason:'Offline peer'}],deep_dive_stock_ids:['3189']
  }:`Offline synthetic ${role} issuance source, no live model or market claim.\n`)
  return {role,...ref(rel)}
 })
 const issuance={contract_version:'research-mainline-shadow-issuance-v3',strategy_id:'research-mainline-shadow-v1',episode:'ep60',cohort_kind:'WEEKLY',sequence:1,status:'FROZEN',selection_date:'2026-10-02',issued_at:'2026-10-02T18:00:00+08:00',evidence_as_of:'2026-10-02',policy_ref:index.active_policy_ref,
  execution:{entry_date:'2026-10-05',entry_timing:'FIRST_TRADING_DAY_OPEN',exit_date:'2026-10-08',skipped_closed_dates:['2026-10-09'],friday_close_entry_allowed:false},calls:[{kind:'CASH',reason:'Offline research rejected synthetic candidates.',reentry_checkpoint:'2026-10-07(Wed) synthetic next checkpoint'}],source_refs:refs}
 write('ep60/research-mainline-shadow-issuance.json',issuance)
 index.entries[0].issuance_ref=ref('ep60/research-mainline-shadow-issuance.json');index.entries[0].settlement_ref=null
 write('data/strategy-evaluation/research-mainline-shadow-index.json',index)
 fs.unlinkSync(path.join(root,'ep60/research-mainline-shadow-settlement.json'))
 const q1={state:'CASH',release_blocker:null,issuance_ref:index.entries[0].issuance_ref}
 const authority=input.card.hybrid_selection_authority
 authority.q1.issuance_ref=index.entries[0].issuance_ref;delete authority.q1.process_settlement_ref
 for(const value of [input.card,input.projection.draft_roster])value.q1_research_issuance=q1
 input.card.dates.drafted_at='2026-10-02T18:40:00+08:00';input.projection.drafted_at=input.card.dates.drafted_at;input.projection.draft_roster.drafted_at=input.card.dates.drafted_at;input.projection.draft_contracts.drafted_at=input.card.dates.drafted_at
 delete input.card.generated_from['research-mainline-shadow-settlement.json']
 input.card.generated_from['research-mainline-shadow-issuance.json']=index.entries[0].issuance_ref.sha256
}

export async function resumeAndAdopt(root,now=new Date('2026-10-02T19:10:00+08:00')) {
 const {runAuthorJob}=await import('../run-podcast-author-job.mjs')
 const {inspectCoworkHandoff}=await import('../run-cowork-handoff.mjs')
 const {adoptSyntheticFullManuscript}=await import('./research-card-full-fixture.mjs')
 const read=rel=>fs.readFileSync(path.join(root,rel))
 const write=(rel,value)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n')}
 const previous=JSON.parse(read('data/author-jobs/ep60/latest.json'))
 assert.equal(previous.status,'AUTHOR_CHILD_FAILED')
 assert.equal(previous.model_calls,2)
 // Real prepare generates the complete writing brief, under runAuthorJob's guard.
 const prepare=()=>{
  const brief=buildCoworkBrief({podcastDir:root,episodeArg:'ep60',phase:'writing'})
  writeCoworkBrief({podcastDir:root,episodeArg:'ep60',phase:'writing',brief})
  return {code:0}
 }
 prepare()
 const authority={schema_version:'podcast-author-resume/v1',authorization_id:crypto.randomUUID(),episode:'ep60',
  owner_authorization:'Offline fixture only: synthetic owner writing-once grant; no production authority.',
  authorized_at:'2026-10-02T19:05:00+08:00',expires_at:'2026-10-02T20:05:00+08:00',scope:'writing-once',
  expected_state_sha256:sha(read('data/author-jobs/ep60/latest.json')),expected_transaction_sha256:sha(read('ep60/cowork/author-transaction.json'))}
 write('resume.json',authority)
 assert.equal(inspectCoworkHandoff({podcastDir:root,episodeArg:'ep60',now}).state,'WRITING_REQUIRED')
 const runner=async(file,args,opts)=>{
  assert.equal(file,'/bin/bash');assert.match(path.basename(args[0]),/^launch-/u)
  const child=spawnSync(process.execPath,['-e','0']);opts.onSpawn?.({pid:child.pid,pgid:child.pid})
  const script='# 第一段｜大盤週報\n兩市買盤與營收的差距，這次先比較公司獲利能不能跟上。\n# 第二段｜開獎\n這一段逐項核對合成研究的反證，不對實際市場作任何結論。\n<!-- friday-outlook -->\n下週觀察合成產業的營收是否跟上買盤，先從同業角色找差異，再看下一次公開資料能否支持原本假設；如果獲利沒有改善，就收回先前的判斷。\n# 第三段｜持倉\n合成離線測試，現金觀察，沒有本人交易。\n'
  const title='## 推薦標題\nEP.60｜合成研究接續測試\n## 節目描述\n合成資料，非實際市場結論。非投資建議。\n'
  write('ep60/cowork/staged/broadcast-script.md',script);write('ep60/cowork/staged/title-and-description.md',title)
  const anchor='兩市買盤與營收的差距，這次先比較公司獲利能不能跟上。'
  const review={schema_version:'cowork-self-review/1',episode:'ep60',reviewed_at:now.toISOString(),sources:{research:{sha256:sha(read('ep60/cowork/staged/research-pack.md'))},script:{sha256:sha(script)},title:{sha256:sha(title)}},answers:Object.fromEntries(['promise','sequence','listener','delivery'].map(key=>[key,{answer:'Offline fixture checks structure and source bytes only.',anchor}])),lessons:{applied:[],next_check:'以後續原件檢查合成流程，不冒充真人編輯判斷。'},blocking_findings:[]}
  write('ep60/cowork/review.md','Offline author fixture.\n```cowork-self-review\n'+JSON.stringify(review)+'\n```\n')
  fs.appendFileSync(opts.log,'Offline author model fixture; no spend, usage unknown.\n')
  return {code:0,group_gone:true}
 }
 const result=await runAuthorJob({podcastDir:root,workspaceRoot:root,now,runner,handoff:prepare,
  resumeAuthorityFile:path.join(root,'resume.json'),resumeAuthoritySha256:sha(read('resume.json')),
  diskSpace:()=>({ok:true}),reconcile:()=>{},publicContext:()=>({episode:'ep60',podcast:{status:'read',recent_items:[]},instagram:{status:'profile_read',known_posts:[]}})})
 assert.equal(result.status,'SELF_REVIEWED_DRAFT',JSON.stringify(result))
 assert.equal(fs.existsSync(path.join(root,'ep60/cowork/author-transaction.json')),false,'real author closeTransaction removes its own marker')
 assert.equal(result.resume_runs.length,1)
 assert.deepEqual(result.model_usage_history?.slice(0,previous.model_usage_history?.length??0),previous.model_usage_history??[])
 assert.equal(inspectCoworkHandoff({podcastDir:root,episodeArg:'ep60',now}).state,'SELF_REVIEWED_DRAFT')
 return adoptSyntheticFullManuscript(root,{prepared:true,now:new Date('2026-10-02T19:20:00+08:00')})
}

async function failAuthorWriting(root,researchBrief,audience) {
 const {runAuthorJob}=await import('../run-podcast-author-job.mjs')
 const prepare=()=>{
  const brief=buildCoworkBrief({podcastDir:root,episodeArg:'ep60',phase:'writing'})
  writeCoworkBrief({podcastDir:root,episodeArg:'ep60',phase:'writing',brief})
  return {code:0}
 }
 const write=(rel,v)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),typeof v==='string'?v:JSON.stringify(v,null,2)+'\n')}
 const result=await runAuthorJob({podcastDir:root,workspaceRoot:root,now:new Date('2026-10-02T18:35:00+08:00'),handoff:prepare,
  runner:async(file,args,opts)=>{
   assert.equal(file,'/bin/bash')
   const child=spawnSync(process.execPath,['-e','0']);opts.onSpawn?.({pid:child.pid,pgid:child.pid})
   if(path.basename(args.at(-1)).includes('research')) {
    write('ep60/cowork/staged/research-pack.md',researchBrief.output_contract.required_sections.map(h=>`## ${h}\n\n離線合成研究，證據、反證與驗證點。`).join('\n\n'))
    write('ep60/cowork/staged/audience-brief.json',audience)
    fs.appendFileSync(opts.log,'Offline author research fixture: complete, usage unknown.\n')
    return {code:0,group_gone:true}
   }
   fs.appendFileSync(opts.log,'Offline author writing fixture: terminal failure, no spend, cost unknown.\n');return {code:1,group_gone:true}
  },
  diskSpace:()=>({ok:true}),reconcile:()=>{},publicContext:()=>({episode:'ep60',podcast:{status:'read',recent_items:[]},instagram:{status:'profile_read',known_posts:[]}})})
 assert.equal(result.status,'AUTHOR_CHILD_FAILED',JSON.stringify(result))
 assert.equal(result.window,'18:30')
 assert.equal(fs.existsSync(path.join(root,'ep60/cowork/author-transaction.json')),true)
}
