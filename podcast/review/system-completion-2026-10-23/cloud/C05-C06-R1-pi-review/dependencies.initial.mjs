import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
// Only the expressly authorized installed P3 node_modules dependency tree.
const require = createRequire('/home/chenkuichen/app/jcv-podcast/node_modules/ajv/package.json')
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === 'ajv' || specifier.startsWith('ajv/')) {
    return nextResolve(pathToFileURL(require.resolve(specifier)).href, context)
  }
  return nextResolve(specifier, context)
} })
