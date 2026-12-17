import { describe, expect, it } from 'vitest'
import { DEFAULT_NUMBERING_SETTINGS } from './numbering'
import { isSameSettings, isValidFormat, isValidJoiner, parseNumberingSettings } from './settings'

describe('isValidFormat', () => {
  it.each([
    ['exampleFormat', '[{n}]', '({s})'],
    ['exampleReferenceFormat', '예문 {n}', '예문'],
    ['subExampleFormat', '{s})', '{n}.'],
    ['subExampleReferenceFormat', '({n}-{s})', '({n})'],
  ] as const)('%s에는 %s를 쓸 수 있고 %s는 쓸 수 없다', (key, valid, invalid) => {
    expect(isValidFormat(key, valid)).toBe(true)
    expect(isValidFormat(key, invalid)).toBe(false)
    expect(isValidFormat(key, '')).toBe(false)
  })
})

describe('parseNumberingSettings', () => {
  const custom = { ...DEFAULT_NUMBERING_SETTINGS, labelScheme: 'roman', exampleFormat: '[{n}]' }

  it('올바른 설정은 그대로 읽고 모르는 값은 버린다', () => {
    expect(parseNumberingSettings({ ...custom, other: 1 })).toEqual(custom)
  })

  it.each([
    ['null', null],
    ['글자', 'roman'],
    ['배열', []],
    ['빠진 형식', { labelScheme: 'roman' }],
    ['모르는 기호 체계', { ...custom, labelScheme: 'greek' }],
    ['글자가 아닌 형식', { ...custom, exampleFormat: 1 }],
    ['번호가 없는 형식', { ...custom, exampleReferenceFormat: '()' }],
    ['기호가 없는 형식', { ...custom, subExampleReferenceFormat: '({n})' }],
  ])('%s이면 null이다', (_name, value) => {
    expect(parseNumberingSettings(value)).toBeNull()
  })
})

describe('묶음·범위 참조의 설정', () => {
  const { rangeSymbol, listSeparator, pairStyle, ...before } = {
    ...DEFAULT_NUMBERING_SETTINGS,
    labelScheme: 'roman' as const,
  }

  it('그 전에 저장한 설정에 없으면 기본값을 쓴다', () => {
    expect(parseNumberingSettings(before)).toEqual({
      ...before,
      rangeSymbol: '~',
      listSeparator: ', ',
      pairStyle: 'list',
    })
  })

  it('있으면 그대로 읽는다', () => {
    const custom = { ...before, rangeSymbol: '–', listSeparator: '; ', pairStyle: 'range' }
    expect(parseNumberingSettings(custom)).toEqual(custom)
  })

  it.each([
    ['빈 범위 기호', { rangeSymbol: '' }],
    ['글자가 아닌 묶음 사이', { listSeparator: 1 }],
    ['빈 묶음 사이', { listSeparator: '' }],
    ['모르는 이어진 두 개의 모양', { pairStyle: 'other' }],
  ])('%s이면 null이다', (_name, change) => {
    expect(parseNumberingSettings({ ...before, rangeSymbol, listSeparator, pairStyle, ...change }))
      .toBeNull()
  })

  it('isValidJoiner는 빈 글만 거절한다', () => {
    expect(isValidJoiner('~')).toBe(true)
    expect(isValidJoiner(' ')).toBe(true)
    expect(isValidJoiner('')).toBe(false)
  })
})

describe('isSameSettings', () => {
  it('기호 체계와 네 형식이 모두 같아야 같다', () => {
    const settings = { ...DEFAULT_NUMBERING_SETTINGS }
    expect(isSameSettings(settings, DEFAULT_NUMBERING_SETTINGS)).toBe(true)
    expect(isSameSettings({ ...settings, labelScheme: 'roman' }, settings)).toBe(false)
    expect(isSameSettings({ ...settings, subExampleFormat: '{s})' }, settings)).toBe(false)
    expect(isSameSettings({ ...settings, rangeSymbol: '-' }, settings)).toBe(false)
    expect(isSameSettings({ ...settings, listSeparator: ',' }, settings)).toBe(false)
    expect(isSameSettings({ ...settings, pairStyle: 'range' }, settings)).toBe(false)
  })
})
