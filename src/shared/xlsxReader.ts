import { strFromU8, unzipSync } from 'fflate'

/**
 * 가벼운 .xlsx 읽기 도구 — 첫 번째 시트의 셀 값을 문자열 표로 돌려준다.
 *
 * Microsoft Excel뿐 아니라 한셀(Hancom Cell)이 저장한 파일도 읽을 수 있도록
 * XML 태그 앞의 네임스페이스 접두어(예: <x:row>, <ep:Properties>)를 모두 허용한다.
 */
export function readXlsxRows(data: ArrayBuffer | Uint8Array): string[][] {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(data instanceof Uint8Array ? data : new Uint8Array(data))
  } catch {
    throw new Error('엑셀(.xlsx) 파일이 아니거나 손상된 파일입니다.')
  }
  const text = (path: string) => (files[path] ? strFromU8(files[path]) : null)

  const sheetPath = firstSheetPath(text('xl/workbook.xml'), text('xl/_rels/workbook.xml.rels'))
  const sheetXml = sheetPath ? text(sheetPath) : null
  if (!sheetXml) throw new Error('시트를 찾을 수 없습니다.')
  const shared = parseSharedStrings(text('xl/sharedStrings.xml'))

  const rows: string[][] = []
  for (const rowMatch of sheetXml.matchAll(tagRe('row'))) {
    const rowBody = rowMatch[2] ?? ''
    const row: string[] = []
    let nextCol = 0
    for (const cellMatch of rowBody.matchAll(tagRe('c'))) {
      const attrs = cellMatch[1] ?? ''
      const body = cellMatch[2] ?? ''
      const ref = attr(attrs, 'r')
      const col = ref ? colIndex(ref) : nextCol
      nextCol = col + 1
      row[col] = cellValue(attr(attrs, 't'), body, shared)
    }
    for (let i = 0; i < row.length; i++) row[i] ??= ''
    if (row.some((v) => v.trim())) rows.push(row)
  }
  return rows
}

/** <prefix:name ...>body</prefix:name> 또는 <prefix:name .../> 를 찾는 정규식 */
function tagRe(name: string): RegExp {
  return new RegExp(`<(?:[\\w.-]+:)?${name}(?=[\\s/>])([^>]*?)(?:/>|>([\\s\\S]*?)</(?:[\\w.-]+:)?${name}>)`, 'g')
}

function attr(attrs: string, name: string): string | undefined {
  const m = attrs.match(new RegExp(`(?:^|\\s)(?:[\\w.-]+:)?${name}\\s*=\\s*"([^"]*)"`))
  return m ? decodeXml(m[1]) : undefined
}

function firstSheetPath(workbookXml: string | null, relsXml: string | null): string | null {
  if (!workbookXml) return null
  const sheet = workbookXml.matchAll(tagRe('sheet')).next().value
  const rid = sheet && (sheet[1].match(/(?:^|\s)[\w.-]+:id\s*=\s*"([^"]*)"/)?.[1] ?? undefined)
  let target: string | undefined
  if (rid && relsXml) {
    for (const rel of relsXml.matchAll(tagRe('Relationship'))) {
      if (attr(rel[1], 'Id') === rid) target = attr(rel[1], 'Target')
    }
  }
  if (!target) return 'xl/worksheets/sheet1.xml'
  if (target.startsWith('/')) return target.slice(1)
  return ('xl/' + target).replace(/\/\.\//g, '/')
}

function parseSharedStrings(xml: string | null): string[] {
  if (!xml) return []
  return [...xml.matchAll(tagRe('si'))].map((m) => richText(m[2] ?? ''))
}

/** <t> 조각을 이어 붙인다 (일본어 읽기 표시 <rPh>는 제외) */
function richText(body: string): string {
  const clean = body.replace(/<(?:[\w.-]+:)?rPh(?=[\s>])[\s\S]*?<\/(?:[\w.-]+:)?rPh>/g, '')
  return [...clean.matchAll(tagRe('t'))].map((m) => decodeXml(m[2] ?? '')).join('')
}

function cellValue(type: string | undefined, body: string, shared: string[]): string {
  if (type === 'inlineStr') {
    const is = body.matchAll(tagRe('is')).next().value
    return is ? richText(is[2] ?? '') : ''
  }
  const v = body.matchAll(tagRe('v')).next().value
  const raw = v ? decodeXml(v[2] ?? '') : ''
  if (type === 's') return shared[Number(raw)] ?? ''
  if (type === 'b') return raw === '1' ? 'TRUE' : 'FALSE'
  return raw
}

function colIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/i)?.[0].toUpperCase() ?? 'A'
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    const k = e.toLowerCase()
    if (k === 'amp') return '&'
    if (k === 'lt') return '<'
    if (k === 'gt') return '>'
    if (k === 'quot') return '"'
    if (k === 'apos') return "'"
    return String.fromCodePoint(k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10))
  })
}
