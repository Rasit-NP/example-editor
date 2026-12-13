import {
  createRecoveryStore,
  type RecoveryCopy,
  type RecoveryRecords,
  type RecoveryStore,
} from './recoveryStore'

/** 테스트에서 브라우저의 저장소와 잠금을 대신한다. 탭을 여러 개 띄우고 하나씩 끌 수 있다. */
export class MemoryRecovery implements RecoveryRecords {
  readonly copies = new Map<string, unknown>()
  /** 있으면 저장소의 모든 일이 이 오류로 실패한다. */
  error: Error | null = null
  /** 복구본을 쓰기 직전에 부른다. 그사이에 일어나는 일을 흉내 낸다. */
  beforeWrite: (() => void | Promise<void>) | null = null
  /** 쓴 횟수 */
  writes = 0
  private readonly holders = new Map<string, object>()

  /** 새 탭을 띄운다. `crash`를 부르면 탭이 갑자기 꺼진 것처럼 잠금만 풀린다. */
  openTab(): { store: RecoveryStore; crash: () => void } {
    const tab = {}
    const locks = {
      acquire: async (id: string) => {
        if (this.holders.has(id)) return null
        this.holders.set(id, tab)
        return () => void this.holders.delete(id)
      },
      heldIds: async () => new Set(this.holders.keys()),
    }
    const crash = () => {
      for (const [id, holder] of this.holders) if (holder === tab) this.holders.delete(id)
    }
    return { store: createRecoveryStore(this, locks, 10), crash }
  }

  ids = async () => {
    this.failIfBroken()
    return [...this.copies.keys()]
  }

  read = async (id: string) => {
    this.failIfBroken()
    return this.copies.get(id)
  }

  write = async (id: string, copy: RecoveryCopy) => {
    await this.beforeWrite?.()
    this.failIfBroken()
    this.writes += 1
    this.copies.set(id, structuredClone(copy))
  }

  remove = async (id: string) => {
    this.failIfBroken()
    this.copies.delete(id)
  }

  private failIfBroken() {
    if (this.error) throw this.error
  }
}
