export class NativeWriterError extends Error {
  constructor(code, detail = '', cause) {
    super(detail ? `${code} ${detail}` : code, { cause })
    this.name = 'NativeWriterError'
    this.code = code
    this.critical = true
  }
}

export class NativePhaseError extends Error {
  constructor(code, detail = '', cause) {
    super(detail ? `${code} ${detail}` : code, { cause }); this.name = 'NativePhaseError'; this.code = code; this.critical = true
  }
}
