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
  const mod = await import('exceljs')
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
    const ExcelJS = await loadExcel()
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await file.arrayBuffer())
    const ws = wb.worksheets[0]
    if (!ws) return { students: [], error: '시트가 없습니다.' }
    const rows: string[][] = []
    ws.eachRow({ includeEmpty: false }, (row) => {
      rows.push((row.values as unknown[]).slice(1).map(cellText))
    })
    return parseRoster(rows)
  } catch (err) {
    return { students: [], error: `파일을 읽지 못했습니다: ${(err as Error).message}` }
  }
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
