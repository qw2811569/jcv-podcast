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

export async function prereviewFridayCarouselQa({root,episodeArg,now=new Date()}) {
  if (!/^ep[1-9]\d*$/u.test(episodeArg ?? '') || fs.realpathSync(root)!==path.resolve(root)) fail('physical root/episode required')
  const contract = loadEpisodeContract({podcastDir:root,episodeArg})
  const descriptor = buildManifest(contract).artifacts.friday_carousel
  const epDir = path.join(root,episodeArg), htmlRel = descriptor.source_html
  const config = JSON.parse(fs.readFileSync(path.join(epDir,'card-qa.config.json')))
  if (!config.scopes?.friday_carousel?.font_integrity) fail('missing scopes.friday_carousel.font_integrity')
  const prepared = prepareFridayRelease({podcastDir:root,episodeArg,mode:'check',now})
  if (prepared.status !== 'READY') fail(`prepare ${JSON.stringify(prepared)}`)
  const directory = path.dirname(path.join(epDir,htmlRel))
  const projection = JSON.parse(fs.readFileSync(path.join(directory,'draft-roster-projection.json')))
  const draftCard = JSON.parse(fs.readFileSync(path.join(directory,'card-data.json')))
  const draftHtml = fs.readFileSync(path.join(epDir,htmlRel),'utf8')
  const receipt=JSON.parse(fs.readFileSync(path.join(directory,'render-qa.json')))
  if (receipt.status!=='DRAFT_VISUAL_QA_PASS') fail('missing renderer QA PASS')
  const rendered={...receipt.outputs,...Object.fromEntries(Object.entries(receipt.review_thumbnails_240.files).map(([name,sha])=>[path.join(receipt.review_thumbnails_240.dir,name),sha]))}
  for (const [relative,sha] of Object.entries(rendered)) {
    if (path.isAbsolute(relative)||relative.split(/[\\/]/u).includes('..')||hash(fs.readFileSync(path.join(root,relative)))!==sha) fail(`rendered original drift: ${relative}`)
  }
  const plan = expectedFridayReleasePlan({root,episodeArg,projection,draftHtml,draftCard,issuedAt:now.toISOString()})
  // Only a disposable inspection overlay receives planned canonical bytes.
  // Other episodes need authority JSON/Markdown, never their rendered images.
  const overlay = fs.mkdtempSync(path.join(os.tmpdir(),'friday-prereview-'))
  try {
    for (const entry of fs.readdirSync(root,{withFileTypes:true})) {
      if (!['data','tools','vendor'].includes(entry.name) && !/^ep\d+$/u.test(entry.name) && entry.name!=='episode-registry.json') continue
      fs.cpSync(path.join(root,entry.name),path.join(overlay,entry.name),{recursive:true,filter:source=>{
        const rel=path.relative(root,source), parts=rel.split(path.sep)
        // Audio originals never feed the card QA or public-call inspector.
        // Keep their potentially large bytes/storage aliases out of this copy.
        if (/^ep\d+$/u.test(parts[0]) && parts[1]==='published-audio') return false
        if (parts[0]==='vendor' && parts.length>1 && parts[1]!=='fonts') return false
        if (parts[0]==='data' && ['card-jobs','research-card-jobs'].includes(parts[1]) && parts.length>2 && parts[2]!==episodeArg) return false
        if (parts.some(part=>part==='node_modules'||part==='.tmp'||part==='review'||part==='reviews')) return false
        if (fs.lstatSync(source).isSymbolicLink()) fail(`inspection input alias: ${rel}`)
        if (/^ep\d+$/u.test(parts[0]) && parts[0]!==episodeArg && !fs.statSync(source).isDirectory()) return /\.(?:json|md)$/u.test(source)
        return true
      }})
    }
    for (const item of plan) { const file=path.join(overlay,item.rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,item.bytes) }
    // The unmodified checker requires the final roster. Run it against the
    // exact prepare plan in the overlay; all per-number/font/source rules stay on.
    run('check-card-qa.mjs',[episodeArg,'--podcast-dir',overlay,'--research-role','friday_carousel'],root)
    const inspected = JSON.parse(run('freeze-published-calls.mjs',[episodeArg,'--inspect','--inspect-root',overlay,'--policy','quadrants-v2','--card',htmlRel],root))
    return {status:'READY',prepare:prepared.status,inspected_calls:inspected.calls.length}
  } finally { fs.rmSync(overlay,{recursive:true,force:true}) }
}
