export type PromptPurpose = 'draft' | 'shorten' | 'style'

export const PROMPT_PURPOSE_LABEL: Record<PromptPurpose, string> = {
  draft: '초안 요청문',
  shorten: '분량 줄이기 요청문',
  style: '문체 다듬기 요청문'
}

export const DEFAULT_ALIAS = '학생A'

export interface PromptInput {
  purpose: PromptPurpose
  areaLabel: string
  /** 예: "과목: 통합과학", "동아리: 과학탐구반" */
  context?: string
  maxChars: number
  maxBytes: number
  memo: string
  current: string
  studentName: string
  alias?: string
}

/** 학생 이름(성+이름, 이름만)을 가명으로 바꾼다 */
export function pseudonymize(text: string, name: string, alias = DEFAULT_ALIAS): string {
  const full = name.trim()
  if (!full) return text
  let out = text.split(full).join(alias)
  // 3글자 이상 한글 이름이면 성을 뺀 이름도 치환 (예: 홍길동 → 길동)
  if (/^[가-힣]{3,4}$/.test(full)) {
    const given = full.slice(1)
    out = out.split(given).join(alias)
  }
  return out
}

/** AI 결과에 남은 가명 주어(학생A는, 학생A가 …)를 제거한다 */
export function stripAlias(text: string, alias = DEFAULT_ALIAS): { text: string; removed: number } {
  let removed = 0
  const re = new RegExp(`${alias}(은|는|이|가|의|도)?\\s?`, 'g')
  const out = text.replace(re, () => {
    removed++
    return ''
  })
  return { text: out, removed }
}

const FORBIDDEN_SUMMARY =
  '교외 대회·수상 실적, 공인어학시험·인증시험, 논문(소논문)·도서 출간·특허, 해외 활동, 대학명·기관명·상호명·강사명, 부모의 직업이나 사회경제적 지위, 사교육(학원·과외)'

const COMMON_RULES = (input: PromptInput) =>
  [
    `- 분량: 공백 포함 ${input.maxChars}자 이내 (NEIS ${input.maxBytes}바이트 이하)`,
    '- 문체: 명사형 종결(~함, ~임, ~음, ~보임)을 사용하는 교사의 관찰자 시점 서술',
    '- 학생 이름이나 "학생은", "이 학생은" 같은 주어 없이 서술',
    '- 메모에 없는 활동·성과·사실은 절대 추가하지 말 것',
    `- 다음 내용은 쓰지 말 것: ${FORBIDDEN_SUMMARY}`,
    '- 결과는 특기사항 본문만 한 문단으로 출력 (제목·설명·따옴표 없이)'
  ].join('\n')

export function buildPrompt(input: PromptInput): string {
  const alias = input.alias ?? DEFAULT_ALIAS
  const memo = pseudonymize(input.memo.trim(), input.studentName, alias)
  const current = pseudonymize(input.current.trim(), input.studentName, alias)
  const target = `「${input.areaLabel}」${input.context ? ` (${input.context})` : ''}`
  const head = '당신은 고등학교 교사의 학교생활기록부 작성을 돕는 조수입니다.'

  if (input.purpose === 'draft') {
    return [
      head,
      `아래 관찰 메모를 바탕으로 ${target} 특기사항 초안을 작성해 주세요.`,
      '',
      '[작성 규칙]',
      COMMON_RULES(input),
      '- 구체적인 활동 → 역할과 과정 → 드러난 역량·성장 순서로 서술',
      '',
      `[관찰 메모 — ${alias}]`,
      memo || '(메모 없음)',
      ...(current ? ['', '[참고: 현재 작성된 문장]', current] : [])
    ].join('\n')
  }

  const task =
    input.purpose === 'shorten'
      ? `아래 ${target} 특기사항을 ${input.maxChars}자 이내로 줄여 주세요. 핵심 사실과 의미는 유지하고 중복 표현을 정리해 주세요.`
      : `아래 ${target} 특기사항의 문체를 다듬어 주세요. 맞춤법과 띄어쓰기를 고치고, 문장 끝을 명사형 종결로 통일해 주세요.`

  return [
    head,
    task,
    '',
    '[작성 규칙]',
    COMMON_RULES(input),
    '',
    '[현재 문장]',
    current || '(작성된 문장 없음)',
    ...(memo ? ['', `[참고: 관찰 메모 — ${alias}]`, memo] : [])
  ].join('\n')
}
