import { useCallback, useEffect, useRef, useState } from 'react'
import { loadData, requestPersistentStorage, saveData } from './platform/storage'
import { createDefaultData, normalizeData } from './shared/defaults'
import type { AppData } from './shared/types'

export type SaveState = 'saved' | 'pending' | 'error'

/** 전체 데이터를 메모리에 두고, 바뀌면 0.4초 뒤 브라우저 저장소(IndexedDB)에 저장한다 */
export function useAppData() {
  const [data, setData] = useState<AppData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const dataRef = useRef<AppData | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const pending = useRef(false)

  useEffect(() => {
    requestPersistentStorage()
    loadData()
      .then((res) => {
        let d: AppData
        try {
          d = res.data ? normalizeData(JSON.parse(res.data)) : createDefaultData()
        } catch {
          d = createDefaultData()
        }
        if (res.error) setLoadError(res.error)
        dataRef.current = d
        setData(d)
      })
      .catch((err) => {
        setLoadError(`브라우저 저장소를 열 수 없습니다: ${(err as Error).message}. 시크릿 창에서는 사용할 수 없습니다.`)
        dataRef.current = createDefaultData()
        setData(dataRef.current)
      })
  }, [])

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current)
    if (!dataRef.current || !pending.current) return
    pending.current = false
    try {
      await saveData(JSON.stringify(dataRef.current))
      if (!pending.current) setSaveState('saved')
    } catch {
      pending.current = true
      setSaveState('error')
    }
  }, [])

  const update = useCallback(
    (fn: (d: AppData) => AppData) => {
      if (!dataRef.current) return
      const next = fn(dataRef.current)
      dataRef.current = next
      setData(next)
      pending.current = true
      setSaveState('pending')
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(flush, 400)
    },
    [flush]
  )

  // 탭을 닫거나 다른 탭으로 갈 때 즉시 저장, 저장 전 닫으려 하면 경고
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pending.current) {
        flush()
        e.preventDefault()
      }
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [flush])

  return { data, update, saveState, loadError, dismissLoadError: () => setLoadError(null) }
}
