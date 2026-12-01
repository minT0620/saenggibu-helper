import { DEFAULT_AREA_LIMITS } from './areas'
import { DEFAULT_RULES } from './rules'
import type { AppData } from './types'

export function createDefaultData(now = new Date()): AppData {
  return {
    version: 1,
    schoolYear: now.getFullYear(),
    semester: now.getMonth() >= 1 && now.getMonth() < 7 ? 1 : 2,
    students: {},
    groups: [],
    records: {},
    settings: {
      areaLimits: structuredClone(DEFAULT_AREA_LIMITS),
      rules: structuredClone(DEFAULT_RULES)
    }
  }
}

/** 저장 파일을 읽어 빠진 항목을 기본값으로 채운다 */
export function normalizeData(raw: unknown): AppData {
  const base = createDefaultData()
  if (!raw || typeof raw !== 'object') return base
  const d = raw as Partial<AppData>
  return {
    ...base,
    ...d,
    version: 1,
    students: d.students ?? {},
    groups: d.groups ?? [],
    records: d.records ?? {},
    settings: {
      areaLimits: { ...base.settings.areaLimits, ...(d.settings?.areaLimits ?? {}) },
      rules: d.settings?.rules ?? base.settings.rules
    }
  }
}
