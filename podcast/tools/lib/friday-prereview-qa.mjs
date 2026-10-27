// Deterministic pre-review checks only. No model, verdict, canonical writer or
// test fixture is reachable here. Existing policies are verified, never repinned.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { validateCardFontIntegrity } from './card-font-integrity.mjs'
import { buildManifest, loadEpisodeContract } from './episode-contract.mjs'
import { diskSpaceSnapshot, DEFAULT_MIN_FREE_BYTES } from './podcast-disk-space.mjs'
import { fridayRuntimeResourceNames, FRIDAY_RUNTIME_FONTS } from './friday-runtime-resources.mjs'
import { resolveFridayCardLifecycle } from './research-card-lane.mjs'
import { expectedFridayReleasePlan, prepareFridayRelease } from '../prepare-friday-release.mjs'

const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const tools = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fail = message => { throw Error(`FRIDAY_PREREVIEW_QA: ${message}`) }

export function nativeFridayFontPolicy(actual, existing = null) {
  if (existing !== null) {
    const errors = validateCardFontIntegrity(actual, existing)
    if (errors.length) fail(errors.join('；'))
    return existing
  }
  const required = new Set(actual.platformFonts.filter(font => !font.isCustomFont).map(font => font.postScriptName))
  const systemFontFiles = []
  if (required.size) {
    const files = execFileSync('fc-list', ['--format', '%{file}\n'], {encoding:'utf8'}).trim().split('\n')
    for (const file of [...new Set(files)].sort()) {
      const real = fs.realpathSync(file)
      const names = execFileSync('fc-scan', ['--format', '%{postscriptname}\n', real], {encoding:'utf8'}).trim().split('\n')
      const used = [...new Set(names.filter(name => required.has(name)))]
      if (!used.length) continue
      systemFontFiles.push({path:real, sha256:hash(fs.readFileSync(real)), postScriptNames:used})
      for (const name of used) required.delete(name)
      if (!required.size) break
    }
  }
  if (required.size) fail(`native font metadata unresolved: ${[...required].join(',')}`)
  const policy = {...actual.hashes, systemFontFiles}
  const errors = validateCardFontIntegrity(actual, policy)
  if (errors.length) fail(errors.join('；'))
  return policy
}

export function fridayFontConfig({root, episodeArg, actual}) {
  const file = path.join(root, episodeArg, 'card-qa.config.json')
  const raw = fs.existsSync(file) ? fs.readFileSync(file) : null
  const config = raw ? JSON.parse(raw) : {}
  if (!config || typeof config !== 'object' || Array.isArray(config)
    || (config.scopes !== undefined && (!config.scopes || typeof config.scopes !== 'object' || Array.isArray(config.scopes)))) fail('invalid QA scopes')
  const scope = config.scopes?.friday_carousel ?? {}
  const policy = nativeFridayFontPolicy(actual, scope.font_integrity ?? null)
  const value = {...config, scopes:{...config.scopes, friday_carousel:{...scope, font_integrity:policy}}}
  return {target:file, bytes:scope.font_integrity ? raw : Buffer.from(`${JSON.stringify(value,null,2)}\n`)}
}

function run(tool, args, cwd) {
  try { return execFileSync(process.execPath, [path.join(tools,tool), ...args], {cwd,encoding:'utf8',timeout:120000,maxBuffer:32*1024*1024}) }
  catch (error) { fail(`${tool} exit=${error.status ?? error.code}: ${error.stdout ?? ''}${error.stderr ?? error.message}`) }
}

// A selected dependency is always an original regular file, including every
// parent. Never follow storage aliases or copy the surrounding runtime tree.
function inspectionOriginal(root, relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.includes('\\')
    || relative.split('/').some(part => !part || part === '.' || part === '..' || part === 'published-audio')) fail(`inspection input path: ${relative}`)
  let file = root
  for (const part of relative.split('/')) {
    file = path.join(file, part)
    if (fs.lstatSync(file).isSymbolicLink()) fail(`inspection input alias: ${relative}`)
  }
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    const before = fs.fstatSync(fd)
    if (!before.isFile() || before.nlink !== 1) fail(`inspection input hardlink/nonfile: ${relative}`)
    const bytes = fs.readFileSync(fd), after = fs.fstatSync(fd)
    const identity = stat => [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs, stat.nlink].join(':')
    if (identity(before) !== identity(after)) fail(`inspection input drift: ${relative}`)
    return {path:relative, bytes, sha256:hash(bytes), identity:identity(after)}
  } finally { fs.closeSync(fd) }
}

function inspectionDirectory(root, relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.includes('\\')
    || relative.split('/').some(part => !part || part === '.' || part === '..')) fail(`inspection directory path: ${relative}`)
  let file = root
  for (const part of relative.split('/')) {
    file = path.join(file, part)
    const stat = fs.lstatSync(file)
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail(`inspection directory alias: ${relative}`)
  }
  const stat = fs.lstatSync(file)
  return {path:relative, identity:[stat.dev,stat.ino,stat.mtimeMs,stat.ctimeMs].join(':')}
}

async function inspectionClosure({root, episodeArg, htmlRel, rendered, plan}) {
  // Use the same authority collector and fixed executable/schema/font contract
  // as signed review; callers cannot select a smaller input population.
  const {fridayCarouselReviewSourceSnapshot} = await import('../run-podcast-card-job.mjs')
  const source = fridayCarouselReviewSourceSnapshot(root, episodeArg)
  const lifecycle = resolveFridayCardLifecycle(root, episodeArg)
  // Inspection has never accepted copy amendments. Do not hide a retained
  // version directory merely because it is outside the new-lane input list.
  for (const rel of [`${lifecycle.directory}/copy-versions`,
    `data/card-jobs/${episodeArg}/reselection-versions`, `data/card-jobs/${episodeArg}/friday-reselections.jsonl`]) {
    try { fs.lstatSync(path.join(root,rel)) } catch (error) { if (error.code === 'ENOENT') continue; throw error }
    fail(`inspection unsupported copy/reselection authority: ${rel}`)
  }
  const names = new Set([...fridayRuntimeResourceNames(), ...Object.entries(source).filter(([,sha])=>sha!==null).map(([name])=>name),
    'episode-registry.json', `${episodeArg}/card-qa.config.json`, `${episodeArg}/deliverables.json`,
    `${episodeArg}/${htmlRel}`, ...Object.keys(rendered)])
  // These fixed optional files are presence-sensitive branches in the original
  // freezer/QA/lifecycle readers. Preserve presence, including invalid originals.
  for (const name of ['owner.json','latest.json','friday-release.jsonl','friday-copy-amendments.jsonl']) {
    const rel = `${lifecycle.directory}/${name}`
    try { fs.lstatSync(path.join(root,rel)); names.add(rel) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  const directories = new Map()
  if (lifecycle.generation > 1) {
    for (const name of ['owner.json','latest.json','equivalence-mode.json','friday-release.jsonl',
      'generation-protocol.json','current-generation.json','generation-activation.json',
      'repair/reservation.json','repair/consume-intent.json']) {
      const rel = `${lifecycle.ownerDirectory}/${name}`
      try { fs.lstatSync(path.join(root,rel)); names.add(rel) } catch (error) { if (error.code !== 'ENOENT') throw error }
    }
    const claim = `${lifecycle.ownerDirectory}/repair/launch-claim`
    directories.set(claim,inspectionDirectory(root,claim))
  }
  for (const name of ['public-issuance.json','public-issuance-finalization.json','finalization-gap-acceptance.json','selection-validation-report.json','selection-validation-report.md']) {
    const rel = `${episodeArg}/${name}`
    try { fs.lstatSync(path.join(root,rel)); names.add(rel) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  // The original checker must still see undeclared HTML/PNG in the selected
  // scope. They cannot be hidden by copying only the manifest's four names.
  const cardDirectory = path.posix.dirname(`${episodeArg}/${htmlRel}`)
  for (const entry of fs.readdirSync(path.join(root,cardDirectory))) {
    if (/\.(?:html?|png|jpe?g)$/iu.test(entry)) names.add(`${cardDirectory}/${entry}`)
  }
  const originals = new Map(), nativeOriginals = new Map()
  const add = name => {
    if (originals.has(name)) return
    const row = inspectionOriginal(root,name)
    originals.set(name,row)
    // Only signed authority refs, not arbitrary strings or directory walks,
    // extend the data closure. The unmodified gates validate their semantics.
    if (!name.endsWith('.json') || name.startsWith('tools/') || name.startsWith('vendor/')) return
    const refs = value => {
      if (!value || typeof value !== 'object') return
      if (typeof value.archive_root === 'string' && value.payload_ref?.path === 'payload.json') {
        const payload = value.payload_ref
        const owners = [lifecycle.ownerDirectory ?? lifecycle.directory,lifecycle.directory]
        if (!/^[a-f0-9]{64}$/u.test(payload.sha256 ?? '')
          || !owners.some(owner => value.archive_root === `${owner}/signed-draft/${payload.sha256}`)) fail('inspection signed archive path')
        const relative = `${value.archive_root}/payload.json`, original = inspectionOriginal(root,relative)
        if (original.sha256 !== payload.sha256 || original.bytes.length !== payload.bytes) fail(`inspection signed archive drift: ${relative}`)
        add(relative)
        for (const [key,child] of Object.entries(value)) if (key !== 'payload_ref') refs(child)
        return
      }
      if (typeof value.path === 'string' && /^[a-f0-9]{64}$/u.test(value.sha256 ?? '')) {
        if (path.isAbsolute(value.path) && Array.isArray(value.postScriptNames)) {
          const row = inspectionOriginal(path.parse(value.path).root, value.path.slice(1))
          if (row.sha256 !== value.sha256) fail(`native font drift: ${value.path}`)
          nativeOriginals.set(value.path,{...row,path:value.path})
        } else if (path.isAbsolute(value.path)) {
          const relative = path.relative(root,value.path).split(path.sep).join('/')
          if (!FRIDAY_RUNTIME_FONTS.includes(relative)) fail(`inspection unsupported absolute ref: ${value.path}`)
          const font = inspectionOriginal(root,relative)
          if (font.sha256 !== value.sha256) fail(`vendor font drift: ${value.path}`)
          add(relative)
        } else add(value.path)
      }
      for (const child of Object.values(value)) refs(child)
    }
    const value = JSON.parse(row.bytes)
    if (name === `${episodeArg}/cowork/brief.research.json`) {
      // Match the existing source collector's declared consumption contract.
      refs(value.required_inputs ?? [])
      refs((value.optional_inputs ?? []).filter(input=>input.consumable===true))
    } else if (name === 'data/strategy-evaluation/research-mainline-shadow-index.json') {
      refs(value.active_policy_ref)
      refs((value.entries ?? []).filter(entry=>Number(entry.episode?.slice(2))<=Number(episodeArg.slice(2))))
    } else refs(value)
  }
  for (const name of names) add(name)
  // Planned canonical files may also carry independently pinned history refs.
  for (const item of plan) {
    if (!item.rel.endsWith('.json')) continue
    const refs = value => {
      if (!value || typeof value !== 'object') return
      if (typeof value.path === 'string' && /^[a-f0-9]{64}$/u.test(value.sha256 ?? '') && !plan.some(row=>row.rel===value.path)) add(value.path)
      for (const child of Object.values(value)) refs(child)
    }
    refs(JSON.parse(item.bytes))
  }
  return {originals,nativeOriginals,directories}
}

export async function prereviewFridayCarouselQa({root,episodeArg,now=new Date()}) {
  if (!/^ep[1-9]\d*$/u.test(episodeArg ?? '') || fs.realpathSync(root)!==path.resolve(root)) fail('physical root/episode required')
  const contract = loadEpisodeContract({podcastDir:root,episodeArg})
  const descriptor = buildManifest(contract).artifacts.friday_carousel
  const epDir = path.join(root,episodeArg), htmlRel = descriptor.source_html
  const read = relative => inspectionOriginal(root,relative).bytes
  const config = JSON.parse(read(`${episodeArg}/card-qa.config.json`))
  if (!config.scopes?.friday_carousel?.font_integrity) fail('missing scopes.friday_carousel.font_integrity')
  const prepared = prepareFridayRelease({podcastDir:root,episodeArg,mode:'check',now})
  if (prepared.status !== 'READY') fail(`prepare ${JSON.stringify(prepared)}`)
  const projection = JSON.parse(read(`${episodeArg}/${path.posix.dirname(htmlRel)}/draft-roster-projection.json`))
  const draftCard = JSON.parse(read(`${episodeArg}/${path.posix.dirname(htmlRel)}/card-data.json`))
  const draftHtml = read(`${episodeArg}/${htmlRel}`).toString('utf8')
  const receipt=JSON.parse(read(`${episodeArg}/${path.posix.dirname(htmlRel)}/render-qa.json`))
  if (receipt.status!=='DRAFT_VISUAL_QA_PASS') fail('missing renderer QA PASS')
  const rendered={...receipt.outputs,...Object.fromEntries(Object.entries(receipt.review_thumbnails_240.files).map(([name,sha])=>[path.join(receipt.review_thumbnails_240.dir,name),sha]))}
  for (const [relative,sha] of Object.entries(rendered)) {
    if (path.isAbsolute(relative)||relative.split(/[\\/]/u).includes('..')||hash(read(relative))!==sha) fail(`rendered original drift: ${relative}`)
  }
  const plan = expectedFridayReleasePlan({root,episodeArg,projection,draftHtml,draftCard,issuedAt:now.toISOString()})
  const {originals,nativeOriginals,directories} = await inspectionClosure({root,episodeArg,htmlRel,rendered,plan})
  const copyBytes = [...originals.values()].reduce((sum,row)=>sum+row.bytes.length,0)
  const plannedBytes = plan.reduce((sum,row)=>sum+Buffer.byteLength(row.bytes),0)
  const diskBefore = diskSpaceSnapshot([os.tmpdir()], DEFAULT_MIN_FREE_BYTES + copyBytes + plannedBytes)
  if (!diskBefore.ok) fail(`inspection disk reserve: ${JSON.stringify(diskBefore)}`)
  const overlay = fs.mkdtempSync(path.join(os.tmpdir(),'friday-prereview-'))
  try {
    for (const row of directories.values()) fs.mkdirSync(path.join(overlay,row.path),{recursive:true})
    for (const row of originals.values()) {
      const file = path.join(overlay,row.path)
      fs.mkdirSync(path.dirname(file),{recursive:true})
      fs.writeFileSync(file,row.bytes,{flag:'wx'})
    }
    for (const item of plan) { const file=path.join(overlay,item.rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,item.bytes) }
    // The unmodified checker requires the final roster. Run it against the
    // exact prepare plan in the overlay; all per-number/font/source rules stay on.
    run('check-card-qa.mjs',[episodeArg,'--podcast-dir',overlay,'--research-role','friday_carousel'],root)
    const inspected = JSON.parse(run('freeze-published-calls.mjs',[episodeArg,'--inspect','--inspect-root',overlay,'--policy','quadrants-v2','--card',htmlRel],root))
    for (const row of originals.values()) {
      const current = inspectionOriginal(root,row.path)
      if (current.identity !== row.identity || current.sha256 !== row.sha256) fail(`inspection input drift: ${row.path}`)
    }
    for (const row of nativeOriginals.values()) {
      const current = inspectionOriginal(path.parse(row.path).root,row.path.slice(1))
      if (current.identity !== row.identity || current.sha256 !== row.sha256) fail(`native font drift: ${row.path}`)
    }
    for (const row of directories.values()) {
      if (inspectionDirectory(root,row.path).identity !== row.identity) fail(`inspection directory drift: ${row.path}`)
    }
    const diskAfter = diskSpaceSnapshot([overlay])
    if (!diskAfter.ok) fail(`inspection disk reserve after copy: ${JSON.stringify(diskAfter)}`)
    return {status:'READY',prepare:prepared.status,inspected_calls:inspected.calls.length,
      overlay:{schema_version:'friday-prereview-overlay/v1',copy_files:originals.size,copy_bytes:copyBytes,planned_bytes:plannedBytes,
        native_fonts:[...nativeOriginals.values()].map(row=>({path:row.path,bytes:row.bytes.length,sha256:row.sha256})),
        reserve_bytes:DEFAULT_MIN_FREE_BYTES,disk_before:diskBefore,disk_after:diskAfter,
        files:[...originals.values()].map(row=>({path:row.path,bytes:row.bytes.length,sha256:row.sha256}))}}

  } finally { fs.rmSync(overlay,{recursive:true,force:true}) }
}
