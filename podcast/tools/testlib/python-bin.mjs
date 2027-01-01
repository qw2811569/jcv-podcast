import { execFileSync } from 'node:child_process'
import { isExecutableFile } from '../lib/pinned-python.mjs'

// Only test fixtures may discover Python through PATH.
const override = process.env.PODCAST_PYTHON_BIN
export const testPythonBin = override && isExecutableFile(override)
  ? override
  : execFileSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).trim()
