import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildAppPackage, verifyAppPackage, prepareDriveUploadPlan } from './lib/app-package.mjs'

export function main(argv) {
  const [command, ...args] = argv
  const options = {}
  for (let i = 0; i < args.length; i += 2) {
    if (!/^--[a-z-]+$/u.test(args[i]) || !args[i + 1] || args[i + 1].startsWith('--') || options[args[i]]) throw Error('APP_PACKAGE_ARGUMENTS')
    options[args[i]] = args[i + 1]
  }
  const allowed = command === 'export' ? ['--config', '--source-root', '--output-root']
    : command === 'verify' ? ['--directory', '--package-id']
      : command === 'drive-plan' ? ['--directory', '--package-id', '--folder-id'] : []
  if (!allowed.length || Object.keys(options).some(x => !allowed.includes(x)) || allowed.some(x => !options[x])) {
    throw Error('Usage: export-app-package.mjs export --config FILE --source-root DIR --output-root DIR | verify --directory DIR --package-id SHA | drive-plan --directory DIR --package-id SHA --folder-id ID')
  }
  if (command === 'export') return buildAppPackage({ sourceRoot: options['--source-root'], outputRoot: options['--output-root'], config: JSON.parse(fs.readFileSync(options['--config'], 'utf8')) })
  const input = { directory: options['--directory'], expectedPackageId: options['--package-id'] }
  return command === 'verify' ? verifyAppPackage(input) : prepareDriveUploadPlan({ ...input, folderId: options['--folder-id'] })
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.stdout.write(`${JSON.stringify(main(process.argv.slice(2)), null, 2)}\n`) }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 2 }
}
