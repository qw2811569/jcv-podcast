import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'

import {
  installForecastRoleAsyncTracker,
  waitForForecastRoleReady,
} from './forecast-role-rendered-text.mjs'

const zeroState = (overrides = {}) => ({
  timeouts: 0,
  intervals: 0,
  animationFrames: 0,
  idleCallbacks: 0,
  postTasks: 0,
  cssAnimations: 0,
  msSinceMutation: 1_000,
  workerAttempts: 0,
  ...overrides,
})

class FakeFrame {
  constructor({ fontStatus = 'loaded', fontReady = Promise.resolve(), state = zeroState() } = {}) {
    this.fonts = { status: fontStatus, ready: fontReady }
    this.state = state
    this.evaluateCalls = 0
    const sandbox = {
      document: { fonts: this.fonts },
      window: { __forecastRoleFreezeAudit: { snapshot: () => this.state } },
    }
    this.context = vm.createContext(sandbox)
  }

  async evaluate(callback) {
    this.evaluateCalls += 1
    return vm.runInContext(`(${callback.toString()})()`, this.context)
  }
}

class FakeContext {
  constructor(page) {
    this.page = page
    this.listeners = new Map()
    this.extraPages = []
  }

  on(name, listener) { this.listeners.set(name, listener) }
  off(name, listener) { if (this.listeners.get(name) === listener) this.listeners.delete(name) }
  pages() { return [this.page, ...this.extraPages] }
  addPopup(popup) {
    this.extraPages.push(popup)
    this.listeners.get('page')?.(popup)
  }
}

class FakePage {
  constructor(frames = [new FakeFrame()]) {
    this.currentFrames = frames
    this.fakeContext = new FakeContext(this)
    this.initScripts = []
  }

  context() { return this.fakeContext }
  frames() { return typeof this.currentFrames === 'function' ? this.currentFrames() : this.currentFrames }
  async addInitScript(callback) { this.initScripts.push(callback) }
}

async function trackedPage(frames) {
  const page = new FakePage(frames)
  await installForecastRoleAsyncTracker(page)
  return page
}

async function settlesWithin(promise, deadlineMs) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`test deadline ${deadlineMs}ms exceeded`)), deadlineMs)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

test('永不 resolve 的 font ready 仍在原 readiness budget 內拒絕', async () => {
  const frame = new FakeFrame({ fontStatus: 'loading', fontReady: new Promise(() => {}) })
  const page = await trackedPage([frame])
  const startedAt = performance.now()
  await assert.rejects(
    settlesWithin(waitForForecastRoleReady(page, { idleMs: 0, timeoutMs: 80 }), 300),
    /未在 80ms 內收斂/u,
  )
  assert.ok(performance.now() - startedAt < 300)
})

test('font 在 budget 內由 loading 轉為 loaded，且已有三次穩定 frame 採樣才接受', async () => {
  const frame = new FakeFrame({ fontStatus: 'loading', fontReady: new Promise(() => {}) })
  const page = await trackedPage([frame])
  setTimeout(() => { frame.fonts.status = 'loaded' }, 20)
  const states = await waitForForecastRoleReady(page, { idleMs: 0, timeoutMs: 180 })
  assert.deepEqual(states, [zeroState()])
  assert.ok(frame.evaluateCalls >= 3)
})

test('缺少 FontFaceSet 沿用 optional 語意，但未知 status fail closed', async () => {
  const absent = new FakeFrame()
  delete absent.context.document.fonts
  assert.deepEqual(
    await waitForForecastRoleReady(await trackedPage([absent]), { idleMs: 0, timeoutMs: 100 }),
    [zeroState()],
  )

  const unknown = new FakeFrame()
  unknown.fonts.status = undefined
  await assert.rejects(
    waitForForecastRoleReady(await trackedPage([unknown]), { idleMs: 0, timeoutMs: 80 }),
    /未在 80ms 內收斂/u,
  )
})

test('凍結 wall clock 不會拖死 monotonic readiness deadline', async () => {
  const frame = new FakeFrame({ fontStatus: 'loading', fontReady: new Promise(() => {}) })
  const page = await trackedPage([frame])
  const nativeNow = Date.now
  Date.now = () => 1
  try {
    await assert.rejects(
      settlesWithin(waitForForecastRoleReady(page, { idleMs: 0, timeoutMs: 80 }), 300),
      /未在 80ms 內收斂/u,
    )
  } finally {
    Date.now = nativeNow
  }
})

test('async pending、Worker、popup、tracker 與不穩定 frame topology 都保守拒絕', async t => {
  for (const field of ['timeouts', 'intervals', 'animationFrames', 'idleCallbacks', 'postTasks', 'cssAnimations']) {
    await t.test(`async pending: ${field}`, async () => {
      const page = await trackedPage([new FakeFrame({ state: zeroState({ [field]: 1 }) })])
      await assert.rejects(waitForForecastRoleReady(page, { idleMs: 0, timeoutMs: 80 }), /未在 80ms 內收斂/u)
    })
  }
  await t.test('Worker', async () => {
    const page = await trackedPage([new FakeFrame({
      fontStatus: 'loading',
      fontReady: new Promise(() => {}),
      state: zeroState({ workerAttempts: 1 }),
    })])
    await assert.rejects(waitForForecastRoleReady(page, { idleMs: 0, timeoutMs: 80 }), /禁止 Worker/u)
  })
  await t.test('popup', async () => {
    const page = await trackedPage([new FakeFrame()])
    let closed = false
    page.context().addPopup({ close: async () => { closed = true } })
    await assert.rejects(waitForForecastRoleReady(page, { idleMs: 0, timeoutMs: 80 }), /禁止 popup/u)
    assert.equal(closed, true)
    assert.equal(page.context().listeners.has('page'), false)
  })
  await t.test('missing tracker', async () => {
    const frame = new FakeFrame()
    delete frame.context.window.__forecastRoleFreezeAudit
    const page = await trackedPage([frame])
    await assert.rejects(waitForForecastRoleReady(page, { idleMs: 0, timeoutMs: 80 }), /tracker 未在 navigation 前安裝/u)
  })
  await t.test('frame topology', async () => {
    const first = new FakeFrame()
    const second = new FakeFrame()
    let flip = false
    const page = await trackedPage(() => ((flip = !flip) ? [first] : [first, second]))
    await assert.rejects(waitForForecastRoleReady(page, { idleMs: 0, timeoutMs: 80 }), /未在 80ms 內收斂/u)
  })
})
