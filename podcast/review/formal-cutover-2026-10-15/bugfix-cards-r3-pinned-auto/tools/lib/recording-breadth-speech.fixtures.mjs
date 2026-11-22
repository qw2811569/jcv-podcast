import test from 'node:test'
import assert from 'node:assert/strict'
import { breadthSpeechForms } from './recording-breadth-speech.mjs'

const names = [
  "breadth zero", "breadth negative zero", "breadth negative fraction",
  "breadth negative integer", "breadth below ten", "breadth round into ten",
  "breadth ten", "breadth positive half", "breadth nineteen", "breadth twenty",
  "breadth ninety nine", "breadth round into hundred", "breadth hundred",
  "breadth NaN", "breadth infinity", "breadth negative infinity",
  "breadth undefined", "breadth null", "breadth boolean", "breadth string",
  "breadth bigint", "breadth symbol",
  "breadth owned valueOf and method", "breadth owned toPrimitive",
  "breadth owned valueOf throw", "breadth owned getter throw",
  "breadth owned method throw", "breadth owned result coercion",
  "breadth owned symbol result", "breadth owned noncallable method"
]

function oracleCases() {
  return [
  {"input": 0, "expected": ["0.0%", "0%"]},
  {"special": "negative-zero", "expected": ["0.0%", "0%"]},
  {"input": -0.1, "expected": ["-0.1%", "0%"]},
  {"input": -1, "expected": ["-1.0%", "-1%"]},
  {"input": 9.4, "expected": ["9.4%", "9%"]},
  {"input": 9.5, "expected": ["9.5%", "10%", "一成"]},
  {"input": 10, "expected": ["10.0%", "10%", "一成"]},
  {"input": 10.5, "expected": ["10.5%", "11%", "一成一"]},
  {"input": 19, "expected": ["19.0%", "19%", "一成九"]},
  {"input": 20, "expected": ["20.0%", "20%", "二成"]},
  {"input": 99, "expected": ["99.0%", "99%", "九成九"]},
  {"input": 99.5, "expected": ["99.5%", "100%"]},
  {"input": 100, "expected": ["100.0%", "100%"]},
  {"special": "nan", "expected": ["NaN%", "NaN%"]},
  {"special": "infinity", "expected": ["Infinity%", "Infinity%"]},
  {"special": "negative-infinity", "expected": ["-Infinity%", "-Infinity%"]}
]
}

function runOracle(fn, index) {
  const row = oracleCases()[index]
  const value = row.special === 'negative-zero' ? -0
    : row.special === 'nan' ? NaN
      : row.special === 'infinity' ? Infinity
        : row.special === 'negative-infinity' ? -Infinity : row.input
  assert.deepEqual(fn(value), row.expected)
}

function runSpecial(fn, index) {
  if (index < 6) {
    const value = index === 0 ? undefined : index === 1 ? null
      : index === 2 ? true : index === 3 ? '25' : index === 4 ? 25n : Symbol('percent')
    assert.throws(() => fn(value), TypeError)
    return
  }
  const recipe = index - 6
  const trace = []
  const sentinel = { marker: 'owned throw' }
  const value = {
    valueOf() {
      assert.equal(this, value)
      assert.equal(arguments.length, 0)
      trace.push('valueOf')
      if (recipe === 2) throw sentinel
      return 25
    },
    get toFixed() {
      assert.equal(this, value)
      trace.push('get toFixed')
      if (recipe === 3) throw sentinel
      if (recipe === 7) return 1
      return function (digits) {
        assert.equal(this, value)
        assert.equal(arguments.length, 1)
        assert.equal(digits, 1)
        trace.push('toFixed 1')
        if (recipe === 4) throw sentinel
        if (recipe === 6) return Symbol('result')
        if (recipe === 5) {
          const result = {
            toString() {
              assert.equal(this, result)
              assert.equal(arguments.length, 0)
              trace.push('result toString')
              return 'owned'
            },
          }
          return result
        }
        return 'owned'
      }
    },
  }
  if (recipe === 1) {
    value[Symbol.toPrimitive] = function (hint) {
      assert.equal(this, value)
      assert.equal(arguments.length, 1)
      assert.equal(hint, 'number')
      trace.push('toPrimitive number')
      return 25
    }
  }
  if (recipe === 2 || recipe === 3 || recipe === 4) {
    assert.throws(() => fn(value), error => error === sentinel)
  } else if (recipe === 6 || recipe === 7) {
    assert.throws(() => fn(value), TypeError)
  } else {
    assert.deepEqual(fn(value), ['owned%', '25%', '二成五'])
  }
  const expected = recipe === 1 ? ['toPrimitive number', 'get toFixed', 'toFixed 1']
    : recipe === 2 ? ['valueOf']
      : recipe === 3 || recipe === 7 ? ['valueOf', 'get toFixed']
        : recipe === 5 ? ['valueOf', 'get toFixed', 'toFixed 1', 'result toString']
          : ['valueOf', 'get toFixed', 'toFixed 1']
  assert.deepEqual(trace, expected)
}

export function registerBreadthSpeechTests(golden, wrapper) {
  const implementations = [breadthSpeechForms, golden, wrapper]
  for (const [index, name] of names.entries()) {
    test(name, () => {
      for (const fn of implementations) {
        if (index < 16) runOracle(fn, index)
        else runSpecial(fn, index - 16)
      }
    })
  }
}
