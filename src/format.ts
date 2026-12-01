import type { Student } from './shared/types'

export function studentLabel(s: Student): string {
  const prefix = s.grade && s.classNo ? `${s.grade}-${s.classNo} ` : ''
  return `${prefix}${s.number}번 ${s.name}`
}

export function compareStudents(a: Student, b: Student): number {
  return a.grade - b.grade || a.classNo - b.classNo || a.number - b.number || a.name.localeCompare(b.name, 'ko')
}
