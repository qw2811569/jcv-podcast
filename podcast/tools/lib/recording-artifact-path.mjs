import path from 'node:path'

export function safeArtifactPath(episodeDir, rel) {
  if (typeof rel !== 'string' || !rel || /[*?\[\]]/.test(rel)) {
    throw new Error(`canonical_files 只能是明確檔名，收到「${String(rel)}」`)
  }
  const resolved = path.resolve(episodeDir, rel)
  if (resolved !== episodeDir && !resolved.startsWith(`${episodeDir}${path.sep}`)) {
    throw new Error(`canonical_files 逃出本集目錄：「${rel}」`)
  }
  return resolved
}
