import { describe, expect, it } from 'vitest'
import { cleanForNeis, countBytes, countChars } from '../src/shared/bytes'
import { checkText, DEFAULT_RULES } from '../src/shared/rules'
import { buildPrompt, pseudonymize, stripAlias } from '../src/shared/prompt'
import { parseCsv, parseRoster } from '../src/shared/roster'
import { createDefaultData } from '../src/shared/defaults'
import { buildRosterTemplate, decodeText, parseBackup, parseXlsxRoster, serializeBackup } from '../src/platform/files'
import { readXlsxRows } from '../src/shared/xlsxReader'
import { strToU8, zipSync } from 'fflate'

/** 한셀처럼 모든 태그에 네임스페이스 접두어(x:)를 붙인 .xlsx를 만든다 */
function hancellStyleXlsx(): Uint8Array {
  const ns = 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
  const files: Record<string, string> = {
    'docProps/app.xml':
      '<?xml version="1.0"?><ep:Properties xmlns:ep="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><ep:Application>Cell</ep:Application></ep:Properties>',
    'xl/workbook.xml': `<?xml version="1.0"?><x:workbook ${ns}><x:sheets><x:sheet name="명단" sheetId="1" r:id="rId9"/></x:sheets></x:workbook>`,
    'xl/_rels/workbook.xml.rels':
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="worksheet" Target="worksheets/sheetA.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<?xml version="1.0"?><x:sst ${ns}><x:si><x:t>학년</x:t></x:si><x:si><x:t>반</x:t></x:si><x:si><x:t>번호</x:t></x:si><x:si><x:r><x:t>이</x:t></x:r><x:r><x:t>름</x:t></x:r></x:si><x:si><x:t>김&amp;박</x:t></x:si></x:sst>`,
    'xl/worksheets/sheetA.xml': `<?xml version="1.0"?><x:worksheet ${ns}><x:sheetData>
      <x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="s"><x:v>1</x:v></x:c><x:c r="C1" t="s"><x:v>2</x:v></x:c><x:c r="D1" t="s"><x:v>3</x:v></x:c></x:row>
      <x:row r="2"><x:c r="A2"><x:v>1</x:v></x:c><x:c r="B2"><x:v>2</x:v></x:c><x:c r="C2"><x:v>7</x:v></x:c><x:c r="D2" t="s"><x:v>4</x:v></x:c></x:row>
      <x:row r="3"><x:c r="A3"><x:v>1</x:v></x:c><x:c r="C3"><x:v>8</x:v></x:c><x:c r="D3" t="inlineStr"><x:is><x:t>최라마</x:t></x:is></x:c></x:row>
      <x:row r="4"/>
    </x:sheetData></x:worksheet>`
  }
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])))
}

describe('xlsx reader', () => {
  it('한셀이 저장한 형식(태그 접두어, 서식 있는 글자, 빈 칸)도 읽는다', () => {
    expect(readXlsxRows(hancellStyleXlsx())).toEqual([
      ['학년', '반', '번호', '이름'],
      ['1', '2', '7', '김&박'],
      ['1', '', '8', '최라마']
    ])
  })
  it('엑셀 파일이 아니면 알기 쉬운 오류', () => {
    expect(() => readXlsxRows(strToU8('그냥 글자'))).toThrow('엑셀(.xlsx) 파일이 아니거나')
  })
})

describe('roster template', () => {
  it('예시 엑셀 파일을 그대로 가져오면 예시 학생 3명이 읽힌다', async () => {
    const res = await parseXlsxRoster(await buildRosterTemplate())
    expect(res.error).toBeUndefined()
    expect(res.students).toEqual([
      { grade: 2, classNo: 3, number: 1, name: '홍길동' },
      { grade: 2, classNo: 3, number: 2, name: '김철수' },
      { grade: 2, classNo: 3, number: 3, name: '이영희' }
    ])
  }, 30_000) // 엑셀 라이브러리 첫 로딩이 느릴 수 있음
})

describe('backup', () => {
  it('백업 파일을 저장했다가 그대로 복원한다', () => {
    const d = createDefaultData()
    d.groups.push({ id: 'g1', type: 'homeroom', name: '2학년 3반', studentIds: ['s1'] })
    d.students.s1 = { id: 's1', grade: 2, classNo: 3, number: 1, name: '김가나' }
    d.records['g1|career|s1'] = { content: '진로 탐색함.', memo: '', status: 'draft', updatedAt: '' }
    expect(parseBackup(serializeBackup(d))).toEqual(d)
  })
  it('다른 JSON 파일은 거부한다', () => {
    expect(() => parseBackup('{"a":1}')).toThrow('백업 파일이 아닙니다')
    expect(() => parseBackup('not json')).toThrow()
  })
  it('EUC-KR CSV도 읽는다', () => {
    // '이름' in EUC-KR
    expect(decodeText(new Uint8Array([0xc0, 0xcc, 0xb8, 0xa7]).buffer)).toBe('이름')
  })
})

describe('countBytes', () => {
  it('한글 3byte, 영문·숫자·공백 1byte', () => {
    expect(countBytes('가')).toBe(3)
    expect(countBytes('a1 ')).toBe(3)
    expect(countBytes('탐구 활동 AI')).toBe(3 * 4 + 2 + 2)
  })
  it('줄바꿈은 2byte (CRLF도 2byte)', () => {
    expect(countBytes('\n')).toBe(2)
    expect(countBytes('가\r\n나')).toBe(8)
  })
  it('글자 수는 줄바꿈을 1자로 센다', () => {
    expect(countChars('가\r\n나')).toBe(3)
  })
  it('500자 한글 = 1500byte', () => {
    expect(countBytes('가'.repeat(500))).toBe(1500)
  })
})

describe('cleanForNeis', () => {
  it('앞뒤·연속 공백을 정리한다', () => {
    expect(cleanForNeis('  탐구  활동함.  \r\n\r\n\r\n다음 줄 ')).toBe('탐구 활동함.\n\n다음 줄')
  })
})

describe('checkText', () => {
  const ids = (text: string) => checkText(text, DEFAULT_RULES).map((i) => i.ruleId)

  it('대학명·어학시험·교외대회를 잡는다', () => {
    expect(ids('한국대학교 교수의 강연을 듣고')).toContain('univ')
    expect(ids('TOEIC 900점을 받음')).toContain('lang-test')
    expect(ids('전국 대회에 참가함')).toContain('award-out')
  })
  it('평범한 문장은 통과', () => {
    expect(ids('모둠 토론에서 근거를 들어 반론을 제시하는 등 논리적 사고력이 돋보임.')).toEqual([])
  })
  it('문체(~다.) 경고와 가명 잔존 오류', () => {
    expect(ids('열심히 참여했다.')).toContain('style')
    expect(ids('학생A는 성실함.')).toContain('alias')
  })
  it('위치 정보를 정확히 돌려준다', () => {
    const [issue] = checkText('저는 토익 공부', DEFAULT_RULES)
    expect(issue.text).toBe('토익')
    expect(issue.start).toBe(3)
  })
  it('잘못된 정규식 규칙은 무시한다', () => {
    const bad = [{ id: 'x', kind: 'regex' as const, pattern: '(', severity: 'error' as const, reason: '', enabled: true }]
    expect(checkText('아무거나', bad)).toEqual([])
  })
})

describe('prompt', () => {
  it('이름(성+이름, 이름만)을 가명으로 바꾼다', () => {
    expect(pseudonymize('홍길동이 발표함. 길동은 성실함.', '홍길동')).toBe('학생A이 발표함. 학생A은 성실함.')
  })
  it('요청문에 실명이 들어가지 않는다', () => {
    const p = buildPrompt({
      purpose: 'draft',
      areaLabel: '진로활동',
      maxChars: 700,
      maxBytes: 2100,
      memo: '김민수가 진로 탐색 보고서를 작성함',
      current: '',
      studentName: '김민수'
    })
    expect(p).not.toContain('김민수')
    expect(p).not.toContain('민수')
    expect(p).toContain('학생A')
    expect(p).toContain('700자')
  })
  it('결과에서 가명 주어를 제거한다', () => {
    expect(stripAlias('학생A는 성실하게 참여함.')).toEqual({ text: '성실하게 참여함.', removed: 1 })
  })
})

describe('roster', () => {
  it('제목 행을 찾아 학생 목록을 만든다', () => {
    const rows = [['2026 명단'], ['학년', '반', '번호', '이름'], ['2', '3', '1', '김가나'], ['2', '3', '2', '이다라'], ['', '', '', '']]
    const res = parseRoster(rows)
    expect(res.error).toBeUndefined()
    expect(res.students).toEqual([
      { grade: 2, classNo: 3, number: 1, name: '김가나' },
      { grade: 2, classNo: 3, number: 2, name: '이다라' }
    ])
  })
  it('학번(5자리)으로 학년·반·번호를 채운다', () => {
    const res = parseRoster([['학번', '성명'], ['20315', '박마바']])
    expect(res.students[0]).toEqual({ grade: 2, classNo: 3, number: 15, name: '박마바' })
  })
  it('제목 행이 없으면 오류', () => {
    expect(parseRoster([['1', '김가나']]).error).toBeDefined()
  })
  it('CSV 따옴표·줄바꿈 처리', () => {
    expect(parseCsv('﻿번호,이름\r\n1,"김, 가나"\n2,"이""다"""')).toEqual([
      ['번호', '이름'],
      ['1', '김, 가나'],
      ['2', '이"다"']
    ])
  })
})
