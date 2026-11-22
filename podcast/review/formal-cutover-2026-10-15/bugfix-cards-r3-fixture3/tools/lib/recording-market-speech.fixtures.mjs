import test from 'node:test'
import assert from 'node:assert/strict'
import { numericDateSpeechForms, compactSpeechLines } from './recording-market-speech.mjs'

const names = [
  "market-speech standard",
  "market-speech leading-zero-year-ignored",
  "market-speech invalid-calendar-preserved",
  "market-speech missing-fields",
  "market-speech empty-fields",
  "market-speech empty-string",
  "market-speech hex-scientific-extra",
  "market-speech whitespace-decimal",
  "market-speech nan-fields",
  "market-speech fullwidth-no-coerce",
  "market-speech empty-line",
  "market-speech spaces-lf",
  "market-speech crlf-trailing",
  "market-speech empty-lines",
  "market-speech ascii-whitespace",
  "market-speech unicode-whitespace",
  "market-speech zero-width-preserved",
  "market-speech no-nfkc",
  "market-speech cr-unicode-not-boundaries",
  "market-speech punctuation-lines",
  "market-speech date-null-typeerror",
  "market-speech date-number-typeerror",
  "market-speech speech-null-typeerror",
  "market-speech speech-number-typeerror",
  "market-speech date-owned",
  "market-speech date-getters",
  "market-speech date-conversions",
  "market-speech date-iterator-close",
  "market-speech date-coercion-throw",
  "market-speech date-split-throw",
  "market-speech date-map-throw",
  "market-speech speech-owned",
  "market-speech speech-getters",
  "market-speech speech-replace-throw",
  "market-speech speech-getter-throw",
  "market-speech speech-split-throw"
]

function oracleCases() {
  return [
  {"method":"numericDateSpeechForms","input":"2026-10-02","expected":["2026-10-02","10月2日","10月2號","10/2"]},
  {"method":"numericDateSpeechForms","input":"year-01-09","expected":["year-01-09","1月9日","1月9號","1/9"]},
  {"method":"numericDateSpeechForms","input":"2026-13-40","expected":["2026-13-40","13月40日","13月40號","13/40"]},
  {"method":"numericDateSpeechForms","input":"2026","expected":["2026","undefined月undefined日","undefined月undefined號","undefined/undefined"]},
  {"method":"numericDateSpeechForms","input":"2026--","expected":["2026--","0月0日","0月0號","0/0"]},
  {"method":"numericDateSpeechForms","input":"","expected":["","undefined月undefined日","undefined月undefined號","undefined/undefined"]},
  {"method":"numericDateSpeechForms","input":"x-0x10-2e1-extra","expected":["x-0x10-2e1-extra","16月20日","16月20號","16/20"]},
  {"method":"numericDateSpeechForms","input":"x- 2 -3.5","expected":["x- 2 -3.5","2月3.5日","2月3.5號","2/3.5"]},
  {"method":"numericDateSpeechForms","input":"x-foo-bar","expected":["x-foo-bar","NaN月NaN日","NaN月NaN號","NaN/NaN"]},
  {"method":"numericDateSpeechForms","input":"x-１２-３","expected":["x-１２-３","NaN月NaN日","NaN月NaN號","NaN/NaN"]},
  {"method":"compactSpeechLines","input":"","expected":[""]},
  {"method":"compactSpeechLines","input":" a b \nc d ","expected":["ab","cd"]},
  {"method":"compactSpeechLines","input":"a\r\nb\r\n","expected":["a","b",""]},
  {"method":"compactSpeechLines","input":"\n\n","expected":["","",""]},
  {"method":"compactSpeechLines","input":"a\tb\u000bc\fd","expected":["abcd"]},
  {"method":"compactSpeechLines","input":"a\u00a0b\u3000c\ufeffd","expected":["abcd"]},
  {"method":"compactSpeechLines","input":"a\u200bb\u200cc","expected":["a\u200bb\u200cc"]},
  {"method":"compactSpeechLines","input":"Ａ １，é é","expected":["Ａ１，éé"]},
  {"method":"compactSpeechLines","input":"a\rb\u2028c\u2029d","expected":["abcd"]},
  {"method":"compactSpeechLines","input":"10 月 2 日。\n 不含今天！","expected":["10月2日。","不含今天！"]},
  {"method":"numericDateSpeechForms","input":null,"throwsConstructor":"TypeError"},
  {"method":"numericDateSpeechForms","input":7,"throwsConstructor":"TypeError"},
  {"method":"compactSpeechLines","input":null,"throwsConstructor":"TypeError"},
  {"method":"compactSpeechLines","input":7,"throwsConstructor":"TypeError"},
  {"kind":"special","recipe":"date-owned","expectedTrace":["split","map","identity"],"expectedTail":["8月9日","8月9號","8/9"]},
  {"kind":"special","recipe":"date-getters","expectedTrace":["get split","split","get map","map"],"expectedTail":["2月3日","2月3號","2/3"]},
  {"kind":"special","recipe":"date-conversions","expectedTrace":["value 0","value 1","value 2","value 3"],"expectedTail":["2月3日","2月3號","2/3"]},
  {"kind":"special","recipe":"date-iterator-close","expectedTrace":["map","iterator","next 0","next 1","next 2","return"],"expectedTail":["5月6日","5月6號","5/6"]},
  {"kind":"special","recipe":"date-coercion-throw","expectedTrace":["value 0","value 1"]},
  {"kind":"special","recipe":"date-split-throw","expectedTrace":["split"]},
  {"kind":"special","recipe":"date-map-throw","expectedTrace":["split","map"]},
  {"kind":"special","recipe":"speech-owned","expectedTrace":["split","map","replace 0","replace 1"],"expected":["owned0","owned1"]},
  {"kind":"special","recipe":"speech-getters","expectedTrace":["get split","split","get map","map","get replace","replace"],"expected":["owned"]},
  {"kind":"special","recipe":"speech-replace-throw","expectedTrace":["split","map","replace"]},
  {"kind":"special","recipe":"speech-getter-throw","expectedTrace":["get split"]},
  {"kind":"special","recipe":"speech-split-throw","expectedTrace":["split"]}
]
}

function runOracle(implementation, row, index) {
  if (row.kind === 'special') return runSpecial(implementation, row, index)
  if (row.throwsConstructor) {
    assert.equal(row.throwsConstructor, 'TypeError')
    assert.throws(() => implementation[row.method](row.input), TypeError)
    return
  }
  const output = implementation[row.method](row.input)
  assert.deepEqual(output, row.expected)
  assert.notEqual(output, row.expected)
}

function runSpecial(implementation, row, index) {
  const trace = []
  const sentinel = new Error('owned sentinel ' + index)
  const recipe = row.recipe
  const checkRegex = (pattern, replacement) => {
    assert.equal(pattern.source, '\\s')
    assert.equal(pattern.flags, 'gu')
    assert.equal(replacement, '')
  }
  let input
  if (recipe === 'date-owned') {
    const mapped = {
      map(callback) {
        assert.equal(this, mapped)
        assert.equal(callback, Number)
        assert.equal(arguments.length, 1)
        trace.push('map')
        return [0, 8, 9]
      },
    }
    input = {
      split(separator) {
        assert.equal(this, input)
        assert.equal(separator, '-')
        assert.equal(arguments.length, 1)
        trace.push('split')
        return mapped
      },
    }
  } else if (recipe === 'date-getters') {
    const mapped = {
      get map() {
        trace.push('get map')
        return function(callback) {
          assert.equal(this, mapped)
          assert.equal(callback, Number)
          trace.push('map')
          return [0, 2, 3]
        }
      },
    }
    input = {
      get split() {
        trace.push('get split')
        return function(separator) {
          assert.equal(this, input)
          assert.equal(separator, '-')
          trace.push('split')
          return mapped
        }
      },
    }
  } else if (recipe === 'date-conversions' || recipe === 'date-coercion-throw') {
    const cells = [1, 2, 3, 4].map((value, at) => ({
      valueOf() {
        assert.equal(this, cells[at])
        trace.push('value ' + at)
        if (recipe === 'date-coercion-throw' && at === 1) throw sentinel
        return value
      },
    }))
    input = {
      split(separator) {
        assert.equal(this, input)
        assert.equal(separator, '-')
        return cells
      },
    }
  } else if (recipe === 'date-iterator-close') {
    let cursor = 0
    const iterator = {
      next() {
        assert.equal(this, iterator)
        trace.push('next ' + cursor)
        return { value: [0, 5, 6, 7][cursor++], done: false }
      },
      return() {
        assert.equal(this, iterator)
        trace.push('return')
        return { done: true }
      },
    }
    const iterable = {
      [Symbol.iterator]() {
        assert.equal(this, iterable)
        trace.push('iterator')
        return iterator
      },
    }
    const mapped = {
      map(callback) {
        assert.equal(this, mapped)
        assert.equal(callback, Number)
        trace.push('map')
        return iterable
      },
    }
    input = {
      split(separator) {
        assert.equal(this, input)
        assert.equal(separator, '-')
        return mapped
      },
    }
  } else if (recipe === 'date-split-throw' || recipe === 'date-map-throw') {
    const mapped = {
      map(callback) {
        assert.equal(this, mapped)
        assert.equal(callback, Number)
        trace.push('map')
        throw sentinel
      },
    }
    input = {
      split(separator) {
        assert.equal(this, input)
        assert.equal(separator, '-')
        trace.push('split')
        if (recipe === 'date-split-throw') throw sentinel
        return mapped
      },
    }
  } else if (recipe === 'speech-owned') {
    const lines = [0, 1].map(at => ({
      replace(pattern, replacement) {
        assert.equal(this, lines[at])
        assert.equal(arguments.length, 2)
        checkRegex(pattern, replacement)
        trace.push('replace ' + at)
        return 'owned' + at
      },
    }))
    const mapped = {
      map(callback) {
        assert.equal(this, mapped)
        assert.equal(arguments.length, 1)
        trace.push('map')
        return lines.map(callback)
      },
    }
    input = {
      split(separator) {
        assert.equal(this, input)
        assert.equal(separator, '\n')
        assert.equal(arguments.length, 1)
        trace.push('split')
        return mapped
      },
    }
  } else if (recipe === 'speech-getters') {
    const line = {
      get replace() {
        trace.push('get replace')
        return function(pattern, replacement) {
          assert.equal(this, line)
          checkRegex(pattern, replacement)
          trace.push('replace')
          return 'owned'
        }
      },
    }
    const mapped = {
      get map() {
        trace.push('get map')
        return function(callback) {
          assert.equal(this, mapped)
          trace.push('map')
          return [callback(line)]
        }
      },
    }
    input = {
      get split() {
        trace.push('get split')
        return function(separator) {
          assert.equal(this, input)
          assert.equal(separator, '\n')
          trace.push('split')
          return mapped
        }
      },
    }
  } else if (recipe === 'speech-replace-throw') {
    const line = {
      replace(pattern, replacement) {
        assert.equal(this, line)
        checkRegex(pattern, replacement)
        trace.push('replace')
        throw sentinel
      },
    }
    const mapped = {
      map(callback) {
        assert.equal(this, mapped)
        trace.push('map')
        return [callback(line)]
      },
    }
    input = {
      split(separator) {
        assert.equal(this, input)
        assert.equal(separator, '\n')
        trace.push('split')
        return mapped
      },
    }
  } else if (recipe === 'speech-getter-throw') {
    input = {
      get split() {
        trace.push('get split')
        throw sentinel
      },
    }
  } else if (recipe === 'speech-split-throw') {
    input = {
      split(separator) {
        assert.equal(this, input)
        assert.equal(separator, '\n')
        trace.push('split')
        throw sentinel
      },
    }
  } else {
    assert.fail('unknown owned recipe')
  }
  const method = recipe.startsWith('date-') ? 'numericDateSpeechForms' : 'compactSpeechLines'
  if (recipe.endsWith('-throw')) {
    assert.throws(() => implementation[method](input), error => error === sentinel)
  } else {
    const output = implementation[method](input)
    if (method === 'numericDateSpeechForms') {
      assert.equal(output[0], input)
      assert.deepEqual(output.slice(1), row.expectedTail)
      if (recipe === 'date-owned') trace.push('identity')
    } else {
      assert.deepEqual(output, row.expected)
    }
  }
  assert.deepEqual(trace, row.expectedTrace)
}

export function registerMarketSpeechTests(golden, wrappers) {
  const implementations = [golden, { numericDateSpeechForms, compactSpeechLines }, wrappers]
  const rows = oracleCases()
  assert.equal(rows.length, 36)
  assert.equal(names.length, 36)
  for (const [index, row] of rows.entries()) {
    test(names[index], () => {
      for (const implementation of implementations) runOracle(implementation, row, index)
    })
  }
}
