import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRecovery } from './memoryRecovery'
import type { RecoveryCopy } from './recoveryStore'

let memory: MemoryRecovery
const none = new Set<string>()
const copy = (text: string, minute: number): RecoveryCopy => ({
  text,
  file: null,
  keptAt: new Date(2026, 11, 13, 10, minute),
})

beforeEach(() => {
  memory = new MemoryRecovery()
})

/** 탭을 띄워 복구본을 남긴다. */
async function keep(text: string, minute: number) {
  const tab = memory.openTab()
  const slot = await tab.store.create()
  await slot.write(copy(text, minute))
  return { ...tab, slot }
}

describe('꺼진 탭의 복구본 맡기', () => {
  it('살아 있는 탭의 것은 맡지 않고, 꺼진 탭의 것은 가장 나중에 남긴 것부터 맡는다', async () => {
    const first = await keep('하나', 1)
    const second = await keep('둘', 2)
    const alive = await keep('셋', 3)
    const { store } = memory.openTab()
    expect(await store.claim(none)).toBeNull()
    expect(await store.countAbandoned(none)).toBe(0)

    first.crash()
    second.crash()
    expect(await store.countAbandoned(none)).toBe(2)
    const claimed = await store.claim(none)
    expect(claimed?.copy.text).toBe('둘')
    expect((await memory.openTab().store.claim(none))?.copy.text).toBe('하나')
    expect(await store.countAbandoned(none)).toBe(0)

    claimed?.slot.release()
    expect(await store.claim(new Set([claimed!.slot.id]))).toBeNull()
    expect(await store.countAbandoned(new Set([claimed!.slot.id]))).toBe(0)
    expect([...memory.copies.keys()]).toContain(alive.slot.id)
    expect(memory.copies.size).toBe(3)
  })

  it('새로 고칠 때처럼 이전 탭의 잠금이 조금 늦게 풀려도 맡는다', async () => {
    const tab = await keep('하나', 1)
    const claimed = memory.openTab().store.claim(none)
    setTimeout(tab.crash, 1)
    expect((await claimed)?.copy.text).toBe('하나')
  })

  it('맡기 직전에 다른 탭이 저장하고 지웠으면 맡지 않는다', async () => {
    const tab = await keep('하나', 1)
    tab.crash()
    vi.spyOn(memory, 'read').mockImplementationOnce(async (id) => {
      const value = memory.copies.get(id)
      memory.copies.delete(id)
      return value
    })
    expect(await memory.openTab().store.claim(none)).toBeNull()
    expect(memory.copies.size).toBe(0)
  })

  it('읽을 수 없는 복구본은 지우지 않고 건너뛴다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const tab = await keep('하나', 1)
    tab.crash()
    memory.copies.set('망가진 것', { text: 1 })
    memory.copies.set('파일이 이상한 것', { ...copy('둘', 2), file: { text: '' } })
    const { store } = memory.openTab()
    expect(await store.countAbandoned(none)).toBe(1)
    expect((await store.claim(none))?.copy.text).toBe('하나')
    expect(memory.copies.size).toBe(3)
  })
})
