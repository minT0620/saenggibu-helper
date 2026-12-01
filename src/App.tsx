import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AREA_LABEL, GROUP_AREAS, GROUP_TYPE_LABEL, recordKey } from './shared/areas'
import { cleanForNeis, countBytes, countChars } from './shared/bytes'
import { checkText } from './shared/rules'
import type { AppData, Area, Group, RecordEntry } from './shared/types'
import { Editor } from './Editor'
import { compareStudents } from './format'
import { GroupManager } from './GroupManager'
import { decodeText, downloadBackup, exportExcel, parseBackup, pickFile } from './platform/files'
import { useAppData } from './useAppData'

export default function App() {
  const { data, update, saveState, loadError, dismissLoadError } = useAppData()
  if (!data) return <div className="loading">불러오는 중…</div>
  return (
    <Workspace
      data={data}
      update={update}
      saveState={saveState}
      loadError={loadError}
      dismissLoadError={dismissLoadError}
    />
  )
}

interface WorkspaceProps {
  data: AppData
  update: (fn: (d: AppData) => AppData) => void
  saveState: 'saved' | 'pending' | 'error'
  loadError: string | null
  dismissLoadError: () => void
}

function Workspace({ data, update, saveState, loadError, dismissLoadError }: WorkspaceProps) {
  const [groupId, setGroupId] = useState<string | null>(data.groups[0]?.id ?? null)
  const [areaSel, setAreaSel] = useState<Area | null>(null)
  const [studentId, setStudentId] = useState<string | null>(null)
  const [manage, setManage] = useState<null | 'new' | string>(data.groups.length ? null : 'new')
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const notify = useCallback((msg: string) => {
    setToast(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 3500)
  }, [])

  const group = data.groups.find((g) => g.id === groupId) ?? data.groups[0]
  const areas = group ? GROUP_AREAS[group.type] : []
  const area = areaSel && areas.includes(areaSel) ? areaSel : areas[0]
  const students = useMemo(
    () => (group ? group.studentIds.map((id) => data.students[id]).filter(Boolean).sort(compareStudents) : []),
    [group, data.students]
  )
  const student = students.find((s) => s.id === studentId) ?? students[0]

  useEffect(() => {
    if (student && student.id !== studentId) setStudentId(student.id)
  }, [student, studentId])

  const getRecord = (sid: string): RecordEntry | undefined =>
    group && area ? data.records[recordKey(group.id, area, sid)] : undefined

  const patchRecord = (patch: Partial<RecordEntry>) => {
    if (!group || !area || !student) return
    const key = recordKey(group.id, area, student.id)
    update((d) => {
      const prev: RecordEntry = d.records[key] ?? { content: '', memo: '', status: 'draft', updatedAt: '' }
      return {
        ...d,
        records: { ...d.records, [key]: { ...prev, ...patch, updatedAt: new Date().toISOString() } }
      }
    })
  }

  const move = (delta: number) => {
    if (!student) return
    const i = students.findIndex((s) => s.id === student.id)
    const next = students[i + delta]
    if (next) setStudentId(next.id)
    else notify(delta > 0 ? '마지막 학생입니다.' : '첫 번째 학생입니다.')
  }

  const exportGroup = async (g: Group) => {
    const limits = data.settings.areaLimits
    const rows: (string | number)[][] = []
    const members = g.studentIds.map((id) => data.students[id]).filter(Boolean).sort(compareStudents)
    for (const a of GROUP_AREAS[g.type]) {
      for (const s of members) {
        const rec = data.records[recordKey(g.id, a, s.id)]
        const content = cleanForNeis(rec?.content ?? '')
        const errors = checkText(content, data.settings.rules).filter((i) => i.severity === 'error')
        rows.push([
          s.grade || '',
          s.classNo || '',
          s.number,
          s.name,
          AREA_LABEL[a],
          content,
          countChars(content),
          countBytes(content),
          limits[a].bytes,
          !content ? '미작성' : rec?.status === 'done' ? '검토 완료' : '초안',
          errors.map((e) => e.text).join(', ')
        ])
      }
    }
    try {
      await exportExcel({
        filename: `${data.schoolYear}-${data.semester}학기 ${g.name}`,
        sheetName: g.name,
        headers: ['학년', '반', '번호', '이름', '영역', '내용', '글자수', '바이트', '제한(byte)', '상태', '금지어'],
        rows,
        widths: [6, 6, 6, 10, 18, 80, 8, 8, 10, 10, 20]
      })
      notify('엑셀 파일을 내려받았습니다. (다운로드 폴더 확인)')
    } catch (err) {
      notify(`엑셀로 내보내지 못했습니다: ${(err as Error).message}`)
    }
  }

  const saveBackup = () => {
    let stamped: AppData | null = null
    update((d) => (stamped = { ...d, lastBackupAt: new Date().toISOString() }))
    if (stamped) downloadBackup(stamped)
    notify('백업 파일을 내려받았습니다. USB나 개인 드라이브 등 안전한 곳에 보관하세요.')
  }

  const restoreBackup = async () => {
    const file = await pickFile('.json,application/json')
    if (!file) return
    try {
      const restored = parseBackup(decodeText(await file.arrayBuffer()))
      const count = Object.values(restored.records).filter((r) => r.content.trim()).length
      if (
        !confirm(
          `이 백업에는 그룹 ${restored.groups.length}개, 작성된 특기사항 ${count}건이 있습니다.\n` +
            '지금 이 브라우저에 있는 내용은 모두 백업 내용으로 바뀝니다. 계속할까요?'
        )
      )
        return
      update(() => restored)
      setGroupId(restored.groups[0]?.id ?? null)
      setStudentId(null)
      notify('백업에서 복원했습니다.')
    } catch (err) {
      notify((err as Error).message)
    }
  }

  const hasContent = Object.values(data.records).some((r) => r.content.trim())
  const backupStale =
    hasContent && (!data.lastBackupAt || Date.now() - Date.parse(data.lastBackupAt) > 7 * 24 * 3600 * 1000)

  const progress = (g: Group) => {
    const total = g.studentIds.length * GROUP_AREAS[g.type].length
    let done = 0
    for (const a of GROUP_AREAS[g.type])
      for (const id of g.studentIds) if (data.records[recordKey(g.id, a, id)]?.status === 'done') done++
    return { done, total }
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">생기부 작성 도우미</div>
        <div className="muted">
          {data.schoolYear}학년도 {data.semester}학기
        </div>
        <span className="spacer" />
        <span className={`save ${saveState}`}>
          {saveState === 'saved' ? '저장됨' : saveState === 'pending' ? '저장 중…' : '저장 실패!'}
        </span>
        <button className="small" onClick={saveBackup} title="모든 데이터를 파일 하나로 내려받습니다">
          백업 파일 저장
        </button>
        <button className="small" onClick={restoreBackup}>
          백업 불러오기
        </button>
      </header>

      {backupStale && (
        <div className="banner">
          {data.lastBackupAt
            ? '마지막 백업 후 일주일이 지났습니다. '
            : '데이터는 이 브라우저 안에만 저장되어, 브라우저 기록을 지우면 사라질 수 있습니다. '}
          <button className="link" onClick={saveBackup}>
            지금 백업 파일 저장
          </button>
        </div>
      )}

      {loadError && (
        <div className="banner">
          {loadError}
          <button className="link" onClick={dismissLoadError}>
            닫기
          </button>
        </div>
      )}

      <div className="body">
        <nav className="sidebar">
          <div className="side-head">
            <span>내 그룹</span>
            <button className="small" onClick={() => setManage('new')}>
              + 새 그룹
            </button>
          </div>
          {data.groups.map((g) => {
            const pr = progress(g)
            return (
              <div
                key={g.id}
                className={`group-item ${g.id === group?.id ? 'on' : ''}`}
                onClick={() => {
                  setGroupId(g.id)
                  setStudentId(null)
                }}
              >
                <div>
                  <span className="tag">{GROUP_TYPE_LABEL[g.type]}</span> {g.name}
                </div>
                <div className="muted small-text">
                  검토 완료 {pr.done}/{pr.total}
                </div>
              </div>
            )
          })}

          {group && (
            <div className="group-tools">
              <button className="small" onClick={() => setManage(group.id)}>
                명단 관리
              </button>
              <button className="small" onClick={() => exportGroup(group)}>
                엑셀로 내보내기
              </button>
            </div>
          )}
        </nav>

        {group && (
          <div className="students">
            {areas.length > 1 && (
              <div className="area-tabs">
                {areas.map((a) => (
                  <button key={a} className={a === area ? 'on' : ''} onClick={() => setAreaSel(a)}>
                    {AREA_LABEL[a].replace(' 및 종합의견', '')}
                  </button>
                ))}
              </div>
            )}
            <div className="student-list">
              {students.length === 0 && (
                <div className="muted pad">
                  학생이 없습니다.
                  <br />
                  <button className="link" onClick={() => setManage(group.id)}>
                    명단 추가하기
                  </button>
                </div>
              )}
              {students.map((s) => {
                const rec = getRecord(s.id)
                const content = rec?.content ?? ''
                const bytes = countBytes(content)
                const limit = data.settings.areaLimits[area].bytes
                const st = !content.trim() ? 'empty' : rec?.status ?? 'draft'
                const hasError = content && checkText(content, data.settings.rules).some((i) => i.severity === 'error')
                return (
                  <div
                    key={s.id}
                    className={`student ${s.id === student?.id ? 'on' : ''}`}
                    onClick={() => setStudentId(s.id)}
                  >
                    <span className={`dot ${st}`} title={st === 'done' ? '검토 완료' : st === 'draft' ? '초안' : '미작성'} />
                    <span className="num">{s.number}</span>
                    <span className="name">{s.name}</span>
                    {hasError && <span className="warn-mark" title="기재 금지 항목 있음">!</span>}
                    <span className={`bytes ${bytes > limit ? 'over' : ''}`}>{bytes ? bytes : ''}</span>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <main className="main">
          {!group && (
            <div className="start-empty">
              <h2>시작하기</h2>
              <p>담임 반, 담당 과목, 동아리를 그룹으로 만들고 학생 명단을 넣으세요.</p>
              <button className="primary" onClick={() => setManage('new')}>
                + 새 그룹 만들기
              </button>
            </div>
          )}
          {group && area && student && (
            <Editor
              group={group}
              area={area}
              student={student}
              record={getRecord(student.id)}
              limit={data.settings.areaLimits[area]}
              rules={data.settings.rules}
              onContent={(content) => {
                const prev = getRecord(student.id)
                patchRecord({ content, status: prev?.status === 'done' && prev.content !== content ? 'draft' : prev?.status ?? 'draft' })
              }}
              onMemo={(memo) => patchRecord({ memo })}
              onDone={(done) => patchRecord({ status: done ? 'done' : 'draft' })}
              onPrev={() => move(-1)}
              onNext={() => move(1)}
              notify={notify}
            />
          )}
        </main>
      </div>

      {manage && (
        <GroupManager
          data={data}
          groupId={manage === 'new' ? null : manage}
          update={update}
          onClose={() => setManage(null)}
          onCreated={(id) => {
            setGroupId(id)
            setStudentId(null)
            setManage(id)
          }}
          onDeleted={() => {
            setGroupId(null)
            setManage(null)
          }}
          notify={notify}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
