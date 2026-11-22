import path from 'node:path'

export function usage() {
  return '用法：node tools/check-recording-ready.mjs ep<N> [--podcast-dir path]'
}

export function parseArgs(argv, defaultPodcastDir) {
  const args = [...argv]
  const episodeArgs = args.filter((value) => /^ep\d+$/i.test(value))
  const podcastDirIndex = args.indexOf('--podcast-dir')
  const podcastDir = podcastDirIndex === -1 ? defaultPodcastDir : args[podcastDirIndex + 1]
  const allowedIndexes = new Set(episodeArgs.length === 1 ? [args.indexOf(episodeArgs[0])] : [])
  if (podcastDirIndex !== -1) {
    allowedIndexes.add(podcastDirIndex)
    allowedIndexes.add(podcastDirIndex + 1)
  }
  const unknown = args.filter((_, index) => !allowedIndexes.has(index))
  if (
    episodeArgs.length !== 1
    || !podcastDir
    || args.filter((value) => value === '--podcast-dir').length > 1
    || unknown.length
  ) {
    throw new Error(usage())
  }
  return {
    episodeArg: episodeArgs[0].toLowerCase(),
    podcastDir: path.resolve(podcastDir),
  }
}
