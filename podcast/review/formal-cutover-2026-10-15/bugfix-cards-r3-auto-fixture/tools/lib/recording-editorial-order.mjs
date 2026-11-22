import path from 'node:path'

export function inspectEditorialOrder(contract, episodeDir, exists, stat, readFile) {
  if (contract.episode < 50) return []
  const thesis = path.join(episodeDir, 'editorial-thesis.md')
  if (!exists(thesis)) return []
  let thesisMtime
  try {
    thesisMtime = stat(thesis).mtimeMs
  } catch {
    return []
  }
  const issues = []
  const baseIntake = exists(path.join(episodeDir, 'editorial-intake.late-start.json'))
    ? path.join(episodeDir, 'editorial-intake.late-start.json')
    : path.join(episodeDir, 'editorial-intake.preclose.json')
  if (exists(baseIntake)) {
    try {
      const intakeMtime = stat(baseIntake).mtimeMs
      for (const rel of ['research-codex.md', 'research-claude.md']) {
        const memo = path.join(episodeDir, rel)
        if (exists(memo) && stat(memo).mtimeMs < intakeMtime) {
          issues.push(`${rel} 必須在 ${path.basename(baseIntake)} 後重新研究；目前 memo 比 current 候選底舊`)
        }
      }
    } catch {
      // intake checker 會回報不可讀；這裡不重複。
    }
  }
  const postclose = path.join(episodeDir, 'editorial-intake.postclose-delta.json')
  if (contract.slotType === 'fri' && exists(postclose)) {
    try {
      const delta = JSON.parse(readFile(postclose, 'utf8'))
      const candidateMembershipChanged = [
        'top_entered', 'top_exited', 'bottom_entered', 'bottom_exited',
      ].some((key) => Array.isArray(delta.candidate_delta?.[key]) && delta.candidate_delta[key].length > 0)
      const conferenceSetChanged = [
        'added_events', 'removed_events', 'presentation_added',
      ].some((key) => Array.isArray(delta.conference_delta?.[key]) && delta.conference_delta[key].length > 0)
      if ((candidateMembershipChanged || conferenceSetChanged)
        && thesisMtime < stat(postclose).mtimeMs) {
        issues.push('postclose delta 改變候選成員／法說母體；editorial-thesis.md 必須在 delta 後重審（mtime 只證明重審時序，維持／修正／撤回仍由人審）')
      }
    } catch {
      // editorial intake checker 會回報 JSON／hash 問題；這裡只做編輯新鮮度投影。
    }
  }
  const debate = path.join(episodeDir, 'editorial-debate.md')
  if (exists(debate)) {
    try {
      const debateMtime = stat(debate).mtimeMs
      for (const rel of ['research-codex.md', 'research-claude.md']) {
        const memo = path.join(episodeDir, rel)
        if (exists(memo) && stat(memo).mtimeMs > debateMtime) {
          issues.push(`${rel} 必須在 editorial-debate.md 前獨立完成；目前 memo 比 debate 新`)
        }
      }
      if (debateMtime > thesisMtime) {
        issues.push('editorial-debate.md 必須在 editorial-thesis.md 前完成；目前 debate 比 thesis 新')
      }
    } catch {
      // inspectRequiredFile 會回報無法讀取；這裡不重複。
    }
  }
  for (const rel of ['audience-brief.json', 'research.md', 'rundown.md', 'draft.md']) {
    const target = path.join(episodeDir, rel)
    if (!exists(target)) continue
    try {
      if (stat(target).mtimeMs < thesisMtime) {
        issues.push(`editorial-thesis.md 必須在 ${rel} 前選定；目前 thesis 比 ${rel} 新`)
      }
    } catch {
      // inspectRequiredFile 會回報無法讀取；這裡不重複。
    }
  }
  return issues
}
