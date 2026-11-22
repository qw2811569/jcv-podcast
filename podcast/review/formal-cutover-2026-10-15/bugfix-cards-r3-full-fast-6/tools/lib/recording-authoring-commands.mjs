import path from 'node:path'

export function commandsForAuthoring({ contract, episodeDir, podcastDir }, exists, usesWednesdayMarketProjection, resolveWednesdayMarketProjection, wednesdayProjectionCommands, firstSegmentUsesAirDateBreadth) {
  const tool = (name) => path.join(podcastDir, 'tools', name)
  const preclose = exists(path.join(episodeDir, 'editorial-intake.preclose.json'))
  const lateStart = exists(path.join(episodeDir, 'editorial-intake.late-start.json'))
  const intakeCommands = contract.episode < 50
    ? []
    : lateStart
      ? [[tool('check-editorial-intake.mjs'), contract.episodeArg, '--phase', 'late-start']]
      : preclose
        ? [
            [tool('check-editorial-intake.mjs'), contract.episodeArg, '--phase', 'preclose'],
            ...(contract.slotType === 'fri' || usesWednesdayMarketProjection(contract)
              ? [[tool('check-editorial-intake.mjs'), contract.episodeArg, '--phase', 'postclose']]
              : []),
          ]
        : []
  const projection = resolveWednesdayMarketProjection({ contract, podcastDir })
  const airDateMarketCommands = usesWednesdayMarketProjection(contract)
    ? wednesdayProjectionCommands({ podcastDir, projection })
    : lateStart && firstSegmentUsesAirDateBreadth(contract, episodeDir)
    ? [[
        tool('check-market-pack.mjs'),
        '--pack', path.join(episodeDir, 'recording-market-pack.json'),
        '--profile', 'recording',
      ]]
    : []
  const industryMapSeriesCommands = contract.episode >= 51 && contract.slotType === 'wed'
    ? [[
        tool('prepare-industry-map-week.mjs'),
        '--check',
        '--episode', contract.episodeArg,
        '--podcast-dir', podcastDir,
      ]]
    : []
  return [
    ...intakeCommands,
    ...airDateMarketCommands,
    ...industryMapSeriesCommands,
    [tool('lint-deliverable.mjs'), path.join(episodeDir, 'draft.md')],
    ...(contract.episode >= 50 && contract.slotType === 'fri'
      ? [[tool('check-friday-events.mjs'), contract.episodeArg]]
      : []),
  ]
}
