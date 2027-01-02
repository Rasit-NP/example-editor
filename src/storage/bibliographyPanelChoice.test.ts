import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  loadBibliographyPanelShown,
  loadBibliographyPanelWidth,
  saveBibliographyPanelShown,
  saveBibliographyPanelWidth,
} from './bibliographyPanelChoice'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

function blockStorage() {
  for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException('막힘', 'SecurityError')
    })
  }
}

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
    blockStorage()
    expect(() => saveBibliographyPanelShown(true)).not.toThrow()
    expect(loadBibliographyPanelShown()).toBe(false)
  })
})

describe('참고문헌 패널의 너비', () => {
  it('고른 적이 없으면 null이고, 고른 너비를 다시 읽는다', () => {
    expect(loadBibliographyPanelWidth()).toBeNull()
    saveBibliographyPanelWidth(432)
    expect(loadBibliographyPanelWidth()).toBe(432)
  })

  it('null을 남기면 기록을 지운다', () => {
    saveBibliographyPanelWidth(432)
    saveBibliographyPanelWidth(null)
    expect(localStorage).toHaveLength(0)
    expect(loadBibliographyPanelWidth()).toBeNull()
  })

  it.each([
    ['', null],
    [' ', null],
    ['null', null],
    ['400px', null],
    ['NaN', null],
    ['Infinity', null],
    ['0', 280],
    ['-5', 280],
    ['279', 280],
    ['9999', 560],
  ])('남은 값이 %j이면 %s로 본다', (kept, expected) => {
    saveBibliographyPanelWidth(432)
    localStorage.setItem(localStorage.key(0)!, kept)
    expect(loadBibliographyPanelWidth()).toBe(expected)
  })

  it('열고 닫은 기록과 섞이지 않는다', () => {
    saveBibliographyPanelShown(true)
    saveBibliographyPanelWidth(432)
    saveBibliographyPanelWidth(null)
    expect(loadBibliographyPanelShown()).toBe(true)
  })

  it('브라우저가 저장소를 막아도 오류 없이 기본 너비로 시작한다', () => {
    blockStorage()
    expect(() => saveBibliographyPanelWidth(432)).not.toThrow()
    expect(() => saveBibliographyPanelWidth(null)).not.toThrow()
    expect(loadBibliographyPanelWidth()).toBeNull()
  })
})
