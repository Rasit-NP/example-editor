import { afterEach, describe, expect, it, vi } from 'vitest'
import { claimFirstHelp } from './helpRecord'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('도움말을 자동으로 보여 줬다는 기록', () => {
  it('처음 한 번만 true다', () => {
    expect(claimFirstHelp()).toBe(true)
    expect(claimFirstHelp()).toBe(false)
  })

  it.each(['getItem', 'setItem'] as const)(
    '브라우저가 %s을 막으면 오류 없이 false다',
    (method) => {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException('막힘', 'SecurityError')
      })
      expect(claimFirstHelp()).toBe(false)
    },
  )
})
