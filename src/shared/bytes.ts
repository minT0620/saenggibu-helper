/**
 * NEIS 방식 바이트 계산.
 * - 영문·숫자·공백 1byte, 한글 3byte (UTF-8 기준)
 * - 줄바꿈(Enter) 2byte
 */
export function countBytes(text: string): number {
  let bytes = 0
  for (const ch of normalizeNewlines(text)) {
    const c = ch.codePointAt(0)!
    if (c === 0x0a) bytes += 2
    else if (c < 0x80) bytes += 1
    else if (c < 0x800) bytes += 2
    else if (c < 0x10000) bytes += 3
    else bytes += 4
  }
  return bytes
}

/** 공백·줄바꿈 포함 글자 수 */
export function countChars(text: string): number {
  return [...normalizeNewlines(text)].length
}

export function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, '\n')
}

/** NEIS 붙여넣기용 정리: 앞뒤 공백 제거, 줄 끝 공백 제거, 연속 공백 하나로 */
export function cleanForNeis(text: string): string {
  return normalizeNewlines(text)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
