import { forwardRef, useMemo, useRef, type ReactNode } from 'react'
import type { Issue } from './shared/rules'

interface Props {
  value: string
  issues: Issue[]
  onChange: (value: string) => void
  placeholder?: string
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
}

/**
 * 투명한 textarea 뒤에 같은 글꼴의 레이어를 깔아 금지어 구간을 형광 표시한다.
 */
export const HighlightTextarea = forwardRef<HTMLTextAreaElement, Props>(function HighlightTextarea(
  { value, issues, onChange, placeholder, onKeyDown },
  ref
) {
  const backRef = useRef<HTMLDivElement>(null)

  const parts = useMemo(() => {
    const out: ReactNode[] = []
    let pos = 0
    issues.forEach((issue, i) => {
      if (issue.start > pos) out.push(value.slice(pos, issue.start))
      out.push(
        <mark key={i} className={`hl-${issue.severity}`}>
          {value.slice(issue.start, issue.end)}
        </mark>
      )
      pos = issue.end
    })
    out.push(value.slice(pos))
    return out
  }, [value, issues])

  return (
    <div className="hl-wrap">
      <div className="hl-back" ref={backRef} aria-hidden>
        {parts}
        {'\n'}
      </div>
      <textarea
        ref={ref}
        className="hl-input"
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onScroll={(e) => {
          if (backRef.current) backRef.current.scrollTop = e.currentTarget.scrollTop
        }}
      />
    </div>
  )
})
