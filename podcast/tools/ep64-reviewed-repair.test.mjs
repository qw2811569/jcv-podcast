import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { runCardJob } from './run-podcast-card-job.mjs'
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const api = () => import('./lib/ep64-reviewed-repair-authority.mjs')
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep64-reviewed-repair-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
test('forged reviewed repair capabilities cannot bypass author or choose another episode', async () => {
  for (const reviewedRepairAuthority of [true, {}, { episode: 'ep64', verifyReviewedOnly: true }]) {
    await assert.rejects(runCardJob({ podcastDir: '/nonexistent', workspaceRoot: '/nonexistent', episodeArg: 'ep64',
      verifyReviewedOnly: true, reviewedRepairAuthority }), /EP64_REVIEWED_REPAIR_CAPABILITY/)
  }
})
test('repair imports accept only card files and manual requests; canonical, old reviews and old jobs remain producer owned', async () => {
  const { repairImportAllowed } = await api()
  for (const rel of ['ep64/下週族群風向/card-data.json', `data/ep64-reviewed-repair/previews/每週台股大小事/${'a'.repeat(64)}.png`,
    'ep64/上週大小事開獎/raw/abc.json', 'ep64/deliverables.json', 'ep64/card-process-receipt.json',
    `data/card-jobs/ep64/reviewed-repair-${'a'.repeat(64)}/manual-claude-review.md`]) assert.equal(repairImportAllowed(rel), true, rel)
  for (const rel of ['ep64/cowork/staged/broadcast-script.md', 'ep64/frozen-calls.json', 'ep64/forecast-contracts.json',
    'ep64/published-calls.json', 'data/ep64-card-rescue/reservation.json', 'ep64/reviews/claude-release-attest-2.md',
    'data/card-jobs/ep64/latest.json', 'data/card-jobs/ep64/claude-review-2.md', 'ep64/../ep63/a.png',
    'ep64/下週族群風向/../../frozen-calls.json']) assert.equal(repairImportAllowed(rel), false, rel)
})
test('packet import verifies every byte before writing and refuses protected existing evidence', async t => {
  const { installRepairFiles } = await api()
  const root = fixture(t), packet = fixture(t)
  fs.mkdirSync(path.join(root, 'ep64'), { recursive: true })
  fs.writeFileSync(path.join(packet, 'a'), 'first')
  fs.writeFileSync(path.join(packet, 'b'), 'corrupt')
  const files = [{ path: 'ep64/每週台股大小事/01.html', source: 'a', sha256: hash('first'), before_sha256: null },
    { path: 'ep64/每週台股大小事/01.png', source: 'b', sha256: hash('expected'), before_sha256: null }]
  assert.throws(() => installRepairFiles(root, packet, files), /PACKET_SHA/)
  assert.equal(fs.existsSync(path.join(root, files[0].path)), false, 'no partial import before validation')
  files.pop()
  installRepairFiles(root, packet, files)
  assert.equal(fs.readFileSync(path.join(root, files[0].path), 'utf8'), 'first')
  assert.throws(() => installRepairFiles(root, packet, files), /TARGET_CHANGED/)
})
test('append-only reservation binds the plan and preserves an existing reservation', async t => {
  const { reserveReviewedRepair } = await api()
  const root = fixture(t), id = 'a'.repeat(64)
  const file = reserveReviewedRepair(root, id, { source: 'original' })
  const before = fs.readFileSync(file)
  assert.throws(() => reserveReviewedRepair(root, id, { source: 'replacement' }), /EEXIST/)
  assert.deepEqual(fs.readFileSync(file), before)
})

test('repair history allows true read-only model usage while preserving both original attempts and every prior usage entry', async () => {
  const { assertRepairHistory } = await import('./ep64-reviewed-repair.mjs')
  const before = { attempts: 2, model_usage_history: [{ label: 'claude-card-production', usage: null, usage_status: 'missing_receipt' }] }
  assert.doesNotThrow(() => assertRepairHistory(before, { attempts: 2, model_usage_history: [...before.model_usage_history, { label: 'codex-manual-draft-confirm' }] }))
  assert.throws(() => assertRepairHistory(before, { attempts: 3, model_usage_history: before.model_usage_history }), /ATTEMPTS_OR_USAGE_CHANGED/)
  assert.throws(() => assertRepairHistory(before, { attempts: 2, model_usage_history: [{ ...before.model_usage_history[0], usage: 0 }] }), /ATTEMPTS_OR_USAGE_CHANGED/)
})
test('import refuses path aliases and target drift without changing either original', async t => {
  const { installRepairFiles } = await api()
  const root = fixture(t), packet = fixture(t), outside = fixture(t)
  fs.mkdirSync(path.join(root, 'ep64'), { recursive: true })
  fs.symlinkSync(outside, path.join(root, 'ep64/每週台股大小事'))
  fs.writeFileSync(path.join(packet, 'source'), 'new')
  assert.throws(() => installRepairFiles(root, packet, [{ path: 'ep64/每週台股大小事/01.html', source: 'source', sha256: hash('new'), before_sha256: null }]), /SYMLINK/)
  assert.deepEqual(fs.readdirSync(outside), [])
  fs.unlinkSync(path.join(root, 'ep64/每週台股大小事'))
  fs.mkdirSync(path.join(root, 'ep64/每週台股大小事'))
  fs.writeFileSync(path.join(root, 'ep64/每週台股大小事/01.html'), 'old')
  assert.throws(() => installRepairFiles(root, packet, [{ path: 'ep64/每週台股大小事/01.html', source: 'source', sha256: hash('new'), before_sha256: hash('different') }]), /TARGET_CHANGED/)
  assert.equal(fs.readFileSync(path.join(root, 'ep64/每週台股大小事/01.html'), 'utf8'), 'old')
})
test('a caller cannot mint a capability from a forged serialized plan or bypass the sealed review validator', async () => {
  const { withEp64ReviewedRepairAuthority } = await api()
  await assert.rejects(withEp64ReviewedRepairAuthority('/nonexistent', { plan: { episode: 'ep64' } }, () => assert.fail('forged callback ran')), /SEALED_PLAN_REQUIRED/)
})
async function packetFixture(t) {
  const { repairPacketDigest } = await api()
  const root = fixture(t), packet = fixture(t), files = []
  const add = (target, bytes) => {
    const source = `file-${files.length}`
    fs.writeFileSync(path.join(packet, source), bytes)
    files.push({ path: target, source, sha256: hash(bytes), before_sha256: null })
  }
  // Header-only synthetic PNG fixtures exercise the mechanical dimension check,
  // never claim visual review or serve as actual card acceptance.
  const png = width => {
    const bytes = Buffer.alloc(45)
    Buffer.from('89504e470d0a1a0a', 'hex').copy(bytes)
    bytes.write('IHDR', 12); bytes.writeUInt32BE(width, 16); bytes.writeUInt32BE(width, 20); bytes.write('IEND', 37)
    return bytes
  }
  for (const series of ['下週族群風向', '每週台股大小事', '上週大小事開獎']) {
    for (let i = 1; i <= 4; i++) {
      const name=series==='下週族群風向'?`EP64-下週族群風向-${['01-封面','02-上週開獎','03-籌碼矩陣','04-排行'][i-1]}.png`:`${i}.png`
      add(`ep64/${series}/${name}`, png(1080))
      const preview = png(240); preview[32] = i // distinct synthetic preview bytes
      add(`data/ep64-reviewed-repair/previews/${series}/${hash(preview)}.png`, preview)
      files.at(-1).preview_of = `ep64/${series}/${name}`
    }
    add(`ep64/${series}/${series==='下週族群風向'?'EP64-下週族群風向.html':'cards.html'}`, '<html>synthetic acceptance protocol fixture</html>')
  }
  const descriptor={artifacts:Object.fromEntries(['下週族群風向','每週台股大小事','上週大小事開獎'].map((series,i)=>[['friday_carousel','weekly_taiwan_watch','weekly_event_review'][i],Object.fromEntries(files.filter(f=>f.path.startsWith(`ep64/${series}/`)).map((f,j)=>[String(j),f.path.slice(5)]))]))}
  const db=JSON.stringify(descriptor);fs.mkdirSync(path.join(root,'ep64'),{recursive:true});fs.writeFileSync(path.join(root,'ep64/deliverables.json'),db);add('ep64/deliverables.json',db);files.at(-1).before_sha256=hash(db)
  const plan = { schema_version: 'ep64-reviewed-repair/v1', episode: 'ep64', deployment_head: 'a'.repeat(40), latest_sha256: 'b'.repeat(64),
    subject_sha256: 'c'.repeat(64), source_sha256: 'd'.repeat(64), projection_sha256: 'e'.repeat(64), packet_sha256: repairPacketDigest(files), files, reviews: {} }
  // The explicit authorization bytes are pinned; all test review signatures remain synthetic.
  fs.writeFileSync(path.join(packet, 'brief.md'), "# Codex brief：EP64 圖卡第 4 輪——用本人的發布聲明定時序、補正、部署、正式出卡\n\n延續 `codex-cards-parallel-brief.md` 與 `cards-parallel-summary.md`。本人要求「繼續修到全部通過」，所以照三條線平行做，一條卡住不要整包停。可以用 subagent、Pi（`launch-pi.sh`，manifest timeoutSec 3600，讀寫約 280KB 內）和 Claude（`launch-claude.sh`）。\n\n## 新事實\n1. 本人已回答 `ep62-owner-confirm.md`，見該檔最後一節：EP62 只發在 IG @jiucaivoice，沒有開盤前的其他版本。公開時間以 IG metadata 為準，兩組都是 2026-10-13(Tue)，晚於觀察週 10/12(Mon) 開盤。\n   - 照 repo 現有的開獎／公開時序規則（`editorial-method.md`、card 相關規範）處理「發布晚於觀察窗開始」：起算點改用公開之後，或照規則標示，並在卡面據實呈現。\n   - **不准**把發布時間往前改，也不准假裝事前已公開。\n2. 專用機 CI 已經接通：P3 runner `jcv-ci-1-p3`，head `f5960b8` 全綠（run 39023466799）。CI 不再是阻擋。\n\n## 三條線\n- **A 時序與證據**：依上面第 1 點修正族群四頁、事件①②③的時序與缺證呈現。雙證補不到的值，就從卡面拿掉或改寫。\n- **B 第 4 輪互審**：Claude 與 Codex 雙方都要 ACCEPT，可再加 Pi；最多 3 輪，必要的雙 ACCEPT 照 repo 規則。改動 push 到 PR #10。\n- **C 部署與正式出卡**：\n  - 摘要提到「正式 reviewed-repair 入口尚缺」，要補上：先寫會失敗的測試、通過專用機 CI、經過審查。\n  - B ACCEPT 之後，照 phase6 部署：manifest 重 pin、十 lane verify-only `.ok===true`；部署前確認沒有 lane 在跑、沒有鎖被持有，並在協調檔記錄、refresh 共用頁。\n  - 在正式機出三組正式圖卡：1080 和 240 都要實際打開看，數字逐筆核對，成品放進 `ep64-cards-final/`，manifest 標正式。\n\n## 界線\n不發 IG，不跑 mark-published，不寫 recording-completed，不改已錄已發布的事實，不刪鎖，不搬 token，不碰 P4 的 htpasswd／nginx。\n\n## 交件\n- `cards-r4-summary.md`：8 行內，白話，寫出預計什麼時候出正式版，或卡在哪。\n- 每一步都寫進 `cards-r4-progress.md`。\n- 最後一則訊息只要一行：`CARDS_DONE <目錄>` 或 `CARDS_BLOCKED <原因>`。\n")
  plan.authorization = { path: 'brief.md', sha256: hash(fs.readFileSync(path.join(packet, 'brief.md'))) }
  for (const who of ['claude', 'codex']) {
    const text = `SYNTHETIC PROTOCOL TEST ONLY\nREVIEWER: ${who === 'claude' ? 'Claude' : 'Codex'}\nCARD_REVIEW_VERDICT: ACCEPT\nEP64_REPAIR_PACKET_SHA256: ${plan.packet_sha256}\nCARD_SUBJECT_SHA256: ${plan.subject_sha256}\nCARD_SOURCE_SHA256: ${plan.source_sha256}\nCARD_DRAFT_PROJECTION_SHA256: ${plan.projection_sha256}\n`
    add(`data/card-jobs/ep64/reviewed-repair-${plan.packet_sha256}/manual-${who}-review.md`, text)
    const item = files.at(-1)
    plan.reviews[who] = { path: item.source, sha256: item.sha256 }
  }
  const save = () => { const bytes = JSON.stringify(plan); const file = path.join(packet, 'plan.json'); fs.writeFileSync(file, bytes); return [file, hash(bytes)] }
  return { root, packet, plan, save }
}
test('sealed packet validates both actual review originals against all imported bytes and rejects duplicate or foreign signatures', async t => {
  const { readRepairPlan } = await api(), f = await packetFixture(t)
  assert.equal(readRepairPlan(f.root, ...f.save()).plan.episode, 'ep64')
  const review = path.join(f.packet, f.plan.reviews.claude.path)
  const original = fs.readFileSync(review)
  fs.appendFileSync(review, 'CARD_REVIEW_VERDICT: ACCEPT\n')
  const newSha = hash(fs.readFileSync(review))
  f.plan.reviews.claude.sha256 = newSha
  f.plan.files.find(x => x.source === f.plan.reviews.claude.path).sha256 = newSha
  assert.throws(() => readRepairPlan(f.root, ...f.save()), /REVIEW_PROOF claude/)
  fs.writeFileSync(review, original)
  f.plan.reviews.claude.sha256 = hash(original)
  f.plan.files.find(x => x.source === f.plan.reviews.claude.path).sha256 = hash(original)
  f.plan.source_sha256 = 'f'.repeat(64)
  assert.throws(() => readRepairPlan(f.root, ...f.save()), /REVIEW_PROOF/)
})
test('one modified source raw, missing preview, or wrong dimension prevents a sealed plan', async t => {
  const { readRepairPlan, repairPacketDigest } = await api(), f = await packetFixture(t)
  const [file, originalSha] = f.save()
  fs.appendFileSync(file, ' ')
  assert.throws(() => readRepairPlan(f.root, file, originalSha), /PLAN_SHA/)
  const image = f.plan.files.find(x => x.preview_of?.startsWith('ep64/下週族群風向/'))
  const bytes = fs.readFileSync(path.join(f.packet, image.source)); bytes.writeUInt32BE(1080, 16)
  fs.writeFileSync(path.join(f.packet, image.source), bytes); image.sha256 = hash(bytes); image.path = `data/ep64-reviewed-repair/previews/下週族群風向/${image.sha256}.png`
  f.plan.packet_sha256 = repairPacketDigest(f.plan.files)
  assert.throws(() => readRepairPlan(f.root, ...f.save()), /PNG_DIMENSIONS/)
  f.plan.files.splice(f.plan.files.indexOf(image), 1); f.plan.packet_sha256 = repairPacketDigest(f.plan.files)
  assert.throws(() => readRepairPlan(f.root, ...f.save()), /INVENTORY/)
})
test('raw input and source-map bytes are bound by packet digest; old review logs and executables stay outside import scope', async () => {
  const { repairPacketDigest, repairImportAllowed } = await api()
  const a = [{ path: 'ep64/每週台股大小事/raw/news.raw', sha256: 'a'.repeat(64) }, { path: 'ep64/每週台股大小事/source-map.md', sha256: 'b'.repeat(64) }]
  assert.notEqual(repairPacketDigest(a), repairPacketDigest([{ ...a[0], sha256: 'c'.repeat(64) }, a[1]]))
  assert.notEqual(repairPacketDigest(a), repairPacketDigest([a[0], { ...a[1], sha256: 'c'.repeat(64) }]))
  assert.equal(repairImportAllowed(a[0].path), true)
  assert.equal(repairImportAllowed('ep64/每週台股大小事/raw/feed.xml'), true)
  assert.equal(repairImportAllowed('ep64/每週台股大小事/old-review.md'), false)
  assert.equal(repairImportAllowed('ep64/每週台股大小事/build-inputs.mjs'), false)
})
test('existing target hardlinks cannot turn an allowed card import into an external protected-file overwrite', async t => {
  const { installRepairFiles } = await api()
  const root = fixture(t), packet = fixture(t), outside = fixture(t)
  fs.mkdirSync(path.join(root,'ep64/每週台股大小事'),{recursive:true})
  fs.writeFileSync(path.join(outside,'original'),'original')
  fs.linkSync(path.join(outside,'original'),path.join(root,'ep64/每週台股大小事/01.html'))
  fs.writeFileSync(path.join(packet,'new'),'new')
  assert.throws(()=>installRepairFiles(root,packet,[{path:'ep64/每週台股大小事/01.html',source:'new',sha256:hash('new'),before_sha256:hash('original')}]),/HARDLINK/)
  assert.equal(fs.readFileSync(path.join(outside,'original'),'utf8'),'original')
})
test('formal deterministic render protocol checks signed main surfaces and paired thumbnails before producer and stops on any byte drift', async t => {
  const { renderReviewedPacket } = await import('./ep64-reviewed-repair.mjs')
  const root = fixture(t), dir = path.join(root,'data/repair-test')
  fs.mkdirSync(dir,{recursive:true})
  const files=[]
  for(const series of ['下週族群風向','每週台股大小事','上週大小事開獎']) {
    for(const name of ['cards.html','01.png']) {
      const p=`ep64/${series}/${name}`, bytes=Buffer.from(`${series}/${name}`)
      fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),bytes)
      files.push({path:p,sha256:hash(bytes)})
    }
    files.push({path:`data/private/${series}/thumb.png`,sha256:hash(Buffer.from(`${series}/thumb`)),preview_of:`ep64/${series}/01.png`})
  }
  const commands=[]
  const runner=async(file,args)=>{
    commands.push([file,...args])
    const isFriday=args[0].endsWith('render-friday-carousel-draft.mjs')
    const stage=isFriday?path.join(args[args.indexOf('--review-dir')+1],'rendered-test'):args[args.indexOf('--out-dir')+1]
    const series=isFriday?'下週族群風向':path.basename(args[args.indexOf('--series-dir')+1])
    fs.mkdirSync(stage,{recursive:true})
    if(isFriday)fs.writeFileSync(path.join(root,'ep64/下週族群風向/render-qa.json'),JSON.stringify({review_thumbnails_240:{dir:path.relative(root,stage)}}))
    else for(const name of ['cards.html','01.png'])fs.copyFileSync(path.join(root,'ep64',series,name),path.join(stage,name))
    const thumb=isFriday?path.join(stage,'01-240.png'):path.join(stage,'240/01.png')
    fs.mkdirSync(path.dirname(thumb),{recursive:true});fs.writeFileSync(thumb,`${series}/thumb`)
    return {code:0}
  }
  const result=await renderReviewedPacket({root,dir,plan:{files},runner})
  assert.equal(result.status,'EXACT_SIGNED_SURFACES_RENDERED')
  assert.equal(commands.length,3)
  assert.ok(commands.slice(1).every(args=>args.includes('release')))
  assert.ok(commands.every(args=>!args.some(x=>x.includes('launch-claude')||x.includes('launch-codex'))))
  fs.appendFileSync(path.join(root,'ep64/下週族群風向/01.png'),'drift')
  commands.length=0
  await assert.rejects(renderReviewedPacket({root,dir,plan:{files},runner}),/RENDER_PACKET_MISMATCH/)
  assert.equal(commands.length,1,'mismatch stops before later renderers or producer')
})
test('qualitative provenance is a seven-basename append-only source scope; JPEGs use the existing sources exclusion', async t => {
  const { repairImportAllowed, installRepairFiles } = await api()
  for(const name of ['original-card.json','ep62-owner-confirm.md','public-posts.json','twse-attention-20261015.raw','nstock-attention-20261016.raw','03.jpg','04.jpg'])assert.equal(repairImportAllowed(`ep64/reviewed-qualitative/sources/${name}`),true)
  assert.equal(repairImportAllowed('ep64/reviewed-qualitative/03.jpg'),false)
  assert.equal(repairImportAllowed('ep64/reviewed-qualitative/sources/05.jpg'),false)
  const root=fixture(t),packet=fixture(t),rel='ep64/reviewed-qualitative/sources/original-card.json'
  fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),'old')
  fs.writeFileSync(path.join(packet,'new'),'new')
  assert.throws(()=>installRepairFiles(root,packet,[{path:rel,source:'new',before_sha256:hash('old'),sha256:hash('new')}]),/IMMUTABLE_QUALITATIVE_SOURCE/)
  assert.equal(fs.readFileSync(path.join(root,rel),'utf8'),'old')
})
test('producer resumes require the original append-only plan and exact render proof SHA instead of rerendering frozen canonical', async t => {
  const { readPriorRenderProof } = await import('./ep64-reviewed-repair.mjs')
  const root=fixture(t),plan=Buffer.from(JSON.stringify({packet_sha256:'b'.repeat(64)})),id=hash(plan),dir=path.join(root,'data/ep64-reviewed-repair',id)
  fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'plan.json'),plan)
  const proof=Buffer.from(JSON.stringify({status:'EXACT_SIGNED_SURFACES_RENDERED',plan_sha256:id,packet_sha256:'b'.repeat(64)}))
  fs.writeFileSync(path.join(dir,'deterministic-render.json'),proof)
  const state={reviewed_repair_id:id,reviewed_repair_render_proof_sha256:hash(proof)}
  assert.equal(readPriorRenderProof(root,state).id,id)
  assert.throws(()=>readPriorRenderProof(root,{reviewed_repair_id:id}),/PRIOR_RENDER_PROOF_MISSING/)
  fs.appendFileSync(path.join(dir,'deterministic-render.json'),' ')
  assert.throws(()=>readPriorRenderProof(root,state),/PRIOR_RENDER_PROOF_SHA/)
})
test('P1: an exact existing manual review is immutable reusable evidence for a new reservation, while any different bytes remain rejected', async t => {
  const { installRepairFiles } = await api()
  const root=fixture(t),packet=fixture(t),rel=`data/card-jobs/ep64/reviewed-repair-${'a'.repeat(64)}/manual-claude-review.md`
  fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true})
  fs.writeFileSync(path.join(root,rel),'original accepted request')
  fs.writeFileSync(path.join(packet,'request'),'original accepted request')
  const entry={path:rel,source:'request',sha256:hash('original accepted request'),before_sha256:hash('original accepted request')}
  const before=fs.statSync(path.join(root,rel))
  assert.doesNotThrow(()=>installRepairFiles(root,packet,[entry]))
  const after=fs.statSync(path.join(root,rel))
  assert.equal(after.mtimeMs,before.mtimeMs,'immutable reuse performs no write')
  assert.equal(after.ino,before.ino)
  fs.writeFileSync(path.join(packet,'request'),'changed request')
  assert.throws(()=>installRepairFiles(root,packet,[{...entry,sha256:hash('changed request')}]),/EXISTING_REVIEW/)
  assert.equal(fs.readFileSync(path.join(root,rel),'utf8'),'original accepted request')
})
test('R2: original attempts 1/3 or any active child stop the actual entry before reservation or import', async t => {
  const { runEp64ReviewedRepair } = await import('./ep64-reviewed-repair.mjs')
  for(const state of [{attempts:1},{attempts:3},{attempts:2,active_child:{pgid:999999999}}]) {
    const f=await packetFixture(t),job=path.join(f.root,'data/card-jobs/ep64')
    fs.mkdirSync(job,{recursive:true});const before=Buffer.from(JSON.stringify(state));fs.writeFileSync(path.join(job,'latest.json'),before)
    const [planFile,expectedPlanSha]=f.save()
    await assert.rejects(runEp64ReviewedRepair({podcastDir:f.root,planFile,expectedPlanSha}),/ORIGINAL_TWO_ROUND_STATE/)
    assert.deepEqual(fs.readFileSync(path.join(job,'latest.json')),before)
    assert.equal(fs.existsSync(path.join(f.root,'data/ep64-reviewed-repair')),false)
    assert.equal(fs.existsSync(path.join(f.root,'data/.production-tick.lock')),false)
  }
})
test('R2: actual entry permits immutable existing packet requests as no-op imports and refuses replacing an original', async () => {
  const { assertRepairImportEvidence } = await import('./ep64-reviewed-repair.mjs')
  assert.doesNotThrow(()=>assertRepairImportEvidence([{path:'old',before_sha256:'a'.repeat(64),sha256:'a'.repeat(64)}],()=>true))
  assert.throws(()=>assertRepairImportEvidence([{path:'old',before_sha256:'a'.repeat(64),sha256:'b'.repeat(64)}],()=>true),/ORIGINAL_EVIDENCE_IMPORT/)
})
test('R2: same-packet confirmation reuse requires the hashed origin plan, exact acceptance and both original nonce provenances', async t => {
  const { reviewedRepairConfirmDirectory } = await api()
  const root=fixture(t),plan={schema_version:'ep64-reviewed-repair/v1',episode:'ep64',packet_sha256:'b'.repeat(64),subject_sha256:'c'.repeat(64),source_sha256:'d'.repeat(64),projection_sha256:'e'.repeat(64)}
  const planBytes=Buffer.from(JSON.stringify(plan)),id=hash(planBytes),dir=path.join(root,'data/ep64-reviewed-repair',id)
  fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'plan.json'),planBytes)
  const binding=hash(JSON.stringify([plan.subject_sha256,plan.source_sha256,plan.projection_sha256]))
  const confirms=path.join(root,'data/card-jobs/ep64',`reviewed-repair-${id}`);fs.mkdirSync(confirms,{recursive:true})
  const provenance={},reviews=[]
  for(const who of ['claude','codex']) {
    const nonce=(who==='claude'?'1':'2').repeat(32),file=path.join(confirms,`manual-${who}-attested-${binding.slice(0,16)}.md`)
    const text=`SYNTHETIC PROTOCOL TEST ONLY\nCARD_REVIEW_VERDICT: ACCEPT\nREVIEWER: ${who==='claude'?'Claude':'Codex'}\nCARD_SUBJECT_SHA256: ${plan.subject_sha256}\nCARD_SOURCE_SHA256: ${plan.source_sha256}\nCARD_DRAFT_PROJECTION_SHA256: ${plan.projection_sha256}\nCARD_REVIEW_RUN_NONCE: ${nonce}\n`
    fs.writeFileSync(file,text);provenance[who]={launcher_code:0,nonce,review_sha256:hash(text)};reviews.push(path.relative(root,file))
  }
  const acceptance=`data/card-jobs/ep64/draft-acceptance-manual-${binding.slice(0,16)}.json`
  fs.writeFileSync(path.join(root,acceptance),JSON.stringify({episode:'ep64',subject:plan.subject_sha256,source_digest:plan.source_sha256,draft_projection_digest:plan.projection_sha256,reviews}))
  const prior={reviewed_repair_id:id,draft_acceptance:acceptance,manual_draft_confirm_binding:binding,manual_draft_confirm_provenance:provenance}
  const context={id:'f'.repeat(64),plan}
  assert.equal(reviewedRepairConfirmDirectory(root,context,prior,binding),confirms)
  assert.throws(()=>reviewedRepairConfirmDirectory(root,{...context,plan:{...plan,packet_sha256:'0'.repeat(64)}},prior,binding),/CONFIRM_ORIGIN/)
  fs.appendFileSync(path.join(root,reviews[0]),'tampered')
  assert.throws(()=>reviewedRepairConfirmDirectory(root,context,prior,binding),/CONFIRM_ORIGIN/)
  fs.writeFileSync(path.join(dir,'plan.json'),'wrong origin bytes')
  assert.throws(()=>reviewedRepairConfirmDirectory(root,context,prior,binding),/CONFIRM_ORIGIN/)
})
test('code pin permits tracked runtime drift but rejects changed and untracked executable code', async t=>{
 const { assertRepairDeploymentCode }=await api();const root=fixture(t)
 const {spawnSync}=await import('node:child_process')
 const git=(...args)=>{const r=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(r.status,0,r.stderr)}
 fs.mkdirSync(path.join(root,'tools'));fs.writeFileSync(path.join(root,'tools/a.mjs'),'code');fs.writeFileSync(path.join(root,'tools/asr-fixes.json'),'{}')
 fs.mkdirSync(path.join(root,'deploy'));fs.writeFileSync(path.join(root,'deploy/vm-runtime-manifest.json'),JSON.stringify({files:[{path:'tools/a.mjs'},{path:'tools/asr-fixes.json'}]}))
 git('init');git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','isolated fixture')
 fs.appendFileSync(path.join(root,'tools/asr-fixes.json'),'\n');assert.doesNotThrow(()=>assertRepairDeploymentCode(root))
 fs.appendFileSync(path.join(root,'tools/a.mjs'),'drift');assert.throws(()=>assertRepairDeploymentCode(root),/CODE_DIRTY/)
 git('checkout','--','tools/a.mjs');fs.writeFileSync(path.join(root,'tools/new.mjs'),'untracked');assert.throws(()=>assertRepairDeploymentCode(root),/UNTRACKED_CODE/)
 fs.unlinkSync(path.join(root,'tools/new.mjs'));fs.writeFileSync(path.join(root,'tools/未追蹤.mjs'),'untracked');assert.throws(()=>assertRepairDeploymentCode(root),/UNTRACKED_CODE/)
})
test('resume proof is checked against current sealed packet before any mutable import',async t=>{
 const {assertRepairResume}=await import('./ep64-reviewed-repair.mjs');const root=fixture(t)
 const plan={packet_sha256:'a'.repeat(64),subject_sha256:'b'.repeat(64),source_sha256:'c'.repeat(64),projection_sha256:'d'.repeat(64),files:[{before_sha256:'e'.repeat(64),sha256:'e'.repeat(64)}]}
 const bytes=Buffer.from(JSON.stringify(plan)),id=hash(bytes),dir=path.join(root,'data/ep64-reviewed-repair',id);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'plan.json'),bytes)
 const proof={status:'EXACT_SIGNED_SURFACES_RENDERED',plan_sha256:id,packet_sha256:plan.packet_sha256,subject_sha256:plan.subject_sha256,source_sha256:plan.source_sha256};const pb=Buffer.from(JSON.stringify(proof));fs.writeFileSync(path.join(dir,'deterministic-render.json'),pb)
 const state={reviewed_repair_id:id,reviewed_repair_render_proof_sha256:hash(pb)}
 assert.doesNotThrow(()=>assertRepairResume(root,state,plan))
 assert.throws(()=>assertRepairResume(root,state,{...plan,packet_sha256:'f'.repeat(64)}),/RESUME_PACKET/)
 assert.throws(()=>assertRepairResume(root,state,{...plan,files:[{...plan.files[0],before_sha256:null}]}),/RESUME_REQUIRES_NOOP/)
})
test('surface inventory refuses nested images, multiple HTML, and descriptor changes before import',async t=>{
 const {repairImportAllowed,validateRepairDescriptor}=await api();assert.equal(repairImportAllowed('ep64/每週台股大小事/nested/a.png'),false);assert.equal(repairImportAllowed('ep64/每週台股大小事/nested/a.html'),false)
 const root=fixture(t),packet=fixture(t);fs.mkdirSync(path.join(root,'ep64'));fs.writeFileSync(path.join(root,'ep64/deliverables.json'),JSON.stringify({artifacts:{broadcast:{p:'old'}}}))
 fs.writeFileSync(path.join(packet,'manifest'),JSON.stringify({artifacts:{broadcast:{p:'changed'}}}))
 assert.throws(()=>validateRepairDescriptor(root,packet,[{path:'ep64/deliverables.json',source:'manifest'}]),/MANUSCRIPT_DESCRIPTOR/)
})

test('sealed inventory rejects a second top-level HTML and descriptor omissions before reservation',async t=>{
 const {readRepairPlan,repairPacketDigest}=await api(),f=await packetFixture(t)
 const bytes=Buffer.from('<html>extra unreviewable surface</html>');fs.writeFileSync(path.join(f.packet,'extra-html'),bytes)
 f.plan.files.push({path:'ep64/每週台股大小事/extra.html',source:'extra-html',sha256:hash(bytes),before_sha256:null});f.plan.packet_sha256=repairPacketDigest(f.plan.files)
 assert.throws(()=>readRepairPlan(f.root,...f.save()),/INVENTORY/)
 assert.equal(fs.existsSync(path.join(f.root,'data/ep64-reviewed-repair')),false)
})
test('an unrelated self-described brief cannot authorize this repair',async t=>{
 const {readRepairPlan}=await api(),f=await packetFixture(t);fs.writeFileSync(path.join(f.packet,'brief.md'),'unrelated authorization');f.plan.authorization.sha256=hash('unrelated authorization')
 assert.throws(()=>readRepairPlan(f.root,...f.save()),/AUTHORIZATION_SHA/)
})
test('producer resume permits only proven producer bytes and never rewrites accepted PNG or other source',async t=>{
 const {assertRepairResumeFiles,assertRepairResumeSources}=await import('./ep64-reviewed-repair.mjs');const root=fixture(t)
 const card='ep64/下週族群風向/card-data.json',png='ep64/下週族群風向/a.png'
 for(const [p,b]of [[card,'released'],[png,'signed']]){fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),b)}
 const plan={files:[{path:card,sha256:hash('draft')},{path:png,sha256:hash('signed')}]},outputs={[card]:hash('released')}
 assert.doesNotThrow(()=>assertRepairResumeFiles(root,plan,outputs))
 fs.appendFileSync(path.join(root,png),'drift');assert.throws(()=>assertRepairResumeFiles(root,plan,outputs),/RESUME_FILE/)
 const before={[card]:hash('draft'),'ep64/frozen-calls.json':null,'ep64/market-pack.json':hash('source')},after={...before,[card]:hash('released')}
 assert.doesNotThrow(()=>assertRepairResumeSources(before,after,outputs))
 assert.throws(()=>assertRepairResumeSources(before,{...after,'ep64/market-pack.json':hash('changed')},outputs),/RESUME_SOURCE/)
 fs.writeFileSync(path.join(root,png),'signed');fs.writeFileSync(path.join(root,card),'unplanned');assert.throws(()=>assertRepairResumeFiles(root,plan,outputs),/RESUME_FILE/)
})

// Synthetic launcher protocol only: these files are not genuine model acceptance.
test('R3: partial successful confirmation survives a new repair reservation with exact origin and nonce provenance', async t => {
  const { reviewedRepairConfirmDirectory } = await api()
  const root=fixture(t),plan={schema_version:'ep64-reviewed-repair/v1',episode:'ep64',packet_sha256:'b'.repeat(64),subject_sha256:'c'.repeat(64),source_sha256:'d'.repeat(64),projection_sha256:'e'.repeat(64)}
  const bytes=Buffer.from(JSON.stringify(plan)),origin=hash(bytes),binding=hash(JSON.stringify([plan.subject_sha256,plan.source_sha256,plan.projection_sha256]))
  const originDir=path.join(root,'data/ep64-reviewed-repair',origin),dir=path.join(root,'data/card-jobs/ep64',`reviewed-repair-${origin}`)
  fs.mkdirSync(originDir,{recursive:true});fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(originDir,'plan.json'),bytes)
  const nonce='1'.repeat(32),review=path.relative(root,path.join(dir,`manual-claude-attested-${binding.slice(0,16)}-${nonce}.md`))
  const raw=`SYNTHETIC PROTOCOL ONLY\nCARD_REVIEW_VERDICT: ACCEPT\nREVIEWER: Claude\nCARD_SUBJECT_SHA256: ${plan.subject_sha256}\nCARD_SOURCE_SHA256: ${plan.source_sha256}\nCARD_DRAFT_PROJECTION_SHA256: ${plan.projection_sha256}\nCARD_REVIEW_RUN_NONCE: ${nonce}\n`
  fs.writeFileSync(path.join(root,review),raw)
  const prior={reviewed_repair_id:'f'.repeat(64),manual_draft_confirm_origin_repair_id:origin,manual_draft_confirm_binding:binding,manual_draft_confirm_provenance:{claude:{launcher_code:0,nonce,review_sha256:hash(raw),review_path:review}},manual_draft_confirm_launches:{claude:1,codex:1},manual_draft_confirm_total_launches:2}
  const context={id:'a'.repeat(64),plan}
  assert.equal(reviewedRepairConfirmDirectory(root,context,prior,binding),dir)
  for(const changed of [
    {...prior,manual_draft_confirm_origin_repair_id:'0'.repeat(64)},
    {...prior,manual_draft_confirm_provenance:{claude:{...prior.manual_draft_confirm_provenance.claude,review_path:review.replace(nonce,'2'.repeat(32))}}},
    {...prior,manual_draft_confirm_provenance:{...prior.manual_draft_confirm_provenance,other:{}}},
    {...prior,manual_draft_confirm_provenance:{claude:{...prior.manual_draft_confirm_provenance.claude,nonce:'2'.repeat(32)}}}
  ]) assert.throws(()=>reviewedRepairConfirmDirectory(root,context,changed,binding))
  assert.throws(()=>reviewedRepairConfirmDirectory(root,{...context,plan:{...plan,packet_sha256:'0'.repeat(64)}},prior,binding),/CONFIRM_ORIGIN/)
  assert.equal(prior.manual_draft_confirm_total_launches,2)
  const codexNonce='3'.repeat(32),codexReview=path.relative(root,path.join(dir,`manual-codex-attested-${binding.slice(0,16)}-${codexNonce}.md`))
  const codexRaw=raw.replace('REVIEWER: Claude','REVIEWER: Codex').replace(nonce,codexNonce)
  fs.writeFileSync(path.join(root,codexReview),codexRaw)
  prior.manual_draft_confirm_provenance.codex={launcher_code:0,nonce:codexNonce,review_sha256:hash(codexRaw),review_path:codexReview}
  prior.draft_acceptance=`data/card-jobs/ep64/draft-acceptance-manual-${binding.slice(0,16)}.json`
  const accepted={episode:'ep64',subject:plan.subject_sha256,source_digest:plan.source_sha256,draft_projection_digest:plan.projection_sha256,reviews:[review,codexReview]}
  fs.writeFileSync(path.join(root,prior.draft_acceptance),JSON.stringify(accepted))
  assert.equal(reviewedRepairConfirmDirectory(root,context,prior,binding),dir)
  fs.writeFileSync(path.join(root,prior.draft_acceptance),JSON.stringify({...accepted,reviews:[codexReview,review]}))
  assert.throws(()=>reviewedRepairConfirmDirectory(root,context,prior,binding),/CONFIRM_ORIGIN/)
  fs.writeFileSync(path.join(root,prior.draft_acceptance),JSON.stringify(accepted))
  fs.appendFileSync(path.join(root,review),'tamper')
  assert.throws(()=>reviewedRepairConfirmDirectory(root,context,prior,binding),/CONFIRM_ORIGIN/)
})

test('R3: original producer reads nonce confirmations only in EP64 repair namespace and binds filename nonce', async t => {
  const { verifyDraftAcceptance, DRAFT_ACCEPTANCE_SCHEMA } = await import('./prepare-friday-release.mjs')
  const { loadEpisodeContract, buildManifest } = await import('./lib/episode-contract.mjs')
  const root=fixture(t),epDir=path.join(root,'ep64'),origin='a'.repeat(64),binding='b'.repeat(16),nonce='c'.repeat(32)
  fs.mkdirSync(path.join(root,'tools'));fs.copyFileSync(path.join(import.meta.dirname,'episode-types.json'),path.join(root,'tools/episode-types.json'))
  fs.writeFileSync(path.join(root,'episode-registry.json'),JSON.stringify({schema_version:1,active_episode:'ep64',episodes:{ep64:{episode:64,air_date:'2026-10-16',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep63',exception:null}}}))
  const contract=loadEpisodeContract({podcastDir:root,episodeArg:'ep64'}),carousel=buildManifest(contract).artifacts.friday_carousel
  const put=(p,b)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b)}
  const paths={epDir,contract,card:path.join(epDir,'下週族群風向/card-data.json'),projection:path.join(epDir,'下週族群風向/draft-roster-projection.json'),frozen:path.join(epDir,'frozen-calls.json'),forecast:path.join(epDir,'forecast-contracts.json'),published:path.join(epDir,'published-calls.json'),receipt:path.join(root,'data/card-jobs/ep64/friday-release.jsonl')}
  put(paths.card,'synthetic card bytes');put(paths.projection,'synthetic projection bytes')
  const output=Object.fromEntries(Object.values(carousel).map(p=>{put(path.join(epDir,p),`synthetic ${p}`);return [p,hash(`synthetic ${p}`)]}))
  const source=Object.fromEntries([paths.frozen,paths.forecast,paths.published,paths.receipt].map(p=>[path.relative(root,p),null]))
  const projection=Object.fromEntries([paths.card,paths.projection].map(p=>[path.relative(root,p),hash(fs.readFileSync(p))]))
  const accepted={schema_version:DRAFT_ACCEPTANCE_SCHEMA,episode:'ep64',output_sha256:output,subject:hash(JSON.stringify(output)),source_sha256:source,source_digest:hash(JSON.stringify(source)),draft_projection:projection,draft_projection_digest:hash(JSON.stringify(projection)),reviews:[]}
  for(const who of ['claude','codex']) {
    const p=`data/card-jobs/ep64/reviewed-repair-${origin}/manual-${who}-attested-${binding}-${nonce}.md`
    accepted.reviews.push(p)
    put(path.join(root,p),`SYNTHETIC PROTOCOL ONLY\nCARD_REVIEW_VERDICT: ACCEPT\nREVIEWER: ${who==='claude'?'Claude':'Codex'}\nCARD_SUBJECT_SHA256: ${accepted.subject}\nCARD_SOURCE_SHA256: ${accepted.source_digest}\nCARD_DRAFT_PROJECTION_SHA256: ${accepted.draft_projection_digest}\nCARD_REVIEW_RUN_NONCE: ${nonce}\n`)
  }
  const verify=()=>verifyDraftAcceptance({root,episodeArg:'ep64',paths,acceptance:accepted})
  assert.equal(Object.keys(verify().reviewSha).length,2)
  const file=path.join(root,accepted.reviews[0]),raw=fs.readFileSync(file,'utf8')
  fs.writeFileSync(file,raw.replace(nonce,'d'.repeat(32)))
  assert.throws(verify,/nonce/u)
  fs.writeFileSync(file,raw)
  accepted.reviews=accepted.reviews.map(p=>{const next=`data/card-jobs/ep64/${path.basename(p)}`;put(path.join(root,next),fs.readFileSync(path.join(root,p)));return next})
  assert.throws(verify,/草稿簽須/u,'nonce filename compatibility is confined to the EP64 repair namespace')
})

test('R3: actual entry validates a reused partial origin before reservation or packet writes', async t => {
  const { runEp64ReviewedRepair } = await import('./ep64-reviewed-repair.mjs'),f=await packetFixture(t)
  const state={attempts:2,model_usage_history:[],manual_draft_confirm_binding:hash(JSON.stringify([f.plan.subject_sha256,f.plan.source_sha256,f.plan.projection_sha256])),manual_draft_confirm_origin_repair_id:'invalid',manual_draft_confirm_provenance:{claude:{launcher_code:0,nonce:'1'.repeat(32),review_sha256:'2'.repeat(64)}}}
  const job=path.join(f.root,'data/card-jobs/ep64');fs.mkdirSync(job,{recursive:true});const bytes=Buffer.from(JSON.stringify(state));fs.writeFileSync(path.join(job,'latest.json'),bytes)
  const [planFile,expectedPlanSha]=f.save()
  await assert.rejects(runEp64ReviewedRepair({podcastDir:f.root,planFile,expectedPlanSha}),/CONFIRM_ORIGIN/)
  assert.deepEqual(fs.readFileSync(path.join(job,'latest.json')),bytes)
  assert.equal(fs.existsSync(path.join(f.root,'data/ep64-reviewed-repair')),false)
  assert.equal(fs.existsSync(path.join(f.root,'data/.production-tick.lock')),false)
  assert.equal(fs.existsSync(path.join(f.root,'ep64/每週台股大小事')),false)
})


test('R3: complete packet inventory refuses renderer-owned timestamp QA before reservation', async t => {
  const {readRepairPlan,repairPacketDigest,repairImportAllowed}=await api(),f=await packetFixture(t)
  const oldPacket=f.plan.packet_sha256
  for(const target of ['ep64/card-qa.config.json','ep64/card-process-receipt.json','ep64/card-render-receipt.json','ep64/visual-signoff.json','ep64/下週族群風向/render-options.json']) {
    const source=`metadata-${f.plan.files.length}`,bytes=Buffer.from('{"synthetic_pending_fixture":true}')
    fs.writeFileSync(path.join(f.packet,source),bytes);f.plan.files.push({path:target,source,sha256:hash(bytes),before_sha256:null})
  }
  f.plan.packet_sha256=repairPacketDigest(f.plan.files)
  for(const who of ['claude','codex']) {
    const proof=f.plan.reviews[who],file=path.join(f.packet,proof.path),raw=fs.readFileSync(file,'utf8').replace(oldPacket,f.plan.packet_sha256)
    fs.writeFileSync(file,raw);proof.sha256=hash(raw)
    const item=f.plan.files.find(item=>item.source===proof.path);item.sha256=proof.sha256;item.path=item.path.replace(oldPacket,f.plan.packet_sha256)
  }
  assert.equal(readRepairPlan(f.root,...f.save()).plan.files.length,f.plan.files.length,'complete three-series inventory with all five top-level metadata and render-options remains sealed')
  const raw=Buffer.from('{"rendered_at":"synthetic fixture","review_thumbnails_240":{"dir":"private-original-stage"}}')
  fs.writeFileSync(path.join(f.packet,'renderer-qa'),raw)
  f.plan.files.push({path:'ep64/下週族群風向/render-qa.json',source:'renderer-qa',sha256:hash(raw),before_sha256:null})
  f.plan.packet_sha256=repairPacketDigest(f.plan.files)
  assert.throws(()=>readRepairPlan(f.root,...f.save()),/IMPORT_PATH.*render-qa/u)
  assert.equal(fs.existsSync(path.join(f.root,'data/ep64-reviewed-repair')),false)
  for(const series of ['下週族群風向','每週台股大小事','上週大小事開獎']) assert.equal(repairImportAllowed(`ep64/${series}/render-qa.json`),false)
  for(const name of ['deliverables','card-qa.config','card-process-receipt','card-render-receipt','visual-signoff']) assert.equal(repairImportAllowed(`ep64/${name}.json`),true)
  assert.equal(repairImportAllowed('ep64/下週族群風向/render-options.json'),true)
})
