/**
 * 브라우저 안(IndexedDB)에 데이터를 저장한다. 서버로는 아무것도 보내지 않는다.
 * - 'data'           : 현재 데이터
 * - 'snapshot-날짜'  : 하루 한 번 자동 스냅샷 (최근 7일 보관)
 */
const DB_NAME = 'saenggibu-helper'
const STORE = 'kv'
const KEY = 'data'
const SNAPSHOT_PREFIX = 'snapshot-'
const SNAPSHOT_KEEP = 7

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function store(mode: IDBTransactionMode) {
  const db = await openDb()
  return db.transaction(STORE, mode).objectStore(STORE)
}

export interface LoadResult {
  data: string | null
  error?: string
}

export async function loadData(): Promise<LoadResult> {
  const s = await store('readonly')
  const data = (await wrap(s.get(KEY))) as string | undefined
  if (data == null) return { data: null }
  try {
    JSON.parse(data)
    return { data }
  } catch {
    const snap = await latestSnapshot()
    return {
      data: snap,
      error: snap
        ? '저장된 데이터가 손상되어 가장 최근 자동 스냅샷으로 복구했습니다. 오늘 작성한 내용을 확인하세요.'
        : '저장된 데이터가 손상되었습니다. 백업 파일이 있다면 [백업 불러오기]로 복원하세요.'
    }
  }
}

export async function saveData(json: string): Promise<void> {
  JSON.parse(json) // 잘못된 데이터는 저장하지 않음
  const today = new Date().toISOString().slice(0, 10)
  const s = await store('readwrite')
  s.put(json, KEY)
  const keys = (await wrap(s.getAllKeys())) as string[]
  const snaps = keys.filter((k) => k.startsWith(SNAPSHOT_PREFIX)).sort()
  if (!snaps.includes(SNAPSHOT_PREFIX + today)) {
    s.put(json, SNAPSHOT_PREFIX + today)
    snaps.push(SNAPSHOT_PREFIX + today)
  }
  for (const old of snaps.slice(0, Math.max(0, snaps.length - SNAPSHOT_KEEP))) s.delete(old)
  await new Promise<void>((resolve, reject) => {
    s.transaction.oncomplete = () => resolve()
    s.transaction.onerror = () => reject(s.transaction.error)
    s.transaction.onabort = () => reject(s.transaction.error)
  })
}

async function latestSnapshot(): Promise<string | null> {
  const s = await store('readonly')
  const keys = ((await wrap(s.getAllKeys())) as string[]).filter((k) => k.startsWith(SNAPSHOT_PREFIX)).sort().reverse()
  for (const k of keys) {
    const v = (await wrap((await store('readonly')).get(k))) as string
    try {
      JSON.parse(v)
      return v
    } catch {
      /* 다음 스냅샷 시도 */
    }
  }
  return null
}

/** 브라우저가 저장 공간 부족 시 데이터를 임의로 지우지 않도록 요청 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
