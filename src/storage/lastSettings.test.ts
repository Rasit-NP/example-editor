import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings } from '../numbering/numbering'
import { DEFAULT_DOCUMENT_SETTINGS, type DocumentSettings } from './documentSettings'
import { loadLastSettings, saveLastSettings } from './lastSettings'

const numbering: NumberingSettings = {
  ...DEFAULT_NUMBERING_SETTINGS,
  labelScheme: 'consonant',
  subExampleReferenceFormat: '({n}){s}',
}
const custom: DocumentSettings = {
  numbering,
  bibliography: {
    citation: { ...DEFAULT_DOCUMENT_SETTINGS.bibliography.citation, authorYearJoiner: ', ' },
    sourceTemplates: { database: '{저자}. {제목}.' },
  },
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('마지막으로 고른 설정', () => {
  it('고른 적이 없으면 기본값이다', () => {
    expect(loadLastSettings()).toEqual(DEFAULT_DOCUMENT_SETTINGS)
  })

  it('남긴 설정을 다시 읽는다', () => {
    saveLastSettings(custom)
    expect(loadLastSettings()).toEqual(custom)
  })

  it('묶음·범위 참조가 나오기 전에 남긴 설정은 그 항목만 기본값으로 읽는다', () => {
    const { rangeSymbol, listSeparator, pairStyle, ...before } = numbering
    saveLastSettings(custom)
    localStorage.setItem(localStorage.key(0)!, JSON.stringify(before))
    expect(loadLastSettings()).toEqual({ ...DEFAULT_DOCUMENT_SETTINGS, numbering })
    expect([rangeSymbol, listSeparator, pairStyle]).toEqual(['~', ', ', 'list'])
  })

  it('1.3.0에서 남긴 설정은 인용과 목록의 항목만 기본값으로 읽는다', () => {
    saveLastSettings(custom)
    localStorage.setItem(localStorage.key(0)!, JSON.stringify(numbering))
    expect(loadLastSettings()).toEqual({ ...DEFAULT_DOCUMENT_SETTINGS, numbering })
  })

  it.each(['{', '1', JSON.stringify({ ...numbering, exampleFormat: '()' })])(
    '남은 값이 %s이면 기본값이다',
    (broken) => {
      saveLastSettings(custom)
      localStorage.setItem(localStorage.key(0)!, broken)
      expect(loadLastSettings()).toEqual(DEFAULT_DOCUMENT_SETTINGS)
    },
  )

  it('브라우저가 저장소를 막아도 오류 없이 기본값을 쓴다', () => {
    const block = () => {
      throw new DOMException('막힘', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(block)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(block)
    expect(() => saveLastSettings(custom)).not.toThrow()
    expect(loadLastSettings()).toEqual(DEFAULT_DOCUMENT_SETTINGS)
  })
})
