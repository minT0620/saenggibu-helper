import { useState } from 'react'
import { GROUP_TYPE_LABEL } from './shared/areas'
import type { AppData, Group, GroupType, NewStudent } from './shared/types'
import { compareStudents } from './format'
import { downloadRosterTemplate, pickFile, readRoster, ROSTER_TEMPLATE_FILENAME } from './platform/files'

interface Props {
  data: AppData
  /** null이면 새 그룹 만들기 */
  groupId: string | null
  update: (fn: (d: AppData) => AppData) => void
  onClose: () => void
  onCreated: (id: string) => void
  onDeleted: () => void
  notify: (msg: string) => void
}

/** 학생들을 그룹에 추가 (같은 학년·반·번호·이름 학생은 재사용) */
export function addStudentsToGroup(d: AppData, groupId: string, list: NewStudent[]): { data: AppData; added: number } {
  const students = { ...d.students }
  const all = Object.values(students)
  const group = d.groups.find((g) => g.id === groupId)!
  const ids = [...group.studentIds]
  let added = 0
  for (const s of list) {
    let existing = all.find(
      (x) => x.grade === s.grade && x.classNo === s.classNo && x.number === s.number && x.name === s.name
    )
    if (!existing) {
      existing = { ...s, id: crypto.randomUUID() }
      students[existing.id] = existing
      all.push(existing)
    }
    if (!ids.includes(existing.id)) {
      ids.push(existing.id)
      added++
    }
  }
  return {
    data: { ...d, students, groups: d.groups.map((g) => (g.id === groupId ? { ...g, studentIds: ids } : g)) },
    added
  }
}

export function GroupManager(p: Props) {
  const group = p.groupId ? p.data.groups.find((g) => g.id === p.groupId) : undefined
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="modal">
        {group ? <EditGroup {...p} group={group} /> : <NewGroup {...p} />}
      </div>
    </div>
  )
}

function NewGroup(p: Props) {
  const [type, setType] = useState<GroupType>('homeroom')
  const [name, setName] = useState('')
  const placeholder = type === 'homeroom' ? '예) 2학년 3반' : type === 'subject' ? '예) 통합과학' : '예) 과학탐구반'

  const create = () => {
    if (!name.trim()) return
    const g: Group = { id: crypto.randomUUID(), type, name: name.trim(), studentIds: [] }
    p.update((d) => ({ ...d, groups: [...d.groups, g] }))
    p.onCreated(g.id)
  }

  return (
    <>
      <h2>새 그룹 만들기</h2>
      <p className="hint">담임 반은 자율·자치/진로/행동특성, 교과는 세특, 동아리는 동아리활동을 작성합니다.</p>
      <div className="type-pick">
        {(Object.keys(GROUP_TYPE_LABEL) as GroupType[]).map((t) => (
          <label key={t} className={type === t ? 'on' : ''}>
            <input type="radio" checked={type === t} onChange={() => setType(t)} />
            {GROUP_TYPE_LABEL[t]}
          </label>
        ))}
      </div>
      <input
        autoFocus
        className="wide"
        value={name}
        placeholder={placeholder}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && create()}
      />
      <div className="modal-actions">
        <button onClick={p.onClose}>취소</button>
        <button className="primary" disabled={!name.trim()} onClick={create}>
          만들기
        </button>
      </div>
    </>
  )
}

function EditGroup(p: Props & { group: Group }) {
  const { group } = p
  const [name, setName] = useState(group.name)
  const [row, setRow] = useState({ grade: '', classNo: '', number: '', name: '' })
  const members = group.studentIds
    .map((id) => p.data.students[id])
    .filter(Boolean)
    .sort(compareStudents)

  const rename = () => {
    if (name.trim() && name.trim() !== group.name)
      p.update((d) => ({ ...d, groups: d.groups.map((g) => (g.id === group.id ? { ...g, name: name.trim() } : g)) }))
  }

  const addOne = () => {
    const s: NewStudent = {
      grade: parseInt(row.grade) || 0,
      classNo: parseInt(row.classNo) || 0,
      number: parseInt(row.number) || 0,
      name: row.name.trim()
    }
    if (!s.name || !s.number) {
      p.notify('번호와 이름은 꼭 입력해야 합니다.')
      return
    }
    p.update((d) => addStudentsToGroup(d, group.id, [s]).data)
    setRow({ ...row, number: String(s.number + 1), name: '' })
  }

  const importFile = async () => {
    const file = await pickFile('.xlsx,.csv')
    if (!file) return
    const res = await readRoster(file)
    if (res.error) {
      p.notify(res.error)
      return
    }
    let added = 0
    p.update((d) => {
      const r = addStudentsToGroup(d, group.id, res.students)
      added = r.added
      return r.data
    })
    p.notify(`${res.students.length}명 중 ${added}명을 추가했습니다.`)
  }

  const downloadTemplate = async () => {
    try {
      await downloadRosterTemplate()
      p.notify(`'${ROSTER_TEMPLATE_FILENAME}'을 내려받았습니다. 예시 학생을 지우고 실제 명단을 입력한 뒤 가져오세요.`)
    } catch (err) {
      p.notify(`예시 파일을 만들지 못했습니다: ${(err as Error).message}`)
    }
  }

  const remove = (id: string) =>
    p.update((d) => ({
      ...d,
      groups: d.groups.map((g) => (g.id === group.id ? { ...g, studentIds: g.studentIds.filter((x) => x !== id) } : g))
    }))

  const deleteGroup = () => {
    if (!confirm(`'${group.name}' 그룹과 이 그룹에서 작성한 모든 특기사항을 삭제합니다. 되돌릴 수 없습니다. 계속할까요?`)) return
    p.update((d) => ({
      ...d,
      groups: d.groups.filter((g) => g.id !== group.id),
      records: Object.fromEntries(Object.entries(d.records).filter(([k]) => !k.startsWith(group.id + '|')))
    }))
    p.onDeleted()
  }

  return (
    <>
      <h2>
        {GROUP_TYPE_LABEL[group.type]} 관리 <span className="muted">· {members.length}명</span>
      </h2>
      <div className="row">
        <input className="wide" value={name} onChange={(e) => setName(e.target.value)} onBlur={rename} />
      </div>

      <div className="row">
        <button className="primary" onClick={importFile}>
          엑셀/CSV에서 명단 가져오기
        </button>
        <span className="hint">
          첫 줄에 '학년, 반, 번호, 이름' (또는 '학번, 이름') 제목이 있어야 합니다.{' '}
          <button className="link" onClick={downloadTemplate}>
            예시 엑셀 파일 받기
          </button>
        </span>
      </div>

      <div className="add-row">
        <input placeholder="학년" value={row.grade} onChange={(e) => setRow({ ...row, grade: e.target.value })} />
        <input placeholder="반" value={row.classNo} onChange={(e) => setRow({ ...row, classNo: e.target.value })} />
        <input placeholder="번호" value={row.number} onChange={(e) => setRow({ ...row, number: e.target.value })} />
        <input
          placeholder="이름"
          value={row.name}
          onChange={(e) => setRow({ ...row, name: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && addOne()}
        />
        <button onClick={addOne}>추가</button>
      </div>

      <div className="member-list">
        {members.length === 0 && <div className="muted pad">아직 학생이 없습니다.</div>}
        {members.map((s) => (
          <div key={s.id} className="member">
            <span>
              {s.grade || '-'}학년 {s.classNo || '-'}반 {s.number}번
            </span>
            <strong>{s.name}</strong>
            <button className="link danger" onClick={() => remove(s.id)}>
              빼기
            </button>
          </div>
        ))}
      </div>

      <div className="modal-actions">
        <button className="danger" onClick={deleteGroup}>
          그룹 삭제
        </button>
        <span className="spacer" />
        <button className="primary" onClick={p.onClose}>
          닫기
        </button>
      </div>
    </>
  )
}
