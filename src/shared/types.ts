export type Area = 'autonomy' | 'club' | 'career' | 'behavior' | 'subject'

/** homeroom = 담임 반, subject = 교과(과목), club = 동아리 */
export type GroupType = 'homeroom' | 'subject' | 'club'

export interface Student {
  id: string
  grade: number
  classNo: number
  number: number
  name: string
}

export type NewStudent = Omit<Student, 'id'>

export interface Group {
  id: string
  type: GroupType
  name: string
  studentIds: string[]
}

export type RecordStatus = 'draft' | 'done'

export interface RecordEntry {
  content: string
  /** 관찰 메모 — AI 요청문 재료 */
  memo: string
  status: RecordStatus
  updatedAt: string
}

export type Severity = 'error' | 'warn'

export interface Rule {
  id: string
  kind: 'keyword' | 'regex'
  pattern: string
  severity: Severity
  reason: string
  enabled: boolean
}

export interface AreaLimit {
  chars: number
  bytes: number
}

export interface Settings {
  areaLimits: Record<Area, AreaLimit>
  rules: Rule[]
}

export interface AppData {
  version: 1
  schoolYear: number
  semester: 1 | 2
  students: Record<string, Student>
  groups: Group[]
  /** key = recordKey(groupId, area, studentId) */
  records: Record<string, RecordEntry>
  settings: Settings
  /** 마지막으로 백업 파일을 내려받은 시각 */
  lastBackupAt?: string
}
