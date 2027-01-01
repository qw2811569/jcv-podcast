import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const THIS_FILE = fileURLToPath(import.meta.url)
const DEFAULT_PODCAST_DIR = path.resolve(path.dirname(THIS_FILE), '../..')
const ALERT_TITLE = '韭菜之聲｜鎖定 Python 缺失'
export const PINNED_PYTHON_ENV_VAR = 'PODCAST_PYTHON_BIN'

/**
 * @param {string | null} configPath
 * @returns {string}
 */
export function readPinnedPython(configPath = null) {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath ?? new URL('./pinned-python.json', import.meta.url), 'utf8'))
    const val = raw && typeof raw === 'object' && !Array.isArray(raw)
      ? /** @type {Record<string, unknown>} */ (raw).pinned_python
      : null
    return typeof val === 'string' ? val : ''
  } catch {
    return ''
  }
}

/**
 * @param {string} filePath
 * @returns {boolean}
 */
export function isExecutableFile(filePath) {
  if (typeof filePath !== 'string' || !filePath.startsWith('/')) return false
  try {
    if (!fs.statSync(filePath).isFile()) return false
    fs.accessSync(filePath, fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * @param {{ pythonBin?: string | null, env?: NodeJS.ProcessEnv, configPath?: string | null }} [options]
 * @returns {{ candidate: string, isOverride: boolean }}
 */
function selectCandidate({ pythonBin = null, env = process.env, configPath = null } = {}) {
  if (env && Object.hasOwn(env, PINNED_PYTHON_ENV_VAR) && env[PINNED_PYTHON_ENV_VAR] !== undefined) {
    return { candidate: String(env[PINNED_PYTHON_ENV_VAR]), isOverride: true }
  }
  if (typeof pythonBin === 'string' && pythonBin !== '') {
    return { candidate: pythonBin, isOverride: true }
  }
  return { candidate: readPinnedPython(configPath), isOverride: false }
}

/**
 * Return the configured Python executable path (env override > explicit > pinned-python.json)
 * without trimming, completing, or checking the filesystem.
 * @param {{ pythonBin?: string | null, env?: NodeJS.ProcessEnv, configPath?: string | null }} [options]
 * @returns {string}
 */
export function configuredPinnedPython(options = {}) {
  return selectCandidate(options).candidate
}

/**
 * @param {{
 *   pythonBin?: string | null,
 *   env?: NodeJS.ProcessEnv,
 *   configPath?: string | null,
 *   podcastDir?: string | null,
 *   notify?: ((payload: { title: string, body: string, path: string, isOverride: boolean }) => unknown) | false | null,
 *   stderr?: { write: (chunk: string) => unknown } | null,
 * }} [options]
 * @returns {string}
 */
export function resolvePinnedPython({
  pythonBin = null,
  env = process.env,
  configPath = null,
  podcastDir = null,
  notify = null,
  stderr = process.stderr,
} = {}) {
  const { candidate, isOverride } = selectCandidate({ pythonBin, env, configPath })
  if (isExecutableFile(candidate)) return candidate

  const kindLabel = isOverride ? '指定的' : '鎖定的'
  const message = `PINNED_PYTHON_MISSING: 找不到${kindLabel} Python：${candidate}（不退回 Homebrew）`
  try {
    if (stderr && typeof stderr.write === 'function') stderr.write(`${message}\n`)
  } catch { /* ignore stderr write failure */ }

  if (typeof notify === 'function') {
    try {
      notify({ title: ALERT_TITLE, body: message, path: candidate, isOverride })
    } catch { /* notification must never mask PINNED_PYTHON_MISSING */ }
  } else if (notify !== false && env?.PODCAST_DISABLE_TELEGRAM_ALERT !== '1') {
    try {
      const effectivePodcastDir = podcastDir ? path.resolve(podcastDir) : DEFAULT_PODCAST_DIR
      const alertScript = path.join(effectivePodcastDir, 'tools', 'send-ops-alert.mjs')
      if (fs.existsSync(alertScript)) {
        spawnSync(process.execPath, [alertScript, ALERT_TITLE, message], {
          cwd: effectivePodcastDir,
          env,
          timeout: 15_000,
          stdio: 'ignore',
        })
      }
    } catch { /* best-effort alert only */ }
  }

  /** @type {Error & { code?: string, pythonPath?: string }} */
  const err = new Error(message)
  err.code = 'PINNED_PYTHON_MISSING'
  err.pythonPath = candidate
  throw err
}

if (process.argv[1] && (() => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(THIS_FILE) } catch { return false } })()) {
  try {
    process.stdout.write(`${resolvePinnedPython()}\n`)
  } catch {
    process.exitCode = 1
  }
}
