import type { Rule, Severity } from './types'

export interface Issue {
  ruleId: string
  start: number
  end: number
  text: string
  severity: Severity
  reason: string
}

const r = (
  id: string,
  kind: Rule['kind'],
  pattern: string,
  severity: Severity,
  reason: string
): Rule => ({ id, kind, pattern, severity, reason, enabled: true })

/**
 * 기본 기재 금지/주의 규칙.
 * 매년 「학교생활기록부 기재요령」을 확인해 갱신해야 한다.
 */
export const DEFAULT_RULES: Rule[] = [
  r('univ', 'regex', '[가-힣A-Za-z]{2,}대학교', 'error', '특정 대학명은 기재할 수 없습니다'),
  r('institute', 'regex', '[가-힣A-Za-z]{2,}(연구소|연구원|재단|협회|학회)', 'warn', '기관명·단체명은 기재할 수 없습니다 (교내 활동인지 확인)'),
  r('lang-test', 'regex', 'TOEIC|TOEFL|TEPS|IELTS|HSK|JLPT|JPT|DELF|DELE|OPIc|토익|토플|텝스|아이엘츠|오픽', 'error', '공인어학시험 및 점수는 기재할 수 없습니다'),
  r('cert', 'regex', '한국사능력검정|자격증|인증시험|검정시험|컴퓨터활용능력|정보처리기능사', 'error', '인증시험·자격 관련 내용은 특기사항에 기재할 수 없습니다'),
  r('award-out', 'regex', '(교외|외부|전국|국제)\\s*(대회|경시|올림피아드)', 'error', '교외 대회 참가·수상 실적은 기재할 수 없습니다'),
  r('award', 'regex', '수상(함|하였|했|하여|하고|한)|입상|(장관|교육감|시장|도지사|총장)\\s*상', 'error', '수상 실적은 특기사항에 기재할 수 없습니다'),
  r('paper', 'regex', '소논문|논문', 'error', '논문(소논문 포함) 관련 내용은 기재할 수 없습니다'),
  r('ip', 'regex', '특허|실용신안|지식재산|출원', 'error', '발명특허 등 지식재산권은 기재할 수 없습니다'),
  r('publish', 'regex', '출간|출판|저서|책을\\s*(펴|냄|냈)', 'error', '도서 출간 실적은 기재할 수 없습니다'),
  r('abroad', 'regex', '해외|어학연수|유학', 'error', '해외 활동 실적은 기재할 수 없습니다'),
  r('parent', 'regex', '부모님?|아버지|어머니|아빠|엄마|가족', 'warn', '부모의 사회·경제적 지위를 암시하는 내용인지 확인하세요'),
  r('private-edu', 'regex', '학원|과외|인강|인터넷\\s*강의', 'error', '사교육 관련 내용은 기재할 수 없습니다'),
  r('style', 'regex', '[가-힣](다|요)\\.', 'warn', '생기부 문체는 명사형 종결(~함, ~임, ~음)을 권장합니다'),
  r('alias', 'regex', '학생\\s?[A-Z](?![A-Za-z])', 'error', 'AI 요청용 가명이 남아 있습니다')
]

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function compileRule(rule: Rule): RegExp | null {
  try {
    return rule.kind === 'keyword'
      ? new RegExp(escapeRegex(rule.pattern), 'gi')
      : new RegExp(rule.pattern, 'g')
  } catch {
    return null
  }
}

/** 텍스트에서 규칙 위반 위치를 찾는다. 결과는 시작 위치 순, 겹치는 구간은 앞쪽 우선. */
export function checkText(text: string, rules: Rule[]): Issue[] {
  const found: Issue[] = []
  for (const rule of rules) {
    if (!rule.enabled || !rule.pattern) continue
    const re = compileRule(rule)
    if (!re) continue
    for (const m of text.matchAll(re)) {
      if (!m[0]) continue
      const start = m.index ?? 0
      found.push({
        ruleId: rule.id,
        start,
        end: start + m[0].length,
        text: m[0],
        severity: rule.severity,
        reason: rule.reason
      })
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end)
  const result: Issue[] = []
  let lastEnd = -1
  for (const issue of found) {
    if (issue.start < lastEnd) continue
    result.push(issue)
    lastEnd = issue.end
  }
  return result
}
