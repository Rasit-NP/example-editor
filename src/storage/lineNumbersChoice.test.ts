import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadLineNumbersShown, saveLineNumbersShown } from './lineNumbersChoice'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('줄 번호를 켜고 끈 기록', () => {
  it('고른 적이 없으면 켜져 있다', () => {
    expect(loadLineNumbersShown()).toBe(true)
  })

  it('마지막으로 고른 상태를 다시 읽는다', () => {
    saveLineNumbersShown(false)
    expect(loadLineNumbersShown()).toBe(false)
    saveLineNumbersShown(true)
    expect(loadLineNumbersShown()).toBe(true)
  })

  it.each(['', '{', 'null', '0'])('남은 값이 %j이면 켜져 있다', (broken) => {
    saveLineNumbersShown(false)
    localStorage.setItem(localStorage.key(0)!, broken)
    expect(loadLineNumbersShown()).toBe(true)
  })

  it('브라우저가 저장소를 막아도 오류 없이 켜진 상태로 시작한다', () => {
    const block = () => {
      throw new DOMException('막힘', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(block)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(block)
    expect(() => saveLineNumbersShown(false)).not.toThrow()
    expect(loadLineNumbersShown()).toBe(true)
  })
})
