import type { NewStudent } from './types'

export interface RosterResult {
  students: NewStudent[]
  error?: string
}

const norm = (s: string) => s.replace(/\s/g, '')
const toInt = (s: string | undefined) => {
  const n = parseInt((s ?? '').replace(/[^0-9]/g, ''), 10)
  return Number.isFinite(n) ? n : 0
}

/**
 * 표 형태(행 배열)의 명단을 학생 목록으로 변환한다.
 * 첫 10행 안에 '이름'(또는 성명/학생명) 제목 칸이 있어야 하며,
 * 학년/반/번호 칸이 없으면 5자리 '학번'(예: 20305 → 2학년 3반 5번)으로 대신한다.
 */
export function parseRoster(rows: string[][]): RosterResult {
  const headerIdx = rows
    .slice(0, 10)
    .findIndex((row) => row.some((c) => ['이름', '성명', '학생명'].includes(norm(c))))
  if (headerIdx < 0) {
    return { students: [], error: "첫 줄에 '학년, 반, 번호, 이름' 제목 칸이 필요합니다." }
  }
  const header = rows[headerIdx].map(norm)
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h))
  const cName = col('이름', '성명', '학생명')
  const cGrade = col('학년')
  const cClass = col('반')
  const cNum = col('번호')
  const cId = col('학번')

  const students: NewStudent[] = []
  for (const row of rows.slice(headerIdx + 1)) {
    const name = (row[cName] ?? '').trim()
    if (!name) continue
    let grade = cGrade >= 0 ? toInt(row[cGrade]) : 0
    let classNo = cClass >= 0 ? toInt(row[cClass]) : 0
    let number = cNum >= 0 ? toInt(row[cNum]) : 0
    if (cId >= 0 && (!grade || !classNo || !number)) {
      const digits = (row[cId] ?? '').replace(/[^0-9]/g, '')
      if (digits.length === 5) {
        grade ||= toInt(digits.slice(0, 1))
        classNo ||= toInt(digits.slice(1, 3))
        number ||= toInt(digits.slice(3, 5))
      }
    }
    if (!number) continue
    students.push({ grade, classNo, number, name })
  }
  if (students.length === 0) {
    return { students, error: '가져올 학생이 없습니다. 번호와 이름 칸을 확인하세요.' }
  }
  return { students }
}

/** 간단한 CSV 파서 (따옴표·쉼표·줄바꿈 처리) */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}
