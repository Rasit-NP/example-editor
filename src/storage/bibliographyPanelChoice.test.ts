import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadBibliographyPanelShown, saveBibliographyPanelShown } from './bibliographyPanelChoice'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('참고문헌 패널을 열고 닫은 기록', () => {
  it('연 적이 없으면 닫혀 있다', () => {
    expect(loadBibliographyPanelShown()).toBe(false)
  })

  it('마지막 상태를 다시 읽는다', () => {
    saveBibliographyPanelShown(true)
    expect(loadBibliographyPanelShown()).toBe(true)
    saveBibliographyPanelShown(false)
    expect(loadBibliographyPanelShown()).toBe(false)
  })

  it.each(['', '{', 'null', '1'])('남은 값이 %j이면 닫혀 있다', (broken) => {
    saveBibliographyPanelShown(true)
    localStorage.setItem(localStorage.key(0)!, broken)
    expect(loadBibliographyPanelShown()).toBe(false)
  })

  it('브라우저가 저장소를 막아도 오류 없이 닫힌 상태로 시작한다', () => {
    const block = () => {
      throw new DOMException('막힘', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(block)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(block)
    expect(() => saveBibliographyPanelShown(true)).not.toThrow()
    expect(loadBibliographyPanelShown()).toBe(false)
  })
})
