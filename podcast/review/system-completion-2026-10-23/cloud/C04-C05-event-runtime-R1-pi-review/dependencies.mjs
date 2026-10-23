import { createRequire, registerHooks } from 'node:module'
// Only the expressly authorized installed P3 node_modules dependency tree.
const require = createRequire('/home/chenkuichen/app/jcv-podcast/node_modules/ajv/package.json')
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === 'ajv' || specifier.startsWith('ajv/')) {
    return nextResolve(require.resolve(specifier), context)
  }
  return nextResolve(specifier, context)
} })
