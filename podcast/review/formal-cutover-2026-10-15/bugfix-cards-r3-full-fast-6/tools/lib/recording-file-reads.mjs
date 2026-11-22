import path from 'node:path'

export function createRecordingFileReads({ fs }) {
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function countSubstantiveCharacters(source) {
  return Array.from(source.replace(/\s/gu, '')).length
}

function inspectRequiredFile(file, { rel, kind, minChars = 0, maxChars = 0 }) {
  if (!fs.existsSync(file)) return `缺 ${rel}`
  let stat
  try {
    stat = fs.statSync(file)
  } catch (error) {
    return `${rel} 無法讀取：${error.message}`
  }
  if (!stat.isFile()) return `${rel} 不是一般檔案`
  let source
  try {
    source = fs.readFileSync(file, 'utf8')
  } catch (error) {
    return `${rel} 無法讀取：${error.message}`
  }
  if (!source.trim()) return `${rel} 是空檔`
  if (kind !== 'json') {
    const count = countSubstantiveCharacters(source)
    if (minChars > 0 && count < minChars) {
      return `${rel} 實質內容不足：${count} 字，至少 ${minChars} 字`
    }
    if (maxChars > 0 && count > maxChars) {
      return `${rel} 過長：${count} 字，最多 ${maxChars} 字；原始表格與長引用請留在 intake／source notes`
    }
    return null
  }
  try {
    if (!isPlainObject(JSON.parse(source))) return `${rel} 根節點必須是 object`
  } catch (error) {
    return `${rel} JSON 解析失敗：${error.message}`
  }
  return null
}

function readDraft(episodeDir) {
  try {
    return fs.readFileSync(path.join(episodeDir, 'draft.md'), 'utf8')
  } catch {
    return null
  }
}
return Object.freeze({ inspectRequiredFile, readDraft })
}
