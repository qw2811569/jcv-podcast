import test from 'node:test'
import assert from 'node:assert/strict'
import { visibleLines, parseDraftHeadings } from './recording-draft-parser.mjs'

const names = [
  "empty source retains empty visible line",
  "LF offsets",
  "trailing LF retains final empty line",
  "CRLF trims CR but keeps raw offsets",
  "astral character uses UTF16 offsets",
  "inline comment removed",
  "multiple inline comments removed",
  "multiline comment keeps raw line offsets",
  "comment prefix may expose heading",
  "unterminated comment keeps prefix only",
  "backtick fence hides headings",
  "tilde fence hides headings",
  "shorter closing marker cannot close long fence",
  "longer closing marker closes fence",
  "different marker cannot close fence",
  "fence opener with info string",
  "closing marker suffix is not closing",
  "unterminated fence hides remainder",
  "basic heading levels and offsets",
  "all six heading levels",
  "seven hash heading ignored",
  "heading without space ignored",
  "indented heading ignored",
  "heading trailing whitespace trimmed",
  "blank heading ignored",
  "comment and fence headings excluded",
  "unicode heading with astral prefix offset",
  "heading link text is not stripped",
  "null source throws",
  "undefined source throws",
  "numeric source throws",
  "split getter called once with receiver",
  "split getter throw propagates",
  "split method throw propagates",
  "split method replacement stays live",
  "nonstring split elements throw"
]

function literalCases() {
  return [
  {"method":"visibleLines","source":"","expected":[{"text":"","offset":0}]},
  {"method":"visibleLines","source":"a\nb","expected":[{"text":"a","offset":0},{"text":"b","offset":2}]},
  {"method":"visibleLines","source":"a\n","expected":[{"text":"a","offset":0},{"text":"","offset":2}]},
  {"method":"visibleLines","source":"a\r\nb","expected":[{"text":"a","offset":0},{"text":"b","offset":3}]},
  {"method":"visibleLines","source":"😀\nx","expected":[{"text":"😀","offset":0},{"text":"x","offset":3}]},
  {"method":"visibleLines","source":"a<!--x-->b","expected":[{"text":"ab","offset":0}]},
  {"method":"visibleLines","source":"a<!--x-->b<!--y-->c","expected":[{"text":"abc","offset":0}]},
  {"method":"visibleLines","source":"a<!--\nb\n-->c","expected":[{"text":"a","offset":0},{"text":"","offset":6},{"text":"c","offset":8}]},
  {"method":"parseDraftHeadings","source":"<!--x-->## A","expected":[{"level":2,"text":"A","offset":0}]},
  {"method":"visibleLines","source":"a<!--\nb","expected":[{"text":"a","offset":0},{"text":"","offset":6}]},
  {"method":"visibleLines","source":"```\n## H\n```\nx","expected":[{"text":"x","offset":13}]},
  {"method":"visibleLines","source":"~~~\n## H\n~~~\nx","expected":[{"text":"x","offset":13}]},
  {"method":"visibleLines","source":"````\na\n```\nb\n````\nc","expected":[{"text":"c","offset":18}]},
  {"method":"visibleLines","source":"```\na\n````\nb","expected":[{"text":"b","offset":11}]},
  {"method":"visibleLines","source":"```\na\n~~~\nb\n```\nc","expected":[{"text":"c","offset":16}]},
  {"method":"visibleLines","source":"```js\na\n```\nb","expected":[{"text":"b","offset":12}]},
  {"method":"visibleLines","source":"```\na\n```oops\nb\n```\nc","expected":[{"text":"c","offset":20}]},
  {"method":"visibleLines","source":"a\n```\nb","expected":[{"text":"a","offset":0}]},
  {"method":"parseDraftHeadings","source":"## A\nx\n### B","expected":[{"level":2,"text":"A","offset":0},{"level":3,"text":"B","offset":7}]},
  {"method":"parseDraftHeadings","source":"# A\n## B\n### C\n#### D\n##### E\n###### F","expected":[{"level":1,"text":"A","offset":0},{"level":2,"text":"B","offset":4},{"level":3,"text":"C","offset":9},{"level":4,"text":"D","offset":15},{"level":5,"text":"E","offset":22},{"level":6,"text":"F","offset":30}]},
  {"method":"parseDraftHeadings","source":"####### X\n## Y","expected":[{"level":2,"text":"Y","offset":10}]},
  {"method":"parseDraftHeadings","source":"##A\n## B","expected":[{"level":2,"text":"B","offset":4}]},
  {"method":"parseDraftHeadings","source":" ## A\n## B","expected":[{"level":2,"text":"B","offset":6}]},
  {"method":"parseDraftHeadings","source":"## A  \n### B\t","expected":[{"level":2,"text":"A","offset":0},{"level":3,"text":"B","offset":7}]},
  {"method":"parseDraftHeadings","source":"##   \n### B","expected":[{"level":3,"text":"B","offset":6}]},
  {"method":"parseDraftHeadings","source":"## A\n<!-- ## B -->\n```\n## C\n```\n## D","expected":[{"level":2,"text":"A","offset":0},{"level":2,"text":"D","offset":32}]},
  {"method":"parseDraftHeadings","source":"😀\n## 中文","expected":[{"level":2,"text":"中文","offset":3}]},
  {"method":"parseDraftHeadings","source":"## [A](url)","expected":[{"level":2,"text":"[A](url)","offset":0}]}
]
}

function runSpecial(index, implementation) {
  if (index === 0) {
    assert.throws(() => implementation.visibleLines(null), TypeError)
  } else if (index === 1) {
    assert.throws(() => implementation.parseDraftHeadings(undefined), TypeError)
  } else if (index === 2) {
    assert.throws(() => implementation.visibleLines(3), TypeError)
  } else if (index === 3) {
    const source = {}
    const trace = []
    Object.defineProperty(source, 'split', { get() {
      assert.equal(this, source)
      trace.push('get:split')
      return function(...args) {
        assert.equal(this, source)
        assert.deepEqual(args, ['\n'])
        trace.push('call:split')
        return ['a', 'b']
      }
    } })
    assert.deepEqual(implementation.visibleLines(source), [{ text: 'a', offset: 0 }, { text: 'b', offset: 2 }])
    assert.deepEqual(trace, ['get:split', 'call:split'])
  } else if (index === 4) {
    const sentinel = new Error('owned getter sentinel')
    const source = {}
    const trace = []
    Object.defineProperty(source, 'split', { get() {
      assert.equal(this, source)
      trace.push('get:split')
      throw sentinel
    } })
    assert.throws(() => implementation.visibleLines(source), error => error === sentinel)
    assert.deepEqual(trace, ['get:split'])
  } else if (index === 5) {
    const sentinel = new Error('owned method sentinel')
    const trace = []
    const source = { split(...args) {
      assert.equal(this, source)
      assert.deepEqual(args, ['\n'])
      trace.push('call:split')
      throw sentinel
    } }
    assert.throws(() => implementation.parseDraftHeadings(source), error => error === sentinel)
    assert.deepEqual(trace, ['call:split'])
  } else if (index === 6) {
    const trace = []
    const source = { split(...args) {
      assert.equal(this, source)
      assert.deepEqual(args, ['\n'])
      trace.push('first')
      return ['a']
    } }
    assert.deepEqual(implementation.visibleLines(source), [{ text: 'a', offset: 0 }])
    source.split = function(...args) {
      assert.equal(this, source)
      assert.deepEqual(args, ['\n'])
      trace.push('second')
      return ['b', 'c']
    }
    assert.deepEqual(implementation.visibleLines(source), [{ text: 'b', offset: 0 }, { text: 'c', offset: 2 }])
    assert.deepEqual(trace, ['first', 'second'])
  } else if (index === 7) {
    assert.throws(() => implementation.visibleLines({ split() { return [3] } }), TypeError)
  } else {
    assert.fail('unexpected special case')
  }
}

export function registerParserTests(golden, wrappers) {
  const cases = literalCases()
  for (const [index, name] of names.entries()) {
    test(name, () => {
      for (const implementation of [golden, { visibleLines, parseDraftHeadings }, wrappers]) {
        if (index < 28) {
          const row = cases[index]
          assert.deepEqual(implementation[row.method](row.source), row.expected)
        } else {
          runSpecial(index - 28, implementation)
        }
      }
    })
  }
}
