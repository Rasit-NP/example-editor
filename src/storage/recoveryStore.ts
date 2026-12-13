import type { OpenedFile } from './documentFile'

/** 파일에 저장하지 않은 문서를 되찾기 위해 남겨 둔 것. 파일보다 우선하지 않는다. */
export interface RecoveryCopy {
  /** 문서 파일에 쓰는 것과 같은 형식의 글 */
  text: string
  /** 문서를 쓰던 파일. 한 번도 저장하지 않은 새 문서면 null이다. */
  file: Readonly<OpenedFile> | null
  /** 복구본을 남긴 때 */
  keptAt: Date
}

/** 복구본을 id마다 하나씩 담아 두는 곳. 모든 탭이 함께 쓴다. 실패하면 오류를 던진다. */
export interface RecoveryRecords {
  ids: () => Promise<string[]>
  read: (id: string) => Promise<unknown>
  /** 통째로 바꾼다. 실패하면 원래 있던 것이 남아 있어야 한다. */
  write: (id: string, copy: RecoveryCopy) => Promise<void>
  remove: (id: string) => Promise<void>
}

/** 어느 탭이 어느 복구본을 쓰고 있는지 가리는 잠금. 탭이 어떻게 꺼지든 그 탭의 잠금은 풀려야 한다. */
export interface TabLocks {
  /** 잠금을 얻으면 푸는 함수를, 다른 탭이 쥐고 있으면 null을 돌려준다. */
  acquire: (id: string) => Promise<(() => void) | null>
  heldIds: () => Promise<ReadonlySet<string>>
}

/** 이 탭이 맡은 복구본의 자리. 맡고 있는 동안에는 다른 탭이 읽거나 지우지 않는다. */
export interface RecoverySlot {
  readonly id: string
  write: (copy: RecoveryCopy) => Promise<void>
  clear: () => Promise<void>
  /** 복구본을 그대로 두고 손을 뗀다. */
  release: () => void
}

export interface RecoveryStore {
  /** 이 탭의 복구본을 남길 빈 자리를 만든다. */
  create: () => Promise<RecoverySlot>
  /**
   * 꺼진 탭이 남긴 복구본 가운데 가장 나중에 남긴 것을 맡는다. 없으면 null이다.
   * `skipped`에 있는 것은 건너뛴다.
   */
  claim: (skipped: ReadonlySet<string>) => Promise<{ slot: RecoverySlot; copy: RecoveryCopy } | null>
  /** 꺼진 탭이 남긴 복구본의 개수. `skipped`에 있는 것은 세지 않는다. */
  countAbandoned: (skipped: ReadonlySet<string>) => Promise<number>
}

/** 꺼지는 중인 탭의 잠금이 풀리기를 기다리는 시간(ms) */
const RELEASE_DELAY = 500

export function createRecoveryStore(
  records: RecoveryRecords,
  locks: TabLocks,
  releaseDelay = RELEASE_DELAY,
): RecoveryStore {
  const toSlot = (id: string, release: () => void): RecoverySlot => ({
    id,
    write: (copy) => records.write(id, copy),
    clear: () => records.remove(id),
    release,
  })

  /** 읽을 수 없는 복구본은 지우지 않고 없는 것으로 본다. 하나 때문에 나머지를 되찾지 못하면 안 된다. */
  const read = async (id: string): Promise<RecoveryCopy | null> => {
    try {
      const value = await records.read(id)
      if (value === undefined) return null
      if (isRecoveryCopy(value)) return value
      throw new Error('복구본의 형식이 다릅니다.')
    } catch (error) {
      console.error(`복구본 ${id}을(를) 읽지 못했습니다.`, error)
      return null
    }
  }

  const readAll = async (skipped: ReadonlySet<string>) => {
    const found: { id: string; copy: RecoveryCopy }[] = []
    for (const id of await records.ids()) {
      const copy = skipped.has(id) ? null : await read(id)
      if (copy) found.push({ id, copy })
    }
    return found.sort((a, b) => b.copy.keptAt.getTime() - a.copy.keptAt.getTime())
  }

  return {
    create: async () => {
      const id = crypto.randomUUID()
      // 잠금을 얻기 전에 복구본을 남기면 다른 탭이 꺼진 탭의 것으로 본다.
      const release = await locks.acquire(id)
      if (!release) throw new Error('복구본의 자리를 만들지 못했습니다.')
      return toSlot(id, release)
    },

    claim: async (skipped) => {
      for (let isRetry = false; ; isRetry = true) {
        const found = await readAll(skipped)
        for (const { id } of found) {
          const release = await locks.acquire(id)
          if (!release) continue
          // 잠금을 얻기 전에 다른 탭이 복구해서 저장했을 수 있으므로 다시 읽는다.
          const copy = await read(id)
          if (copy) return { slot: toSlot(id, release), copy }
          release()
        }
        // 새로 고치거나 닫자마자 다시 열면 이전 탭의 잠금이 아직 풀리지 않았을 수 있다.
        if (isRetry || found.length === 0) return null
        await new Promise((resolve) => setTimeout(resolve, releaseDelay))
      }
    },

    countAbandoned: async (skipped) => {
      const found = await readAll(skipped)
      const held = await locks.heldIds()
      return found.filter(({ id }) => !held.has(id)).length
    },
  }
}

function isRecoveryCopy(value: unknown): value is RecoveryCopy {
  const { text, file, keptAt } = (value ?? {}) as Partial<Record<keyof RecoveryCopy, unknown>>
  return typeof text === 'string' && keptAt instanceof Date && (file === null || isOpenedFile(file))
}

function isOpenedFile(value: unknown): value is OpenedFile {
  const { ref, text, savedAt } = (value ?? {}) as Partial<OpenedFile>
  const isText = text === null || typeof text === 'string'
  return typeof ref?.name === 'string' && isText && savedAt instanceof Date
}
