import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { createRequire } from 'node:module'
import { createNativeResourceLedger, releaseNativeResourceLedger, reserveNativeResource,
  commitNativeResource, cancelNativeResource, chargeNativeResourceContent } from './podcast-native-read-context.mjs'
// Keep historical/Friday portable consumers independent of IMAP schema/Ajv.
// Node 24 require(esm) preserves the synchronous checker API; load only on use.
const require = createRequire(import.meta.url)
const helper = name => (...args) => require('../prepare-industry-map.mjs')[name](...args)
const contained = helper('contained'), read = helper('read'), write = helper('write')
const validPacket = helper('validPacket'), dateLabel = helper('dateLabel')
const protectEpisode = helper('protectEpisode'), withIndustryMapLock = helper('withIndustryMapLock')

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const present = (root, relative) => Boolean(fs.lstatSync(contained(root, relative), { throwIfNoEntry: false }))
const fail = reason => { throw Error(`IMAP_BINDING_${reason}`) }

const descriptorPath = descriptor => `/proc/self/fd/${descriptor}`
const generation = stat => [stat.dev, stat.ino, stat.mode, stat.uid, stat.gid,
  stat.size, stat.nlink, stat.mtimeNs, stat.ctimeNs].map(String).join(':')
const regular = stat => stat.isFile() && stat.nlink === 1n
const directoryIdentity = stat => [stat.dev, stat.ino, stat.mode, stat.uid, stat.gid].map(String).join(':')

// Private to the fixed IMAP resolver. Descriptors and namespace observations
// remain held until the complete business result has been verified.
class BindingReadScope {
  constructor(resourceLedger) {
    this.ownsResourceLedger = resourceLedger === undefined
    this.resourceLedger = resourceLedger ?? createNativeResourceLedger(Object.freeze({ kind: 'industry-map' }))
    this.descriptors = []; this.directories = new Map(); this.files = new Map()
    this.absent = []; this.listings = []
    this.transferredFiles = new Set(); this.transferredNamespaces = new Set()
  }
  open(podcastDir) {
    if (process.platform !== 'linux' || !fs.constants.O_NOFOLLOW || !fs.constants.O_NONBLOCK || !fs.constants.O_DIRECTORY) fail('READ_SCOPE_UNSUPPORTED')
    this.root = path.resolve(podcastDir)
    let parent = null
    for (const name of ['/', ...this.root.split('/').filter(Boolean)]) {
      const absolute = parent ? path.join(parent.path, name) : '/'
      const named = parent ? `${descriptorPath(parent.fd)}/${name}` : '/'
      const before = fs.lstatSync(named, { bigint: true })
      if (!before.isDirectory() || before.isSymbolicLink()) fail('READ_SCOPE_PARENT')
      const reservation = reserveNativeResource(this.resourceLedger, 'directory')
      let fd
      try { fd = fs.openSync(named, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
      catch (error) { cancelNativeResource(this.resourceLedger, reservation); throw error }
      this.descriptors.push(fd)
      const held = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(named, { bigint: true })
      if (!held.isDirectory() || generation(before) !== generation(held) || generation(held) !== generation(after)
        || fs.readlinkSync(descriptorPath(fd)) !== absolute) fail('READ_SCOPE_PARENT_DRIFT')
      commitNativeResource(this.resourceLedger, reservation, held)
      parent = { fd, path: absolute, named, stat: held }
      this.directories.set(absolute, parent)
    }
    this.rootDirectory = parent
  }
  parts(relative) {
    if (typeof relative !== 'string' || !relative || path.isAbsolute(relative)
      || relative.includes('\\') || relative.includes('\0') || relative.split('/').some(part => !part || part === '.' || part === '..')) fail('PATH_ESCAPE')
    return relative.split('/')
  }
  named(dir, name) { return `${descriptorPath(dir.fd)}/${name}` }
  stat(dir, name) {
    this.checkDirectory(dir)
    const namespace = generation(fs.fstatSync(dir.fd, { bigint: true }))
    try { return fs.lstatSync(this.named(dir, name), { bigint: true }) }
    catch (error) {
      if (error.code !== 'ENOENT') throw error
      if (namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
      this.absent.push({ dir, name, namespace }); return null
    }
  }
  directory(parts) {
    let dir = this.rootDirectory
    for (const name of parts) {
      const absolute = path.join(dir.path, name), cached = this.directories.get(absolute)
      if (cached) { this.checkDirectory(cached); dir = cached; continue }
      const before = this.stat(dir, name)
      if (!before) return null
      if (!before.isDirectory() || before.isSymbolicLink()) fail('READ_SCOPE_PARENT')
      const named = this.named(dir, name)
      const reservation = reserveNativeResource(this.resourceLedger, 'directory')
      let fd
      try { fd = fs.openSync(named, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
      catch (error) { cancelNativeResource(this.resourceLedger, reservation); throw error }
      this.descriptors.push(fd)
      const held = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(named, { bigint: true })
      if (!held.isDirectory() || generation(before) !== generation(held) || generation(held) !== generation(after)
        || fs.readlinkSync(descriptorPath(fd)) !== absolute) fail('READ_SCOPE_PARENT_DRIFT')
      commitNativeResource(this.resourceLedger, reservation, held)
      dir = { fd, path: absolute, named, stat: held }; this.directories.set(absolute, dir)
    }
    return dir
  }
  leaf(relative) {
    if (this.files.has(relative)) return this.files.get(relative)
    const parts = this.parts(relative), name = parts.pop(), dir = this.directory(parts)
    if (!dir) { this.files.set(relative, null); return null }
    const stat = this.stat(dir, name)
    if (!stat) { this.files.set(relative, null); return null }
    if (!regular(stat)) fail('READ_SCOPE_NOT_REGULAR')
    const file = { dir, name, stat, path: path.join(dir.path, name), fd: null, raw: null }
    this.files.set(relative, file); return file
  }
  present(relative) { return Boolean(this.leaf(relative)) }
  whole(fd, size) {
    if (size < 0n || size > BigInt(Number.MAX_SAFE_INTEGER)) fail('READ_SCOPE_SIZE')
    const stat = fs.fstatSync(fd, { bigint: true }); chargeNativeResourceContent(this.resourceLedger, stat)
    const bytes = Buffer.alloc(Number(size))
    let offset = 0
    while (offset < bytes.length) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, offset)
      if (count === 0) fail('READ_SCOPE_SHORT_READ')
      offset += count
    }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, offset) !== 0) fail('READ_SCOPE_TRAILING_BYTES')
    return bytes
  }
  read(relative) {
    const file = this.leaf(relative)
    if (!file) return null
    if (file.fd === null) {
      this.checkFile(file)
      const reservation = reserveNativeResource(this.resourceLedger, 'file')
      try { file.fd = fs.openSync(this.named(file.dir, file.name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
      catch (error) { cancelNativeResource(this.resourceLedger, reservation); throw error }
      this.descriptors.push(file.fd)
      this.checkFile(file)
      commitNativeResource(this.resourceLedger, reservation, fs.fstatSync(file.fd, { bigint: true }))
      file.raw = this.whole(file.fd, file.stat.size)
    }
    this.checkFile(file)
    return Buffer.from(file.raw)
  }
  list(relative) {
    const dir = this.directory(this.parts(relative))
    if (!dir) { const error = Error(`ENOENT: ${relative}`); error.code = 'ENOENT'; throw error }
    this.checkDirectory(dir)
    const namespace = generation(fs.fstatSync(dir.fd, { bigint: true }))
    const names = fs.readdirSync(descriptorPath(dir.fd)).sort()
    this.checkDirectory(dir)
    const after = fs.readdirSync(descriptorPath(dir.fd)).sort()
    if (!isDeepStrictEqual(names, after) || namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
    this.listings.push({ dir, names, namespace }); return names
  }
  checkDirectory(dir) {
    const held = fs.fstatSync(dir.fd, { bigint: true }), named = fs.lstatSync(dir.named, { bigint: true })
    if (!held.isDirectory() || !named.isDirectory() || named.isSymbolicLink()
      || directoryIdentity(held) !== directoryIdentity(dir.stat) || directoryIdentity(named) !== directoryIdentity(dir.stat)
      || fs.readlinkSync(descriptorPath(dir.fd)) !== dir.path) fail('READ_SCOPE_PARENT_DRIFT')
  }
  checkFile(file) {
    this.checkDirectory(file.dir)
    const named = fs.lstatSync(this.named(file.dir, file.name), { bigint: true })
    if (!regular(named) || generation(named) !== generation(file.stat)) fail('READ_SCOPE_FILE_DRIFT')
    if (file.fd !== null) {
      const held = fs.fstatSync(file.fd, { bigint: true })
      if (!regular(held) || generation(held) !== generation(file.stat)
        || fs.readlinkSync(descriptorPath(file.fd)) !== file.path) fail('READ_SCOPE_FILE_DRIFT')
    }
  }
  verify() {
    for (const file of this.files.values()) if (file && !this.transferredFiles.has(file.path)) {
      this.checkFile(file)
      if (file.fd !== null && !this.whole(file.fd, file.stat.size).equals(file.raw)) fail('READ_SCOPE_BYTES_DRIFT')
      this.checkFile(file)
    }
    for (const { dir, name, namespace } of this.absent) {
      if (this.transferredFiles.has(path.join(dir.path, name))) continue
      this.checkDirectory(dir)
      try { fs.lstatSync(this.named(dir, name)); fail('READ_SCOPE_ABSENCE_DRIFT') }
      catch (error) { if (error.code !== 'ENOENT') throw error }
      if (!this.transferredNamespaces.has(dir.path)
        && namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
    }
    for (const { dir, names, namespace } of this.listings) {
      this.checkDirectory(dir)
      if (!isDeepStrictEqual(names, fs.readdirSync(descriptorPath(dir.fd)).sort())
        || namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
      this.checkDirectory(dir)
    }
    for (const dir of this.directories.values()) this.checkDirectory(dir)
    for (const file of this.files.values()) if (file && !this.transferredFiles.has(file.path)) this.checkFile(file)
  }
  close(hasPrimary) {
    let secondary
    for (const descriptor of this.descriptors.reverse()) try { fs.closeSync(descriptor) } catch (error) { secondary ??= error }
    if (this.ownsResourceLedger) try { releaseNativeResourceLedger(this.resourceLedger) } catch (error) { secondary ??= error }
    if (!hasPrimary && secondary) throw secondary
  }
}

const NATIVE_BINDINGS = new WeakMap()
const ACTIVE_NATIVE_BINDINGS = new Map()
const nativeKey = (root, episode) => JSON.stringify([root, episode])
const minimalContract = contract => ({ episode: contract.episode, episodeArg: contract.episodeArg,
  slotType: contract.slotType, registry: { air_date: contract.registry.air_date } })
const HANDOFF_NAMES = Object.freeze({
  marker: 'industry-map-consumed.json',
  research_brief: 'brief.research.json',
  source_freeze: 'source-freeze.json',
})

function nativeFields(input, keys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) fail('NATIVE_SNAPSHOT_ARGUMENT')
  const actual = Reflect.ownKeys(input)
  if (actual.length !== keys.length || actual.some(key => typeof key !== 'string' || !keys.includes(key))) fail('NATIVE_SNAPSHOT_ARGUMENT')
  const result = {}
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key)
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) fail('NATIVE_SNAPSHOT_ARGUMENT')
    result[key] = descriptor.value
  }
  return result
}
function nativeEntry(handle) {
  const entry = handle && NATIVE_BINDINGS.get(handle)
  if (!entry || !entry.active || entry.pid !== process.pid) fail('NATIVE_SNAPSHOT_INVALID')
  const registered = ACTIVE_NATIVE_BINDINGS.get(entry.key)
  if (!registered || registered.entry !== entry || registered.generation !== entry.generation) fail('NATIVE_SNAPSHOT_INVALID')
  return entry
}
function ownedBinding(binding) {
  const value = structuredClone(binding)
  const freeze = item => {
    if (item !== null && typeof item === 'object') {
      for (const child of Object.values(item)) freeze(child)
      Object.freeze(item)
    }
    return item
  }
  return freeze(value)
}

// This capability retains the exact read transaction across the native builder.
// Public/legacy resolve calls still close their independent read transaction.
export function captureNativeIndustryMapBinding(input) {
  const keys = input && Object.hasOwn(input, 'resourceLedger') ? ['podcastDir', 'contract', 'resourceLedger'] : ['podcastDir', 'contract']
  const { podcastDir, contract: suppliedContract, resourceLedger } = nativeFields(input, keys)
  const contract = ownedBinding(minimalContract(suppliedContract))
  const root = path.resolve(podcastDir), key = nativeKey(root, contract.episodeArg)
  if (ACTIVE_NATIVE_BINDINGS.has(key)) fail('NATIVE_SNAPSHOT_ALREADY_ACTIVE')
  if (!industryMapEnabled(contract)) return Object.freeze({ binding: null, snapshot_handle: null })
  if (typeof contract.episodeArg !== 'string' || !/^ep[1-9][0-9]*$/u.test(contract.episodeArg)) fail('NATIVE_SNAPSHOT_EPISODE')
  const scope = new BindingReadScope(resourceLedger)
  let retained = false, hasPrimary = false
  try {
    scope.open(podcastDir)
    const binding = ownedBinding(resolveBinding(scope.root, contract, false, scope))
    scope.verify()
    const handle = Object.freeze({}), result = Object.freeze({ binding: ownedBinding(binding), snapshot_handle: handle })
    if (ACTIVE_NATIVE_BINDINGS.has(key)) fail('NATIVE_SNAPSHOT_ALREADY_ACTIVE')
    const entry = { active: true, pid: process.pid, scope, binding, key, generation: Symbol('native-industry-map'),
      contract, episode: contract.episodeArg, handedOff: false }
    NATIVE_BINDINGS.set(handle, entry)
    ACTIVE_NATIVE_BINDINGS.set(key, { entry, generation: entry.generation })
    retained = true
    return result
  } catch (error) { hasPrimary = true; throw error }
  finally { if (!retained) scope.close(hasPrimary) }
}

export function assertNativeIndustryMapSnapshot(input) {
  const { snapshotHandle, binding } = nativeFields(input, ['snapshotHandle', 'binding'])
  if (snapshotHandle === null && binding === null) return
  const entry = nativeEntry(snapshotHandle)
  if (!isDeepStrictEqual(binding, entry.binding)) fail('NATIVE_SNAPSHOT_BINDING_DRIFT')
  entry.scope.verify()
}

// W installs its own continuous namespace/file guards before this fixed handoff.
// The supplied descriptors are observations, never paths or write permission.
export function handoffNativeIndustryMapPreparation(input) {
  const { snapshotHandle, observations } = nativeFields(input, ['snapshotHandle', 'observations'])
  const entry = nativeEntry(snapshotHandle)
  if (entry.handedOff) fail('NATIVE_SNAPSHOT_ALREADY_HANDED_OFF')
  const supplied = nativeFields(observations, Object.keys(HANDOFF_NAMES))
  const scope = entry.scope, coworkPath = path.join(scope.root, entry.episode, 'cowork')
  const parent = scope.directories.get(coworkPath)
  if (!parent) fail('NATIVE_SNAPSHOT_PARENT_MISSING')
  scope.verify()
  const transferred = []
  for (const [role, name] of Object.entries(HANDOFF_NAMES)) {
    const { parent_fd: parentFd, file_fd: fileFd } = nativeFields(supplied[role], ['parent_fd', 'file_fd'])
    if (!Number.isSafeInteger(parentFd) || parentFd < 0
      || (fileFd !== null && (!Number.isSafeInteger(fileFd) || fileFd < 0))) fail('NATIVE_SNAPSHOT_DESCRIPTOR')
    const heldParent = fs.fstatSync(parent.fd, { bigint: true }), observedParent = fs.fstatSync(parentFd, { bigint: true })
    if (!observedParent.isDirectory() || generation(observedParent) !== generation(heldParent)
      || fs.readlinkSync(descriptorPath(parentFd)) !== coworkPath) fail('NATIVE_SNAPSHOT_PARENT_DRIFT')
    const relative = `${entry.episode}/cowork/${name}`
    if (!scope.files.has(relative)) fail('NATIVE_SNAPSHOT_UNOBSERVED_ROLE')
    const original = scope.files.get(relative), namedPath = scope.named(parent, name)
    if (!original) {
      if (fileFd !== null) fail('NATIVE_SNAPSHOT_ABSENCE_DRIFT')
      try { fs.lstatSync(namedPath); fail('NATIVE_SNAPSHOT_ABSENCE_DRIFT') }
      catch (error) { if (error.code !== 'ENOENT') throw error }
    } else {
      if (fileFd === null || original.fd === null) fail('NATIVE_SNAPSHOT_DESCRIPTOR')
      scope.checkFile(original)
      const held = fs.fstatSync(fileFd, { bigint: true }), named = fs.lstatSync(namedPath, { bigint: true })
      if (!regular(held) || !regular(named) || generation(held) !== generation(original.stat)
        || generation(named) !== generation(original.stat)
        || fs.readlinkSync(descriptorPath(fileFd)) !== original.path) fail('NATIVE_SNAPSHOT_FILE_DRIFT')
      if (!scope.whole(fileFd, held.size).equals(original.raw)) fail('NATIVE_SNAPSHOT_BYTES_DRIFT')
      const after = fs.fstatSync(fileFd, { bigint: true }), afterNamed = fs.lstatSync(namedPath, { bigint: true })
      if (!regular(after) || !regular(afterNamed) || generation(after) !== generation(original.stat)
        || generation(afterNamed) !== generation(original.stat)) fail('NATIVE_SNAPSHOT_FILE_DRIFT')
    }
    const afterParent = fs.fstatSync(parentFd, { bigint: true })
    if (!afterParent.isDirectory() || generation(afterParent) !== generation(heldParent)
      || fs.readlinkSync(descriptorPath(parentFd)) !== coworkPath) fail('NATIVE_SNAPSHOT_PARENT_DRIFT')
    transferred.push(path.join(coworkPath, name))
  }
  scope.verify()
  for (const absolute of transferred) scope.transferredFiles.add(absolute)
  scope.transferredNamespaces.add(coworkPath)
  entry.handedOff = true
}

export function releaseNativeIndustryMapSnapshot(input) {
  const { snapshotHandle } = nativeFields(input, ['snapshotHandle'])
  if (snapshotHandle === null) return
  const entry = NATIVE_BINDINGS.get(snapshotHandle)
  if (!entry || entry.pid !== process.pid) fail('NATIVE_SNAPSHOT_INVALID')
  if (!entry.active) return
  nativeEntry(snapshotHandle)
  ACTIVE_NATIVE_BINDINGS.delete(entry.key)
  entry.active = false
  const scope = entry.scope
  entry.scope = null
  scope.close(false)
}

export function industryMapEnabled(contract) {
  return Number(contract.episode) >= 63 && contract.slotType === 'wed'
    && dateLabel(contract.registry.air_date).endsWith('(Wed)')
}

export function deferIndustryMap({ podcastDir, episode, expectedDate, reason }) {
  dateLabel(expectedDate)
  return withIndustryMapLock(podcastDir, root => {
    protectEpisode(root, episode, 'freeze')
    // A refused/corrupt existing edition or consumed state needs repair, never a downgrade.
    for (const name of ['industry-map-packet.json', 'industry-map-consumed.json', 'brief.research.json', 'brief.writing.json']) {
      if (read(root, `${episode}/cowork/${name}`)) return
    }
    if (read(root, `${episode}/cowork/industry-map-deferred.json`)) return
    write(root, `${episode}/cowork/industry-map-deferred.json`, json({
      schema: 'imap.deferred/v1', episode, marketTradeDate: expectedDate,
      marketTradeDateLabel: dateLabel(expectedDate), reason,
      rankingClaims: 'deferred', cacheFallback: false,
    }), true)
  })
}

// Read-only checks validate the edition. A writer sets the durable marker under
// the importer lock before opening packet bytes for actual consumption.
export function resolveIndustryMapBinding({ podcastDir, contract, consume = false }) {
  if (!consume && typeof podcastDir === 'string') {
    const root = path.resolve(podcastDir), registered = ACTIVE_NATIVE_BINDINGS.get(nativeKey(root, contract.episodeArg))
    if (registered) {
      const entry = registered.entry
      if (!entry.active || entry.pid !== process.pid || entry.generation !== registered.generation
        || entry.scope.root !== podcastDir || !isDeepStrictEqual(minimalContract(contract), entry.contract)) fail('NATIVE_SNAPSHOT_CONTRACT_DRIFT')
      entry.scope.verify()
      return ownedBinding(entry.binding)
    }
  }
  if (!industryMapEnabled(contract)) return null
  if (consume) return withIndustryMapLock(podcastDir, root => resolveBinding(root, contract, consume))
  const scope = new BindingReadScope()
  let hasPrimary = false
  try {
    scope.open(podcastDir)
    const binding = resolveBinding(scope.root, contract, false, scope)
    scope.verify()
    return binding
  } catch (error) { hasPrimary = true; throw error }
  finally { scope.close(hasPrimary) }
}

function resolveBinding(root, contract, consume, scope = null) {
  const episode = contract.episodeArg, date = contract.registry.air_date
  const packetPath = `${episode}/cowork/industry-map-packet.json`
  const consumedPath = `${episode}/cowork/industry-map-consumed.json`
  const deferredPath = `${episode}/cowork/industry-map-deferred.json`
  const markerBytes = (scope ? scope.read(consumedPath) : read(root, consumedPath)), marker = markerBytes ? JSON.parse(markerBytes) : null
  const existingBriefs = ['research', 'writing'].map(phase => (scope ? scope.read(`${episode}/cowork/brief.${phase}.json`) : read(root, `${episode}/cowork/brief.${phase}.json`)))
  if (existingBriefs.some(Boolean) && !marker) fail('CONSUMED_MARKER_MISSING')
  let binding, receipt
  if (marker?.state === 'deferred' || (!(scope ? scope.present(packetPath) : present(root, packetPath)) && !marker)) {
    const bytes = (scope ? scope.read(deferredPath) : read(root, deferredPath))
    if (!bytes) fail('FREEZE_OR_DEFERRAL_MISSING')
    receipt = JSON.parse(bytes)
    if (receipt.schema !== 'imap.deferred/v1' || receipt.episode !== episode || receipt.marketTradeDate !== date
      || receipt.marketTradeDateLabel !== dateLabel(date) || receipt.rankingClaims !== 'deferred' || receipt.cacheFallback !== false) fail('DEFERRAL_INVALID')
    if ((scope ? scope.present(packetPath) : present(root, packetPath))) fail('DEFERRED_EDITION_CHANGED')
    binding = { state: 'deferred', episode, marketTradeDate: date, packetPath, packetSha256: null,
      receiptPath: deferredPath, receiptSha256: hash(bytes), requiredScenarios: [] }
  } else {
    // Freeze receipts are append-only. Once consumed, only the marker's exact
    // receipt is legal, including when new reuse receipts have been emitted.
    const directory = 'data/industry-map/receipts'
    const paths = marker ? [marker.receiptPath] : (scope ? scope.list(directory) : fs.readdirSync(`${root}/${directory}`).sort())
      .filter(name => name.startsWith(`${episode}-freeze-`) && name.endsWith('.json')).map(name => `${directory}/${name}`)
    for (const candidatePath of paths) {
      if (typeof candidatePath !== 'string' || !candidatePath.startsWith(`${directory}/${episode}-freeze-`)) fail('RECEIPT_PATH')
      const bytes = (scope ? scope.read(candidatePath) : read(root, candidatePath))
      if (!bytes) fail('RECEIPT_MISSING')
      const candidate = JSON.parse(bytes)
      if (candidate.schema === 'imap.consumer-receipt/v1' && candidate.episode === episode && candidate.mode === 'freeze'
        && candidate.expectedMarketTradeDate === date && candidate.marketTradeDate === date
        && candidate.plan?.report === 'ready' && candidate.plan?.action === 'freeze-new'
        && candidate.candidate?.status === 'ok' && Object.values(candidate.candidate?.checks ?? {}).length === 4
        && Object.values(candidate.candidate.checks).every(value => value === true)
        && candidate.candidate.packetSha256 === candidate.packetSha256 && candidate.candidate.releaseId === candidate.releaseId
        && candidate.candidate.marketTradeDate === date) {
        receipt = candidate
        binding = { state: 'ready', episode, marketTradeDate: date, packetPath, packetSha256: candidate.packetSha256,
          receiptPath: candidatePath, receiptSha256: hash(bytes), requiredScenarios: candidate.requiredScenarios ?? [] }
        break
      }
    }
    if (!binding) fail('FREEZE_RECEIPT_INVALID')
  }
  const expectedMarker = { schema: 'imap.consumed/v1', ...binding }
  if (marker && !isDeepStrictEqual(marker, expectedMarker)) fail('CONSUMED_SHA_DRIFT')
  // Existing research/writing editions must be identical even before a new
  // phase is built; never rebind a writing brief from a later research receipt.
  for (const bytes of existingBriefs.filter(Boolean)) {
    const brief = JSON.parse(bytes)
    if (!isDeepStrictEqual(brief.industry_map, binding)) fail('BRIEF_EDITION_DRIFT')
  }
  const sourceFreeze = (scope ? scope.read(`${episode}/cowork/source-freeze.json`) : read(root, `${episode}/cowork/source-freeze.json`))
  if (sourceFreeze && existingBriefs[0]) {
    const refs = JSON.parse(existingBriefs[0]).required_inputs.filter(input => ['industry_map_packet', 'industry_map_freeze_receipt'].includes(input.role))
    if (!isDeepStrictEqual(JSON.parse(sourceFreeze).input_refs, refs)) fail('SOURCE_FREEZE_REFS_DRIFT')
  }
  if (consume && !marker) write(root, consumedPath, json(expectedMarker), true)
  if (binding.state === 'ready') {
    const bytes = (scope ? scope.read(packetPath) : read(root, packetPath))
    if (!bytes || hash(bytes) !== binding.packetSha256) fail('PACKET_SHA_DRIFT')
    const packet = JSON.parse(bytes)
    if (!validPacket(packet) || packet.marketTradeDate !== date || packet.releaseId !== receipt.releaseId
      || packet.coverage.directions !== 20 || packet.coverage.repriced !== 20 || packet.coverage.notRepriced.length
      || packet.directions.length !== 20 || packet.directions.some(d => d.close.date !== date)
      || packet.judgment.sha256 !== receipt.judgmentSha256 || packet.rubric.sha256 !== receipt.rubricSha256
      || !binding.requiredScenarios.every(s => packet.directions.some(d => d.representative.code === s.code && d.scenarios.some(x => x.id === s.id && x.adopted)))) fail('PACKET_INVALID')
  }
  return binding
}
