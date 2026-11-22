import test from 'node:test'
import assert from 'node:assert/strict'
import { lineHasPositiveDateForm } from './recording-positive-date.mjs'

const names = [
  "positive-date", "greedy-swallow", "exclude-buhan", "exclude-bubaokuo",
  "exclude-weihan", "exclude-weibaohan", "exclude-paichu", "gap-four",
  "gap-five", "unicode-gap-four", "unicode-gap-five", "period-boundary",
  "exclamation-boundary", "question-boundary", "semicolon-boundary", "chinese-comma-boundary",
  "ascii-comma-boundary", "newline-gap", "global-exclusion", "positive-after-negative",
  "episode-day", "spoken-date", "slash-date", "dot-literal-exclusion",
  "dot-does-not-match-any", "positive-dot-literal", "bracket-literal", "plus-question-literal",
  "parenthesis-dollar-literal", "backslash-literal", "empty-line-and-form", "empty-form-after-exclusion",
  "undefined-form", "null-form", "number-form", "boolean-form", "symbol-form",
  "undefined-line", "null-line", "number-line",
  "owned-order", "owned-original-coercion", "throw-form-getter", "throw-form-call",
  "throw-escaped-coercion", "throw-line-getter", "throw-line-call", "throw-includes-getter",
  "throw-includes-call", "noncallable-form-replace", "noncallable-line-replace",
  "noncallable-includes", "null-line-replacement", "uncoerced-return"
]

function oracleCases() {
  return [
  ["今天廣度", "今天", true],
  ["不含今天但今天收盤", "今天", false],
  ["不含今天廣度", "今天", false],
  ["不包括今天廣度", "今天", false],
  ["未含今天廣度", "今天", false],
  ["未包含今天廣度", "今天", false],
  ["排除今天廣度", "今天", false],
  ["不含abcd今天", "今天", false],
  ["不含abcde今天", "今天", true],
  ["不含😀😀😀😀今天", "今天", false],
  ["不含😀😀😀😀😀今天", "今天", true],
  ["不含。今天", "今天", true],
  ["不含！今天", "今天", true],
  ["不含？今天", "今天", true],
  ["不含；今天", "今天", true],
  ["不含，今天", "今天", true],
  ["不含,今天", "今天", true],
  ["不含\n今天", "今天", false],
  ["不含今天與排除今天", "今天", false],
  ["不含今天，但今天收盤", "今天", true],
  ["不含本集播出日", "本集播出日", false],
  ["10月13日收盤", "10月13日", true],
  ["不含10/13", "10/13", false],
  ["不含10.13", "10.13", false],
  ["不含10x13", "10.13", false],
  ["10x13與10.13", "10.13", true],
  ["不含[今天]", "[今天]", false],
  ["不含a+b?", "a+b?", false],
  ["不含(今天)$", "(今天)$", false],
  ["不含\\今天", "\\今天", false],
  ["", "", true],
  ["不含", "", true]
]
}

function runOracle(fn, row) {
  assert.equal(fn(row[0], row[1]), row[2])
}

function runSpecial(fn, index) {
  if (index < 8) {
    const value = index === 0 || index === 5 ? undefined : index === 1 || index === 6 ? null
      : index === 2 || index === 7 ? 13 : index === 3 ? true : Symbol('form')
    assert.throws(() => index < 5 ? fn('今天', value) : fn(value, '今天'), TypeError)
    return
  }
  const recipe = index - 8
  const trace = []
  const sentinel = { marker: 'owned sentinel' }
  const escaped = {
    [Symbol.toPrimitive](hint) {
      assert.equal(this, escaped)
      assert.equal(arguments.length, 1)
      assert.equal(hint, 'string')
      trace.push('escaped string')
      if (recipe === 4) throw sentinel
      return '今天'
    },
  }
  const form = {
    get replace() {
      assert.equal(this, form)
      assert.equal(arguments.length, 0)
      trace.push('get form.replace')
      if (recipe === 2) throw sentinel
      if (recipe === 9) return 1
      return function (pattern, replacement) {
        assert.equal(this, form)
        assert.equal(arguments.length, 2)
        assert.equal(pattern.source, '[.*+?^${}()|[\\]\\\\]')
        assert.equal(pattern.flags, 'gu')
        assert.equal(replacement, '\\$&')
        trace.push('form.replace')
        if (recipe === 3) throw sentinel
        return escaped
      }
    },
    [Symbol.toPrimitive](hint) {
      assert.equal(this, form)
      assert.equal(arguments.length, 1)
      assert.equal(hint, 'string')
      trace.push('form string')
      return '今天'
    },
  }
  const result = {
    get includes() {
      assert.equal(this, result)
      assert.equal(arguments.length, 0)
      trace.push('get result.includes')
      if (recipe === 7) throw sentinel
      if (recipe === 11) return 1
      return function (input) {
        assert.equal(this, result)
        assert.equal(arguments.length, 1)
        assert.equal(input, form)
        trace.push('result.includes')
        if (recipe === 8) throw sentinel
        if (recipe === 1) assert.equal(String(input), '今天')
        return recipe === 13 ? sentinel : true
      }
    },
  }
  const line = {
    get replace() {
      assert.equal(this, line)
      assert.equal(arguments.length, 0)
      trace.push('get line.replace')
      if (recipe === 5) throw sentinel
      if (recipe === 10) return 1
      return function (pattern, replacement) {
        assert.equal(this, line)
        assert.equal(arguments.length, 2)
        assert.equal(pattern.source, '(?:不含|不包括|未含|未包含|排除)[^。！？；，,]{0,4}今天')
        assert.equal(pattern.flags, 'gu')
        assert.equal(replacement, '')
        trace.push('line.replace')
        if (recipe === 6) throw sentinel
        return recipe === 12 ? null : result
      }
    },
  }
  if (recipe >= 2 && recipe <= 8) {
    assert.throws(() => fn(line, form), error => error === sentinel)
  } else if (recipe >= 9 && recipe <= 12) {
    assert.throws(() => fn(line, form), TypeError)
  } else {
    assert.equal(fn(line, form), recipe === 13 ? sentinel : true)
  }
  const expected = recipe === 2 || recipe === 9 ? ['get form.replace']
    : recipe === 3 ? ['get form.replace', 'form.replace']
      : recipe === 5 ? ['get form.replace', 'form.replace', 'get line.replace']
        : recipe === 4 || recipe === 10 ? ['get form.replace', 'form.replace', 'get line.replace', 'escaped string']
          : recipe === 6 || recipe === 12 ? ['get form.replace', 'form.replace', 'get line.replace', 'escaped string', 'line.replace']
            : recipe === 7 || recipe === 11 ? ['get form.replace', 'form.replace', 'get line.replace', 'escaped string', 'line.replace', 'get result.includes']
              : recipe === 1 ? ['get form.replace', 'form.replace', 'get line.replace', 'escaped string', 'line.replace', 'get result.includes', 'result.includes', 'form string']
                : ['get form.replace', 'form.replace', 'get line.replace', 'escaped string', 'line.replace', 'get result.includes', 'result.includes']
  assert.deepEqual(trace, expected)
}

export function registerPositiveDateTests(golden, wrappers) {
  names.forEach((name, index) => {
    test(name, () => {
      for (const fn of [lineHasPositiveDateForm, golden, wrappers]) {
        if (index < 32) runOracle(fn, oracleCases()[index])
        else runSpecial(fn, index - 32)
      }
    })
  })
}
