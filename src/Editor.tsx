import { useEffect, useMemo, useRef, useState } from 'react'
import { AREA_LABEL } from './shared/areas'
import { cleanForNeis, countBytes, countChars } from './shared/bytes'
import {
  buildPrompt,
  DEFAULT_ALIAS,
  PROMPT_PURPOSE_LABEL,
  stripAlias,
  type PromptPurpose
} from './shared/prompt'
import { checkText } from './shared/rules'
import type { Area, AreaLimit, Group, RecordEntry, Rule, Student } from './shared/types'
import { HighlightTextarea } from './HighlightTextarea'
import { copyText } from './platform/clipboard'
import { studentLabel } from './format'

interface Props {
  group: Group
  area: Area
  student: Student
  record: RecordEntry | undefined
  limit: AreaLimit
  rules: Rule[]
  onContent: (content: string) => void
  onMemo: (memo: string) => void
  onDone: (done: boolean) => void
  onPrev: () => void
  onNext: () => void
  notify: (msg: string) => void
}

export function Editor(p: Props) {
  const content = p.record?.content ?? ''
  const memo = p.record?.memo ?? ''
  const status = !content.trim() ? 'empty' : (p.record?.status ?? 'draft')
  const textRef = useRef<HTMLTextAreaElement>(null)
  const [pasted, setPasted] = useState('')
  const [undo, setUndo] = useState<string | null>(null)

  // 학생/영역이 바뀌면 붙여넣기 칸 초기화
  useEffect(() => {
    setPasted('')
    setUndo(null)
  }, [p.student.id, p.area, p.group.id])

  const issues = useMemo(() => checkText(content, p.rules), [content, p.rules])
  const bytes = countBytes(content)
  const chars = countChars(content)
  const over = bytes > p.limit.bytes
  const errors = issues.filter((i) => i.severity === 'error').length

  const context =
    p.group.type === 'subject' ? `과목: ${p.group.name}` : p.group.type === 'club' ? `동아리: ${p.group.name}` : undefined

  const copyPrompt = async (purpose: PromptPurpose) => {
    if (purpose === 'draft' && !memo.trim()) {
      p.notify('먼저 오른쪽 관찰 메모를 적어 주세요.')
      return
    }
    if (purpose !== 'draft' && !content.trim()) {
      p.notify('다듬을 본문이 없습니다.')
      return
    }
    const text = buildPrompt({
      purpose,
      areaLabel: AREA_LABEL[p.area],
      context,
      maxChars: p.limit.chars,
      maxBytes: p.limit.bytes,
      memo,
      current: content,
      studentName: p.student.name
    })
    await copyText(text)
    p.notify(`${PROMPT_PURPOSE_LABEL[purpose]}을 복사했습니다. AI 채팅에 붙여넣으세요. (이름은 '${DEFAULT_ALIAS}'로 바뀜)`)
  }

  const applyPasted = () => {
    const { text, removed } = stripAlias(cleanForNeis(pasted))
    if (!text) return
    setUndo(content)
    p.onContent(text)
    setPasted('')
    p.notify(removed ? `본문에 적용했습니다. 가명 주어 ${removed}곳을 지웠으니 문장을 확인하세요.` : '본문에 적용했습니다.')
  }

  const copyForNeis = async () => {
    await copyText(cleanForNeis(content))
    p.notify(errors ? `복사했습니다. 단, 기재 금지 항목 ${errors}건이 남아 있습니다!` : 'NEIS 붙여넣기용으로 복사했습니다.')
  }

  const focusIssue = (start: number, end: number) => {
    const el = textRef.current
    if (!el) return
    el.focus()
    el.setSelectionRange(start, end)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.altKey && e.key === 'ArrowDown') {
      e.preventDefault()
      p.onNext()
    } else if (e.altKey && e.key === 'ArrowUp') {
      e.preventDefault()
      p.onPrev()
    } else if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault()
      if (content.trim()) p.onDone(true)
      p.onNext()
    }
  }

  return (
    <div className="editor">
      <section className="editor-main">
        <header className="editor-head">
          <div>
            <div className="editor-title">{studentLabel(p.student)}</div>
            <div className="editor-sub">
              {p.group.name} · {AREA_LABEL[p.area]}
            </div>
          </div>
          <div className="nav-buttons">
            <button onClick={p.onPrev} title="이전 학생 (Alt+↑)">
              ◀ 이전
            </button>
            <button onClick={p.onNext} title="다음 학생 (Alt+↓)">
              다음 ▶
            </button>
          </div>
        </header>

        <HighlightTextarea
          ref={textRef}
          value={content}
          issues={issues}
          onChange={p.onContent}
          onKeyDown={onKeyDown}
          placeholder="특기사항을 입력하세요. 오른쪽 'AI 요청문 복사'로 초안을 받아 붙여넣을 수도 있습니다."
        />

        <div className="editor-bar">
          <div className={`counter ${over ? 'over' : bytes > p.limit.bytes * 0.9 ? 'near' : ''}`}>
            <strong>{bytes.toLocaleString()}</strong> / {p.limit.bytes.toLocaleString()} byte
            <span className="muted">
              {' '}
              ({chars.toLocaleString()} / {p.limit.chars.toLocaleString()}자)
            </span>
            {over && <span className="badge error">초과 {(bytes - p.limit.bytes).toLocaleString()}byte</span>}
          </div>
          <div className="actions">
            {undo !== null && (
              <button
                onClick={() => {
                  p.onContent(undo)
                  setUndo(null)
                }}
              >
                적용 되돌리기
              </button>
            )}
            <button onClick={copyForNeis} disabled={!content.trim()}>
              NEIS용 복사
            </button>
            <button
              className={status === 'done' ? 'primary on' : 'primary'}
              disabled={status === 'empty'}
              onClick={() => p.onDone(status !== 'done')}
              title="Ctrl+Enter: 검토 완료 후 다음 학생"
            >
              {status === 'done' ? '✓ 검토 완료' : '검토 완료로 표시'}
            </button>
          </div>
        </div>

        <div className="issues">
          {issues.length === 0 ? (
            <div className="muted">기재 금지·주의 항목이 발견되지 않았습니다.</div>
          ) : (
            issues.map((i, idx) => (
              <button key={idx} className={`issue ${i.severity}`} onClick={() => focusIssue(i.start, i.end)}>
                <span className="issue-word">{i.text}</span>
                <span>{i.reason}</span>
              </button>
            ))
          )}
        </div>
      </section>

      <aside className="editor-side">
        <h3>관찰 메모</h3>
        <p className="hint">
          활동 내용·역할·관찰한 모습을 짧게 적어 두세요. 요청문으로 복사할 때 이름은 '{DEFAULT_ALIAS}'로 자동 변경됩니다.
        </p>
        <textarea
          className="memo"
          value={memo}
          onChange={(e) => p.onMemo(e.target.value)}
          placeholder="예) 11/3 기후 토론에서 반대 측 논거를 통계 자료로 반박. 모둠 자료 정리 담당."
        />

        <h3>AI 요청문 복사</h3>
        <div className="prompt-buttons">
          {(Object.keys(PROMPT_PURPOSE_LABEL) as PromptPurpose[]).map((k) => (
            <button key={k} onClick={() => copyPrompt(k)}>
              {PROMPT_PURPOSE_LABEL[k]}
            </button>
          ))}
        </div>

        <h3>AI 결과 붙여넣기</h3>
        <textarea
          className="pasted"
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          placeholder="AI가 답한 문장을 여기에 붙여넣고 '본문에 적용'을 누르세요."
        />
        <button className="primary" disabled={!pasted.trim()} onClick={applyPasted}>
          본문에 적용 (교체)
        </button>
      </aside>
    </div>
  )
}
