import { createRecoveryStore, type RecoveryRecords, type TabLocks } from './recoveryStore'

const DATABASE = 'example-editor'
const COPIES = 'recovery-copies'
const LOCK_PREFIX = 'example-editor:recovery:'
/** 브라우저의 저장소가 답하지 않을 때 기다리는 시간(ms). 기다리느라 편집을 막지 않는다. */
const TIMEOUT = 5000

let database: Promise<IDBDatabase> | null = null

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(COPIES)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      // 브라우저의 기록을 지우면 저장소가 닫힌다. 다음에 남길 때 다시 연다.
      db.onclose = () => (database = null)
      // 새 버전의 앱을 연 탭이 저장소의 형식을 바꿀 수 있게 비켜 준다.
      db.onversionchange = () => {
        db.close()
        database = null
      }
      resolve(db)
    }
  })
  return database
}

/** 요청 하나를 처리한다. 실패하면 다음 요청 때 저장소를 다시 연다. */
async function run<Result>(
  mode: IDBTransactionMode,
  request: (copies: IDBObjectStore) => IDBRequest<Result>,
): Promise<Result> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('브라우저의 저장소가 답하지 않습니다.')), TIMEOUT)
  })
  try {
    return await Promise.race([process(mode, request), timeout])
  } catch (error) {
    database?.then((db) => db.close()).catch(() => {})
    database = null
    throw error
  } finally {
    clearTimeout(timer)
  }
}

async function process<Result>(
  mode: IDBTransactionMode,
  request: (copies: IDBObjectStore) => IDBRequest<Result>,
): Promise<Result> {
  const db = await openDatabase()
  // PC가 갑자기 꺼져도 남게, 디스크에 쓴 다음에 끝난 것으로 본다.
  const transaction = db.transaction(COPIES, mode, { durability: 'strict' })
  return new Promise((resolve, reject) => {
    const result = request(transaction.objectStore(COPIES))
    transaction.oncomplete = () => resolve(result.result)
    transaction.onabort = () => reject(transaction.error)
    // 이 탭이 바로 꺼져도 브라우저가 끝까지 쓰게 한다.
    // 읽을 때 부르면 Chrome이 큰 값을 돌려주지 않고 멈춘다.
    if (mode === 'readwrite') transaction.commit()
  })
}

/** 파일 핸들은 IndexedDB에만 그대로 담을 수 있다. */
const browserRecords: RecoveryRecords = {
  ids: async () => (await run('readonly', (copies) => copies.getAllKeys())).map(String),
  read: (id) => run('readonly', (copies) => copies.get(id)),
  write: async (id, copy) => void (await run('readwrite', (copies) => copies.put(copy, id))),
  remove: (id) => run('readwrite', (copies) => copies.delete(id)),
}

/** 탭이 닫히거나 갑자기 꺼지면 브라우저가 그 탭의 잠금을 푼다. */
const browserLocks: TabLocks = {
  acquire: (id) =>
    new Promise((resolve, reject) => {
      navigator.locks
        .request(LOCK_PREFIX + id, { ifAvailable: true }, (lock) => {
          if (!lock) return resolve(null)
          // 이 약속이 끝날 때까지 잠금을 쥐고 있는다.
          return new Promise<void>((release) => resolve(release))
        })
        .catch(reject)
    }),

  heldIds: async () => {
    const { held = [] } = await navigator.locks.query()
    return new Set(held.map(({ name = '' }) => name.slice(LOCK_PREFIX.length)))
  },
}

/** Chrome의 IndexedDB와 Web Locks API에 복구본을 남긴다. */
export const browserRecovery = createRecoveryStore(browserRecords, browserLocks)
