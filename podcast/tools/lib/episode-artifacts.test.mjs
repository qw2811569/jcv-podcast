import assert from 'node:assert/strict'
import test from 'node:test'
import { playwrightLaunchOptions } from './episode-artifacts.mjs'

const missingBundled = { executablePath: () => '/nonexistent/playwright/chrome' }

test('Linux 沒有 Playwright 內建瀏覽器時改用系統 Chrome', () => {
  const exists = file => file === '/usr/bin/google-chrome'
  assert.deepEqual(playwrightLaunchOptions(missingBundled, { env: {}, exists, executable: () => true, platform: 'linux' }),
    { executablePath: '/usr/bin/google-chrome' })
})

test('macOS 照舊只找 app bundle，不誤用 Linux 路徑', () => {
  const exists = file => file === '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    || file === '/usr/bin/google-chrome'
  assert.deepEqual(playwrightLaunchOptions(missingBundled, { env: {}, exists, executable: () => true, platform: 'darwin' }),
    { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })
})

test('內建瀏覽器存在時不指定 executablePath', () => {
  const bundled = { executablePath: () => '/ok/chrome' }
  assert.deepEqual(playwrightLaunchOptions(bundled, { env: {}, exists: file => file === '/ok/chrome', platform: 'linux' }), {})
})

test('明確設定的路徑不存在時直接報錯，不默默改用別的瀏覽器', () => {
  assert.throws(() => playwrightLaunchOptions(missingBundled, {
    env: { PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH: '/missing/chrome' }, exists: () => false, platform: 'linux',
  }), /PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH 不存在/u)
})

test('系統瀏覽器檔案存在但不能執行時跳過', () => {
  const exists = file => file === '/usr/bin/google-chrome' || file === '/usr/bin/chromium'
  const executable = file => file === '/usr/bin/chromium'
  assert.deepEqual(playwrightLaunchOptions(missingBundled, { env: {}, exists, executable, platform: 'linux' }),
    { executablePath: '/usr/bin/chromium' })
})

test('都找不到時報錯並列出平台', () => {
  assert.throws(() => playwrightLaunchOptions(missingBundled, { env: {}, exists: () => false, platform: 'linux' }),
    /找不到系統 Chrome/u)
})
