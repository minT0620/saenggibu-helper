import type { Area, AreaLimit, GroupType } from './types'

export const AREA_LABEL: Record<Area, string> = {
  autonomy: '자율·자치활동',
  club: '동아리활동',
  career: '진로활동',
  behavior: '행동특성 및 종합의견',
  subject: '교과 세부능력 및 특기사항'
}

/** 기본 분량 — 매년 기재요령에 따라 바뀔 수 있음 */
export const DEFAULT_AREA_LIMITS: Record<Area, AreaLimit> = {
  autonomy: { chars: 500, bytes: 1500 },
  club: { chars: 500, bytes: 1500 },
  career: { chars: 700, bytes: 2100 },
  behavior: { chars: 500, bytes: 1500 },
  subject: { chars: 500, bytes: 1500 }
}

export const GROUP_TYPE_LABEL: Record<GroupType, string> = {
  homeroom: '담임 반',
  subject: '교과',
  club: '동아리'
}

export const GROUP_AREAS: Record<GroupType, Area[]> = {
  homeroom: ['autonomy', 'career', 'behavior'],
  subject: ['subject'],
  club: ['club']
}

export function recordKey(groupId: string, area: Area, studentId: string): string {
  return `${groupId}|${area}|${studentId}`
}
