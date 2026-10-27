import fs from 'node:fs'
import { hasNativeReadContext, nativeReadFsCall } from './podcast-native-read-context.mjs'

const methods = new Map()
const promises = new Proxy(Object.create(null), {
  get(_target, key) {
    const value = fs.promises[key]
    return typeof value === 'function' ? (...args) => hasNativeReadContext()
      ? nativeReadFsCall(`promises.${String(key)}`, args)
      : Reflect.apply(fs.promises[key], fs.promises, args) : value
  },
  set() { return false },
})
function method(name) {
  if (!methods.has(name)) {
    const call = (...args) => hasNativeReadContext()
      ? nativeReadFsCall(name, args)
      : Reflect.apply(name === 'realpathSync.native' ? fs.realpathSync.native : fs[name], fs, args)
    if (name === 'realpathSync') Object.defineProperty(call, 'native', { value: (...args) => method('realpathSync.native')(...args) })
    methods.set(name, call)
  }
  return methods.get(name)
}
// Each invocation resolves the ambient scope. No original method is captured by
// a loader at module initialization, and node:fs itself is never modified.
export default new Proxy(Object.create(null), {
  get(_target, key) {
    if (key === 'promises') return hasNativeReadContext() ? nativeReadFsCall('promises', []) : promises
    const value = fs[key]
    return typeof value === 'function' ? method(key) : value
  },
  set() { return false },
  defineProperty() { return false },
  deleteProperty() { return false },
})
