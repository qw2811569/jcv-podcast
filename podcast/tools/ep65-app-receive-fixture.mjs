// Synthetic local package/Skill only; never a native Claude app or live EP65 proof.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { initializeFlow } from './ep65-flow.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const sha = b => createHash('sha256').update(b).digest('hex')
export function receiveFixture(root) {
  fs.mkdirSync(root, { recursive: true })
  const code = `import importlib.util,shutil,sys
from pathlib import Path
s=importlib.util.spec_from_file_location('fixture',Path(sys.argv[1])/'ep65-app-intake.test.py')
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
t=m.Intake();t.setUp()
try:
 dest=Path(sys.argv[2]);shutil.copytree(t.package,dest/'package');shutil.copyfile(t.skill,dest/'skill.zip')
finally:t.doCleanups()`
  const result = spawnSync('python3', ['-c', code, HERE, root], { encoding: 'utf8', timeout: 60000, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
  if (result.status !== 0) throw Error(result.stderr || result.stdout)
  const packageSha = sha(fs.readFileSync(path.join(root, 'package/manifest.json')))
  const skillSha = sha(fs.readFileSync(path.join(root, 'skill.zip')))
  fs.copyFileSync(path.join(root, 'package/sources/episode-registry.json'), path.join(root, 'episode-registry.json'))
  initializeFlow({ root, packageDirectory: path.join(root, 'package'), expectedPackageSha: packageSha, expectedSkillSha: skillSha,
    appIntake: { enabled: true, hostname: os.hostname(), skillZip: path.join(root, 'skill.zip') } })
  const draft = '# EP.65｜測試\r\n\r\n## 第一段｜大盤週報\r\n僅測試。\r\n\r\n## 第二段｜追蹤清單\r\n僅測試。\r\n\r\n## 第三段｜持倉動作\r\n僅測試。\r\n'
  const title = '## 推薦標題\nEP.65 合成候選\n## 節目描述\n僅為真CLI合成測試，不是節目內容。\n'
  const selfReview = '# 合成自審原件\n未做內容簽核，不可錄。\n'
  const input = { revision: 0, expectedRevision: null, expectedContentSha: null, packageSha, idempotencyKey: 'intake-r0', appSessionUrl: 'https://claude.ai/chat/synthetic-r6-receive', visibleModel: 'unknown', exportedAt: '2026-10-17T01:00:00Z', draftBase64: Buffer.from(draft).toString('base64'), titleBase64: Buffer.from(title).toString('base64'), selfReviewBase64: Buffer.from(selfReview).toString('base64') }
  return { root, packageSha, skillSha, draft, title, selfReview, input }
}
