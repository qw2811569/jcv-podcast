// EP58 起同集方法版固定（cowork-workflow.md）：口吻規則讀當集綁定的 voice-profile 快照，
// 根目錄日後更新只影響下一集。沒有凍結回 null，由呼叫端用現行版；快照缺損直接丟錯，不退回讀根檔。
import path from 'node:path'
import { hasBoundSourceFreeze, readActiveBoundMethodSnapshots } from './bound-method-snapshots.mjs'

export function boundVoiceProfileForEpisode({ podcastDir, episode }) {
  const match = /^ep([1-9]\d*)$/iu.exec(String(episode))
  if (!match || Number(match[1]) < 58) return null
  const normalized = `ep${match[1]}`
  if (!hasBoundSourceFreeze({ podcastDir, episode: normalized })) return null
  const manifest = readActiveBoundMethodSnapshots({ podcastDir, episode: normalized })
  const input = manifest.inputs.find((entry) => entry.role === 'voice_profile')
  if (!input || input.source_path !== 'voice-profile-奎叔.md') {
    throw new Error('當集 voice-profile 方法快照缺失')
  }
  return path.join(podcastDir, input.snapshot_path)
}

// 從交付檔路徑往上找最近的 epN 目錄；CLI 只拿到檔案路徑時用。
export function boundVoiceProfileForFile(file) {
  let directory = path.dirname(path.resolve(file))
  while (directory !== path.dirname(directory)) {
    const match = path.basename(directory).match(/^ep([1-9]\d*)$/i)
    if (match) return boundVoiceProfileForEpisode({ podcastDir: path.dirname(directory), episode: `ep${match[1]}` })
    directory = path.dirname(directory)
  }
  return null
}
