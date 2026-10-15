import test from 'node:test'
import assert from 'node:assert/strict'
import { matchSegmentsAtLevel, selectSegmentHeadings, sortedSegments } from './recording-segment-selector.mjs'

const names = [
  "match exact level",
  "match candidate order",
  "match token alias",
  "match substring token",
  "match case sensitive",
  "match empty token",
  "match cannot reuse heading",
  "match returns prefix on miss",
  "match duplicate references at distinct positions",
  "match empty segments",
  "select shallow complete level",
  "select numeric level order",
  "select longest partial prefix",
  "select partial tie keeps first level",
  "select empty headings",
  "select empty segments",
  "select preserves unsorted heading order",
  "sort numeric roles",
  "sort stable ties",
  "sort preserves role identity",
  "sort does not mutate roles",
  "sort accepts iterable roles",
  "sort missing type throws",
  "sort null contract throws",
  "match preserves heading identity",
  "match sees live heading text",
  "match level getter trace",
  "match filter receiver",
  "match findIndex receiver",
  "match some and includes receivers",
  "match preserves thrown sentinel",
  "select map receiver",
  "select level getter trace",
  "select segments length getter",
  "sort roles getter receiver",
  "sort iterator and comparator trace"
]

function oracleCases() {
  return [
  {"method":"matchSegmentsAtLevel","headings":[{"level":"2","text":"A"},{"level":2,"text":"A"}],"segments":[{"heading_lint_any_of":["A"]}],"level":2,"picked":[1]},
  {"method":"matchSegmentsAtLevel","headings":[{"level":2,"text":"B"},{"level":2,"text":"A"},{"level":2,"text":"B"}],"segments":[{"heading_lint_any_of":["A"]},{"heading_lint_any_of":["B"]}],"level":2,"picked":[1,2]},
  {"method":"matchSegmentsAtLevel","headings":[{"level":2,"text":"追蹤清單"}],"segments":[{"heading_lint_any_of":["追蹤名單","追蹤清單"]}],"level":2,"picked":[0]},
  {"method":"matchSegmentsAtLevel","headings":[{"level":2,"text":"xABx"}],"segments":[{"heading_lint_any_of":["AB"]}],"level":2,"picked":[0]},
  {"method":"matchSegmentsAtLevel","headings":[{"level":2,"text":"ab"}],"segments":[{"heading_lint_any_of":["AB"]}],"level":2,"picked":[]},
  {"method":"matchSegmentsAtLevel","headings":[{"level":2,"text":"anything"}],"segments":[{"heading_lint_any_of":[""]}],"level":2,"picked":[0]},
  {"method":"matchSegmentsAtLevel","headings":[{"level":2,"text":"AB"}],"segments":[{"heading_lint_any_of":["A"]},{"heading_lint_any_of":["B"]}],"level":2,"picked":[0]},
  {"method":"matchSegmentsAtLevel","headings":[{"level":2,"text":"A"},{"level":2,"text":"C"}],"segments":[{"heading_lint_any_of":["A"]},{"heading_lint_any_of":["B"]},{"heading_lint_any_of":["C"]}],"level":2,"picked":[0]},
  {"method":"matchSegmentsAtLevel","headings":[{"level":2,"text":"A"},{"level":2,"text":"A"}],"repeatHeadingReference":[1,0],"segments":[{"heading_lint_any_of":["A"]},{"heading_lint_any_of":["A"]}],"level":2,"picked":[0,1]},
  {"method":"matchSegmentsAtLevel","headings":[{"level":2,"text":"A"}],"segments":[],"level":2,"picked":[]},
  {"method":"selectSegmentHeadings","headings":[{"level":3,"text":"A"},{"level":3,"text":"B"},{"level":2,"text":"A"},{"level":2,"text":"B"}],"segments":[{"heading_lint_any_of":["A"]},{"heading_lint_any_of":["B"]}],"picked":[2,3]},
  {"method":"selectSegmentHeadings","headings":[{"level":10,"text":"A"},{"level":2,"text":"A"}],"segments":[{"heading_lint_any_of":["A"]}],"picked":[1]},
  {"method":"selectSegmentHeadings","headings":[{"level":1,"text":"A"},{"level":2,"text":"A"},{"level":2,"text":"B"}],"segments":[{"heading_lint_any_of":["A"]},{"heading_lint_any_of":["B"]},{"heading_lint_any_of":["C"]}],"picked":[1,2]},
  {"method":"selectSegmentHeadings","headings":[{"level":3,"text":"A"},{"level":2,"text":"A"}],"segments":[{"heading_lint_any_of":["A"]},{"heading_lint_any_of":["B"]}],"picked":[1]},
  {"kind":"special","recipe":"select([], segments) where own Symbol.iterator getter and length getter both throw sentinel","assertions":{"result":[],"noGetterInvocation":true,"doesNotThrow":true}},
  {"method":"selectSegmentHeadings","headings":[{"level":2,"text":"A"}],"segments":[],"picked":[]},
  {"method":"selectSegmentHeadings","headings":[{"level":2,"text":"B"},{"level":2,"text":"A"}],"segments":[{"heading_lint_any_of":["A"]},{"heading_lint_any_of":["B"]}],"picked":[1]},
  {"method":"sortedSegments","roles":[{"n":10,"id":"ten"},{"n":2,"id":"two"},{"n":1,"id":"one"}],"sorted":[2,1,0]},
  {"method":"sortedSegments","roles":[{"n":2,"id":"a"},{"n":1,"id":"b"},{"n":2,"id":"c"}],"sorted":[1,0,2]},
  {"method":"sortedSegments","roles":[{"n":2,"id":"a"},{"n":1,"id":"b"}],"sorted":[1,0],"assertions":{"sameElementReferences":true,"outputNotInput":true}},
  {"method":"sortedSegments","roles":[{"n":2,"id":"a"},{"n":1,"id":"b"}],"sorted":[1,0],"assertions":{"inputDeepUnchanged":true,"outputNotInput":true}},
  {"kind":"special","recipe":"roles={*[Symbol.iterator](){yield a;yield b}}; a={n:10}, b={n:2}; sorted({type:{segment_roles:roles}})","assertions":{"sortedIdentity":["b","a"],"outputIsArray":true}},
  {"method":"sortedSegments","contract":{},"throwsConstructor":"TypeError"},
  {"method":"sortedSegments","contract":null,"throwsConstructor":"TypeError"},
  {"kind":"special","recipe":"h={level:2,text:'A',offset:17,extra:{marker:1}}; out=match([h],[{heading_lint_any_of:['A']}],2); mutate h.extra.marker=2 after call","assertions":{"outLength":1,"out0SameH":true,"out0Offset":17,"out0ExtraMarker":2}},
  {"kind":"special","recipe":"h={level:2,text:'A'}; s1={heading_lint_any_of:['A']}; s2 own heading_lint_any_of getter sets h.text='B' and returns ['B']; match([h,h],[s1,s2],2)","assertions":{"outLength":2,"bothSameH":true,"finalText":"B","s2GetterCalls":1}},
  {"kind":"special","recipe":"h1 own level getter logs 'h1.level' returns 2,text:'A'; h2 own level getter logs 'h2.level' returns 3,text:'B'; match([h1,h2],[{heading_lint_any_of:['A']}],2); each getter asserts this===its heading","expectedTrace":["h1.level","h2.level"],"assertions":{"out":["h1"]}},
  {"kind":"special","recipe":"headings={filter:function(callback){assert this===headings; log 'filter'; assert callback(h,0)===true; log 'callback'; return [h]}}; h={level:2,text:'A'}; match(headings,[{heading_lint_any_of:['A']}],2)","expectedTrace":["filter","callback"],"assertions":{"out":["h"]}},
  {"kind":"special","recipe":"headings.filter returns candidates={findIndex:function(callback){assert this===candidates; log 'findIndex'; assert callback(h,0)===true; log 'callback'; return 0},0:h}; h={level:2,text:'A'}; match(headings,[{heading_lint_any_of:['A']}],2)","expectedTrace":["findIndex","callback"],"assertions":{"out":["h"]}},
  {"kind":"special","recipe":"tokens.some=function(callback){assert this===tokens; log 'some'; return callback('A')}; text.includes=function(token){assert this===text; assert token==='A'; log 'includes'; return true}; h={level:2,text}; match([h],[{heading_lint_any_of:tokens}],2)","expectedTrace":["some","includes"],"assertions":{"out":["h"]}},
  {"kind":"special","recipe":"sentinel={marker:'owned'}; headings.filter=function(){throw sentinel}; match(headings,[],2)","assertions":{"thrownSameSentinel":true}},
  {"kind":"special","recipe":"headings.map=function(callback){assert this===headings; log 'map'; assert callback(h)===2; log 'callback'; return []}; headings.filter=function(){throw sentinel}; h={level:2,text:'A'}; select(headings,[])","expectedTrace":["map","callback"],"assertions":{"result":[],"filterNotCalled":true}},
  {"kind":"special","recipe":"h own level getter logs 'level' returns 2,text:'A'; select([h],[{heading_lint_any_of:['A']}]); getter asserts this===h","expectedTrace":["level","level"],"assertions":{"out":["h"]}},
  {"kind":"special","recipe":"segments={*[Symbol.iterator](){log 'iterate';yield {heading_lint_any_of:['A']}},get length(){assert this===segments;log 'length';return 1}}; h={level:2,text:'A'}; select([h],segments)","expectedTrace":["iterate","length"],"assertions":{"out":["h"]}},
  {"kind":"special","recipe":"contract own type getter asserts this===contract,logs 'type',returns type; type own segment_roles getter asserts this===type,logs 'roles',returns [a,b]; a={n:2},b={n:1}; sorted(contract)","expectedTrace":["type","roles"],"assertions":{"sortedIdentity":["b","a"]}},
  {"kind":"special","recipe":"roles={ [Symbol.iterator]:function(){assert this===roles;log 'iterator'; let i=0; return iterator={next:function(){assert this===iterator;log 'next:'+i;return i<2?{value:[a,b][i++],done:false}:{done:true}}}}}; a own n getter asserts this===a,records operand identity a,returns 2; b analogous returns1; sorted({type:{segment_roles:roles}})","expectedTrace":["iterator","next:0","next:1","next:2"],"assertions":{"sortedIdentity":["b","a"],"operandIdentitiesOnly":["a","b"],"operandReadsAtLeast":2,"operandOrderNotAsserted":true,"operandCallCountNotAsserted":true}}
]
}

function runOracle(implementation, row, index) {
  if (row.kind === 'special') return runSpecial(implementation, row, index)
  if (row.throwsConstructor) {
    assert.equal(row.throwsConstructor, 'TypeError')
    const contract = row.contract === null ? null : { ...row.contract }
    assert.throws(() => implementation.sortedSegments(contract), TypeError)
    return
  }
  if (row.method === 'sortedSegments') {
    const roles = row.roles.map(role => ({ ...role }))
    const before = roles.map(role => ({ ...role }))
    const output = implementation.sortedSegments({ type: { segment_roles: roles } })
    assert.notEqual(output, roles)
    assert.deepEqual(roles, before)
    assert.deepEqual(output, row.sorted.map(position => before[position]))
    assert.equal(output.length, row.sorted.length)
    row.sorted.forEach((position, at) => assert.equal(output[at], roles[position]))
    return
  }
  const headings = row.headings.map(heading => ({ ...heading }))
  if (row.repeatHeadingReference) headings[row.repeatHeadingReference[0]] = headings[row.repeatHeadingReference[1]]
  const before = headings.map(heading => ({ ...heading }))
  const segments = row.segments.map(segment => ({ heading_lint_any_of: [...segment.heading_lint_any_of] }))
  const output = row.method === 'matchSegmentsAtLevel'
    ? implementation.matchSegmentsAtLevel(headings, segments, row.level)
    : implementation.selectSegmentHeadings(headings, segments)
  assert.notEqual(output, headings)
  assert.deepEqual(headings, before)
  assert.deepEqual(output, row.picked.map(position => before[position]))
  assert.equal(output.length, row.picked.length)
  row.picked.forEach((position, at) => assert.equal(output[at], headings[position]))
}

function runSpecial(implementation, row, index) {
  const trace = []
  const tokens = [{ heading_lint_any_of: ['A'] }]
  const h = { level: 2, text: 'A' }
  const sentinel = { marker: 'owned' }
  switch (index) {
    case 14: {
      const segments = {
        get [Symbol.iterator]() { throw sentinel },
        get length() { throw sentinel },
      }
      assert.deepEqual(implementation.selectSegmentHeadings([], segments), [])
      break
    }
    case 21: {
      const a = { n: 10 }, b = { n: 2 }
      const roles = { *[Symbol.iterator]() { yield a; yield b } }
      const out = implementation.sortedSegments({ type: { segment_roles: roles } })
      assert.equal(Array.isArray(out), true)
      assert.equal(out.length, 2)
      assert.equal(out[0], b)
      assert.equal(out[1], a)
      break
    }
    case 24: {
      h.offset = 17
      h.extra = { marker: 1 }
      const out = implementation.matchSegmentsAtLevel([h], tokens, 2)
      h.extra.marker = 2
      assert.equal(out.length, 1)
      assert.equal(out[0], h)
      assert.equal(out[0].offset, 17)
      assert.equal(out[0].extra.marker, 2)
      break
    }
    case 25: {
      let calls = 0
      const s2 = { get heading_lint_any_of() { calls++; h.text = 'B'; return ['B'] } }
      const out = implementation.matchSegmentsAtLevel([h, h], [tokens[0], s2], 2)
      assert.equal(out.length, 2)
      assert.equal(out[0], h)
      assert.equal(out[1], h)
      assert.equal(h.text, 'B')
      assert.equal(calls, 1)
      break
    }
    case 26: {
      const h1 = { get level() { assert.equal(this, h1); trace.push('h1.level'); return 2 }, text: 'A' }
      const h2 = { get level() { assert.equal(this, h2); trace.push('h2.level'); return 3 }, text: 'B' }
      const out = implementation.matchSegmentsAtLevel([h1, h2], tokens, 2)
      assert.equal(out.length, 1)
      assert.equal(out[0], h1)
      break
    }
    case 27: {
      const headings = { filter: function(callback) {
        assert.equal(this, headings)
        trace.push('filter')
        assert.equal(callback(h, 0), true)
        trace.push('callback')
        return [h]
      } }
      const out = implementation.matchSegmentsAtLevel(headings, tokens, 2)
      assert.equal(out.length, 1)
      assert.equal(out[0], h)
      break
    }
    case 28: {
      const candidates = { 0: h, findIndex: function(callback) {
        assert.equal(this, candidates)
        trace.push('findIndex')
        assert.equal(callback(h, 0), true)
        trace.push('callback')
        return 0
      } }
      const headings = { filter: function() { return candidates } }
      const out = implementation.matchSegmentsAtLevel(headings, tokens, 2)
      assert.equal(out.length, 1)
      assert.equal(out[0], h)
      break
    }
    case 29: {
      const ownedTokens = { some: function(callback) {
        assert.equal(this, ownedTokens)
        trace.push('some')
        return callback('A')
      } }
      const text = { includes: function(token) {
        assert.equal(this, text)
        assert.equal(token, 'A')
        trace.push('includes')
        return true
      } }
      h.text = text
      const out = implementation.matchSegmentsAtLevel([h], [{ heading_lint_any_of: ownedTokens }], 2)
      assert.equal(out.length, 1)
      assert.equal(out[0], h)
      break
    }
    case 30: {
      const headings = { filter: function() { throw sentinel } }
      assert.throws(() => implementation.matchSegmentsAtLevel(headings, [], 2), error => error === sentinel)
      break
    }
    case 31: {
      const headings = {
        map: function(callback) {
          assert.equal(this, headings)
          trace.push('map')
          assert.equal(callback(h), 2)
          trace.push('callback')
          return []
        },
        filter: function() { throw sentinel },
      }
      assert.deepEqual(implementation.selectSegmentHeadings(headings, []), [])
      break
    }
    case 32: {
      const heading = { get level() { assert.equal(this, heading); trace.push('level'); return 2 }, text: 'A' }
      const out = implementation.selectSegmentHeadings([heading], tokens)
      assert.equal(out.length, 1)
      assert.equal(out[0], heading)
      break
    }
    case 33: {
      const segments = {
        *[Symbol.iterator]() { trace.push('iterate'); yield tokens[0] },
        get length() { assert.equal(this, segments); trace.push('length'); return 1 },
      }
      const out = implementation.selectSegmentHeadings([h], segments)
      assert.equal(out.length, 1)
      assert.equal(out[0], h)
      break
    }
    case 34: {
      const a = { n: 2 }, b = { n: 1 }
      const type = { get segment_roles() { assert.equal(this, type); trace.push('roles'); return [a, b] } }
      const contract = { get type() { assert.equal(this, contract); trace.push('type'); return type } }
      const out = implementation.sortedSegments(contract)
      assert.equal(out.length, 2)
      assert.equal(out[0], b)
      assert.equal(out[1], a)
      break
    }
    case 35: {
      const operands = []
      const a = { get n() { assert.equal(this, a); operands.push(a); return 2 } }
      const b = { get n() { assert.equal(this, b); operands.push(b); return 1 } }
      const roles = { [Symbol.iterator]: function() {
        assert.equal(this, roles)
        trace.push('iterator')
        let i = 0
        const iterator = { next: function() {
          assert.equal(this, iterator)
          trace.push('next:' + i)
          return i < 2 ? { value: [a, b][i++], done: false } : { done: true }
        } }
        return iterator
      } }
      const out = implementation.sortedSegments({ type: { segment_roles: roles } })
      assert.equal(out.length, 2)
      assert.equal(out[0], b)
      assert.equal(out[1], a)
      assert.equal(operands.length >= 2, true)
      for (const operand of operands) assert.equal(operand === a || operand === b, true)
      break
    }
    default: throw new Error('UNSPECIFIED_SPECIAL_CASE')
  }
  if (row.expectedTrace) assert.deepEqual(trace, row.expectedTrace)
}

export function registerSelectorTests(golden, wrappers) {
  const implementations = [golden, { matchSegmentsAtLevel, selectSegmentHeadings, sortedSegments }, wrappers]
  const rows = oracleCases()
  assert.equal(rows.length, 36)
  assert.equal(names.length, 36)
  for (const [index, row] of rows.entries()) {
    test(names[index], () => {
      for (const implementation of implementations) runOracle(implementation, row, index)
    })
  }
}
