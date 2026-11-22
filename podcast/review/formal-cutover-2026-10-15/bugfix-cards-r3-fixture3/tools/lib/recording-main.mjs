export function main(argv, parseArgs, checkRecordingReady, printResult, logError) {
  let options
  try {
    options = parseArgs(argv)
  } catch (error) {
    logError(error.message)
    return 2
  }
  const result = checkRecordingReady(options)
  printResult(result)
  return result.exitCode
}
