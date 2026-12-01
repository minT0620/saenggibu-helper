import { normalizeData } from '../shared/defaults'
import { parseCsv, parseRoster, type RosterResult } from '../shared/roster'
import type { AppData } from '../shared/types'

/** 파일 선택 창을 띄운다. 취소하면 null */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** 엑셀 라이브러리는 무거우므로 필요할 때만 불러온다 */
async function loadExcel() {
  let mod: unknown
  try {
    mod = await import('exceljs')
  } catch {
    // 사용 중에 새 버전이 배포되면 예전 엑셀 기능 파일이 사라져 불러오지 못한다
    throw new Error('프로그램이 새 버전으로 업데이트되었습니다. 페이지를 새로고침(F5)한 뒤 다시 시도해 주세요.')
  }
  return ((mod as unknown as { default?: typeof import('exceljs') }).default ?? mod) as typeof import('exceljs')
}

function cellText(v: unknown): string {
  if (v == null) return ''
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join('')
    if ('result' in o) return String(o.result ?? '')
    if ('text' in o) return String(o.text)
    return ''
  }
  return String(v)
}

export function decodeText(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    // 엑셀에서 저장한 한글 CSV는 보통 CP949(EUC-KR)
    return new TextDecoder('euc-kr').decode(buf)
  }
}

export async function readRoster(file: File): Promise<RosterResult> {
  const name = file.name.toLowerCase()
  try {
    if (name.endsWith('.csv')) {
      return parseRoster(parseCsv(decodeText(await file.arrayBuffer())))
    }
    if (!name.endsWith('.xlsx')) {
      return { students: [], error: '.xlsx 또는 .csv 파일만 가져올 수 있습니다. (.xls는 엑셀에서 .xlsx로 다시 저장해 주세요)' }
    }
    return await parseXlsxRoster(await file.arrayBuffer())
  } catch (err) {
    return { students: [], error: `파일을 읽지 못했습니다: ${(err as Error).message}` }
  }
}

/** .xlsx의 첫 번째 시트를 명단으로 읽는다 */
export async function parseXlsxRoster(buf: ArrayBuffer): Promise<RosterResult> {
  const ExcelJS = await loadExcel()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  const ws = wb.worksheets[0]
  if (!ws) return { students: [], error: '시트가 없습니다.' }
  const rows: string[][] = []
  ws.eachRow({ includeEmpty: false }, (row) => {
    rows.push((row.values as unknown[]).slice(1).map(cellText))
  })
  return parseRoster(rows)
}

export const ROSTER_TEMPLATE_FILENAME = '학생명단_예시.xlsx'

/** 명단 가져오기용 예시 엑셀 파일을 만든다 (첫 시트: 명단, 둘째 시트: 작성 안내) */
export async function buildRosterTemplate(): Promise<ArrayBuffer> {
  const ExcelJS = await loadExcel()
  const wb = new ExcelJS.Workbook()

  const ws = wb.addWorksheet('학생명단')
  ws.columns = [
    { header: '학년', key: 'grade', width: 8 },
    { header: '반', key: 'classNo', width: 8 },
    { header: '번호', key: 'number', width: 8 },
    { header: '이름', key: 'name', width: 14 }
  ]
  const header = ws.getRow(1)
  header.font = { bold: true }
  header.alignment = { horizontal: 'center' }
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F0FD' } }
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF2F6FDE' } } }
  })
  ws.addRows([
    { grade: 2, classNo: 3, number: 1, name: '홍길동' },
    { grade: 2, classNo: 3, number: 2, name: '김철수' },
    { grade: 2, classNo: 3, number: 3, name: '이영희' }
  ])
  ws.getColumn('grade').alignment = { horizontal: 'center' }
  ws.getColumn('classNo').alignment = { horizontal: 'center' }
  ws.getColumn('number').alignment = { horizontal: 'center' }
  ws.views = [{ state: 'frozen', ySplit: 1 }]

  const guide = wb.addWorksheet('작성 안내')
  guide.getColumn(1).width = 90
  const lines = [
    '학생 명단 작성 방법',
    '',
    '1. [학생명단] 시트의 예시 학생(홍길동, 김철수, 이영희)을 지우고 실제 학생을 입력하세요.',
    '2. 첫 줄의 제목(학년, 반, 번호, 이름)은 지우거나 바꾸지 마세요.',
    '3. 한 줄에 학생 한 명씩 입력합니다. 번호와 이름은 꼭 있어야 합니다.',
    '4. 교과·동아리처럼 여러 반 학생이 섞여 있어도 학년·반을 적으면 함께 가져올 수 있습니다.',
    "5. 학년·반·번호 대신 '학번'(예: 20301) 칸 하나만 써도 됩니다. 이때 제목은 '학번, 이름'으로 적으세요.",
    '6. NEIS 등에서 내려받은 명단을 쓸 때는 제목 줄에 학년, 반, 번호, 이름(또는 성명)이 있는지만 확인하세요.',
    '7. 첫 번째 시트만 읽습니다. 파일은 .xlsx 또는 .csv로 저장하세요.'
  ]
  lines.forEach((text, i) => {
    const row = guide.addRow([text])
    if (i === 0) row.font = { bold: true, size: 14 }
  })

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}

export async function downloadRosterTemplate(): Promise<void> {
  const buf = await buildRosterTemplate()
  downloadBlob(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    ROSTER_TEMPLATE_FILENAME
  )
}

export interface ExportPayload {
  filename: string
  sheetName: string
  headers: string[]
  rows: (string | number)[][]
  widths?: number[]
}

export async function exportExcel(p: ExportPayload): Promise<void> {
  const ExcelJS = await loadExcel()
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(p.sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet1')
  ws.addRow(p.headers).font = { bold: true }
  for (const row of p.rows) ws.addRow(row)
  ws.columns.forEach((col, i) => {
    col.width = p.widths?.[i] ?? 12
    col.alignment = { vertical: 'top', wrapText: true }
  })
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  const buf = await wb.xlsx.writeBuffer()
  downloadBlob(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `${p.filename}.xlsx`
  )
}

const BACKUP_MARK = 'saenggibu-helper-backup'

export function backupFilename(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `생기부백업_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}.json`
}

export function serializeBackup(data: AppData): string {
  return JSON.stringify({ kind: BACKUP_MARK, savedAt: new Date().toISOString(), data })
}

/** 백업 파일 내용을 검사해 AppData로 바꾼다. 잘못된 파일이면 오류를 던진다. */
export function parseBackup(text: string): AppData {
  let obj: unknown
  try {
    obj = JSON.parse(text)
  } catch {
    throw new Error('백업 파일 형식이 올바르지 않습니다.')
  }
  const o = obj as { kind?: string; data?: unknown }
  if (o?.kind !== BACKUP_MARK || !o.data || typeof o.data !== 'object') {
    throw new Error('생기부 작성 도우미의 백업 파일이 아닙니다.')
  }
  const d = o.data as Partial<AppData>
  if (!Array.isArray(d.groups) || typeof d.students !== 'object' || typeof d.records !== 'object') {
    throw new Error('백업 파일의 내용이 손상되었습니다.')
  }
  return normalizeData(d)
}

export function downloadBackup(data: AppData): void {
  downloadBlob(new Blob([serializeBackup(data)], { type: 'application/json' }), backupFilename())
}
