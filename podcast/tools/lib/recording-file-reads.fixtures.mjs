import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { createRecordingFileReads } from './recording-file-reads.mjs'

const names = [
  "construction has no fs callbacks",
  "missing required file",
  "exists throw propagates",
  "stat failure diagnostic",
  "nonregular file diagnostic",
  "isFile throw propagates",
  "read failure diagnostic",
  "whitespace empty precedes kind",
  "text accepts unicode code points",
  "text below minimum",
  "text exact minimum",
  "text above maximum",
  "text exact maximum",
  "text defaults omit limits",
  "text null minimum",
  "json accepts object ignoring limits",
  "json rejects null",
  "json rejects array",
  "json rejects scalar",
  "json syntax diagnostic",
  "undefined options throw before fs",
  "null options throw before fs",
  "option getter order once",
  "option getter throw before fs",
  "fs getters stay lazy and receiver preserved",
  "fs methods replaced between calls",
  "draft content preserved",
  "draft read failure returns null",
  "draft getter failure returns null",
  "draft nonstring path returns null",
  "draft null content preserved",
  "draft repeated calls reread"
]

function memory(config = {}) {
  const trace = []
  const fs = {}
  const stat = {
    isFile() {
      assert.equal(this, stat)
      trace.push('isFile')
      if (config.isFileThrow) throw new Error('isFile failed')
      return config.regular !== false
    }
  }
  const methods = {
    existsSync(file) {
      assert.equal(this, fs)
      trace.push('exists:' + file)
      if (config.existsThrow) throw new Error('exists failed')
      return config.exists !== false
    },
    statSync(file) {
      assert.equal(this, fs)
      trace.push('stat:' + file)
      if (config.statThrow) throw new Error('stat failed')
      return stat
    },
    readFileSync(file, encoding) {
      assert.equal(this, fs)
      trace.push('read:' + file + ':' + encoding)
      if (config.readThrow) throw new Error('read failed')
      return config.source === undefined ? 'AB' : config.source
    }
  }
  for (const key of Object.keys(methods)) {
    if (config.getters || (key === 'readFileSync' && config.readGetterThrow)) {
      Object.defineProperty(fs, key, {
        configurable: true,
        get() {
          assert.equal(this, fs)
          trace.push('get:' + key)
          if (key === 'readFileSync' && config.readGetterThrow) throw new Error('getter failed')
          return methods[key]
        }
      })
    } else fs[key] = methods[key]
  }
  return { fs, trace }
}

function runCase(name, implementation) {
  const full = ['exists:file', 'stat:file', 'isFile', 'read:file:utf8']
  const options = { rel: 'f', kind: 'text' }
  const config = {}
  let expected = null
  let trace = full
  if (name === 'missing required file') {
    config.exists = false; expected = '缺 f'; trace = ['exists:file']
  } else if (name === 'exists throw propagates') config.existsThrow = true
  else if (name === 'stat failure diagnostic') {
    config.statThrow = true; expected = 'f 無法讀取：stat failed'; trace = ['exists:file', 'stat:file']
  } else if (name === 'nonregular file diagnostic') {
    config.regular = false; expected = 'f 不是一般檔案'; trace = full.slice(0, 3)
  } else if (name === 'isFile throw propagates') config.isFileThrow = true
  else if (name === 'read failure diagnostic') {
    config.readThrow = true; expected = 'f 無法讀取：read failed'
  } else if (name === 'whitespace empty precedes kind') {
    config.source = ' \n\t'; options.kind = 'json'; expected = 'f 是空檔'
  } else if (name === 'text accepts unicode code points') {
    config.source = ' A 😀 \n'; options.minChars = 2; options.maxChars = 2
  } else if (name === 'text below minimum') {
    config.source = ' A 😀 \n'; options.minChars = 3; expected = 'f 實質內容不足：2 字，至少 3 字'
  } else if (name === 'text exact minimum') options.minChars = 2
  else if (name === 'text above maximum') {
    options.maxChars = 1; expected = 'f 過長：2 字，最多 1 字；原始表格與長引用請留在 intake／source notes'
  } else if (name === 'text exact maximum') options.maxChars = 2
  else if (name === 'text null minimum') options.minChars = null
  else if (name === 'json accepts object ignoring limits') {
    config.source = '{}'; options.kind = 'json'; options.minChars = 999; options.maxChars = 1
  } else if (name === 'json rejects null' || name === 'json rejects array' || name === 'json rejects scalar') {
    config.source = name === 'json rejects null' ? 'null' : name === 'json rejects array' ? '[]' : '3'
    options.kind = 'json'; expected = 'f 根節點必須是 object'
  } else if (name === 'json syntax diagnostic') {
    config.source = '['; options.kind = 'json'; expected = 'f JSON 解析失敗：Unexpected end of JSON input'
  } else if (name === 'fs getters stay lazy and receiver preserved') config.getters = true
  else if (name === 'draft content preserved') config.source = ' \n# 稿 😀\n '
  else if (name === 'draft read failure returns null') config.readThrow = true
  else if (name === 'draft getter failure returns null') config.readGetterThrow = true
  else if (name === 'draft null content preserved') config.source = null

  const fake = memory(config)
  const api = implementation({ fs: fake.fs })
  assert.deepEqual(fake.trace, [])
  if (name === 'construction has no fs callbacks') return
  if (name === 'undefined options throw before fs' || name === 'null options throw before fs') {
    assert.throws(() => api.inspectRequiredFile('file', name === 'undefined options throw before fs' ? undefined : null), TypeError)
    assert.deepEqual(fake.trace, []); return
  }
  if (name === 'option getter order once' || name === 'option getter throw before fs') {
    const getters = {}
    for (const key of ['rel', 'kind', 'minChars', 'maxChars']) {
      Object.defineProperty(getters, key, { get() {
        fake.trace.push('option:' + key)
        if (key === 'kind' && name === 'option getter throw before fs') throw new Error('option failed')
        return key === 'rel' ? 'f' : key === 'kind' ? 'text' : undefined
      } })
    }
    if (name === 'option getter throw before fs') {
      assert.throws(() => api.inspectRequiredFile('file', getters), { message: 'option failed' })
      assert.deepEqual(fake.trace, ['option:rel', 'option:kind'])
    } else {
      assert.equal(api.inspectRequiredFile('file', getters), null)
      assert.deepEqual(fake.trace, ['option:rel', 'option:kind', 'option:minChars', 'option:maxChars', ...full])
    }
    return
  }
  if (name === 'exists throw propagates' || name === 'isFile throw propagates') {
    assert.throws(() => api.inspectRequiredFile('file', options), { message: name === 'exists throw propagates' ? 'exists failed' : 'isFile failed' })
    assert.deepEqual(fake.trace, name === 'exists throw propagates' ? ['exists:file'] : full.slice(0, 3)); return
  }
  if (name === 'fs methods replaced between calls') {
    assert.equal(api.inspectRequiredFile('file', options), null)
    fake.fs.existsSync = function(file) { assert.equal(this, fake.fs); fake.trace.push('newExists:' + file); return false }
    assert.equal(api.inspectRequiredFile('file', options), '缺 f')
    assert.deepEqual(fake.trace, [...full, 'newExists:file']); return
  }
  if (name.startsWith('draft ')) {
    const file = path.join('episode', 'draft.md')
    if (name === 'draft nonstring path returns null') {
      assert.equal(api.readDraft(3), null); assert.deepEqual(fake.trace, []); return
    }
    const result = api.readDraft('episode')
    assert.equal(result, config.readThrow || config.readGetterThrow ? null : config.source === undefined ? 'AB' : config.source)
    if (name === 'draft repeated calls reread') assert.equal(api.readDraft('episode'), 'AB')
    assert.deepEqual(fake.trace, config.readGetterThrow ? ['get:readFileSync'] : name === 'draft repeated calls reread' ? ['read:' + file + ':utf8', 'read:' + file + ':utf8'] : ['read:' + file + ':utf8'])
    return
  }
  assert.equal(api.inspectRequiredFile('file', options), expected)
  if (config.getters) trace = ['get:existsSync', 'exists:file', 'get:statSync', 'stat:file', 'isFile', 'get:readFileSync', 'read:file:utf8']
  assert.deepEqual(fake.trace, trace)
}

export function registerFileReadTests(golden, wrappers) {
  for (const name of names) {
    test(name, () => {
      for (const implementation of [golden.original, createRecordingFileReads, wrappers.wrapped]) runCase(name, implementation)
    })
  }
}
