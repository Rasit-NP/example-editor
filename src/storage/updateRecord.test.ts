import { afterEach, describe, expect, it, vi } from 'vitest'
import { readSeenUpdate, writeSeenUpdate } from './updateRecord'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('업데이트를 알렸다는 기록', () => {
  it('없으면 null이고, 남긴 버전을 읽는다', () => {
    expect(readSeenUpdate()).toBeNull()
    expect(writeSeenUpdate('1.1.0')).toBe(true)
    expect(readSeenUpdate()).toBe('1.1.0')
  })

  it('브라우저가 막으면 오류 없이 읽기는 undefined, 남기기는 false다', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('막힘', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('막힘', 'SecurityError')
    })
    expect(readSeenUpdate()).toBeUndefined()
    expect(writeSeenUpdate('1.1.0')).toBe(false)
  })
})
