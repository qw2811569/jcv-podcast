import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'

const mode = process.argv[2]
const main = '/home/chenkuichen/app/jcv-podcast'
const roots = mode === 'baseline' ? [
  main,
  '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023',
  '/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023',
] : [
  '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023',
  '/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023',
]
function publicFile(target) {
  const realpath = fs.realpathSync(target)
  if (!realpath.startsWith(main + '/node_modules/')) throw new Error('OUTSIDE_CONFIGURED_P3_DEPENDENCY_TREE')
  const raw = fs.readFileSync(realpath)
  return { realpath, bytes: raw.length, sha256: createHash('sha256').update(raw).digest('hex') }
}
function esm(specifier, parentURL) {
  try {
    const url = import.meta.resolve(specifier, parentURL)
    return { url, ...publicFile(fileURLToPath(url)) }
  } catch (e) {
    return { error: { code: e.code ?? null, name: e.name, message: e.message } }
  }
}
const rows = roots.map(root => {
  const parent = path.join(root, 'podcast/tools/prepare-industry-map.mjs')
  const modules = path.join(root, 'node_modules')
  return {
    root, physicalRoot: fs.realpathSync(root), parent,
    nodeModules: fs.existsSync(modules) ? { exists: true, realpath: fs.realpathSync(modules) } : { exists: false },
    esm: ['ajv', 'ajv/dist/2020.js'].map(specifier => ({
      specifier, ...esm(specifier, pathToFileURL(parent).href),
    })),
  }
})
const installed = []
if (mode === 'baseline') {
  const req = createRequire(path.join(main, 'node_modules/ajv/package.json'))
  for (const specifier of ['ajv', 'fast-deep-equal', 'fast-uri', 'json-schema-traverse', 'require-from-string']) {
    try {
      const packagePath = req.resolve(specifier + '/package.json')
      const packageMeta = JSON.parse(fs.readFileSync(packagePath, 'utf8'))
      const entry = req.resolve(specifier)
      installed.push({ specifier, version: packageMeta.version, package: publicFile(packagePath),
        entry: publicFile(entry), dependencies: packageMeta.dependencies ?? {} })
    } catch (e) {
      installed.push({ specifier, error: { code: e.code ?? null, name: e.name, message: e.message } })
    }
  }
}
console.log(JSON.stringify({
  schema: 'c04-c05-node24-resolution-only/v1', mode,
  node: process.version, execPath: process.execPath, physicalBinary: fs.realpathSync(process.execPath),
  execArgv: process.execArgv, cwd: process.cwd(), nodeOptionsPresent: 'NODE_OPTIONS' in process.env,
  targetModuleEvaluation: false, roots: rows, installed,
}))
